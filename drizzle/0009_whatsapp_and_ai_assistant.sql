-- 0009: Production WhatsApp Business Cloud API Communication System & Gemini AI Assistant

CREATE TABLE IF NOT EXISTS "whatsapp_platform_configs" (
  "id" integer PRIMARY KEY,
  "enabled" integer NOT NULL DEFAULT 0,
  "phone_number_id" text NOT NULL DEFAULT '',
  "business_account_id" text NOT NULL DEFAULT '',
  "meta_app_id" text NOT NULL DEFAULT '',
  "api_version" text NOT NULL DEFAULT 'v22.0',
  "access_token_enc" text NOT NULL DEFAULT '',
  "app_secret_enc" text NOT NULL DEFAULT '',
  "verify_token_enc" text NOT NULL DEFAULT '',
  "sender_name" text NOT NULL DEFAULT 'KRR GLOBAL',
  "business_display_name" text NOT NULL DEFAULT 'KRR GLOBAL Academic Portal',
  "webhook_status" text NOT NULL DEFAULT 'NOT_VERIFIED',
  "connection_status" text NOT NULL DEFAULT 'AWAITING_CREDENTIALS',
  "last_tested_at" text,
  "last_webhook_at" text,
  "last_error" text NOT NULL DEFAULT '',
  "retry_max_attempts" integer NOT NULL DEFAULT 3,
  "retry_interval_seconds" integer NOT NULL DEFAULT 120,
  "rate_limit_per_minute" integer NOT NULL DEFAULT 30,
  "daily_school_limit" integer NOT NULL DEFAULT 500,
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS "whatsapp_ai_configs" (
  "id" integer PRIMARY KEY,
  "enabled" integer NOT NULL DEFAULT 0,
  "model_name" text NOT NULL DEFAULT 'gemini-helium',
  "assistant_name" text NOT NULL DEFAULT 'KRR GLOBAL Assistant',
  "assistant_description" text NOT NULL DEFAULT 'Official bilingual WhatsApp assistant for schools, parents, students, and staff.',
  "system_instructions" text NOT NULL DEFAULT '',
  "default_language" text NOT NULL DEFAULT 'auto',
  "response_style" text NOT NULL DEFAULT 'professional',
  "response_length" text NOT NULL DEFAULT 'concise',
  "thinking_level" text NOT NULL DEFAULT 'minimal',
  "operating_hours_enabled" integer NOT NULL DEFAULT 0,
  "operating_hours_json" text NOT NULL DEFAULT '{"timezone":"Africa/Douala","days":[1,2,3,4,5,6],"start":"07:30","end":"19:00"}',
  "welcome_message_en" text NOT NULL DEFAULT '',
  "welcome_message_fr" text NOT NULL DEFAULT '',
  "fallback_message_en" text NOT NULL DEFAULT '',
  "fallback_message_fr" text NOT NULL DEFAULT '',
  "outside_hours_message_en" text NOT NULL DEFAULT '',
  "outside_hours_message_fr" text NOT NULL DEFAULT '',
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS "whatsapp_school_configs" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL UNIQUE REFERENCES "schools"("id") ON DELETE CASCADE,
  "enabled" integer NOT NULL DEFAULT 1,
  "allow_bulk" integer NOT NULL DEFAULT 1,
  "daily_limit" integer NOT NULL DEFAULT 250,
  "sender_label" text NOT NULL DEFAULT '',
  "notification_rules_json" text NOT NULL DEFAULT '{}',
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS "whatsapp_templates" (
  "id" serial PRIMARY KEY,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "category" text NOT NULL DEFAULT 'UTILITY',
  "language" text NOT NULL DEFAULT 'en',
  "header_text" text NOT NULL DEFAULT '',
  "body_text" text NOT NULL,
  "footer_text" text NOT NULL DEFAULT '',
  "variables_json" text NOT NULL DEFAULT '[]',
  "event_key" text NOT NULL DEFAULT '',
  "meta_template_id" text NOT NULL DEFAULT '',
  "meta_status" text NOT NULL DEFAULT 'LOCAL_ONLY',
  "is_active" integer NOT NULL DEFAULT 1,
  "synced_at" text,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_wa_templates_school" ON "whatsapp_templates" ("school_id", "is_active");
CREATE INDEX IF NOT EXISTS "idx_wa_templates_event" ON "whatsapp_templates" ("event_key", "language");

CREATE TABLE IF NOT EXISTS "whatsapp_notification_rules" (
  "id" serial PRIMARY KEY,
  "event_key" text NOT NULL UNIQUE,
  "label_en" text NOT NULL,
  "label_fr" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "enabled" integer NOT NULL DEFAULT 1,
  "recipient_roles_json" text NOT NULL DEFAULT '[]',
  "template_id" integer REFERENCES "whatsapp_templates"("id") ON DELETE SET NULL,
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS "whatsapp_knowledge_base" (
  "id" serial PRIMARY KEY,
  "category" text NOT NULL DEFAULT 'general',
  "slug" text NOT NULL UNIQUE,
  "title_en" text NOT NULL,
  "title_fr" text NOT NULL DEFAULT '',
  "content_en" text NOT NULL,
  "content_fr" text NOT NULL DEFAULT '',
  "keywords" text NOT NULL DEFAULT '',
  "escalation_contact" text NOT NULL DEFAULT '',
  "is_published" integer NOT NULL DEFAULT 1,
  "sort_order" integer NOT NULL DEFAULT 0,
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_wa_kb_published" ON "whatsapp_knowledge_base" ("is_published", "category");

CREATE TABLE IF NOT EXISTS "whatsapp_recipient_groups" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "member_filter_json" text NOT NULL DEFAULT '{}',
  "manual_recipients_json" text NOT NULL DEFAULT '[]',
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_wa_groups_school" ON "whatsapp_recipient_groups" ("school_id");

CREATE TABLE IF NOT EXISTS "whatsapp_conversations" (
  "id" serial PRIMARY KEY,
  "school_id" integer REFERENCES "schools"("id") ON DELETE SET NULL,
  "contact_phone" text NOT NULL,
  "contact_name" text NOT NULL DEFAULT '',
  "contact_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "contact_role" text NOT NULL DEFAULT '',
  "language" text NOT NULL DEFAULT 'en',
  "status" text NOT NULL DEFAULT 'AI_ACTIVE',
  "assigned_to_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "last_message_at" text,
  "last_inbound_at" text,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_wa_conversations_phone" ON "whatsapp_conversations" ("contact_phone");
CREATE INDEX IF NOT EXISTS "idx_wa_conversations_school_status" ON "whatsapp_conversations" ("school_id", "status");

CREATE TABLE IF NOT EXISTS "whatsapp_campaigns" (
  "id" serial PRIMARY KEY,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "title" text NOT NULL,
  "category" text NOT NULL DEFAULT 'ANNOUNCEMENT',
  "notification_type" text NOT NULL DEFAULT 'TEXT',
  "targeting_json" text NOT NULL DEFAULT '{}',
  "message_body" text NOT NULL,
  "template_id" integer REFERENCES "whatsapp_templates"("id") ON DELETE SET NULL,
  "media_file_uuid" text NOT NULL DEFAULT '',
  "media_url" text NOT NULL DEFAULT '',
  "media_filename" text NOT NULL DEFAULT '',
  "media_mime" text NOT NULL DEFAULT '',
  "scheduled_at" text,
  "status" text NOT NULL DEFAULT 'QUEUED',
  "total_recipients" integer NOT NULL DEFAULT 0,
  "sent_count" integer NOT NULL DEFAULT 0,
  "delivered_count" integer NOT NULL DEFAULT 0,
  "read_count" integer NOT NULL DEFAULT 0,
  "failed_count" integer NOT NULL DEFAULT 0,
  "skipped_count" integer NOT NULL DEFAULT 0,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_wa_campaigns_school" ON "whatsapp_campaigns" ("school_id", "status");

CREATE TABLE IF NOT EXISTS "whatsapp_messages" (
  "id" serial PRIMARY KEY,
  "campaign_id" integer REFERENCES "whatsapp_campaigns"("id") ON DELETE SET NULL,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "conversation_id" integer REFERENCES "whatsapp_conversations"("id") ON DELETE SET NULL,
  "recipient_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "recipient_role" text NOT NULL DEFAULT '',
  "recipient_name" text NOT NULL DEFAULT '',
  "recipient_phone" text NOT NULL,
  "direction" text NOT NULL DEFAULT 'OUTBOUND',
  "sender_kind" text NOT NULL DEFAULT 'SYSTEM',
  "category" text NOT NULL DEFAULT 'GENERAL',
  "template_id" integer REFERENCES "whatsapp_templates"("id") ON DELETE SET NULL,
  "template_name" text NOT NULL DEFAULT '',
  "message_type" text NOT NULL DEFAULT 'TEXT',
  "body_text" text NOT NULL DEFAULT '',
  "media_file_uuid" text NOT NULL DEFAULT '',
  "media_url" text NOT NULL DEFAULT '',
  "media_mime" text NOT NULL DEFAULT '',
  "media_filename" text NOT NULL DEFAULT '',
  "provider_message_id" text UNIQUE,
  "idempotency_key" text UNIQUE,
  "status" text NOT NULL DEFAULT 'QUEUED',
  "attempts" integer NOT NULL DEFAULT 0,
  "max_attempts" integer NOT NULL DEFAULT 3,
  "next_attempt_at" text,
  "scheduled_at" text,
  "error_code" text NOT NULL DEFAULT '',
  "error_message" text NOT NULL DEFAULT '',
  "provider_response_json" text NOT NULL DEFAULT '',
  "sent_at" text,
  "delivered_at" text,
  "read_at" text,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_wa_messages_queue" ON "whatsapp_messages" ("direction", "status", "next_attempt_at");
CREATE INDEX IF NOT EXISTS "idx_wa_messages_school" ON "whatsapp_messages" ("school_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_wa_messages_campaign" ON "whatsapp_messages" ("campaign_id");
CREATE INDEX IF NOT EXISTS "idx_wa_messages_conversation" ON "whatsapp_messages" ("conversation_id", "id");

CREATE TABLE IF NOT EXISTS "whatsapp_delivery_events" (
  "id" serial PRIMARY KEY,
  "provider_event_key" text NOT NULL UNIQUE,
  "provider_message_id" text NOT NULL DEFAULT '',
  "school_id" integer REFERENCES "schools"("id") ON DELETE SET NULL,
  "event_type" text NOT NULL,
  "status" text NOT NULL DEFAULT '',
  "payload_json" text NOT NULL DEFAULT '{}',
  "received_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_wa_events_msg" ON "whatsapp_delivery_events" ("provider_message_id");

CREATE TABLE IF NOT EXISTS "whatsapp_support_tickets" (
  "id" serial PRIMARY KEY,
  "ticket_ref" text NOT NULL UNIQUE,
  "conversation_id" integer REFERENCES "whatsapp_conversations"("id") ON DELETE SET NULL,
  "school_id" integer REFERENCES "schools"("id") ON DELETE SET NULL,
  "contact_phone" text NOT NULL,
  "contact_name" text NOT NULL DEFAULT '',
  "subject" text NOT NULL,
  "summary" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'OPEN',
  "priority" text NOT NULL DEFAULT 'NORMAL',
  "assigned_to_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "resolution_note" text NOT NULL DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_wa_tickets_status" ON "whatsapp_support_tickets" ("status", "school_id");

CREATE TABLE IF NOT EXISTS "whatsapp_consents" (
  "id" serial PRIMARY KEY,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "phone_e164" text NOT NULL,
  "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "role" text NOT NULL DEFAULT '',
  "opted_in" integer NOT NULL DEFAULT 1,
  "opt_out_reason" text NOT NULL DEFAULT '',
  "source" text NOT NULL DEFAULT 'SYSTEM',
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_wa_consents_school_phone"
  ON "whatsapp_consents" (COALESCE("school_id", 0), "phone_e164");
CREATE INDEX IF NOT EXISTS "idx_wa_consents_phone" ON "whatsapp_consents" ("phone_e164");
