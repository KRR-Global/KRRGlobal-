ALTER TABLE "infrastructure_settings" ADD COLUMN IF NOT EXISTS "primary_domain_url" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "infrastructure_settings" ADD COLUMN IF NOT EXISTS "allowed_origins_json" text NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE "infrastructure_settings" ADD COLUMN IF NOT EXISTS "api_base_url_override" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "infrastructure_settings" ADD COLUMN IF NOT EXISTS "contact_recipient_email" text NOT NULL DEFAULT '';
