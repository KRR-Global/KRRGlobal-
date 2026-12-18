-- KRR GLOBAL Migration 011: Editable Word (.docx) Export, Visual Cover Designer & Versioning,
-- Authorized Grade Overrides, Subscription Expiry Notification Ledger, and Commercial Developer API Apps & Webhooks

ALTER TABLE "report_card_templates" ADD COLUMN IF NOT EXISTS "cover_layout_json" text NOT NULL DEFAULT '{}';
ALTER TABLE "report_card_templates" ADD COLUMN IF NOT EXISTS "version_number" integer NOT NULL DEFAULT 1;
ALTER TABLE "report_card_templates" ADD COLUMN IF NOT EXISTS "source_template_id" integer;
--> statement-breakpoint

ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "docx_file_uuid" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "docx_stored_filename" text NOT NULL DEFAULT '';
--> statement-breakpoint

ALTER TABLE "report_card_versions" ADD COLUMN IF NOT EXISTS "docx_file_uuid" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_versions" ADD COLUMN IF NOT EXISTS "docx_stored_filename" text NOT NULL DEFAULT '';
--> statement-breakpoint

ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "expiry_reminder_days_json" text NOT NULL DEFAULT '[14,7,3,1,0,-3]';
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "expiry_email_subject_en" text NOT NULL DEFAULT 'Action Required: KRR GLOBAL School Subscription Notice ({schoolName})';
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "expiry_email_subject_fr" text NOT NULL DEFAULT 'Action requise : Avis d''abonnement KRR GLOBAL ({schoolName})';
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "expiry_email_tpl_en" text NOT NULL DEFAULT 'Hello {schoolName}, your {planName} subscription expires on {endsAt} ({statusLabel}). Submit Mobile Money renewal proof in your school portal to avoid service interruption.';
ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "expiry_email_tpl_fr" text NOT NULL DEFAULT 'Bonjour {schoolName}, votre abonnement {planName} expire le {endsAt} ({statusLabel}). Soumettez votre preuve de renouvellement Mobile Money dans votre portail établissement.';
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "developer_applications" (
  "id" serial PRIMARY KEY NOT NULL,
  "developer_id" integer NOT NULL REFERENCES "developer_accounts"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "website_url" text NOT NULL DEFAULT '',
  "callback_url" text NOT NULL DEFAULT '',
  "environment" text NOT NULL DEFAULT 'live',
  "status" text NOT NULL DEFAULT 'ACTIVE',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_dev_apps_dev_slug" ON "developer_applications" ("developer_id", "slug");
--> statement-breakpoint

ALTER TABLE "developer_api_keys" ADD COLUMN IF NOT EXISTS "application_id" integer REFERENCES "developer_applications"("id") ON DELETE SET NULL;
ALTER TABLE "developer_api_keys" ADD COLUMN IF NOT EXISTS "environment" text NOT NULL DEFAULT 'live';
ALTER TABLE "developer_api_keys" ADD COLUMN IF NOT EXISTS "expires_at" text;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "report_card_template_versions" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "template_id" integer NOT NULL REFERENCES "report_card_templates"("id") ON DELETE CASCADE,
  "version_number" integer NOT NULL,
  "label" text NOT NULL DEFAULT '',
  "template_snapshot_json" text NOT NULL DEFAULT '{}',
  "cover_layout_json" text NOT NULL DEFAULT '{}',
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
ALTER TABLE "report_card_template_versions" ADD COLUMN IF NOT EXISTS "label" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_template_versions" ADD COLUMN IF NOT EXISTS "template_snapshot_json" text NOT NULL DEFAULT '{}';
ALTER TABLE "report_card_template_versions" ADD COLUMN IF NOT EXISTS "cover_layout_json" text NOT NULL DEFAULT '{}';
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "report_card_template_versions" ALTER COLUMN "name" DROP NOT NULL;
EXCEPTION WHEN undefined_column THEN NULL;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_rc_template_version" ON "report_card_template_versions" ("template_id", "version_number");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "report_card_grade_overrides" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "record_id" integer REFERENCES "report_card_records"("id") ON DELETE SET NULL,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "subject_id" integer NOT NULL REFERENCES "subjects"("id") ON DELETE CASCADE,
  "academic_year_id" integer NOT NULL REFERENCES "academic_years"("id") ON DELETE CASCADE,
  "term" text NOT NULL,
  "field_name" text NOT NULL DEFAULT 'total_score',
  "original_value" double precision NOT NULL DEFAULT 0,
  "new_value" double precision NOT NULL DEFAULT 0,
  "reason" text NOT NULL DEFAULT '',
  "overridden_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_rc_grade_overrides_student" ON "report_card_grade_overrides" ("school_id", "student_id", "term");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "subscription_notifications" (
  "id" serial PRIMARY KEY NOT NULL,
  "subscription_id" integer NOT NULL REFERENCES "school_subscriptions"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "recipient_email" text NOT NULL,
  "interval_key" text NOT NULL,
  "channel" text NOT NULL DEFAULT 'EMAIL',
  "locale" text NOT NULL DEFAULT 'en',
  "status" text NOT NULL DEFAULT 'PENDING',
  "attempts" integer NOT NULL DEFAULT 0,
  "max_attempts" integer NOT NULL DEFAULT 3,
  "next_retry_at" text,
  "last_error" text NOT NULL DEFAULT '',
  "email_log_id" integer,
  "sent_at" text,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_sub_notif_dedup" ON "subscription_notifications" ("subscription_id", "interval_key", "channel");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_sub_notif_status" ON "subscription_notifications" ("status", "next_retry_at");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "developer_api_products" (
  "id" serial PRIMARY KEY NOT NULL,
  "code" text NOT NULL UNIQUE,
  "name_en" text NOT NULL,
  "name_fr" text NOT NULL DEFAULT '',
  "category" text NOT NULL DEFAULT 'CORE',
  "description_en" text NOT NULL DEFAULT '',
  "description_fr" text NOT NULL DEFAULT '',
  "required_scope" text NOT NULL,
  "endpoints_json" text NOT NULL DEFAULT '[]',
  "is_active" integer NOT NULL DEFAULT 1,
  "sort_order" integer NOT NULL DEFAULT 10
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "developer_webhooks" (
  "id" serial PRIMARY KEY NOT NULL,
  "developer_id" integer NOT NULL REFERENCES "developer_accounts"("id") ON DELETE CASCADE,
  "application_id" integer REFERENCES "developer_applications"("id") ON DELETE SET NULL,
  "api_key_id" integer REFERENCES "developer_api_keys"("id") ON DELETE SET NULL,
  "url" text NOT NULL,
  "signing_secret_encrypted" text NOT NULL DEFAULT '',
  "secret_prefix" text NOT NULL DEFAULT '',
  "events_json" text NOT NULL DEFAULT '["*"]',
  "description" text NOT NULL DEFAULT '',
  "is_active" integer NOT NULL DEFAULT 1,
  "last_status_code" integer,
  "last_delivery_at" text,
  "failure_count" integer NOT NULL DEFAULT 0,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_dev_webhooks_dev" ON "developer_webhooks" ("developer_id", "is_active");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "developer_webhook_deliveries" (
  "id" serial PRIMARY KEY NOT NULL,
  "webhook_id" integer NOT NULL REFERENCES "developer_webhooks"("id") ON DELETE CASCADE,
  "developer_id" integer NOT NULL REFERENCES "developer_accounts"("id") ON DELETE CASCADE,
  "event_id" text NOT NULL,
  "event_type" text NOT NULL,
  "payload_json" text NOT NULL,
  "signature_header" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'PENDING',
  "http_status" integer,
  "response_body" text NOT NULL DEFAULT '',
  "attempt_count" integer NOT NULL DEFAULT 0,
  "max_attempts" integer NOT NULL DEFAULT 3,
  "next_retry_at" text,
  "duration_ms" integer NOT NULL DEFAULT 0,
  "error_message" text NOT NULL DEFAULT '',
  "delivered_at" text,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_dev_webhook_deliv_wh" ON "developer_webhook_deliveries" ("webhook_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_dev_webhook_deliv_retry" ON "developer_webhook_deliveries" ("status", "next_retry_at");
