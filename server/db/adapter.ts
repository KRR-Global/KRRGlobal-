import { AsyncLocalStorage } from 'async_hooks';
import { drizzle as drizzleNodePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import fs from 'fs';
import path from 'path';
import pg from 'pg';
import type { PGlite } from '@electric-sql/pglite';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { maybeAppendReturningId, translateSqliteToPostgres } from './pgTranslator.ts';
import { schema } from './schema.ts';

// Ensure PostgreSQL COUNT(*)/SUM()/NUMERIC return standard JS numbers matching app expectations
pg.types.setTypeParser(20, (val: string) => parseInt(val, 10));
pg.types.setTypeParser(1700, (val: string) => parseFloat(val));

export type DatabaseDriverKind = 'NEON_POSTGRES' | 'PGLITE_POSTGRES';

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
  return (
    process.env.VERCEL === '1' ||
    process.env.NETLIFY === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME)
  );
}

export function isProductionDatabaseRequired(): boolean {
  const explicitDriver = String(process.env.DB_DRIVER || '').trim().toLowerCase();
  if (explicitDriver === 'pglite') return false;
  if (explicitDriver === 'neon' || explicitDriver === 'postgres' || explicitDriver === 'postgresql') return true;
  if (process.env.VERCEL === '1' || process.env.NETLIFY === 'true') return true;
  // AI Studio Cloud Run containers (K_SERVICE=ais-*) launch without external Neon credentials
  // unless DATABASE_URL is configured or FORCE_PROD_DB_GUARD=1 is explicitly set.
  if (process.env.K_SERVICE?.startsWith('ais-') && process.env.FORCE_PROD_DB_GUARD !== '1') {
    return false;
  }
  if (process.env.NODE_ENV === 'production') return true;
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
      connectionTimeoutMillis: 15_000,
      ssl: isLocalHost
        ? false
        : {
            rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED === 'true',
          },
    });
    this.pool.on('error', (err) => {
      console.warn('[KRR GLOBAL] Idle PostgreSQL pool client error:', err.message);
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

  constructor(client: PGlite, orm: PgliteDatabase<typeof schema>) {
    this.client = client;
    this.orm = orm;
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

let activeAdapter: KrrDatabaseAdapter | null = null;
let initError: string | null = null;
let adapterInitPromise: Promise<KrrDatabaseAdapter> | null = null;

function resolvePgliteDataDir(): string | undefined {
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (databaseUrl.startsWith('pglite://')) {
    const sub = databaseUrl.replace(/^pglite:\/\//, '').trim();
    if (!sub || sub === 'memory') return undefined;
    fs.mkdirSync(sub, { recursive: true });
    return sub;
  }
  // Use in-memory PGlite for automated tests unless an explicit path is passed
  if (process.env.NODE_ENV === 'test' || process.env.PGLITE_MEMORY === '1') {
    return undefined;
  }
  const pgliteDir = path.join(DATA_DIR, 'pglite');
  fs.mkdirSync(pgliteDir, { recursive: true });
  return pgliteDir;
}

function assertDatabaseUrlConfiguredIfRequired(): string {
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    return databaseUrl;
  }
  if (isProductionDatabaseRequired()) {
    const msg =
      'Production database configuration missing: DATABASE_URL (Neon PostgreSQL) is required in production (Vercel/Netlify).';
    initError = msg;
    throw new Error(msg);
  }
  return databaseUrl;
}

export async function initializeDatabaseAdapter(): Promise<KrrDatabaseAdapter> {
  if (activeAdapter) return activeAdapter;
  if (adapterInitPromise) return adapterInitPromise;

  adapterInitPromise = (async () => {
    const databaseUrl = assertDatabaseUrlConfiguredIfRequired();
    const dbDriverEnv = String(process.env.DB_DRIVER || '').trim().toLowerCase();

    if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl) && dbDriverEnv !== 'pglite') {
      activeAdapter = new NeonPostgresAdapter(databaseUrl);
      initError = null;
      return activeAdapter;
    }

    // Dynamically import PGlite so Neon PostgreSQL serverless deployments never load WASM files
    const [{ PGlite: PGliteCtor }, { drizzle: drizzlePglite }] = await Promise.all([
      import('@electric-sql/pglite'),
      import('drizzle-orm/pglite'),
    ]);

    const dataDir = resolvePgliteDataDir();
    let client: PGlite;
    try {
      client = dataDir ? new PGliteCtor(dataDir) : new PGliteCtor();
      await client.waitReady;
    } catch (err) {
      if (dataDir) {
        const tmpDir = '/tmp/krr_global_data/pglite';
        console.warn(
          `[KRR GLOBAL] Failed to open PGlite at ${dataDir} (${(err as Error).message}); falling back to ${tmpDir}.`
        );
        fs.mkdirSync(tmpDir, { recursive: true });
        client = new PGliteCtor(tmpDir);
        await client.waitReady;
      } else {
        throw err;
      }
    }
    const orm = drizzlePglite(client, { schema });
    activeAdapter = new PglitePostgresAdapter(client, orm);
    initError = null;
    if (!databaseUrl && process.env.K_SERVICE?.startsWith('ais-')) {
      console.info(
        `[KRR GLOBAL] Preview container detected without DATABASE_URL; using embedded PostgreSQL (PGlite) at ${dataDir || 'memory'}.`
      );
    }
    return activeAdapter;
  })().finally(() => {
    adapterInitPromise = null;
  });

  return adapterInitPromise;
}

export function getDatabaseAdapter(): KrrDatabaseAdapter {
  if (activeAdapter) return activeAdapter;

  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  const dbDriverEnv = String(process.env.DB_DRIVER || '').trim().toLowerCase();

  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl) && dbDriverEnv !== 'pglite') {
    activeAdapter = new NeonPostgresAdapter(databaseUrl);
    initError = null;
    return activeAdapter;
  }

  if (isProductionDatabaseRequired()) {
    const msg =
      'Production database configuration missing: DATABASE_URL (Neon PostgreSQL) is required in production (Vercel/Netlify).';
    initError = msg;
    throw new Error(msg);
  }

  throw new Error(
    'Embedded PostgreSQL (PGlite) adapter has not been initialized yet. Call await initializeDatabase() first.'
  );
}

export function resetDatabaseAdapterForTesting(): void {
  activeAdapter = null;
  initError = null;
  adapterInitPromise = null;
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
    return {
      host: 'pglite-embedded',
      database: raw.replace(/^pglite:\/\//, '') || 'memory',
      sslMode: 'in-process',
      isNeonDomain: false,
      configured: true,
    };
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
  let driver: DatabaseDriverKind = 'PGLITE_POSTGRES';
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
    isPostgres: true,
    isNeon: driver === 'NEON_POSTGRES',
    environment:
      process.env.VERCEL === '1'
        ? 'vercel-serverless'
        : process.env.NETLIFY === 'true'
          ? 'netlify-serverless'
          : process.env.NODE_ENV || 'development',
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
    const adapter = await initializeDatabaseAdapter();
    const row = await adapter.prepare('SELECT version() AS ver').get<{ ver: string }>();
    return {
      ok: true,
      driver: adapter.driver,
      version: row?.ver || 'PostgreSQL',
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
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '../drizzle'),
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

function sanitizeColumnDefForAlter(rawDef: string): string {
  let def = rawDef.trim().replace(/,$/, '');
  // Strip inline foreign keys and primary/unique constraints (handled in separate index/constraint passes)
  def = def
    .replace(/\s+REFERENCES\s+("[^"]+"\.)?"[^"]+"\s*\([^)]*\)(\s+ON\s+(DELETE|UPDATE)\s+(CASCADE|SET NULL|SET DEFAULT|RESTRICT|NO ACTION))*/gi, '')
    .replace(/\s+PRIMARY\s+KEY\b/gi, '')
    .replace(/\s+UNIQUE\b/gi, '')
    .trim();
  // Relax NOT NULL when adding a missing column with no DEFAULT to a pre-existing table that may hold rows
  if (/\bNOT\s+NULL\b/i.test(def) && !/\bDEFAULT\b/i.test(def) && !/\bserial\b/i.test(def)) {
    def = def.replace(/\s+NOT\s+NULL\b/gi, '').trim();
  }
  return def;
}

function splitTopLevelColumnDefs(body: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let parenDepth = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    const next = body[i + 1];

    // Skip SQL single-line comments outside quotes
    if (!inSingle && !inDouble && ch === '-' && next === '-') {
      while (i < body.length && body[i] !== '\n') i++;
      continue;
    }

    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }

    if (inDouble) {
      current += ch;
      if (ch === '"' && next === '"') {
        current += next;
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      current += ch;
    } else if (ch === '"') {
      inDouble = true;
      current += ch;
    } else if (ch === '(') {
      parenDepth++;
      current += ch;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      current += ch;
    } else if (ch === ',' && parenDepth === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

function stripInlineReferences(sql: string): string {
  return sql.replace(
    /\s+REFERENCES\s+("[^"]+"\.)?"[^"]+"\s*\([^)]*\)(\s+ON\s+(DELETE|UPDATE)\s+(CASCADE|SET NULL|SET DEFAULT|RESTRICT|NO ACTION))*/gi,
    ''
  );
}

function parseCreateTableColumns(stmt: string): { table: string; columns: Array<{ name: string; def: string }> } | null {
  const match = stmt.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"public"\.)?"([^"]+)"\s*\(([\s\S]*)\)\s*;?\s*$/i);
  if (!match) return null;
  const table = match[1];
  const body = match[2];
  const columns: Array<{ name: string; def: string }> = [];
  for (const part of splitTopLevelColumnDefs(body)) {
    const trimmed = part.trim();
    if (!trimmed.startsWith('"')) continue;
    if (/^"(CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK)"/i.test(trimmed)) continue;
    const colMatch = trimmed.match(/^"([^"]+)"\s+([\s\S]+)$/);
    if (!colMatch) continue;
    const name = colMatch[1];
    const safeDef = sanitizeColumnDefForAlter(colMatch[2]);
    if (safeDef) {
      columns.push({ name, def: safeDef });
    }
  }
  return { table, columns };
}

function ensureTrailingSemicolon(stmt: string): string {
  const trimmed = stmt.trim();
  return trimmed.endsWith(';') ? trimmed : `${trimmed};`;
}

export async function applyDrizzlePostgresBaseline(adapter: KrrDatabaseAdapter): Promise<void> {
  const sqlFiles = resolvePostgresMigrationFiles();
  if (sqlFiles.length === 0) {
    throw new Error('Drizzle PostgreSQL migration files in drizzle/*.sql not found.');
  }

  const createTableStmts: string[] = [];
  const addColumnStmts: string[] = [];
  const indexStmts: string[] = [];
  const constraintStmts: string[] = [];
  const otherStmts: string[] = [];
  const expectedColumnsByTable = new Map<string, Map<string, string>>();

  for (const sqlFile of sqlFiles) {
    const raw = fs.readFileSync(sqlFile, 'utf8');
    const statements = raw
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      const idempotent = stmt
        .replace(/^CREATE TABLE "/i, 'CREATE TABLE IF NOT EXISTS "')
        .replace(/^CREATE UNIQUE INDEX "/i, 'CREATE UNIQUE INDEX IF NOT EXISTS "')
        .replace(/^CREATE INDEX "/i, 'CREATE INDEX IF NOT EXISTS "');

      if (/^CREATE\s+TABLE\s+/i.test(idempotent)) {
        createTableStmts.push(ensureTrailingSemicolon(idempotent));
        const parsed = parseCreateTableColumns(idempotent);
        if (parsed) {
          const map = expectedColumnsByTable.get(parsed.table) || new Map<string, string>();
          for (const col of parsed.columns) {
            if (!map.has(col.name)) map.set(col.name, col.def);
          }
          expectedColumnsByTable.set(parsed.table, map);
        }
      } else if (/^ALTER\s+TABLE\s+/i.test(idempotent) && /\bADD\s+COLUMN\b/i.test(idempotent)) {
        addColumnStmts.push(ensureTrailingSemicolon(idempotent));
        const addColMatch = idempotent.match(
          /^ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:"public"\.)?"([^"]+)"\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"([^"]+)"\s+([\s\S]+?)\s*;?\s*$/i
        );
        if (addColMatch) {
          const tbl = addColMatch[1];
          const colName = addColMatch[2];
          const safeDef = sanitizeColumnDefForAlter(addColMatch[3]);
          if (safeDef) {
            const map = expectedColumnsByTable.get(tbl) || new Map<string, string>();
            if (!map.has(colName)) map.set(colName, safeDef);
            expectedColumnsByTable.set(tbl, map);
          }
        }
      } else if (/^CREATE\s+(?:UNIQUE\s+)?INDEX\s+/i.test(idempotent)) {
        indexStmts.push(ensureTrailingSemicolon(idempotent));
      } else if (/^ALTER\s+TABLE\s+/i.test(idempotent)) {
        constraintStmts.push(ensureTrailingSemicolon(idempotent));
      } else {
        otherStmts.push(ensureTrailingSemicolon(idempotent));
      }
    }
  }

  // Pass 1: Create any missing tables idempotently (retrying without inline REFERENCES if a pre-existing parent table differs)
  for (const stmt of createTableStmts) {
    try {
      await adapter.exec(stmt);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '42703' || code === '42804' || code === '42830' || code === '42P01') {
        const stripped = stripInlineReferences(stmt);
        console.warn(
          `[KRR GLOBAL] Retrying CREATE TABLE without inline REFERENCES due to legacy schema mismatch (${code}): ${(err as Error).message}`
        );
        await adapter.exec(stripped);
      } else {
        throw err;
      }
    }
  }

  // Pass 2: Reconcile missing columns, obsolete legacy NOT NULL columns, and missing DEFAULTs on pre-existing tables
  const existingColsRows = await adapter
    .prepare(
      `SELECT table_name, column_name, is_nullable, column_default, is_identity, data_type, udt_name
       FROM information_schema.columns
       WHERE table_schema = 'public'`
    )
    .all<{
      table_name: string;
      column_name: string;
      is_nullable: string;
      column_default: string | null;
      is_identity: string;
      data_type: string;
      udt_name: string;
    }>();

  const pkRows = await adapter
    .prepare(
      `SELECT kcu.table_name, kcu.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
       WHERE tc.table_schema = 'public'
         AND tc.constraint_type = 'PRIMARY KEY'`
    )
    .all<{ table_name: string; column_name: string }>();

  const pkByTable = new Map<string, Set<string>>();
  for (const r of pkRows) {
    let set = pkByTable.get(r.table_name);
    if (!set) {
      set = new Set<string>();
      pkByTable.set(r.table_name, set);
    }
    set.add(r.column_name);
  }

  const existingByTable = new Map<
    string,
    Map<
      string,
      {
        is_nullable: string;
        column_default: string | null;
        is_identity: string;
        data_type: string;
        udt_name: string;
      }
    >
  >();
  for (const r of existingColsRows) {
    let map = existingByTable.get(r.table_name);
    if (!map) {
      map = new Map();
      existingByTable.set(r.table_name, map);
    }
    map.set(r.column_name, {
      is_nullable: r.is_nullable,
      column_default: r.column_default,
      is_identity: r.is_identity,
      data_type: r.data_type,
      udt_name: r.udt_name,
    });
  }

  const isSafeIdent = (s: string) => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s);

  const extractDefaultClause = (colDef: string): string | null => {
    const m = colDef.match(/\bDEFAULT\s+/i);
    if (!m || m.index === undefined) return null;
    const rest = colDef.slice(m.index + m[0].length);
    let inSingle = false;
    let inDouble = false;
    let depth = 0;
    let i = 0;
    while (i < rest.length) {
      const ch = rest[i];
      const next = rest[i + 1];
      if (inSingle) {
        if (ch === "'" && next === "'") {
          i += 2;
          continue;
        }
        if (ch === "'") inSingle = false;
        i++;
        continue;
      }
      if (inDouble) {
        if (ch === '"' && next === '"') {
          i += 2;
          continue;
        }
        if (ch === '"') inDouble = false;
        i++;
        continue;
      }
      if (ch === "'") {
        inSingle = true;
      } else if (ch === '"') {
        inDouble = true;
      } else if (ch === '(') {
        depth++;
      } else if (ch === ')') {
        depth = Math.max(0, depth - 1);
      } else if (depth === 0 && /\s/.test(ch)) {
        const ahead = rest.slice(i).trimStart();
        if (/^(NOT\s+NULL|NULL|PRIMARY\s+KEY|UNIQUE|CHECK\b|REFERENCES\b|COLLATE\b|GENERATED\b)/i.test(ahead)) {
          break;
        }
      }
      i++;
    }
    const expr = rest.slice(0, i).trim();
    return expr || null;
  };

  const legacyPkFallbackDefault = (dataType: string, udtName: string): string | null => {
    const dt = (dataType || '').toLowerCase();
    const udt = (udtName || '').toLowerCase();
    if (dt === 'text' || dt === 'character varying' || dt === 'character') {
      return `('__legacy_' || md5(random()::text || clock_timestamp()::text))`;
    }
    if (dt === 'uuid' || udt === 'uuid') {
      return `gen_random_uuid()`;
    }
    if (dt === 'bigint' || udt === 'int8') {
      return `(floor(random() * 1000000000)::bigint + 1000000000)`;
    }
    if (dt === 'integer' || udt === 'int4') {
      return `(floor(random() * 900000000)::int + 1000000000)`;
    }
    if (dt === 'smallint' || udt === 'int2') {
      return `(floor(random() * 10000)::smallint + 20000)`;
    }
    if (dt === 'boolean' || udt === 'bool') {
      return `false`;
    }
    if (dt.startsWith('timestamp') || dt === 'date') {
      return `CURRENT_TIMESTAMP`;
    }
    if (dt === 'jsonb') {
      return `'{}'::jsonb`;
    }
    if (dt === 'json') {
      return `'{}'::json`;
    }
    return null;
  };

  for (const [table, colsMap] of expectedColumnsByTable.entries()) {
    const existingCols = existingByTable.get(table);
    if (!existingCols || !isSafeIdent(table)) continue;

    // Pass 2a: Add missing expected columns
    for (const [colName, colDef] of colsMap.entries()) {
      if (existingCols.has(colName) || !isSafeIdent(colName)) continue;
      const alterSql = `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${colName}" ${colDef};`;
      try {
        await adapter.exec(alterSql);
        existingCols.set(colName, {
          is_nullable: /\bNOT\s+NULL\b/i.test(colDef) ? 'NO' : 'YES',
          column_default: extractDefaultClause(colDef),
          is_identity: 'NO',
          data_type: '',
          udt_name: '',
        });
      } catch (err) {
        console.warn(
          `[KRR GLOBAL] Non-fatal schema reconcile warning on "${table}"."${colName}": ${(err as Error).message}`
        );
      }
    }

    // Pass 2b: Relax obsolete extra legacy NOT NULL columns (e.g. legacy saas_platform_settings."key" NOT NULL)
    const tablePkCols = pkByTable.get(table);
    for (const [existingColName, meta] of existingCols.entries()) {
      if (colsMap.has(existingColName) || !isSafeIdent(existingColName)) continue;
      if (meta.is_nullable !== 'NO' || meta.column_default !== null || meta.is_identity === 'YES') continue;

      const isLegacyPk = Boolean(tablePkCols?.has(existingColName));
      try {
        if (!isLegacyPk) {
          await adapter.exec(`ALTER TABLE "${table}" ALTER COLUMN "${existingColName}" DROP NOT NULL;`);
          meta.is_nullable = 'YES';
          console.warn(
            `[KRR GLOBAL] Relaxed obsolete legacy NOT NULL constraint on "${table}"."${existingColName}"`
          );
        } else {
          const fallbackExpr = legacyPkFallbackDefault(meta.data_type, meta.udt_name);
          if (fallbackExpr) {
            await adapter.exec(
              `ALTER TABLE "${table}" ALTER COLUMN "${existingColName}" SET DEFAULT ${fallbackExpr};`
            );
            meta.column_default = fallbackExpr;
            console.warn(
              `[KRR GLOBAL] Added non-colliding fallback DEFAULT on legacy PK column "${table}"."${existingColName}"`
            );
          }
        }
      } catch (err) {
        console.warn(
          `[KRR GLOBAL] Non-fatal legacy column relax warning on "${table}"."${existingColName}": ${(err as Error).message}`
        );
      }
    }

    // Pass 2c: Ensure existing expected NOT NULL columns with a schema DEFAULT actually have a DEFAULT set
    for (const [colName, colDef] of colsMap.entries()) {
      const meta = existingCols.get(colName);
      if (!meta || !isSafeIdent(colName)) continue;
      if (meta.is_nullable !== 'NO' || meta.column_default !== null || meta.is_identity === 'YES') continue;
      if (/\bserial\b/i.test(colDef)) continue;
      const defaultExpr = extractDefaultClause(colDef);
      if (!defaultExpr) continue;
      try {
        await adapter.exec(`ALTER TABLE "${table}" ALTER COLUMN "${colName}" SET DEFAULT ${defaultExpr};`);
        meta.column_default = defaultExpr;
      } catch (err) {
        console.warn(
          `[KRR GLOBAL] Non-fatal default backfill warning on "${table}"."${colName}": ${(err as Error).message}`
        );
      }
    }
  }

  // Pass 3: Run explicit ALTER TABLE ... ADD COLUMN statements from migrations
  for (const stmt of addColumnStmts) {
    try {
      await adapter.exec(stmt);
    } catch (err) {
      console.warn(`[KRR GLOBAL] Non-fatal column migration warning: ${(err as Error).message}`);
    }
  }

  // Pass 4: Create indexes idempotently
  for (const stmt of indexStmts) {
    try {
      await adapter.exec(
        `DO $$ BEGIN\n${stmt}\nEXCEPTION WHEN duplicate_table THEN NULL; WHEN duplicate_object THEN NULL; WHEN undefined_column THEN NULL; WHEN undefined_table THEN NULL;\nEND $$;`
      );
    } catch (err) {
      console.warn(`[KRR GLOBAL] Non-fatal index migration warning: ${(err as Error).message}`);
    }
  }

  // Pass 5: Apply foreign key & unique constraints safely
  for (const stmt of constraintStmts) {
    try {
      await adapter.exec(
        `DO $$ BEGIN\n${stmt}\nEXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_column THEN NULL; WHEN undefined_table THEN NULL; WHEN foreign_key_violation THEN NULL; WHEN datatype_mismatch THEN NULL;\nEND $$;`
      );
    } catch (err) {
      console.warn(`[KRR GLOBAL] Non-fatal constraint migration warning: ${(err as Error).message}`);
    }
  }

  for (const stmt of otherStmts) {
    await adapter.exec(stmt);
  }
}
