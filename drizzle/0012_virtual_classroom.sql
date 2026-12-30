-- 0012: Advanced Virtual Classroom & Live Online Teaching System

CREATE TABLE IF NOT EXISTS "virtual_classroom_platform_configs" (
  "id" integer PRIMARY KEY,
  "enabled_globally" integer NOT NULL DEFAULT 1,
  "provider" text NOT NULL DEFAULT 'WEBRTC_DIRECT',
  "livekit_url" text NOT NULL DEFAULT '',
  "livekit_api_key" text NOT NULL DEFAULT '',
  "livekit_api_secret_encrypted" text NOT NULL DEFAULT '',
  "stun_servers_json" text NOT NULL DEFAULT '["stun:stun.l.google.com:19302","stun:stun1.l.google.com:19302"]',
  "turn_url" text NOT NULL DEFAULT '',
  "turn_username" text NOT NULL DEFAULT '',
  "turn_credential_encrypted" text NOT NULL DEFAULT '',
  "default_max_participants" integer NOT NULL DEFAULT 60,
  "max_lesson_duration_minutes" integer NOT NULL DEFAULT 120,
  "max_concurrent_rooms_per_school" integer NOT NULL DEFAULT 10,
  "allow_recording_global" integer NOT NULL DEFAULT 1,
  "recording_retention_days" integer NOT NULL DEFAULT 90,
  "require_guardian_consent" integer NOT NULL DEFAULT 1,
  "default_video_quality" text NOT NULL DEFAULT 'AUTO',
  "waiting_room_default" integer NOT NULL DEFAULT 1,
  "allow_chat_default" integer NOT NULL DEFAULT 1,
  "allow_whiteboard_default" integer NOT NULL DEFAULT 1,
  "min_attendance_percent" integer NOT NULL DEFAULT 60,
  "nursery_enabled" integer NOT NULL DEFAULT 1,
  "primary_enabled" integer NOT NULL DEFAULT 1,
  "secondary_enabled" integer NOT NULL DEFAULT 1,
  "last_tested_at" text,
  "last_test_status" text NOT NULL DEFAULT 'UNTESTED',
  "last_test_message" text NOT NULL DEFAULT '',
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

INSERT INTO "virtual_classroom_platform_configs" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;

CREATE TABLE IF NOT EXISTS "virtual_classroom_school_configs" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL UNIQUE REFERENCES "schools"("id") ON DELETE CASCADE,
  "enabled" integer NOT NULL DEFAULT 1,
  "allow_recording" integer NOT NULL DEFAULT 1,
  "require_guardian_consent" integer NOT NULL DEFAULT 1,
  "max_participants" integer NOT NULL DEFAULT 60,
  "max_concurrent_rooms" integer NOT NULL DEFAULT 10,
  "waiting_room_default" integer NOT NULL DEFAULT 1,
  "min_attendance_minutes" integer NOT NULL DEFAULT 15,
  "default_video_quality" text NOT NULL DEFAULT 'AUTO',
  "allowed_levels_json" text NOT NULL DEFAULT '["NURSERY","PRIMARY","SECONDARY"]',
  "teacher_can_create" integer NOT NULL DEFAULT 1,
  "teacher_can_record" integer NOT NULL DEFAULT 1,
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS "virtual_classrooms" (
  "id" serial PRIMARY KEY,
  "room_uuid" text NOT NULL UNIQUE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "academic_year_id" integer,
  "term_label" text NOT NULL DEFAULT 'Term 1',
  "department_id" integer,
  "class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "subject_id" integer REFERENCES "subjects"("id") ON DELETE SET NULL,
  "education_level_code" text NOT NULL DEFAULT 'SECONDARY',
  "teacher_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "co_teacher_user_ids_json" text NOT NULL DEFAULT '[]',
  "title" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "objectives" text NOT NULL DEFAULT '',
  "required_materials" text NOT NULL DEFAULT '',
  "scheduled_start" text NOT NULL,
  "scheduled_end" text NOT NULL,
  "timezone" text NOT NULL DEFAULT 'Africa/Douala',
  "recurrence_rule" text NOT NULL DEFAULT 'NONE',
  "status" text NOT NULL DEFAULT 'SCHEDULED',
  "started_at" text,
  "ended_at" text,
  "max_participants" integer NOT NULL DEFAULT 60,
  "waiting_room_enabled" integer NOT NULL DEFAULT 1,
  "room_locked" integer NOT NULL DEFAULT 0,
  "chat_enabled" integer NOT NULL DEFAULT 1,
  "student_mic_allowed" integer NOT NULL DEFAULT 1,
  "student_cam_allowed" integer NOT NULL DEFAULT 1,
  "student_screen_allowed" integer NOT NULL DEFAULT 0,
  "recording_enabled" integer NOT NULL DEFAULT 1,
  "recording_active" integer NOT NULL DEFAULT 0,
  "min_attendance_minutes" integer NOT NULL DEFAULT 15,
  "language" text NOT NULL DEFAULT 'en',
  "settings_json" text NOT NULL DEFAULT '{}',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_vc_school_status" ON "virtual_classrooms" ("school_id", "status");
CREATE INDEX IF NOT EXISTS "idx_vc_teacher" ON "virtual_classrooms" ("school_id", "teacher_user_id");
CREATE INDEX IF NOT EXISTS "idx_vc_class" ON "virtual_classrooms" ("school_id", "class_id");
CREATE INDEX IF NOT EXISTS "idx_vc_schedule" ON "virtual_classrooms" ("school_id", "scheduled_start");

CREATE TABLE IF NOT EXISTS "virtual_classroom_participants" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "role_in_room" text NOT NULL DEFAULT 'STUDENT',
  "admission_status" text NOT NULL DEFAULT 'ADMITTED',
  "is_muted_by_host" integer NOT NULL DEFAULT 0,
  "can_draw_whiteboard" integer NOT NULL DEFAULT 0,
  "can_share_screen" integer NOT NULL DEFAULT 0,
  "hand_raised" integer NOT NULL DEFAULT 0,
  "hand_raised_at" text,
  "joined_at" text,
  "left_at" text,
  "last_seen_at" text,
  "total_duration_seconds" integer NOT NULL DEFAULT 0,
  "reconnect_count" integer NOT NULL DEFAULT 0,
  "attendance_status" text NOT NULL DEFAULT 'ABSENT',
  "attendance_override" integer NOT NULL DEFAULT 0,
  "guardian_consent_verified" integer NOT NULL DEFAULT 0,
  "connection_quality" text NOT NULL DEFAULT 'GOOD',
  "engagement_events_count" integer NOT NULL DEFAULT 0,
  "notes" text NOT NULL DEFAULT '',
  UNIQUE ("classroom_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "idx_vcp_classroom" ON "virtual_classroom_participants" ("classroom_id", "school_id");
CREATE INDEX IF NOT EXISTS "idx_vcp_user" ON "virtual_classroom_participants" ("user_id", "school_id");

CREATE TABLE IF NOT EXISTS "virtual_classroom_whiteboards" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer NOT NULL UNIQUE REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "title" text NOT NULL DEFAULT 'Main Whiteboard',
  "pages_json" text NOT NULL DEFAULT '[{"id":"page-1","name":"Page 1","background":"plain","strokes":[]}]',
  "active_page_index" integer NOT NULL DEFAULT 0,
  "version" integer NOT NULL DEFAULT 1,
  "updated_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS "virtual_classroom_messages" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "breakout_room_id" integer,
  "sender_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "recipient_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "sender_name" text NOT NULL DEFAULT '',
  "sender_role" text NOT NULL DEFAULT 'STUDENT',
  "body" text NOT NULL,
  "attachment_file_uuid" text NOT NULL DEFAULT '',
  "attachment_name" text NOT NULL DEFAULT '',
  "reactions_json" text NOT NULL DEFAULT '{}',
  "is_deleted" integer NOT NULL DEFAULT 0,
  "deleted_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_vcm_classroom" ON "virtual_classroom_messages" ("classroom_id", "created_at");

CREATE TABLE IF NOT EXISTS "virtual_classroom_polls" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "created_by" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "poll_type" text NOT NULL DEFAULT 'MCQ',
  "options_json" text NOT NULL DEFAULT '[]',
  "correct_answer" text NOT NULL DEFAULT '',
  "time_limit_seconds" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'DRAFT',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "closed_at" text
);

CREATE INDEX IF NOT EXISTS "idx_vcpolls_classroom" ON "virtual_classroom_polls" ("classroom_id", "school_id");

CREATE TABLE IF NOT EXISTS "virtual_classroom_poll_responses" (
  "id" serial PRIMARY KEY,
  "poll_id" integer NOT NULL REFERENCES "virtual_classroom_polls"("id") ON DELETE CASCADE,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "answer_text" text NOT NULL DEFAULT '',
  "is_correct" integer,
  "teacher_score" integer,
  "teacher_feedback" text NOT NULL DEFAULT '',
  "submitted_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  UNIQUE ("poll_id", "user_id")
);

CREATE TABLE IF NOT EXISTS "virtual_classroom_materials" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "uploaded_by" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "material_type" text NOT NULL DEFAULT 'NOTE',
  "file_uuid" text NOT NULL DEFAULT '',
  "external_url" text NOT NULL DEFAULT '',
  "due_date" text,
  "max_score" integer NOT NULL DEFAULT 20,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_vcmat_classroom" ON "virtual_classroom_materials" ("classroom_id", "school_id");

CREATE TABLE IF NOT EXISTS "virtual_classroom_submissions" (
  "id" serial PRIMARY KEY,
  "material_id" integer NOT NULL REFERENCES "virtual_classroom_materials"("id") ON DELETE CASCADE,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "notes" text NOT NULL DEFAULT '',
  "file_uuid" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'SUBMITTED',
  "score" integer,
  "feedback" text NOT NULL DEFAULT '',
  "submitted_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "graded_at" text,
  "graded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  UNIQUE ("material_id", "student_user_id")
);

CREATE TABLE IF NOT EXISTS "virtual_classroom_recordings" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "provider" text NOT NULL DEFAULT 'CLOUD_UPLOAD',
  "file_uuid" text NOT NULL DEFAULT '',
  "egress_id" text NOT NULL DEFAULT '',
  "duration_seconds" integer NOT NULL DEFAULT 0,
  "size_bytes" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'RECORDING',
  "available_to_students" integer NOT NULL DEFAULT 1,
  "expires_at" text,
  "started_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_vcrec_classroom" ON "virtual_classroom_recordings" ("classroom_id", "school_id");

CREATE TABLE IF NOT EXISTS "virtual_classroom_breakout_rooms" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer NOT NULL REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "assigned_user_ids_json" text NOT NULL DEFAULT '[]',
  "duration_minutes" integer NOT NULL DEFAULT 15,
  "ends_at" text,
  "status" text NOT NULL DEFAULT 'OPEN',
  "created_by" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_vcbo_classroom" ON "virtual_classroom_breakout_rooms" ("classroom_id", "school_id");

CREATE TABLE IF NOT EXISTS "virtual_classroom_consents" (
  "id" serial PRIMARY KEY,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "parent_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "recording_consent" integer NOT NULL DEFAULT 0,
  "live_video_consent" integer NOT NULL DEFAULT 1,
  "notes" text NOT NULL DEFAULT '',
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  UNIQUE ("school_id", "student_user_id")
);

CREATE TABLE IF NOT EXISTS "virtual_classroom_events_log" (
  "id" serial PRIMARY KEY,
  "classroom_id" integer REFERENCES "virtual_classrooms"("id") ON DELETE CASCADE,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "actor_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "event_type" text NOT NULL,
  "details_json" text NOT NULL DEFAULT '{}',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS "idx_vcev_classroom" ON "virtual_classroom_events_log" ("classroom_id", "created_at");
