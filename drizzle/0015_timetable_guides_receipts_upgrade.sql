-- KRR GLOBAL Migration 0015: Timetable publish/conflict fields, Past Question language,
-- Receipt reissue copy metadata, and freshness-verified generated platform guides registry.

ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "term" text NOT NULL DEFAULT 'Term 1';
--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "slot_type" text NOT NULL DEFAULT 'LESSON';
--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "is_published" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "published_at" text DEFAULT '';
--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "published_by" integer REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "notes" text DEFAULT '';
--> statement-breakpoint
ALTER TABLE "timetable_slots" ADD COLUMN IF NOT EXISTS "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_timetable_teacher" ON "timetable_slots" ("school_id", "teacher_user_id", "day_of_week");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_timetable_published" ON "timetable_slots" ("school_id", "is_published", "term");
--> statement-breakpoint
ALTER TABLE "past_exam_questions" ADD COLUMN IF NOT EXISTS "language" text NOT NULL DEFAULT 'en';
--> statement-breakpoint
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "reissue_count" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "last_reissued_at" text DEFAULT '';
--> statement-breakpoint
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "last_reissued_by" integer REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "term_label" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "official_receipts" ADD COLUMN IF NOT EXISTS "is_copy" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "generated_platform_guides" (
  "id" serial PRIMARY KEY,
  "guide_key" text NOT NULL,
  "lang" text NOT NULL DEFAULT 'en',
  "version" integer NOT NULL DEFAULT 1,
  "source_revision" text NOT NULL,
  "page_count" integer NOT NULL,
  "storage_file_uuid" text NOT NULL,
  "file_sha256" text NOT NULL,
  "size_bytes" integer NOT NULL DEFAULT 0,
  "generated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "generated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_generated_platform_guides_key_lang" ON "generated_platform_guides" ("guide_key", "lang");
