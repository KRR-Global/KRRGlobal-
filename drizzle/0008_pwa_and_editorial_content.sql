ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "pwa_settings_json" text NOT NULL DEFAULT '{}';
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "editorial_guides_json" text NOT NULL DEFAULT '[]';
