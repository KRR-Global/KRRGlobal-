import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();

async function buildApi() {
  fs.mkdirSync(path.join(ROOT, 'api/cron'), { recursive: true });

  const shared = {
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    packages: 'external',
    logLevel: 'info',
  };

  await esbuild.build({
    ...shared,
    entryPoints: [path.join(ROOT, 'server/vercel/apiHandler.ts')],
    outfile: path.join(ROOT, 'api/index.mjs'),
  });

  await esbuild.build({
    ...shared,
    entryPoints: [path.join(ROOT, 'server/vercel/cronReminders.ts')],
    outfile: path.join(ROOT, 'api/cron/reminders.mjs'),
  });

  console.log('Vercel serverless ESM bundles built: api/index.mjs and api/cron/reminders.mjs');
}

buildApi().catch((err) => {
  console.error('Failed to build Vercel API bundles:', err);
  process.exit(1);
});
