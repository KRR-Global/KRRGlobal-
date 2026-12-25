import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();

const OUT_FILES = [
  path.join(ROOT, 'api/index.mjs'),
  path.join(ROOT, 'api/cron/reminders.mjs'),
  path.join(ROOT, 'netlify/functions/api.mjs'),
];

function computeBuildId() {
  const commit = String(
    process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.COMMIT_REF ||
      process.env.GITHUB_SHA ||
      ''
  )
    .trim()
    .slice(0, 12);
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  return commit ? `${stamp}-${commit}` : `${stamp}-local`;
}

async function buildApi() {
  // Always wipe previously bundled serverless artifacts so stale code can never survive a deploy
  for (const file of OUT_FILES) {
    fs.rmSync(file, { force: true });
  }

  fs.mkdirSync(path.join(ROOT, 'api/cron'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'netlify/functions'), { recursive: true });

  const buildId = computeBuildId();
  const builtAt = new Date().toISOString();

  const shared = {
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    packages: 'external',
    logLevel: 'info',
    define: {
      'process.env.KRR_SERVER_BUILD_ID': JSON.stringify(buildId),
      'process.env.KRR_SERVER_BUILT_AT': JSON.stringify(builtAt),
    },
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

  console.log(
    `Serverless ESM bundles built cleanly (${buildId}): api/index.mjs, api/cron/reminders.mjs, and netlify/functions/api.mjs`
  );
}

buildApi().catch((err) => {
  console.error('Failed to build serverless API bundles:', err);
  process.exit(1);
});
