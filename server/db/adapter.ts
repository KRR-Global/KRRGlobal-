import { PGlite } from '@electric-sql/pglite';
import { AsyncLocalStorage } from 'async_hooks';
import Database from 'better-sqlite3';
import { drizzle as drizzleNodePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import fs from 'fs';
import path from 'path';
import pg from 'pg';
import { maybeAppendReturningId, translateSqliteToPostgres } from './pgTranslator.ts';
import { schema } from './schema.ts';

// Ensure PostgreSQL COUNT(*)/SUM()/NUMERIC return standard JS numbers matching SQLite behavior
pg.types.setTypeParser(20, (val: string) => parseInt(val, 10));
pg.types.setTypeParser(1700, (val: string) => parseFloat(val));

export type DatabaseDriverKind = 'NEON_POSTGRES' | 'PGLITE_POSTGRES' | 'SQLITE_LOCAL_DEV';

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface PreparedStatement {
  get<T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(...params: unknown[]): Promise<T[]>;
  run(...params: unknown[]): Promise<RunResult>;
}

export interface KrrDatabaseAdapter {
  readonly driver: DatabaseDriverKind;
  readonly isPostgres: boolean;
  prepare(sql: string): PreparedStatement;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function isServerlessReadOnly(): boolean {
  return process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function isProductionDatabaseRequired(): boolean {
  const explicitDriver = String(process.env.DB_DRIVER || '').trim().toLowerCase();
  if (explicitDriver === 'sqlite' || explicitDriver === 'pglite') return false;
  if (explicitDriver === 'neon' || explicitDriver === 'postgres' || explicitDriver === 'postgresql') return true;
  if (process.env.VERCEL === '1') return true;
  // AI Studio Cloud Run containers (K_SERVICE=ais-*) launch `npm start` without external Neon credentials
  // unless DATABASE_URL is configured or FORCE_PROD_DB_GUARD=1 is explicitly set.
  if (process.env.K_SERVICE?.startsWith('ais-') && process.env.FORCE_PROD_DB_GUARD !== '1') {
    return false;
  }
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SQLITE_IN_PROD !== 'true') return true;
  return false;
}

function resolveWritableDir(preferred: string, tmpFallback: string): string {
  const target = isServerlessReadOnly() ? tmpFallback : preferred;
  try {
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
    fs.accessSync(target, fs.constants.W_OK);
    return target;
  } catch {
    try {
      if (!fs.existsSync(tmpFallback)) {
        fs.mkdirSync(tmpFallback, { recursive: true });
      }
    } catch {
      // ignore if read-only container
    }
    return tmpFallback;
  }
}

export const DATA_DIR = resolveWritableDir(
  path.resolve(process.cwd(), 'data'),
  '/tmp/krr_global_data'
);
export const STORAGE_BASE_DIR = resolveWritableDir(
  path.resolve(process.cwd(), 'private_storage'),
  '/tmp/krr_private_storage'
);
export const DOCUMENTS_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'documents'), path.join('/tmp/krr_private_storage', 'documents'));
export const PROOFS_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'proofs'), path.join('/tmp/krr_private_storage', 'proofs'));
export const RECEIPTS_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'receipts'), path.join('/tmp/krr_private_storage', 'receipts'));
export const BRANDING_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'branding'), path.join('/tmp/krr_private_storage', 'branding'));
export const SIGNATURES_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'signatures'), path.join('/tmp/krr_private_storage', 'signatures'));
export const SCANNER_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'scanner_uploads'), path.join('/tmp/krr_private_storage', 'scanner_uploads'));
export const SAAS_PROOFS_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'saas_proofs'), path.join('/tmp/krr_private_storage', 'saas_proofs'));
export const DEV_PROOFS_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'dev_proofs'), path.join('/tmp/krr_private_storage', 'dev_proofs'));
export const BACKUPS_DIR = resolveWritableDir(path.join(STORAGE_BASE_DIR, 'backups'), path.join('/tmp/krr_private_storage', 'backups'));

function normalizeParams(params: unknown[]): unknown[] {
  if (params.length === 1 && Array.isArray(params[0])) {
    return params[0] as unknown[];
  }
  return params.map((p) => (p === undefined ? null : p));
}

// AsyncLocalStorage tracks active transaction client & savepoint depth per async execution chain
const pgTxContext = new AsyncLocalStorage<{ client: pg.PoolClient; depth: number }>();

class NeonPostgresAdapter implements KrrDatabaseAdapter {
  readonly driver: DatabaseDriverKind = 'NEON_POSTGRES';
  readonly isPostgres = true;
  readonly pool: pg.Pool;
  readonly orm: NodePgDatabase<typeof schema>;

  constructor(connectionString: string) {
    const isLocalHost = /localhost|127\.0\.0\.1/.test(connectionString);
    const maxPool = Math.max(
      1,
      Math.min(30, Number(process.env.DB_POOL_MAX || (isServerlessReadOnly() ? 4 : 10)))
    );
    this.pool = new pg.Pool({
      connectionString,
      max: maxPool,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 12_000,
      ssl: isLocalHost
        ? false
        : {
            rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED === 'true',
          },
    });
    this.orm = drizzleNodePg(this.pool, { schema });
  }

  private async queryRaw(pgSql: string, params: unknown[]) {
    const ctx = pgTxContext.getStore();
    if (ctx) {
      return ctx.client.query(pgSql, params);
    }
    return this.pool.query(pgSql, params);
  }

  prepare(sql: string): PreparedStatement {
    const pgSqlBase = translateSqliteToPostgres(sql);
    return {
      get: async <T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined> => {
        const res = await this.queryRaw(pgSqlBase, normalizeParams(params));
        return (res.rows[0] as T | undefined) ?? undefined;
      },
      all: async <T = Record<string, unknown>>(...params: unknown[]): Promise<T[]> => {
        const res = await this.queryRaw(pgSqlBase, normalizeParams(params));
        return res.rows as T[];
      },
      run: async (...params: unknown[]): Promise<RunResult> => {
        const { sql: finalSql, hasReturningId } = maybeAppendReturningId(pgSqlBase);
        const res = await this.queryRaw(finalSql, normalizeParams(params));
        const insertedId = hasReturningId && res.rows[0]?.id !== undefined ? Number(res.rows[0].id) : 0;
        return {
          changes: Number(res.rowCount ?? 0),
          lastInsertRowid: insertedId,
        };
      },
    };
  }

  async exec(sql: string): Promise<void> {
    const ctx = pgTxContext.getStore();
    if (ctx) {
      await ctx.client.query(sql);
      return;
    }
    await this.pool.query(sql);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const existing = pgTxContext.getStore();
    if (existing) {
      const sp = `sp_${existing.depth + 1}`;
      await existing.client.query(`SAVEPOINT ${sp}`);
      try {
        const res = await pgTxContext.run({ client: existing.client, depth: existing.depth + 1 }, fn);
        await existing.client.query(`RELEASE SAVEPOINT ${sp}`);
        return res;
      } catch (err) {
        await existing.client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
        throw err;
      }
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await pgTxContext.run({ client, depth: 0 }, fn);
      await client.query('COMMIT');
      return res;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback failure on closed socket
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

const pgliteTxContext = new AsyncLocalStorage<{ depth: number }>();

class PglitePostgresAdapter implements KrrDatabaseAdapter {
  readonly driver: DatabaseDriverKind = 'PGLITE_POSTGRES';
  readonly isPostgres = true;
  readonly client: PGlite;
  readonly orm: PgliteDatabase<typeof schema>;
  private txMutex: Promise<void> = Promise.resolve();

  constructor(dataDir?: string) {
    this.client = dataDir && dataDir !== 'memory' ? new PGlite(dataDir) : new PGlite();
    this.orm = drizzlePglite(this.client, { schema });
  }

  private normalizePgRow(row: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
    if (!row) return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = typeof v === 'bigint' ? Number(v) : v;
    }
    return out;
  }

  prepare(sql: string): PreparedStatement {
    const pgSqlBase = translateSqliteToPostgres(sql);
    return {
      get: async <T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined> => {
        const res = await this.client.query(pgSqlBase, normalizeParams(params));
        return this.normalizePgRow(res.rows[0] as Record<string, unknown> | undefined) as T | undefined;
      },
      all: async <T = Record<string, unknown>>(...params: unknown[]): Promise<T[]> => {
        const res = await this.client.query(pgSqlBase, normalizeParams(params));
        return res.rows.map((r) => this.normalizePgRow(r as Record<string, unknown>)!) as T[];
      },
      run: async (...params: unknown[]): Promise<RunResult> => {
        const { sql: finalSql, hasReturningId } = maybeAppendReturningId(pgSqlBase);
        const res = await this.client.query(finalSql, normalizeParams(params));
        const row0 = this.normalizePgRow(res.rows[0] as Record<string, unknown> | undefined);
        const insertedId = hasReturningId && row0?.id !== undefined ? Number(row0.id) : 0;
        return {
          changes: Number(res.affectedRows ?? res.rows.length ?? 0),
          lastInsertRowid: insertedId,
        };
      },
    };
  }

  async exec(sql: string): Promise<void> {
    await this.client.exec(sql);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const existing = pgliteTxContext.getStore();
    if (existing) {
      const sp = `sp_${existing.depth + 1}`;
      await this.client.exec(`SAVEPOINT ${sp}`);
      try {
        const res = await pgliteTxContext.run({ depth: existing.depth + 1 }, fn);
        await this.client.exec(`RELEASE SAVEPOINT ${sp}`);
        return res;
      } catch (err) {
        await this.client.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
        throw err;
      }
    }

    let releaseLock!: () => void;
    const prev = this.txMutex;
    this.txMutex = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    await prev;

    try {
      await this.client.exec('BEGIN');
      const res = await pgliteTxContext.run({ depth: 0 }, fn);
      await this.client.exec('COMMIT');
      return res;
    } catch (err) {
      try {
        await this.client.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    } finally {
      releaseLock();
    }
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

const sqliteTxContext = new AsyncLocalStorage<{ depth: number }>();

class SqliteLocalDevAdapter implements KrrDatabaseAdapter {
  readonly driver: DatabaseDriverKind = 'SQLITE_LOCAL_DEV';
  readonly isPostgres = false;
  readonly sqlite: Database.Database;
  private txMutex: Promise<void> = Promise.resolve();

  constructor(dbPath: string) {
    this.sqlite = new Database(dbPath);
    this.sqlite.pragma('journal_mode = WAL');
    this.sqlite.pragma('foreign_keys = ON');
  }

  prepare(sql: string): PreparedStatement {
    const stmt = this.sqlite.prepare(sql);
    return {
      get: async <T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined> => {
        return stmt.get(...normalizeParams(params)) as T | undefined;
      },
      all: async <T = Record<string, unknown>>(...params: unknown[]): Promise<T[]> => {
        return stmt.all(...normalizeParams(params)) as T[];
      },
      run: async (...params: unknown[]): Promise<RunResult> => {
        const r = stmt.run(...normalizeParams(params));
        return {
          changes: Number(r.changes ?? 0),
          lastInsertRowid: Number(r.lastInsertRowid ?? 0),
        };
      },
    };
  }

  async exec(sql: string): Promise<void> {
    this.sqlite.exec(sql);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const existing = sqliteTxContext.getStore();
    if (existing) {
      const sp = `sp_${existing.depth + 1}`;
      this.sqlite.exec(`SAVEPOINT ${sp}`);
      try {
        const res = await sqliteTxContext.run({ depth: existing.depth + 1 }, fn);
        this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
        return res;
      } catch (err) {
        this.sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
        throw err;
      }
    }

    let releaseLock!: () => void;
    const prev = this.txMutex;
    this.txMutex = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    await prev;

    try {
      this.sqlite.exec('BEGIN IMMEDIATE');
      const res = await sqliteTxContext.run({ depth: 0 }, fn);
      this.sqlite.exec('COMMIT');
      return res;
    } catch (err) {
      try {
        if (this.sqlite.inTransaction) {
          this.sqlite.exec('ROLLBACK');
        }
      } catch {
        // ignore
      }
      throw err;
    } finally {
      releaseLock();
    }
  }

  async close(): Promise<void> {
    try {
      this.sqlite.pragma('wal_checkpoint(TRUNCATE)');
      this.sqlite.close();
    } catch {
      // ignore if already closed
    }
  }
}

let activeAdapter: KrrDatabaseAdapter | null = null;
let initError: string | null = null;

function buildDatabaseAdapter(): KrrDatabaseAdapter {
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  const dbDriverEnv = String(process.env.DB_DRIVER || '').trim().toLowerCase();

  if (dbDriverEnv === 'pglite' || databaseUrl.startsWith('pglite://')) {
    const sub = databaseUrl.replace(/^pglite:\/\//, '') || 'memory';
    return new PglitePostgresAdapter(sub);
  }

  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    return new NeonPostgresAdapter(databaseUrl);
  }

  if (isProductionDatabaseRequired()) {
    const msg =
      'Production database configuration missing: DATABASE_URL (Neon PostgreSQL) is required in production. Silent SQLite fallback is disabled.';
    initError = msg;
    throw new Error(msg);
  }

  const sqlitePath = path.join(DATA_DIR, 'krr_global.db');
  if (process.env.NODE_ENV === 'production' && process.env.K_SERVICE?.startsWith('ais-')) {
    console.info(`[KRR GLOBAL] Cloud Run preview container detected without DATABASE_URL; using local SQLite store at ${sqlitePath}.`);
  }
  return new SqliteLocalDevAdapter(sqlitePath);
}

export function getDatabaseAdapter(): KrrDatabaseAdapter {
  if (!activeAdapter) {
    activeAdapter = buildDatabaseAdapter();
  }
  return activeAdapter;
}

export function resetDatabaseAdapterForTesting(): void {
  activeAdapter = null;
  initError = null;
}

export function getDrizzle(): NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema> | null {
  const adapter = getDatabaseAdapter();
  if (adapter instanceof NeonPostgresAdapter) return adapter.orm;
  if (adapter instanceof PglitePostgresAdapter) return adapter.orm;
  return null;
}

export function getNeonPool(): pg.Pool | null {
  const adapter = getDatabaseAdapter();
  return adapter instanceof NeonPostgresAdapter ? adapter.pool : null;
}

export function getSqliteInstance(): Database.Database | null {
  const adapter = getDatabaseAdapter();
  return adapter instanceof SqliteLocalDevAdapter ? adapter.sqlite : null;
}

export function getMaskedDatabaseTarget(): {
  host: string;
  database: string;
  sslMode: string;
  isNeonDomain: boolean;
  configured: boolean;
} {
  const raw = String(process.env.DATABASE_URL || '').trim();
  if (!raw) {
    return { host: '', database: '', sslMode: '', isNeonDomain: false, configured: false };
  }
  if (raw.startsWith('pglite://')) {
    return { host: 'pglite-embedded', database: raw.replace(/^pglite:\/\//, '') || 'memory', sslMode: 'in-process', isNeonDomain: false, configured: true };
  }
  try {
    const parsed = new URL(raw);
    return {
      host: parsed.hostname || '',
      database: parsed.pathname.replace(/^\//, '') || '',
      sslMode: parsed.searchParams.get('sslmode') || (isProductionDatabaseRequired() ? 'require' : 'prefer'),
      isNeonDomain: parsed.hostname.includes('neon.tech'),
      configured: true,
    };
  } catch {
    return { host: 'invalid-url', database: '', sslMode: '', isNeonDomain: false, configured: false };
  }
}

export function getDatabaseDiagnosticsSummary() {
  const target = getMaskedDatabaseTarget();
  let driver: DatabaseDriverKind = 'SQLITE_LOCAL_DEV';
  let pool: { totalCount: number; idleCount: number; waitingCount: number } | null = null;
  let error = initError;

  try {
    const adapter = getDatabaseAdapter();
    driver = adapter.driver;
    if (adapter instanceof NeonPostgresAdapter) {
      pool = {
        totalCount: adapter.pool.totalCount,
        idleCount: adapter.pool.idleCount,
        waitingCount: adapter.pool.waitingCount,
      };
    }
  } catch (err) {
    error = (err as Error).message;
  }

  return {
    driver,
    isPostgres: driver === 'NEON_POSTGRES' || driver === 'PGLITE_POSTGRES',
    isNeon: driver === 'NEON_POSTGRES',
    environment: process.env.VERCEL === '1' ? 'vercel-serverless' : process.env.NODE_ENV || 'development',
    productionNeonEnforced: isProductionDatabaseRequired(),
    target,
    pool,
    error,
  };
}

export async function testDatabaseConnection(): Promise<{
  ok: boolean;
  driver: DatabaseDriverKind | 'UNCONFIGURED';
  version: string;
  latencyMs: number;
  error?: string;
}> {
  const started = Date.now();
  try {
    const adapter = getDatabaseAdapter();
    if (adapter.isPostgres) {
      const row = await adapter.prepare('SELECT version() AS ver').get<{ ver: string }>();
      return {
        ok: true,
        driver: adapter.driver,
        version: row?.ver || 'PostgreSQL',
        latencyMs: Date.now() - started,
      };
    }
    const row = await adapter.prepare('SELECT sqlite_version() AS ver').get<{ ver: string }>();
    return {
      ok: true,
      driver: adapter.driver,
      version: `SQLite ${row?.ver || '3.x'} (Local Dev)`,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      ok: false,
      driver: 'UNCONFIGURED',
      version: '',
      latencyMs: Date.now() - started,
      error: (err as Error).message,
    };
  }
}

export function resolvePostgresMigrationFiles(): string[] {
  const dirs = [
    path.resolve(process.cwd(), 'drizzle'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../drizzle'),
  ];
  for (const dir of dirs) {
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
      const sqlFiles = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.sql'))
        .sort()
        .map((f) => path.join(dir, f));
      if (sqlFiles.length > 0) return sqlFiles;
    }
  }
  return [];
}

export async function applyDrizzlePostgresBaseline(adapter: KrrDatabaseAdapter): Promise<void> {
  const sqlFiles = resolvePostgresMigrationFiles();
  if (sqlFiles.length === 0) {
    throw new Error('Drizzle PostgreSQL migration files in drizzle/*.sql not found.');
  }
  for (const sqlFile of sqlFiles) {
    const raw = fs.readFileSync(sqlFile, 'utf8');
    const statements = raw
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      let idempotent = stmt
        .replace(/^CREATE TABLE "/i, 'CREATE TABLE IF NOT EXISTS "')
        .replace(/^CREATE UNIQUE INDEX "/i, 'CREATE UNIQUE INDEX IF NOT EXISTS "')
        .replace(/^CREATE INDEX "/i, 'CREATE INDEX IF NOT EXISTS "');

      if (/^ALTER TABLE\s+/i.test(idempotent) && !/\bADD COLUMN IF NOT EXISTS\b/i.test(idempotent)) {
        idempotent = `DO $$ BEGIN\n${idempotent}\nEXCEPTION WHEN duplicate_object THEN NULL;\nEND $$;`;
      }
      await adapter.exec(idempotent);
    }
  }
}
