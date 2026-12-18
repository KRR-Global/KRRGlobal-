CREATE TABLE IF NOT EXISTS "super_admin_allowlist" (
  "id" serial PRIMARY KEY NOT NULL,
  "email" text NOT NULL UNIQUE,
  "full_name" text NOT NULL DEFAULT '',
  "is_active" integer NOT NULL DEFAULT 1,
  "email_verified" integer NOT NULL DEFAULT 0,
  "verification_token_hash" text DEFAULT '',
  "verification_expires_at" text,
  "last_login_at" text,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_super_admin_allowlist_active" ON "super_admin_allowlist" ("is_active", "email_verified");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "parent_student_link_requests" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "parent_id" integer NOT NULL REFERENCES "parents"("id") ON DELETE CASCADE,
  "student_id" integer REFERENCES "students"("id") ON DELETE SET NULL,
  "student_reg_no" text NOT NULL DEFAULT '',
  "student_name_hint" text NOT NULL DEFAULT '',
  "relationship" text NOT NULL DEFAULT 'PARENT',
  "status" text NOT NULL DEFAULT 'PENDING',
  "review_note" text NOT NULL DEFAULT '',
  "reviewed_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "reviewed_at" text,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_parent_link_req_school" ON "parent_student_link_requests" ("school_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_parent_link_req_parent" ON "parent_student_link_requests" ("parent_id", "status");
--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "institution_initialized" integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" text DEFAULT '';
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_login_at" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invited_at" text;
--> statement-breakpoint
ALTER TABLE "parents" ADD COLUMN IF NOT EXISTS "verification_status" text NOT NULL DEFAULT 'PENDING';
--> statement-breakpoint
ALTER TABLE "parents" ADD COLUMN IF NOT EXISTS "verified_by" integer;
--> statement-breakpoint
ALTER TABLE "parents" ADD COLUMN IF NOT EXISTS "verified_at" text;
--> statement-breakpoint
ALTER TABLE "portal_configurations" ADD COLUMN IF NOT EXISTS "route_slug" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "portal_configurations" ADD COLUMN IF NOT EXISTS "portal_branding_json" text NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE "portal_configurations" ADD COLUMN IF NOT EXISTS "login_policy_json" text NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "platform_initialized" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "platform_initialized_at" text;
--> statement-breakpoint
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "platform_initialized_by" integer;
--> statement-breakpoint
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "auth_portal_settings_json" text NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "registration_settings_json" text NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "email_templates_json" text NOT NULL DEFAULT '{}';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_users_username_nonempty" ON "users" (LOWER("username")) WHERE "username" IS NOT NULL AND "username" != '';
