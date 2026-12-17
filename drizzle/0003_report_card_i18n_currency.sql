-- KRR GLOBAL Migration 010: Digital Report Card Suite, Bilingual Governance (EN/FR) & Multi-Currency Governance (XAF / International)

ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "allowed_languages_json" text NOT NULL DEFAULT '["en","fr"]';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "report_language_mode" text NOT NULL DEFAULT 'bilingual';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "terminology_mode" text NOT NULL DEFAULT 'auto';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "currency_symbol" text NOT NULL DEFAULT 'FCFA';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "currency_precision" integer NOT NULL DEFAULT 0;
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "currency_locale" text NOT NULL DEFAULT 'fr-CM';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "allowed_currencies_json" text NOT NULL DEFAULT '["XAF"]';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "multi_currency_enabled" integer NOT NULL DEFAULT 0;
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "bilingual_enabled" integer NOT NULL DEFAULT 1;
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "campus_photo_asset_id" integer;
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "ministry_name_en" text NOT NULL DEFAULT '';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "ministry_name_fr" text NOT NULL DEFAULT '';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "regional_delegation_en" text NOT NULL DEFAULT '';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "regional_delegation_fr" text NOT NULL DEFAULT '';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "divisional_delegation_en" text NOT NULL DEFAULT '';
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "divisional_delegation_fr" text NOT NULL DEFAULT '';
--> statement-breakpoint

ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "language_mode" text NOT NULL DEFAULT 'follow_school';
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "academic_section" text NOT NULL DEFAULT '';
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "terminology_mode" text NOT NULL DEFAULT 'auto';
--> statement-breakpoint

ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "guardian_phone" text NOT NULL DEFAULT '';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "place_of_birth" text NOT NULL DEFAULT '';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "preferred_report_language" text NOT NULL DEFAULT 'follow_class';
--> statement-breakpoint

ALTER TABLE "academic_results" ADD COLUMN IF NOT EXISTS "competency_code" text NOT NULL DEFAULT '';
ALTER TABLE "academic_results" ADD COLUMN IF NOT EXISTS "competency_label_en" text NOT NULL DEFAULT '';
ALTER TABLE "academic_results" ADD COLUMN IF NOT EXISTS "competency_label_fr" text NOT NULL DEFAULT '';
ALTER TABLE "academic_results" ADD COLUMN IF NOT EXISTS "class_min_score" double precision;
ALTER TABLE "academic_results" ADD COLUMN IF NOT EXISTS "class_max_score" double precision;
ALTER TABLE "academic_results" ADD COLUMN IF NOT EXISTS "class_avg_score" double precision;
ALTER TABLE "academic_results" ADD COLUMN IF NOT EXISTS "subject_rank" integer;
--> statement-breakpoint

ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "workflow_status" text NOT NULL DEFAULT 'DRAFT';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "version_number" integer NOT NULL DEFAULT 1;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "verified_by" integer;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "verified_at" text;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "approved_by" integer;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "approved_at" text;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "published_by" integer;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "published_at" text;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "returned_by" integer;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "returned_at" text;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "return_reason" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "amendment_reason" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "language_mode" text NOT NULL DEFAULT 'bilingual';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "currency_code" text NOT NULL DEFAULT 'XAF';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "currency_snapshot" text NOT NULL DEFAULT 'XAF';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "grading_scale_id" integer;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "template_id" integer;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "class_rank" integer;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "class_size" integer NOT NULL DEFAULT 0;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "class_average" double precision;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "class_highest_avg" double precision;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "class_lowest_avg" double precision;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "annual_average" double precision;
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "council_decision" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "class_teacher_comment" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "principal_comment" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "frozen_grading_scale_json" text NOT NULL DEFAULT '{}';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "frozen_template_json" text NOT NULL DEFAULT '{}';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "frozen_comment_bank_json" text NOT NULL DEFAULT '{}';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "frozen_branding_json" text NOT NULL DEFAULT '{}';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "frozen_conduct_json" text NOT NULL DEFAULT '{}';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "frozen_signatures_json" text NOT NULL DEFAULT '[]';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "pdf_file_uuid" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "pdf_stored_filename" text NOT NULL DEFAULT '';
ALTER TABLE "report_card_records" ADD COLUMN IF NOT EXISTS "updated_at" text NOT NULL DEFAULT '';
--> statement-breakpoint

ALTER TABLE "student_invoices" ADD COLUMN IF NOT EXISTS "currency_snapshot" text NOT NULL DEFAULT '';
ALTER TABLE "student_invoices" ADD COLUMN IF NOT EXISTS "currency_label_snapshot" text NOT NULL DEFAULT '';
ALTER TABLE "student_invoices" ADD COLUMN IF NOT EXISTS "exchange_rate_applied" double precision;
ALTER TABLE "student_invoices" ADD COLUMN IF NOT EXISTS "converted_amount" double precision;
ALTER TABLE "student_invoices" ADD COLUMN IF NOT EXISTS "target_currency" text NOT NULL DEFAULT '';
ALTER TABLE "student_invoices" ADD COLUMN IF NOT EXISTS "conversion_source" text NOT NULL DEFAULT '';
--> statement-breakpoint

ALTER TABLE "payment_submissions" ADD COLUMN IF NOT EXISTS "currency_snapshot" text NOT NULL DEFAULT '';
ALTER TABLE "payment_submissions" ADD COLUMN IF NOT EXISTS "currency_label_snapshot" text NOT NULL DEFAULT '';
ALTER TABLE "payment_submissions" ADD COLUMN IF NOT EXISTS "exchange_rate_applied" double precision;
ALTER TABLE "payment_submissions" ADD COLUMN IF NOT EXISTS "converted_amount" double precision;
ALTER TABLE "payment_submissions" ADD COLUMN IF NOT EXISTS "target_currency" text NOT NULL DEFAULT '';
ALTER TABLE "payment_submissions" ADD COLUMN IF NOT EXISTS "conversion_source" text NOT NULL DEFAULT '';
--> statement-breakpoint

ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "currency_label_snapshot" text NOT NULL DEFAULT '';
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "exchange_rate_applied" double precision;
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "converted_amount" double precision;
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "target_currency" text NOT NULL DEFAULT '';
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "conversion_source" text NOT NULL DEFAULT '';
--> statement-breakpoint

ALTER TABLE "school_expenses" ADD COLUMN IF NOT EXISTS "currency_label_snapshot" text NOT NULL DEFAULT '';
ALTER TABLE "school_expenses" ADD COLUMN IF NOT EXISTS "exchange_rate_applied" double precision;
ALTER TABLE "school_expenses" ADD COLUMN IF NOT EXISTS "converted_amount" double precision;
ALTER TABLE "school_expenses" ADD COLUMN IF NOT EXISTS "target_currency" text NOT NULL DEFAULT '';
ALTER TABLE "school_expenses" ADD COLUMN IF NOT EXISTS "conversion_source" text NOT NULL DEFAULT '';
--> statement-breakpoint

ALTER TABLE "staff_payroll_records" ADD COLUMN IF NOT EXISTS "currency_label_snapshot" text NOT NULL DEFAULT '';
ALTER TABLE "staff_payroll_records" ADD COLUMN IF NOT EXISTS "exchange_rate_applied" double precision;
ALTER TABLE "staff_payroll_records" ADD COLUMN IF NOT EXISTS "converted_amount" double precision;
ALTER TABLE "staff_payroll_records" ADD COLUMN IF NOT EXISTS "target_currency" text NOT NULL DEFAULT '';
ALTER TABLE "staff_payroll_records" ADD COLUMN IF NOT EXISTS "conversion_source" text NOT NULL DEFAULT '';
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "platform_currencies" (
  "id" serial PRIMARY KEY NOT NULL,
  "code" text NOT NULL UNIQUE,
  "name_en" text NOT NULL,
  "name_fr" text NOT NULL,
  "symbol" text NOT NULL,
  "decimal_precision" integer NOT NULL DEFAULT 0,
  "locale" text NOT NULL DEFAULT 'fr-CM',
  "is_default" integer NOT NULL DEFAULT 0,
  "is_active" integer NOT NULL DEFAULT 1,
  "sort_order" integer NOT NULL DEFAULT 10,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "exchange_rates" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "base_currency" text NOT NULL,
  "quote_currency" text NOT NULL,
  "rate" double precision NOT NULL,
  "effective_date" text NOT NULL,
  "source" text NOT NULL DEFAULT 'PLATFORM_VERIFIED',
  "notes" text NOT NULL DEFAULT '',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "is_active" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_exchange_rates_pair" ON "exchange_rates" ("base_currency", "quote_currency", "effective_date");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "translation_overrides" (
  "id" serial PRIMARY KEY NOT NULL,
  "scope_key" text NOT NULL DEFAULT 'platform',
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "locale" text NOT NULL,
  "translation_key" text NOT NULL,
  "value_text" text NOT NULL,
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_translation_override_scope" ON "translation_overrides" ("scope_key", "locale", "translation_key");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "grading_scales" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "name_en" text NOT NULL,
  "name_fr" text NOT NULL DEFAULT '',
  "education_system" text NOT NULL DEFAULT 'ALL',
  "pathway_type" text NOT NULL DEFAULT 'ALL',
  "max_score" double precision NOT NULL DEFAULT 20,
  "passing_score" double precision NOT NULL DEFAULT 10,
  "is_default" integer NOT NULL DEFAULT 0,
  "is_active" integer NOT NULL DEFAULT 1,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_grading_scales_school" ON "grading_scales" ("school_id", "is_default", "is_active");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "grading_scale_bands" (
  "id" serial PRIMARY KEY NOT NULL,
  "scale_id" integer NOT NULL REFERENCES "grading_scales"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "min_score" double precision NOT NULL,
  "max_score" double precision NOT NULL,
  "min_inclusive" integer NOT NULL DEFAULT 1,
  "max_inclusive" integer NOT NULL DEFAULT 0,
  "grade_letter" text NOT NULL,
  "gpa_points" double precision NOT NULL DEFAULT 0,
  "remark_en" text NOT NULL,
  "remark_fr" text NOT NULL,
  "description_en" text NOT NULL DEFAULT '',
  "description_fr" text NOT NULL DEFAULT '',
  "is_passing" integer NOT NULL DEFAULT 1,
  "color_hex" text NOT NULL DEFAULT '#15803D',
  "sort_order" integer NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_grading_bands_scale" ON "grading_scale_bands" ("scale_id", "sort_order");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "competency_remarks" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "label_en" text NOT NULL,
  "label_fr" text NOT NULL,
  "description_en" text NOT NULL DEFAULT '',
  "description_fr" text NOT NULL DEFAULT '',
  "min_score" double precision NOT NULL DEFAULT 0,
  "max_score" double precision NOT NULL DEFAULT 20,
  "sort_order" integer NOT NULL DEFAULT 1,
  "is_active" integer NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_competency_remarks_school_code" ON "competency_remarks" ("school_id", "code");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "performance_level_descriptions" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "level_key" text NOT NULL,
  "title_en" text NOT NULL,
  "title_fr" text NOT NULL,
  "summary_en" text NOT NULL,
  "summary_fr" text NOT NULL,
  "min_score" double precision NOT NULL DEFAULT 0,
  "max_score" double precision NOT NULL DEFAULT 20,
  "sort_order" integer NOT NULL DEFAULT 1,
  "is_active" integer NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_perf_levels_school_key" ON "performance_level_descriptions" ("school_id", "level_key");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "teacher_comment_categories" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "title_en" text NOT NULL,
  "title_fr" text NOT NULL,
  "description_en" text NOT NULL DEFAULT '',
  "description_fr" text NOT NULL DEFAULT '',
  "header_color" text NOT NULL DEFAULT '#1E3A8A',
  "sort_order" integer NOT NULL DEFAULT 1,
  "is_active" integer NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_teacher_comment_cats_school_code" ON "teacher_comment_categories" ("school_id", "code");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "teacher_comment_bank" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "category_id" integer NOT NULL REFERENCES "teacher_comment_categories"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "comment_en" text NOT NULL,
  "comment_fr" text NOT NULL,
  "tag" text NOT NULL DEFAULT '',
  "min_score" double precision,
  "max_score" double precision,
  "is_positive" integer NOT NULL DEFAULT 1,
  "sort_order" integer NOT NULL DEFAULT 1,
  "is_active" integer NOT NULL DEFAULT 1,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_teacher_comment_bank_school_code" ON "teacher_comment_bank" ("school_id", "code");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "report_card_templates" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "template_code" text NOT NULL DEFAULT 'STANDARD_A4',
  "header_style" text NOT NULL DEFAULT 'CAMEROON_TRICOLOR_BANNER',
  "banner_color" text NOT NULL DEFAULT '#15803D',
  "accent_color" text NOT NULL DEFAULT '#0F2942',
  "ministry_name_en" text NOT NULL DEFAULT '',
  "ministry_name_fr" text NOT NULL DEFAULT '',
  "regional_delegation_en" text NOT NULL DEFAULT '',
  "regional_delegation_fr" text NOT NULL DEFAULT '',
  "divisional_delegation_en" text NOT NULL DEFAULT '',
  "divisional_delegation_fr" text NOT NULL DEFAULT '',
  "school_motto_en" text NOT NULL DEFAULT '',
  "school_motto_fr" text NOT NULL DEFAULT '',
  "page_order_json" text NOT NULL DEFAULT '["front_cover","academic_pages","grading_reference","comment_bank","back_cover"]',
  "include_front_cover" integer NOT NULL DEFAULT 1,
  "include_grading_reference" integer NOT NULL DEFAULT 1,
  "include_comment_bank" integer NOT NULL DEFAULT 1,
  "include_conduct_section" integer NOT NULL DEFAULT 1,
  "include_back_cover" integer NOT NULL DEFAULT 1,
  "back_cover_headline_en" text NOT NULL DEFAULT '',
  "back_cover_headline_fr" text NOT NULL DEFAULT '',
  "back_cover_body_en" text NOT NULL DEFAULT '',
  "back_cover_body_fr" text NOT NULL DEFAULT '',
  "back_cover_programmes_json" text NOT NULL DEFAULT '[]',
  "footer_note_en" text NOT NULL DEFAULT '',
  "footer_note_fr" text NOT NULL DEFAULT '',
  "is_default" integer NOT NULL DEFAULT 1,
  "is_active" integer NOT NULL DEFAULT 1,
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_rc_templates_school" ON "report_card_templates" ("school_id", "is_default", "is_active");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "student_conduct_evaluations" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "academic_year_id" integer NOT NULL REFERENCES "academic_years"("id") ON DELETE CASCADE,
  "class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "term" text NOT NULL,
  "unjustified_absences" integer NOT NULL DEFAULT 0,
  "justified_absences" integer NOT NULL DEFAULT 0,
  "late_arrivals" integer NOT NULL DEFAULT 0,
  "suspensions" integer NOT NULL DEFAULT 0,
  "detention_hours" double precision NOT NULL DEFAULT 0,
  "conduct_rating" text NOT NULL DEFAULT 'GOOD',
  "conduct_comment_en" text NOT NULL DEFAULT '',
  "conduct_comment_fr" text NOT NULL DEFAULT '',
  "class_teacher_comment" text NOT NULL DEFAULT '',
  "principal_comment" text NOT NULL DEFAULT '',
  "council_decision" text NOT NULL DEFAULT '',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_student_conduct_term" ON "student_conduct_evaluations" ("school_id", "student_id", "academic_year_id", "term");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "report_card_versions" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "record_id" integer NOT NULL REFERENCES "report_card_records"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "academic_year_id" integer NOT NULL REFERENCES "academic_years"("id") ON DELETE CASCADE,
  "term" text NOT NULL,
  "version_number" integer NOT NULL,
  "workflow_status" text NOT NULL,
  "amendment_reason" text NOT NULL DEFAULT '',
  "verification_code" text NOT NULL DEFAULT '',
  "snapshot_hash" text NOT NULL DEFAULT '',
  "document_sha256" text NOT NULL DEFAULT '',
  "weighted_average" double precision NOT NULL DEFAULT 0,
  "total_coefficient" double precision NOT NULL DEFAULT 0,
  "language_mode" text NOT NULL DEFAULT 'bilingual',
  "currency_code" text NOT NULL DEFAULT 'XAF',
  "packet_json" text NOT NULL DEFAULT '{}',
  "pdf_file_uuid" text NOT NULL DEFAULT '',
  "pdf_stored_filename" text NOT NULL DEFAULT '',
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_report_card_version" ON "report_card_versions" ("record_id", "version_number");
