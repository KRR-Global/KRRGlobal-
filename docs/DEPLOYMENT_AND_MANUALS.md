# KRR GLOBAL — Production Infrastructure Deployment & Administrator Manual

**Scope:** **KRR GLOBAL School Management Platform ONLY** (`https://krrglobal.online`, API `https://krrglobal.online/api`).  
**Strict Isolation Guarantee:** **MADECC GROUP** (`https://madeccgroup.online`) is an entirely separate project. Nothing in this codebase, DNS guide, database schema, or cloud storage touches MADECC GROUP.

---

## 1. Architecture Overview
- **Frontend:** React + TypeScript + Vite (`dist/`), served at edge on Vercel.
- **Backend:** Express (`server/app.ts`) running via Node (`server.ts` on local/VPS) and **Vercel Serverless Functions** (`api/[...route].ts` + `api/cron/reminders.ts`).
- **Primary Database:** **Neon PostgreSQL + Drizzle ORM** (`server/db/schema.ts`, `drizzle/0000_0001_krr_global_neon_baseline.sql`, `server/db/adapter.ts`). In production (`NODE_ENV=production`, `VERCEL=1`, or `DB_DRIVER=neon`), missing `DATABASE_URL` **fails closed** with no silent SQLite fallback.
- **Cloud File & Media Storage:** **Supabase Storage** (13 institutional buckets, private by default with signed URLs) + **Cloudinary** image optimization + private disk fallback in local dev (`private_storage/`).

---

## 2. Neon PostgreSQL Setup & SQLite Migration
1. Create a Neon project (`krr-global-prod`) and obtain:
   - **Pooled Connection String** (`DATABASE_URL`, with `?sslmode=require`)
   - **Direct Unpooled Connection String** (`DIRECT_URL`, with `?sslmode=require`)
2. Push/initialize schema (Drizzle baseline runs automatically on app start, or push manually):
   ```bash
   DATABASE_URL="postgresql://..." npm run db:push
   ```
3. Migrate existing SQLite data (`data/krr_global.db`) into Neon idempotently (automatically creates a verified pre-migration snapshot first):
   ```bash
   DATABASE_URL="postgresql://..." npm run db:migrate:neon -- --dry-run
   DATABASE_URL="postgresql://..." npm run db:migrate:neon
   ```
   - `data/krr_global.db` is preserved intact; a verified pre-upgrade backup snapshot is stored under `backups/pre_upgrade_sqlite_20261215/`.
   - All PostgreSQL `SERIAL` sequences are automatically synchronized (`setval(...)`) after migration so new inserts never collide.

---

## 3. Supabase Storage & Cloudinary Setup
1. Create a Supabase project (`krr-global-storage`) and copy `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_ANON_KEY`.
2. KRR GLOBAL uses **13 institutional buckets** (`student-documents`, `teacher-documents`, `parent-documents`, `school-documents`, `certificates`, `examination-documents`, `financial-documents`, `reports`, `generated-pdfs`, `profile-images`, `school-media`, `general-attachments`, `system-backups`).
   - Private buckets enforce signed URL download links (`GET /api/files/:uuid/signed-url` and authenticated proxy `GET /api/files/:uuid/download`); `school-media` is configured for public school branding/gallery media.
   - Once logged in as **Platform Super Admin**, open **Infrastructure & Cloud -> Supabase & Cloudinary** and click **Init 13 Supabase Buckets** to create all 13 buckets idempotently with MIME/size restrictions.
3. Configure **Cloudinary** (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) for raster image optimization (`jpg`, `png`, `webp`).
4. Supported document & media formats (validated via magic bytes, OOXML internal XML markers, OLE2 binary headers, and executable signature rejection):
   - `.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.csv`, `.ppt`, `.pptx`, `.txt`, `.rtf`, `.zip`, `.jpg`, `.jpeg`, `.png`, `.webp` (+ sanitized `.svg` logos).

---

## 4. Vercel Full-Stack Deployment & Namecheap DNS (`krrglobal.online`)
1. Import the KRR GLOBAL repository in Vercel (`Framework: Vite`, `Build: npm run build`, `Output: dist`).
2. Add Environment Variables from `.env.example` (`DB_DRIVER=neon`, `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLOUDINARY_*`, `APP_URL=https://krrglobal.online`, `INFRA_SECRET_KEY`, `CRON_SECRET`, `SMTP_*`, `GEMINI_API_KEY`). Leave `VITE_API_BASE_URL` empty for same-origin `https://krrglobal.online/api/*`.
3. In **Namecheap -> Domain List -> Manage `krrglobal.online` -> Advanced DNS**:
   - **A Record:** Host `@`, Value `76.76.21.21`
   - **CNAME Record:** Host `www`, Value `cname.vercel-dns.com`
   - Do **not** change any DNS records for `madeccgroup.online`.
4. Verify live endpoints:
   ```bash
   node scripts/verify_live_deployment.mjs https://krrglobal.online
   ```

---

## 5. Administrator Manual — Infrastructure & Cloud Control Centre
Only authorized **Platform Super Administrators** (`platform_super_admin`) can access the **Infrastructure & Cloud** tab in the Admin Dashboard (`/api/infrastructure/*`):
1. **Overview & Health:** Live DB driver (`NEON_POSTGRES` / `SQLITE_LOCAL_DEV`), pool metrics, Supabase/Cloudinary readiness, active sessions, email stats, and applied migrations.
2. **Neon DB & Migration:** Probe live SQL latency, inspect per-table row counts across all KRR GLOBAL tables, run dry-run audits, or trigger verified SQLite-to-Neon migration.
3. **Supabase & Cloudinary:** Initialize the 13 buckets, test connectivity, configure active storage policy (`AUTO` / `SUPABASE` / `LOCAL_PRIVATE`), max upload MB, signed URL TTL, upload/test multi-format files, and manage stored cloud objects.
4. **Auth, Security & Users:** Configure minimum password length, reset token TTL, session expiry hours, failed-login lockout threshold/duration; search users, suspend/reactivate accounts (protecting the last Super Admin), and review `user_login_history`.
5. **SMTP Email Server:** Configure encrypted database-backed SMTP overrides (AES-256-GCM at rest, masked in all reads) and send live test verification emails.
6. **API, Maintenance & Errors:** Toggle Maintenance Mode (returns HTTP 503 with custom message to general traffic while preserving Super Admin login and control endpoints), tune API rate limits, and inspect `system_error_logs`.
7. **Verified Backups & Audit:** Trigger full-database JSON snapshot backups with SHA-256 checksums, download verified snapshots, configure snapshot retention counts (`backup_retention_count`), and audit every infrastructure configuration change in `infrastructure_audit_logs`.
