-- 0013: Advanced Virtual Classroom & Extra-Large Interactive Whiteboard Upgrade

-- 1. Upgrade virtual_classroom_whiteboards metadata & collaboration columns
ALTER TABLE "virtual_classroom_whiteboards"
  ADD COLUMN IF NOT EXISTS "board_mode" text NOT NULL DEFAULT 'TEACHER_ONLY',
  ADD COLUMN IF NOT EXISTS "subject_id" integer REFERENCES "subjects"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "term_label" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "is_archived" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "is_published_to_students" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "presentation_sync" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "settings_json" text NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "last_saved_at" text;

CREATE INDEX IF NOT EXISTS "idx_vcwb_school_archived" ON "virtual_classroom_whiteboards" ("school_id", "is_archived");
CREATE INDEX IF NOT EXISTS "idx_vcwb_class_subject" ON "virtual_classroom_whiteboards" ("school_id", "class_id", "subject_id");

-- 2. Whiteboard Version History (automatic & manual named snapshots)
CREATE TABLE IF NOT EXISTS "virtual_classroom_whiteboard_versions" (
  "id" serial PRIMARY KEY,
  "whiteboard_id" integer NOT NULL REFERENCES "virtual_classroom_whiteboards"("id") ON DELETE CASCADE,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "version_number" integer NOT NULL DEFAULT 1,
  "label" text NOT NULL DEFAULT 'Autosave',
  "pages_json" text NOT NULL DEFAULT '[]',
  "active_page_index" integer NOT NULL DEFAULT 0,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_vcwbv_board" ON "virtual_classroom_whiteboard_versions" ("whiteboard_id", "id" DESC);
CREATE INDEX IF NOT EXISTS "idx_vcwbv_classroom" ON "virtual_classroom_whiteboard_versions" ("classroom_id", "school_id");

-- 3. Whiteboard Assets (imported PDFs & images stored in unified cloud storage)
CREATE TABLE IF NOT EXISTS "virtual_classroom_whiteboard_assets" (
  "id" serial PRIMARY KEY,
  "whiteboard_id" integer NOT NULL REFERENCES "virtual_classroom_whiteboards"("id") ON DELETE CASCADE,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "file_uuid" text NOT NULL,
  "asset_type" text NOT NULL DEFAULT 'IMAGE',
  "original_filename" text NOT NULL DEFAULT '',
  "page_count" integer NOT NULL DEFAULT 1,
  "mime_type" text NOT NULL DEFAULT 'application/octet-stream',
  "size_bytes" integer NOT NULL DEFAULT 0,
  "uploaded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_vcwba_classroom" ON "virtual_classroom_whiteboard_assets" ("classroom_id", "school_id");

-- 4. Classroom Live Q&A Panel
CREATE TABLE IF NOT EXISTS "virtual_classroom_questions" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "asked_by" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "asked_by_name" text NOT NULL DEFAULT '',
  "question_text" text NOT NULL,
  "answer_text" text NOT NULL DEFAULT '',
  "answered_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "answered_by_name" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'OPEN',
  "is_pinned" integer NOT NULL DEFAULT 0,
  "upvote_user_ids_json" text NOT NULL DEFAULT '[]',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "answered_at" text
);

CREATE INDEX IF NOT EXISTS "idx_vcqa_classroom" ON "virtual_classroom_questions" ("classroom_id", "school_id", "created_at");

-- 5. Whiteboard & Teaching Tools Configuration (Super Admin & School Admin)
ALTER TABLE "virtual_classroom_platform_configs"
  ADD COLUMN IF NOT EXISTS "whiteboard_enabled_global" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "whiteboard_max_pages" integer NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS "whiteboard_max_asset_mb" integer NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS "whiteboard_pdf_import_enabled" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "whiteboard_default_mode" text NOT NULL DEFAULT 'TEACHER_ONLY',
  ADD COLUMN IF NOT EXISTS "whiteboard_allowed_templates_json" text NOT NULL DEFAULT '["GENERAL","MATH_SCIENCE","TECHNICAL_CONSTRUCTION","NURSERY_PRIMARY"]',
  ADD COLUMN IF NOT EXISTS "whiteboard_storage_quota_mb" integer NOT NULL DEFAULT 2048;

ALTER TABLE "virtual_classroom_school_configs"
  ADD COLUMN IF NOT EXISTS "whiteboard_enabled" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "whiteboard_max_pages" integer NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS "whiteboard_max_asset_mb" integer NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS "whiteboard_pdf_import_enabled" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "whiteboard_default_mode" text NOT NULL DEFAULT 'TEACHER_ONLY',
  ADD COLUMN IF NOT EXISTS "whiteboard_allowed_templates_json" text NOT NULL DEFAULT '["GENERAL","MATH_SCIENCE","TECHNICAL_CONSTRUCTION","NURSERY_PRIMARY"]',
  ADD COLUMN IF NOT EXISTS "whiteboard_storage_quota_mb" integer NOT NULL DEFAULT 1024;
