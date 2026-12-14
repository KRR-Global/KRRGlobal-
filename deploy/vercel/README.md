# KRR GLOBAL — Vercel Deployment Guide

Vercel hosts the React/Vite frontend (`dist/`) cleanly at global edge speeds. Connect it to your KRR GLOBAL backend running on **cPanel (PHP or Node.js), Linux VPS, or Cloud Run**.

## Method 1: Deploy Directly from GitHub (Recommended — Zero Config Edits)
1. Push your project to GitHub.
2. In Vercel -> **Add New Project** -> Import your GitHub repository.
3. Root `vercel.json` automatically sets:
   - Framework: `Vite`
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. In Vercel **Project Settings -> Environment Variables**, add:
   - `VITE_API_BASE_URL` = `https://api.yourdomain.com` (the URL of your PHP cPanel or Node.js backend, with **no trailing slash**).
5. On your backend server `.env`, add your Vercel URL to `CORS_ALLOWED_ORIGINS`:
   ```env
   CORS_ALLOWED_ORIGINS="https://your-project.vercel.app,https://school.yourdomain.com"
   ```
6. Redeploy Vercel after saving `VITE_API_BASE_URL` (Vite injects `VITE_*` variables at build time).

## Method 2: Optional Same-Origin `/api/*` Proxy
If you prefer calling `/api/*` on your Vercel domain instead of `VITE_API_BASE_URL`, add this rewrite **above** the `/((?!api/).*)` SPA rewrite inside `vercel.json`:
```json
{
  "source": "/api/(.*)",
  "destination": "https://api.yourdomain.com/api/$1"
}
```
