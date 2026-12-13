# KRR GLOBAL — Complete Testing, Deployment, Maintenance & Handover Guide

**No coding is required to operate, customize, test, or hand over this platform.**
Every branding setting, pricing plan, Mobile Money account, bilingual school website page, academic structure, and contact inbox is managed directly from your web dashboards.

---

## 1. Platform Architecture & Public Pages Overview

| Public Route / View | Purpose | Connected Backend |
| :--- | :--- | :--- |
| `/` | Commercial SaaS Homepage, Features, Pricing, Onboarding Guide, FAQ, Verification Hub & Direct Contact Form | `/api/public/saas-portal` |
| `/?view=academics` | Bilingual (EN/FR) Anglophone & Francophone General + Technical Curriculum Showcase | `/api/public/saas-portal` |
| `/?view=schools` | Searchable Public Partner Schools Directory & Direct School Microsite Links | `/api/public/schools` |
| `/?view=contact` | Dedicated Contact & Support Desk Form (`INQ-YYYY-XXXXXX` tracking reference + email notification) | `POST /api/public/contact` |
| `/?school=<slug>` | Individual School Microsite (Hero, CMS Pages, Fee Schedule, Events, Online Admissions CTA, Verify Tab) | `/api/public/schools/:slug` |
| `/?page=verify&code=...` | Public Anti-Fraud Official Receipt & Digital Report Card QR Verification | `/api/public/verify-receipt/:code` & `/api/public/verify-report-card/:code` |
| Developer Portal (modal/link) | Commercial Developer API Plans, Registration, MoMo Checkout, Scoped Keys & `/api/v1/openapi.json` | `/api/public/developer-api/catalog` & `/api/developer/*` |

---

## 2. How to Test Everything Locally in VS Code

### Step 1: Install & Start the Local Server
1. Open the project folder in **VS Code** (`File -> Open Folder...`).
2. Open the VS Code Terminal (`Ctrl + \`` on Windows/Linux, `Cmd + \`` on macOS) and run:
   ```bash
   npm install
   cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
   npm run dev
   ```
3. Wait until you see `KRR GLOBAL running on http://localhost:3000`. Open `http://localhost:3000` in your browser.

### Step 2: Run the Automated Full-System Test Suites (Zero Manual Effort)
Run these commands in the VS Code terminal to verify database persistence, security rules, and HTTP routes automatically:
```bash
npm run lint                                        # Checks TypeScript types
npm test                                            # Runs Sections 1–44 full-stack automated test suite
npm run test:live                                   # Probes live local server routes & API health
npm run test:live -- http://127.0.0.1:3000 --write-test   # Also submits a live contact inquiry to SQLite
```

### Step 3: Complete Browser Walkthrough Checklist (Registrations, Logins & All Forms)

1. **Test Super Admin First-Time Claim & Allowlist Enforcement:**
   - Click **Sign In / Claim Admin** on the homepage.
   - **Negative security check:** Try claiming with any non-authorized email (for example `random@example.com`). Confirm it is blocked (`403`).
   - **Authorized claim:** Register using one of the **3 authorized Super Admin emails**:
     - `kreboy603@gmail.com`
     - `archinova360@gmail.com`
     - `madeccco@gmail.com`
   - Confirm you land in the **SaaS Control Center**.

2. **Test the Public Contact Inquiry Form & Admin Inbox:**
   - Open `http://localhost:3000/?view=contact` (in an Incognito/logged-out window or after signing out).
   - Submit the **Send a Direct Inquiry** form -> verify a green confirmation banner displays your `INQ-2026-...` reference number.
   - Sign back in as Super Admin -> **SaaS Control Center -> Contact Inquiries** -> verify the inquiry appears as `NEW`, add a note, and click **Mark Resolved**.

3. **Test School Onboarding Registration (7 Steps + Mobile Money Proof + Tracker):**
   - Sign out -> click **Register Your School** (or select any plan on the pricing table).
   - Complete school details, administrator account, and submit -> note your `APP-2026-...` number.
   - **Security check:** Try logging in with that new school admin email **before** approval -> confirm login is blocked while pending payment.
   - Upload a test PNG/JPG Mobile Money screenshot and unique transaction reference (e.g., `MOMO-TEST-1001`).
   - Open **Track Application** with `APP-2026-...` + admin email -> confirm status shows `PAYMENT_UNDER_REVIEW`.
   - Sign in as Super Admin -> **SaaS Control Center -> School Applications** -> click **Confirm Payment & Activate School**.
   - Sign out and log in as the newly activated School Owner -> confirm full school portal access!

4. **Test School Setup, Parent Registration, Student Admission & Bursar Receipt:**
   - Inside the new School Admin dashboard:
     - Configure **Mobile Money Receiving Accounts** (`MTN_MOMO` / `ORANGE_MONEY`).
     - Add an Academic Year, Class (e.g., `Form 1`), Subject, and Fee Schedule.
   - Copy your school public link `http://localhost:3000/?school=<your-school-slug>` and open it in an **Incognito browser window**.
   - Click **Admissions -> Register Parent & Apply Online**.
   - Register a Parent account -> confirm automatic sign-in to the **Parent Portal** -> submit an **Online Student Admission** -> verify it appears in the School Admin **Admissions** queue.
   - Approve & Enroll the student -> verify an invoice is generated -> in the Parent Portal, submit an **MTN MoMo / Orange Money Payment Proof** -> in the School Admin **Finance & Bursar** tab, confirm the payment -> download the **Official PDF Receipt** and verify its QR code on `http://localhost:3000/?page=verify`.

5. **Test Teacher Provisioning, Marks Workflow & Report Card Scanner:**
   - As School Admin -> **Teachers & Marks** -> create a teacher account and assign them to a Class + Subject.
   - Sign in as that teacher in Incognito -> verify they ONLY see their assigned class/subject -> enter marks -> click **Submit Marks**.
   - As School Admin -> **Review & Publish Marks** -> download the student **Digital Report Card PDF** and test verification in the **Report Card Scanner**.

6. **Test Commercial Developer API Registration & Key Usage:**
   - Open **Developer API** from the footer or header -> register a developer account -> submit a plan order -> approve as Super Admin -> generate a scoped `krr_live_*` API key -> copy the `curl` test shown in the Developer Portal and verify `/api/v1/schools` returns HTTP `200` with `X-RateLimit-Limit` headers.

---

## 3. Deploying & Testing Live on Every Platform

### Important Rule for Static Hosts (Vercel & Netlify)
**Vercel** and **Netlify** host the high-speed React frontend (`dist/`). They do **not** run local SQLite or PHP natively on static plans.
Therefore, pair Vercel or Netlify with one KRR GLOBAL backend hosted on **cPanel (PHP or Node.js), Linux VPS, or Cloud Run**:
1. Deploy your backend first (e.g., `https://api.yourdomain.com`).
2. In Vercel or Netlify **Environment Variables**, set:
   ```env
   VITE_API_BASE_URL=https://api.yourdomain.com
   ```
   *(No trailing slash.)*
3. In your backend `.env`, allow your frontend domain in CORS:
   ```env
   CORS_ALLOWED_ORIGINS="https://your-site.vercel.app,https://your-site.netlify.app,https://yourdomain.com"
   ```

---

### A. GitHub (CI/CD Source Repository)
1. Push your workspace to GitHub (`.gitignore` already excludes `.env`, `data/*.db*`, `private_storage/*`, and `backups/`).
2. Open your repository **Actions** tab on GitHub -> verify **KRR GLOBAL CI & Multi-Host Build** passes TypeScript lint, production build, all 44 automated tests, WordPress packaging, deployment packaging, and `php -l` syntax checks across all PHP files.

### B. Vercel Live Deployment & Verification
1. Import your GitHub repository in Vercel (**root `vercel.json`** configures Vite, headers, and SPA rewrites automatically).
2. Add `VITE_API_BASE_URL=https://api.yourdomain.com` in **Project Settings -> Environment Variables**, then click **Redeploy**.
3. Test live from your VS Code terminal:
   ```bash
   npm run test:live -- https://your-project.vercel.app --api https://api.yourdomain.com --write-test
   ```

### C. Netlify Live Deployment & Verification
1. Connect your GitHub repository in Netlify (**root `netlify.toml`** builds `dist/` automatically), OR drag-and-drop `deploy_packages/netlify-static/`.
2. Add `VITE_API_BASE_URL=https://api.yourdomain.com` under **Site configuration -> Environment variables**, then trigger a new deploy.
3. Test live from your VS Code terminal:
   ```bash
   npm run test:live -- https://your-site.netlify.app --api https://api.yourdomain.com --write-test
   ```

### D. cPanel & All Registrars (GoDaddy, Namecheap, Hostinger, Bluehost, SiteGround, DirectAdmin, Plesk)
Run `npm run package:deployments` locally first.
- **Mode A — Standard Shared PHP Hosting (`deploy_packages/cpanel-php-bundle/`):**
  1. Create a MySQL database + user in cPanel **MySQL Database Wizard**.
  2. In **phpMyAdmin**, import these 7 files **in exact order**:
     - `php-core/database/schema_mysql.sql`
     - `php-core/database/migrations/002_expanded_academics_fees_branding_scanner_mysql.sql`
     - `php-core/database/migrations/003_operations_hr_portal_resources_mysql.sql`
     - `php-core/database/migrations/004_saas_subscriptions_onboarding_mysql.sql`
     - `php-core/database/migrations/005_teacher_management_assessments_mysql.sql`
     - `php-core/database/migrations/006_commercial_developer_api_mysql.sql`
     - `php-core/database/migrations/007_contact_inquiries_and_sessions_mysql.sql`
  3. Upload `krr_core/` outside `public_html/` (or inside `public_html/krr_core/` on restricted hosts) and upload `public_html/*` (including `.htaccess`) into `public_html/`.
  4. Enable PHP 8.2+ (`pdo`, `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, `json`), copy `krr_core/.env.example` -> `.env` and enter DB + `APP_URL` + `CORS_ALLOWED_ORIGINS`.
  5. Visit `https://yourdomain.com/install.php` -> run DB test -> click **Lock Production Installer**.
  6. Test live:
     ```bash
     npm run test:live -- https://yourdomain.com --write-test
     ```
- **Mode B — cPanel with Node.js Selector (Full Feature Parity):**
  - Follow `deploy/cpanel/README.md` Mode B (Node 22, `npm ci && npm run build`, startup `node_modules/.bin/tsx server.ts`).

### E. InfinityFree (`deploy_packages/infinityfree-htdocs/`)
1. Import MySQL files `001–007` in VistaPanel phpMyAdmin.
2. Upload `deploy_packages/infinityfree-htdocs/` into `htdocs/`.
3. Copy `htdocs/krr_core/.env.example` -> `.env` with InfinityFree SQL host, DB credentials, `APP_URL`, and `CRON_SECRET`.
4. Visit `https://your-domain/install.php`, verify tables `001–007`, and lock installer.
5. Configure [cron-job.org](https://cron-job.org) to `POST https://your-domain/api/cron/reminders` with header `Authorization: Bearer <CRON_SECRET>`.
6. Verify live: `npm run test:live -- https://your-domain --write-test`.

### F. WordPress (`KRR-GLOBAL-WORDPRESS/`)
1. In WordPress Admin (`/wp-admin/`):
   - **Plugins -> Add New Plugin -> Upload Plugin**: install & activate `KRR-GLOBAL-WORDPRESS/plugins/krr-global-school-management.zip` FIRST.
   - Install desired optional modules from `KRR-GLOBAL-WORDPRESS/plugins/optional-modules/` (`krr-global-virtual-builder.zip`, `krr-global-virtual-campus-suite.zip`, `krr-global-report-card-scanner.zip`). *(Do NOT install `krr-global-bridge.zip` while the Core Plugin is active.)*
   - **Appearance -> Themes -> Add New Theme -> Upload Theme**: install & activate `KRR-GLOBAL-WORDPRESS/theme/krr-global-theme.zip`.
2. Open **KRR GLOBAL -> Setup Wizard** in `wp-admin` -> verify checks -> pick **WordPress-Native Mode** (or **Connected Bridge Mode** if connecting to an external KRR server) -> click **Complete Setup & Save Configuration**.
3. To migrate existing Node.js/SQLite data non-destructively: run `npm run export:wp`, then upload the JSON snapshot under **KRR GLOBAL -> Data Migration** (dry-run first).
4. Test live WordPress pages: open your Portal Page, School Profile (`/school/<slug>/`), run a Contact Inquiry, Test Parent Signup, and confirm Super Admin login works using one of the 3 allowlisted emails.

---

## 4. Customizing & Editing Without Writing Code

| What You Want to Change | Where to Edit Directly in the Dashboard |
| :--- | :--- |
| **Platform Name, Tagline (EN/FR), Support Email/Phone, Address** | Super Admin -> **SaaS Control Center -> Platform & SEO Settings** |
| **Homepage Sections, Pricing Plans, MoMo Receiving Numbers, AdSense** | Super Admin -> **SaaS Control Center -> Subscription Plans / Public Portal CMS** |
| **View & Reply to Public Contact Inquiries** | Super Admin -> **SaaS Control Center -> Contact Inquiries** |
| **Developer API Prices, Quotas, Keys & Orders** | Super Admin -> **Developer API Marketplace** |
| **School Name, Logo, Colors, Stamp, Digital Signature** | School Admin -> **School Website & Branding / Settings** |
| **26 Bilingual School Public Pages (Home, About, Admissions, Fees, etc.)** | School Admin -> **Website CMS** (or **KRR Virtual Builder** in WordPress) |
| **Classes, Subjects, General/Technical Trades, Streams, Fees** | School Admin -> **Academics & Curriculum / Finance & Fees** |
| **Enable/Disable Library, Transport, Boarding, Messaging** | School Admin -> **Module Settings** |

---

## 5. Maintenance, Backups, Security & Handover Checklist

### Routine Backups (Non-Destructive)
- **Node.js / SQLite Hosts:** Run `npm run backup` (or set daily cron `0 2 * * *`). Snapshots are saved under `backups/krr-backup-YYYY-MM-DD.../` containing a consistent `krr_global.db` copy plus `private_storage/` proofs and official receipts.
- **cPanel / InfinityFree / WordPress MySQL Hosts:** Schedule weekly **cPanel -> Backup** or `mysqldump` exports of your database AND zip backups of `private_storage/` / `wp-content/uploads/`.

### Restoring Safely
- **Node.js/SQLite:** Stop the server, copy the backed-up `krr_global.db` into `data/krr_global.db` and `private_storage/` back into `private_storage/`, then start the server.
- **MySQL/WordPress:** Import the `.sql` dump into a fresh or restored database and restore `private_storage/`.

### Security & Credential Rotation
- Never commit `.env`, `data/*.db*`, `private_storage/*`, or `backups/` to GitHub.
- Rotate `ADMIN_BOOTSTRAP_PASSCODE`, `CRON_SECRET`, `SMTP_PASS`, and `WHATSAPP_ACCESS_TOKEN` quarterly in your host's `.env` or environment variables panel.
- Keep `install.php` locked (`private_storage/.install.lock`) or deleted on live PHP servers.
- Super Admin access is strictly restricted to: `kreboy603@gmail.com`, `archinova360@gmail.com`, `madeccco@gmail.com` (only modifiable via server `SUPER_ADMIN_ALLOWLIST_EMAILS`).

### Handover Package Checklist (For New Owner / School Administrator / Ops Team)
Before handing over the platform, confirm all items below are delivered securely (never send passwords inside Git):

| Handover Item | Location / Action | Verified |
| :--- | :--- | :--- |
| Clean Desktop & VS Code Project Archive | `deploy_packages/krr-global-desktop-workspace.zip` (`npm run export:desktop`) | [ ] |
| GitHub Repository Access & Green CI | `.github/workflows/ci.yml` passing | [ ] |
| Super Admin Account Claimed & Password Stored in Password Manager | One or more of the 3 allowlisted emails | [ ] |
| Live Platform URL + Backend API URL (`VITE_API_BASE_URL`) | Recorded with DNS/SSL renewal dates | [ ] |
| Database Access & Last Verified Backup | `backups/` or cPanel/WordPress MySQL dump | [ ] |
| MTN MoMo & Orange Money Receiving Account Numbers | Verified in SaaS Settings & School Settings | [ ] |
| Automated Payment Reminder Cron Active | `cron_reminders.php` or `/api/cron/reminders` | [ ] |
| Live Verification Passed | `npm run test:live -- https://your-live-url --write-test` | [ ] |
