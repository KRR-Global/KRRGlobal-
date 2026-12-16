/**
 * KRR GLOBAL — Local & Live Deployment Verification Script
 * Verifies SPA pages, API health, DB readiness, auth POST handling, public portals,
 * and optional live contact form submission against local VS Code (localhost:3000)
 * or deployed Vercel, Netlify, cPanel, InfinityFree, WordPress, or VPS instances.
 *
 * Usage:
 *   node scripts/verify_live_deployment.mjs
 *   node scripts/verify_live_deployment.mjs http://127.0.0.1:3000 --write-test
 *   node scripts/verify_live_deployment.mjs https://your-site.vercel.app --api https://api.yourdomain.com
 */

const args = process.argv.slice(2);
let appUrl = 'http://127.0.0.1:3000';
let apiUrl = '';
let writeTest = false;

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--api' && args[i + 1]) {
    apiUrl = args[++i];
  } else if (a === '--write-test') {
    writeTest = true;
  } else if (!a.startsWith('--')) {
    appUrl = a;
  }
}

appUrl = appUrl.replace(/\/+$/, '');
apiUrl = (apiUrl || appUrl).replace(/\/+$/, '');

let passed = 0;
let warned = 0;
let failed = 0;

function record(status, label, detail) {
  const tag = status === 'PASS' ? '[PASS]' : status === 'WARN' ? '[WARN]' : '[FAIL]';
  console.log(`${tag} ${label} — ${detail}`);
  if (status === 'PASS') passed++;
  else if (status === 'WARN') warned++;
  else failed++;
}

async function checkHtmlRoute(route) {
  const url = `${appUrl}${route}`;
  try {
    const res = await fetch(url, { redirect: 'follow' });
    const text = await res.text();
    if (res.ok && (text.includes('<div id="root"') || text.toLowerCase().includes('krr global'))) {
      record('PASS', `Frontend GET ${route}`, `HTTP ${res.status}`);
    } else {
      record('FAIL', `Frontend GET ${route}`, `HTTP ${res.status} (missing app shell)`);
    }
  } catch (err) {
    record('FAIL', `Frontend GET ${route}`, err instanceof Error ? err.message : String(err));
  }
}

async function checkJsonEndpoint(path, label, validateFn, optional = false) {
  const url = `${apiUrl}${path}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    const text = await res.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch {
      record(optional ? 'WARN' : 'FAIL', label, `HTTP ${res.status} did not return JSON`);
      return null;
    }
    if (!res.ok) {
      record(optional ? 'WARN' : 'FAIL', label, `HTTP ${res.status}: ${json.error || text.slice(0, 120)}`);
      return null;
    }
    const validationMsg = validateFn(json);
    if (validationMsg === true) {
      record('PASS', label, `HTTP ${res.status}`);
      return json;
    }
    record(optional ? 'WARN' : 'FAIL', label, String(validationMsg));
    return json;
  } catch (err) {
    record(optional ? 'WARN' : 'FAIL', label, err instanceof Error ? err.message : String(err));
    return null;
  }
}

async function checkAuthPostRejectsInvalidLogin() {
  const url = `${apiUrl}/api/auth/login`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: 'smoke-nonexistent@example.invalid', password: 'WrongPassword123!' }),
    });
    const text = await res.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch {
      record('FAIL', 'Auth POST /api/auth/login', `Expected JSON 401, received HTTP ${res.status} non-JSON`);
      return;
    }
    if (res.status === 401 || res.status === 400 || res.status === 429) {
      record('PASS', 'Auth POST /api/auth/login', `HTTP ${res.status} (${json.error || 'rejects invalid login cleanly'})`);
    } else {
      record('FAIL', 'Auth POST /api/auth/login', `Unexpected HTTP ${res.status}: ${text.slice(0, 120)}`);
    }
  } catch (err) {
    record('FAIL', 'Auth POST /api/auth/login', err instanceof Error ? err.message : String(err));
  }
}

async function checkContactWriteTest() {
  const url = `${apiUrl}/api/public/contact`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        inquiryType: 'GENERAL_SUPPORT',
        fullName: 'Live Deployment Verifier',
        email: 'verifier@krrglobal.example.org',
        phone: '+237600000000',
        schoolName: 'Verification Smoke Check',
        subject: '[LIVE-SMOKE-TEST] Deployment Verification',
        message: 'Automated deployment verification message verifying database persistence for contact forms.',
      }),
    });
    const json = await res.json();
    if (res.status === 201 && json.referenceCode) {
      record('PASS', 'Form Write POST /api/public/contact', `Persisted inquiry ${json.referenceCode}`);
    } else {
      record('FAIL', 'Form Write POST /api/public/contact', `HTTP ${res.status}: ${json.error || 'unexpected response'}`);
    }
  } catch (err) {
    record('FAIL', 'Form Write POST /api/public/contact', err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  console.log(`\nKRR GLOBAL Deployment Verification`);
  console.log(`Frontend URL: ${appUrl}`);
  console.log(`Backend API:  ${apiUrl}\n`);

  // 1. Frontend SPA routes (clean paths + legacy query routes)
  await checkHtmlRoute('/');
  await checkHtmlRoute('/about');
  await checkHtmlRoute('/features');
  await checkHtmlRoute('/academics');
  await checkHtmlRoute('/schools');
  await checkHtmlRoute('/pricing');
  await checkHtmlRoute('/faq');
  await checkHtmlRoute('/developers');
  await checkHtmlRoute('/privacy');
  await checkHtmlRoute('/contact');
  await checkHtmlRoute('/?view=academics');
  await checkHtmlRoute('/?view=schools');
  await checkHtmlRoute('/?view=contact');

  // 2. Backend API probes
  const health = await checkJsonEndpoint('/api/health', 'API Health GET /api/health', (j) =>
    j.ok === true ? true : `ok !== true (${JSON.stringify(j)})`
  );
  if (health) {
    console.log(
      `       -> DB: ${JSON.stringify(health.database)} (driver=${health.driver || 'unknown'}) | Storage: ${JSON.stringify(health.privateStorage)}`
    );
  }

  const boot = await checkJsonEndpoint('/api/auth/bootstrap-status', 'Bootstrap Status GET /api/auth/bootstrap-status', (j) =>
    typeof j.needsSetup === 'boolean' ? true : 'Missing needsSetup boolean'
  );
  if (boot) {
    console.log(`       -> needsSetup=${boot.needsSetup}, publicSchoolCount=${boot.publicSchoolCount}`);
  }

  await checkJsonEndpoint('/api/public/saas-portal', 'Public SaaS Storefront GET /api/public/saas-portal', (j) =>
    j.settings && Array.isArray(j.plans) ? true : 'Missing settings or plans array'
  );

  await checkJsonEndpoint('/api/public/schools', 'Public Schools Directory GET /api/public/schools', (j) =>
    Array.isArray(j.schools) ? true : 'Missing schools array'
  );

  await checkJsonEndpoint(
    '/api/public/developer-api/catalog',
    'Developer API Catalog GET /api/public/developer-api/catalog',
    (j) => (Array.isArray(j.plans) ? true : 'Missing plans array'),
    true
  );

  await checkAuthPostRejectsInvalidLogin();

  if (writeTest) {
    await checkContactWriteTest();
  } else {
    record('WARN', 'Form Write Smoke Test', 'Skipped (pass --write-test to submit a test contact inquiry)');
  }

  console.log(`\nSummary: ${passed} PASS, ${warned} WARN, ${failed} FAIL\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

main();
