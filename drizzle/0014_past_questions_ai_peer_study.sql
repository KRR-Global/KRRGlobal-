-- Migration 0014: VP Past Exam Questions Repository, Real Gemini AI Study/Lesson Prep Assistants, and Student Peer Study Classrooms

ALTER TABLE "virtual_classrooms" ADD COLUMN IF NOT EXISTS "session_kind" text NOT NULL DEFAULT 'TEACHER_CLASS';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "past_exam_questions" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE cascade,
  "class_id" integer REFERENCES "classes"("id") ON DELETE set null,
  "subject_id" integer REFERENCES "subjects"("id") ON DELETE set null,
  "education_level_code" text NOT NULL DEFAULT 'SECONDARY',
  "exam_body" text NOT NULL DEFAULT 'SCHOOL_EXAM',
  "exam_year" integer NOT NULL DEFAULT 2026,
  "paper_type" text NOT NULL DEFAULT 'QUESTION_PAPER',
  "title" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "original_filename" text NOT NULL,
  "mime_type" text NOT NULL DEFAULT 'application/pdf',
  "file_ext" text NOT NULL DEFAULT 'pdf',
  "size_bytes" integer NOT NULL DEFAULT 0,
  "storage_file_uuid" text NOT NULL,
  "download_count" integer NOT NULL DEFAULT 0,
  "is_published" integer NOT NULL DEFAULT 1,
  "uploaded_by_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_past_exam_questions_school" ON "past_exam_questions" ("school_id", "is_published", "exam_year");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_past_exam_questions_class" ON "past_exam_questions" ("school_id", "class_id", "subject_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ai_assistant_conversations" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE cascade,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "portal_scope" text NOT NULL DEFAULT 'STUDENT',
  "title" text NOT NULL DEFAULT 'New Conversation',
  "subject_name" text NOT NULL DEFAULT '',
  "class_name" text NOT NULL DEFAULT '',
  "mode_key" text NOT NULL DEFAULT 'general',
  "language" text NOT NULL DEFAULT 'en',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ai_conv_user" ON "ai_assistant_conversations" ("school_id", "user_id", "portal_scope");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ai_assistant_messages" (
  "id" serial PRIMARY KEY NOT NULL,
  "conversation_id" integer NOT NULL REFERENCES "ai_assistant_conversations"("id") ON DELETE cascade,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE cascade,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "role" text NOT NULL,
  "content" text NOT NULL,
  "model_name" text NOT NULL DEFAULT 'gemini-helium',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ai_msg_conv" ON "ai_assistant_messages" ("conversation_id", "id");
