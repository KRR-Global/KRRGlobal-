-- 0010: Multi-Level Education Management Architecture (Nursery, Primary, Secondary & Custom Levels)
-- Strictly additive migration preserving all existing Secondary School tables, rows, and constraints.

CREATE TABLE IF NOT EXISTS "education_levels" (
  "id" serial PRIMARY KEY,
  "code" text NOT NULL UNIQUE,
  "name_en" text NOT NULL,
  "name_fr" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "sort_order" integer NOT NULL DEFAULT 1,
  "is_system" integer NOT NULL DEFAULT 0,
  "is_active" integer NOT NULL DEFAULT 1,
  "default_naming_scheme" text NOT NULL DEFAULT 'STANDARD',
  "uses_numeric_marks" integer NOT NULL DEFAULT 1,
  "uses_qualitative_indicators" integer NOT NULL DEFAULT 0,
  "assessment_model" text NOT NULL DEFAULT 'NUMERIC_WEIGHTED',
  "min_age" integer,
  "max_age" integer,
  "admission_requirements_json" text NOT NULL DEFAULT '[]',
  "default_attendance_policy_json" text NOT NULL DEFAULT '{"mode":"DAILY","alert_after_absences":3}',
  "default_promotion_policy_json" text NOT NULL DEFAULT '{"require_approval":true,"min_average":10,"min_attendance_pct":75}',
  "default_timetable_settings_json" text NOT NULL DEFAULT '{"periods_per_day":6,"period_minutes":45}',
  "default_language_policy" text NOT NULL DEFAULT 'bilingual',
  "default_report_template_code" text NOT NULL DEFAULT '',
  "default_modules_json" text NOT NULL DEFAULT '[]',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS "school_education_levels" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "education_level_id" integer NOT NULL REFERENCES "education_levels"("id") ON DELETE RESTRICT,
  "is_active" integer NOT NULL DEFAULT 1,
  "naming_scheme" text NOT NULL DEFAULT '',
  "grading_scale_id" integer REFERENCES "grading_scales"("id") ON DELETE SET NULL,
  "report_card_template_id" integer REFERENCES "report_card_templates"("id") ON DELETE SET NULL,
  "promotion_policy_json" text NOT NULL DEFAULT '{}',
  "attendance_policy_json" text NOT NULL DEFAULT '{}',
  "admission_requirements_json" text NOT NULL DEFAULT '[]',
  "timetable_settings_json" text NOT NULL DEFAULT '{}',
  "fee_policy_json" text NOT NULL DEFAULT '{}',
  "exam_system_json" text NOT NULL DEFAULT '{}',
  "language_mode" text NOT NULL DEFAULT 'bilingual',
  "enabled_modules_json" text NOT NULL DEFAULT '[]',
  "role_permissions_json" text NOT NULL DEFAULT '{}',
  "assigned_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_school_edu_levels_school_level" ON "school_education_levels" ("school_id", "education_level_id");
CREATE INDEX IF NOT EXISTS "idx_school_edu_levels_active" ON "school_education_levels" ("school_id", "is_active");

CREATE TABLE IF NOT EXISTS "education_level_terms" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "academic_year_id" integer NOT NULL REFERENCES "academic_years"("id") ON DELETE CASCADE,
  "education_level_id" integer NOT NULL REFERENCES "education_levels"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "name_en" text NOT NULL,
  "name_fr" text NOT NULL,
  "term_type" text NOT NULL DEFAULT 'TERM',
  "start_date" text NOT NULL DEFAULT '',
  "end_date" text NOT NULL DEFAULT '',
  "sort_order" integer NOT NULL DEFAULT 1,
  "is_current" integer NOT NULL DEFAULT 0,
  "is_locked" integer NOT NULL DEFAULT 0,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_edu_level_terms" ON "education_level_terms" ("school_id", "academic_year_id", "education_level_id", "code");

CREATE TABLE IF NOT EXISTS "nursery_learning_areas" (
  "id" serial PRIMARY KEY,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "education_level_id" integer NOT NULL REFERENCES "education_levels"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "name_en" text NOT NULL,
  "name_fr" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "category" text NOT NULL DEFAULT 'DEVELOPMENT',
  "sort_order" integer NOT NULL DEFAULT 1,
  "is_active" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_nursery_areas_school" ON "nursery_learning_areas" ("school_id", "is_active", "sort_order");

CREATE TABLE IF NOT EXISTS "nursery_assessment_scales" (
  "id" serial PRIMARY KEY,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "label_en" text NOT NULL,
  "label_fr" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "score_rank" integer NOT NULL DEFAULT 1,
  "color_hex" text NOT NULL DEFAULT '#15803D',
  "is_default" integer NOT NULL DEFAULT 0,
  "is_active" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_nursery_scales_school" ON "nursery_assessment_scales" ("school_id", "is_active", "score_rank");

CREATE TABLE IF NOT EXISTS "nursery_assessments" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "class_id" integer NOT NULL REFERENCES "classes"("id") ON DELETE CASCADE,
  "academic_year_id" integer NOT NULL REFERENCES "academic_years"("id") ON DELETE CASCADE,
  "term_label" text NOT NULL,
  "learning_area_id" integer NOT NULL REFERENCES "nursery_learning_areas"("id") ON DELETE RESTRICT,
  "scale_id" integer REFERENCES "nursery_assessment_scales"("id") ON DELETE SET NULL,
  "indicator_code" text NOT NULL,
  "indicator_label_en" text NOT NULL DEFAULT '',
  "indicator_label_fr" text NOT NULL DEFAULT '',
  "teacher_comment" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'DRAFT',
  "assessed_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "approved_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "approved_at" text,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_nursery_assess_student_term_area" ON "nursery_assessments" ("school_id", "student_id", "academic_year_id", "term_label", "learning_area_id");

CREATE TABLE IF NOT EXISTS "nursery_report_cards" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "class_id" integer NOT NULL REFERENCES "classes"("id") ON DELETE CASCADE,
  "academic_year_id" integer NOT NULL REFERENCES "academic_years"("id") ON DELETE CASCADE,
  "term_label" text NOT NULL,
  "attendance_summary_json" text NOT NULL DEFAULT '{}',
  "items_snapshot_json" text NOT NULL DEFAULT '[]',
  "teacher_comment" text NOT NULL DEFAULT '',
  "head_teacher_comment" text NOT NULL DEFAULT '',
  "teacher_signature_name" text NOT NULL DEFAULT '',
  "head_teacher_signature_name" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'APPROVED',
  "verification_code" text NOT NULL UNIQUE,
  "issued_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "issued_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_nursery_rc_student" ON "nursery_report_cards" ("school_id", "student_id", "academic_year_id", "term_label");

CREATE TABLE IF NOT EXISTS "nursery_collection_logs" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "class_id" integer NOT NULL REFERENCES "classes"("id") ON DELETE CASCADE,
  "attendance_date" text NOT NULL,
  "check_in_at" text NOT NULL DEFAULT '',
  "check_out_at" text NOT NULL DEFAULT '',
  "dropped_by_name" text NOT NULL DEFAULT '',
  "collected_by_name" text NOT NULL DEFAULT '',
  "authorized_person_ref" text NOT NULL DEFAULT '',
  "relationship" text NOT NULL DEFAULT '',
  "verified_id_check" integer NOT NULL DEFAULT 0,
  "notes" text NOT NULL DEFAULT '',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_nursery_collect_date" ON "nursery_collection_logs" ("school_id", "attendance_date", "class_id");

CREATE TABLE IF NOT EXISTS "student_extended_profiles" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL UNIQUE REFERENCES "students"("id") ON DELETE CASCADE,
  "education_level_id" integer REFERENCES "education_levels"("id") ON DELETE SET NULL,
  "stream_label" text NOT NULL DEFAULT '',
  "nationality" text NOT NULL DEFAULT '',
  "residential_address" text NOT NULL DEFAULT '',
  "previous_school" text NOT NULL DEFAULT '',
  "emergency_contacts_json" text NOT NULL DEFAULT '[]',
  "authorized_collectors_json" text NOT NULL DEFAULT '[]',
  "medical_allergies_enc" text NOT NULL DEFAULT '',
  "blood_group" text NOT NULL DEFAULT '',
  "special_needs_note_enc" text NOT NULL DEFAULT '',
  "admission_date" text NOT NULL DEFAULT '',
  "enrollment_status" text NOT NULL DEFAULT 'ACTIVE',
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_student_ext_school_level" ON "student_extended_profiles" ("school_id", "education_level_id");

CREATE TABLE IF NOT EXISTS "primary_assessment_weights" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "education_level_id" integer NOT NULL REFERENCES "education_levels"("id") ON DELETE CASCADE,
  "term_label" text NOT NULL DEFAULT 'ALL',
  "exercises_pct" double precision NOT NULL DEFAULT 10,
  "assignments_pct" double precision NOT NULL DEFAULT 10,
  "ca_pct" double precision NOT NULL DEFAULT 10,
  "tests_pct" double precision NOT NULL DEFAULT 10,
  "midterm_pct" double precision NOT NULL DEFAULT 20,
  "end_of_term_pct" double precision NOT NULL DEFAULT 40,
  "end_of_year_pct" double precision NOT NULL DEFAULT 0,
  "max_score" double precision NOT NULL DEFAULT 20,
  "passing_score" double precision NOT NULL DEFAULT 10,
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_primary_weights_scope" ON "primary_assessment_weights" ("school_id", "education_level_id", "term_label");

CREATE TABLE IF NOT EXISTS "primary_lesson_plans" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "education_level_id" integer NOT NULL REFERENCES "education_levels"("id") ON DELETE CASCADE,
  "class_id" integer NOT NULL REFERENCES "classes"("id") ON DELETE CASCADE,
  "subject_id" integer REFERENCES "subjects"("id") ON DELETE SET NULL,
  "learning_area_id" integer REFERENCES "nursery_learning_areas"("id") ON DELETE SET NULL,
  "teacher_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "term_label" text NOT NULL DEFAULT 'Term 1',
  "week_label" text NOT NULL DEFAULT '',
  "title" text NOT NULL,
  "objectives" text NOT NULL DEFAULT '',
  "lesson_notes" text NOT NULL DEFAULT '',
  "activities" text NOT NULL DEFAULT '',
  "resources" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'DRAFT',
  "reviewed_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_primary_lessons_school_class" ON "primary_lesson_plans" ("school_id", "class_id", "education_level_id");

CREATE TABLE IF NOT EXISTS "primary_homework" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "education_level_id" integer NOT NULL REFERENCES "education_levels"("id") ON DELETE CASCADE,
  "class_id" integer NOT NULL REFERENCES "classes"("id") ON DELETE CASCADE,
  "subject_id" integer REFERENCES "subjects"("id") ON DELETE SET NULL,
  "teacher_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "instructions" text NOT NULL DEFAULT '',
  "due_date" text NOT NULL DEFAULT '',
  "activity_type" text NOT NULL DEFAULT 'HOMEWORK',
  "is_published" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_primary_hw_school_class" ON "primary_homework" ("school_id", "class_id", "due_date");

CREATE TABLE IF NOT EXISTS "student_promotions" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "education_level_id" integer NOT NULL REFERENCES "education_levels"("id") ON DELETE RESTRICT,
  "from_class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "to_class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "from_academic_year_id" integer REFERENCES "academic_years"("id") ON DELETE SET NULL,
  "to_academic_year_id" integer REFERENCES "academic_years"("id") ON DELETE SET NULL,
  "decision" text NOT NULL DEFAULT 'PROMOTED',
  "average_score" double precision,
  "attendance_rate" double precision,
  "criteria_snapshot_json" text NOT NULL DEFAULT '{}',
  "teacher_recommendation" text NOT NULL DEFAULT '',
  "approval_status" text NOT NULL DEFAULT 'PENDING',
  "requested_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "approved_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "approved_at" text,
  "transfer_school_name" text NOT NULL DEFAULT '',
  "notes" text NOT NULL DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_promotions_school_status" ON "student_promotions" ("school_id", "education_level_id", "approval_status");

CREATE TABLE IF NOT EXISTS "role_education_level_scopes" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "user_id" integer REFERENCES "users"("id") ON DELETE CASCADE,
  "role_code" text NOT NULL DEFAULT '',
  "education_level_id" integer NOT NULL REFERENCES "education_levels"("id") ON DELETE CASCADE,
  "class_id" integer REFERENCES "classes"("id") ON DELETE CASCADE,
  "department_id" integer REFERENCES "departments"("id") ON DELETE CASCADE,
  "can_manage" integer NOT NULL DEFAULT 0,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS "idx_role_edu_scopes_user" ON "role_education_level_scopes" ("school_id", "user_id", "education_level_id");

-- Additive columns on existing tables (zero impact on existing secondary school records)
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "education_level_id" integer REFERENCES "education_levels"("id") ON DELETE SET NULL;
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "stream_label" text NOT NULL DEFAULT '';
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "min_age" integer;
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "max_age" integer;
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "sort_order" integer NOT NULL DEFAULT 0;
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "admission_requirements_json" text NOT NULL DEFAULT '[]';

ALTER TABLE "subjects" ADD COLUMN IF NOT EXISTS "education_level_id" integer REFERENCES "education_levels"("id") ON DELETE SET NULL;
ALTER TABLE "subjects" ADD COLUMN IF NOT EXISTS "category" text NOT NULL DEFAULT 'CORE';
ALTER TABLE "subjects" ADD COLUMN IF NOT EXISTS "sort_order" integer NOT NULL DEFAULT 0;

ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "education_level_id" integer REFERENCES "education_levels"("id") ON DELETE SET NULL;

ALTER TABLE "fee_structures" ADD COLUMN IF NOT EXISTS "education_level_id" integer REFERENCES "education_levels"("id") ON DELETE SET NULL;
ALTER TABLE "fee_structures" ADD COLUMN IF NOT EXISTS "fee_category" text NOT NULL DEFAULT 'TUITION';

CREATE INDEX IF NOT EXISTS "idx_classes_edu_level" ON "classes" ("school_id", "education_level_id");
CREATE INDEX IF NOT EXISTS "idx_subjects_edu_level" ON "subjects" ("school_id", "education_level_id");
CREATE INDEX IF NOT EXISTS "idx_students_edu_level" ON "students" ("school_id", "education_level_id");
CREATE INDEX IF NOT EXISTS "idx_fee_structures_edu_level" ON "fee_structures" ("school_id", "education_level_id");
