-- 0011_permanent_cloud_and_infra_configs.sql
-- Adds permanent encrypted database storage columns for Supabase, Cloudinary,
-- Gemini, and Cron secrets on infrastructure_settings so Super Admin values
-- persist permanently in live Neon PostgreSQL with hosting env fallback.

ALTER TABLE infrastructure_settings
  ADD COLUMN IF NOT EXISTS supabase_url_override text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS supabase_service_role_key_encrypted text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cloudinary_cloud_name_override text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cloudinary_api_key_override text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cloudinary_api_secret_encrypted text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS gemini_api_key_encrypted text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cron_secret_encrypted text NOT NULL DEFAULT '';
