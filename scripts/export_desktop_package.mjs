import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = process.cwd();
const OUT_ROOT = path.join(ROOT, 'deploy_packages');
const DESKTOP_DIR = path.join(OUT_ROOT, 'krr-global-desktop-workspace');
const DESKTOP_ZIP = path.join(OUT_ROOT, 'krr-global-desktop-workspace.zip');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyTree(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function createPrivateStorageSkeleton(targetDir) {
  const dirs = [
    'proofs',
    'receipts',
    'documents',
    'branding',
    'signatures',
    'scanner_uploads',
    'saas_proofs',
    'dev_proofs',
  ];
  ensureDir(targetDir);
  for (const d of dirs) {
    ensureDir(path.join(targetDir, d));
  }
  fs.writeFileSync(
    path.join(targetDir, '.htaccess'),
    'Options -Indexes\n<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n'
  );
  fs.writeFileSync(path.join(targetDir, 'index.php'), "<?php http_response_code(403); exit;\n");
  fs.writeFileSync(path.join(targetDir, '.gitkeep'), '');
}

function main() {
  // Always ensure WordPress ZIP archives are freshly built before exporting
  execFileSync('node', [path.join(ROOT, 'scripts/package_wordpress.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
  });

  fs.rmSync(DESKTOP_DIR, { recursive: true, force: true });
  fs.rmSync(DESKTOP_ZIP, { force: true });
  ensureDir(DESKTOP_DIR);

  const rootFiles = [
    '.env.example',
    '.gitignore',
    'COMPLETE_PRODUCTION_TESTING_AND_HANDOVER_GUIDE.md',
    'DESKTOP_VSCODE_GITHUB_AND_WORDPRESS_GUIDE.md',
    'index.html',
    'metadata.json',
    'netlify.toml',
    'package.json',
    'package-lock.json',
    'server.ts',
    'tsconfig.json',
    'vercel.json',
    'vite.config.ts',
    'bun.lock',
  ];

  for (const file of rootFiles) {
    const src = path.join(ROOT, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(DESKTOP_DIR, file));
    }
  }

  const dirsToCopy = [
    '.github',
    '.vscode',
    'KRR-GLOBAL-WORDPRESS',
    'deploy',
    'docs',
    'php-core',
    'scripts',
    'server',
    'src',
    'tests',
  ];

  for (const dir of dirsToCopy) {
    copyTree(path.join(ROOT, dir), path.join(DESKTOP_DIR, dir));
  }

  // Create clean data/ and private_storage/ skeletons (no dev WAL/SHM or unrequested live secrets)
  ensureDir(path.join(DESKTOP_DIR, 'data'));
  fs.writeFileSync(path.join(DESKTOP_DIR, 'data', '.gitkeep'), '');
  createPrivateStorageSkeleton(path.join(DESKTOP_DIR, 'private_storage'));

  // Package single compressed archive ready to download to Desktop and unzip in VS Code
  const pyZip = `
import os, sys, zipfile
parent_dir, folder_name, out_zip = sys.argv[1], sys.argv[2], sys.argv[3]
base = os.path.join(parent_dir, folder_name)
with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, dirs, files in os.walk(base):
        dirs.sort()
        files.sort()
        for f in files:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, parent_dir)
            zf.write(full, rel)
`;
  execFileSync('python3', ['-c', pyZip, OUT_ROOT, 'krr-global-desktop-workspace', DESKTOP_ZIP], {
    stdio: 'inherit',
  });

  const zipBytes = fs.statSync(DESKTOP_ZIP).size;
  console.log(`Clean VS Code & GitHub-ready Desktop export generated:`);
  console.log(`  Folder: ${DESKTOP_DIR}`);
  console.log(`  ZIP:    ${DESKTOP_ZIP} (${(zipBytes / (1024 * 1024)).toFixed(2)} MB)`);
}

main();
