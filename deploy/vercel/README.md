# KRR GLOBAL — Production Vercel + Neon + Supabase + Cloudinary Guide (`https://krrglobal.online`)

KRR GLOBAL runs full-stack on **Vercel** using the root `vercel.json`, Vite static build (`dist/`), and serverless Express entrypoint `api/[...route].ts` + cron worker `api/cron/reminders.ts` under your custom domain **`https://krrglobal.online`** (`https://krrglobal.online/api/*`).

> **Strict Separation Notice:** This configuration applies **only** to **KRR GLOBAL** (`krrglobal.online`). Do **not** alter, connect, or modify MADECC GROUP (`madeccgroup.online`).

## 1. Required Vercel Environment Variables
Add these in **Vercel Project Settings -> Environment Variables** (Production & Preview):

- `DB_DRIVER` = `neon`
- `DATABASE_URL` = Neon PostgreSQL pooled connection string (`postgresql://...?sslmode=require`)
- `DIRECT_URL` = Neon PostgreSQL direct connection string (`postgresql://...?sslmode=require`)
- `SUPABASE_URL` = `https://<your-project>.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` = Supabase Service Role key (server-side only)
- `SUPABASE_ANON_KEY` = Supabase anon key
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `APP_URL` = `https://krrglobal.online`
- `CORS_ALLOWED_ORIGINS` = `https://krrglobal.online,https://www.krrglobal.online`
- `INFRA_SECRET_KEY` = Random 32+ char high-entropy secret (for encrypting Admin SMTP overrides)
- `CRON_SECRET` = Random 32+ char secret (used by Vercel Cron to authorize `/api/cron/reminders`)
- Leave `VITE_API_BASE_URL` **empty** on same-origin Vercel deployment (requests hit `/api/*` directly on `krrglobal.online`).

## 2. Namecheap DNS Configuration (`krrglobal.online` ONLY)
In Namecheap **Domain List -> Manage `krrglobal.online` -> Advanced DNS**:
1. Add **A Record**: Host `@`, Value `76.76.21.21`, TTL `Automatic`
2. Add **CNAME Record**: Host `www`, Value `cname.vercel-dns.com`, TTL `Automatic`
3. In Vercel **Project Settings -> Domains**, add `krrglobal.online` and `www.krrglobal.online` and wait for SSL verification.

## 3. Initial Data Cutover (SQLite -> Neon PostgreSQL)
Before deploying production, run locally with `.env` pointing to your Neon `DATABASE_URL`:
```bash
npm run db:migrate:neon -- --dry-run
npm run db:migrate:neon
```
Then deploy Vercel (`git push` or `vercel --prod`) and verify:
```bash
node scripts/verify_live_deployment.mjs https://krrglobal.online
```
