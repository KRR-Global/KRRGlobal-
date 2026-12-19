import fs from 'fs';
import path from 'path';
import { db, getDatabaseAdapter, STORAGE_BASE_DIR } from '../db.ts';
import type { KrrDatabaseAdapter } from '../db/adapter.ts';
import { ALL_TABLES_IN_FK_ORDER } from '../db/schema.ts';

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

export async function migrateSqliteToPostgres(_options?: {
  sourceDbPath?: string;
  targetAdapter?: KrrDatabaseAdapter;
  dryRun?: boolean;
}): Promise<MigrationReport> {
  throw new Error(
    'SQLite has been completely removed from KRR GLOBAL. This platform runs exclusively on PostgreSQL (Neon PostgreSQL in production and embedded PGlite PostgreSQL in local development/tests).'
  );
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
      // skip table if missing before baseline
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
