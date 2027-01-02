ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "audience_type" text NOT NULL DEFAULT 'ALL';--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "target_ids_json" text NOT NULL DEFAULT '[]';--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'PUBLISHED';--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "published_at" text DEFAULT '';--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS');--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "stream_id" integer REFERENCES "education_streams"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "trade_id" integer REFERENCES "technical_trades"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "period_count" integer NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "subject_session_code" text NOT NULL DEFAULT '';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teacher_progression_sheets" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "academic_year_id" integer REFERENCES "academic_years"("id") ON DELETE SET NULL,
  "term" text NOT NULL DEFAULT 'Term 1',
  "title" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "source_type" text NOT NULL DEFAULT 'TEMPLATE',
  "department_id" integer REFERENCES "departments"("id") ON DELETE SET NULL,
  "class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "subject_id" integer REFERENCES "subjects"("id") ON DELETE SET NULL,
  "deadline_date" text DEFAULT '',
  "file_uuid" text DEFAULT '',
  "original_filename" text DEFAULT '',
  "mime_type" text DEFAULT '',
  "size_bytes" integer NOT NULL DEFAULT 0,
  "template_json" text NOT NULL DEFAULT '{}',
  "status" text NOT NULL DEFAULT 'DRAFT',
  "is_published" integer NOT NULL DEFAULT 0,
  "published_at" text DEFAULT '',
  "published_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_prog_sheets_school" ON "teacher_progression_sheets" ("school_id", "term", "is_published");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teacher_progression_assignments" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "sheet_id" integer NOT NULL REFERENCES "teacher_progression_sheets"("id") ON DELETE CASCADE,
  "teacher_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "subject_id" integer REFERENCES "subjects"("id") ON DELETE SET NULL,
  "department_id" integer REFERENCES "departments"("id") ON DELETE SET NULL,
  "downloaded_at" text DEFAULT '',
  "download_count" integer NOT NULL DEFAULT 0,
  "submission_status" text NOT NULL DEFAULT 'PENDING',
  "actual_content_json" text NOT NULL DEFAULT '{}',
  "lessons_completed" integer NOT NULL DEFAULT 0,
  "lessons_pending" integer NOT NULL DEFAULT 0,
  "teaching_challenges" text NOT NULL DEFAULT '',
  "teacher_remarks" text NOT NULL DEFAULT '',
  "teacher_signature_text" text NOT NULL DEFAULT '',
  "submitted_at" text DEFAULT '',
  "is_late" integer NOT NULL DEFAULT 0,
  "vp_remarks" text NOT NULL DEFAULT '',
  "reviewed_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "reviewed_at" text DEFAULT '',
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_prog_assign_sheet_teacher_cls_subj" ON "teacher_progression_assignments" ("sheet_id", "teacher_user_id", COALESCE("class_id", 0), COALESCE("subject_id", 0));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_prog_assign_teacher" ON "teacher_progression_assignments" ("school_id", "teacher_user_id", "submission_status");--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "workflow_status" text NOT NULL DEFAULT 'ISSUED';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "template_key" text NOT NULL DEFAULT 'STANDARD';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "body_text" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "signatory_name" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "signatory_title" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "class_label" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "registration_no_snapshot" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "student_name_snapshot" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "school_name_snapshot" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "academic_period_label" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "pdf_file_uuid" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "reissue_count" integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "parent_cert_id" integer REFERENCES "issued_certificates"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "amendment_reason" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "approved_by" integer REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "approved_at" text DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "issued_at" text DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "expires_at" text DEFAULT '';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "metadata_json" text NOT NULL DEFAULT '{}';--> statement-breakpoint
ALTER TABLE "issued_certificates" ADD COLUMN IF NOT EXISTS "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ranking_snapshots" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "academic_year_id" integer REFERENCES "academic_years"("id") ON DELETE SET NULL,
  "term" text NOT NULL,
  "scope_type" text NOT NULL,
  "scope_id" integer,
  "division" text DEFAULT '',
  "tie_policy" text NOT NULL DEFAULT 'STANDARD_COMPETITION',
  "missing_policy" text NOT NULL DEFAULT 'EXCLUDE_INCOMPLETE',
  "results_json" text NOT NULL DEFAULT '[]',
  "computed_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "computed_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ranking_snap_school" ON "ranking_snapshots" ("school_id", "term", "scope_type");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "honour_roll_awards" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "academic_year_id" integer REFERENCES "academic_years"("id") ON DELETE SET NULL,
  "term" text NOT NULL,
  "division" text NOT NULL,
  "trade_id" integer REFERENCES "technical_trades"("id") ON DELETE SET NULL,
  "award_category" text NOT NULL,
  "position" integer NOT NULL,
  "weighted_average" double precision NOT NULL DEFAULT 0,
  "class_size" integer NOT NULL DEFAULT 0,
  "division_size" integer NOT NULL DEFAULT 0,
  "tie_policy" text NOT NULL DEFAULT 'STANDARD_COMPETITION',
  "ranking_snapshot_json" text NOT NULL DEFAULT '{}',
  "status" text NOT NULL DEFAULT 'ELIGIBLE',
  "certificate_id" integer REFERENCES "issued_certificates"("id") ON DELETE SET NULL,
  "certificate_number" text DEFAULT '',
  "verification_code" text DEFAULT '',
  "pdf_file_uuid" text DEFAULT '',
  "approved_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "approved_at" text DEFAULT '',
  "issued_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "issued_at" text DEFAULT '',
  "revoked_reason" text DEFAULT '',
  "reissue_count" integer NOT NULL DEFAULT 0,
  "download_count" integer NOT NULL DEFAULT 0,
  "last_downloaded_at" text DEFAULT '',
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_honour_roll_unique_award" ON "honour_roll_awards" ("school_id", "student_id", COALESCE("academic_year_id", 0), "term", "award_category");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_honour_roll_school" ON "honour_roll_awards" ("school_id", "term", "division", "status");
