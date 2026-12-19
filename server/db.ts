import {
  applyDrizzlePostgresBaseline,
  BACKUPS_DIR,
  BRANDING_DIR,
  DATA_DIR,
  DEV_PROOFS_DIR,
  DOCUMENTS_DIR,
  getDatabaseAdapter,
  getDatabaseDiagnosticsSummary,
  getDrizzle,
  getNeonPool,
  getSqliteInstance,
  type KrrDatabaseAdapter,
  PROOFS_DIR,
  RECEIPTS_DIR,
  resetDatabaseAdapterForTesting,
  SAAS_PROOFS_DIR,
  SCANNER_DIR,
  SIGNATURES_DIR,
  STORAGE_BASE_DIR,
  testDatabaseConnection,
} from './db/adapter.ts';
import { resetRbacSeedCache, seedRbacCatalog, seedSchoolOrganizationDefaults } from './services/rbacService.ts';
import { seedPlatformCurrencies } from './services/currencyAndI18nService.ts';

export {
  applyDrizzlePostgresBaseline,
  BACKUPS_DIR,
  BRANDING_DIR,
  DATA_DIR,
  DEV_PROOFS_DIR,
  DOCUMENTS_DIR,
  getDatabaseAdapter,
  getDatabaseDiagnosticsSummary,
  getDrizzle,
  getNeonPool,
  getSqliteInstance,
  PROOFS_DIR,
  RECEIPTS_DIR,
  resetDatabaseAdapterForTesting,
  SAAS_PROOFS_DIR,
  SCANNER_DIR,
  SIGNATURES_DIR,
  STORAGE_BASE_DIR,
  testDatabaseConnection,
};

export const db: KrrDatabaseAdapter = {
  get driver() {
    return getDatabaseAdapter().driver;
  },
  get isPostgres() {
    return getDatabaseAdapter().isPostgres;
  },
  prepare(sql: string) {
    return getDatabaseAdapter().prepare(sql);
  },
  exec(sql: string) {
    return getDatabaseAdapter().exec(sql);
  },
  transaction<T>(fn: () => Promise<T>) {
    return getDatabaseAdapter().transaction(fn);
  },
  close() {
    return getDatabaseAdapter().close();
  },
};

async function ensureColumn(table: string, column: string, definition: string): Promise<void> {
  const cols = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  if (!cols.some((c) => c.name === column)) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export async function initializeDatabase(): Promise<void> {
  resetRbacSeedCache();
  const { resetSuperAdminAllowlistCache } = await import('./security.ts');
  resetSuperAdminAllowlistCache();
  const adapter = getDatabaseAdapter();
  if (adapter.isPostgres) {
    await applyDrizzlePostgresBaseline(adapter);
  } else {
    await db.exec(`
    CREATE TABLE IF NOT EXISTS schools (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      slogan TEXT DEFAULT '',
      logo_url TEXT DEFAULT '',
      country TEXT NOT NULL DEFAULT 'CM',
      currency TEXT NOT NULL DEFAULT 'XAF',
      timezone TEXT NOT NULL DEFAULT 'Africa/Douala',
      address TEXT DEFAULT '',
      city TEXT DEFAULT '',
      region TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      website TEXT DEFAULT '',
      registration_number TEXT DEFAULT '',
      tax_id TEXT DEFAULT '',
      receipt_declaration TEXT DEFAULT 'This receipt acknowledges the payment amount stated above, as reviewed and confirmed by the authorized school administration. It is an official record of the confirmed payment and should be retained for future reference.',
      authorized_signatory_name TEXT DEFAULT '',
      authorized_signatory_title TEXT DEFAULT 'School Bursar',
      white_label_footer INTEGER NOT NULL DEFAULT 1,
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      seo_keywords TEXT DEFAULT '',
      public_description TEXT DEFAULT '',
      academic_programmes TEXT DEFAULT '',
      facilities TEXT DEFAULT '',
      faqs_json TEXT DEFAULT '[]',
      subscription_plan TEXT NOT NULL DEFAULT 'STANDARD',
      subscription_status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      plan_name TEXT NOT NULL,
      billing_cycle TEXT NOT NULL DEFAULT 'ANNUAL',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      starts_at TEXT NOT NULL DEFAULT (datetime('now')),
      ends_at TEXT,
      max_students INTEGER NOT NULL DEFAULT 1000,
      white_label_enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'fr')),
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 0,
      UNIQUE(school_id, name)
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      section TEXT DEFAULT 'General',
      level_order INTEGER NOT NULL DEFAULT 1,
      min_promotion_average REAL NOT NULL DEFAULT 10.0,
      UNIQUE(school_id, academic_year_id, name, section)
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      coefficient REAL NOT NULL DEFAULT 1.0,
      UNIQUE(school_id, code)
    );

    CREATE TABLE IF NOT EXISTS teacher_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      UNIQUE(school_id, teacher_user_id, class_id, subject_id, academic_year_id)
    );

    CREATE TABLE IF NOT EXISTS parents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      whatsapp_number TEXT DEFAULT '',
      address TEXT DEFAULT '',
      emergency_contact TEXT DEFAULT '',
      email_opt_in INTEGER NOT NULL DEFAULT 1,
      whatsapp_opt_in INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS admissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
      application_number TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
        'DRAFT',
        'SUBMITTED',
        'UNDER_REVIEW',
        'CORRECTION_REQUESTED',
        'APPROVED',
        'REJECTED',
        'ENROLLED'
      )),
      student_full_name TEXT NOT NULL,
      date_of_birth TEXT DEFAULT '',
      gender TEXT DEFAULT '',
      nationality TEXT DEFAULT '',
      previous_school TEXT DEFAULT '',
      previous_academic_year TEXT DEFAULT '',
      previous_class TEXT DEFAULT '',
      requested_class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      parent_full_name TEXT NOT NULL,
      telephone TEXT NOT NULL,
      email TEXT NOT NULL,
      residential_address TEXT DEFAULT '',
      emergency_contact TEXT DEFAULT '',
      rejection_reason TEXT DEFAULT '',
      correction_note TEXT DEFAULT '',
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      history_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      admission_id INTEGER REFERENCES admissions(id) ON DELETE CASCADE,
      student_id INTEGER,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL CHECK (doc_type IN (
        'STUDENT_PHOTO',
        'REPORT_CARD',
        'BIRTH_CERTIFICATE',
        'ADMISSION_EXTRA',
        'PAYMENT_PROOF'
      )),
      original_filename TEXT NOT NULL,
      stored_filename TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ocr_extractions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      admission_id INTEGER REFERENCES admissions(id) ON DELETE CASCADE,
      student_id INTEGER,
      provider TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
      raw_json TEXT NOT NULL DEFAULT '{}',
      extracted_student_name TEXT DEFAULT '',
      extracted_academic_year TEXT DEFAULT '',
      extracted_class TEXT DEFAULT '',
      extracted_average REAL,
      extracted_subjects_json TEXT NOT NULL DEFAULT '[]',
      uncertain_flags_json TEXT NOT NULL DEFAULT '[]',
      promotion_eligible INTEGER,
      comparison_notes TEXT DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (verification_status IN (
        'PENDING_REVIEW',
        'VERIFIED',
        'REJECTED',
        'CLARIFICATION_REQUESTED'
      )),
      verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      verified_at TEXT,
      corrected_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE RESTRICT,
      admission_id INTEGER REFERENCES admissions(id) ON DELETE SET NULL,
      student_reg_no TEXT NOT NULL,
      full_name TEXT NOT NULL,
      date_of_birth TEXT DEFAULT '',
      gender TEXT DEFAULT '',
      nationality TEXT DEFAULT '',
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      photo_document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, student_reg_no)
    );

    CREATE TABLE IF NOT EXISTS academic_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      term TEXT NOT NULL,
      ca_score REAL NOT NULL DEFAULT 0,
      exam_score REAL NOT NULL DEFAULT 0,
      total_score REAL NOT NULL DEFAULT 0,
      grade_letter TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 0,
      recorded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, student_id, academic_year_id, subject_id, term)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED')),
      note TEXT DEFAULT '',
      recorded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      UNIQUE(school_id, student_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS academic_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      from_class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      to_class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      action TEXT NOT NULL CHECK (action IN ('ENROLLED', 'PROMOTED', 'REPEATED', 'TRANSFERRED', 'GRADUATED')),
      average_score REAL,
      notes TEXT DEFAULT '',
      recorded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fee_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'TUITION',
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount >= 0),
      currency TEXT NOT NULL DEFAULT 'XAF',
      due_date TEXT NOT NULL,
      is_mandatory INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS student_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      invoice_number TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'TUITION',
      total_amount REAL NOT NULL CHECK (total_amount >= 0),
      confirmed_paid REAL NOT NULL DEFAULT 0 CHECK (confirmed_paid >= 0),
      status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'CANCELLED')),
      due_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS installment_policies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      min_initial_payment_pct REAL NOT NULL DEFAULT 30,
      num_installments INTEGER NOT NULL DEFAULT 3,
      min_installment_amount REAL NOT NULL DEFAULT 10000,
      max_period_days INTEGER NOT NULL DEFAULT 180,
      grace_days INTEGER NOT NULL DEFAULT 5,
      late_fee_policy TEXT DEFAULT 'Administrative follow-up after grace period.',
      allow_custom_dates INTEGER NOT NULL DEFAULT 1,
      reminder_days_json TEXT NOT NULL DEFAULT '[30,14,7,3,1,0,-1,-7]',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS installment_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      invoice_id INTEGER NOT NULL REFERENCES student_invoices(id) ON DELETE CASCADE,
      policy_id INTEGER REFERENCES installment_policies(id) ON DELETE SET NULL,
      total_amount REAL NOT NULL,
      initial_payment REAL NOT NULL DEFAULT 0,
      num_installments INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED', 'APPROVED', 'ACTIVE', 'COMPLETED', 'REJECTED')),
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS installment_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      plan_id INTEGER NOT NULL REFERENCES installment_plans(id) ON DELETE CASCADE,
      installment_number INTEGER NOT NULL,
      amount_due REAL NOT NULL,
      amount_paid REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PARTIAL', 'PAID', 'OVERDUE', 'WAIVED')),
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS school_payment_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      method TEXT NOT NULL CHECK (method IN ('MTN_MOMO', 'ORANGE_MONEY')),
      account_holder_name TEXT NOT NULL,
      phone_number TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 0,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, method)
    );

    CREATE TABLE IF NOT EXISTS payment_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      invoice_id INTEGER NOT NULL REFERENCES student_invoices(id) ON DELETE CASCADE,
      installment_schedule_id INTEGER REFERENCES installment_schedules(id) ON DELETE SET NULL,
      parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE RESTRICT,
      submission_ref TEXT NOT NULL UNIQUE,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('MTN_MOMO', 'ORANGE_MONEY')),
      amount_submitted REAL NOT NULL CHECK (amount_submitted > 0),
      sender_number TEXT NOT NULL,
      receiving_account_number TEXT NOT NULL,
      transaction_ref TEXT NOT NULL,
      transaction_date TEXT NOT NULL,
      transaction_time TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING_ADMINISTRATOR_VERIFICATION' CHECK (status IN (
        'PENDING_ADMINISTRATOR_VERIFICATION',
        'CONFIRMED',
        'REJECTED',
        'ADDITIONAL_EVIDENCE_REQUIRED',
        'FLAGGED_INVESTIGATION'
      )),
      submitted_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_proofs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      submission_id INTEGER NOT NULL REFERENCES payment_submissions(id) ON DELETE CASCADE,
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      original_filename TEXT NOT NULL,
      stored_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      submission_id INTEGER NOT NULL REFERENCES payment_submissions(id) ON DELETE CASCADE,
      action TEXT NOT NULL CHECK (action IN ('CONFIRM', 'REJECT', 'REQUEST_EVIDENCE', 'FLAG')),
      reason_or_note TEXT DEFAULT '',
      confirmed_amount REAL,
      verified_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      verified_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      submission_id INTEGER NOT NULL UNIQUE REFERENCES payment_submissions(id) ON DELETE RESTRICT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
      transaction_ref TEXT NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('MTN_MOMO', 'ORANGE_MONEY')),
      amount_confirmed REAL NOT NULL CHECK (amount_confirmed > 0),
      currency TEXT NOT NULL DEFAULT 'XAF',
      confirmed_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      confirmed_at TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'REVERSED', 'REFUNDED')),
      UNIQUE(school_id, payment_method, transaction_ref)
    );

    CREATE TABLE IF NOT EXISTS payment_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      transaction_id INTEGER NOT NULL REFERENCES payment_transactions(id) ON DELETE RESTRICT,
      invoice_id INTEGER NOT NULL REFERENCES student_invoices(id) ON DELETE RESTRICT,
      installment_schedule_id INTEGER REFERENCES installment_schedules(id) ON DELETE RESTRICT,
      amount_allocated REAL NOT NULL CHECK (amount_allocated > 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS financial_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
      transaction_id INTEGER REFERENCES payment_transactions(id) ON DELETE RESTRICT,
      entry_type TEXT NOT NULL CHECK (entry_type IN (
        'INVOICE_DEBIT',
        'CONFIRMED_PAYMENT_CREDIT',
        'REVERSAL_DEBIT',
        'REFUND_DEBIT'
      )),
      amount REAL NOT NULL,
      previous_balance REAL NOT NULL,
      new_balance REAL NOT NULL,
      reference TEXT NOT NULL,
      description TEXT NOT NULL,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS official_receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      transaction_id INTEGER NOT NULL UNIQUE REFERENCES payment_transactions(id) ON DELETE RESTRICT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
      receipt_number TEXT NOT NULL UNIQUE,
      verification_code TEXT NOT NULL UNIQUE,
      qr_payload TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      amount_in_words TEXT NOT NULL,
      previous_balance REAL NOT NULL,
      remaining_balance REAL NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED', 'REVERSED', 'REFUNDED')),
      pdf_stored_filename TEXT NOT NULL,
      issued_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      issued_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS receipt_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_id INTEGER NOT NULL REFERENCES official_receipts(id) ON DELETE CASCADE,
      verified_at TEXT NOT NULL DEFAULT (datetime('now')),
      verifier_ip TEXT DEFAULT '',
      result TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refund_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      original_transaction_id INTEGER NOT NULL REFERENCES payment_transactions(id) ON DELETE RESTRICT,
      original_receipt_id INTEGER NOT NULL REFERENCES official_receipts(id) ON DELETE RESTRICT,
      amount REAL NOT NULL CHECK (amount > 0),
      reason TEXT NOT NULL,
      record_type TEXT NOT NULL CHECK (record_type IN ('REVERSAL', 'REFUND')),
      processed_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email_reminders INTEGER NOT NULL DEFAULT 1,
      whatsapp_reminders INTEGER NOT NULL DEFAULT 1,
      payment_alerts INTEGER NOT NULL DEFAULT 1,
      academic_alerts INTEGER NOT NULL DEFAULT 1,
      UNIQUE(school_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS scheduled_reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      installment_schedule_id INTEGER NOT NULL REFERENCES installment_schedules(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
      channel TEXT NOT NULL CHECK (channel IN ('EMAIL', 'WHATSAPP')),
      trigger_type TEXT NOT NULL,
      scheduled_for TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'SENT', 'FAILED', 'CANCELLED', 'AWAITING_CREDENTIALS')),
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT DEFAULT '',
      sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(installment_schedule_id, channel, trigger_type)
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL,
      provider_response TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS whatsapp_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
      recipient_phone TEXT NOT NULL,
      template_name TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL,
      provider_response TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_configurations (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS education_systems (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      code TEXT NOT NULL CHECK (code IN ('ANGLOPHONE', 'FRANCOPHONE')),
      name_en TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(school_id, code)
    );

    CREATE TABLE IF NOT EXISTS education_pathways (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      system_code TEXT NOT NULL CHECK (system_code IN ('ANGLOPHONE', 'FRANCOPHONE')),
      pathway_type TEXT NOT NULL CHECK (pathway_type IN ('GENERAL', 'TECHNICAL')),
      code TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      description_fr TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, code)
    );

    CREATE TABLE IF NOT EXISTS school_fee_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
      snapshot_json TEXT NOT NULL DEFAULT '{}',
      notes TEXT DEFAULT '',
      published_at TEXT,
      published_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_fee_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      education_system TEXT DEFAULT '',
      pathway_type TEXT DEFAULT '',
      student_category TEXT DEFAULT 'NEW',
      fee_items_json TEXT NOT NULL DEFAULT '[]',
      installment_policy_json TEXT DEFAULT '{}',
      total_billed REAL NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fee_discounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('SIBLING', 'SCHOLARSHIP', 'STAFF_CHILD', 'EXEMPTION', 'SPECIAL_ARRANGEMENT')),
      value_type TEXT NOT NULL CHECK (value_type IN ('PERCENTAGE', 'FIXED')),
      value_amount REAL NOT NULL CHECK (value_amount >= 0),
      applies_to_category TEXT DEFAULT 'ALL',
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fee_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      invoice_id INTEGER NOT NULL REFERENCES student_invoices(id) ON DELETE CASCADE,
      discount_id INTEGER REFERENCES fee_discounts(id) ON DELETE SET NULL,
      adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('DISCOUNT', 'EXEMPTION', 'WAIVER', 'SURCHARGE', 'CORRECTION')),
      amount_delta REAL NOT NULL,
      previous_total REAL NOT NULL,
      new_total REAL NOT NULL,
      reason TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_branding_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      asset_type TEXT NOT NULL CHECK (asset_type IN (
        'MAIN_LOGO',
        'ALT_LOGO',
        'LIGHT_LOGO',
        'DARK_LOGO',
        'FAVICON',
        'APP_ICON',
        'STAMP',
        'LETTERHEAD',
        'BANNER',
        'CAMPUS_PHOTO',
        'LAB_PHOTO',
        'CAMPUS_PHOTO_2',
        'TRADE_PHOTO',
        'WORKSHOP_PHOTO',
        'COAT_OF_ARMS',
        'FRONT_BANNER'
      )),
      stored_filename TEXT NOT NULL UNIQUE,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS administrator_signatures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      admin_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      admin_full_name TEXT NOT NULL,
      official_designation TEXT NOT NULL,
      signature_mode TEXT NOT NULL CHECK (signature_mode IN ('UPLOAD', 'DRAWN')),
      stored_filename TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      stamp_asset_id INTEGER REFERENCES school_branding_assets(id) ON DELETE SET NULL,
      version INTEGER NOT NULL DEFAULT 1,
      signature_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      deactivated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS receipt_signature_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      receipt_id INTEGER NOT NULL UNIQUE REFERENCES official_receipts(id) ON DELETE CASCADE,
      transaction_id INTEGER NOT NULL REFERENCES payment_transactions(id) ON DELETE RESTRICT,
      approving_admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      approving_admin_name TEXT NOT NULL,
      approving_admin_designation TEXT NOT NULL,
      signature_config_id INTEGER REFERENCES administrator_signatures(id) ON DELETE RESTRICT,
      signature_version INTEGER,
      signature_snapshot_filename TEXT DEFAULT '',
      stamp_snapshot_filename TEXT DEFAULT '',
      document_sha256 TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'VALID',
      issued_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_public_pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      page_type TEXT NOT NULL DEFAULT 'CUSTOM',
      title_en TEXT NOT NULL,
      title_fr TEXT DEFAULT '',
      summary_en TEXT DEFAULT '',
      summary_fr TEXT DEFAULT '',
      body_en TEXT DEFAULT '',
      body_fr TEXT DEFAULT '',
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED')),
      scheduled_at TEXT,
      show_in_nav INTEGER NOT NULL DEFAULT 1,
      show_in_footer INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 10,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, slug)
    );

    CREATE TABLE IF NOT EXISTS website_advertising_settings (
      school_id INTEGER PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
      adsense_publisher_id TEXT DEFAULT '',
      auto_ads_enabled INTEGER NOT NULL DEFAULT 0,
      ads_enabled INTEGER NOT NULL DEFAULT 0,
      ad_units_json TEXT NOT NULL DEFAULT '{}',
      placements_json TEXT NOT NULL DEFAULT '{"header":false,"sidebar":true,"in_content":false,"footer":false}',
      show_desktop INTEGER NOT NULL DEFAULT 1,
      show_mobile INTEGER NOT NULL DEFAULT 1,
      ads_txt_content TEXT DEFAULT '',
      cookie_consent_enabled INTEGER NOT NULL DEFAULT 1,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS technical_trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      system_code TEXT NOT NULL CHECK (system_code IN ('ANGLOPHONE', 'FRANCOPHONE')),
      code TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      description_fr TEXT DEFAULT '',
      practical_focus TEXT DEFAULT '',
      exam_board TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, system_code, code)
    );

    CREATE TABLE IF NOT EXISTS education_streams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      system_code TEXT NOT NULL CHECK (system_code IN ('ANGLOPHONE', 'FRANCOPHONE')),
      pathway_type TEXT NOT NULL DEFAULT 'GENERAL' CHECK (pathway_type IN ('GENERAL', 'TECHNICAL')),
      stream_category TEXT NOT NULL DEFAULT 'STREAM' CHECK (stream_category IN ('STREAM', 'SERIES')),
      code TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      description_fr TEXT DEFAULT '',
      min_electives INTEGER NOT NULL DEFAULT 0,
      max_electives INTEGER NOT NULL DEFAULT 4,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, system_code, code)
    );

    CREATE TABLE IF NOT EXISTS curriculum_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      version INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
      copied_from_version_id INTEGER REFERENCES curriculum_versions(id) ON DELETE SET NULL,
      notes TEXT DEFAULT '',
      published_at TEXT,
      published_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subject_elective_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      education_system TEXT DEFAULT 'ANGLOPHONE',
      trade_id INTEGER REFERENCES technical_trades(id) ON DELETE CASCADE,
      stream_id INTEGER REFERENCES education_streams(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
      name_en TEXT NOT NULL,
      name_fr TEXT DEFAULT '',
      min_select INTEGER NOT NULL DEFAULT 0,
      max_select INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS class_subject_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      curriculum_version_id INTEGER REFERENCES curriculum_versions(id) ON DELETE SET NULL,
      education_system TEXT DEFAULT 'ANGLOPHONE',
      pathway_type TEXT DEFAULT 'GENERAL',
      trade_id INTEGER REFERENCES technical_trades(id) ON DELETE CASCADE,
      stream_id INTEGER REFERENCES education_streams(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      is_compulsory INTEGER NOT NULL DEFAULT 1,
      elective_group_id INTEGER REFERENCES subject_elective_groups(id) ON DELETE SET NULL,
      prerequisite_subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      coefficient REAL NOT NULL DEFAULT 1.0,
      credit_hours REAL NOT NULL DEFAULT 2.0,
      ca_weight_pct REAL NOT NULL DEFAULT 30.0,
      practical_weight_pct REAL NOT NULL DEFAULT 0.0,
      exam_weight_pct REAL NOT NULL DEFAULT 70.0,
      max_score REAL NOT NULL DEFAULT 20.0,
      passing_mark REAL NOT NULL DEFAULT 10.0,
      has_practical INTEGER NOT NULL DEFAULT 0,
      exam_format TEXT DEFAULT 'WRITTEN',
      assessment_title TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_subject_enrolments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      assignment_id INTEGER REFERENCES class_subject_assignments(id) ON DELETE SET NULL,
      curriculum_version_id INTEGER REFERENCES curriculum_versions(id) ON DELETE SET NULL,
      enrolment_type TEXT NOT NULL DEFAULT 'COMPULSORY' CHECK (enrolment_type IN ('COMPULSORY', 'ELECTIVE')),
      subject_name_snapshot TEXT DEFAULT '',
      subject_code_snapshot TEXT DEFAULT '',
      coefficient_snapshot REAL NOT NULL DEFAULT 1.0,
      ca_weight_pct REAL NOT NULL DEFAULT 30.0,
      practical_weight_pct REAL NOT NULL DEFAULT 0.0,
      exam_weight_pct REAL NOT NULL DEFAULT 70.0,
      has_practical INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DROPPED', 'COMPLETED')),
      enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, student_id, academic_year_id, subject_id)
    );

    CREATE TABLE IF NOT EXISTS practical_assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      term TEXT NOT NULL,
      assessment_title TEXT NOT NULL,
      max_score REAL NOT NULL DEFAULT 20.0,
      score REAL NOT NULL DEFAULT 0.0,
      remarks TEXT DEFAULT '',
      assessed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assessed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS report_card_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      term TEXT NOT NULL,
      verification_code TEXT NOT NULL UNIQUE,
      qr_payload TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      snapshot_hash TEXT NOT NULL,
      document_sha256 TEXT DEFAULT '',
      weighted_average REAL NOT NULL DEFAULT 0,
      total_coefficient REAL NOT NULL DEFAULT 0,
      subject_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'REVOKED')),
      revoked_reason TEXT DEFAULT '',
      issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      issued_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, student_id, academic_year_id, term)
    );

    CREATE TABLE IF NOT EXISTS report_card_scanner_configs (
      school_id INTEGER PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
      scanner_enabled INTEGER NOT NULL DEFAULT 1,
      allow_public_qr_verification INTEGER NOT NULL DEFAULT 1,
      require_verification_code_for_internal INTEGER NOT NULL DEFAULT 1,
      check_arithmetic_consistency INTEGER NOT NULL DEFAULT 1,
      detect_visual_tampering INTEGER NOT NULL DEFAULT 1,
      require_stamp_and_signature INTEGER NOT NULL DEFAULT 1,
      detect_duplicate_file_hash INTEGER NOT NULL DEFAULT 1,
      strict_student_name_match INTEGER NOT NULL DEFAULT 1,
      max_subject_score REAL NOT NULL DEFAULT 20.0,
      min_passing_average REAL NOT NULL DEFAULT 10.0,
      average_tolerance REAL NOT NULL DEFAULT 0.35,
      auto_authentic_threshold INTEGER NOT NULL DEFAULT 80,
      fraud_flag_threshold INTEGER NOT NULL DEFAULT 50,
      issuer_declaration TEXT DEFAULT 'Issued officially by the School Administration. Verify authenticity via the printed QR code or verification portal.',
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS report_card_scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      scanned_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      admission_id INTEGER REFERENCES admissions(id) ON DELETE SET NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      matched_record_id INTEGER REFERENCES report_card_records(id) ON DELETE SET NULL,
      scan_source TEXT NOT NULL DEFAULT 'UPLOAD' CHECK (scan_source IN ('UPLOAD', 'CAMERA', 'QR_CODE', 'ADMISSION_DOC')),
      original_filename TEXT DEFAULT '',
      stored_filename TEXT DEFAULT '',
      file_sha256 TEXT DEFAULT '',
      entered_verification_code TEXT DEFAULT '',
      extracted_verification_code TEXT DEFAULT '',
      extracted_student_name TEXT DEFAULT '',
      extracted_school_name TEXT DEFAULT '',
      extracted_academic_year TEXT DEFAULT '',
      extracted_term TEXT DEFAULT '',
      extracted_class_level TEXT DEFAULT '',
      claimed_average REAL,
      recomputed_average REAL,
      extracted_subjects_json TEXT DEFAULT '[]',
      checks_json TEXT DEFAULT '[]',
      fraud_flags_json TEXT DEFAULT '[]',
      trust_score INTEGER NOT NULL DEFAULT 0,
      verdict TEXT NOT NULL CHECK (verdict IN ('AUTHENTIC', 'SUSPICIOUS_REVIEW', 'FRAUD_DETECTED', 'UNVERIFIED_EXTERNAL')),
      review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'CONFIRMED_LEGITIMATE', 'CONFIRMED_FRAUD')),
      review_notes TEXT DEFAULT '',
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_students_school ON students(school_id);
    CREATE INDEX IF NOT EXISTS idx_admissions_school ON admissions(school_id, status);
    CREATE INDEX IF NOT EXISTS idx_submissions_school_status ON payment_submissions(school_id, status);
    CREATE INDEX IF NOT EXISTS idx_invoices_student ON student_invoices(school_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_reminders_due ON scheduled_reminders(status, scheduled_for);
    CREATE INDEX IF NOT EXISTS idx_pathways_school ON education_pathways(school_id, system_code);
    CREATE INDEX IF NOT EXISTS idx_fee_snapshots_student ON student_fee_snapshots(school_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_branding_school ON school_branding_assets(school_id, asset_type, is_active);
    CREATE INDEX IF NOT EXISTS idx_pages_school ON school_public_pages(school_id, status, sort_order);
    CREATE INDEX IF NOT EXISTS idx_trades_school ON technical_trades(school_id, system_code, is_active);
    CREATE INDEX IF NOT EXISTS idx_streams_school ON education_streams(school_id, system_code, stream_category, is_active);
    CREATE INDEX IF NOT EXISTS idx_curr_assign_school ON class_subject_assignments(school_id, academic_year_id, trade_id, stream_id, class_id);
    CREATE INDEX IF NOT EXISTS idx_stu_subj_enrol ON student_subject_enrolments(school_id, student_id, academic_year_id);
    CREATE INDEX IF NOT EXISTS idx_rc_records_code ON report_card_records(school_id, verification_code);
    CREATE INDEX IF NOT EXISTS idx_rc_scans_school ON report_card_scans(school_id, created_at DESC);
  `);

  // Safe incremental column extensions on existing SQLite tables (zero data loss)
  await ensureColumn('schools', 'short_name', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'legal_name', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'school_type', "TEXT DEFAULT 'Comprehensive'");
  await ensureColumn('schools', 'education_systems_json', `TEXT DEFAULT '["ANGLOPHONE","FRANCOPHONE"]'`);
  await ensureColumn('schools', 'education_pathways_json', `TEXT DEFAULT '["GENERAL","TECHNICAL"]'`);
  await ensureColumn('schools', 'authorization_ref', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'postal_address', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'division', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'gps_location', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'secondary_phone', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'whatsapp_contact', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'admissions_email', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'finance_email', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'admin_email', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'social_links_json', "TEXT DEFAULT '{}'");
  await ensureColumn('schools', 'opening_hours', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'default_language', "TEXT DEFAULT 'en'");
  await ensureColumn('schools', 'available_languages_json', `TEXT DEFAULT '["en","fr"]'`);
  await ensureColumn('schools', 'copyright_text', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'copyright_year_auto', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn('schools', 'footer_description', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'quick_links_json', "TEXT DEFAULT '[]'");
  await ensureColumn('schools', 'main_nav_json', "TEXT DEFAULT '[]'");
  await ensureColumn('schools', 'footer_nav_json', "TEXT DEFAULT '[]'");
  await ensureColumn('schools', 'emergency_contact_info', "TEXT DEFAULT ''");
  await ensureColumn('schools', 'favicon_url', "TEXT DEFAULT ''");

  await ensureColumn('classes', 'education_system', "TEXT DEFAULT 'ANGLOPHONE'");
  await ensureColumn('classes', 'pathway_type', "TEXT DEFAULT 'GENERAL'");
  await ensureColumn('classes', 'pathway_id', 'INTEGER REFERENCES education_pathways(id) ON DELETE SET NULL');
  await ensureColumn('classes', 'trade_id', 'INTEGER REFERENCES technical_trades(id) ON DELETE SET NULL');
  await ensureColumn('classes', 'stream_id', 'INTEGER REFERENCES education_streams(id) ON DELETE SET NULL');
  await ensureColumn('classes', 'level_code', "TEXT DEFAULT ''");
  await ensureColumn('classes', 'name_en', "TEXT DEFAULT ''");
  await ensureColumn('classes', 'name_fr', "TEXT DEFAULT ''");
  await ensureColumn('classes', 'stream', "TEXT DEFAULT ''");
  await ensureColumn('classes', 'capacity', 'INTEGER NOT NULL DEFAULT 60');
  await ensureColumn('classes', 'department', "TEXT DEFAULT ''");
  await ensureColumn('classes', 'class_teacher_user_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  await ensureColumn('classes', 'exam_category', "TEXT DEFAULT ''");
  await ensureColumn('classes', 'next_class_id', 'INTEGER');
  await ensureColumn('classes', 'admission_eligible', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn('classes', 'is_active', 'INTEGER NOT NULL DEFAULT 1');

  await ensureColumn('subjects', 'name_en', "TEXT DEFAULT ''");
  await ensureColumn('subjects', 'name_fr', "TEXT DEFAULT ''");
  await ensureColumn('subjects', 'description_en', "TEXT DEFAULT ''");
  await ensureColumn('subjects', 'description_fr', "TEXT DEFAULT ''");
  await ensureColumn('subjects', 'subject_type', "TEXT DEFAULT 'CORE'");
  await ensureColumn('subjects', 'department', "TEXT DEFAULT ''");
  await ensureColumn('subjects', 'default_has_practical', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('subjects', 'is_active', 'INTEGER NOT NULL DEFAULT 1');

  await ensureColumn('teacher_assignments', 'trade_id', 'INTEGER REFERENCES technical_trades(id) ON DELETE SET NULL');
  await ensureColumn('teacher_assignments', 'stream_id', 'INTEGER REFERENCES education_streams(id) ON DELETE SET NULL');
  await ensureColumn('teacher_assignments', 'is_active', 'INTEGER NOT NULL DEFAULT 1');

  await ensureColumn('fee_structures', 'education_system', "TEXT DEFAULT ''");
  await ensureColumn('fee_structures', 'pathway_type', "TEXT DEFAULT ''");
  await ensureColumn('fee_structures', 'pathway_id', 'INTEGER REFERENCES education_pathways(id) ON DELETE SET NULL');
  await ensureColumn('fee_structures', 'trade_id', 'INTEGER REFERENCES technical_trades(id) ON DELETE SET NULL');
  await ensureColumn('fee_structures', 'stream_id', 'INTEGER REFERENCES education_streams(id) ON DELETE SET NULL');
  await ensureColumn('fee_structures', 'class_ids_json', "TEXT DEFAULT '[]'");
  await ensureColumn('fee_structures', 'description', "TEXT DEFAULT ''");
  await ensureColumn('fee_structures', 'student_category', "TEXT DEFAULT 'ALL'");
  await ensureColumn('fee_structures', 'effective_start_date', "TEXT DEFAULT ''");
  await ensureColumn('fee_structures', 'expiry_date', "TEXT DEFAULT ''");
  await ensureColumn('fee_structures', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn('fee_structures', 'schedule_id', 'INTEGER REFERENCES school_fee_schedules(id) ON DELETE SET NULL');
  await ensureColumn('fee_structures', 'created_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  await ensureColumn('fee_structures', 'updated_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  await ensureColumn('fee_structures', 'updated_at', "TEXT DEFAULT ''");

  await ensureColumn('installment_policies', 'class_id', 'INTEGER REFERENCES classes(id) ON DELETE SET NULL');
  await ensureColumn('installment_policies', 'education_system', "TEXT DEFAULT ''");
  await ensureColumn('installment_policies', 'pathway_type', "TEXT DEFAULT ''");
  await ensureColumn('installment_policies', 'first_installment_amount', 'REAL');
  await ensureColumn('installment_policies', 'subsequent_installment_amounts_json', "TEXT DEFAULT '[]'");
  await ensureColumn('installment_policies', 'installment_percentages_json', "TEXT DEFAULT '[]'");
  await ensureColumn('installment_policies', 'payment_deadlines_json', "TEXT DEFAULT '[]'");
  await ensureColumn('installment_policies', 'allow_partial_payments', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn('installment_policies', 'registration_paid_separately', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('installment_policies', 'admission_conditional_on_payment', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('installment_policies', 'updated_at', "TEXT DEFAULT ''");

  await ensureColumn('admissions', 'education_system', "TEXT DEFAULT ''");
  await ensureColumn('admissions', 'pathway_type', "TEXT DEFAULT ''");
  await ensureColumn('admissions', 'trade_id', 'INTEGER REFERENCES technical_trades(id) ON DELETE SET NULL');
  await ensureColumn('admissions', 'stream_id', 'INTEGER REFERENCES education_streams(id) ON DELETE SET NULL');
  await ensureColumn('admissions', 'student_category', "TEXT DEFAULT 'NEW'");
  await ensureColumn('admissions', 'selected_elective_ids_json', "TEXT DEFAULT '[]'");

  await ensureColumn('students', 'student_category', "TEXT DEFAULT 'NEW'");
  await ensureColumn('students', 'education_system', "TEXT DEFAULT ''");
  await ensureColumn('students', 'pathway_type', "TEXT DEFAULT ''");
  await ensureColumn('students', 'trade_id', 'INTEGER REFERENCES technical_trades(id) ON DELETE SET NULL');
  await ensureColumn('students', 'stream_id', 'INTEGER REFERENCES education_streams(id) ON DELETE SET NULL');
  await ensureColumn('students', 'curriculum_version_id', 'INTEGER REFERENCES curriculum_versions(id) ON DELETE SET NULL');
  await ensureColumn('students', 'user_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');

  await ensureColumn('student_fee_snapshots', 'trade_id', 'INTEGER REFERENCES technical_trades(id) ON DELETE SET NULL');
  await ensureColumn('student_fee_snapshots', 'stream_id', 'INTEGER REFERENCES education_streams(id) ON DELETE SET NULL');

  await ensureColumn('academic_results', 'practical_score', 'REAL NOT NULL DEFAULT 0');
  await ensureColumn('academic_results', 'coefficient_snapshot', 'REAL NOT NULL DEFAULT 1.0');
  await ensureColumn('academic_results', 'weighted_score', 'REAL NOT NULL DEFAULT 0');
  await ensureColumn('academic_results', 'curriculum_version_id', 'INTEGER REFERENCES curriculum_versions(id) ON DELETE SET NULL');
  await ensureColumn('academic_results', 'subject_name_snapshot', "TEXT DEFAULT ''");
  await ensureColumn('academic_results', 'ca_weight_pct', 'REAL NOT NULL DEFAULT 30.0');
  await ensureColumn('academic_results', 'practical_weight_pct', 'REAL NOT NULL DEFAULT 0.0');
  await ensureColumn('academic_results', 'exam_weight_pct', 'REAL NOT NULL DEFAULT 70.0');
  await ensureColumn('academic_results', 'exam_format', "TEXT DEFAULT 'WRITTEN'");

  await ensureColumn('official_receipts', 'signature_record_id', 'INTEGER');
  await ensureColumn('official_receipts', 'approving_admin_id', 'INTEGER');
  await ensureColumn('official_receipts', 'approving_admin_name', "TEXT DEFAULT ''");
  await ensureColumn('official_receipts', 'approving_admin_designation', "TEXT DEFAULT ''");
  await ensureColumn('official_receipts', 'document_sha256', "TEXT DEFAULT ''");
  await ensureColumn('official_receipts', 'signature_config_version', 'INTEGER DEFAULT 1');

  // Migration 003: Operations, HR, Timetable, Events, Leave, Discipline, Messaging, Student Portal, and Configurable Campus Modules
  await db.exec(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_fr TEXT DEFAULT '',
      head_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, code)
    );

    CREATE TABLE IF NOT EXISTS staff_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      staff_code TEXT DEFAULT '',
      job_title TEXT DEFAULT '',
      employment_type TEXT NOT NULL DEFAULT 'FULL_TIME',
      employment_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (employment_status IN ('ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'INACTIVE')),
      hire_date TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'LATE', 'ON_LEAVE')),
      note TEXT DEFAULT '',
      recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, user_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      requester_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
      leave_type TEXT NOT NULL DEFAULT 'MEDICAL',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      review_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS timetable_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      room_label TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title_en TEXT NOT NULL,
      title_fr TEXT DEFAULT '',
      event_type TEXT NOT NULL DEFAULT 'ACADEMIC',
      start_date TEXT NOT NULL,
      end_date TEXT DEFAULT '',
      location TEXT DEFAULT '',
      description TEXT DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS disciplinary_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      incident_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'CONDUCT',
      severity TEXT NOT NULL DEFAULT 'LOW' CHECK (severity IN ('LOW', 'MODERATE', 'HIGH')),
      description TEXT NOT NULL,
      action_taken TEXT DEFAULT '',
      parent_notified INTEGER NOT NULL DEFAULT 0,
      recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS portal_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      sender_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_module_settings (
      school_id INTEGER PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
      library_enabled INTEGER NOT NULL DEFAULT 1,
      resources_enabled INTEGER NOT NULL DEFAULT 1,
      transport_enabled INTEGER NOT NULL DEFAULT 1,
      boarding_enabled INTEGER NOT NULL DEFAULT 1,
      messaging_enabled INTEGER NOT NULL DEFAULT 1,
      timetable_enabled INTEGER NOT NULL DEFAULT 1,
      hr_attendance_enabled INTEGER NOT NULL DEFAULT 1,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS library_books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      author TEXT DEFAULT '',
      isbn TEXT DEFAULT '',
      category TEXT DEFAULT 'General',
      copies_total INTEGER NOT NULL DEFAULT 1 CHECK (copies_total >= 0),
      copies_available INTEGER NOT NULL DEFAULT 1 CHECK (copies_available >= 0),
      shelf_code TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS library_loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      book_id INTEGER NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
      borrower_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      borrowed_at TEXT NOT NULL DEFAULT (datetime('now')),
      due_date TEXT NOT NULL,
      returned_at TEXT,
      status TEXT NOT NULL DEFAULT 'BORROWED' CHECK (status IN ('BORROWED', 'RETURNED', 'OVERDUE')),
      issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS school_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      resource_type TEXT NOT NULL DEFAULT 'STUDY_GUIDE',
      url_or_ref TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transport_routes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      route_name TEXT NOT NULL,
      driver_name TEXT DEFAULT '',
      driver_phone TEXT DEFAULT '',
      vehicle_plate TEXT DEFAULT '',
      annual_fee REAL NOT NULL DEFAULT 0 CHECK (annual_fee >= 0),
      stops_summary TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transport_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      route_id INTEGER NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      pickup_stop TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS boarding_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      dormitory_name TEXT NOT NULL,
      room_number TEXT NOT NULL,
      bed_number TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'VACATED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(school_id, student_id)
    );

    CREATE INDEX IF NOT EXISTS idx_students_user ON students(school_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_timetable_class ON timetable_slots(school_id, class_id, day_of_week);
    CREATE INDEX IF NOT EXISTS idx_events_school ON school_events(school_id, start_date);
    CREATE INDEX IF NOT EXISTS idx_messages_participants ON portal_messages(school_id, sender_user_id, recipient_user_id);
    CREATE INDEX IF NOT EXISTS idx_leave_school ON leave_requests(school_id, status);
    CREATE INDEX IF NOT EXISTS idx_disciplinary_student ON disciplinary_records(school_id, student_id);

    -- Migration 004: SaaS Multi-Tenant Subscriptions, Platform Config & Controlled Onboarding
    CREATE TABLE IF NOT EXISTS saas_subscription_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      name_fr TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      description_fr TEXT NOT NULL DEFAULT '',
      billing_period TEXT NOT NULL DEFAULT 'ANNUAL' CHECK (billing_period IN ('MONTHLY', 'TERMLY', 'ANNUAL', 'CUSTOM')),
      duration_days INTEGER NOT NULL DEFAULT 365 CHECK (duration_days > 0),
      price REAL NOT NULL DEFAULT 0 CHECK (price >= 0),
      currency TEXT NOT NULL DEFAULT 'XAF',
      max_students INTEGER NOT NULL DEFAULT 500 CHECK (max_students > 0),
      max_staff INTEGER NOT NULL DEFAULT 50 CHECK (max_staff > 0),
      storage_limit_mb INTEGER NOT NULL DEFAULT 2048 CHECK (storage_limit_mb > 0),
      allowed_modules_json TEXT NOT NULL DEFAULT '{"library":true,"resources":true,"transport":true,"boarding":true,"messaging":true,"timetable":true,"hr_attendance":true}',
      features_json TEXT NOT NULL DEFAULT '[]',
      trial_enabled INTEGER NOT NULL DEFAULT 0,
      trial_days INTEGER NOT NULL DEFAULT 0,
      grace_period_days INTEGER NOT NULL DEFAULT 7,
      expired_mode TEXT NOT NULL DEFAULT 'READ_ONLY' CHECK (expired_mode IN ('READ_ONLY', 'SUSPENDED')),
      allow_upgrade INTEGER NOT NULL DEFAULT 1,
      allow_downgrade INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saas_platform_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      -- A. SaaS Settings
      platform_name TEXT NOT NULL DEFAULT 'KRR GLOBAL',
      platform_tagline_en TEXT NOT NULL DEFAULT 'Simplifying Education Administration. Connecting Schools, Parents and Students.',
      platform_tagline_fr TEXT NOT NULL DEFAULT 'Simplifier l’administration scolaire. Connecter écoles, parents et élèves.',
      company_legal_name TEXT NOT NULL DEFAULT 'KRR GLOBAL Education Systems',
      support_email TEXT NOT NULL DEFAULT 'support@krrglobal.com',
      support_phone TEXT NOT NULL DEFAULT '+237 600 000 000',
      company_address TEXT NOT NULL DEFAULT 'Douala, Cameroon',
      registration_enabled INTEGER NOT NULL DEFAULT 1,
      default_currency TEXT NOT NULL DEFAULT 'XAF',
      default_duration_days INTEGER NOT NULL DEFAULT 365,
      -- B. Subscription Settings
      auto_expire_enabled INTEGER NOT NULL DEFAULT 1,
      default_grace_days INTEGER NOT NULL DEFAULT 7,
      trial_policy_note TEXT NOT NULL DEFAULT 'Optional evaluation trials may be configured per subscription plan.',
      upgrade_policy_note TEXT NOT NULL DEFAULT 'Schools may upgrade or renew their active subscription by submitting verified Mobile Money proof.',
      -- C. Payment Settings
      mtn_momo_enabled INTEGER NOT NULL DEFAULT 1,
      mtn_momo_number TEXT NOT NULL DEFAULT '+237 670 000 100',
      mtn_momo_account_name TEXT NOT NULL DEFAULT 'KRR GLOBAL SaaS Subscriptions',
      mtn_momo_instructions TEXT NOT NULL DEFAULT 'Dial *126#, transfer the exact subscription amount to the official KRR GLOBAL MTN MoMo number, keep your transaction reference ID, and upload your confirmation screenshot.',
      orange_money_enabled INTEGER NOT NULL DEFAULT 1,
      orange_money_number TEXT NOT NULL DEFAULT '+237 690 000 200',
      orange_money_account_name TEXT NOT NULL DEFAULT 'KRR GLOBAL SaaS Subscriptions',
      orange_money_instructions TEXT NOT NULL DEFAULT 'Dial #150#, transfer the exact subscription amount to the official KRR GLOBAL Orange Money number, keep your transaction reference ID, and upload your confirmation screenshot.',
      accepted_currencies_json TEXT NOT NULL DEFAULT '["XAF"]',
      require_proof_upload INTEGER NOT NULL DEFAULT 1,
      require_transaction_ref INTEGER NOT NULL DEFAULT 1,
      payment_alert_email TEXT NOT NULL DEFAULT 'billing@krrglobal.com',
      -- D. School Registration Settings
      required_fields_json TEXT NOT NULL DEFAULT '["schoolName","schoolType","country","city","schoolPhone","adminFullName","adminEmail","adminPhone","password"]',
      required_docs_json TEXT NOT NULL DEFAULT '["PAYMENT_PROOF"]',
      require_admin_approval INTEGER NOT NULL DEFAULT 1,
      email_app_submitted_tpl TEXT NOT NULL DEFAULT 'We have received your school onboarding application ({applicationNumber}). Please complete Mobile Money payment and upload proof to proceed.',
      email_more_info_tpl TEXT NOT NULL DEFAULT 'Additional verification details are requested for application {applicationNumber}: {note}',
      email_rejected_tpl TEXT NOT NULL DEFAULT 'Your subscription payment verification for {applicationNumber} could not be confirmed: {note}',
      email_activated_tpl TEXT NOT NULL DEFAULT 'Congratulations! {schoolName} is now active on KRR GLOBAL. Sign in at {loginUrl} using your administrator email.',
      -- E. Public Website & SEO Settings
      hero_headline_en TEXT NOT NULL DEFAULT 'Clear Admissions, Honest Fee Records & Bilingual School Administration',
      hero_headline_fr TEXT NOT NULL DEFAULT 'Inscriptions Claires, Suivi Fiable des Frais et Gestion Scolaire Bilingue',
      hero_subheadline_en TEXT NOT NULL DEFAULT 'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 PDF receipts from home.',
      hero_subheadline_fr TEXT NOT NULL DEFAULT 'Conçu pour les écoles maternelles, primaires, secondaires et techniques : les parents inscrivent leurs enfants en ligne, l’économat vérifie chaque transfert MTN MoMo ou Orange Money avant toute validation et les familles téléchargent leur reçu PDF officiel à distance.',
      overview_title_en TEXT NOT NULL DEFAULT 'Practical Software for School Proprietors, Principals, Bursars & Parents',
      overview_title_fr TEXT NOT NULL DEFAULT 'Un Outil Pratique pour Fondateurs, Chefs d’Établissement, Économes et Parents',
      overview_body_en TEXT NOT NULL DEFAULT 'Across Cameroon and Central Africa, school offices spend September and January sorting paper admission files, handwritten receipt books, and disputed Mobile Money transfers. KRR GLOBAL replaces stacked spreadsheets and carbon-copy pads with separate, audit-logged workspaces for each school so admissions officers, teachers, bursars, parents, and students work from one verified record.',
      overview_body_fr TEXT NOT NULL DEFAULT 'Chaque rentrée, les secrétariats et économats passent des semaines à trier des dossiers papier, des carnets à souche et des confirmations Mobile Money contestées. KRR GLOBAL remplace les cahiers dispersés par un espace isolé et audité par établissement où direction, enseignants, économat, parents et élèves consultent des données concordantes.',
      features_json TEXT NOT NULL DEFAULT '[]',
      benefits_json TEXT NOT NULL DEFAULT '[]',
      onboarding_steps_json TEXT NOT NULL DEFAULT '[]',
      payment_explanation_en TEXT NOT NULL DEFAULT 'School subscriptions and student tuition fees are never auto-debited or blindly credited. Payers transfer the exact amount to the published MTN Mobile Money or Orange Money account, enter the operator transaction reference ID, and attach the confirmation screenshot or SMS PDF. An authorized administrator checks the actual Mobile Money statement before clicking Approve, which updates the ledger and issues an official receipt.',
      payment_explanation_fr TEXT NOT NULL DEFAULT 'Les abonnements d’établissements et les frais de scolarité ne sont jamais prélevés automatiquement ni crédités sans contrôle. Le payeur effectue le virement vers le numéro officiel MTN Mobile Money ou Orange Money affiché, saisit la référence opérateur et joint la capture de confirmation. L’administrateur habilité vérifie la réception réelle des fonds avant toute validation.',
      faqs_json TEXT NOT NULL DEFAULT '[]',
      visible_sections_json TEXT NOT NULL DEFAULT '{"overview":true,"features":true,"benefits":true,"pricing":true,"onboarding":true,"payment_guide":true,"faq":true,"contact":true,"verify":true,"schools_directory":false}',
      about_content_en TEXT NOT NULL DEFAULT 'KRR GLOBAL was designed directly around the daily realities of Anglophone and Francophone schools in Cameroon and neighboring countries. During peak back-to-school weeks, parents queue outside bursary windows just to confirm whether a bank slip or Mobile Money transfer arrived, while principals struggle to reconcile handwritten class lists with actual paid enrollment.\n\nOur platform gives each accredited school its own isolated tenant portal. Proprietors and principals configure exact academic levels—from Nursery and Primary through GCE O/L & A/L, BEPC, Probatoire, Baccalauréat, and technical CAP trades—alongside class-specific tuition schedules and 3-tranche installment plans.\n\nFinancial integrity is built into every workflow: no student balance or school subscription changes until a human bursar or Super Administrator inspects the Mobile Money transaction ID and proof screenshot, after which an immutable ledger entry and QR-verifiable A4 receipt or report card are generated.',
      about_content_fr TEXT NOT NULL DEFAULT 'KRR GLOBAL a été conçu à partir des réalités quotidiennes des établissements anglophones, francophones et bilingues. À chaque rentrée, les parents attendent devant l’économat pour faire pointer un bordereau ou un transfert Mobile Money pendant que la direction peine à rapprocher les effectifs en classe et la trésorerie.\n\nLa plateforme attribue à chaque école un espace cloisonné. La direction paramètre ses niveaux exacts — du maternel et primaire jusqu’au GCE O/L & A/L, BEPC, Probatoire, Baccalauréat et spécialités techniques CAP — ainsi que les grilles tarifaires et échéanciers par tranches.\n\nAucune écriture comptable n’est modifiée automatiquement : chaque preuve MTN MoMo ou Orange Money est examinée avant la génération d’un reçu PDF officiel vérifiable par code QR.',
      privacy_policy_en TEXT NOT NULL DEFAULT '1. Purpose of Collection: KRR GLOBAL collects only the personal, academic, and payment verification records required to run authorized school admissions, student evaluations, tuition billing, and official document verification.\n\n2. Tenant Isolation & Private File Vault: Student birth certificates, prior report cards, digital administrator signatures, and Mobile Money proof screenshots are stored in private server directories outside public web folders. Files are served exclusively through authenticated permission checks scoped to the owning school or parent.\n\n3. Public Verification Boundaries: Public receipt and report card verification lookups expose only the minimum confirmation fields (school name, student name/matricule, confirmed amount or weighted average, and document status) needed to prove authenticity and detect tampering.\n\n4. Cookies & Third-Party Advertising (Google AdSense): Essential session storage maintains authentication security, language, and display preferences. When advertising is enabled on public informational pages, third-party vendors including Google may use cookies to serve ads based on a visitor’s prior visits to this site or other websites. Visitors may opt out of personalized advertising at https://adssettings.google.com or https://www.aboutads.info/choices/. No advertisements are displayed inside authenticated student, parent, teacher, or school administration portals.\n\n5. Data Custody & Inquiries: KRR GLOBAL never sells student, parent, or staff records to third-party brokers. Schools retain full administrative custody over their enrolled rosters and may request account updates or export archives via support@krrglobal.com.',
      privacy_policy_fr TEXT NOT NULL DEFAULT '1. Finalité de la collecte : KRR GLOBAL recueille uniquement les données nécessaires aux inscriptions scolaires, au suivi académique, à la facturation de la scolarité et à l’authentification des reçus et bulletins.\n\n2. Cloisonnement et stockage privé : Les actes de naissance, anciens bulletins, signatures administratives et captures Mobile Money sont conservés dans des répertoires privés inaccessibles par lien public direct et contrôlés par rôle utilisateur.\n\n3. Limites de vérification publique : Les recherches publiques par code QR affichent uniquement les éléments indispensables pour confirmer l’authenticité d’un reçu ou d’un bulletin officiel.\n\n4. Cookies et publicité tierce (Google AdSense) : Le stockage essentiel assure la sécurité de session, la langue et le thème. Lorsque la publicité est activée sur les pages publiques d’information, Google et ses partenaires peuvent utiliser des cookies publicitaires. Désactivation possible via https://adssettings.google.com ou https://www.aboutads.info/choices/. Aucune publicité n’est affichée dans les portails privés.\n\n5. Confidentialité et contact : Aucune donnée d’élève ou de famille n’est revendue ni cédée à des fins commerciales. Contact : support@krrglobal.com.',
      terms_content_en TEXT NOT NULL DEFAULT '1. Institutional Subscriptions: School workspaces are provisioned per institution under the student, staff, and storage limits of the chosen plan. Submission of an application starts a review workflow; accounts move to ACTIVE status only after a Platform Super Administrator verifies payment proof.\n\n2. Grace Period & Expiry Handling: When an annual subscription reaches its end date, the school enters a configured grace period before switching to read-only protection so existing academic and financial history remains readable while renewal is processed.\n\n3. Acceptable Use & Role Accountability: School owners and principals are responsible for assigning accurate bursar, teacher, and admissions permissions within their campus. All receipt confirmations, fee adjustments, reversals, and report card publications are stamped with actor user IDs and timestamps.\n\n4. Parent & Student Accounts: Parents are responsible for keeping login credentials confidential and verifying the official school Mobile Money number inside their portal before sending funds.',
      terms_content_fr TEXT NOT NULL DEFAULT '1. Abonnements des établissements : Chaque espace école est activé selon les quotas du forfait choisi après vérification manuelle du paiement par un Super Administrateur.\n\n2. Période de grâce : À l’échéance d’un abonnement, une période de grâce précède le passage en lecture seule afin de préserver la consultation des archives.\n\n3. Responsabilité des rôles : Chaque établissement gère ses accès économat, enseignants et secrétariat ; chaque validation financière ou publication de notes est tracée dans le journal d’audit.',
      payment_policy_en TEXT NOT NULL DEFAULT '1. Manual Verification Standard: All school subscription payments and student tuition remittances via MTN Mobile Money or Orange Money require both an operator transaction reference ID and an uploaded confirmation screenshot or statement slip.\n\n2. Pending vs. Confirmed Balances: Pending proof submissions never reduce a student balance or extend a school subscription. Only an explicit confirmation by an authorized Bursar or Platform Super Administrator updates financial totals and issues an official numbered receipt.\n\n3. Corrections, Refunds & Reversals: Confirmed receipts are never silently deleted. Any overpayment adjustment or erroneous confirmation is recorded through an audited reversal or credit adjustment entry.\n\n4. Rejected & Flagged Submissions: When a transfer cannot be matched on the receiving wallet statement, the reviewer records an explicit reason so the payer may submit clearer evidence or recover misdirected funds with their telecom operator.',
      payment_policy_fr TEXT NOT NULL DEFAULT '1. Norme de validation manuelle : Tout règlement par MTN Mobile Money ou Orange Money requiert une référence de transaction valide et un justificatif lisible.\n\n2. Soldes en attente et confirmés : Une preuve en attente ne diminue jamais la dette scolaire tant que l’économe ou le Super Administrateur n’a pas validé l’encaissement réel.\n\n3. Régularisations et annulations : Un reçu confirmé n’est jamais supprimé ; toute correction fait l’objet d’une écriture d’annulation ou d’avoir auditée.',
      cookie_notice_en TEXT NOT NULL DEFAULT 'Essential session storage supports security, language, and theme preferences. When enabled on public pages, Google AdSense may use cookies for advertising; you can manage preferences anytime via our Privacy Policy.',
      cookie_notice_fr TEXT NOT NULL DEFAULT 'Des cookies essentiels assurent la sécurité de session, la langue et le thème. Lorsqu’il est activé sur les pages publiques, Google AdSense peut utiliser des cookies publicitaires ; consultez notre Politique de confidentialité pour gérer vos choix.',
      cookie_consent_enabled INTEGER NOT NULL DEFAULT 1,
      seo_title TEXT NOT NULL DEFAULT 'KRR GLOBAL – Bilingual School Admissions, Tuition Verification & Academic Portal',
      seo_meta_description TEXT NOT NULL DEFAULT 'Manage online school registration, GCE & BEPC/BAC grading, installment schedules, manual MTN MoMo & Orange Money verification, and QR-verified official PDF receipts.',
      seo_keywords TEXT NOT NULL DEFAULT 'school management software cameroon, school fees payment, MTN MoMo tuition, Orange Money school fees, bilingual school ERP, KRR GLOBAL',
      canonical_base_url TEXT NOT NULL DEFAULT '',
      og_title TEXT NOT NULL DEFAULT 'KRR GLOBAL – Bilingual School Admissions & Verified Fee Administration',
      og_description TEXT NOT NULL DEFAULT 'Online student admissions, bilingual report cards, installment tracking, and verified Mobile Money receipts.',
      og_image_url TEXT NOT NULL DEFAULT '',
      robots_directive TEXT NOT NULL DEFAULT 'index, follow',
      sitemap_enabled INTEGER NOT NULL DEFAULT 1,
      adsense_publisher_id TEXT NOT NULL DEFAULT '',
      adsense_enabled INTEGER NOT NULL DEFAULT 0,
      footer_copyright TEXT NOT NULL DEFAULT 'KRR GLOBAL. All rights reserved.',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saas_school_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_number TEXT NOT NULL UNIQUE,
      plan_id INTEGER NOT NULL REFERENCES saas_subscription_plans(id),
      billing_period TEXT NOT NULL DEFAULT 'ANNUAL',
      school_name TEXT NOT NULL,
      school_type TEXT NOT NULL DEFAULT 'BILINGUAL_SECONDARY',
      registration_number TEXT DEFAULT '',
      country TEXT NOT NULL DEFAULT 'CM',
      city TEXT NOT NULL DEFAULT '',
      address TEXT DEFAULT '',
      school_phone TEXT NOT NULL DEFAULT '',
      school_email TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'XAF',
      admin_full_name TEXT NOT NULL,
      admin_email TEXT NOT NULL,
      admin_phone TEXT NOT NULL DEFAULT '',
      admin_password_hash TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      extra_fields_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (
        status IN (
          'DRAFT',
          'SUBMITTED',
          'PENDING_PAYMENT',
          'PAYMENT_UNDER_REVIEW',
          'ADDITIONAL_INFO_REQUIRED',
          'PAYMENT_REJECTED',
          'APPROVED',
          'ACTIVE',
          'SUSPENDED',
          'EXPIRED'
        )
      ),
      assigned_school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      admin_notes TEXT DEFAULT '',
      info_request_message TEXT DEFAULT '',
      rejection_reason TEXT DEFAULT '',
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      activated_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saas_application_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER NOT NULL REFERENCES saas_school_applications(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL DEFAULT 'AUTHORIZATION_LETTER',
      original_filename TEXT NOT NULL,
      stored_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saas_payment_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_ref TEXT NOT NULL UNIQUE,
      application_id INTEGER REFERENCES saas_school_applications(id) ON DELETE CASCADE,
      school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
      plan_id INTEGER NOT NULL REFERENCES saas_subscription_plans(id),
      purpose TEXT NOT NULL DEFAULT 'NEW_SCHOOL' CHECK (purpose IN ('NEW_SCHOOL', 'RENEWAL', 'UPGRADE', 'DOWNGRADE')),
      payment_method TEXT NOT NULL CHECK (payment_method IN ('MTN_MOMO', 'ORANGE_MONEY')),
      amount_submitted REAL NOT NULL CHECK (amount_submitted > 0),
      currency TEXT NOT NULL DEFAULT 'XAF',
      transaction_ref TEXT NOT NULL,
      payment_date TEXT NOT NULL DEFAULT '',
      sender_number TEXT NOT NULL DEFAULT '',
      notes TEXT DEFAULT '',
      proof_stored_filename TEXT NOT NULL DEFAULT '',
      proof_original_filename TEXT NOT NULL DEFAULT '',
      proof_mime_type TEXT NOT NULL DEFAULT '',
      proof_size_bytes INTEGER NOT NULL DEFAULT 0,
      proof_sha256 TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ADDITIONAL_INFO_REQUIRED')),
      confirmed_amount REAL,
      reviewer_notes TEXT DEFAULT '',
      verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saas_subscription_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      plan_id INTEGER REFERENCES saas_subscription_plans(id) ON DELETE SET NULL,
      previous_plan_id INTEGER REFERENCES saas_subscription_plans(id) ON DELETE SET NULL,
      action TEXT NOT NULL CHECK (action IN ('ACTIVATED', 'RENEWED', 'UPGRADED', 'DOWNGRADED', 'SUSPENDED', 'EXTENDED', 'EXPIRED', 'REACTIVATED')),
      starts_at TEXT,
      ends_at TEXT,
      notes TEXT DEFAULT '',
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_saas_apps_email_status ON saas_school_applications(admin_email, status);
    CREATE INDEX IF NOT EXISTS idx_saas_pay_status ON saas_payment_submissions(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_saas_sub_history_school ON saas_subscription_history(school_id, created_at);
  `);

  await ensureColumn('school_subscriptions', 'plan_id', 'INTEGER');
  await ensureColumn('school_subscriptions', 'grace_ends_at', 'TEXT');
  await ensureColumn('school_subscriptions', 'max_staff', 'INTEGER NOT NULL DEFAULT 50');
  await ensureColumn('school_subscriptions', 'storage_limit_mb', 'INTEGER NOT NULL DEFAULT 2048');
  await ensureColumn('school_subscriptions', 'allowed_modules_json', "TEXT DEFAULT '{}'");
  await ensureColumn('school_subscriptions', 'expired_mode', "TEXT NOT NULL DEFAULT 'READ_ONLY'");
  await ensureColumn('school_subscriptions', 'updated_at', "TEXT DEFAULT ''");

  // Migration 005 SQLite columns + tables
  await ensureColumn('teacher_assignments', 'term', "TEXT NOT NULL DEFAULT 'ALL'");
  await ensureColumn('teacher_assignments', 'marks_deadline', "TEXT DEFAULT ''");
  await ensureColumn('teacher_assignments', 'notes', "TEXT DEFAULT ''");
  await ensureColumn('staff_profiles', 'qualifications', "TEXT DEFAULT ''");
  await ensureColumn('staff_profiles', 'specialization', "TEXT DEFAULT ''");
  await ensureColumn('academic_results', 'assessment_type', "TEXT NOT NULL DEFAULT 'TERM_COMPOSITE'");
  await ensureColumn('academic_results', 'class_test_score', 'REAL NOT NULL DEFAULT 0');
  await ensureColumn('academic_results', 'assignment_score', 'REAL NOT NULL DEFAULT 0');
  await ensureColumn('academic_results', 'max_score', 'REAL NOT NULL DEFAULT 20.0');
  await ensureColumn('academic_results', 'percentage', 'REAL NOT NULL DEFAULT 0.0');
  await ensureColumn('academic_results', 'assessment_date', "TEXT DEFAULT ''");
  await ensureColumn('academic_results', 'submission_status', "TEXT NOT NULL DEFAULT 'DRAFT'");
  await ensureColumn('academic_results', 'submitted_at', 'TEXT');
  await ensureColumn('academic_results', 'reviewed_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  await ensureColumn('academic_results', 'reviewed_at', 'TEXT');
  await ensureColumn('academic_results', 'review_note', "TEXT DEFAULT ''");
  await ensureColumn('academic_results', 'updated_at', "TEXT DEFAULT ''");

  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS student_assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      term TEXT NOT NULL,
      assessment_type TEXT NOT NULL CHECK (assessment_type IN ('CONTINUOUS_ASSESSMENT','CLASS_TEST','ASSIGNMENT','PRACTICAL','EXAM','TERM_COMPOSITE')),
      title TEXT NOT NULL DEFAULT '',
      assessment_date TEXT NOT NULL DEFAULT '',
      obtained_score REAL NOT NULL DEFAULT 0,
      max_score REAL NOT NULL DEFAULT 20,
      percentage REAL NOT NULL DEFAULT 0,
      grade_letter TEXT NOT NULL DEFAULT '',
      teacher_comment TEXT DEFAULT '',
      submission_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (submission_status IN ('DRAFT','SUBMITTED','APPROVED','RETURNED_FOR_CORRECTION','PUBLISHED')),
      submitted_at TEXT,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      review_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS marks_submission_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      term TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL CHECK (action IN ('SAVED_DRAFT','SUBMITTED','APPROVED','RETURNED_FOR_CORRECTION','PUBLISHED')),
      entries_count INTEGER NOT NULL DEFAULT 0,
      status_snapshot TEXT NOT NULL DEFAULT 'DRAFT',
      note TEXT DEFAULT '',
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_stu_assess_scope ON student_assessments(school_id, teacher_user_id, class_id, subject_id, term);
    CREATE INDEX IF NOT EXISTS idx_marks_logs_school ON marks_submission_logs(school_id, teacher_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_acad_res_status ON academic_results(school_id, class_id, subject_id, term, submission_status);

    CREATE TABLE IF NOT EXISTS developer_api_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      name_fr TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      description_fr TEXT NOT NULL DEFAULT '',
      billing_period TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (billing_period IN ('MONTHLY', 'ANNUAL', 'LIFETIME')),
      duration_days INTEGER NOT NULL DEFAULT 30,
      price REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'XAF',
      monthly_request_quota INTEGER NOT NULL DEFAULT 25000,
      rate_limit_per_minute INTEGER NOT NULL DEFAULT 60,
      max_api_keys INTEGER NOT NULL DEFAULT 2,
      allowed_scopes_json TEXT NOT NULL DEFAULT '["usage:read","schools:read","academics:read","verify:read"]',
      features_json TEXT NOT NULL DEFAULT '[]',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS developer_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      company_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      website_url TEXT NOT NULL DEFAULT '',
      intended_use_case TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS developer_sessions (
      token_hash TEXT PRIMARY KEY,
      developer_id INTEGER NOT NULL REFERENCES developer_accounts(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS developer_api_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      developer_id INTEGER NOT NULL REFERENCES developer_accounts(id) ON DELETE CASCADE,
      plan_id INTEGER NOT NULL REFERENCES developer_api_plans(id) ON DELETE RESTRICT,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      billing_period TEXT NOT NULL DEFAULT 'MONTHLY',
      amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'XAF',
      payment_method TEXT NOT NULL DEFAULT 'MTN_MOMO' CHECK (payment_method IN ('MTN_MOMO', 'ORANGE_MONEY', 'ADMIN_GRANT')),
      transaction_ref TEXT NOT NULL DEFAULT '',
      sender_number TEXT NOT NULL DEFAULT '',
      payment_date TEXT NOT NULL DEFAULT '',
      proof_stored_filename TEXT NOT NULL DEFAULT '',
      proof_original_filename TEXT NOT NULL DEFAULT '',
      proof_mime_type TEXT NOT NULL DEFAULT '',
      proof_size_bytes INTEGER NOT NULL DEFAULT 0,
      proof_sha256 TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (status IN ('PENDING_PAYMENT','PAYMENT_UNDER_REVIEW','APPROVED','REJECTED')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS developer_api_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      developer_id INTEGER NOT NULL REFERENCES developer_accounts(id) ON DELETE CASCADE,
      plan_id INTEGER NOT NULL REFERENCES developer_api_plans(id) ON DELETE RESTRICT,
      order_id INTEGER REFERENCES developer_api_orders(id) ON DELETE SET NULL,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'SUSPENDED')),
      starts_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      monthly_request_quota INTEGER NOT NULL DEFAULT 25000,
      rate_limit_per_minute INTEGER NOT NULL DEFAULT 60,
      max_api_keys INTEGER NOT NULL DEFAULT 2,
      allowed_scopes_json TEXT NOT NULL DEFAULT '["usage:read","schools:read","academics:read","verify:read"]',
      requests_used_month INTEGER NOT NULL DEFAULT 0,
      quota_reset_at TEXT NOT NULL DEFAULT (datetime('now', '+30 days')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS developer_api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      developer_id INTEGER NOT NULL REFERENCES developer_accounts(id) ON DELETE CASCADE,
      subscription_id INTEGER NOT NULL REFERENCES developer_api_subscriptions(id) ON DELETE CASCADE,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      key_name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scopes_json TEXT NOT NULL DEFAULT '["usage:read","schools:read","academics:read","verify:read"]',
      allowed_ips TEXT NOT NULL DEFAULT '',
      webhook_url TEXT NOT NULL DEFAULT '',
      webhook_secret_hash TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED')),
      last_used_at TEXT,
      total_requests INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS developer_api_usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      api_key_id INTEGER NOT NULL REFERENCES developer_api_keys(id) ON DELETE CASCADE,
      developer_id INTEGER NOT NULL REFERENCES developer_accounts(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL,
      method TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_dev_orders_status ON developer_api_orders(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_dev_subs_dev ON developer_api_subscriptions(developer_id, status);
    CREATE INDEX IF NOT EXISTS idx_dev_keys_hash ON developer_api_keys(key_hash, status);
    CREATE INDEX IF NOT EXISTS idx_dev_usage_dev ON developer_api_usage_logs(developer_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_code TEXT NOT NULL UNIQUE,
      inquiry_type TEXT NOT NULL DEFAULT 'GENERAL_SUPPORT' CHECK (inquiry_type IN ('GENERAL_SUPPORT','SCHOOL_ONBOARDING','BILLING_MOMO','PARENT_HELP','DEVELOPER_PARTNERSHIP')),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      school_name TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'IN_PROGRESS', 'RESOLVED', 'ARCHIVED')),
      admin_notes TEXT NOT NULL DEFAULT '',
      handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      handled_at TEXT,
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_contact_inquiries_status ON contact_inquiries(status, created_at DESC);

    -- Migration 008: Cloud Infrastructure Tables (SQLite Local Dev Parity)
    CREATE TABLE IF NOT EXISTS cloud_storage_objects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_uuid TEXT NOT NULL UNIQUE,
      school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
      owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      entity_type TEXT NOT NULL DEFAULT 'general',
      entity_id TEXT NOT NULL DEFAULT '',
      original_filename TEXT NOT NULL,
      storage_provider TEXT NOT NULL DEFAULT 'LOCAL_PRIVATE',
      storage_bucket TEXT NOT NULL DEFAULT 'general-attachments',
      object_key TEXT NOT NULL UNIQUE,
      cloudinary_public_id TEXT NOT NULL DEFAULT '',
      cloudinary_url TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL,
      file_ext TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      access_level TEXT NOT NULL DEFAULT 'PRIVATE',
      verification_status TEXT NOT NULL DEFAULT 'VERIFIED',
      retention_status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_cloud_files_school ON cloud_storage_objects(school_id, storage_bucket);
    CREATE INDEX IF NOT EXISTS idx_cloud_files_entity ON cloud_storage_objects(entity_type, entity_id);

    CREATE TABLE IF NOT EXISTS infrastructure_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      active_storage_provider TEXT NOT NULL DEFAULT 'AUTO',
      cloudinary_enabled INTEGER NOT NULL DEFAULT 1,
      signed_url_expiry_seconds INTEGER NOT NULL DEFAULT 300,
      max_upload_size_mb INTEGER NOT NULL DEFAULT 15,
      allowed_mime_types_json TEXT NOT NULL DEFAULT '["application/pdf","image/jpeg","image/png","image/webp","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","text/csv","application/vnd.ms-powerpoint","application/vnd.openxmlformats-officedocument.presentationml.presentation","text/plain","application/rtf","application/zip"]',
      allowed_extensions_json TEXT NOT NULL DEFAULT '[".pdf",".jpg",".jpeg",".png",".webp",".doc",".docx",".xls",".xlsx",".csv",".ppt",".pptx",".txt",".rtf",".zip"]',
      retention_days INTEGER NOT NULL DEFAULT 1825,
      bucket_privacy_json TEXT NOT NULL DEFAULT '{"student-documents":"PRIVATE","teacher-documents":"PRIVATE","parent-documents":"PRIVATE","school-documents":"PRIVATE","certificates":"PRIVATE","examination-documents":"PRIVATE","financial-documents":"PRIVATE","reports":"PRIVATE","generated-pdfs":"PRIVATE","profile-images":"PRIVATE","school-media":"PUBLIC","general-attachments":"PRIVATE","system-backups":"PRIVATE"}',
      auth_require_email_verification INTEGER NOT NULL DEFAULT 0,
      auth_min_password_length INTEGER NOT NULL DEFAULT 8,
      auth_reset_expiry_minutes INTEGER NOT NULL DEFAULT 60,
      auth_session_expiry_hours INTEGER NOT NULL DEFAULT 168,
      auth_max_failed_attempts INTEGER NOT NULL DEFAULT 8,
      auth_lockout_minutes INTEGER NOT NULL DEFAULT 15,
      smtp_host_override TEXT NOT NULL DEFAULT '',
      smtp_port_override INTEGER NOT NULL DEFAULT 587,
      smtp_secure_override INTEGER NOT NULL DEFAULT 0,
      smtp_user_override TEXT NOT NULL DEFAULT '',
      smtp_pass_encrypted TEXT NOT NULL DEFAULT '',
      smtp_from_override TEXT NOT NULL DEFAULT '',
      smtp_sender_name TEXT NOT NULL DEFAULT 'KRR GLOBAL',
      rate_limit_max_requests INTEGER NOT NULL DEFAULT 120,
      rate_limit_window_seconds INTEGER NOT NULL DEFAULT 60,
      maintenance_mode INTEGER NOT NULL DEFAULT 0,
      maintenance_message TEXT NOT NULL DEFAULT 'Scheduled platform maintenance is in progress. Please check back shortly.',
      system_notice_banner TEXT NOT NULL DEFAULT '',
      db_pool_max INTEGER NOT NULL DEFAULT 10,
      db_statement_timeout_ms INTEGER NOT NULL DEFAULT 15000,
      backup_retention_count INTEGER NOT NULL DEFAULT 14,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS infrastructure_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_email TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      config_key TEXT NOT NULL,
      previous_value_json TEXT NOT NULL DEFAULT '{}',
      new_value_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'SUCCESS',
      reason TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_infra_audit_created ON infrastructure_audit_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS system_error_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      severity TEXT NOT NULL DEFAULT 'ERROR',
      source TEXT NOT NULL DEFAULT 'API',
      method TEXT NOT NULL DEFAULT '',
      path TEXT NOT NULL DEFAULT '',
      status_code INTEGER NOT NULL DEFAULT 500,
      message TEXT NOT NULL,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sys_err_created ON system_error_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS cloud_backup_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      backup_id TEXT NOT NULL UNIQUE,
      backup_type TEXT NOT NULL DEFAULT 'FULL_SNAPSHOT',
      storage_provider TEXT NOT NULL DEFAULT 'LOCAL_PRIVATE',
      storage_bucket TEXT NOT NULL DEFAULT 'system-backups',
      object_key TEXT NOT NULL DEFAULT '',
      checksum_sha256 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      tables_count INTEGER NOT NULL DEFAULT 0,
      total_rows INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'VERIFIED',
      notes TEXT NOT NULL DEFAULT '',
      triggered_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_login_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL DEFAULT 'SUCCESS',
      reason TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_login_hist_email ON user_login_history(email, created_at DESC);

    CREATE TABLE IF NOT EXISTS account_verification_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

    // Upgrade pre-existing local SQLite databases that still carry legacy CHECK constraints on users.role or students.status
    const sqlite = getSqliteInstance();
    if (sqlite) {
      const rebuildIfLegacyCheck = (tableName: 'users' | 'students', pattern: RegExp, replacementSqlFn: (origSql: string) => string) => {
        const masterRow = sqlite
          .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`)
          .get(tableName) as { sql?: string } | undefined;
        if (!masterRow?.sql || !pattern.test(masterRow.sql)) return;
        const cols = sqlite.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
        const colList = cols.map((c) => `"${c.name}"`).join(', ');
        const tempName = `${tableName}__smis_mig`;
        const newCreateSql = replacementSqlFn(masterRow.sql).replace(
          new RegExp(`CREATE TABLE\\s+(?:IF NOT EXISTS\\s+)?["'\`]?${tableName}["'\`]?`, 'i'),
          `CREATE TABLE "${tempName}"`
        );
        sqlite.pragma('foreign_keys = OFF');
        try {
          sqlite.exec('BEGIN IMMEDIATE');
          sqlite.exec(newCreateSql);
          sqlite.exec(`INSERT INTO "${tempName}" (${colList}) SELECT ${colList} FROM "${tableName}"`);
          sqlite.exec(`DROP TABLE "${tableName}"`);
          sqlite.exec(`ALTER TABLE "${tempName}" RENAME TO "${tableName}"`);
          sqlite.exec('COMMIT');
        } catch (err) {
          if (sqlite.inTransaction) sqlite.exec('ROLLBACK');
          throw err;
        } finally {
          sqlite.pragma('foreign_keys = ON');
        }
      };

      rebuildIfLegacyCheck('users', /CHECK\s*\(\s*role\s+IN\s*\(/i, (sql) =>
        sql.replace(/role\s+TEXT\s+NOT\s+NULL\s+CHECK\s*\(\s*role\s+IN\s*\([^)]+\)\s*\)/i, 'role TEXT NOT NULL')
      );
      rebuildIfLegacyCheck('students', /CHECK\s*\(\s*status\s+IN\s*\(/i, (sql) =>
        sql.replace(/status\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'ACTIVE'\s+CHECK\s*\(\s*status\s+IN\s*\([^)]+\)\s*\)/i, "status TEXT NOT NULL DEFAULT 'ACTIVE'")
      );

      const brandMaster = sqlite
        .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'school_branding_assets'`)
        .get() as { sql?: string } | undefined;
      if (brandMaster?.sql && /CHECK\s*\(\s*asset_type\s+IN/i.test(brandMaster.sql) && !/WORKSHOP_PHOTO/i.test(brandMaster.sql)) {
        const cols = sqlite.prepare(`PRAGMA table_info(school_branding_assets)`).all() as Array<{ name: string }>;
        const colList = cols.map((c) => `"${c.name}"`).join(', ');
        const tempName = 'school_branding_assets__m10_mig';
        const upgradedSql = brandMaster.sql
          .replace(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["'`]?school_branding_assets["'`]?/i, `CREATE TABLE "${tempName}"`)
          .replace(/CHECK\s*\(\s*asset_type\s+IN\s*\([^)]+\)\s*\)/i, `CHECK (asset_type IN ('MAIN_LOGO','ALT_LOGO','LIGHT_LOGO','DARK_LOGO','FAVICON','APP_ICON','STAMP','LETTERHEAD','BANNER','CAMPUS_PHOTO','LAB_PHOTO','CAMPUS_PHOTO_2','TRADE_PHOTO','WORKSHOP_PHOTO','COAT_OF_ARMS','FRONT_BANNER'))`);
        sqlite.pragma('foreign_keys = OFF');
        try {
          sqlite.exec('BEGIN IMMEDIATE');
          sqlite.exec(upgradedSql);
          sqlite.exec(`INSERT INTO "${tempName}" (${colList}) SELECT ${colList} FROM "school_branding_assets"`);
          sqlite.exec(`DROP TABLE "school_branding_assets"`);
          sqlite.exec(`ALTER TABLE "${tempName}" RENAME TO "school_branding_assets"`);
          sqlite.exec('COMMIT');
        } catch (err) {
          if (sqlite.inTransaction) sqlite.exec('ROLLBACK');
          throw err;
        } finally {
          sqlite.pragma('foreign_keys = ON');
        }
      }
    }

    // Migration 009 SQLite column extensions
    await ensureColumn('users', 'duty_post_id', 'INTEGER');
    await ensureColumn('users', 'department_id', 'INTEGER');
    await ensureColumn('users', 'portal_key', "TEXT DEFAULT ''");
    await ensureColumn('users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('users', 'last_password_changed_at', "TEXT DEFAULT ''");
    await ensureColumn('users', 'suspended_reason', "TEXT DEFAULT ''");

    await ensureColumn('students', 'emergency_contact', "TEXT DEFAULT ''");
    await ensureColumn('students', 'medical_notes', "TEXT DEFAULT ''");
    await ensureColumn('students', 'admission_date', "TEXT DEFAULT ''");
    await ensureColumn('students', 'previous_school', "TEXT DEFAULT ''");
    await ensureColumn('students', 'boarding_status', "TEXT DEFAULT 'DAY'");
    await ensureColumn('students', 'transport_status', "TEXT DEFAULT 'NONE'");
    await ensureColumn('students', 'photo_file_uuid', "TEXT DEFAULT ''");

    await ensureColumn('school_module_settings', 'inventory_enabled', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('school_module_settings', 'security_enabled', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('school_module_settings', 'discipline_enabled', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('school_module_settings', 'hr_payroll_enabled', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('school_module_settings', 'certificates_enabled', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('school_module_settings', 'welfare_enabled', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('school_module_settings', 'secretary_enabled', 'INTEGER NOT NULL DEFAULT 1');

    await ensureColumn('staff_profiles', 'staff_category', "TEXT DEFAULT 'TEACHING'");
    await ensureColumn('staff_profiles', 'duty_post_id', 'INTEGER');
    await ensureColumn('staff_profiles', 'contract_type', "TEXT DEFAULT 'PERMANENT'");
    await ensureColumn('staff_profiles', 'emergency_contact', "TEXT DEFAULT ''");
    await ensureColumn('staff_profiles', 'residential_address', "TEXT DEFAULT ''");
    await ensureColumn('staff_profiles', 'date_of_birth', "TEXT DEFAULT ''");
    await ensureColumn('staff_profiles', 'gender', "TEXT DEFAULT ''");
    await ensureColumn('staff_profiles', 'national_id_number', "TEXT DEFAULT ''");
    await ensureColumn('staff_profiles', 'base_salary', 'REAL NOT NULL DEFAULT 0');
    await ensureColumn('staff_profiles', 'salary_currency', "TEXT DEFAULT 'XAF'");
    await ensureColumn('staff_profiles', 'bank_or_momo_account', "TEXT DEFAULT ''");
    await ensureColumn('staff_profiles', 'photo_file_uuid', "TEXT DEFAULT ''");
    await ensureColumn('staff_profiles', 'appraisal_notes', "TEXT DEFAULT ''");

    // Migration 009 SQLite Enterprise RBAC, Duty Posts, Portals & Departmental SMIS Tables
    await db.exec(`
      CREATE TABLE IF NOT EXISTS rbac_roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
        code TEXT NOT NULL,
        name_en TEXT NOT NULL,
        name_fr TEXT DEFAULT '',
        description TEXT DEFAULT '',
        portal_key TEXT NOT NULL DEFAULT 'staff_workspace',
        hierarchy_level INTEGER NOT NULL DEFAULT 50,
        is_system INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        cloned_from_role_id INTEGER,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_rbac_roles_school ON rbac_roles(school_id, code);

      CREATE TABLE IF NOT EXISTS rbac_permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        permission_key TEXT NOT NULL UNIQUE,
        module_key TEXT NOT NULL,
        action_key TEXT NOT NULL,
        label_en TEXT NOT NULL,
        label_fr TEXT DEFAULT '',
        description TEXT DEFAULT '',
        is_sensitive INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS rbac_role_permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role_id INTEGER NOT NULL REFERENCES rbac_roles(id) ON DELETE CASCADE,
        permission_key TEXT NOT NULL,
        granted INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(role_id, permission_key)
      );

      CREATE TABLE IF NOT EXISTS duty_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        code TEXT NOT NULL,
        title_en TEXT NOT NULL,
        title_fr TEXT DEFAULT '',
        category TEXT NOT NULL DEFAULT 'ADMINISTRATIVE',
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        default_role_id INTEGER REFERENCES rbac_roles(id) ON DELETE SET NULL,
        portal_key TEXT NOT NULL DEFAULT '',
        reports_to_post_id INTEGER,
        approval_authority_level INTEGER NOT NULL DEFAULT 1,
        responsibilities TEXT DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(school_id, code)
      );

      CREATE TABLE IF NOT EXISTS user_role_assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_id INTEGER NOT NULL REFERENCES rbac_roles(id) ON DELETE CASCADE,
        is_primary INTEGER NOT NULL DEFAULT 0,
        assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, role_id)
      );

      CREATE TABLE IF NOT EXISTS portal_configurations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
        portal_key TEXT NOT NULL,
        title_en TEXT NOT NULL,
        title_fr TEXT DEFAULT '',
        description TEXT DEFAULT '',
        allowed_modules_json TEXT NOT NULL DEFAULT '[]',
        allowed_widgets_json TEXT NOT NULL DEFAULT '[]',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_portal_cfg_school ON portal_configurations(school_id, portal_key);

      CREATE TABLE IF NOT EXISTS portal_config_alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        duty_post_id INTEGER REFERENCES duty_posts(id) ON DELETE SET NULL,
        requested_portal_key TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'OPEN',
        note TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        resolved_at TEXT,
        resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS approval_workflows (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        workflow_key TEXT NOT NULL,
        name_en TEXT NOT NULL,
        required_role_code TEXT NOT NULL DEFAULT 'principal',
        min_authority_level INTEGER NOT NULL DEFAULT 2,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(school_id, workflow_key)
      );

      CREATE TABLE IF NOT EXISTS approval_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        workflow_key TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT DEFAULT '',
        payload_json TEXT NOT NULL DEFAULT '{}',
        amount REAL NOT NULL DEFAULT 0,
        requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'PENDING',
        reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        review_note TEXT DEFAULT '',
        reviewed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_approval_requests_school ON approval_requests(school_id, status);

      CREATE TABLE IF NOT EXISTS school_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        expense_ref TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL DEFAULT 'SUPPLIES',
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'XAF',
        payment_method TEXT NOT NULL DEFAULT 'CASH',
        payee_name TEXT DEFAULT '',
        expense_date TEXT NOT NULL,
        receipt_ref TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'RECORDED',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_school_expenses_school ON school_expenses(school_id, expense_date);

      CREATE TABLE IF NOT EXISTS staff_payroll_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        staff_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        pay_period TEXT NOT NULL,
        base_salary REAL NOT NULL DEFAULT 0,
        allowances REAL NOT NULL DEFAULT 0,
        deductions REAL NOT NULL DEFAULT 0,
        net_pay REAL NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'XAF',
        payment_status TEXT NOT NULL DEFAULT 'DRAFT',
        payment_ref TEXT DEFAULT '',
        paid_at TEXT,
        notes TEXT DEFAULT '',
        prepared_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(school_id, staff_user_id, pay_period)
      );

      CREATE TABLE IF NOT EXISTS inventory_suppliers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        contact_person TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        email TEXT DEFAULT '',
        address TEXT DEFAULT '',
        category TEXT DEFAULT 'GENERAL',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS inventory_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        item_code TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'CONSUMABLE',
        unit TEXT NOT NULL DEFAULT 'PCS',
        quantity_on_hand REAL NOT NULL DEFAULT 0,
        reorder_level REAL NOT NULL DEFAULT 5,
        unit_cost REAL NOT NULL DEFAULT 0,
        location TEXT DEFAULT '',
        supplier_id INTEGER REFERENCES inventory_suppliers(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(school_id, item_code)
      );

      CREATE TABLE IF NOT EXISTS inventory_stock_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
        movement_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        previous_qty REAL NOT NULL DEFAULT 0,
        new_qty REAL NOT NULL DEFAULT 0,
        issued_to_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        issued_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reference_note TEXT DEFAULT '',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS purchase_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        request_number TEXT NOT NULL UNIQUE,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        supplier_id INTEGER REFERENCES inventory_suppliers(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        items_json TEXT NOT NULL DEFAULT '[]',
        estimated_total REAL NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'XAF',
        justification TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'PENDING',
        requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at TEXT,
        review_note TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS security_visitors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        visitor_name TEXT NOT NULL,
        id_document_type TEXT DEFAULT 'NATIONAL_ID',
        id_document_number TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        organization TEXT DEFAULT '',
        purpose TEXT NOT NULL,
        host_staff_name TEXT DEFAULT '',
        student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
        badge_number TEXT DEFAULT '',
        vehicle_plate TEXT DEFAULT '',
        check_in_at TEXT NOT NULL DEFAULT (datetime('now')),
        check_out_at TEXT,
        status TEXT NOT NULL DEFAULT 'CHECKED_IN',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        notes TEXT DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_security_visitors_school ON security_visitors(school_id, status);

      CREATE TABLE IF NOT EXISTS security_incidents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        incident_ref TEXT NOT NULL UNIQUE,
        incident_date TEXT NOT NULL,
        incident_time TEXT DEFAULT '',
        location TEXT DEFAULT '',
        category TEXT NOT NULL DEFAULT 'SAFETY_HAZARD',
        severity TEXT NOT NULL DEFAULT 'MEDIUM',
        description TEXT NOT NULL,
        action_taken TEXT DEFAULT '',
        escalated_to_role TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'OPEN',
        reported_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        resolved_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS security_patrols (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        guard_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        shift_name TEXT NOT NULL DEFAULT 'DAY_SHIFT',
        checkpoint_name TEXT NOT NULL,
        patrol_time TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ALL_CLEAR',
        notes TEXT DEFAULT '',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS student_pickups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        guardian_name TEXT NOT NULL,
        relationship TEXT DEFAULT 'PARENT',
        guardian_phone TEXT DEFAULT '',
        id_verified INTEGER NOT NULL DEFAULT 1,
        pickup_time TEXT NOT NULL DEFAULT (datetime('now')),
        authorized_by_parent INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'COMPLETED',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS official_correspondence (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        reference_number TEXT NOT NULL UNIQUE,
        direction TEXT NOT NULL DEFAULT 'INCOMING',
        subject TEXT NOT NULL,
        sender_or_recipient TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'GENERAL',
        correspondence_date TEXT NOT NULL,
        summary TEXT DEFAULT '',
        file_uuid TEXT DEFAULT '',
        assigned_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'LOGGED',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS issued_certificates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        certificate_number TEXT NOT NULL UNIQUE,
        verification_code TEXT NOT NULL UNIQUE,
        student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
        staff_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        certificate_type TEXT NOT NULL DEFAULT 'ENROLLMENT_ATTESTATION',
        title TEXT NOT NULL,
        academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
        issued_date TEXT NOT NULL,
        notes TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'VALID',
        issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        revoked_reason TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS executive_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'MEDIUM',
        due_date TEXT DEFAULT '',
        assigned_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'OPEN',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        completed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS management_meetings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        meeting_type TEXT NOT NULL DEFAULT 'EXECUTIVE',
        meeting_date TEXT NOT NULL,
        location TEXT DEFAULT '',
        agenda TEXT DEFAULT '',
        minutes_summary TEXT DEFAULT '',
        attendees_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'SCHEDULED',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS student_welfare_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        record_date TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'COUNSELING',
        is_confidential INTEGER NOT NULL DEFAULT 1,
        summary TEXT NOT NULL,
        intervention_plan TEXT DEFAULT '',
        follow_up_date TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'OPEN',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS student_lifecycle_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        from_class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
        to_class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
        academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
        effective_date TEXT NOT NULL,
        reason TEXT DEFAULT '',
        document_ref TEXT DEFAULT '',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS parent_meeting_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
        student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
        target_staff_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        preferred_date TEXT NOT NULL,
        preferred_time TEXT DEFAULT '09:00',
        subject TEXT NOT NULL,
        notes TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'REQUESTED',
        staff_response TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
        actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        actor_email TEXT DEFAULT '',
        actor_role TEXT DEFAULT '',
        module_key TEXT NOT NULL DEFAULT 'SYSTEM',
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL DEFAULT '',
        before_json TEXT NOT NULL DEFAULT '{}',
        after_json TEXT NOT NULL DEFAULT '{}',
        correlation_id TEXT DEFAULT '',
        ip_address TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_school ON audit_logs(school_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_module ON audit_logs(module_key, action);
    `);

    // Migration 010: Digital Report Card Suite, Bilingual Governance & Currency Governance (SQLite columns + tables)
    await ensureColumn('schools', 'allowed_languages_json', `TEXT NOT NULL DEFAULT '["en","fr"]'`);
    await ensureColumn('schools', 'report_language_mode', `TEXT NOT NULL DEFAULT 'bilingual'`);
    await ensureColumn('schools', 'terminology_mode', `TEXT NOT NULL DEFAULT 'auto'`);
    await ensureColumn('schools', 'currency_symbol', `TEXT NOT NULL DEFAULT 'FCFA'`);
    await ensureColumn('schools', 'currency_precision', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('schools', 'currency_locale', `TEXT NOT NULL DEFAULT 'fr-CM'`);
    await ensureColumn('schools', 'allowed_currencies_json', `TEXT NOT NULL DEFAULT '["XAF"]'`);
    await ensureColumn('schools', 'multi_currency_enabled', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('schools', 'bilingual_enabled', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('schools', 'campus_photo_asset_id', 'INTEGER');
    await ensureColumn('schools', 'ministry_name_en', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('schools', 'ministry_name_fr', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('schools', 'regional_delegation_en', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('schools', 'regional_delegation_fr', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('schools', 'divisional_delegation_en', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('schools', 'divisional_delegation_fr', `TEXT NOT NULL DEFAULT ''`);

    await ensureColumn('classes', 'language_mode', `TEXT NOT NULL DEFAULT 'follow_school'`);
    await ensureColumn('classes', 'academic_section', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('classes', 'terminology_mode', `TEXT NOT NULL DEFAULT 'auto'`);

    await ensureColumn('students', 'guardian_phone', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('students', 'place_of_birth', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('students', 'preferred_report_language', `TEXT NOT NULL DEFAULT 'follow_class'`);

    await ensureColumn('academic_results', 'competency_code', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('academic_results', 'competency_label_en', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('academic_results', 'competency_label_fr', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('academic_results', 'class_min_score', 'REAL');
    await ensureColumn('academic_results', 'class_max_score', 'REAL');
    await ensureColumn('academic_results', 'class_avg_score', 'REAL');
    await ensureColumn('academic_results', 'subject_rank', 'INTEGER');

    await ensureColumn('report_card_records', 'workflow_status', `TEXT NOT NULL DEFAULT 'DRAFT'`);
    await ensureColumn('report_card_records', 'version_number', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('report_card_records', 'verified_by', 'INTEGER');
    await ensureColumn('report_card_records', 'verified_at', 'TEXT');
    await ensureColumn('report_card_records', 'approved_by', 'INTEGER');
    await ensureColumn('report_card_records', 'approved_at', 'TEXT');
    await ensureColumn('report_card_records', 'published_by', 'INTEGER');
    await ensureColumn('report_card_records', 'published_at', 'TEXT');
    await ensureColumn('report_card_records', 'returned_by', 'INTEGER');
    await ensureColumn('report_card_records', 'returned_at', 'TEXT');
    await ensureColumn('report_card_records', 'return_reason', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'amendment_reason', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'language_mode', `TEXT NOT NULL DEFAULT 'bilingual'`);
    await ensureColumn('report_card_records', 'currency_code', `TEXT NOT NULL DEFAULT 'XAF'`);
    await ensureColumn('report_card_records', 'currency_snapshot', `TEXT NOT NULL DEFAULT 'XAF'`);
    await ensureColumn('report_card_records', 'grading_scale_id', 'INTEGER');
    await ensureColumn('report_card_records', 'template_id', 'INTEGER');
    await ensureColumn('report_card_records', 'class_rank', 'INTEGER');
    await ensureColumn('report_card_records', 'class_size', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('report_card_records', 'class_average', 'REAL');
    await ensureColumn('report_card_records', 'class_highest_avg', 'REAL');
    await ensureColumn('report_card_records', 'class_lowest_avg', 'REAL');
    await ensureColumn('report_card_records', 'annual_average', 'REAL');
    await ensureColumn('report_card_records', 'council_decision', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'class_teacher_comment', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'principal_comment', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'frozen_grading_scale_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('report_card_records', 'frozen_template_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('report_card_records', 'frozen_comment_bank_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('report_card_records', 'frozen_branding_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('report_card_records', 'frozen_conduct_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('report_card_records', 'frozen_signatures_json', `TEXT NOT NULL DEFAULT '[]'`);
    await ensureColumn('report_card_records', 'pdf_file_uuid', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'pdf_stored_filename', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'docx_file_uuid', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'docx_stored_filename', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_records', 'updated_at', `TEXT NOT NULL DEFAULT ''`);

    await ensureColumn('saas_platform_settings', 'expiry_reminder_days_json', `TEXT NOT NULL DEFAULT '[14,7,3,1,0,-3]'`);
    await ensureColumn('saas_platform_settings', 'expiry_email_subject_en', `TEXT NOT NULL DEFAULT 'Action Required: KRR GLOBAL School Subscription Notice ({schoolName})'`);
    await ensureColumn('saas_platform_settings', 'expiry_email_subject_fr', `TEXT NOT NULL DEFAULT 'Action requise : Avis d''abonnement KRR GLOBAL ({schoolName})'`);
    await ensureColumn('saas_platform_settings', 'expiry_email_tpl_en', `TEXT NOT NULL DEFAULT 'Hello {schoolName}, your {planName} subscription expires on {endsAt} ({statusLabel}). Submit Mobile Money renewal proof in your school portal to avoid service interruption.'`);
    await ensureColumn('saas_platform_settings', 'expiry_email_tpl_fr', `TEXT NOT NULL DEFAULT 'Bonjour {schoolName}, votre abonnement {planName} expire le {endsAt} ({statusLabel}). Soumettez votre preuve de renouvellement Mobile Money dans votre portail établissement.'`);

    await ensureColumn('developer_api_keys', 'application_id', 'INTEGER');
    await ensureColumn('developer_api_keys', 'environment', `TEXT NOT NULL DEFAULT 'live'`);
    await ensureColumn('developer_api_keys', 'expires_at', 'TEXT');

    await ensureColumn('student_invoices', 'currency_snapshot', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('student_invoices', 'currency_label_snapshot', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('student_invoices', 'exchange_rate_applied', 'REAL');
    await ensureColumn('student_invoices', 'converted_amount', 'REAL');
    await ensureColumn('student_invoices', 'target_currency', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('student_invoices', 'conversion_source', `TEXT NOT NULL DEFAULT ''`);

    await ensureColumn('payment_submissions', 'currency_snapshot', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('payment_submissions', 'currency_label_snapshot', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('payment_submissions', 'exchange_rate_applied', 'REAL');
    await ensureColumn('payment_submissions', 'converted_amount', 'REAL');
    await ensureColumn('payment_submissions', 'target_currency', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('payment_submissions', 'conversion_source', `TEXT NOT NULL DEFAULT ''`);

    await ensureColumn('official_receipts', 'currency_label_snapshot', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('official_receipts', 'exchange_rate_applied', 'REAL');
    await ensureColumn('official_receipts', 'converted_amount', 'REAL');
    await ensureColumn('official_receipts', 'target_currency', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('official_receipts', 'conversion_source', `TEXT NOT NULL DEFAULT ''`);

    await ensureColumn('school_expenses', 'currency_label_snapshot', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('school_expenses', 'exchange_rate_applied', 'REAL');
    await ensureColumn('school_expenses', 'converted_amount', 'REAL');
    await ensureColumn('school_expenses', 'target_currency', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('school_expenses', 'conversion_source', `TEXT NOT NULL DEFAULT ''`);

    await ensureColumn('staff_payroll_records', 'currency_label_snapshot', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('staff_payroll_records', 'exchange_rate_applied', 'REAL');
    await ensureColumn('staff_payroll_records', 'converted_amount', 'REAL');
    await ensureColumn('staff_payroll_records', 'target_currency', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('staff_payroll_records', 'conversion_source', `TEXT NOT NULL DEFAULT ''`);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS platform_currencies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_fr TEXT NOT NULL,
        symbol TEXT NOT NULL,
        decimal_precision INTEGER NOT NULL DEFAULT 0,
        locale TEXT NOT NULL DEFAULT 'fr-CM',
        is_default INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 10,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS exchange_rates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
        base_currency TEXT NOT NULL,
        quote_currency TEXT NOT NULL,
        rate REAL NOT NULL,
        effective_date TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'PLATFORM_VERIFIED',
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_exchange_rates_pair ON exchange_rates(base_currency, quote_currency, effective_date);

      CREATE TABLE IF NOT EXISTS translation_overrides (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scope_key TEXT NOT NULL DEFAULT 'platform',
        school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
        locale TEXT NOT NULL,
        translation_key TEXT NOT NULL,
        value_text TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_translation_override_scope ON translation_overrides(scope_key, locale, translation_key);

      CREATE TABLE IF NOT EXISTS grading_scales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        name_en TEXT NOT NULL,
        name_fr TEXT NOT NULL DEFAULT '',
        education_system TEXT NOT NULL DEFAULT 'ALL',
        pathway_type TEXT NOT NULL DEFAULT 'ALL',
        max_score REAL NOT NULL DEFAULT 20,
        passing_score REAL NOT NULL DEFAULT 10,
        is_default INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_grading_scales_school ON grading_scales(school_id, is_default, is_active);

      CREATE TABLE IF NOT EXISTS grading_scale_bands (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scale_id INTEGER NOT NULL REFERENCES grading_scales(id) ON DELETE CASCADE,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        min_score REAL NOT NULL,
        max_score REAL NOT NULL,
        min_inclusive INTEGER NOT NULL DEFAULT 1,
        max_inclusive INTEGER NOT NULL DEFAULT 0,
        grade_letter TEXT NOT NULL,
        gpa_points REAL NOT NULL DEFAULT 0,
        remark_en TEXT NOT NULL,
        remark_fr TEXT NOT NULL,
        description_en TEXT NOT NULL DEFAULT '',
        description_fr TEXT NOT NULL DEFAULT '',
        is_passing INTEGER NOT NULL DEFAULT 1,
        color_hex TEXT NOT NULL DEFAULT '#15803D',
        sort_order INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS idx_grading_bands_scale ON grading_scale_bands(scale_id, sort_order);

      CREATE TABLE IF NOT EXISTS competency_remarks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        code TEXT NOT NULL,
        label_en TEXT NOT NULL,
        label_fr TEXT NOT NULL,
        description_en TEXT NOT NULL DEFAULT '',
        description_fr TEXT NOT NULL DEFAULT '',
        min_score REAL NOT NULL DEFAULT 0,
        max_score REAL NOT NULL DEFAULT 20,
        sort_order INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_competency_remarks_school_code ON competency_remarks(school_id, code);

      CREATE TABLE IF NOT EXISTS performance_level_descriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        level_key TEXT NOT NULL,
        title_en TEXT NOT NULL,
        title_fr TEXT NOT NULL,
        summary_en TEXT NOT NULL,
        summary_fr TEXT NOT NULL,
        min_score REAL NOT NULL DEFAULT 0,
        max_score REAL NOT NULL DEFAULT 20,
        sort_order INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_perf_levels_school_key ON performance_level_descriptions(school_id, level_key);

      CREATE TABLE IF NOT EXISTS teacher_comment_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        code TEXT NOT NULL,
        title_en TEXT NOT NULL,
        title_fr TEXT NOT NULL,
        description_en TEXT NOT NULL DEFAULT '',
        description_fr TEXT NOT NULL DEFAULT '',
        header_color TEXT NOT NULL DEFAULT '#1E3A8A',
        sort_order INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_comment_cats_school_code ON teacher_comment_categories(school_id, code);

      CREATE TABLE IF NOT EXISTS teacher_comment_bank (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES teacher_comment_categories(id) ON DELETE CASCADE,
        code TEXT NOT NULL,
        comment_en TEXT NOT NULL,
        comment_fr TEXT NOT NULL,
        tag TEXT NOT NULL DEFAULT '',
        min_score REAL,
        max_score REAL,
        is_positive INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_comment_bank_school_code ON teacher_comment_bank(school_id, code);

      CREATE TABLE IF NOT EXISTS report_card_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        template_code TEXT NOT NULL DEFAULT 'STANDARD_A4',
        header_style TEXT NOT NULL DEFAULT 'CAMEROON_TRICOLOR_BANNER',
        banner_color TEXT NOT NULL DEFAULT '#15803D',
        accent_color TEXT NOT NULL DEFAULT '#0F2942',
        ministry_name_en TEXT NOT NULL DEFAULT '',
        ministry_name_fr TEXT NOT NULL DEFAULT '',
        regional_delegation_en TEXT NOT NULL DEFAULT '',
        regional_delegation_fr TEXT NOT NULL DEFAULT '',
        divisional_delegation_en TEXT NOT NULL DEFAULT '',
        divisional_delegation_fr TEXT NOT NULL DEFAULT '',
        school_motto_en TEXT NOT NULL DEFAULT '',
        school_motto_fr TEXT NOT NULL DEFAULT '',
        page_order_json TEXT NOT NULL DEFAULT '["front_cover","academic_pages","grading_reference","comment_bank","back_cover"]',
        include_front_cover INTEGER NOT NULL DEFAULT 1,
        include_grading_reference INTEGER NOT NULL DEFAULT 1,
        include_comment_bank INTEGER NOT NULL DEFAULT 1,
        include_conduct_section INTEGER NOT NULL DEFAULT 1,
        include_back_cover INTEGER NOT NULL DEFAULT 1,
        back_cover_headline_en TEXT NOT NULL DEFAULT '',
        back_cover_headline_fr TEXT NOT NULL DEFAULT '',
        back_cover_body_en TEXT NOT NULL DEFAULT '',
        back_cover_body_fr TEXT NOT NULL DEFAULT '',
        back_cover_programmes_json TEXT NOT NULL DEFAULT '[]',
        footer_note_en TEXT NOT NULL DEFAULT '',
        footer_note_fr TEXT NOT NULL DEFAULT '',
        cover_layout_json TEXT NOT NULL DEFAULT '{}',
        version_number INTEGER NOT NULL DEFAULT 1,
        source_template_id INTEGER,
        is_default INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_rc_templates_school ON report_card_templates(school_id, is_default, is_active);

      CREATE TABLE IF NOT EXISTS student_conduct_evaluations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
        term TEXT NOT NULL,
        unjustified_absences INTEGER NOT NULL DEFAULT 0,
        justified_absences INTEGER NOT NULL DEFAULT 0,
        late_arrivals INTEGER NOT NULL DEFAULT 0,
        suspensions INTEGER NOT NULL DEFAULT 0,
        detention_hours REAL NOT NULL DEFAULT 0,
        conduct_rating TEXT NOT NULL DEFAULT 'GOOD',
        conduct_comment_en TEXT NOT NULL DEFAULT '',
        conduct_comment_fr TEXT NOT NULL DEFAULT '',
        class_teacher_comment TEXT NOT NULL DEFAULT '',
        principal_comment TEXT NOT NULL DEFAULT '',
        council_decision TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_student_conduct_term ON student_conduct_evaluations(school_id, student_id, academic_year_id, term);

      CREATE TABLE IF NOT EXISTS report_card_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        record_id INTEGER NOT NULL REFERENCES report_card_records(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        term TEXT NOT NULL,
        version_number INTEGER NOT NULL,
        workflow_status TEXT NOT NULL,
        amendment_reason TEXT NOT NULL DEFAULT '',
        verification_code TEXT NOT NULL DEFAULT '',
        snapshot_hash TEXT NOT NULL DEFAULT '',
        document_sha256 TEXT NOT NULL DEFAULT '',
        weighted_average REAL NOT NULL DEFAULT 0,
        total_coefficient REAL NOT NULL DEFAULT 0,
        language_mode TEXT NOT NULL DEFAULT 'bilingual',
        currency_code TEXT NOT NULL DEFAULT 'XAF',
        packet_json TEXT NOT NULL DEFAULT '{}',
        pdf_file_uuid TEXT NOT NULL DEFAULT '',
        pdf_stored_filename TEXT NOT NULL DEFAULT '',
        docx_file_uuid TEXT NOT NULL DEFAULT '',
        docx_stored_filename TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_report_card_version ON report_card_versions(record_id, version_number);

      CREATE TABLE IF NOT EXISTS report_card_template_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        template_id INTEGER NOT NULL REFERENCES report_card_templates(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        label TEXT NOT NULL DEFAULT '',
        template_snapshot_json TEXT NOT NULL DEFAULT '{}',
        cover_layout_json TEXT NOT NULL DEFAULT '{}',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_rc_template_version ON report_card_template_versions(template_id, version_number);

      CREATE TABLE IF NOT EXISTS report_card_grade_overrides (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        record_id INTEGER REFERENCES report_card_records(id) ON DELETE SET NULL,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
        term TEXT NOT NULL,
        field_name TEXT NOT NULL DEFAULT 'total_score',
        original_value REAL NOT NULL DEFAULT 0,
        new_value REAL NOT NULL DEFAULT 0,
        reason TEXT NOT NULL DEFAULT '',
        overridden_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_rc_grade_overrides_student ON report_card_grade_overrides(school_id, student_id, term);

      CREATE TABLE IF NOT EXISTS subscription_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subscription_id INTEGER NOT NULL REFERENCES school_subscriptions(id) ON DELETE CASCADE,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        recipient_email TEXT NOT NULL,
        interval_key TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT 'EMAIL',
        locale TEXT NOT NULL DEFAULT 'en',
        status TEXT NOT NULL DEFAULT 'PENDING',
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        next_retry_at TEXT,
        last_error TEXT NOT NULL DEFAULT '',
        email_log_id INTEGER,
        sent_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_sub_notif_dedup ON subscription_notifications(subscription_id, interval_key, channel);
      CREATE INDEX IF NOT EXISTS idx_sub_notif_status ON subscription_notifications(status, next_retry_at);

      CREATE TABLE IF NOT EXISTS developer_applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        developer_id INTEGER NOT NULL REFERENCES developer_accounts(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        website_url TEXT NOT NULL DEFAULT '',
        callback_url TEXT NOT NULL DEFAULT '',
        environment TEXT NOT NULL DEFAULT 'live',
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_dev_apps_dev_slug ON developer_applications(developer_id, slug);

      CREATE TABLE IF NOT EXISTS developer_api_products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name_en TEXT NOT NULL,
        name_fr TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'CORE',
        description_en TEXT NOT NULL DEFAULT '',
        description_fr TEXT NOT NULL DEFAULT '',
        required_scope TEXT NOT NULL,
        endpoints_json TEXT NOT NULL DEFAULT '[]',
        is_active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 10
      );

      CREATE TABLE IF NOT EXISTS developer_webhooks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        developer_id INTEGER NOT NULL REFERENCES developer_accounts(id) ON DELETE CASCADE,
        application_id INTEGER REFERENCES developer_applications(id) ON DELETE SET NULL,
        api_key_id INTEGER REFERENCES developer_api_keys(id) ON DELETE SET NULL,
        url TEXT NOT NULL,
        signing_secret_encrypted TEXT NOT NULL DEFAULT '',
        secret_prefix TEXT NOT NULL DEFAULT '',
        events_json TEXT NOT NULL DEFAULT '["*"]',
        description TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        last_status_code INTEGER,
        last_delivery_at TEXT,
        failure_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_dev_webhooks_dev ON developer_webhooks(developer_id, is_active);

      CREATE TABLE IF NOT EXISTS developer_webhook_deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        webhook_id INTEGER NOT NULL REFERENCES developer_webhooks(id) ON DELETE CASCADE,
        developer_id INTEGER NOT NULL REFERENCES developer_accounts(id) ON DELETE CASCADE,
        event_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        signature_header TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'PENDING',
        http_status INTEGER,
        response_body TEXT NOT NULL DEFAULT '',
        attempt_count INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        next_retry_at TEXT,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        error_message TEXT NOT NULL DEFAULT '',
        delivered_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_dev_webhook_deliv_wh ON developer_webhook_deliveries(webhook_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_dev_webhook_deliv_retry ON developer_webhook_deliveries(status, next_retry_at);
    `);

    await ensureColumn('report_card_templates', 'cover_layout_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('report_card_templates', 'version_number', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('report_card_templates', 'source_template_id', 'INTEGER');
    await ensureColumn('report_card_versions', 'docx_file_uuid', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_versions', 'docx_stored_filename', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_template_versions', 'label', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('report_card_template_versions', 'template_snapshot_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('report_card_template_versions', 'cover_layout_json', `TEXT NOT NULL DEFAULT '{}'`);

    // Migration 012: Multi-portal auth, Super Admin allowlist, parent verification & platform initialization gates
    await ensureColumn('schools', 'institution_initialized', 'INTEGER NOT NULL DEFAULT 1');
    await ensureColumn('users', 'username', `TEXT DEFAULT ''`);
    await ensureColumn('users', 'email_verified', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('users', 'last_login_at', 'TEXT');
    await ensureColumn('users', 'invited_at', 'TEXT');
    await ensureColumn('parents', 'verification_status', `TEXT NOT NULL DEFAULT 'PENDING'`);
    await ensureColumn('parents', 'verified_by', 'INTEGER');
    await ensureColumn('parents', 'verified_at', 'TEXT');
    await ensureColumn('portal_configurations', 'route_slug', `TEXT NOT NULL DEFAULT ''`);
    await ensureColumn('portal_configurations', 'portal_branding_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('portal_configurations', 'login_policy_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('saas_platform_settings', 'platform_initialized', 'INTEGER NOT NULL DEFAULT 0');
    await ensureColumn('saas_platform_settings', 'platform_initialized_at', 'TEXT');
    await ensureColumn('saas_platform_settings', 'platform_initialized_by', 'INTEGER');
    await ensureColumn('saas_platform_settings', 'auth_portal_settings_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('saas_platform_settings', 'registration_settings_json', `TEXT NOT NULL DEFAULT '{}'`);
    await ensureColumn('saas_platform_settings', 'email_templates_json', `TEXT NOT NULL DEFAULT '{}'`);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS super_admin_allowlist (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        email_verified INTEGER NOT NULL DEFAULT 0,
        verification_token_hash TEXT DEFAULT '',
        verification_expires_at TEXT,
        last_login_at TEXT,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_super_admin_allowlist_active ON super_admin_allowlist(is_active, email_verified);

      CREATE TABLE IF NOT EXISTS parent_student_link_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
        student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
        student_reg_no TEXT NOT NULL DEFAULT '',
        student_name_hint TEXT NOT NULL DEFAULT '',
        relationship TEXT NOT NULL DEFAULT 'PARENT',
        status TEXT NOT NULL DEFAULT 'PENDING',
        review_note TEXT NOT NULL DEFAULT '',
        reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_parent_link_req_school ON parent_student_link_requests(school_id, status);
      CREATE INDEX IF NOT EXISTS idx_parent_link_req_parent ON parent_student_link_requests(parent_id, status);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_nonempty ON users(LOWER(username)) WHERE username IS NOT NULL AND username != '';
    `);
  }

  // Seed default SaaS subscription plans ONLY when catalog is empty (works identically on Neon PostgreSQL & SQLite)
  const planCountRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM saas_subscription_plans`).get<{ cnt: number }>();
  const planCount = Number(planCountRow?.cnt ?? 0);
  if (planCount === 0) {
    const insertPlanSql = `INSERT INTO saas_subscription_plans (
        code, name_en, name_fr, description_en, description_fr, billing_period, duration_days,
        price, currency, max_students, max_staff, storage_limit_mb, allowed_modules_json,
        features_json, trial_enabled, trial_days, grace_period_days, expired_mode,
        allow_upgrade, allow_downgrade, is_featured, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await db.prepare(insertPlanSql).run(
      'STARTER',
      'Starter Campus',
      'Forfait Démarrage',
      'Essential online admissions, fee invoices, Mobile Money proof verification, and official PDF receipts for growing schools.',
      'Inscriptions en ligne, facturation des frais, vérification Mobile Money et reçus PDF officiels.',
      'ANNUAL',
      365,
      120000,
      'XAF',
      350,
      35,
      1024,
      JSON.stringify({ library: false, resources: true, transport: false, boarding: false, messaging: true, timetable: true, hr_attendance: true }),
      JSON.stringify([
        'Up to 350 active students & 35 staff',
        'Online Admissions + Document Uploads',
        'MTN MoMo & Orange Money Verification',
        'Official A4 QR-Verified PDF Receipts',
        'Bilingual English & French Portals',
      ]),
      0,
      0,
      7,
      'READ_ONLY',
      1,
      0,
      0,
      1,
      1
    );
    await db.prepare(insertPlanSql).run(
      'STANDARD_BILINGUAL',
      'Standard Bilingual',
      'Standard Bilingue',
      'Complete Anglophone & Francophone General + Technical education management, report card scanner, HR, and parent/student portals.',
      'Gestion complète bilingue général & technique, scanner de bulletins, RH et portails parents/élèves.',
      'ANNUAL',
      365,
      250000,
      'XAF',
      1200,
      120,
      5120,
      JSON.stringify({ library: true, resources: true, transport: true, boarding: true, messaging: true, timetable: true, hr_attendance: true }),
      JSON.stringify([
        'Up to 1,200 students & 120 staff',
        'Anglophone & Francophone General + Technical Trades',
        'Anti-Fraud Report Card Scanner & OCR',
        'Installments, Fee Adjustments & Automated Reminders',
        'Student Portal, Timetable, Attendance & Library',
      ]),
      1,
      14,
      10,
      'READ_ONLY',
      1,
      1,
      1,
      1,
      2
    );
    await db.prepare(insertPlanSql).run(
      'ENTERPRISE',
      'Enterprise Multi-Campus',
      'Entreprise Multi-Campus',
      'High-capacity institutional plan with expanded student/staff quotas, full campus operations modules, and custom branding.',
      'Forfait institutionnel haute capacité avec tous les modules campus, image de marque personnalisée et support prioritaire.',
      'ANNUAL',
      365,
      480000,
      'XAF',
      5000,
      400,
      20480,
      JSON.stringify({ library: true, resources: true, transport: true, boarding: true, messaging: true, timetable: true, hr_attendance: true }),
      JSON.stringify([
        'Up to 5,000 students & 400 staff',
        '20 GB private document & receipt vault',
        'Transport, Boarding, HR & Campus Messaging',
        'Digital Admin Signatures & White-Label Microsite',
        'Dedicated Billing & Priority Support',
      ]),
      0,
      0,
      14,
      'READ_ONLY',
      0,
      1,
      0,
      1,
      3
    );
  }

  // Ensure singleton SaaS platform settings & infrastructure settings rows exist
  await db.prepare(`INSERT OR IGNORE INTO saas_platform_settings (id) VALUES (1)`).run();
  await db.prepare(`INSERT OR IGNORE INTO infrastructure_settings (id) VALUES (1)`).run();
  const settingsRow = (await db
    .prepare(
      `SELECT features_json, faqs_json, hero_headline_en, hero_subheadline_en, overview_body_en,
              about_content_en, privacy_policy_en, terms_content_en, payment_policy_en
       FROM saas_platform_settings WHERE id = 1`
    )
    .get()) as {
    features_json: string;
    faqs_json: string;
    hero_headline_en: string;
    hero_subheadline_en: string;
    overview_body_en: string;
    about_content_en: string;
    privacy_policy_en: string;
    terms_content_en: string;
    payment_policy_en: string;
  };

  const defaultFaqs = [
    {
      q_en: 'How long does school activation take after Mobile Money payment?',
      q_fr: 'Combien de temps prend l’activation après le paiement Mobile Money ?',
      a_en: 'Once your school uploads its MTN MoMo or Orange Money transaction reference ID and screenshot inside Step 4 of the onboarding tracker, a Platform Super Administrator compares the transfer against the receiving wallet statement and activates your school workspace—typically within the same business day.',
      a_fr: 'Dès le dépôt de votre référence et capture MTN MoMo ou Orange Money à l’étape 4, un Super Administrateur vérifie l’encaissement réel et active votre espace établissement, généralement le jour même.',
    },
    {
      q_en: 'Can parents pay school fees in tranches or installments?',
      q_fr: 'Les parents peuvent-ils régler les frais de scolarité par tranches ?',
      a_en: 'Yes. Each school sets its own installment policy per academic year—such as a 30% initial tranche at registration followed by second and third term deadlines—with automated due reminders and clear remaining balance tracking.',
      a_fr: 'Oui. Chaque école définit ses propres tranches (par exemple 30 % à l’inscription puis deux échéances) avec rappels automatisés et calcul clair du solde restant.',
    },
    {
      q_en: 'Why does the bursar verify Mobile Money proofs manually instead of crediting immediately?',
      q_fr: 'Pourquoi l’économe vérifie-t-il manuellement les captures Mobile Money ?',
      a_en: 'Manual confirmation stops edited SMS screenshots and wrong-number transfers from ever creating fake receipts. Pending proofs stay marked as PENDING until the bursar confirms the money actually landed in the school account.',
      a_fr: 'Le contrôle manuel empêche les fausses captures SMS ou erreurs de numéro de générer un reçu valable. Le solde reste inchangé tant que l’économe n’a pas vérifié le virement.',
    },
    {
      q_en: 'How does the system handle both Anglophone and Francophone classes?',
      q_fr: 'Comment le système gère-t-il les sections anglophone et francophone ?',
      a_en: 'Schools can run General and Technical streams side by side: Nursery through GCE O/L and A/L or Technical Years 1–7, alongside Maternelle, Primary SIL–CM2, 6ème–Terminale, CAP, Probatoire, and Baccalauréat with custom subject coefficients.',
      a_fr: 'Un même établissement peut activer enseignement général et technique : Nursery à GCE A/L, Technical Years 1–7, Maternelle à Terminale, CAP, Probatoire et Baccalauréat avec coefficients personnalisés.',
    },
    {
      q_en: 'Is student and financial data separated between schools?',
      q_fr: 'Les données sont-elles strictement isolées entre les écoles ?',
      a_en: 'Strictly. Every database query, private document upload, student record, receipt ledger, and staff login is locked to its school tenant, and every confirmation or reversal writes an immutable audit log entry.',
      a_fr: 'Absolument. Chaque requête, pièce jointe privée, dossier élève, journal financier et accès personnel est cloisonné par établissement avec traçabilité complète.',
    },
    {
      q_en: 'How can an employer, parent, or inspector verify a receipt or report card?',
      q_fr: 'Comment vérifier l’authenticité d’un reçu ou d’un bulletin ?',
      a_en: 'Every confirmed A4 PDF receipt (KRRV-...) and published term report card (KRR-RC-...) carries a unique code and scannable QR link. Anyone can check authenticity and tamper status on the public Verify page without logging in.',
      a_fr: 'Chaque reçu confirmé (KRRV-...) et bulletin officiel (KRR-RC-...) comporte un code unique et un QR code vérifiables librement sur la page publique de vérification.',
    },
    {
      q_en: 'Can parents track multiple children from one account?',
      q_fr: 'Un parent peut-il suivre plusieurs enfants depuis un seul compte ?',
      a_en: 'Yes. One parent login lists all children enrolled at the school, showing individual attendance summaries, fee installments, published report cards, and excused leave requests.',
      a_fr: 'Oui. Un seul compte parent regroupe tous les enfants inscrits dans l’établissement avec leurs présences, échéances, bulletins et demandes d’absence.',
    },
    {
      q_en: 'What happens to our records if our school subscription expires?',
      q_fr: 'Que deviennent nos archives en cas d’expiration de l’abonnement ?',
      a_en: 'Nothing is deleted. After the configured grace period ends, the school switches to read-only protection so existing ledgers, receipts, and report cards remain viewable until renewal proof is approved.',
      a_fr: 'Aucune donnée n’est supprimée. Après la période de grâce, l’établissement passe en lecture seule jusqu’à validation de la preuve de renouvellement.',
    },
  ];

  if (!settingsRow.features_json || settingsRow.features_json === '[]') {
    await db.prepare(
      `UPDATE saas_platform_settings SET
        features_json = ?,
        benefits_json = ?,
        onboarding_steps_json = ?,
        faqs_json = ?
       WHERE id = 1`
    ).run(
      JSON.stringify([
        {
          title_en: 'Online Admissions & Document Vault',
          title_fr: 'Admissions en ligne & coffre documentaire',
          desc_en: 'Parents submit child applications from home, upload birth certificates and prior report cards, and follow approval status without lining up at the gate.',
          desc_fr: 'Les parents déposent les dossiers d’inscription à distance, joignent acte de naissance et dernier bulletin et suivent la décision en ligne.',
        },
        {
          title_en: 'Bilingual General & Technical Academics',
          title_fr: 'Pédagogie Anglophone, Francophone & Technique',
          desc_en: 'Run Nursery, Primary, Form 1–Upper Sixth, 6ème–Terminale, and industrial or commercial technical trades with weighted subject coefficients.',
          desc_fr: 'Gérez maternelle, primaire, Form 1–Upper Sixth, 6ème–Terminale et spécialités techniques avec calcul pondéré par coefficients.',
        },
        {
          title_en: 'Verified Mobile Money Bursary',
          title_fr: 'Économat Mobile Money vérifié',
          desc_en: 'Configure registration fees and multi-tranche installments. Parents pay directly to the school MTN MoMo or Orange Money number and upload proof for bursar confirmation.',
          desc_fr: 'Paramétrez inscription et tranches de scolarité. Les preuves MTN MoMo et Orange Money sont contrôlées par l’économe avant mise à jour du solde.',
        },
        {
          title_en: 'QR-Verified Official PDF Receipts',
          title_fr: 'Reçus PDF officiels avec QR code',
          desc_en: 'Confirmed payments issue numbered bilingual A4 PDF receipts carrying the school crest, digital administrator signature, and instant QR check.',
          desc_fr: 'Chaque validation génère un reçu PDF A4 bilingue numéroté avec en-tête de l’école, signature numérique et code QR vérifiable.',
        },
        {
          title_en: 'Anti-Fraud Report Card Verification',
          title_fr: 'Contrôle anti-fraude des bulletins',
          desc_en: 'Published term report cards store cryptographic snapshot hashes and arithmetic totals so altered grades or forged averages are flagged immediately.',
          desc_fr: 'Les bulletins publiés intègrent une empreinte cryptographique et une vérification arithmétique détectant toute falsification de moyenne.',
        },
        {
          title_en: 'Role-Isolated Campus Workspaces',
          title_fr: 'Espaces cloisonnés par rôle',
          desc_en: 'Separate permissions for Principals, Bursars, Teachers, Admissions Officers, Librarians, Parents, and Students under one school tenant.',
          desc_fr: 'Droits distincts pour Direction, Économat, Enseignants, Secrétariat, Parents et Élèves dans un environnement strictement cloisonné.',
        },
      ]),
      JSON.stringify([
        {
          role_en: 'School Proprietors & Principals',
          role_fr: 'Promoteurs & Direction',
          points_en: ['Complete multi-campus tenant isolation', 'Configurable classes, trades, and fee schedules', 'Real-time collection totals & immutable audit logs'],
          points_fr: ['Cloisonnement strict par établissement', 'Classes, filières et grilles tarifaires configurables', 'Encaissements en temps réel et piste d’audit complète'],
        },
        {
          role_en: 'Bursars & Accountants',
          role_fr: 'Économes & Comptables',
          points_en: ['Zero unverified balance deductions', 'Side-by-side MoMo/OM reference and screenshot review', 'Automated payment reminders before tranche deadlines'],
          points_fr: ['Aucune diminution de solde sans confirmation', 'Contrôle visuel des références et captures MoMo/OM', 'Rappels automatisés avant les échéances de tranches'],
        },
        {
          role_en: 'Teachers & Staff',
          role_fr: 'Enseignants & Personnel',
          points_en: ['Structured mark entry (CA, tests, practicals, exams)', 'Daily class attendance & timetable lookup', 'Automatic weighted average ranking and report cards'],
          points_fr: ['Saisie structurée (CC, devoirs, TP, examens)', 'Présences quotidiennes et emplois du temps', 'Calcul automatique des moyennes, rangs et bulletins'],
        },
        {
          role_en: 'Parents & Students',
          role_fr: 'Parents & Élèves',
          points_en: ['No morning queues just to submit slips or collect receipts', 'Download official A4 PDF receipts and report cards anytime', 'Track attendance, timetables, and excused leave requests'],
          points_fr: ['Fini les files d’attente pour déposer un bordereau', 'Téléchargement permanent des reçus PDF et bulletins', 'Suivi des présences, emplois du temps et absences'],
        },
      ]),
      JSON.stringify([
        { step: '01', title_en: 'Choose Subscription Plan', title_fr: 'Choisir un forfait', desc_en: 'Pick Starter, Standard Bilingual, or Enterprise based on student enrollment capacity and campus modules.', desc_fr: 'Sélectionnez le forfait adapté à vos effectifs et modules.' },
        { step: '02', title_en: 'Submit School Application', title_fr: 'Déposer la demande', desc_en: 'Enter official school details, country/currency, and your primary School Administrator login.', desc_fr: 'Renseignez les coordonnées officielles de l’école et le compte administrateur.' },
        { step: '03', title_en: 'View MoMo / OM Instructions', title_fr: 'Consulter les numéros MoMo / OM', desc_en: 'Copy the active KRR GLOBAL MTN MoMo or Orange Money number and exact subscription fee.', desc_fr: 'Relevez les numéros officiels MTN MoMo ou Orange Money de la plateforme.' },
        { step: '04', title_en: 'Upload Payment Proof', title_fr: 'Joindre la preuve de paiement', desc_en: 'Submit transaction reference ID, payment date, sender number, and confirmation screenshot or PDF.', desc_fr: 'Saisissez la référence opérateur et téléversez la capture justificative.' },
        { step: '05', title_en: 'Super Admin Verification', title_fr: 'Vérification Super Admin', desc_en: 'A billing administrator checks the transfer on the receiving wallet—no blind auto-activation.', desc_fr: 'Un administrateur vérifie la réception réelle des fonds avant activation.' },
        { step: '06', title_en: 'Tenant Provisioning', title_fr: 'Activation de l’espace', desc_en: 'Once confirmed, your isolated school tenant, class catalog, and administrator access unlock together.', desc_fr: 'Votre espace école, vos niveaux et votre accès administrateur sont activés simultanément.' },
        { step: '07', title_en: 'Configure & Invite Families', title_fr: 'Paramétrer & ouvrir aux familles', desc_en: 'Sign in to publish your fee schedule, assign teachers, and open parent admissions.', desc_fr: 'Publiez votre grille tarifaire, affectez les enseignants et ouvrez les inscriptions.' },
      ]),
      JSON.stringify(defaultFaqs)
    );
  }

  // Non-destructive content refresh: upgrade ONLY unmodified legacy placeholder strings (never overwrite custom admin copy)
  const legacyUpgrades: Array<[string, string, string]> = [
    [
      'hero_subheadline_en',
      'Empower your institution with online child registration, Anglophone & Francophone academic management, transparent tuition tracking, MTN MoMo & Orange Money verification, and QR-secured official PDF receipts.',
      'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 PDF receipts from home.',
    ],
    [
      'overview_body_en',
      'KRR GLOBAL unifies school administration, parent engagement, bursary accountability, and student records in one secure multi-tenant cloud workspace.',
      'Across Cameroon and Central Africa, school offices spend September and January sorting paper admission files, handwritten receipt books, and disputed Mobile Money transfers. KRR GLOBAL replaces stacked spreadsheets and carbon-copy pads with separate, audit-logged workspaces for each school so admissions officers, teachers, bursars, parents, and students work from one verified record.',
    ],
    [
      'about_content_en',
      'KRR GLOBAL is an enterprise multi-tenant school management SaaS platform engineered to eliminate queues, manual receipt fraud, and fragmented academic tracking.',
      'KRR GLOBAL was designed directly around the daily realities of Anglophone and Francophone schools in Cameroon and neighboring countries. During peak back-to-school weeks, parents queue outside bursary windows just to confirm whether a bank slip or Mobile Money transfer arrived, while principals struggle to reconcile handwritten class lists with actual paid enrollment.\n\nOur platform gives each accredited school its own isolated tenant portal. Proprietors and principals configure exact academic levels—from Nursery and Primary through GCE O/L & A/L, BEPC, Probatoire, Baccalauréat, and technical CAP trades—alongside class-specific tuition schedules and 3-tranche installment plans.\n\nFinancial integrity is built into every workflow: no student balance or school subscription changes until a human bursar or Super Administrator inspects the Mobile Money transaction ID and proof screenshot, after which an immutable ledger entry and QR-verifiable A4 receipt or report card are generated.',
    ],
    [
      'privacy_policy_en',
      'KRR GLOBAL processes school, parent, student, and payment verification records strictly for authorized educational administration. Payment proofs and school documents are stored in access-controlled private storage and never sold or publicly indexed.',
      '1. Purpose of Collection: KRR GLOBAL collects only the personal, academic, and payment verification records required to run authorized school admissions, student evaluations, tuition billing, and official document verification.\n\n2. Tenant Isolation & Private File Vault: Student birth certificates, prior report cards, digital administrator signatures, and Mobile Money proof screenshots are stored in private server directories outside public web folders. Files are served exclusively through authenticated permission checks scoped to the owning school or parent.\n\n3. Public Verification Boundaries: Public receipt and report card verification lookups expose only the minimum confirmation fields (school name, student name/matricule, confirmed amount or weighted average, and document status) needed to prove authenticity and detect tampering.\n\n4. Data Custody & Inquiries: KRR GLOBAL never sells student, parent, or staff records to third-party brokers. Schools retain full administrative custody over their enrolled rosters and may request account updates or export archives via our support desk.',
    ],
    [
      'terms_content_en',
      'School subscriptions are provisioned per approved institution under the selected plan limits and billing duration. Accounts remain pending until payment verification is confirmed by a Platform Super Administrator.',
      '1. Institutional Subscriptions: School workspaces are provisioned per institution under the student, staff, and storage limits of the chosen plan. Submission of an application starts a review workflow; accounts move to ACTIVE status only after a Platform Super Administrator verifies payment proof.\n\n2. Grace Period & Expiry Handling: When an annual subscription reaches its end date, the school enters a configured grace period before switching to read-only protection so existing academic and financial history remains readable while renewal is processed.\n\n3. Acceptable Use & Role Accountability: School owners and principals are responsible for assigning accurate bursar, teacher, and admissions permissions within their campus. All receipt confirmations, fee adjustments, reversals, and report card publications are stamped with actor user IDs and timestamps.\n\n4. Parent & Student Accounts: Parents are responsible for keeping login credentials confidential and verifying the official school Mobile Money number inside their portal before sending funds.',
    ],
    [
      'payment_policy_en',
      'All SaaS school subscription payments via MTN MoMo or Orange Money require valid transaction references and verifiable proof uploads. Rejected submissions include documented reasons so schools may resubmit corrected evidence.',
      '1. Manual Verification Standard: All school subscription payments and student tuition remittances via MTN Mobile Money or Orange Money require both an operator transaction reference ID and an uploaded confirmation screenshot or statement slip.\n\n2. Pending vs. Confirmed Balances: Pending proof submissions never reduce a student balance or extend a school subscription. Only an explicit confirmation by an authorized Bursar or Platform Super Administrator updates financial totals and issues an official numbered receipt.\n\n3. Corrections, Refunds & Reversals: Confirmed receipts are never silently deleted. Any overpayment adjustment or erroneous confirmation is recorded through an audited reversal or credit adjustment entry.\n\n4. Rejected & Flagged Submissions: When a transfer cannot be matched on the receiving wallet statement, the reviewer records an explicit reason so the payer may submit clearer evidence or recover misdirected funds with their telecom operator.',
    ],
  ];
  for (const [col, legacyVal, upgradedVal] of legacyUpgrades) {
    const current = String((settingsRow as Record<string, unknown>)[col] ?? '');
    if (!current || current === legacyVal) {
      await db.prepare(`UPDATE saas_platform_settings SET ${col} = ? WHERE id = 1`).run(upgradedVal);
    }
  }
  try {
    const parsedFaqs = JSON.parse(settingsRow.faqs_json || '[]');
    if (Array.isArray(parsedFaqs) && parsedFaqs.length <= 4) {
      const hasFirstDefault = parsedFaqs.length === 0 || parsedFaqs[0]?.q_en === defaultFaqs[0].q_en;
      if (hasFirstDefault) {
        await db.prepare(`UPDATE saas_platform_settings SET faqs_json = ? WHERE id = 1`).run(JSON.stringify(defaultFaqs));
      }
    }
  } catch {
    // preserve custom FAQ payload if non-standard
  }

  // Seed default Developer API plans when catalog is empty
  const devPlansCountRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM developer_api_plans`).get<{ cnt: number }>();
  if (Number(devPlansCountRow?.cnt ?? 0) === 0) {
    const insDevPlanSql = `INSERT INTO developer_api_plans (
        code, name_en, name_fr, description_en, description_fr, billing_period, duration_days,
        price, currency, monthly_request_quota, rate_limit_per_minute, max_api_keys,
        allowed_scopes_json, features_json, is_featured, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`;
    await db.prepare(insDevPlanSql).run(
      'DEV_STARTER',
      'Starter Integrator API',
      'API Intégrateur Débutant',
      'Ideal for school websites, WordPress portals, and anti-fraud document verification widgets.',
      'Idéal pour les sites scolaires, portails WordPress et vérificateurs de reçus et bulletins.',
      'MONTHLY',
      30,
      15000,
      'XAF',
      25000,
      60,
      2,
      JSON.stringify(['usage:read', 'schools:read', 'academics:read', 'verify:read']),
      JSON.stringify([
        '25,000 API requests / month',
        '60 requests / minute rate limit',
        'Up to 2 scoped live API keys',
        'Public school catalog, classes/trades & QR receipt/report card verification',
      ]),
      0,
      1
    );
    await db.prepare(insDevPlanSql).run(
      'DEV_PRO',
      'Growth EdTech API',
      'API EdTech Croissance',
      'Built for third-party mobile apps, admissions portals, and tuition reconciliation dashboards.',
      'Conçu pour les applications mobiles tierces, portails d’admission et intégrations comptables.',
      'MONTHLY',
      30,
      45000,
      'XAF',
      250000,
      300,
      5,
      JSON.stringify(['usage:read', 'schools:read', 'academics:read', 'fees:read', 'verify:read', 'admissions:write']),
      JSON.stringify([
        '250,000 API requests / month',
        '300 requests / minute rate limit',
        'Up to 5 scoped live API keys + IP allowlisting',
        'Programmatic online admissions submission & published fee schedule sync',
      ]),
      1,
      2
    );
    await db.prepare(insDevPlanSql).run(
      'DEV_ENTERPRISE',
      'Enterprise Partner Suite',
      'Suite Partenaire Entreprise',
      'Full annual commercial license for national school networks, fintechs, and SaaS integrators.',
      'Licence commerciale annuelle complète pour réseaux scolaires, fintechs et éditeurs SaaS.',
      'ANNUAL',
      365,
      350000,
      'XAF',
      2000000,
      1200,
      20,
      JSON.stringify(['usage:read', 'schools:read', 'academics:read', 'fees:read', 'verify:read', 'admissions:write']),
      JSON.stringify([
        '2,000,000 API requests / month',
        '1,200 requests / minute burst limit',
        'Up to 20 API keys + OpenAPI 3.1 schema access',
        'Multi-school tenant access & priority engineering support',
      ]),
      0,
      3
    );
  }

  // Non-destructive migration version ledger
  const recMigSql = `INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?)`;
  await db.prepare(recMigSql).run(
    '001_core_multi_tenant_schema',
    'Core schools, users, admissions, invoices, installments, Mobile Money verification, receipts, and reminders'
  );
  await db.prepare(recMigSql).run(
    '002_expanded_academics_fees_branding_scanner',
    'Bilingual Anglophone/Francophone pathways, trades, streams, curriculum, fee snapshots, signatures, branding, public CMS, and anti-fraud report card scanner'
  );
  await db.prepare(recMigSql).run(
    '003_operations_hr_portal_modules',
    'Password reset tokens, HR departments/staff/attendance, leave requests, timetable, events, discipline, messaging, student portal user linkage, and configurable campus modules'
  );
  await db.prepare(recMigSql).run(
    '004_saas_subscriptions_onboarding',
    'SaaS subscription plan catalog, singleton platform/SEO/payment configuration, 7-step school onboarding applications, manual Mobile Money proof verification, subscription history, and tenant limit enforcement'
  );
  await db.prepare(recMigSql).run(
    '005_teacher_management_assessments',
    'Teacher provisioning extensions, multi-component student assessments, marks draft/submission/review workflow, and digital report card metadata'
  );
  await db.prepare(recMigSql).run(
    '006_commercial_developer_api',
    'Commercial developer API plans, developer accounts, purchase orders, scoped API keys, and request usage telemetry'
  );
  await db.prepare(recMigSql).run(
    '007_contact_inquiries_and_portability',
    'Persistent public contact and support inquiries ledger with Super Admin inbox workflow'
  );
  await db.prepare(recMigSql).run(
    '008_cloud_neon_drizzle_supabase_infrastructure',
    'Neon PostgreSQL Drizzle ORM schema, Supabase/Cloudinary unified file storage metadata, infrastructure control centre settings, backup ledger, login history, error tracking, and audit logs'
  );
  await db.prepare(recMigSql).run(
    '009_smis_enterprise_rbac_portals',
    'Dynamic RBAC roles/permissions, duty posts & reporting hierarchy, configurable duty portals, user provisioning, expenses, restricted payroll, inventory & procurement, campus security, secretary & verifiable certificates, welfare, student lifecycle, parent meetings, and centralized audit logs'
  );
  // Seed Developer API Products catalog when empty
  const devProductsCountRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM developer_api_products`).get<{ cnt: number }>();
  if (Number(devProductsCountRow?.cnt ?? 0) === 0) {
    const insProdSql = `INSERT INTO developer_api_products (
      code, name_en, name_fr, category, description_en, description_fr, required_scope, endpoints_json, is_active, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`;
    await db.prepare(insProdSql).run(
      'PROD_SCHOOLS_DIRECTORY',
      'Tenant Directory & Profile API',
      'API Annuaire des Établissements',
      'DIRECTORY',
      'Read public school metadata, supported academic systems, contact details, and tenant status.',
      'Consulter les établissements actifs, systèmes éducatifs et coordonnées officielles.',
      'schools:read',
      JSON.stringify(['GET /api/v1/schools']),
      1
    );
    await db.prepare(insProdSql).run(
      'PROD_ACADEMIC_STRUCTURE',
      'Academic Pathways, Trades & Classes API',
      'API Filières, Métiers & Classes',
      'ACADEMICS',
      'Retrieve Anglophone & Francophone classes, streams, technical CAP trades, and published fee schedules.',
      'Récupérer les classes, filières, spécialités techniques et grilles de frais scolaires.',
      'academics:read',
      JSON.stringify(['GET /api/v1/schools/{slug}/classes', 'GET /api/v1/schools/{slug}/fee-schedules']),
      2
    );
    await db.prepare(insProdSql).run(
      'PROD_GRADING_SCALES',
      'Bilingual Grading Scales & CBC Grid API',
      'API Barèmes & Compétences CBC',
      'ACADEMICS',
      'Access institutional grading bands, GPA conversions, bilingual mentions, and competency grids.',
      'Accéder aux barèmes bilingues, mentions et grilles de compétences CBC.',
      'academics:read',
      JSON.stringify(['GET /api/v1/schools/{slug}/grading-scales']),
      3
    );
    await db.prepare(insProdSql).run(
      'PROD_DOCUMENT_VERIFICATION',
      'QR Receipt & Report Card Verification API',
      'API Vérification Reçus & Bulletins',
      'VERIFICATION',
      'Cryptographic anti-fraud verification for official tuition receipts and digital report cards.',
      'Authentification cryptographique des reçus officiels et bulletins scolaires.',
      'verify:read',
      JSON.stringify(['GET /api/v1/verify/{code}']),
      4
    );
    await db.prepare(insProdSql).run(
      'PROD_ONLINE_ADMISSIONS',
      'Programmatic Student Admissions API',
      'API Inscriptions & Admissions en Ligne',
      'ADMISSIONS',
      'Submit structured bilingual online student admission applications into an accredited school.',
      'Soumettre des dossiers d’admission d’élèves par voie programmatique.',
      'admissions:write',
      JSON.stringify(['POST /api/v1/admissions']),
      5
    );
  }

  await db.prepare(recMigSql).run(
    '010_report_card_i18n_currency',
    'Multi-page configurable digital report card templates, non-overlapping grading scales, competency remarks, bilingual comment bank, report card versioning/approval workflow, verified FX exchange rates, platform currencies, and persistent translation overrides'
  );
  await db.prepare(recMigSql).run(
    '011_report_card_docx_cover_subs_webhooks',
    'A4 Word (.docx) export, visual resizable Front/Back Cover designer with template versions, authorized grade override audit log, automated subscription expiry alerts, commercial developer applications, environment-scoped API keys, grading-scales API product, and HMAC-signed webhooks'
  );
  await db.prepare(recMigSql).run(
    '012_multi_portal_auth_rbac',
    'Database-persisted Super Admin allowlist, platform/institution initialization gates, username & email login, dedicated portal route slugs, welfare portal, and parent-student link verification requests'
  );

  // Seed official Super Admin email allowlist idempotently (tracked once via schema_migrations so later admin removals persist)
  const { DEFAULT_SUPER_ADMIN_ALLOWLIST_ENTRIES, refreshSuperAdminAllowlistCache } = await import('./security.ts');
  const allowlistCountRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM super_admin_allowlist`).get<{ cnt: number }>();
  const seededV2 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('013_super_admin_allowlist_seed_v2');
  if (Number(allowlistCountRow?.cnt ?? 0) === 0 || !seededV2) {
    for (const entry of DEFAULT_SUPER_ADMIN_ALLOWLIST_ENTRIES) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO super_admin_allowlist (email, full_name, is_active, email_verified)
           VALUES (?, ?, 1, 1)`
        )
        .run(entry.email, entry.fullName);
      await db
        .prepare(
          `UPDATE super_admin_allowlist
           SET full_name = ?, updated_at = datetime('now')
           WHERE LOWER(email) = ? AND (full_name IS NULL OR full_name = '' OR full_name = 'Authorized Platform Super Administrator')`
        )
        .run(entry.fullName, entry.email.toLowerCase());
    }
    await db.prepare(recMigSql).run(
      '013_super_admin_allowlist_seed_v2',
      'Seed updated official Super Admin allowlist emails (including reboyakasah59@gmail.com, infomadeccconstruction@gmail.com, madeccconstruction@gmail.com) with display names'
    );
  }
  await refreshSuperAdminAllowlistCache();

  // Seed platform currencies, enterprise RBAC catalog & default organizational structure for active schools
  await seedPlatformCurrencies();
  await seedRbacCatalog();
  const activeSchools = (await db.prepare(`SELECT id FROM schools WHERE is_active = 1`).all()) as Array<{ id: number }>;
  for (const s of activeSchools) {
    await seedSchoolOrganizationDefaults(s.id);
  }
}

export async function logAudit(params: {
  schoolId: number | null;
  actorUserId: number | null;
  entityType: string;
  entityId: string | number;
  action: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  await db
    .prepare(
      `INSERT INTO payment_audit_logs (school_id, actor_user_id, entity_type, entity_id, action, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.schoolId,
      params.actorUserId,
      params.entityType,
      String(params.entityId),
      params.action,
      JSON.stringify(params.details ?? {}),
      params.ipAddress ?? ''
    );
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (school_id, actor_user_id, module_key, action, entity_type, entity_id, after_json, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.schoolId,
        params.actorUserId,
        String(params.entityType || 'SYSTEM').toUpperCase(),
        params.action,
        params.entityType,
        String(params.entityId),
        JSON.stringify(params.details ?? {}),
        params.ipAddress ?? ''
      );
  } catch {
    // non-fatal mirror into enterprise audit_logs
  }
}

export async function logInfrastructureAudit(params: {
  actorUserId: number | null;
  actorEmail?: string;
  category: string;
  configKey: string;
  previousValue?: unknown;
  newValue?: unknown;
  status?: 'SUCCESS' | 'FAILED';
  reason?: string;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO infrastructure_audit_logs (
          actor_user_id, actor_email, category, config_key, previous_value_json, new_value_json, status, reason, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.actorUserId,
        params.actorEmail ?? '',
        params.category,
        params.configKey,
        JSON.stringify(params.previousValue ?? {}),
        JSON.stringify(params.newValue ?? {}),
        params.status ?? 'SUCCESS',
        params.reason ?? '',
        params.ipAddress ?? ''
      );
  } catch (err) {
    console.error('Failed to persist infrastructure audit log:', err);
  }
}

export async function logSystemError(params: {
  severity?: 'WARN' | 'ERROR' | 'CRITICAL';
  source?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  message: string;
  schoolId?: number | null;
  userId?: number | null;
}): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO system_error_logs (severity, source, method, path, status_code, message, school_id, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.severity ?? 'ERROR',
        params.source ?? 'API',
        params.method ?? '',
        params.path ?? '',
        params.statusCode ?? 500,
        params.message.slice(0, 1000),
        params.schoolId ?? null,
        params.userId ?? null
      );
  } catch {
    // Never throw inside error logger
  }
}
