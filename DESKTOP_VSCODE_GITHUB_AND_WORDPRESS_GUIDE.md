# KRR GLOBAL — Desktop Export, VS Code Editing, GitHub Publishing & WordPress Upload Guide

This guide explains how to:
1. Upload the WordPress Theme and Plugins (`KRR-GLOBAL-WORDPRESS/`) to WordPress.
2. Export the complete platform cleanly to your desktop and edit/run it in VS Code with every feature preserved.
3. Publish cleanly to GitHub and deploy to production hosts.

> For step-by-step **local & live form/login testing**, **Vercel/Netlify/cPanel/InfinityFree/WordPress live verification**, **no-code customization**, **backup/restore**, and **handover**, also see **`COMPLETE_PRODUCTION_TESTING_AND_HANDOVER_GUIDE.md`**.

---

## Part 1: How to Upload to WordPress Right Now

All installable WordPress `.zip` packages are stored under `KRR-GLOBAL-WORDPRESS/` (and mirrored inside `deploy_packages/wordpress-plugin/`):

| Package File | Where to Upload in WordPress (`wp-admin`) | Purpose |
| :--- | :--- | :--- |
| `KRR-GLOBAL-WORDPRESS/plugins/krr-global-school-management.zip` | **Plugins -> Add New Plugin -> Upload Plugin** | **Install First.** Core multi-school SaaS, auth/allowlist, admissions, fees/installments, Mobile Money verification, receipts, signatures, marks, report cards, attendance, notifications, and Guided Setup Wizard. |
| `KRR-GLOBAL-WORDPRESS/plugins/optional-modules/krr-global-virtual-builder.zip` | **Plugins -> Add New Plugin -> Upload Plugin** | Visual drag-and-drop page/site builder (Media Library picker, Desktop/Tablet/Mobile preview, drafts, live publish, revision revert, global styles). |
| `KRR-GLOBAL-WORDPRESS/plugins/optional-modules/krr-global-virtual-campus-suite.zip` | **Plugins -> Add New Plugin -> Upload Plugin** | Optional Library, Transport Routes, and Boarding modules. |
| `KRR-GLOBAL-WORDPRESS/plugins/optional-modules/krr-global-report-card-scanner.zip` | **Plugins -> Add New Plugin -> Upload Plugin** | Optional SHA-256 report card integrity verification scanner. |
| `KRR-GLOBAL-WORDPRESS/theme/krr-global-theme.zip` | **Appearance -> Themes -> Add New Theme -> Upload Theme** | Public bilingual EN/FR theme, Virtual Builder integration, `/school/{slug}/` school profiles, SEO, and strict public-only ads. |
| `KRR-GLOBAL-WORDPRESS/plugins/integration-bridge/krr-global-bridge.zip` | **Plugins -> Add New Plugin -> Upload Plugin** | **Use ONLY if you do NOT install the Core Plugin** and only want WordPress to embed/proxy an external KRR Node/PHP server. |

### Exact WordPress Upload Order (4 Steps)
1. Log into your WordPress Admin Dashboard (`/wp-admin/`).
2. Go to **Plugins -> Add New Plugin -> Upload Plugin**, upload `krr-global-school-management.zip`, click **Install Now**, then **Activate Plugin**.
3. Upload and activate any optional module ZIPs you want (recommended: `krr-global-virtual-builder.zip`), keeping `krr-global-bridge.zip` **uninstalled** if the Core Plugin is active.
4. Go to **Appearance -> Themes -> Add New Theme -> Upload Theme**, upload `krr-global-theme.zip`, click **Install Now**, then **Activate**.
5. Open **KRR GLOBAL -> Setup Wizard** in `wp-admin`:
   - Review all 13 live environment, database, storage, plugin, cron, and SSL readiness checks.
   - Choose **WordPress-Native Mode** (standalone WordPress + MySQL) OR **Connected Bridge Mode** (connects to an external KRR Node.js/PHP backend).
   - Select default language (`English` or `Français`), check **Auto-Create Standard Portal Pages**, and click **Complete Setup & Save Configuration**.

### Moving Existing Node.js/SQLite Data to WordPress (Non-Destructive)
- Run `npm run export:wp` to create a SHA-256 verified JSON snapshot under `backups/krr-wp-migration-snapshot-*.json`.
- In WordPress, go to **KRR GLOBAL -> Data Migration** (requires one of the 3 allowlisted Super Admin emails: `kreboy603@gmail.com`, `archinova360@gmail.com`, or `madeccco@gmail.com`), run a **Dry-Run** first, and then import safely without overwriting existing records.

---

## Part 2: Exporting to Your Desktop & Editing in VS Code

### Option A: Clean Desktop Bundle (Ready for VS Code & GitHub)
A pre-built, clean desktop bundle is generated at:
- **Folder:** `deploy_packages/krr-global-desktop-workspace/`
- **Single ZIP:** `deploy_packages/krr-global-desktop-workspace.zip`

To regenerate it at any time, run:
```bash
npm run export:desktop
```

### Preserving Existing Local Database & Uploaded Proofs (Optional)
The clean desktop export excludes live database files and secrets for security. If you want to copy your existing live records and uploaded files to your desktop:
1. Run `npm run backup` first to create a verified SQLite snapshot inside `backups/krr-backup-.../`.
2. Copy `backups/krr-backup-.../krr_global.db` into `data/krr_global.db` on your desktop.
3. Copy `backups/krr-backup-.../private_storage/` into `private_storage/` on your desktop.

### Opening & Running in VS Code
1. Unzip `krr-global-desktop-workspace.zip` into a desktop folder (for example, `C:\Projects\krr-global` or `~/Projects/krr-global`).
2. Open **VS Code -> File -> Open Folder...** and select that folder.
3. Install the recommended workspace extensions when prompted (TypeScript, ESLint, Prettier, Tailwind CSS, PHP Intelephense).
4. Open the integrated terminal (`Ctrl + \`` or `Cmd + \``) and run:
   ```bash
   node -v        # Confirm Node.js 20.19+ or 22+ is installed
   npm install    # Installs all dependencies
   ```
5. Create your local environment file:
   - **macOS / Linux:** `cp .env.example .env`
   - **Windows PowerShell:** `Copy-Item .env.example .env`
   Edit `.env` to add your `GEMINI_API_KEY`, `APP_URL`, optional SMTP credentials, or optional WhatsApp Cloud API credentials.
6. Run and verify locally in VS Code:
   - **Development mode (Hot reload + API):** `npm run dev` -> open `http://localhost:3000`
   - **TypeScript check:** `npm run lint`
   - **Full automated acceptance suite (Sections 1–43):** `npm test`
   - **Production build & test run (Windows/macOS/Linux):**
     ```bash
     npm run build
     npm run start:prod
     ```
   - **F5 Debugging:** Press `F5` in VS Code to launch `Debug KRR GLOBAL Server (tsx)` from `.vscode/launch.json`.
   - **VS Code Tasks:** Open Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) -> `Tasks: Run Task` for 1-click Build, Lint, Test, WordPress ZIP rebuild, or Host bundle creation.

---

## Part 3: Publishing Cleanly to GitHub

Your `.gitignore` is already configured to:
- **Exclude** secrets (`.env*` except `.env.example`), `node_modules/`, `dist/`, `data/*.db*`, `private_storage/*` (keeping `.gitkeep`), `backups/`, `.aistudio/`, and `deploy_packages/`.
- **Keep** all source code, `.github/workflows/ci.yml`, `php-core/`, `deploy/`, and the 6 ready-to-upload WordPress `.zip` files under `KRR-GLOBAL-WORDPRESS/`.

### Step-by-Step GitHub Push
In your VS Code terminal inside the project folder:
```bash
git init
git branch -M main
git status          # Confirm NO .env, NO .db files, and NO node_modules appear!
git add .
git commit -m "Initial production release of KRR GLOBAL School Management SaaS and WordPress suite"
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

### What Happens Automatically on GitHub
Once pushed, `.github/workflows/ci.yml` automatically runs on every push/pull request to `main`:
1. `npm ci`
2. `npm run lint` (`tsc --noEmit`)
3. `npm run build` (`vite build`)
4. `npx tsx tests/acceptance.ts` (Full backend & API parity test suite)
5. `npm run package:wordpress` & `npm run package:deployments`
6. PHP 8.2 `php -l` syntax checks across every `.php` file in `php-core/` and `KRR-GLOBAL-WORDPRESS/source-code/`.

---

## Part 4: Building Host-Specific Production Bundles
Run `npm run package:deployments` in VS Code at any time to generate clean, zero-secret host bundles under `deploy_packages/`:
- `deploy_packages/netlify-static/` (Netlify static SPA + `netlify.toml`)
- `deploy_packages/vercel-static/` (Vercel SPA + `vercel.json`)
- `deploy_packages/cpanel-php-bundle/` (GoDaddy, Namecheap, Hostinger, Bluehost, DirectAdmin, Plesk)
- `deploy_packages/infinityfree-htdocs/` (`open_basedir`-safe InfinityFree bundle)
- `deploy_packages/wordpress-plugin/` (All 6 WordPress Theme & Plugin ZIPs + bridge source)
- `deploy_packages/vps-full/` (Full Node.js + PHP + Nginx bundle)
