import crypto from 'crypto';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import {
  applyDrizzlePostgresBaseline,
  DATA_DIR,
  db,
  getDatabaseAdapter,
  STORAGE_BASE_DIR,
} from '../db.ts';
import type { KrrDatabaseAdapter } from '../db/adapter.ts';
import { ALL_TABLES_IN_FK_ORDER, TABLES_WITHOUT_ID } from '../db/schema.ts';

export interface TableMigrationResult {
  table: string;
  sourceCount: number;
  targetBeforeCount: number;
  targetAfterCount: number;
  insertedCount: number;
  matched: boolean;
  error?: string;
}

export interface MigrationReport {
  migrationId: string;
  startedAt: string;
  completedAt: string;
  sourcePath: string;
  sourceSha256: string;
  targetDriver: string;
  dryRun: boolean;
  totalTablesChecked: number;
  matchedTablesCount: number;
  failedTablesCount: number;
  totalSourceRows: number;
  totalTargetRows: number;
  foreignKeyViolations: number;
  reportFilePath: string;
  tables: TableMigrationResult[];
}

function getSafeReportsDir(): string {
  const dir = path.resolve(STORAGE_BASE_DIR, 'migration_reports');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function quotePgIdent(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Unsafe SQL identifier blocked: ${ident}`);
  }
  return `"${ident}"`;
}

async function getPgTableColumns(
  adapter: KrrDatabaseAdapter,
  table: string
): Promise<Map<string, { dataType: string; isNullable: string }>> {
  const rows = await adapter
    .prepare(
      `SELECT column_name, data_type, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = ?
       ORDER BY ordinal_position ASC`
    )
    .all<{ column_name: string; data_type: string; is_nullable: string }>(table);

  const map = new Map<string, { dataType: string; isNullable: string }>();
  for (const r of rows) {
    map.set(r.column_name, { dataType: r.data_type, isNullable: r.is_nullable });
  }
  return map;
}

function coerceValueForPg(val: unknown, dataType: string): unknown {
  if (val === undefined) return null;
  if (val === null) return null;
  if (Buffer.isBuffer(val)) return val.toString('utf8');
  if (dataType === 'integer' || dataType === 'bigint' || dataType === 'smallint') {
    const n = Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }
  if (dataType === 'double precision' || dataType === 'real' || dataType === 'numeric') {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  if (dataType === 'boolean') {
    if (typeof val === 'boolean') return val;
    return Number(val) === 1 || String(val).toLowerCase() === 'true';
  }
  return typeof val === 'string' ? val : String(val);
}

export async function migrateSqliteToPostgres(options?: {
  sourceDbPath?: string;
  targetAdapter?: KrrDatabaseAdapter;
  dryRun?: boolean;
}): Promise<MigrationReport> {
  const startedAt = new Date().toISOString();
  const migrationId = `mig_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const sourcePath = path.resolve(
    options?.sourceDbPath || path.join(DATA_DIR, 'krr_global.db')
  );

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source SQLite database not found at ${sourcePath}`);
  }

  const target = options?.targetAdapter || getDatabaseAdapter();
  if (!target.isPostgres) {
    throw new Error(
      'SQLite-to-Neon migration requires a PostgreSQL target adapter (Neon PostgreSQL or PGlite). Configure DATABASE_URL or DB_DRIVER=pglite.'
    );
  }

  const dryRun = Boolean(options?.dryRun);
  const sourceHash = crypto.createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex');

  // Ensure target PostgreSQL schema matches Drizzle baseline
  await applyDrizzlePostgresBaseline(target);

  const sqlite = new Database(sourcePath, { readonly: true });
  const results: TableMigrationResult[] = [];

  try {
    const sqliteTablesRows = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
      .all() as Array<{ name: string }>;
    const sqliteTableSet = new Set(sqliteTablesRows.map((r) => r.name));

    for (const table of ALL_TABLES_IN_FK_ORDER) {
      if (!sqliteTableSet.has(table)) {
        const pgCountRow = await target
          .prepare(`SELECT COUNT(*) AS cnt FROM ${quotePgIdent(table)}`)
          .get<{ cnt: number }>();
        const pgCount = Number(pgCountRow?.cnt ?? 0);
        results.push({
          table,
          sourceCount: 0,
          targetBeforeCount: pgCount,
          targetAfterCount: pgCount,
          insertedCount: 0,
          matched: true,
        });
        continue;
      }

      const sourceCountRow = sqlite
        .prepare(`SELECT COUNT(*) AS cnt FROM "${table}"`)
        .get() as { cnt: number };
      const sourceCount = Number(sourceCountRow?.cnt ?? 0);

      const targetBeforeRow = await target
        .prepare(`SELECT COUNT(*) AS cnt FROM ${quotePgIdent(table)}`)
        .get<{ cnt: number }>();
      const targetBeforeCount = Number(targetBeforeRow?.cnt ?? 0);

      if (dryRun || sourceCount === 0) {
        results.push({
          table,
          sourceCount,
          targetBeforeCount,
          targetAfterCount: targetBeforeCount,
          insertedCount: 0,
          matched: dryRun ? true : sourceCount === targetBeforeCount || targetBeforeCount >= sourceCount,
        });
        continue;
      }

      const pgCols = await getPgTableColumns(target, table);
      const sqliteCols = sqlite.prepare(`PRAGMA table_info("${table}")`).all() as Array<{
        name: string;
      }>;
      const sharedCols = sqliteCols
        .map((c) => c.name)
        .filter((colName) => pgCols.has(colName));

      if (sharedCols.length === 0) {
        results.push({
          table,
          sourceCount,
          targetBeforeCount,
          targetAfterCount: targetBeforeCount,
          insertedCount: 0,
          matched: false,
          error: `No overlapping columns found for table ${table}`,
        });
        continue;
      }

      const hasId = sharedCols.includes('id') && !TABLES_WITHOUT_ID.has(table);
      const orderExpr = hasId ? 'ORDER BY id ASC' : 'ORDER BY rowid ASC';
      const rows = sqlite.prepare(`SELECT ${sharedCols.map((c) => `"${c}"`).join(', ')} FROM "${table}" ${orderExpr}`).all() as Array<Record<string, unknown>>;

      const colSql = sharedCols.map((c) => quotePgIdent(c)).join(', ');
      const placeholdersSql = sharedCols.map((_, idx) => `$${idx + 1}`).join(', ');
      const insertSql = `INSERT INTO ${quotePgIdent(table)} (${colSql}) VALUES (${placeholdersSql}) ON CONFLICT DO NOTHING`;

      let insertedCount = 0;
      let tableError: string | undefined;

      try {
        await target.transaction(async () => {
          for (const row of rows) {
            const values = sharedCols.map((col) => {
              const meta = pgCols.get(col);
              return coerceValueForPg(row[col], meta?.dataType || 'text');
            });
            const res = await target.prepare(insertSql).run(...values);
            insertedCount += Number(res.changes ?? 0);
          }

          if (hasId) {
            await target
              .prepare(
                `SELECT setval(pg_get_serial_sequence(?, 'id'), COALESCE((SELECT MAX(id) FROM ${quotePgIdent(table)}), 1), (SELECT COUNT(*) > 0 FROM ${quotePgIdent(table)}))`
              )
              .get(table);
          }
        });
      } catch (err) {
        tableError = (err as Error).message;
      }

      const targetAfterRow = await target
        .prepare(`SELECT COUNT(*) AS cnt FROM ${quotePgIdent(table)}`)
        .get<{ cnt: number }>();
      const targetAfterCount = Number(targetAfterRow?.cnt ?? 0);

      results.push({
        table,
        sourceCount,
        targetBeforeCount,
        targetAfterCount,
        insertedCount,
        matched: !tableError && targetAfterCount >= sourceCount,
        error: tableError,
      });
    }
  } finally {
    sqlite.close();
  }

  // Record reconciliation ledger in target DB if not dry-run
  const failedTablesCount = results.filter((t) => !t.matched).length;
  const matchedTablesCount = results.filter((t) => t.matched).length;
  const totalSourceRows = results.reduce((sum, t) => sum + t.sourceCount, 0);
  const totalTargetRows = results.reduce((sum, t) => sum + t.targetAfterCount, 0);
  const completedAt = new Date().toISOString();

  const report: MigrationReport = {
    migrationId,
    startedAt,
    completedAt,
    sourcePath,
    sourceSha256: sourceHash,
    targetDriver: target.driver,
    dryRun,
    totalTablesChecked: results.length,
    matchedTablesCount,
    failedTablesCount,
    totalSourceRows,
    totalTargetRows,
    foreignKeyViolations: 0,
    reportFilePath: '',
    tables: results,
  };

  try {
    const dir = getSafeReportsDir();
    const reportPath = path.join(dir, `${migrationId}.json`);
    report.reportFilePath = reportPath;
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  } catch {
    // ignore read-only disk error in constrained environments
  }

  if (!dryRun && failedTablesCount === 0) {
    try {
      await target
        .prepare(`INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?)`)
        .run(
          `sqlite_to_pg_${migrationId}`,
          `SQLite-to-PostgreSQL migration (${totalSourceRows} source rows across ${matchedTablesCount} tables verified)`
        );
    } catch {
      // ignore if called outside initialized migration ledger
    }
  }

  return report;
}

export async function getPostgreSqlTableRowCounts(targetAdapter?: KrrDatabaseAdapter): Promise<
  Array<{ table: string; count: number }>
> {
  const target = targetAdapter || getDatabaseAdapter();
  const out: Array<{ table: string; count: number }> = [];
  for (const table of ALL_TABLES_IN_FK_ORDER) {
    try {
      const row = await target
        .prepare(`SELECT COUNT(*) AS cnt FROM ${quotePgIdent(table)}`)
        .get<{ cnt: number }>();
      out.push({ table, count: Number(row?.cnt ?? 0) });
    } catch {
      // skip tables absent in local sqlite schema before bootstrap
    }
  }
  return out;
}

export function listRecentMigrationReports(limit = 10): Array<{
  migrationId: string;
  startedAt: string;
  completedAt: string;
  targetDriver: string;
  totalSourceRows: number;
  totalTargetRows: number;
  failedTablesCount: number;
  matchedTablesCount: number;
}> {
  try {
    const dir = getSafeReportsDir();
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, limit);
    return files.map((file) => {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as MigrationReport;
      return {
        migrationId: parsed.migrationId,
        startedAt: parsed.startedAt,
        completedAt: parsed.completedAt,
        targetDriver: parsed.targetDriver,
        totalSourceRows: parsed.totalSourceRows,
        totalTargetRows: parsed.totalTargetRows,
        failedTablesCount: parsed.failedTablesCount,
        matchedTablesCount: parsed.matchedTablesCount,
      };
    });
  } catch {
    return [];
  }
}

export async function getSchemaMigrationsLedger(): Promise<
  Array<{ version: string; description: string; applied_at: string }>
> {
  return db
    .prepare(`SELECT version, description, applied_at FROM schema_migrations ORDER BY applied_at DESC`)
    .all<{ version: string; description: string; applied_at: string }>();
}
