import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();

async function buildApi() {
  fs.mkdirSync(path.join(ROOT, 'api/cron'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'netlify/functions'), { recursive: true });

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

  await esbuild.build({
    ...shared,
    entryPoints: [path.join(ROOT, 'server/netlify/apiHandler.ts')],
    outfile: path.join(ROOT, 'netlify/functions/api.mjs'),
  });

  console.log('Serverless ESM bundles built: api/index.mjs, api/cron/reminders.mjs, and netlify/functions/api.mjs');
}

buildApi().catch((err) => {
  console.error('Failed to build serverless API bundles:', err);
  process.exit(1);
});
