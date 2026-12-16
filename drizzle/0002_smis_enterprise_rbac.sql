-- KRR GLOBAL SMIS Enterprise RBAC, Duty Posts, Portals & Departmental Operations (Migration 009)
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "duty_post_id" integer;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "department_id" integer;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "portal_key" text DEFAULT '';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "must_change_password" integer NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_password_changed_at" text DEFAULT '';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "suspended_reason" text DEFAULT '';
--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "emergency_contact" text DEFAULT '';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "medical_notes" text DEFAULT '';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "admission_date" text DEFAULT '';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "previous_school" text DEFAULT '';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "boarding_status" text DEFAULT 'DAY';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "transport_status" text DEFAULT 'NONE';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "photo_file_uuid" text DEFAULT '';
--> statement-breakpoint
ALTER TABLE "school_module_settings" ADD COLUMN IF NOT EXISTS "inventory_enabled" integer NOT NULL DEFAULT 1;
ALTER TABLE "school_module_settings" ADD COLUMN IF NOT EXISTS "security_enabled" integer NOT NULL DEFAULT 1;
ALTER TABLE "school_module_settings" ADD COLUMN IF NOT EXISTS "discipline_enabled" integer NOT NULL DEFAULT 1;
ALTER TABLE "school_module_settings" ADD COLUMN IF NOT EXISTS "hr_payroll_enabled" integer NOT NULL DEFAULT 1;
ALTER TABLE "school_module_settings" ADD COLUMN IF NOT EXISTS "certificates_enabled" integer NOT NULL DEFAULT 1;
ALTER TABLE "school_module_settings" ADD COLUMN IF NOT EXISTS "welfare_enabled" integer NOT NULL DEFAULT 1;
ALTER TABLE "school_module_settings" ADD COLUMN IF NOT EXISTS "secretary_enabled" integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "staff_category" text DEFAULT 'TEACHING';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "duty_post_id" integer;
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "contract_type" text DEFAULT 'PERMANENT';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "emergency_contact" text DEFAULT '';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "residential_address" text DEFAULT '';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "date_of_birth" text DEFAULT '';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "gender" text DEFAULT '';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "national_id_number" text DEFAULT '';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "base_salary" double precision NOT NULL DEFAULT 0;
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "salary_currency" text DEFAULT 'XAF';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "bank_or_momo_account" text DEFAULT '';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "photo_file_uuid" text DEFAULT '';
ALTER TABLE "staff_profiles" ADD COLUMN IF NOT EXISTS "appraisal_notes" text DEFAULT '';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "rbac_roles" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "name_en" text NOT NULL,
  "name_fr" text DEFAULT '',
  "description" text DEFAULT '',
  "portal_key" text NOT NULL DEFAULT 'staff_workspace',
  "hierarchy_level" integer NOT NULL DEFAULT 50,
  "is_system" integer NOT NULL DEFAULT 0,
  "is_active" integer NOT NULL DEFAULT 1,
  "cloned_from_role_id" integer,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_rbac_roles_school" ON "rbac_roles" ("school_id", "code");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "rbac_permissions" (
  "id" serial PRIMARY KEY NOT NULL,
  "permission_key" text NOT NULL UNIQUE,
  "module_key" text NOT NULL,
  "action_key" text NOT NULL,
  "label_en" text NOT NULL,
  "label_fr" text DEFAULT '',
  "description" text DEFAULT '',
  "is_sensitive" integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "rbac_role_permissions" (
  "id" serial PRIMARY KEY NOT NULL,
  "role_id" integer NOT NULL REFERENCES "rbac_roles"("id") ON DELETE CASCADE,
  "permission_key" text NOT NULL,
  "granted" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_rbac_role_perm" ON "rbac_role_permissions" ("role_id", "permission_key");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "duty_posts" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "title_en" text NOT NULL,
  "title_fr" text DEFAULT '',
  "category" text NOT NULL DEFAULT 'ADMINISTRATIVE',
  "department_id" integer REFERENCES "departments"("id") ON DELETE SET NULL,
  "default_role_id" integer REFERENCES "rbac_roles"("id") ON DELETE SET NULL,
  "portal_key" text NOT NULL DEFAULT '',
  "reports_to_post_id" integer,
  "approval_authority_level" integer NOT NULL DEFAULT 1,
  "responsibilities" text DEFAULT '',
  "is_active" integer NOT NULL DEFAULT 1,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_duty_posts_school_code" ON "duty_posts" ("school_id", "code");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_role_assignments" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "role_id" integer NOT NULL REFERENCES "rbac_roles"("id") ON DELETE CASCADE,
  "is_primary" integer NOT NULL DEFAULT 0,
  "assigned_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_user_role_assignments" ON "user_role_assignments" ("user_id", "role_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "portal_configurations" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "portal_key" text NOT NULL,
  "title_en" text NOT NULL,
  "title_fr" text DEFAULT '',
  "description" text DEFAULT '',
  "allowed_modules_json" text NOT NULL DEFAULT '[]',
  "allowed_widgets_json" text NOT NULL DEFAULT '[]',
  "is_active" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_portal_cfg_school" ON "portal_configurations" ("school_id", "portal_key");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "portal_config_alerts" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "user_id" integer REFERENCES "users"("id") ON DELETE CASCADE,
  "duty_post_id" integer REFERENCES "duty_posts"("id") ON DELETE SET NULL,
  "requested_portal_key" text DEFAULT '',
  "status" text NOT NULL DEFAULT 'OPEN',
  "note" text DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "resolved_at" text,
  "resolved_by" integer REFERENCES "users"("id") ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "approval_workflows" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "workflow_key" text NOT NULL,
  "name_en" text NOT NULL,
  "required_role_code" text NOT NULL DEFAULT 'principal',
  "min_authority_level" integer NOT NULL DEFAULT 2,
  "is_active" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_approval_workflows_school_key" ON "approval_workflows" ("school_id", "workflow_key");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "approval_requests" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "workflow_key" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL,
  "title" text NOT NULL,
  "summary" text DEFAULT '',
  "payload_json" text NOT NULL DEFAULT '{}',
  "amount" double precision NOT NULL DEFAULT 0,
  "requested_by" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'PENDING',
  "reviewed_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "review_note" text DEFAULT '',
  "reviewed_at" text,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_approval_requests_school" ON "approval_requests" ("school_id", "status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "school_expenses" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "expense_ref" text NOT NULL UNIQUE,
  "category" text NOT NULL DEFAULT 'SUPPLIES',
  "title" text NOT NULL,
  "description" text DEFAULT '',
  "amount" double precision NOT NULL,
  "currency" text NOT NULL DEFAULT 'XAF',
  "payment_method" text NOT NULL DEFAULT 'CASH',
  "payee_name" text DEFAULT '',
  "expense_date" text NOT NULL,
  "receipt_ref" text DEFAULT '',
  "status" text NOT NULL DEFAULT 'RECORDED',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "approved_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_school_expenses_school" ON "school_expenses" ("school_id", "expense_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_payroll_records" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "staff_user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "pay_period" text NOT NULL,
  "base_salary" double precision NOT NULL DEFAULT 0,
  "allowances" double precision NOT NULL DEFAULT 0,
  "deductions" double precision NOT NULL DEFAULT 0,
  "net_pay" double precision NOT NULL DEFAULT 0,
  "currency" text NOT NULL DEFAULT 'XAF',
  "payment_status" text NOT NULL DEFAULT 'DRAFT',
  "payment_ref" text DEFAULT '',
  "paid_at" text,
  "notes" text DEFAULT '',
  "prepared_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "approved_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_payroll_staff_period" ON "staff_payroll_records" ("school_id", "staff_user_id", "pay_period");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "inventory_suppliers" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "contact_person" text DEFAULT '',
  "phone" text DEFAULT '',
  "email" text DEFAULT '',
  "address" text DEFAULT '',
  "category" text DEFAULT 'GENERAL',
  "is_active" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "inventory_items" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "item_code" text NOT NULL,
  "name" text NOT NULL,
  "category" text NOT NULL DEFAULT 'CONSUMABLE',
  "unit" text NOT NULL DEFAULT 'PCS',
  "quantity_on_hand" double precision NOT NULL DEFAULT 0,
  "reorder_level" double precision NOT NULL DEFAULT 5,
  "unit_cost" double precision NOT NULL DEFAULT 0,
  "location" text DEFAULT '',
  "supplier_id" integer REFERENCES "inventory_suppliers"("id") ON DELETE SET NULL,
  "status" text NOT NULL DEFAULT 'ACTIVE',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_inventory_item_code" ON "inventory_items" ("school_id", "item_code");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "inventory_stock_movements" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "item_id" integer NOT NULL REFERENCES "inventory_items"("id") ON DELETE CASCADE,
  "movement_type" text NOT NULL,
  "quantity" double precision NOT NULL,
  "previous_qty" double precision NOT NULL DEFAULT 0,
  "new_qty" double precision NOT NULL DEFAULT 0,
  "issued_to_department_id" integer REFERENCES "departments"("id") ON DELETE SET NULL,
  "issued_to_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "reference_note" text DEFAULT '',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "purchase_requests" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "request_number" text NOT NULL UNIQUE,
  "department_id" integer REFERENCES "departments"("id") ON DELETE SET NULL,
  "supplier_id" integer REFERENCES "inventory_suppliers"("id") ON DELETE SET NULL,
  "title" text NOT NULL,
  "items_json" text NOT NULL DEFAULT '[]',
  "estimated_total" double precision NOT NULL DEFAULT 0,
  "currency" text NOT NULL DEFAULT 'XAF',
  "justification" text DEFAULT '',
  "status" text NOT NULL DEFAULT 'PENDING',
  "requested_by" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "approved_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "reviewed_at" text,
  "review_note" text DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "security_visitors" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "visitor_name" text NOT NULL,
  "id_document_type" text DEFAULT 'NATIONAL_ID',
  "id_document_number" text DEFAULT '',
  "phone" text DEFAULT '',
  "organization" text DEFAULT '',
  "purpose" text NOT NULL,
  "host_staff_name" text DEFAULT '',
  "student_id" integer REFERENCES "students"("id") ON DELETE SET NULL,
  "badge_number" text DEFAULT '',
  "vehicle_plate" text DEFAULT '',
  "check_in_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "check_out_at" text,
  "status" text NOT NULL DEFAULT 'CHECKED_IN',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "notes" text DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_security_visitors_school" ON "security_visitors" ("school_id", "status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "security_incidents" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "incident_ref" text NOT NULL UNIQUE,
  "incident_date" text NOT NULL,
  "incident_time" text DEFAULT '',
  "location" text DEFAULT '',
  "category" text NOT NULL DEFAULT 'SAFETY_HAZARD',
  "severity" text NOT NULL DEFAULT 'MEDIUM',
  "description" text NOT NULL,
  "action_taken" text DEFAULT '',
  "escalated_to_role" text DEFAULT '',
  "status" text NOT NULL DEFAULT 'OPEN',
  "reported_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "resolved_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "resolved_at" text,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "security_patrols" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "guard_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "shift_name" text NOT NULL DEFAULT 'DAY_SHIFT',
  "checkpoint_name" text NOT NULL,
  "patrol_time" text NOT NULL,
  "status" text NOT NULL DEFAULT 'ALL_CLEAR',
  "notes" text DEFAULT '',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_pickups" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "guardian_name" text NOT NULL,
  "relationship" text DEFAULT 'PARENT',
  "guardian_phone" text DEFAULT '',
  "id_verified" integer NOT NULL DEFAULT 1,
  "pickup_time" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "authorized_by_parent" integer NOT NULL DEFAULT 1,
  "status" text NOT NULL DEFAULT 'COMPLETED',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "notes" text DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "official_correspondence" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "reference_number" text NOT NULL UNIQUE,
  "direction" text NOT NULL DEFAULT 'INCOMING',
  "subject" text NOT NULL,
  "sender_or_recipient" text NOT NULL,
  "category" text NOT NULL DEFAULT 'GENERAL',
  "correspondence_date" text NOT NULL,
  "summary" text DEFAULT '',
  "file_uuid" text DEFAULT '',
  "assigned_to_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "status" text NOT NULL DEFAULT 'LOGGED',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "issued_certificates" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "certificate_number" text NOT NULL UNIQUE,
  "verification_code" text NOT NULL UNIQUE,
  "student_id" integer REFERENCES "students"("id") ON DELETE SET NULL,
  "staff_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "certificate_type" text NOT NULL DEFAULT 'ENROLLMENT_ATTESTATION',
  "title" text NOT NULL,
  "academic_year_id" integer REFERENCES "academic_years"("id") ON DELETE SET NULL,
  "issued_date" text NOT NULL,
  "notes" text DEFAULT '',
  "status" text NOT NULL DEFAULT 'VALID',
  "issued_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "revoked_reason" text DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "executive_tasks" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "description" text DEFAULT '',
  "priority" text NOT NULL DEFAULT 'MEDIUM',
  "due_date" text DEFAULT '',
  "assigned_to_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "department_id" integer REFERENCES "departments"("id") ON DELETE SET NULL,
  "status" text NOT NULL DEFAULT 'OPEN',
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "completed_at" text,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "management_meetings" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "meeting_type" text NOT NULL DEFAULT 'EXECUTIVE',
  "meeting_date" text NOT NULL,
  "location" text DEFAULT '',
  "agenda" text DEFAULT '',
  "minutes_summary" text DEFAULT '',
  "attendees_json" text NOT NULL DEFAULT '[]',
  "status" text NOT NULL DEFAULT 'SCHEDULED',
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_welfare_records" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "record_date" text NOT NULL,
  "category" text NOT NULL DEFAULT 'COUNSELING',
  "is_confidential" integer NOT NULL DEFAULT 1,
  "summary" text NOT NULL,
  "intervention_plan" text DEFAULT '',
  "follow_up_date" text DEFAULT '',
  "status" text NOT NULL DEFAULT 'OPEN',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_lifecycle_events" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" integer NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "event_type" text NOT NULL,
  "from_class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "to_class_id" integer REFERENCES "classes"("id") ON DELETE SET NULL,
  "academic_year_id" integer REFERENCES "academic_years"("id") ON DELETE SET NULL,
  "effective_date" text NOT NULL,
  "reason" text DEFAULT '',
  "document_ref" text DEFAULT '',
  "recorded_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "parent_meeting_requests" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "parent_id" integer NOT NULL REFERENCES "parents"("id") ON DELETE CASCADE,
  "student_id" integer REFERENCES "students"("id") ON DELETE SET NULL,
  "target_staff_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "preferred_date" text NOT NULL,
  "preferred_time" text DEFAULT '09:00',
  "subject" text NOT NULL,
  "notes" text DEFAULT '',
  "status" text NOT NULL DEFAULT 'REQUESTED',
  "staff_response" text DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id" serial PRIMARY KEY NOT NULL,
  "school_id" integer REFERENCES "schools"("id") ON DELETE CASCADE,
  "actor_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "actor_email" text DEFAULT '',
  "actor_role" text DEFAULT '',
  "module_key" text NOT NULL DEFAULT 'SYSTEM',
  "action" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL DEFAULT '',
  "before_json" text NOT NULL DEFAULT '{}',
  "after_json" text NOT NULL DEFAULT '{}',
  "correlation_id" text DEFAULT '',
  "ip_address" text DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_audit_logs_school" ON "audit_logs" ("school_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_audit_logs_module" ON "audit_logs" ("module_key", "action");
