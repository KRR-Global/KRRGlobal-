CREATE TABLE "academic_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"from_class_id" integer,
	"to_class_id" integer,
	"action" text NOT NULL,
	"average_score" double precision,
	"notes" text DEFAULT '',
	"recorded_by" integer NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "academic_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"class_id" integer NOT NULL,
	"subject_id" integer NOT NULL,
	"term" text NOT NULL,
	"ca_score" double precision DEFAULT 0 NOT NULL,
	"exam_score" double precision DEFAULT 0 NOT NULL,
	"total_score" double precision DEFAULT 0 NOT NULL,
	"grade_letter" text DEFAULT '',
	"remarks" text DEFAULT '',
	"is_published" integer DEFAULT 0 NOT NULL,
	"recorded_by" integer NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"practical_score" double precision DEFAULT 0 NOT NULL,
	"coefficient_snapshot" double precision DEFAULT 1 NOT NULL,
	"weighted_score" double precision DEFAULT 0 NOT NULL,
	"curriculum_version_id" integer,
	"subject_name_snapshot" text DEFAULT '',
	"ca_weight_pct" double precision DEFAULT 30 NOT NULL,
	"practical_weight_pct" double precision DEFAULT 0 NOT NULL,
	"exam_weight_pct" double precision DEFAULT 70 NOT NULL,
	"exam_format" text DEFAULT 'WRITTEN',
	"assessment_type" text DEFAULT 'TERM_COMPOSITE' NOT NULL,
	"class_test_score" double precision DEFAULT 0 NOT NULL,
	"assignment_score" double precision DEFAULT 0 NOT NULL,
	"max_score" double precision DEFAULT 20 NOT NULL,
	"percentage" double precision DEFAULT 0 NOT NULL,
	"assessment_date" text DEFAULT '',
	"submission_status" text DEFAULT 'DRAFT' NOT NULL,
	"submitted_at" text,
	"reviewed_by" integer,
	"reviewed_at" text,
	"review_note" text DEFAULT '',
	"updated_at" text DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE "academic_years" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"name" text NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text NOT NULL,
	"is_current" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account_verification_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" text NOT NULL,
	"verified_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "account_verification_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "administrator_signatures" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"admin_user_id" integer NOT NULL,
	"admin_full_name" text NOT NULL,
	"official_designation" text NOT NULL,
	"signature_mode" text NOT NULL,
	"stored_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"sha256" text NOT NULL,
	"stamp_asset_id" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"signature_date" text NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_by" integer NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"deactivated_at" text,
	CONSTRAINT "administrator_signatures_stored_filename_unique" UNIQUE("stored_filename")
);
--> statement-breakpoint
CREATE TABLE "admissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"parent_id" integer NOT NULL,
	"application_number" text NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"student_full_name" text NOT NULL,
	"date_of_birth" text DEFAULT '',
	"gender" text DEFAULT '',
	"nationality" text DEFAULT '',
	"previous_school" text DEFAULT '',
	"previous_academic_year" text DEFAULT '',
	"previous_class" text DEFAULT '',
	"requested_class_id" integer,
	"parent_full_name" text NOT NULL,
	"telephone" text NOT NULL,
	"email" text NOT NULL,
	"residential_address" text DEFAULT '',
	"emergency_contact" text DEFAULT '',
	"rejection_reason" text DEFAULT '',
	"correction_note" text DEFAULT '',
	"reviewed_by" integer,
	"reviewed_at" text,
	"history_json" text DEFAULT '[]' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"education_system" text DEFAULT '',
	"pathway_type" text DEFAULT '',
	"trade_id" integer,
	"stream_id" integer,
	"student_category" text DEFAULT 'NEW',
	"selected_elective_ids_json" text DEFAULT '[]',
	CONSTRAINT "admissions_application_number_unique" UNIQUE("application_number")
);
--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"is_public" integer DEFAULT 1 NOT NULL,
	"created_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"class_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"attendance_date" text NOT NULL,
	"status" text NOT NULL,
	"note" text DEFAULT '',
	"recorded_by" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "boarding_allocations" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"dormitory_name" text NOT NULL,
	"room_number" text NOT NULL,
	"bed_number" text DEFAULT '',
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "class_subject_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"curriculum_version_id" integer,
	"education_system" text DEFAULT 'ANGLOPHONE',
	"pathway_type" text DEFAULT 'GENERAL',
	"trade_id" integer,
	"stream_id" integer,
	"class_id" integer,
	"subject_id" integer NOT NULL,
	"is_compulsory" integer DEFAULT 1 NOT NULL,
	"elective_group_id" integer,
	"prerequisite_subject_id" integer,
	"coefficient" double precision DEFAULT 1 NOT NULL,
	"credit_hours" double precision DEFAULT 2 NOT NULL,
	"ca_weight_pct" double precision DEFAULT 30 NOT NULL,
	"practical_weight_pct" double precision DEFAULT 0 NOT NULL,
	"exam_weight_pct" double precision DEFAULT 70 NOT NULL,
	"max_score" double precision DEFAULT 20 NOT NULL,
	"passing_mark" double precision DEFAULT 10 NOT NULL,
	"has_practical" integer DEFAULT 0 NOT NULL,
	"exam_format" text DEFAULT 'WRITTEN',
	"assessment_title" text DEFAULT '',
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "classes" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"name" text NOT NULL,
	"section" text DEFAULT 'General',
	"level_order" integer DEFAULT 1 NOT NULL,
	"min_promotion_average" double precision DEFAULT 10 NOT NULL,
	"education_system" text DEFAULT 'ANGLOPHONE',
	"pathway_type" text DEFAULT 'GENERAL',
	"pathway_id" integer,
	"trade_id" integer,
	"stream_id" integer,
	"level_code" text DEFAULT '',
	"name_en" text DEFAULT '',
	"name_fr" text DEFAULT '',
	"stream" text DEFAULT '',
	"capacity" integer DEFAULT 60 NOT NULL,
	"department" text DEFAULT '',
	"class_teacher_user_id" integer,
	"exam_category" text DEFAULT '',
	"next_class_id" integer,
	"admission_eligible" integer DEFAULT 1 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cloud_backup_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"backup_id" text NOT NULL,
	"backup_type" text DEFAULT 'FULL_SNAPSHOT' NOT NULL,
	"storage_provider" text DEFAULT 'LOCAL_PRIVATE' NOT NULL,
	"storage_bucket" text DEFAULT 'system-backups' NOT NULL,
	"object_key" text DEFAULT '' NOT NULL,
	"checksum_sha256" text NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"tables_count" integer DEFAULT 0 NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'VERIFIED' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"triggered_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "cloud_backup_records_backup_id_unique" UNIQUE("backup_id")
);
--> statement-breakpoint
CREATE TABLE "cloud_storage_objects" (
	"id" serial PRIMARY KEY NOT NULL,
	"file_uuid" text NOT NULL,
	"school_id" integer,
	"owner_user_id" integer,
	"entity_type" text DEFAULT 'general' NOT NULL,
	"entity_id" text DEFAULT '' NOT NULL,
	"original_filename" text NOT NULL,
	"storage_provider" text DEFAULT 'LOCAL_PRIVATE' NOT NULL,
	"storage_bucket" text DEFAULT 'general-attachments' NOT NULL,
	"object_key" text NOT NULL,
	"cloudinary_public_id" text DEFAULT '' NOT NULL,
	"cloudinary_url" text DEFAULT '' NOT NULL,
	"mime_type" text NOT NULL,
	"file_ext" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"access_level" text DEFAULT 'PRIVATE' NOT NULL,
	"verification_status" text DEFAULT 'VERIFIED' NOT NULL,
	"retention_status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "cloud_storage_objects_file_uuid_unique" UNIQUE("file_uuid"),
	CONSTRAINT "cloud_storage_objects_object_key_unique" UNIQUE("object_key")
);
--> statement-breakpoint
CREATE TABLE "contact_inquiries" (
	"id" serial PRIMARY KEY NOT NULL,
	"reference_code" text NOT NULL,
	"inquiry_type" text DEFAULT 'GENERAL_SUPPORT' NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"school_name" text DEFAULT '' NOT NULL,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'NEW' NOT NULL,
	"admin_notes" text DEFAULT '' NOT NULL,
	"handled_by" integer,
	"handled_at" text,
	"ip_address" text DEFAULT '' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "contact_inquiries_reference_code_unique" UNIQUE("reference_code")
);
--> statement-breakpoint
CREATE TABLE "curriculum_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"copied_from_version_id" integer,
	"notes" text DEFAULT '',
	"published_at" text,
	"published_by" integer,
	"created_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fr" text DEFAULT '',
	"head_user_id" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "developer_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"full_name" text NOT NULL,
	"company_name" text DEFAULT '' NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"password_hash" text NOT NULL,
	"website_url" text DEFAULT '' NOT NULL,
	"intended_use_case" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "developer_accounts_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "developer_api_keys" (
	"id" serial PRIMARY KEY NOT NULL,
	"developer_id" integer NOT NULL,
	"subscription_id" integer NOT NULL,
	"school_id" integer,
	"key_name" text NOT NULL,
	"key_prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"scopes_json" text DEFAULT '["usage:read","schools:read","academics:read","verify:read"]' NOT NULL,
	"allowed_ips" text DEFAULT '' NOT NULL,
	"webhook_url" text DEFAULT '' NOT NULL,
	"webhook_secret_hash" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"last_used_at" text,
	"total_requests" integer DEFAULT 0 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"revoked_at" text,
	CONSTRAINT "developer_api_keys_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "developer_api_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_number" text NOT NULL,
	"developer_id" integer NOT NULL,
	"plan_id" integer NOT NULL,
	"school_id" integer,
	"billing_period" text DEFAULT 'MONTHLY' NOT NULL,
	"amount" double precision DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'XAF' NOT NULL,
	"payment_method" text DEFAULT 'MTN_MOMO' NOT NULL,
	"transaction_ref" text DEFAULT '' NOT NULL,
	"sender_number" text DEFAULT '' NOT NULL,
	"payment_date" text DEFAULT '' NOT NULL,
	"proof_stored_filename" text DEFAULT '' NOT NULL,
	"proof_original_filename" text DEFAULT '' NOT NULL,
	"proof_mime_type" text DEFAULT '' NOT NULL,
	"proof_size_bytes" integer DEFAULT 0 NOT NULL,
	"proof_sha256" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'PENDING_PAYMENT' NOT NULL,
	"reviewed_by" integer,
	"reviewed_at" text,
	"review_note" text DEFAULT '' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "developer_api_orders_order_number_unique" UNIQUE("order_number")
);
--> statement-breakpoint
CREATE TABLE "developer_api_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fr" text DEFAULT '' NOT NULL,
	"description_en" text DEFAULT '' NOT NULL,
	"description_fr" text DEFAULT '' NOT NULL,
	"billing_period" text DEFAULT 'MONTHLY' NOT NULL,
	"duration_days" integer DEFAULT 30 NOT NULL,
	"price" double precision DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'XAF' NOT NULL,
	"monthly_request_quota" integer DEFAULT 25000 NOT NULL,
	"rate_limit_per_minute" integer DEFAULT 60 NOT NULL,
	"max_api_keys" integer DEFAULT 2 NOT NULL,
	"allowed_scopes_json" text DEFAULT '["usage:read","schools:read","academics:read","verify:read"]' NOT NULL,
	"features_json" text DEFAULT '[]' NOT NULL,
	"is_featured" integer DEFAULT 0 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"sort_order" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "developer_api_plans_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "developer_api_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"developer_id" integer NOT NULL,
	"plan_id" integer NOT NULL,
	"order_id" integer,
	"school_id" integer,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"starts_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"expires_at" text NOT NULL,
	"monthly_request_quota" integer DEFAULT 25000 NOT NULL,
	"rate_limit_per_minute" integer DEFAULT 60 NOT NULL,
	"max_api_keys" integer DEFAULT 2 NOT NULL,
	"allowed_scopes_json" text DEFAULT '["usage:read","schools:read","academics:read","verify:read"]' NOT NULL,
	"requests_used_month" integer DEFAULT 0 NOT NULL,
	"quota_reset_at" text DEFAULT to_char((CURRENT_TIMESTAMP + INTERVAL '30 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "developer_api_usage_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"api_key_id" integer NOT NULL,
	"developer_id" integer NOT NULL,
	"endpoint" text NOT NULL,
	"method" text NOT NULL,
	"status_code" integer NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"ip_address" text DEFAULT '' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "developer_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"developer_id" integer NOT NULL,
	"expires_at" text NOT NULL,
	"ip_address" text DEFAULT '',
	"user_agent" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "disciplinary_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"incident_date" text NOT NULL,
	"category" text DEFAULT 'CONDUCT' NOT NULL,
	"severity" text DEFAULT 'LOW' NOT NULL,
	"description" text NOT NULL,
	"action_taken" text DEFAULT '',
	"parent_notified" integer DEFAULT 0 NOT NULL,
	"recorded_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"admission_id" integer,
	"student_id" integer,
	"owner_user_id" integer NOT NULL,
	"doc_type" text NOT NULL,
	"original_filename" text NOT NULL,
	"stored_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "documents_stored_filename_unique" UNIQUE("stored_filename")
);
--> statement-breakpoint
CREATE TABLE "education_pathways" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"system_code" text NOT NULL,
	"pathway_type" text NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fr" text NOT NULL,
	"description_en" text DEFAULT '',
	"description_fr" text DEFAULT '',
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "education_streams" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"system_code" text NOT NULL,
	"pathway_type" text DEFAULT 'GENERAL' NOT NULL,
	"stream_category" text DEFAULT 'STREAM' NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fr" text NOT NULL,
	"description_en" text DEFAULT '',
	"description_fr" text DEFAULT '',
	"min_electives" integer DEFAULT 0 NOT NULL,
	"max_electives" integer DEFAULT 4 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "education_systems" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fr" text NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer,
	"recipient_email" text NOT NULL,
	"subject" text NOT NULL,
	"category" text NOT NULL,
	"status" text NOT NULL,
	"provider_response" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_adjustments" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"invoice_id" integer NOT NULL,
	"discount_id" integer,
	"adjustment_type" text NOT NULL,
	"amount_delta" double precision NOT NULL,
	"previous_total" double precision NOT NULL,
	"new_total" double precision NOT NULL,
	"reason" text NOT NULL,
	"effective_date" text NOT NULL,
	"status" text DEFAULT 'APPROVED' NOT NULL,
	"requested_by" integer NOT NULL,
	"approved_by" integer,
	"approved_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_discounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"name" text NOT NULL,
	"discount_type" text NOT NULL,
	"value_type" text NOT NULL,
	"value_amount" double precision NOT NULL,
	"applies_to_category" text DEFAULT 'ALL',
	"description" text DEFAULT '',
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_structures" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"class_id" integer,
	"category" text DEFAULT 'TUITION' NOT NULL,
	"title" text NOT NULL,
	"amount" double precision NOT NULL,
	"currency" text DEFAULT 'XAF' NOT NULL,
	"due_date" text NOT NULL,
	"is_mandatory" integer DEFAULT 1 NOT NULL,
	"education_system" text DEFAULT '',
	"pathway_type" text DEFAULT '',
	"pathway_id" integer,
	"trade_id" integer,
	"stream_id" integer,
	"class_ids_json" text DEFAULT '[]',
	"description" text DEFAULT '',
	"student_category" text DEFAULT 'ALL',
	"effective_start_date" text DEFAULT '',
	"expiry_date" text DEFAULT '',
	"is_active" integer DEFAULT 1 NOT NULL,
	"schedule_id" integer,
	"created_by" integer,
	"updated_by" integer,
	"updated_at" text DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE "financial_ledger" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"transaction_id" integer,
	"entry_type" text NOT NULL,
	"amount" double precision NOT NULL,
	"previous_balance" double precision NOT NULL,
	"new_balance" double precision NOT NULL,
	"reference" text NOT NULL,
	"description" text NOT NULL,
	"created_by" integer NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "infrastructure_audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor_user_id" integer,
	"actor_email" text DEFAULT '' NOT NULL,
	"category" text NOT NULL,
	"config_key" text NOT NULL,
	"previous_value_json" text DEFAULT '{}' NOT NULL,
	"new_value_json" text DEFAULT '{}' NOT NULL,
	"status" text DEFAULT 'SUCCESS' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"ip_address" text DEFAULT '' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "infrastructure_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"active_storage_provider" text DEFAULT 'AUTO' NOT NULL,
	"cloudinary_enabled" integer DEFAULT 1 NOT NULL,
	"signed_url_expiry_seconds" integer DEFAULT 300 NOT NULL,
	"max_upload_size_mb" integer DEFAULT 15 NOT NULL,
	"allowed_mime_types_json" text DEFAULT '["application/pdf","image/jpeg","image/png","image/webp","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","text/csv","application/vnd.ms-powerpoint","application/vnd.openxmlformats-officedocument.presentationml.presentation","text/plain","application/rtf","application/zip"]' NOT NULL,
	"allowed_extensions_json" text DEFAULT '[".pdf",".jpg",".jpeg",".png",".webp",".doc",".docx",".xls",".xlsx",".csv",".ppt",".pptx",".txt",".rtf",".zip"]' NOT NULL,
	"retention_days" integer DEFAULT 1825 NOT NULL,
	"bucket_privacy_json" text DEFAULT '{"student-documents":"PRIVATE","teacher-documents":"PRIVATE","parent-documents":"PRIVATE","school-documents":"PRIVATE","certificates":"PRIVATE","examination-documents":"PRIVATE","financial-documents":"PRIVATE","reports":"PRIVATE","generated-pdfs":"PRIVATE","profile-images":"PRIVATE","school-media":"PUBLIC","general-attachments":"PRIVATE","system-backups":"PRIVATE"}' NOT NULL,
	"auth_require_email_verification" integer DEFAULT 0 NOT NULL,
	"auth_min_password_length" integer DEFAULT 8 NOT NULL,
	"auth_reset_expiry_minutes" integer DEFAULT 60 NOT NULL,
	"auth_session_expiry_hours" integer DEFAULT 168 NOT NULL,
	"auth_max_failed_attempts" integer DEFAULT 8 NOT NULL,
	"auth_lockout_minutes" integer DEFAULT 15 NOT NULL,
	"smtp_host_override" text DEFAULT '' NOT NULL,
	"smtp_port_override" integer DEFAULT 587 NOT NULL,
	"smtp_secure_override" integer DEFAULT 0 NOT NULL,
	"smtp_user_override" text DEFAULT '' NOT NULL,
	"smtp_pass_encrypted" text DEFAULT '' NOT NULL,
	"smtp_from_override" text DEFAULT '' NOT NULL,
	"smtp_sender_name" text DEFAULT 'KRR GLOBAL' NOT NULL,
	"rate_limit_max_requests" integer DEFAULT 120 NOT NULL,
	"rate_limit_window_seconds" integer DEFAULT 60 NOT NULL,
	"maintenance_mode" integer DEFAULT 0 NOT NULL,
	"maintenance_message" text DEFAULT 'Scheduled platform maintenance is in progress. Please check back shortly.' NOT NULL,
	"system_notice_banner" text DEFAULT '' NOT NULL,
	"db_pool_max" integer DEFAULT 10 NOT NULL,
	"db_statement_timeout_ms" integer DEFAULT 15000 NOT NULL,
	"backup_retention_count" integer DEFAULT 14 NOT NULL,
	"updated_by" integer,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "installment_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"invoice_id" integer NOT NULL,
	"policy_id" integer,
	"total_amount" double precision NOT NULL,
	"initial_payment" double precision DEFAULT 0 NOT NULL,
	"num_installments" integer NOT NULL,
	"status" text DEFAULT 'PROPOSED' NOT NULL,
	"approved_by" integer,
	"approved_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "installment_policies" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"name" text NOT NULL,
	"min_initial_payment_pct" double precision DEFAULT 30 NOT NULL,
	"num_installments" integer DEFAULT 3 NOT NULL,
	"min_installment_amount" double precision DEFAULT 10000 NOT NULL,
	"max_period_days" integer DEFAULT 180 NOT NULL,
	"grace_days" integer DEFAULT 5 NOT NULL,
	"late_fee_policy" text DEFAULT 'Administrative follow-up after grace period.',
	"allow_custom_dates" integer DEFAULT 1 NOT NULL,
	"reminder_days_json" text DEFAULT '[30,14,7,3,1,0,-1,-7]' NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"class_id" integer,
	"education_system" text DEFAULT '',
	"pathway_type" text DEFAULT '',
	"first_installment_amount" double precision,
	"subsequent_installment_amounts_json" text DEFAULT '[]',
	"installment_percentages_json" text DEFAULT '[]',
	"payment_deadlines_json" text DEFAULT '[]',
	"allow_partial_payments" integer DEFAULT 1 NOT NULL,
	"registration_paid_separately" integer DEFAULT 0 NOT NULL,
	"admission_conditional_on_payment" integer DEFAULT 0 NOT NULL,
	"updated_at" text DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE "installment_schedules" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"plan_id" integer NOT NULL,
	"installment_number" integer NOT NULL,
	"amount_due" double precision NOT NULL,
	"amount_paid" double precision DEFAULT 0 NOT NULL,
	"due_date" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"paid_at" text
);
--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"requester_user_id" integer NOT NULL,
	"student_id" integer,
	"leave_type" text DEFAULT 'MEDICAL' NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"reviewed_by" integer,
	"reviewed_at" text,
	"review_note" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_books" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"title" text NOT NULL,
	"author" text DEFAULT '',
	"isbn" text DEFAULT '',
	"category" text DEFAULT 'General',
	"copies_total" integer DEFAULT 1 NOT NULL,
	"copies_available" integer DEFAULT 1 NOT NULL,
	"shelf_code" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_loans" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"book_id" integer NOT NULL,
	"student_id" integer,
	"borrower_user_id" integer,
	"borrowed_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"due_date" text NOT NULL,
	"returned_at" text,
	"status" text DEFAULT 'BORROWED' NOT NULL,
	"issued_by" integer
);
--> statement-breakpoint
CREATE TABLE "marks_submission_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"teacher_user_id" integer,
	"academic_year_id" integer,
	"class_id" integer,
	"subject_id" integer,
	"term" text DEFAULT '' NOT NULL,
	"action" text NOT NULL,
	"entries_count" integer DEFAULT 0 NOT NULL,
	"status_snapshot" text DEFAULT 'DRAFT' NOT NULL,
	"note" text DEFAULT '',
	"actor_user_id" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"email_reminders" integer DEFAULT 1 NOT NULL,
	"whatsapp_reminders" integer DEFAULT 1 NOT NULL,
	"payment_alerts" integer DEFAULT 1 NOT NULL,
	"academic_alerts" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ocr_extractions" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"document_id" integer NOT NULL,
	"admission_id" integer,
	"student_id" integer,
	"provider" text DEFAULT 'gemini-4-hydrogen' NOT NULL,
	"raw_json" text DEFAULT '{}' NOT NULL,
	"extracted_student_name" text DEFAULT '',
	"extracted_academic_year" text DEFAULT '',
	"extracted_class" text DEFAULT '',
	"extracted_average" double precision,
	"extracted_subjects_json" text DEFAULT '[]' NOT NULL,
	"uncertain_flags_json" text DEFAULT '[]' NOT NULL,
	"promotion_eligible" integer,
	"comparison_notes" text DEFAULT '',
	"verification_status" text DEFAULT 'PENDING_REVIEW' NOT NULL,
	"verified_by" integer,
	"verified_at" text,
	"corrected_json" text DEFAULT '{}',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "official_receipts" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"transaction_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"receipt_number" text NOT NULL,
	"verification_code" text NOT NULL,
	"qr_payload" text NOT NULL,
	"amount" double precision NOT NULL,
	"currency" text NOT NULL,
	"amount_in_words" text NOT NULL,
	"previous_balance" double precision NOT NULL,
	"remaining_balance" double precision NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"status" text DEFAULT 'ISSUED' NOT NULL,
	"pdf_stored_filename" text NOT NULL,
	"issued_by" integer NOT NULL,
	"issued_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"signature_record_id" integer,
	"approving_admin_id" integer,
	"approving_admin_name" text DEFAULT '',
	"approving_admin_designation" text DEFAULT '',
	"document_sha256" text DEFAULT '',
	"signature_config_version" integer DEFAULT 1,
	CONSTRAINT "official_receipts_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "official_receipts_receipt_number_unique" UNIQUE("receipt_number"),
	CONSTRAINT "official_receipts_verification_code_unique" UNIQUE("verification_code")
);
--> statement-breakpoint
CREATE TABLE "parents" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"whatsapp_number" text DEFAULT '',
	"address" text DEFAULT '',
	"emergency_contact" text DEFAULT '',
	"email_opt_in" integer DEFAULT 1 NOT NULL,
	"whatsapp_opt_in" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "payment_allocations" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"transaction_id" integer NOT NULL,
	"invoice_id" integer NOT NULL,
	"installment_schedule_id" integer,
	"amount_allocated" double precision NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer,
	"actor_user_id" integer,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"action" text NOT NULL,
	"details_json" text DEFAULT '{}' NOT NULL,
	"ip_address" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_proofs" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"submission_id" integer NOT NULL,
	"document_id" integer NOT NULL,
	"original_filename" text NOT NULL,
	"stored_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_submissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"invoice_id" integer NOT NULL,
	"installment_schedule_id" integer,
	"parent_id" integer NOT NULL,
	"submission_ref" text NOT NULL,
	"payment_method" text NOT NULL,
	"amount_submitted" double precision NOT NULL,
	"sender_number" text NOT NULL,
	"receiving_account_number" text NOT NULL,
	"transaction_ref" text NOT NULL,
	"transaction_date" text NOT NULL,
	"transaction_time" text DEFAULT '',
	"notes" text DEFAULT '',
	"status" text DEFAULT 'PENDING_ADMINISTRATOR_VERIFICATION' NOT NULL,
	"submitted_by" integer NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "payment_submissions_submission_ref_unique" UNIQUE("submission_ref")
);
--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"submission_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"transaction_ref" text NOT NULL,
	"payment_method" text NOT NULL,
	"amount_confirmed" double precision NOT NULL,
	"currency" text DEFAULT 'XAF' NOT NULL,
	"confirmed_by" integer NOT NULL,
	"confirmed_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"status" text DEFAULT 'CONFIRMED' NOT NULL,
	CONSTRAINT "payment_transactions_submission_id_unique" UNIQUE("submission_id")
);
--> statement-breakpoint
CREATE TABLE "payment_verifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"submission_id" integer NOT NULL,
	"action" text NOT NULL,
	"reason_or_note" text DEFAULT '',
	"confirmed_amount" double precision,
	"verified_by" integer NOT NULL,
	"verified_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"sender_user_id" integer NOT NULL,
	"recipient_user_id" integer,
	"student_id" integer,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"is_read" integer DEFAULT 0 NOT NULL,
	"read_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "practical_assessments" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"class_id" integer,
	"subject_id" integer NOT NULL,
	"term" text NOT NULL,
	"assessment_title" text NOT NULL,
	"max_score" double precision DEFAULT 20 NOT NULL,
	"score" double precision DEFAULT 0 NOT NULL,
	"remarks" text DEFAULT '',
	"assessed_by" integer,
	"assessed_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipt_signature_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"receipt_id" integer NOT NULL,
	"transaction_id" integer NOT NULL,
	"approving_admin_id" integer NOT NULL,
	"approving_admin_name" text NOT NULL,
	"approving_admin_designation" text NOT NULL,
	"signature_config_id" integer,
	"signature_version" integer,
	"signature_snapshot_filename" text DEFAULT '',
	"stamp_snapshot_filename" text DEFAULT '',
	"document_sha256" text NOT NULL,
	"verification_status" text DEFAULT 'VALID' NOT NULL,
	"issued_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "receipt_signature_records_receipt_id_unique" UNIQUE("receipt_id")
);
--> statement-breakpoint
CREATE TABLE "receipt_verifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"receipt_id" integer NOT NULL,
	"verified_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"verifier_ip" text DEFAULT '',
	"result" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refund_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"original_transaction_id" integer NOT NULL,
	"original_receipt_id" integer NOT NULL,
	"amount" double precision NOT NULL,
	"reason" text NOT NULL,
	"record_type" text NOT NULL,
	"processed_by" integer NOT NULL,
	"processed_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_card_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"class_id" integer,
	"term" text NOT NULL,
	"verification_code" text NOT NULL,
	"qr_payload" text NOT NULL,
	"snapshot_json" text NOT NULL,
	"snapshot_hash" text NOT NULL,
	"document_sha256" text DEFAULT '',
	"weighted_average" double precision DEFAULT 0 NOT NULL,
	"total_coefficient" double precision DEFAULT 0 NOT NULL,
	"subject_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'VALID' NOT NULL,
	"revoked_reason" text DEFAULT '',
	"issued_by" integer,
	"issued_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "report_card_records_verification_code_unique" UNIQUE("verification_code")
);
--> statement-breakpoint
CREATE TABLE "report_card_scanner_configs" (
	"school_id" integer PRIMARY KEY NOT NULL,
	"scanner_enabled" integer DEFAULT 1 NOT NULL,
	"allow_public_qr_verification" integer DEFAULT 1 NOT NULL,
	"require_verification_code_for_internal" integer DEFAULT 1 NOT NULL,
	"check_arithmetic_consistency" integer DEFAULT 1 NOT NULL,
	"detect_visual_tampering" integer DEFAULT 1 NOT NULL,
	"require_stamp_and_signature" integer DEFAULT 1 NOT NULL,
	"detect_duplicate_file_hash" integer DEFAULT 1 NOT NULL,
	"strict_student_name_match" integer DEFAULT 1 NOT NULL,
	"max_subject_score" double precision DEFAULT 20 NOT NULL,
	"min_passing_average" double precision DEFAULT 10 NOT NULL,
	"average_tolerance" double precision DEFAULT 0.35 NOT NULL,
	"auto_authentic_threshold" integer DEFAULT 80 NOT NULL,
	"fraud_flag_threshold" integer DEFAULT 50 NOT NULL,
	"issuer_declaration" text DEFAULT 'Issued officially by the School Administration. Verify authenticity via the printed QR code or verification portal.',
	"updated_by" integer,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_card_scans" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"scanned_by_user_id" integer,
	"admission_id" integer,
	"student_id" integer,
	"matched_record_id" integer,
	"scan_source" text DEFAULT 'UPLOAD' NOT NULL,
	"original_filename" text DEFAULT '',
	"stored_filename" text DEFAULT '',
	"file_sha256" text DEFAULT '',
	"entered_verification_code" text DEFAULT '',
	"extracted_verification_code" text DEFAULT '',
	"extracted_student_name" text DEFAULT '',
	"extracted_school_name" text DEFAULT '',
	"extracted_academic_year" text DEFAULT '',
	"extracted_term" text DEFAULT '',
	"extracted_class_level" text DEFAULT '',
	"claimed_average" double precision,
	"recomputed_average" double precision,
	"extracted_subjects_json" text DEFAULT '[]',
	"checks_json" text DEFAULT '[]',
	"fraud_flags_json" text DEFAULT '[]',
	"trust_score" integer DEFAULT 0 NOT NULL,
	"verdict" text NOT NULL,
	"review_status" text DEFAULT 'PENDING' NOT NULL,
	"review_notes" text DEFAULT '',
	"reviewed_by" integer,
	"reviewed_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saas_application_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"doc_type" text DEFAULT 'AUTHORIZATION_LETTER' NOT NULL,
	"original_filename" text NOT NULL,
	"stored_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saas_payment_submissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"submission_ref" text NOT NULL,
	"application_id" integer,
	"school_id" integer,
	"plan_id" integer NOT NULL,
	"purpose" text DEFAULT 'NEW_SCHOOL' NOT NULL,
	"payment_method" text NOT NULL,
	"amount_submitted" double precision NOT NULL,
	"currency" text DEFAULT 'XAF' NOT NULL,
	"transaction_ref" text NOT NULL,
	"payment_date" text DEFAULT '' NOT NULL,
	"sender_number" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '',
	"proof_stored_filename" text DEFAULT '' NOT NULL,
	"proof_original_filename" text DEFAULT '' NOT NULL,
	"proof_mime_type" text DEFAULT '' NOT NULL,
	"proof_size_bytes" integer DEFAULT 0 NOT NULL,
	"proof_sha256" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'PENDING_REVIEW' NOT NULL,
	"confirmed_amount" double precision,
	"reviewer_notes" text DEFAULT '',
	"verified_by" integer,
	"verified_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "saas_payment_submissions_submission_ref_unique" UNIQUE("submission_ref")
);
--> statement-breakpoint
CREATE TABLE "saas_platform_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"platform_name" text DEFAULT 'KRR GLOBAL' NOT NULL,
	"platform_tagline_en" text DEFAULT 'Simplifying Education Administration. Connecting Schools, Parents and Students.' NOT NULL,
	"platform_tagline_fr" text DEFAULT 'Simplifier l’administration scolaire. Connecter écoles, parents et élèves.' NOT NULL,
	"company_legal_name" text DEFAULT 'KRR GLOBAL Education Systems' NOT NULL,
	"support_email" text DEFAULT 'support@krrglobal.com' NOT NULL,
	"support_phone" text DEFAULT '+237 600 000 000' NOT NULL,
	"company_address" text DEFAULT 'Douala, Cameroon' NOT NULL,
	"registration_enabled" integer DEFAULT 1 NOT NULL,
	"default_currency" text DEFAULT 'XAF' NOT NULL,
	"default_duration_days" integer DEFAULT 365 NOT NULL,
	"auto_expire_enabled" integer DEFAULT 1 NOT NULL,
	"default_grace_days" integer DEFAULT 7 NOT NULL,
	"trial_policy_note" text DEFAULT 'Optional evaluation trials may be configured per subscription plan.' NOT NULL,
	"upgrade_policy_note" text DEFAULT 'Schools may upgrade or renew their active subscription by submitting verified Mobile Money proof.' NOT NULL,
	"mtn_momo_enabled" integer DEFAULT 1 NOT NULL,
	"mtn_momo_number" text DEFAULT '+237 670 000 100' NOT NULL,
	"mtn_momo_account_name" text DEFAULT 'KRR GLOBAL SaaS Subscriptions' NOT NULL,
	"mtn_momo_instructions" text DEFAULT 'Dial *126#, transfer the exact subscription amount to the official KRR GLOBAL MTN MoMo number, keep your transaction reference ID, and upload your confirmation screenshot.' NOT NULL,
	"orange_money_enabled" integer DEFAULT 1 NOT NULL,
	"orange_money_number" text DEFAULT '+237 690 000 200' NOT NULL,
	"orange_money_account_name" text DEFAULT 'KRR GLOBAL SaaS Subscriptions' NOT NULL,
	"orange_money_instructions" text DEFAULT 'Dial #150#, transfer the exact subscription amount to the official KRR GLOBAL Orange Money number, keep your transaction reference ID, and upload your confirmation screenshot.' NOT NULL,
	"accepted_currencies_json" text DEFAULT '["XAF"]' NOT NULL,
	"require_proof_upload" integer DEFAULT 1 NOT NULL,
	"require_transaction_ref" integer DEFAULT 1 NOT NULL,
	"payment_alert_email" text DEFAULT 'billing@krrglobal.com' NOT NULL,
	"required_fields_json" text DEFAULT '["schoolName","schoolType","country","city","schoolPhone","adminFullName","adminEmail","adminPhone","password"]' NOT NULL,
	"required_docs_json" text DEFAULT '["PAYMENT_PROOF"]' NOT NULL,
	"require_admin_approval" integer DEFAULT 1 NOT NULL,
	"email_app_submitted_tpl" text DEFAULT 'We have received your school onboarding application ({applicationNumber}). Please complete Mobile Money payment and upload proof to proceed.' NOT NULL,
	"email_more_info_tpl" text DEFAULT 'Additional verification details are requested for application {applicationNumber}: {note}' NOT NULL,
	"email_rejected_tpl" text DEFAULT 'Your subscription payment verification for {applicationNumber} could not be confirmed: {note}' NOT NULL,
	"email_activated_tpl" text DEFAULT 'Congratulations! {schoolName} is now active on KRR GLOBAL. Sign in at {loginUrl} using your administrator email.' NOT NULL,
	"hero_headline_en" text DEFAULT 'Clear Admissions, Honest Fee Records & Bilingual School Administration' NOT NULL,
	"hero_headline_fr" text DEFAULT 'Inscriptions Claires, Suivi Fiable des Frais et Gestion Scolaire Bilingue' NOT NULL,
	"hero_subheadline_en" text DEFAULT 'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 PDF receipts from home.' NOT NULL,
	"hero_subheadline_fr" text DEFAULT 'Conçu pour les écoles maternelles, primaires, secondaires et techniques : les parents inscrivent leurs enfants en ligne, l’économat vérifie chaque transfert MTN MoMo ou Orange Money avant toute validation et les familles téléchargent leur reçu PDF officiel à distance.' NOT NULL,
	"overview_title_en" text DEFAULT 'Practical Software for School Proprietors, Principals, Bursars & Parents' NOT NULL,
	"overview_title_fr" text DEFAULT 'Un Outil Pratique pour Fondateurs, Chefs d’Établissement, Économes et Parents' NOT NULL,
	"overview_body_en" text DEFAULT 'Across Cameroon and Central Africa, school offices spend September and January sorting paper admission files, handwritten receipt books, and disputed Mobile Money transfers. KRR GLOBAL replaces stacked spreadsheets and carbon-copy pads with separate, audit-logged workspaces for each school so admissions officers, teachers, bursars, parents, and students work from one verified record.' NOT NULL,
	"overview_body_fr" text DEFAULT 'Chaque rentrée, les secrétariats et économats passent des semaines à trier des dossiers papier, des carnets à souche et des confirmations Mobile Money contestées. KRR GLOBAL remplace les cahiers dispersés par un espace isolé et audité par établissement où direction, enseignants, économat, parents et élèves consultent des données concordantes.' NOT NULL,
	"features_json" text DEFAULT '[]' NOT NULL,
	"benefits_json" text DEFAULT '[]' NOT NULL,
	"onboarding_steps_json" text DEFAULT '[]' NOT NULL,
	"payment_explanation_en" text DEFAULT 'School subscriptions and student tuition fees are never auto-debited or blindly credited. Payers transfer the exact amount to the published MTN Mobile Money or Orange Money account, enter the operator transaction reference ID, and attach the confirmation screenshot or SMS PDF. An authorized administrator checks the actual Mobile Money statement before clicking Approve, which updates the ledger and issues an official receipt.' NOT NULL,
	"payment_explanation_fr" text DEFAULT 'Les abonnements d’établissements et les frais de scolarité ne sont jamais prélevés automatiquement ni crédités sans contrôle. Le payeur effectue le virement vers le numéro officiel MTN Mobile Money ou Orange Money affiché, saisit la référence opérateur et joint la capture de confirmation. L’administrateur habilité vérifie la réception réelle des fonds avant toute validation.' NOT NULL,
	"faqs_json" text DEFAULT '[]' NOT NULL,
	"visible_sections_json" text DEFAULT '{"overview":true,"features":true,"benefits":true,"pricing":true,"onboarding":true,"payment_guide":true,"faq":true,"contact":true,"verify":true,"schools_directory":false}' NOT NULL,
	"about_content_en" text DEFAULT 'KRR GLOBAL was designed directly around the daily realities of Anglophone and Francophone schools in Cameroon and neighboring countries. During peak back-to-school weeks, parents queue outside bursary windows just to confirm whether a bank slip or Mobile Money transfer arrived, while principals struggle to reconcile handwritten class lists with actual paid enrollment.

Our platform gives each accredited school its own isolated tenant portal. Proprietors and principals configure exact academic levels—from Nursery and Primary through GCE O/L & A/L, BEPC, Probatoire, Baccalauréat, and technical CAP trades—alongside class-specific tuition schedules and 3-tranche installment plans.

Financial integrity is built into every workflow: no student balance or school subscription changes until a human bursar or Super Administrator inspects the Mobile Money transaction ID and proof screenshot, after which an immutable ledger entry and QR-verifiable A4 receipt or report card are generated.' NOT NULL,
	"about_content_fr" text DEFAULT 'KRR GLOBAL a été conçu à partir des réalités quotidiennes des établissements anglophones, francophones et bilingues. À chaque rentrée, les parents attendent devant l’économat pour faire pointer un bordereau ou un transfert Mobile Money pendant que la direction peine à rapprocher les effectifs en classe et la trésorerie.

La plateforme attribue à chaque école un espace cloisonné. La direction paramètre ses niveaux exacts — du maternel et primaire jusqu’au GCE O/L & A/L, BEPC, Probatoire, Baccalauréat et spécialités techniques CAP — ainsi que les grilles tarifaires et échéanciers par tranches.

Aucune écriture comptable n’est modifiée automatiquement : chaque preuve MTN MoMo ou Orange Money est examinée avant la génération d’un reçu PDF officiel vérifiable par code QR.' NOT NULL,
	"privacy_policy_en" text DEFAULT '1. Purpose of Collection: KRR GLOBAL collects only the personal, academic, and payment verification records required to run authorized school admissions, student evaluations, tuition billing, and official document verification.

2. Tenant Isolation & Private File Vault: Student birth certificates, prior report cards, digital administrator signatures, and Mobile Money proof screenshots are stored in private server directories outside public web folders. Files are served exclusively through authenticated permission checks scoped to the owning school or parent.

3. Public Verification Boundaries: Public receipt and report card verification lookups expose only the minimum confirmation fields (school name, student name/matricule, confirmed amount or weighted average, and document status) needed to prove authenticity and detect tampering.

4. Data Custody & Inquiries: KRR GLOBAL never sells student, parent, or staff records to third-party brokers. Schools retain full administrative custody over their enrolled rosters and may request account updates or export archives via our support desk.' NOT NULL,
	"privacy_policy_fr" text DEFAULT '1. Finalité de la collecte : KRR GLOBAL recueille uniquement les données nécessaires aux inscriptions scolaires, au suivi académique, à la facturation de la scolarité et à l’authentification des reçus et bulletins.

2. Cloisonnement et stockage privé : Les actes de naissance, anciens bulletins, signatures administratives et captures Mobile Money sont conservés dans des répertoires privés inaccessibles par lien public direct et contrôlés par rôle utilisateur.

3. Limites de vérification publique : Les recherches publiques par code QR affichent uniquement les éléments indispensables pour confirmer l’authenticité d’un reçu ou d’un bulletin officiel.

4. Confidentialité : Aucune donnée d’élève ou de famille n’est revendue ni cédée à des fins commerciales.' NOT NULL,
	"terms_content_en" text DEFAULT '1. Institutional Subscriptions: School workspaces are provisioned per institution under the student, staff, and storage limits of the chosen plan. Submission of an application starts a review workflow; accounts move to ACTIVE status only after a Platform Super Administrator verifies payment proof.

2. Grace Period & Expiry Handling: When an annual subscription reaches its end date, the school enters a configured grace period before switching to read-only protection so existing academic and financial history remains readable while renewal is processed.

3. Acceptable Use & Role Accountability: School owners and principals are responsible for assigning accurate bursar, teacher, and admissions permissions within their campus. All receipt confirmations, fee adjustments, reversals, and report card publications are stamped with actor user IDs and timestamps.

4. Parent & Student Accounts: Parents are responsible for keeping login credentials confidential and verifying the official school Mobile Money number inside their portal before sending funds.' NOT NULL,
	"terms_content_fr" text DEFAULT '1. Abonnements des établissements : Chaque espace école est activé selon les quotas du forfait choisi après vérification manuelle du paiement par un Super Administrateur.

2. Période de grâce : À l’échéance d’un abonnement, une période de grâce précède le passage en lecture seule afin de préserver la consultation des archives.

3. Responsabilité des rôles : Chaque établissement gère ses accès économat, enseignants et secrétariat ; chaque validation financière ou publication de notes est tracée dans le journal d’audit.' NOT NULL,
	"payment_policy_en" text DEFAULT '1. Manual Verification Standard: All school subscription payments and student tuition remittances via MTN Mobile Money or Orange Money require both an operator transaction reference ID and an uploaded confirmation screenshot or statement slip.

2. Pending vs. Confirmed Balances: Pending proof submissions never reduce a student balance or extend a school subscription. Only an explicit confirmation by an authorized Bursar or Platform Super Administrator updates financial totals and issues an official numbered receipt.

3. Corrections, Refunds & Reversals: Confirmed receipts are never silently deleted. Any overpayment adjustment or erroneous confirmation is recorded through an audited reversal or credit adjustment entry.

4. Rejected & Flagged Submissions: When a transfer cannot be matched on the receiving wallet statement, the reviewer records an explicit reason so the payer may submit clearer evidence or recover misdirected funds with their telecom operator.' NOT NULL,
	"payment_policy_fr" text DEFAULT '1. Norme de validation manuelle : Tout règlement par MTN Mobile Money ou Orange Money requiert une référence de transaction valide et un justificatif lisible.

2. Soldes en attente et confirmés : Une preuve en attente ne diminue jamais la dette scolaire tant que l’économe ou le Super Administrateur n’a pas validé l’encaissement réel.

3. Régularisations et annulations : Un reçu confirmé n’est jamais supprimé ; toute correction fait l’objet d’une écriture d’annulation ou d’avoir auditée.' NOT NULL,
	"cookie_notice_en" text DEFAULT 'Essential cookies and local storage are used strictly for session security, language selection, and theme preferences.' NOT NULL,
	"cookie_notice_fr" text DEFAULT 'Des cookies essentiels sont utilisés pour la sécurité de session, la langue et le thème.' NOT NULL,
	"cookie_consent_enabled" integer DEFAULT 1 NOT NULL,
	"seo_title" text DEFAULT 'KRR GLOBAL – Bilingual School Admissions, Tuition Verification & Academic Portal' NOT NULL,
	"seo_meta_description" text DEFAULT 'Manage online school registration, GCE & BEPC/BAC grading, installment schedules, manual MTN MoMo & Orange Money verification, and QR-verified official PDF receipts.' NOT NULL,
	"seo_keywords" text DEFAULT 'school management software cameroon, school fees payment, MTN MoMo tuition, Orange Money school fees, bilingual school ERP, KRR GLOBAL' NOT NULL,
	"canonical_base_url" text DEFAULT '' NOT NULL,
	"og_title" text DEFAULT 'KRR GLOBAL – Bilingual School Admissions & Verified Fee Administration' NOT NULL,
	"og_description" text DEFAULT 'Online student admissions, bilingual report cards, installment tracking, and verified Mobile Money receipts.' NOT NULL,
	"og_image_url" text DEFAULT '' NOT NULL,
	"robots_directive" text DEFAULT 'index, follow' NOT NULL,
	"sitemap_enabled" integer DEFAULT 1 NOT NULL,
	"adsense_publisher_id" text DEFAULT '' NOT NULL,
	"adsense_enabled" integer DEFAULT 0 NOT NULL,
	"footer_copyright" text DEFAULT 'KRR GLOBAL. All rights reserved.' NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saas_school_applications" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_number" text NOT NULL,
	"plan_id" integer NOT NULL,
	"billing_period" text DEFAULT 'ANNUAL' NOT NULL,
	"school_name" text NOT NULL,
	"school_type" text DEFAULT 'BILINGUAL_SECONDARY' NOT NULL,
	"registration_number" text DEFAULT '',
	"country" text DEFAULT 'CM' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '',
	"school_phone" text DEFAULT '' NOT NULL,
	"school_email" text DEFAULT '' NOT NULL,
	"currency" text DEFAULT 'XAF' NOT NULL,
	"admin_full_name" text NOT NULL,
	"admin_email" text NOT NULL,
	"admin_phone" text DEFAULT '' NOT NULL,
	"admin_password_hash" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"extra_fields_json" text DEFAULT '{}' NOT NULL,
	"status" text DEFAULT 'PENDING_PAYMENT' NOT NULL,
	"assigned_school_id" integer,
	"admin_notes" text DEFAULT '',
	"info_request_message" text DEFAULT '',
	"rejection_reason" text DEFAULT '',
	"reviewed_by" integer,
	"reviewed_at" text,
	"activated_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "saas_school_applications_application_number_unique" UNIQUE("application_number")
);
--> statement-breakpoint
CREATE TABLE "saas_subscription_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"plan_id" integer,
	"previous_plan_id" integer,
	"action" text NOT NULL,
	"starts_at" text,
	"ends_at" text,
	"notes" text DEFAULT '',
	"actor_user_id" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saas_subscription_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fr" text DEFAULT '' NOT NULL,
	"description_en" text DEFAULT '' NOT NULL,
	"description_fr" text DEFAULT '' NOT NULL,
	"billing_period" text DEFAULT 'ANNUAL' NOT NULL,
	"duration_days" integer DEFAULT 365 NOT NULL,
	"price" double precision DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'XAF' NOT NULL,
	"max_students" integer DEFAULT 500 NOT NULL,
	"max_staff" integer DEFAULT 50 NOT NULL,
	"storage_limit_mb" integer DEFAULT 2048 NOT NULL,
	"allowed_modules_json" text DEFAULT '{"library":true,"resources":true,"transport":true,"boarding":true,"messaging":true,"timetable":true,"hr_attendance":true}' NOT NULL,
	"features_json" text DEFAULT '[]' NOT NULL,
	"trial_enabled" integer DEFAULT 0 NOT NULL,
	"trial_days" integer DEFAULT 0 NOT NULL,
	"grace_period_days" integer DEFAULT 7 NOT NULL,
	"expired_mode" text DEFAULT 'READ_ONLY' NOT NULL,
	"allow_upgrade" integer DEFAULT 1 NOT NULL,
	"allow_downgrade" integer DEFAULT 1 NOT NULL,
	"is_featured" integer DEFAULT 0 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"sort_order" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "saas_subscription_plans_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "scheduled_reminders" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"installment_schedule_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"parent_id" integer NOT NULL,
	"channel" text NOT NULL,
	"trigger_type" text NOT NULL,
	"scheduled_for" text NOT NULL,
	"status" text DEFAULT 'SCHEDULED' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text DEFAULT '',
	"sent_at" text,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schema_migrations" (
	"version" text PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
	"applied_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_branding_assets" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"asset_type" text NOT NULL,
	"stored_filename" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"uploaded_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "school_branding_assets_stored_filename_unique" UNIQUE("stored_filename")
);
--> statement-breakpoint
CREATE TABLE "school_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"title_en" text NOT NULL,
	"title_fr" text DEFAULT '',
	"event_type" text DEFAULT 'ACADEMIC' NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text DEFAULT '',
	"location" text DEFAULT '',
	"description" text DEFAULT '',
	"is_public" integer DEFAULT 1 NOT NULL,
	"created_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_fee_schedules" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"title" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"snapshot_json" text DEFAULT '{}' NOT NULL,
	"notes" text DEFAULT '',
	"published_at" text,
	"published_by" integer,
	"created_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_module_settings" (
	"school_id" integer PRIMARY KEY NOT NULL,
	"library_enabled" integer DEFAULT 1 NOT NULL,
	"resources_enabled" integer DEFAULT 1 NOT NULL,
	"transport_enabled" integer DEFAULT 1 NOT NULL,
	"boarding_enabled" integer DEFAULT 1 NOT NULL,
	"messaging_enabled" integer DEFAULT 1 NOT NULL,
	"timetable_enabled" integer DEFAULT 1 NOT NULL,
	"hr_attendance_enabled" integer DEFAULT 1 NOT NULL,
	"updated_by" integer,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_payment_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"method" text NOT NULL,
	"account_holder_name" text NOT NULL,
	"phone_number" text NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"is_active" integer DEFAULT 0 NOT NULL,
	"updated_by" integer,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_public_pages" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"slug" text NOT NULL,
	"page_type" text DEFAULT 'CUSTOM' NOT NULL,
	"title_en" text NOT NULL,
	"title_fr" text DEFAULT '',
	"summary_en" text DEFAULT '',
	"summary_fr" text DEFAULT '',
	"body_en" text DEFAULT '',
	"body_fr" text DEFAULT '',
	"seo_title" text DEFAULT '',
	"seo_description" text DEFAULT '',
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"scheduled_at" text,
	"show_in_nav" integer DEFAULT 1 NOT NULL,
	"show_in_footer" integer DEFAULT 1 NOT NULL,
	"sort_order" integer DEFAULT 10 NOT NULL,
	"updated_by" integer,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_resources" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"class_id" integer,
	"subject_id" integer,
	"title" text NOT NULL,
	"resource_type" text DEFAULT 'STUDY_GUIDE' NOT NULL,
	"url_or_ref" text NOT NULL,
	"description" text DEFAULT '',
	"is_public" integer DEFAULT 0 NOT NULL,
	"uploaded_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"plan_name" text NOT NULL,
	"billing_cycle" text DEFAULT 'ANNUAL' NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"starts_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"ends_at" text,
	"max_students" integer DEFAULT 1000 NOT NULL,
	"white_label_enabled" integer DEFAULT 0 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"plan_id" integer,
	"grace_ends_at" text,
	"max_staff" integer DEFAULT 50 NOT NULL,
	"storage_limit_mb" integer DEFAULT 2048 NOT NULL,
	"allowed_modules_json" text DEFAULT '{}',
	"expired_mode" text DEFAULT 'READ_ONLY' NOT NULL,
	"updated_at" text DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE "schools" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"slogan" text DEFAULT '',
	"logo_url" text DEFAULT '',
	"country" text DEFAULT 'CM' NOT NULL,
	"currency" text DEFAULT 'XAF' NOT NULL,
	"timezone" text DEFAULT 'Africa/Douala' NOT NULL,
	"address" text DEFAULT '',
	"city" text DEFAULT '',
	"region" text DEFAULT '',
	"phone" text DEFAULT '',
	"email" text DEFAULT '',
	"website" text DEFAULT '',
	"registration_number" text DEFAULT '',
	"tax_id" text DEFAULT '',
	"receipt_declaration" text DEFAULT 'This receipt acknowledges the payment amount stated above, as reviewed and confirmed by the authorized school administration. It is an official record of the confirmed payment and should be retained for future reference.',
	"authorized_signatory_name" text DEFAULT '',
	"authorized_signatory_title" text DEFAULT 'School Bursar',
	"white_label_footer" integer DEFAULT 1 NOT NULL,
	"seo_title" text DEFAULT '',
	"seo_description" text DEFAULT '',
	"seo_keywords" text DEFAULT '',
	"public_description" text DEFAULT '',
	"academic_programmes" text DEFAULT '',
	"facilities" text DEFAULT '',
	"faqs_json" text DEFAULT '[]',
	"subscription_plan" text DEFAULT 'STANDARD' NOT NULL,
	"subscription_status" text DEFAULT 'ACTIVE' NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"short_name" text DEFAULT '',
	"legal_name" text DEFAULT '',
	"school_type" text DEFAULT 'Comprehensive',
	"education_systems_json" text DEFAULT '["ANGLOPHONE","FRANCOPHONE"]',
	"education_pathways_json" text DEFAULT '["GENERAL","TECHNICAL"]',
	"authorization_ref" text DEFAULT '',
	"postal_address" text DEFAULT '',
	"division" text DEFAULT '',
	"gps_location" text DEFAULT '',
	"secondary_phone" text DEFAULT '',
	"whatsapp_contact" text DEFAULT '',
	"admissions_email" text DEFAULT '',
	"finance_email" text DEFAULT '',
	"admin_email" text DEFAULT '',
	"social_links_json" text DEFAULT '{}',
	"opening_hours" text DEFAULT '',
	"default_language" text DEFAULT 'en',
	"available_languages_json" text DEFAULT '["en","fr"]',
	"copyright_text" text DEFAULT '',
	"copyright_year_auto" integer DEFAULT 1 NOT NULL,
	"footer_description" text DEFAULT '',
	"quick_links_json" text DEFAULT '[]',
	"main_nav_json" text DEFAULT '[]',
	"footer_nav_json" text DEFAULT '[]',
	"emergency_contact_info" text DEFAULT '',
	"favicon_url" text DEFAULT '',
	CONSTRAINT "schools_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" text NOT NULL,
	"ip_address" text DEFAULT '',
	"user_agent" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "staff_attendance" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"attendance_date" text NOT NULL,
	"status" text NOT NULL,
	"note" text DEFAULT '',
	"recorded_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"department_id" integer,
	"staff_code" text DEFAULT '',
	"job_title" text DEFAULT '',
	"employment_type" text DEFAULT 'FULL_TIME' NOT NULL,
	"employment_status" text DEFAULT 'ACTIVE' NOT NULL,
	"hire_date" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"qualifications" text DEFAULT '',
	"specialization" text DEFAULT '',
	CONSTRAINT "staff_profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "student_assessments" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"class_id" integer NOT NULL,
	"subject_id" integer NOT NULL,
	"teacher_user_id" integer NOT NULL,
	"term" text NOT NULL,
	"assessment_type" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"assessment_date" text DEFAULT '' NOT NULL,
	"obtained_score" double precision DEFAULT 0 NOT NULL,
	"max_score" double precision DEFAULT 20 NOT NULL,
	"percentage" double precision DEFAULT 0 NOT NULL,
	"grade_letter" text DEFAULT '' NOT NULL,
	"teacher_comment" text DEFAULT '',
	"submission_status" text DEFAULT 'DRAFT' NOT NULL,
	"submitted_at" text,
	"reviewed_by" integer,
	"reviewed_at" text,
	"review_note" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_fee_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"class_id" integer,
	"education_system" text DEFAULT '',
	"pathway_type" text DEFAULT '',
	"student_category" text DEFAULT 'NEW',
	"fee_items_json" text DEFAULT '[]' NOT NULL,
	"installment_policy_json" text DEFAULT '{}',
	"total_billed" double precision DEFAULT 0 NOT NULL,
	"created_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"trade_id" integer,
	"stream_id" integer
);
--> statement-breakpoint
CREATE TABLE "student_invoices" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"invoice_number" text NOT NULL,
	"title" text NOT NULL,
	"category" text DEFAULT 'TUITION' NOT NULL,
	"total_amount" double precision NOT NULL,
	"confirmed_paid" double precision DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'UNPAID' NOT NULL,
	"due_date" text NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "student_invoices_invoice_number_unique" UNIQUE("invoice_number")
);
--> statement-breakpoint
CREATE TABLE "student_subject_enrolments" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"class_id" integer,
	"subject_id" integer NOT NULL,
	"assignment_id" integer,
	"curriculum_version_id" integer,
	"enrolment_type" text DEFAULT 'COMPULSORY' NOT NULL,
	"subject_name_snapshot" text DEFAULT '',
	"subject_code_snapshot" text DEFAULT '',
	"coefficient_snapshot" double precision DEFAULT 1 NOT NULL,
	"ca_weight_pct" double precision DEFAULT 30 NOT NULL,
	"practical_weight_pct" double precision DEFAULT 0 NOT NULL,
	"exam_weight_pct" double precision DEFAULT 70 NOT NULL,
	"has_practical" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"enrolled_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"parent_id" integer NOT NULL,
	"admission_id" integer,
	"student_reg_no" text NOT NULL,
	"full_name" text NOT NULL,
	"date_of_birth" text DEFAULT '',
	"gender" text DEFAULT '',
	"nationality" text DEFAULT '',
	"class_id" integer,
	"academic_year_id" integer,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"photo_document_id" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"student_category" text DEFAULT 'NEW',
	"education_system" text DEFAULT '',
	"pathway_type" text DEFAULT '',
	"trade_id" integer,
	"stream_id" integer,
	"curriculum_version_id" integer,
	"user_id" integer
);
--> statement-breakpoint
CREATE TABLE "subject_elective_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"education_system" text DEFAULT 'ANGLOPHONE',
	"trade_id" integer,
	"stream_id" integer,
	"class_id" integer,
	"name_en" text NOT NULL,
	"name_fr" text DEFAULT '',
	"min_select" integer DEFAULT 0 NOT NULL,
	"max_select" integer DEFAULT 1 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"coefficient" double precision DEFAULT 1 NOT NULL,
	"name_en" text DEFAULT '',
	"name_fr" text DEFAULT '',
	"description_en" text DEFAULT '',
	"description_fr" text DEFAULT '',
	"subject_type" text DEFAULT 'CORE',
	"department" text DEFAULT '',
	"default_has_practical" integer DEFAULT 0 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_configurations" (
	"key" text PRIMARY KEY NOT NULL,
	"value_json" text NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_error_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"severity" text DEFAULT 'ERROR' NOT NULL,
	"source" text DEFAULT 'API' NOT NULL,
	"method" text DEFAULT '' NOT NULL,
	"path" text DEFAULT '' NOT NULL,
	"status_code" integer DEFAULT 500 NOT NULL,
	"message" text NOT NULL,
	"school_id" integer,
	"user_id" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teacher_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"teacher_user_id" integer NOT NULL,
	"class_id" integer NOT NULL,
	"subject_id" integer NOT NULL,
	"academic_year_id" integer NOT NULL,
	"trade_id" integer,
	"stream_id" integer,
	"is_active" integer DEFAULT 1 NOT NULL,
	"term" text DEFAULT 'ALL' NOT NULL,
	"marks_deadline" text DEFAULT '',
	"notes" text DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE "technical_trades" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"system_code" text NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fr" text NOT NULL,
	"description_en" text DEFAULT '',
	"description_fr" text DEFAULT '',
	"practical_focus" text DEFAULT '',
	"exam_board" text DEFAULT '',
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_by" integer,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "timetable_slots" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"academic_year_id" integer,
	"class_id" integer NOT NULL,
	"subject_id" integer NOT NULL,
	"teacher_user_id" integer,
	"day_of_week" integer NOT NULL,
	"start_time" text NOT NULL,
	"end_time" text NOT NULL,
	"room_label" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transport_allocations" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"route_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"pickup_stop" text DEFAULT '',
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transport_routes" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer NOT NULL,
	"route_name" text NOT NULL,
	"driver_name" text DEFAULT '',
	"driver_phone" text DEFAULT '',
	"vehicle_plate" text DEFAULT '',
	"annual_fee" double precision DEFAULT 0 NOT NULL,
	"stops_summary" text DEFAULT '',
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_login_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"school_id" integer,
	"email" text NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	"outcome" text DEFAULT 'SUCCESS' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"ip_address" text DEFAULT '' NOT NULL,
	"user_agent" text DEFAULT '' NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '',
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"mfa_enabled" integer DEFAULT 0 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "website_advertising_settings" (
	"school_id" integer PRIMARY KEY NOT NULL,
	"adsense_publisher_id" text DEFAULT '',
	"auto_ads_enabled" integer DEFAULT 0 NOT NULL,
	"ads_enabled" integer DEFAULT 0 NOT NULL,
	"ad_units_json" text DEFAULT '{}' NOT NULL,
	"placements_json" text DEFAULT '{"header":false,"sidebar":true,"in_content":false,"footer":false}' NOT NULL,
	"show_desktop" integer DEFAULT 1 NOT NULL,
	"show_mobile" integer DEFAULT 1 NOT NULL,
	"ads_txt_content" text DEFAULT '',
	"cookie_consent_enabled" integer DEFAULT 1 NOT NULL,
	"updated_by" integer,
	"updated_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_id" integer,
	"recipient_phone" text NOT NULL,
	"template_name" text NOT NULL,
	"category" text NOT NULL,
	"status" text NOT NULL,
	"provider_response" text DEFAULT '',
	"created_at" text DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') NOT NULL
);
--> statement-breakpoint
ALTER TABLE "academic_history" ADD CONSTRAINT "academic_history_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_history" ADD CONSTRAINT "academic_history_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_history" ADD CONSTRAINT "academic_history_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_history" ADD CONSTRAINT "academic_history_from_class_id_classes_id_fk" FOREIGN KEY ("from_class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_history" ADD CONSTRAINT "academic_history_to_class_id_classes_id_fk" FOREIGN KEY ("to_class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_history" ADD CONSTRAINT "academic_history_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_results" ADD CONSTRAINT "academic_results_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_results" ADD CONSTRAINT "academic_results_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_results" ADD CONSTRAINT "academic_results_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_results" ADD CONSTRAINT "academic_results_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_results" ADD CONSTRAINT "academic_results_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_results" ADD CONSTRAINT "academic_results_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_results" ADD CONSTRAINT "academic_results_curriculum_version_id_curriculum_versions_id_fk" FOREIGN KEY ("curriculum_version_id") REFERENCES "public"."curriculum_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_results" ADD CONSTRAINT "academic_results_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_years" ADD CONSTRAINT "academic_years_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_verification_tokens" ADD CONSTRAINT "account_verification_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "administrator_signatures" ADD CONSTRAINT "administrator_signatures_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "administrator_signatures" ADD CONSTRAINT "administrator_signatures_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "administrator_signatures" ADD CONSTRAINT "administrator_signatures_stamp_asset_id_school_branding_assets_id_fk" FOREIGN KEY ("stamp_asset_id") REFERENCES "public"."school_branding_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "administrator_signatures" ADD CONSTRAINT "administrator_signatures_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_parent_id_parents_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_requested_class_id_classes_id_fk" FOREIGN KEY ("requested_class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_trade_id_technical_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."technical_trades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_stream_id_education_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."education_streams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boarding_allocations" ADD CONSTRAINT "boarding_allocations_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boarding_allocations" ADD CONSTRAINT "boarding_allocations_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_curriculum_version_id_curriculum_versions_id_fk" FOREIGN KEY ("curriculum_version_id") REFERENCES "public"."curriculum_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_trade_id_technical_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."technical_trades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_stream_id_education_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."education_streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_elective_group_id_subject_elective_groups_id_fk" FOREIGN KEY ("elective_group_id") REFERENCES "public"."subject_elective_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_subject_assignments" ADD CONSTRAINT "class_subject_assignments_prerequisite_subject_id_subjects_id_fk" FOREIGN KEY ("prerequisite_subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_pathway_id_education_pathways_id_fk" FOREIGN KEY ("pathway_id") REFERENCES "public"."education_pathways"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_trade_id_technical_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."technical_trades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_stream_id_education_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."education_streams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_class_teacher_user_id_users_id_fk" FOREIGN KEY ("class_teacher_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cloud_backup_records" ADD CONSTRAINT "cloud_backup_records_triggered_by_users_id_fk" FOREIGN KEY ("triggered_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cloud_storage_objects" ADD CONSTRAINT "cloud_storage_objects_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cloud_storage_objects" ADD CONSTRAINT "cloud_storage_objects_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_inquiries" ADD CONSTRAINT "contact_inquiries_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_versions" ADD CONSTRAINT "curriculum_versions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_versions" ADD CONSTRAINT "curriculum_versions_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_versions" ADD CONSTRAINT "curriculum_versions_copied_from_version_id_curriculum_versions_id_fk" FOREIGN KEY ("copied_from_version_id") REFERENCES "public"."curriculum_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_versions" ADD CONSTRAINT "curriculum_versions_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_versions" ADD CONSTRAINT "curriculum_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_head_user_id_users_id_fk" FOREIGN KEY ("head_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_keys" ADD CONSTRAINT "developer_api_keys_developer_id_developer_accounts_id_fk" FOREIGN KEY ("developer_id") REFERENCES "public"."developer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_keys" ADD CONSTRAINT "developer_api_keys_subscription_id_developer_api_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."developer_api_subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_keys" ADD CONSTRAINT "developer_api_keys_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_orders" ADD CONSTRAINT "developer_api_orders_developer_id_developer_accounts_id_fk" FOREIGN KEY ("developer_id") REFERENCES "public"."developer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_orders" ADD CONSTRAINT "developer_api_orders_plan_id_developer_api_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."developer_api_plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_orders" ADD CONSTRAINT "developer_api_orders_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_orders" ADD CONSTRAINT "developer_api_orders_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_subscriptions" ADD CONSTRAINT "developer_api_subscriptions_developer_id_developer_accounts_id_fk" FOREIGN KEY ("developer_id") REFERENCES "public"."developer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_subscriptions" ADD CONSTRAINT "developer_api_subscriptions_plan_id_developer_api_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."developer_api_plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_subscriptions" ADD CONSTRAINT "developer_api_subscriptions_order_id_developer_api_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."developer_api_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_subscriptions" ADD CONSTRAINT "developer_api_subscriptions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_usage_logs" ADD CONSTRAINT "developer_api_usage_logs_api_key_id_developer_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."developer_api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_api_usage_logs" ADD CONSTRAINT "developer_api_usage_logs_developer_id_developer_accounts_id_fk" FOREIGN KEY ("developer_id") REFERENCES "public"."developer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developer_sessions" ADD CONSTRAINT "developer_sessions_developer_id_developer_accounts_id_fk" FOREIGN KEY ("developer_id") REFERENCES "public"."developer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disciplinary_records" ADD CONSTRAINT "disciplinary_records_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disciplinary_records" ADD CONSTRAINT "disciplinary_records_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disciplinary_records" ADD CONSTRAINT "disciplinary_records_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_admission_id_admissions_id_fk" FOREIGN KEY ("admission_id") REFERENCES "public"."admissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "education_pathways" ADD CONSTRAINT "education_pathways_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "education_streams" ADD CONSTRAINT "education_streams_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "education_streams" ADD CONSTRAINT "education_streams_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "education_systems" ADD CONSTRAINT "education_systems_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_adjustments" ADD CONSTRAINT "fee_adjustments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_adjustments" ADD CONSTRAINT "fee_adjustments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_adjustments" ADD CONSTRAINT "fee_adjustments_invoice_id_student_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."student_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_adjustments" ADD CONSTRAINT "fee_adjustments_discount_id_fee_discounts_id_fk" FOREIGN KEY ("discount_id") REFERENCES "public"."fee_discounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_adjustments" ADD CONSTRAINT "fee_adjustments_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_adjustments" ADD CONSTRAINT "fee_adjustments_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_discounts" ADD CONSTRAINT "fee_discounts_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_discounts" ADD CONSTRAINT "fee_discounts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_pathway_id_education_pathways_id_fk" FOREIGN KEY ("pathway_id") REFERENCES "public"."education_pathways"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_trade_id_technical_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."technical_trades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_stream_id_education_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."education_streams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_schedule_id_school_fee_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."school_fee_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_structures" ADD CONSTRAINT "fee_structures_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_ledger" ADD CONSTRAINT "financial_ledger_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_ledger" ADD CONSTRAINT "financial_ledger_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_ledger" ADD CONSTRAINT "financial_ledger_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_ledger" ADD CONSTRAINT "financial_ledger_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "infrastructure_audit_logs" ADD CONSTRAINT "infrastructure_audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "infrastructure_settings" ADD CONSTRAINT "infrastructure_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plans" ADD CONSTRAINT "installment_plans_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plans" ADD CONSTRAINT "installment_plans_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plans" ADD CONSTRAINT "installment_plans_invoice_id_student_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."student_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plans" ADD CONSTRAINT "installment_plans_policy_id_installment_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."installment_policies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plans" ADD CONSTRAINT "installment_plans_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_policies" ADD CONSTRAINT "installment_policies_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_policies" ADD CONSTRAINT "installment_policies_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_policies" ADD CONSTRAINT "installment_policies_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_schedules" ADD CONSTRAINT "installment_schedules_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_schedules" ADD CONSTRAINT "installment_schedules_plan_id_installment_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."installment_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_requester_user_id_users_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_books" ADD CONSTRAINT "library_books_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_loans" ADD CONSTRAINT "library_loans_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_loans" ADD CONSTRAINT "library_loans_book_id_library_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."library_books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_loans" ADD CONSTRAINT "library_loans_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_loans" ADD CONSTRAINT "library_loans_borrower_user_id_users_id_fk" FOREIGN KEY ("borrower_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_loans" ADD CONSTRAINT "library_loans_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marks_submission_logs" ADD CONSTRAINT "marks_submission_logs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marks_submission_logs" ADD CONSTRAINT "marks_submission_logs_teacher_user_id_users_id_fk" FOREIGN KEY ("teacher_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marks_submission_logs" ADD CONSTRAINT "marks_submission_logs_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marks_submission_logs" ADD CONSTRAINT "marks_submission_logs_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marks_submission_logs" ADD CONSTRAINT "marks_submission_logs_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marks_submission_logs" ADD CONSTRAINT "marks_submission_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocr_extractions" ADD CONSTRAINT "ocr_extractions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocr_extractions" ADD CONSTRAINT "ocr_extractions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocr_extractions" ADD CONSTRAINT "ocr_extractions_admission_id_admissions_id_fk" FOREIGN KEY ("admission_id") REFERENCES "public"."admissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocr_extractions" ADD CONSTRAINT "ocr_extractions_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_receipts" ADD CONSTRAINT "official_receipts_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_receipts" ADD CONSTRAINT "official_receipts_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_receipts" ADD CONSTRAINT "official_receipts_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_receipts" ADD CONSTRAINT "official_receipts_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parents" ADD CONSTRAINT "parents_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parents" ADD CONSTRAINT "parents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_invoice_id_student_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."student_invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_installment_schedule_id_installment_schedules_id_fk" FOREIGN KEY ("installment_schedule_id") REFERENCES "public"."installment_schedules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_audit_logs" ADD CONSTRAINT "payment_audit_logs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_audit_logs" ADD CONSTRAINT "payment_audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_proofs" ADD CONSTRAINT "payment_proofs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_proofs" ADD CONSTRAINT "payment_proofs_submission_id_payment_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."payment_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_proofs" ADD CONSTRAINT "payment_proofs_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_invoice_id_student_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."student_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_installment_schedule_id_installment_schedules_id_fk" FOREIGN KEY ("installment_schedule_id") REFERENCES "public"."installment_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_parent_id_parents_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_submission_id_payment_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."payment_submissions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_verifications" ADD CONSTRAINT "payment_verifications_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_verifications" ADD CONSTRAINT "payment_verifications_submission_id_payment_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."payment_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_verifications" ADD CONSTRAINT "payment_verifications_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_messages" ADD CONSTRAINT "portal_messages_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_messages" ADD CONSTRAINT "portal_messages_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_messages" ADD CONSTRAINT "portal_messages_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_messages" ADD CONSTRAINT "portal_messages_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practical_assessments" ADD CONSTRAINT "practical_assessments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practical_assessments" ADD CONSTRAINT "practical_assessments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practical_assessments" ADD CONSTRAINT "practical_assessments_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practical_assessments" ADD CONSTRAINT "practical_assessments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practical_assessments" ADD CONSTRAINT "practical_assessments_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practical_assessments" ADD CONSTRAINT "practical_assessments_assessed_by_users_id_fk" FOREIGN KEY ("assessed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_signature_records" ADD CONSTRAINT "receipt_signature_records_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_signature_records" ADD CONSTRAINT "receipt_signature_records_receipt_id_official_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."official_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_signature_records" ADD CONSTRAINT "receipt_signature_records_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_signature_records" ADD CONSTRAINT "receipt_signature_records_approving_admin_id_users_id_fk" FOREIGN KEY ("approving_admin_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_signature_records" ADD CONSTRAINT "receipt_signature_records_signature_config_id_administrator_signatures_id_fk" FOREIGN KEY ("signature_config_id") REFERENCES "public"."administrator_signatures"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_verifications" ADD CONSTRAINT "receipt_verifications_receipt_id_official_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."official_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_records" ADD CONSTRAINT "refund_records_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_records" ADD CONSTRAINT "refund_records_original_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("original_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_records" ADD CONSTRAINT "refund_records_original_receipt_id_official_receipts_id_fk" FOREIGN KEY ("original_receipt_id") REFERENCES "public"."official_receipts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_records" ADD CONSTRAINT "refund_records_processed_by_users_id_fk" FOREIGN KEY ("processed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_records" ADD CONSTRAINT "report_card_records_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_records" ADD CONSTRAINT "report_card_records_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_records" ADD CONSTRAINT "report_card_records_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_records" ADD CONSTRAINT "report_card_records_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_records" ADD CONSTRAINT "report_card_records_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_scanner_configs" ADD CONSTRAINT "report_card_scanner_configs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_scanner_configs" ADD CONSTRAINT "report_card_scanner_configs_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_scans" ADD CONSTRAINT "report_card_scans_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_scans" ADD CONSTRAINT "report_card_scans_scanned_by_user_id_users_id_fk" FOREIGN KEY ("scanned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_scans" ADD CONSTRAINT "report_card_scans_admission_id_admissions_id_fk" FOREIGN KEY ("admission_id") REFERENCES "public"."admissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_scans" ADD CONSTRAINT "report_card_scans_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_scans" ADD CONSTRAINT "report_card_scans_matched_record_id_report_card_records_id_fk" FOREIGN KEY ("matched_record_id") REFERENCES "public"."report_card_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card_scans" ADD CONSTRAINT "report_card_scans_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_application_documents" ADD CONSTRAINT "saas_application_documents_application_id_saas_school_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."saas_school_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_payment_submissions" ADD CONSTRAINT "saas_payment_submissions_application_id_saas_school_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."saas_school_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_payment_submissions" ADD CONSTRAINT "saas_payment_submissions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_payment_submissions" ADD CONSTRAINT "saas_payment_submissions_plan_id_saas_subscription_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."saas_subscription_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_payment_submissions" ADD CONSTRAINT "saas_payment_submissions_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_school_applications" ADD CONSTRAINT "saas_school_applications_plan_id_saas_subscription_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."saas_subscription_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_school_applications" ADD CONSTRAINT "saas_school_applications_assigned_school_id_schools_id_fk" FOREIGN KEY ("assigned_school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_school_applications" ADD CONSTRAINT "saas_school_applications_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_subscription_history" ADD CONSTRAINT "saas_subscription_history_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_subscription_history" ADD CONSTRAINT "saas_subscription_history_plan_id_saas_subscription_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."saas_subscription_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_subscription_history" ADD CONSTRAINT "saas_subscription_history_previous_plan_id_saas_subscription_plans_id_fk" FOREIGN KEY ("previous_plan_id") REFERENCES "public"."saas_subscription_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saas_subscription_history" ADD CONSTRAINT "saas_subscription_history_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_reminders" ADD CONSTRAINT "scheduled_reminders_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_reminders" ADD CONSTRAINT "scheduled_reminders_installment_schedule_id_installment_schedules_id_fk" FOREIGN KEY ("installment_schedule_id") REFERENCES "public"."installment_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_reminders" ADD CONSTRAINT "scheduled_reminders_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_reminders" ADD CONSTRAINT "scheduled_reminders_parent_id_parents_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_branding_assets" ADD CONSTRAINT "school_branding_assets_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_branding_assets" ADD CONSTRAINT "school_branding_assets_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_events" ADD CONSTRAINT "school_events_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_events" ADD CONSTRAINT "school_events_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_fee_schedules" ADD CONSTRAINT "school_fee_schedules_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_fee_schedules" ADD CONSTRAINT "school_fee_schedules_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_fee_schedules" ADD CONSTRAINT "school_fee_schedules_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_fee_schedules" ADD CONSTRAINT "school_fee_schedules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_module_settings" ADD CONSTRAINT "school_module_settings_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_module_settings" ADD CONSTRAINT "school_module_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_payment_accounts" ADD CONSTRAINT "school_payment_accounts_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_payment_accounts" ADD CONSTRAINT "school_payment_accounts_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_public_pages" ADD CONSTRAINT "school_public_pages_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_public_pages" ADD CONSTRAINT "school_public_pages_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_resources" ADD CONSTRAINT "school_resources_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_resources" ADD CONSTRAINT "school_resources_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_resources" ADD CONSTRAINT "school_resources_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_resources" ADD CONSTRAINT "school_resources_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_subscriptions" ADD CONSTRAINT "school_subscriptions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assessments" ADD CONSTRAINT "student_assessments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assessments" ADD CONSTRAINT "student_assessments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assessments" ADD CONSTRAINT "student_assessments_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assessments" ADD CONSTRAINT "student_assessments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assessments" ADD CONSTRAINT "student_assessments_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assessments" ADD CONSTRAINT "student_assessments_teacher_user_id_users_id_fk" FOREIGN KEY ("teacher_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assessments" ADD CONSTRAINT "student_assessments_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_fee_snapshots" ADD CONSTRAINT "student_fee_snapshots_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_fee_snapshots" ADD CONSTRAINT "student_fee_snapshots_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_fee_snapshots" ADD CONSTRAINT "student_fee_snapshots_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_fee_snapshots" ADD CONSTRAINT "student_fee_snapshots_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_fee_snapshots" ADD CONSTRAINT "student_fee_snapshots_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_fee_snapshots" ADD CONSTRAINT "student_fee_snapshots_trade_id_technical_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."technical_trades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_fee_snapshots" ADD CONSTRAINT "student_fee_snapshots_stream_id_education_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."education_streams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_invoices" ADD CONSTRAINT "student_invoices_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_invoices" ADD CONSTRAINT "student_invoices_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_invoices" ADD CONSTRAINT "student_invoices_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_subject_enrolments" ADD CONSTRAINT "student_subject_enrolments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_subject_enrolments" ADD CONSTRAINT "student_subject_enrolments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_subject_enrolments" ADD CONSTRAINT "student_subject_enrolments_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_subject_enrolments" ADD CONSTRAINT "student_subject_enrolments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_subject_enrolments" ADD CONSTRAINT "student_subject_enrolments_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_subject_enrolments" ADD CONSTRAINT "student_subject_enrolments_assignment_id_class_subject_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."class_subject_assignments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_subject_enrolments" ADD CONSTRAINT "student_subject_enrolments_curriculum_version_id_curriculum_versions_id_fk" FOREIGN KEY ("curriculum_version_id") REFERENCES "public"."curriculum_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_parent_id_parents_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_admission_id_admissions_id_fk" FOREIGN KEY ("admission_id") REFERENCES "public"."admissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_photo_document_id_documents_id_fk" FOREIGN KEY ("photo_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_trade_id_technical_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."technical_trades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_stream_id_education_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."education_streams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_curriculum_version_id_curriculum_versions_id_fk" FOREIGN KEY ("curriculum_version_id") REFERENCES "public"."curriculum_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_elective_groups" ADD CONSTRAINT "subject_elective_groups_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_elective_groups" ADD CONSTRAINT "subject_elective_groups_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_elective_groups" ADD CONSTRAINT "subject_elective_groups_trade_id_technical_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."technical_trades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_elective_groups" ADD CONSTRAINT "subject_elective_groups_stream_id_education_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."education_streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_elective_groups" ADD CONSTRAINT "subject_elective_groups_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_error_logs" ADD CONSTRAINT "system_error_logs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_error_logs" ADD CONSTRAINT "system_error_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_teacher_user_id_users_id_fk" FOREIGN KEY ("teacher_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_trade_id_technical_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."technical_trades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_assignments" ADD CONSTRAINT "teacher_assignments_stream_id_education_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."education_streams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technical_trades" ADD CONSTRAINT "technical_trades_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technical_trades" ADD CONSTRAINT "technical_trades_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD CONSTRAINT "timetable_slots_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD CONSTRAINT "timetable_slots_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD CONSTRAINT "timetable_slots_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD CONSTRAINT "timetable_slots_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD CONSTRAINT "timetable_slots_teacher_user_id_users_id_fk" FOREIGN KEY ("teacher_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_allocations" ADD CONSTRAINT "transport_allocations_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_allocations" ADD CONSTRAINT "transport_allocations_route_id_transport_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."transport_routes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_allocations" ADD CONSTRAINT "transport_allocations_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_routes" ADD CONSTRAINT "transport_routes_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_login_history" ADD CONSTRAINT "user_login_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_login_history" ADD CONSTRAINT "user_login_history_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "website_advertising_settings" ADD CONSTRAINT "website_advertising_settings_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "website_advertising_settings" ADD CONSTRAINT "website_advertising_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_logs" ADD CONSTRAINT "whatsapp_logs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_academic_results_school_id_student_id_academic_year_id_subj" ON "academic_results" USING btree ("school_id","student_id","academic_year_id","subject_id","term");--> statement-breakpoint
CREATE INDEX "idx_acad_res_status" ON "academic_results" USING btree ("school_id","class_id","subject_id","term","submission_status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_academic_years_school_id_name" ON "academic_years" USING btree ("school_id","name");--> statement-breakpoint
CREATE INDEX "idx_admissions_school" ON "admissions" USING btree ("school_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_attendance_school_id_student_id_attendance_date" ON "attendance" USING btree ("school_id","student_id","attendance_date");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_boarding_allocations_school_id_student_id" ON "boarding_allocations" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "idx_curr_assign_school" ON "class_subject_assignments" USING btree ("school_id","academic_year_id","trade_id","stream_id","class_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_classes_school_id_academic_year_id_name_section" ON "classes" USING btree ("school_id","academic_year_id","name","section");--> statement-breakpoint
CREATE INDEX "idx_cloud_files_school" ON "cloud_storage_objects" USING btree ("school_id","storage_bucket");--> statement-breakpoint
CREATE INDEX "idx_cloud_files_entity" ON "cloud_storage_objects" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "idx_contact_inquiries_status" ON "contact_inquiries" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_departments_school_id_code" ON "departments" USING btree ("school_id","code");--> statement-breakpoint
CREATE INDEX "idx_dev_keys_hash" ON "developer_api_keys" USING btree ("key_hash","status");--> statement-breakpoint
CREATE INDEX "idx_dev_orders_status" ON "developer_api_orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_dev_subs_dev" ON "developer_api_subscriptions" USING btree ("developer_id","status");--> statement-breakpoint
CREATE INDEX "idx_dev_usage_dev" ON "developer_api_usage_logs" USING btree ("developer_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_disciplinary_student" ON "disciplinary_records" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_education_pathways_school_id_code" ON "education_pathways" USING btree ("school_id","code");--> statement-breakpoint
CREATE INDEX "idx_pathways_school" ON "education_pathways" USING btree ("school_id","system_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_education_streams_school_id_system_code_code" ON "education_streams" USING btree ("school_id","system_code","code");--> statement-breakpoint
CREATE INDEX "idx_streams_school" ON "education_streams" USING btree ("school_id","system_code","stream_category","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_education_systems_school_id_code" ON "education_systems" USING btree ("school_id","code");--> statement-breakpoint
CREATE INDEX "idx_infra_audit_created" ON "infrastructure_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_leave_school" ON "leave_requests" USING btree ("school_id","status");--> statement-breakpoint
CREATE INDEX "idx_marks_logs_school" ON "marks_submission_logs" USING btree ("school_id","teacher_user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notification_preferences_school_id_user_id" ON "notification_preferences" USING btree ("school_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_parents_school_id_user_id" ON "parents" USING btree ("school_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_submissions_school_status" ON "payment_submissions" USING btree ("school_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payment_transactions_school_id_payment_method_transaction_r" ON "payment_transactions" USING btree ("school_id","payment_method","transaction_ref");--> statement-breakpoint
CREATE INDEX "idx_messages_participants" ON "portal_messages" USING btree ("school_id","sender_user_id","recipient_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_report_card_records_school_id_student_id_academic_year_id_t" ON "report_card_records" USING btree ("school_id","student_id","academic_year_id","term");--> statement-breakpoint
CREATE INDEX "idx_rc_records_code" ON "report_card_records" USING btree ("school_id","verification_code");--> statement-breakpoint
CREATE INDEX "idx_rc_scans_school" ON "report_card_scans" USING btree ("school_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_saas_pay_status" ON "saas_payment_submissions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_saas_apps_email_status" ON "saas_school_applications" USING btree ("admin_email","status");--> statement-breakpoint
CREATE INDEX "idx_saas_sub_history_school" ON "saas_subscription_history" USING btree ("school_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_scheduled_reminders_installment_schedule_id_channel_trigger" ON "scheduled_reminders" USING btree ("installment_schedule_id","channel","trigger_type");--> statement-breakpoint
CREATE INDEX "idx_reminders_due" ON "scheduled_reminders" USING btree ("status","scheduled_for");--> statement-breakpoint
CREATE INDEX "idx_branding_school" ON "school_branding_assets" USING btree ("school_id","asset_type","is_active");--> statement-breakpoint
CREATE INDEX "idx_events_school" ON "school_events" USING btree ("school_id","start_date");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_school_payment_accounts_school_id_method" ON "school_payment_accounts" USING btree ("school_id","method");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_school_public_pages_school_id_slug" ON "school_public_pages" USING btree ("school_id","slug");--> statement-breakpoint
CREATE INDEX "idx_pages_school" ON "school_public_pages" USING btree ("school_id","status","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_staff_attendance_school_id_user_id_attendance_date" ON "staff_attendance" USING btree ("school_id","user_id","attendance_date");--> statement-breakpoint
CREATE INDEX "idx_stu_assess_scope" ON "student_assessments" USING btree ("school_id","teacher_user_id","class_id","subject_id","term");--> statement-breakpoint
CREATE INDEX "idx_fee_snapshots_student" ON "student_fee_snapshots" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "idx_invoices_student" ON "student_invoices" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_student_subject_enrolments_school_id_student_id_academic_ye" ON "student_subject_enrolments" USING btree ("school_id","student_id","academic_year_id","subject_id");--> statement-breakpoint
CREATE INDEX "idx_stu_subj_enrol" ON "student_subject_enrolments" USING btree ("school_id","student_id","academic_year_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_students_school_id_student_reg_no" ON "students" USING btree ("school_id","student_reg_no");--> statement-breakpoint
CREATE INDEX "idx_students_user" ON "students" USING btree ("school_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_students_school" ON "students" USING btree ("school_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_subjects_school_id_code" ON "subjects" USING btree ("school_id","code");--> statement-breakpoint
CREATE INDEX "idx_sys_err_created" ON "system_error_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_teacher_assignments_school_id_teacher_user_id_class_id_subj" ON "teacher_assignments" USING btree ("school_id","teacher_user_id","class_id","subject_id","academic_year_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_technical_trades_school_id_system_code_code" ON "technical_trades" USING btree ("school_id","system_code","code");--> statement-breakpoint
CREATE INDEX "idx_trades_school" ON "technical_trades" USING btree ("school_id","system_code","is_active");--> statement-breakpoint
CREATE INDEX "idx_timetable_class" ON "timetable_slots" USING btree ("school_id","class_id","day_of_week");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_transport_allocations_school_id_student_id" ON "transport_allocations" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "idx_login_hist_email" ON "user_login_history" USING btree ("email","created_at");