import 'dotenv/config';
import path from 'path';
import { getDatabaseAdapter } from '../server/db.ts';
import { migrateSqliteToPostgres } from '../server/services/migrationService.ts';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const sourceArg = args.find((a) => a.startsWith('--source='));
  const sourceDbPath = sourceArg
    ? path.resolve(sourceArg.replace('--source=', ''))
    : path.resolve(process.cwd(), 'data/krr_global.db');

  console.log('================================================================');
  console.log('KRR GLOBAL — SQLite to Neon PostgreSQL Migration & Reconciliation');
  console.log('================================================================');
  console.log(`Source SQLite : ${sourceDbPath}`);
  console.log(`Mode          : ${dryRun ? 'DRY RUN' : 'LIVE MIGRATION'}`);

  const adapter = getDatabaseAdapter();
  console.log(`Target Driver : ${adapter.driver}`);

  if (!adapter.isPostgres) {
    console.error(
      'ERROR: Target database is not PostgreSQL. Set DATABASE_URL (Neon PostgreSQL) or DB_DRIVER=pglite.'
    );
    process.exit(1);
  }

  const report = await migrateSqliteToPostgres({
    sourceDbPath,
    targetAdapter: adapter,
    dryRun,
  });

  console.log(`Source SHA-256: ${report.sourceSha256}`);
  console.log(`Tables Checked: ${report.totalTablesChecked}`);
  console.log(`Matched Tables: ${report.matchedTablesCount}`);
  console.log(`Failed Tables : ${report.failedTablesCount}`);
  console.log(`Total Source  : ${report.totalSourceRows} rows`);
  console.log(`Total Target  : ${report.totalTargetRows} rows`);
  if (report.reportFilePath) {
    console.log(`Report File   : ${report.reportFilePath}`);
  }

  const nonZero = report.tables.filter((t) => t.sourceCount > 0 || !t.matched);
  if (nonZero.length > 0) {
    console.log('\nTable Summary:');
    for (const t of nonZero) {
      const status = t.matched ? 'OK' : `FAIL (${t.error || 'count mismatch'})`;
      console.log(
        `  - ${t.table.padEnd(32)} src=${String(t.sourceCount).padStart(5)} | dst=${String(
          t.targetAfterCount
        ).padStart(5)} | inserted=${String(t.insertedCount).padStart(5)} | ${status}`
      );
    }
  }

  await adapter.close();

  if (report.failedTablesCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
