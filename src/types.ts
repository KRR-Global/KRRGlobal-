export type BuiltInUserRole =
  | 'platform_super_admin'
  | 'school_owner'
  | 'principal'
  | 'school_administrator'
  | 'vice_principal'
  | 'bursar'
  | 'accountant'
  | 'school_secretary'
  | 'admissions_officer'
  | 'discipline_master'
  | 'hod'
  | 'exam_officer'
  | 'academic_coordinator'
  | 'hr_officer'
  | 'inventory_officer'
  | 'librarian'
  | 'welfare_officer'
  | 'security_supervisor'
  | 'security_personnel'
  | 'head_teacher'
  | 'nursery_coordinator'
  | 'primary_coordinator'
  | 'nursery_teacher'
  | 'primary_teacher'
  | 'school_nurse'
  | 'teacher'
  | 'parent'
  | 'student';

export type UserRole = BuiltInUserRole | (string & {});

export interface User {
  id: number;
  school_id: number | null;
  full_name: string;
  email: string;
  username?: string;
  phone: string;
  role: UserRole;
  language: 'en' | 'fr';
  email_verified?: number;
  duty_post_id?: number | null;
  department_id?: number | null;
  portal_key?: string;
  must_change_password?: number;
  last_login_at?: string | null;
  permissions?: string[];
  assignedRoles?: Array<{
    id: number;
    code: string;
    name_en: string;
    name_fr: string;
    portal_key: string;
    hierarchy_level: number;
    is_primary: boolean;
  }>;
  dutyPost?: {
    id: number;
    code: string;
    title_en: string;
    title_fr: string;
    category: string;
    department_id: number | null;
    department_name?: string | null;
    portal_key: string;
    reports_to_post_id: number | null;
    approval_authority_level: number;
  } | null;
  assignedPortal?: string;
  portalRouteSlug?: string;
  portalIsActive?: boolean;
  authorizedPortals?: string[];
  portalNeedsConfig?: boolean;
}

export interface School {
  id: number;
  slug: string;
  name: string;
  short_name?: string;
  legal_name?: string;
  school_type?: string;
  education_systems_json?: string;
  education_pathways_json?: string;
  slogan: string;
  logo_url: string;
  main_logo_url?: string;
  favicon_url?: string;
  country: string;
  currency: string;
  timezone: string;
  address: string;
  postal_address?: string;
  city: string;
  region: string;
  division?: string;
  gps_location?: string;
  phone: string;
  secondary_phone?: string;
  whatsapp_contact?: string;
  email: string;
  admissions_email?: string;
  finance_email?: string;
  admin_email?: string;
  website: string;
  social_links_json?: string;
  opening_hours?: string;
  default_language?: 'en' | 'fr';
  available_languages_json?: string;
  registration_number: string;
  authorization_ref?: string;
  tax_id: string;
  receipt_declaration: string;
  authorized_signatory_name: string;
  authorized_signatory_title: string;
  white_label_footer: number;
  copyright_text?: string;
  copyright_year_auto?: number;
  footer_description?: string;
  quick_links_json?: string;
  main_nav_json?: string;
  footer_nav_json?: string;
  emergency_contact_info?: string;
  seo_title: string;
  seo_description: string;
  seo_keywords: string;
  public_description: string;
  academic_programmes: string;
  facilities: string;
  faqs_json?: string;
  subscription_plan: string;
  subscription_status: string;
  is_active?: number;
  institution_initialized?: number;
  student_count?: number;
  staff_count?: number;
  admission_count?: number;
  confirmed_revenue?: number;
  sub_plan_id?: number | null;
  sub_plan_name?: string | null;
  sub_ends_at?: string | null;
  sub_max_students?: number | null;
  sub_max_staff?: number | null;
}

export interface EducationPathway {
  id: number;
  school_id: number;
  system_code: 'ANGLOPHONE' | 'FRANCOPHONE';
  pathway_type: 'GENERAL' | 'TECHNICAL';
  code: string;
  name_en: string;
  name_fr: string;
  description_en: string;
  description_fr: string;
  is_active: number;
}

export interface AcademicClass {
  id: number;
  school_id: number;
  academic_year_id: number;
  academic_year_name?: string;
  name: string;
  name_en?: string;
  name_fr?: string;
  level_code?: string;
  section: string;
  stream?: string;
  capacity?: number;
  department?: string;
  class_teacher_user_id?: number | null;
  class_teacher_name?: string | null;
  exam_category?: string;
  next_class_id?: number | null;
  next_class_name?: string | null;
  admission_eligible?: number;
  level_order: number;
  min_promotion_average: number;
  education_system?: 'ANGLOPHONE' | 'FRANCOPHONE' | string;
  pathway_type?: 'GENERAL' | 'TECHNICAL' | string;
  pathway_id?: number | null;
  pathway_name_en?: string | null;
  pathway_name_fr?: string | null;
  trade_id?: number | null;
  trade_code?: string | null;
  trade_name_en?: string | null;
  trade_name_fr?: string | null;
  stream_id?: number | null;
  stream_code?: string | null;
  stream_name_en?: string | null;
  stream_name_fr?: string | null;
  is_active?: number;
  student_count?: number;
}

export interface TechnicalTrade {
  id: number;
  school_id: number;
  system_code: 'ANGLOPHONE' | 'FRANCOPHONE' | string;
  code: string;
  name_en: string;
  name_fr: string;
  description_en: string;
  description_fr: string;
  practical_focus: string;
  exam_board: string;
  is_active: number;
}

export interface EducationStream {
  id: number;
  school_id: number;
  system_code: 'ANGLOPHONE' | 'FRANCOPHONE' | string;
  pathway_type: 'GENERAL' | 'TECHNICAL' | string;
  stream_category: 'STREAM' | 'SERIES' | string;
  code: string;
  name_en: string;
  name_fr: string;
  description_en: string;
  description_fr: string;
  min_electives: number;
  max_electives: number;
  is_active: number;
}

export interface AcademicSubject {
  id: number;
  school_id: number;
  name: string;
  name_en?: string;
  name_fr?: string;
  code: string;
  description_en?: string;
  description_fr?: string;
  subject_type?: string;
  department?: string;
  coefficient: number;
  default_has_practical?: number;
  is_active?: number;
}

export interface ElectiveGroup {
  id: number;
  academic_year_id: number;
  academic_year_name?: string;
  education_system: string;
  trade_id: number | null;
  trade_name?: string | null;
  stream_id: number | null;
  stream_name?: string | null;
  class_id: number | null;
  class_name?: string | null;
  name_en: string;
  name_fr: string;
  min_select: number;
  max_select: number;
}

export interface CurriculumVersion {
  id: number;
  academic_year_id: number;
  academic_year_name?: string;
  version: number;
  title: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  copied_from_version_id?: number | null;
  notes?: string;
  published_at?: string | null;
  published_by_name?: string | null;
}

export interface CurriculumAssignment {
  id: number;
  academic_year_id: number;
  academic_year_name?: string;
  curriculum_version_id: number | null;
  education_system: string;
  pathway_type: string;
  trade_id: number | null;
  trade_code?: string | null;
  trade_name_en?: string | null;
  stream_id: number | null;
  stream_code?: string | null;
  stream_name_en?: string | null;
  class_id: number | null;
  class_name?: string | null;
  subject_id: number;
  subject_name: string;
  subject_name_en?: string;
  subject_name_fr?: string;
  subject_code: string;
  subject_type?: string;
  is_compulsory: number;
  elective_group_id: number | null;
  elective_group_name?: string | null;
  prerequisite_subject_id: number | null;
  prerequisite_subject_name?: string | null;
  coefficient: number;
  credit_hours: number;
  ca_weight_pct: number;
  practical_weight_pct: number;
  exam_weight_pct: number;
  has_practical: number;
  exam_format: string;
  assessment_title?: string;
  is_active: number;
}

export interface TeacherSubjectAssignment {
  id: number;
  academic_year_id: number;
  academic_year_name?: string;
  teacher_user_id: number;
  teacher_name?: string;
  class_id: number;
  class_name?: string;
  trade_id?: number | null;
  trade_name?: string | null;
  stream_id?: number | null;
  stream_name?: string | null;
  subject_id: number;
  subject_name?: string;
  subject_code?: string;
}

export interface StudentSubjectEnrolment {
  id: number;
  subject_id: number;
  enrolment_type: 'COMPULSORY' | 'ELECTIVE' | string;
  subject_name_snapshot: string;
  subject_code_snapshot: string;
  coefficient_snapshot: number;
  ca_weight_pct: number;
  practical_weight_pct: number;
  exam_weight_pct: number;
  has_practical: number;
}

export interface ReportCardResponse {
  student: Student & { school_name?: string };
  term: string;
  tradeOrStreamLabel: string;
  totalCoefficient: number;
  weightedAverage: number;
  verificationCode?: string | null;
  verificationStatus?: string | null;
  snapshotHash?: string | null;
  subjects: Array<{
    subjectId: number;
    subjectCode: string;
    subjectName: string;
    enrolmentType: string;
    coefficient: number;
    caScore: number;
    classTestScore?: number;
    assignmentScore?: number;
    practicalScore: number;
    examScore: number;
    totalScore: number;
    maxScore?: number;
    percentage?: number;
    weightedScore: number;
    gradeLetter: string;
    remarks?: string;
    submissionStatus?: string;
    hasPractical: boolean;
    hasResult: boolean;
  }>;
  translationCheck?: TranslationCheckResult;
  packet?: ReportCardPacket;
}

export interface FeeStructure {
  id: number;
  school_id: number;
  academic_year_id: number;
  academic_year_name?: string;
  class_id: number | null;
  class_name?: string | null;
  class_ids_json?: string;
  education_system?: string;
  pathway_type?: string;
  trade_id?: number | null;
  trade_code?: string | null;
  trade_name_en?: string | null;
  stream_id?: number | null;
  stream_code?: string | null;
  stream_name_en?: string | null;
  category: string;
  title: string;
  description?: string;
  amount: number;
  currency: string;
  due_date: string;
  is_mandatory: number;
  student_category?: string;
  effective_start_date?: string;
  expiry_date?: string;
  is_active?: number;
}

export interface InstallmentPolicy {
  id: number;
  school_id: number;
  academic_year_id: number;
  class_id: number | null;
  class_name?: string | null;
  education_system?: string;
  pathway_type?: string;
  name: string;
  min_initial_payment_pct: number;
  num_installments: number;
  min_installment_amount: number;
  first_installment_amount?: number | null;
  subsequent_installment_amounts_json?: string;
  installment_percentages_json?: string;
  payment_deadlines_json?: string;
  max_period_days: number;
  grace_days: number;
  late_fee_policy: string;
  allow_custom_dates: number;
  allow_partial_payments?: number;
  registration_paid_separately?: number;
  admission_conditional_on_payment?: number;
  is_active: number;
}

export interface FeeDiscount {
  id: number;
  name: string;
  discount_type: 'SIBLING' | 'SCHOLARSHIP' | 'STAFF_CHILD' | 'EXEMPTION' | 'SPECIAL_ARRANGEMENT';
  value_type: 'PERCENTAGE' | 'FIXED';
  value_amount: number;
  applies_to_category: string;
  description: string;
  is_active: number;
}

export interface FeeAdjustment {
  id: number;
  student_id: number;
  student_name?: string;
  student_reg_no?: string;
  invoice_id: number;
  invoice_number?: string;
  invoice_title?: string;
  adjustment_type: 'DISCOUNT' | 'EXEMPTION' | 'WAIVER' | 'SURCHARGE' | 'CORRECTION';
  amount_delta: number;
  previous_total: number;
  new_total: number;
  reason: string;
  effective_date: string;
  status: string;
  approved_by_name?: string;
  created_at: string;
}

export interface StudentFeeSnapshot {
  id: number;
  student_id: number;
  academic_year_id: number;
  class_id: number | null;
  education_system: string;
  pathway_type: string;
  student_category: string;
  fee_items_json: string;
  installment_policy_json: string;
  total_billed: number;
  created_at: string;
}

export interface BrandingAsset {
  id: number;
  school_id: number;
  asset_type:
    | 'MAIN_LOGO'
    | 'ALT_LOGO'
    | 'LIGHT_LOGO'
    | 'DARK_LOGO'
    | 'FAVICON'
    | 'APP_ICON'
    | 'STAMP'
    | 'LETTERHEAD'
    | 'BANNER'
    | 'CAMPUS_PHOTO'
    | 'CAMPUS_PHOTO_2'
    | 'LAB_PHOTO'
    | 'TRADE_PHOTO'
    | 'WORKSHOP_PHOTO'
    | 'COAT_OF_ARMS'
    | 'FRONT_BANNER';
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  is_active: number;
  created_at: string;
  url?: string;
}

export interface AdminSignature {
  id: number;
  school_id: number;
  admin_user_id: number;
  admin_full_name: string;
  official_designation: string;
  signature_mode: 'UPLOAD' | 'DRAWN';
  mime_type: string;
  stamp_asset_id: number | null;
  version: number;
  signature_date: string;
  is_active: number;
  created_at: string;
}

export interface PublicPage {
  id?: number | null;
  slug: string;
  page_type: string;
  title_en: string;
  title_fr: string;
  summary_en: string;
  summary_fr: string;
  body_en: string;
  body_fr: string;
  seo_title?: string;
  seo_description?: string;
  status: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';
  scheduled_at?: string | null;
  show_in_nav: number;
  show_in_footer: number;
  sort_order: number;
  customized?: boolean;
}

export interface WebsiteAdSettings {
  school_id?: number;
  adsense_publisher_id: string;
  auto_ads_enabled: number;
  ads_enabled: number;
  ad_units_json: string;
  placements_json: string;
  show_desktop: number;
  show_mobile: number;
  ads_txt_content?: string;
  cookie_consent_enabled: number;
}

export interface WebsiteReadiness {
  readinessScore: number;
  checks: Array<{ key: string; label: string; passed: boolean }>;
  technicalEndpoints: { sitemapXml: string; robotsTxt: string; adsTxt: string };
  note: string;
}

export interface AdmissionDoc {
  id: number;
  doc_type: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface OcrExtraction {
  id: number;
  document_id: number;
  admission_id: number | null;
  original_filename?: string;
  app_student_name?: string;
  application_number?: string;
  provider: string;
  extracted_student_name: string;
  extracted_academic_year: string;
  extracted_class: string;
  extracted_average: number | null;
  extracted_subjects_json: string;
  uncertain_flags_json: string;
  promotion_eligible: number | null;
  comparison_notes: string;
  verification_status: 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED' | 'CLARIFICATION_REQUESTED';
  corrected_json: string;
  created_at: string;
}

export interface Admission {
  id: number;
  application_number: string;
  status: string;
  student_full_name: string;
  date_of_birth: string;
  gender: string;
  nationality: string;
  previous_school: string;
  previous_academic_year: string;
  previous_class: string;
  requested_class_id: number | null;
  requested_class_name?: string;
  requested_class_section?: string;
  education_system?: string;
  pathway_type?: string;
  trade_id?: number | null;
  effective_trade_id?: number | null;
  trade_code?: string | null;
  trade_name?: string | null;
  stream_id?: number | null;
  effective_stream_id?: number | null;
  stream_code?: string | null;
  stream_name?: string | null;
  student_category?: string;
  selected_elective_ids_json?: string;
  parent_full_name: string;
  telephone: string;
  email: string;
  residential_address: string;
  emergency_contact: string;
  rejection_reason: string;
  correction_note: string;
  history_json: string;
  documents: AdmissionDoc[];
  ocrExtractions: OcrExtraction[];
  created_at: string;
  updated_at: string;
}

export interface Student {
  id: number;
  student_reg_no: string;
  full_name: string;
  date_of_birth: string;
  gender: string;
  nationality: string;
  class_id: number | null;
  class_name?: string;
  class_section?: string;
  academic_year_id: number | null;
  academic_year_name?: string;
  parent_name?: string;
  parent_phone?: string;
  student_category?: string;
  education_system?: string;
  pathway_type?: string;
  trade_id?: number | null;
  trade_code?: string | null;
  trade_name?: string | null;
  stream_id?: number | null;
  stream_code?: string | null;
  stream_name?: string | null;
  status: string;
}

export interface ParentSummary {
  id: number;
  user_id: number;
  full_name: string;
  phone: string;
  whatsapp_number: string;
  email: string;
  address: string;
  emergency_contact: string;
  child_count: number;
}

export interface InstallmentSchedule {
  id: number;
  installment_number: number;
  amount_due: number;
  amount_paid: number;
  due_date: string;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'WAIVED';
  paid_at: string | null;
}

export interface StudentInvoice {
  id: number;
  student_id: number;
  student_name: string;
  student_reg_no: string;
  class_id?: number;
  class_name?: string;
  academic_year_name: string;
  invoice_number: string;
  title: string;
  category: string;
  total_amount: number;
  confirmed_paid: number;
  pending_submitted: number;
  status: string;
  due_date: string;
  installmentPlan: { id: number; status: string; num_installments: number } | null;
  installmentSchedules: InstallmentSchedule[];
}

export interface PaymentAccount {
  id: number;
  method: 'MTN_MOMO' | 'ORANGE_MONEY';
  account_holder_name: string;
  phone_number: string;
  instructions: string;
  is_active: number;
}

export interface PaymentSubmission {
  id: number;
  submission_ref: string;
  student_id: number;
  student_name: string;
  student_reg_no: string;
  parent_name: string;
  parent_phone: string;
  invoice_id: number;
  invoice_number: string;
  invoice_title: string;
  invoice_total: number;
  invoice_paid: number;
  payment_method: 'MTN_MOMO' | 'ORANGE_MONEY';
  amount_submitted: number;
  sender_number: string;
  receiving_account_number: string;
  transaction_ref: string;
  transaction_date: string;
  transaction_time: string;
  notes: string;
  status:
    | 'PENDING_ADMINISTRATOR_VERIFICATION'
    | 'CONFIRMED'
    | 'REJECTED'
    | 'ADDITIONAL_EVIDENCE_REQUIRED'
    | 'FLAGGED_INVESTIGATION';
  proof_id: number | null;
  proof_filename: string | null;
  proof_mime: string | null;
  receipt_id: number | null;
  receipt_number: string | null;
  verification_code: string | null;
  created_at: string;
}

export interface OfficialReceipt {
  id: number;
  receipt_number: string;
  verification_code: string;
  qr_payload: string;
  amount: number;
  currency: string;
  amount_in_words: string;
  previous_balance: number;
  remaining_balance: number;
  language: string;
  status: string;
  issued_at: string;
  student_name: string;
  student_reg_no: string;
  payment_method: 'MTN_MOMO' | 'ORANGE_MONEY';
  transaction_ref: string;
  confirmed_at: string;
  approving_admin_name?: string;
  approving_admin_designation?: string;
  document_sha256?: string;
  signature_config_version?: number;
}

export interface ReportCardScannerConfig {
  school_id: number;
  scanner_enabled: number;
  allow_public_qr_verification: number;
  require_verification_code_for_internal: number;
  check_arithmetic_consistency: number;
  detect_visual_tampering: number;
  require_stamp_and_signature: number;
  detect_duplicate_file_hash: number;
  strict_student_name_match: number;
  max_subject_score: number;
  min_passing_average: number;
  average_tolerance: number;
  auto_authentic_threshold: number;
  fraud_flag_threshold: number;
  issuer_declaration: string;
  updated_at?: string;
}

export interface ReportCardRecord {
  id: number;
  student_id: number;
  student_name: string;
  student_reg_no: string;
  class_name: string | null;
  academic_year_name: string | null;
  term: string;
  verification_code: string;
  snapshot_hash: string;
  document_sha256: string;
  weighted_average: number;
  total_coefficient: number;
  subject_count: number;
  status: 'VALID' | 'REVOKED';
  revoked_reason: string;
  issued_at: string;
}

export interface ReportCardScanCheck {
  key: string;
  label: string;
  status: 'PASS' | 'WARN' | 'FAIL' | 'SKIPPED';
  detail: string;
}

export interface ReportCardScanEntry {
  id: number;
  scan_source: 'UPLOAD' | 'CAMERA' | 'QR_CODE' | 'ADMISSION_DOC';
  original_filename: string;
  stored_filename: string;
  file_sha256: string;
  entered_verification_code: string;
  extracted_verification_code: string;
  extracted_student_name: string;
  extracted_school_name: string;
  extracted_academic_year: string;
  extracted_term: string;
  extracted_class_level: string;
  claimed_average: number | null;
  recomputed_average: number | null;
  checks_json: string;
  fraud_flags_json: string;
  trust_score: number;
  verdict: 'AUTHENTIC' | 'SUSPICIOUS_REVIEW' | 'FRAUD_DETECTED' | 'UNVERIFIED_EXTERNAL';
  review_status: 'PENDING' | 'CONFIRMED_LEGITIMATE' | 'CONFIRMED_FRAUD';
  review_notes: string;
  matched_verification_code?: string | null;
  scanned_by_name?: string | null;
  admission_number?: string | null;
  linked_student_name?: string | null;
  created_at: string;
}

export interface SchoolModuleSettings {
  school_id: number;
  library_enabled: number;
  resources_enabled: number;
  transport_enabled: number;
  boarding_enabled: number;
  messaging_enabled: number;
  timetable_enabled: number;
  hr_attendance_enabled: number;
  inventory_enabled?: number;
  security_enabled?: number;
  discipline_enabled?: number;
  hr_payroll_enabled?: number;
  certificates_enabled?: number;
  welfare_enabled?: number;
  secretary_enabled?: number;
}

export interface Department {
  id: number;
  school_id: number;
  code: string;
  name_en: string;
  name_fr: string;
  head_user_id: number | null;
  head_name?: string | null;
}

export interface StaffProfile {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: string;
  language: 'en' | 'fr';
  is_active: number;
  created_at?: string;
  department_id?: number | null;
  department_name?: string | null;
  staff_code?: string | null;
  job_title?: string | null;
  employment_type?: string | null;
  employment_status?: string | null;
  hire_date?: string | null;
}

export interface AttendanceRecord {
  id: number;
  school_id: number;
  student_id: number;
  student_name: string;
  student_reg_no?: string;
  class_id: number | null;
  class_name: string | null;
  attendance_date: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
  note: string;
}

export interface TimetableSlot {
  id: number;
  school_id: number;
  class_id: number;
  class_name: string;
  subject_id: number;
  subject_name: string;
  teacher_user_id: number | null;
  teacher_name?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_label: string;
}

export interface SchoolEvent {
  id: number;
  school_id?: number;
  title_en: string;
  title_fr: string;
  event_type: string;
  start_date: string;
  end_date: string;
  location: string;
  description: string;
  is_public: number;
}

export interface LeaveRequestRecord {
  id: number;
  school_id: number;
  requester_user_id: number;
  requester_name: string;
  student_id: number | null;
  student_name?: string | null;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  review_note: string;
  created_at?: string;
}

export interface DisciplinaryRecord {
  id: number;
  school_id: number;
  student_id: number;
  student_name: string;
  student_reg_no?: string;
  incident_date: string;
  category: string;
  severity: 'LOW' | 'MODERATE' | 'HIGH';
  description: string;
  action_taken: string;
  parent_notified: number;
  recorded_by_name?: string | null;
}

export interface ClassRankingEntry {
  studentId: number;
  fullName: string;
  studentRegNo: string;
  subjectCount: number;
  weightedAverage: number;
  rank: number;
}

export interface PortalMessage {
  id: number;
  school_id: number;
  sender_user_id: number;
  sender_name: string;
  sender_role?: string;
  recipient_user_id: number | null;
  recipient_name?: string | null;
  recipient_role?: string | null;
  student_id: number | null;
  subject: string;
  body: string;
  created_at: string;
}

export interface LibraryBook {
  id: number;
  school_id: number;
  title: string;
  author: string;
  isbn: string;
  category: string;
  copies_total: number;
  copies_available: number;
  shelf_code: string;
}

export interface LibraryLoan {
  id: number;
  school_id: number;
  book_id: number;
  book_title: string;
  student_id: number;
  student_name: string;
  student_reg_no?: string;
  borrowed_at: string;
  due_date: string;
  returned_at?: string | null;
  status: 'BORROWED' | 'RETURNED' | 'OVERDUE';
}

export interface SchoolResource {
  id: number;
  school_id: number;
  class_id: number | null;
  class_name?: string | null;
  subject_id: number | null;
  subject_name?: string | null;
  title: string;
  resource_type: string;
  url_or_ref: string;
  description: string;
  is_public: number;
  created_at?: string;
}

export interface TransportRoute {
  id: number;
  school_id: number;
  route_name: string;
  driver_name: string;
  driver_phone: string;
  vehicle_plate: string;
  annual_fee: number;
  stops_summary: string;
}

export interface TransportAllocation {
  id: number;
  school_id: number;
  route_id: number;
  route_name: string;
  student_id: number;
  student_name: string;
  student_reg_no?: string;
  pickup_stop: string;
  status: string;
}

export interface BoardingAllocation {
  id: number;
  school_id: number;
  student_id: number;
  student_name: string;
  student_reg_no?: string;
  dormitory_name: string;
  room_number: string;
  bed_number: string;
  status: string;
}

export interface StudentPortalData {
  student: Student & { academic_year_name?: string; trade_name?: string; stream_name?: string };
  timetable: TimetableSlot[];
  results: Array<{
    id: number;
    term: string;
    subject_name: string;
    subject_code: string;
    coefficient: number;
    ca_score: number;
    practical_score?: number;
    exam_score: number;
    total_score: number;
    grade_letter: string;
  }>;
  attendance: AttendanceRecord[];
  invoices: Array<{
    id: number;
    invoice_number: string;
    title: string;
    category: string;
    total_amount: number;
    confirmed_paid: number;
    status: string;
    due_date: string;
  }>;
  feeSummary: {
    totalFees: number;
    totalPaid: number;
    balance: number;
  };
  events: SchoolEvent[];
  messages: PortalMessage[];
  resources: SchoolResource[];
  modules: SchoolModuleSettings;
}

export interface SaasSubscriptionPlan {
  id: number;
  code: string;
  name_en: string;
  name_fr: string;
  description_en: string;
  description_fr: string;
  billing_period: 'MONTHLY' | 'TERMLY' | 'ANNUAL' | 'CUSTOM';
  duration_days: number;
  price: number;
  currency: string;
  max_students: number;
  max_staff: number;
  storage_limit_mb: number;
  allowed_modules_json: string;
  allowed_modules?: Record<string, boolean>;
  features_json: string;
  features?: string[];
  trial_enabled: number;
  trial_days: number;
  grace_period_days: number;
  expired_mode: 'READ_ONLY' | 'SUSPENDED';
  allow_upgrade: number;
  allow_downgrade: number;
  is_featured: number;
  is_active: number;
  sort_order: number;
  assigned_count?: number;
  application_count?: number;
}

export interface SaasPublicSettings {
  platform_name: string;
  platform_tagline_en: string;
  platform_tagline_fr: string;
  company_legal_name: string;
  support_email: string;
  support_phone: string;
  company_address: string;
  registration_enabled: boolean;
  default_currency: string;
  default_duration_days: number;
  default_grace_days: number;
  trial_policy_note: string;
  upgrade_policy_note: string;
  mtn_momo_enabled: boolean;
  mtn_momo_number: string;
  mtn_momo_account_name: string;
  mtn_momo_instructions: string;
  orange_money_enabled: boolean;
  orange_money_number: string;
  orange_money_account_name: string;
  orange_money_instructions: string;
  accepted_currencies: string[];
  require_proof_upload: boolean;
  require_transaction_ref: boolean;
  required_fields: string[];
  required_docs: string[];
  hero_headline_en: string;
  hero_headline_fr: string;
  hero_subheadline_en: string;
  hero_subheadline_fr: string;
  overview_title_en: string;
  overview_title_fr: string;
  overview_body_en: string;
  overview_body_fr: string;
  features: Array<{ title_en: string; title_fr: string; desc_en: string; desc_fr: string }>;
  benefits: Array<{ role_en: string; role_fr: string; points_en: string[]; points_fr: string[] }>;
  onboarding_steps: Array<{ step: string; title_en: string; title_fr: string; desc_en: string; desc_fr: string }>;
  payment_explanation_en: string;
  payment_explanation_fr: string;
  faqs: Array<{ q_en: string; q_fr: string; a_en: string; a_fr: string }>;
  visible_sections: Record<string, boolean>;
  about_content_en: string;
  about_content_fr: string;
  privacy_policy_en: string;
  privacy_policy_fr: string;
  terms_content_en: string;
  terms_content_fr: string;
  payment_policy_en: string;
  payment_policy_fr: string;
  cookie_notice_en: string;
  cookie_notice_fr: string;
  cookie_consent_enabled: boolean;
  seo_title: string;
  seo_meta_description: string;
  seo_keywords: string;
  canonical_base_url: string;
  og_title: string;
  og_description: string;
  og_image_url: string;
  robots_directive: string;
  sitemap_enabled: boolean;
  adsense_publisher_id: string;
  adsense_enabled: boolean;
  contact_smtp_configured?: boolean;
  footer_copyright: string;
  pwa_settings?: PwaPlatformSettings;
  editorial_guides?: EditorialGuideItem[];
}

export interface PwaPlatformSettings {
  app_name: string;
  short_name: string;
  description: string;
  theme_color: string;
  background_color: string;
  install_prompt_enabled: boolean;
  install_button_label_en: string;
  install_button_label_fr: string;
  install_banner_title_en: string;
  install_banner_title_fr: string;
  install_banner_desc_en: string;
  install_banner_desc_fr: string;
  offline_notice_en: string;
  offline_notice_fr: string;
}

export interface EditorialGuideItem {
  id: string;
  slug: string;
  category: string;
  read_time_minutes: number;
  published: boolean;
  updated_at: string;
  title_en: string;
  title_fr: string;
  summary_en: string;
  summary_fr: string;
  body_en: string;
  body_fr: string;
}

export interface SaasPaymentSubmission {
  id: number;
  submission_ref: string;
  application_id: number | null;
  school_id: number | null;
  school_name?: string;
  school_slug?: string;
  plan_id: number;
  plan_code?: string;
  plan_name_en?: string;
  plan_price?: number;
  purpose: 'NEW_SCHOOL' | 'RENEWAL' | 'UPGRADE' | 'DOWNGRADE';
  payment_method: 'MTN_MOMO' | 'ORANGE_MONEY';
  amount_submitted: number;
  currency: string;
  transaction_ref: string;
  payment_date: string;
  sender_number: string;
  notes: string;
  proof_original_filename: string;
  proof_mime_type: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ADDITIONAL_INFO_REQUIRED';
  confirmed_amount: number | null;
  reviewer_notes: string;
  verified_at: string | null;
  created_at: string;
}

export interface SaasSchoolApplication {
  id: number;
  application_number: string;
  plan_id: number;
  plan_code?: string;
  plan_name_en?: string;
  plan_name_fr?: string;
  plan_price?: number;
  plan_currency?: string;
  duration_days?: number;
  billing_period: string;
  school_name: string;
  school_type: string;
  registration_number: string;
  country: string;
  city: string;
  address: string;
  school_phone: string;
  school_email: string;
  currency: string;
  admin_full_name: string;
  admin_email: string;
  admin_phone: string;
  language: string;
  status: string;
  assigned_school_id: number | null;
  assigned_school_slug?: string | null;
  admin_user_id?: number | null;
  admin_has_password?: boolean;
  admin_must_change_password?: boolean;
  admin_is_active?: boolean;
  admin_notes: string;
  info_request_message: string;
  rejection_reason: string;
  reviewed_at: string | null;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
  paymentSubmissions?: SaasPaymentSubmission[];
  documents?: Array<{
    id: number;
    doc_type: string;
    original_filename: string;
    mime_type: string;
    size_bytes: number;
    created_at: string;
  }>;
}

export interface TenantSubscriptionSummary {
  subscription: {
    id: number;
    school_id: number;
    plan_id: number | null;
    plan_name: string;
    billing_cycle: string;
    status: string;
    starts_at: string;
    ends_at: string | null;
    grace_ends_at: string | null;
    max_students: number;
    max_staff: number;
    storage_limit_mb: number;
    allowed_modules_json: string;
    expired_mode: string;
  } | null;
  plan: SaasSubscriptionPlan | null;
  effectiveStatus: string;
  isSuspendedBlocked: boolean;
  isExpiredBlocked: boolean;
  limits: {
    maxStudents: number;
    maxStaff: number;
    storageLimitMb: number;
    allowedModules: Record<string, boolean>;
  };
  usage: {
    students: number;
    staff: number;
  };
}

export type MarksSubmissionStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'RETURNED_FOR_CORRECTION'
  | 'PUBLISHED';

export type AssessmentType =
  | 'TERM_COMPOSITE'
  | 'CONTINUOUS_ASSESSMENT'
  | 'CLASS_TEST'
  | 'ASSIGNMENT'
  | 'PRACTICAL'
  | 'EXAM';

export interface TeacherAssignmentRecord {
  id: number;
  school_id: number;
  teacher_user_id: number;
  class_id: number;
  class_name: string;
  class_section?: string;
  education_system?: string;
  pathway_type?: string;
  subject_id: number;
  subject_name: string;
  subject_code?: string;
  coefficient?: number;
  academic_year_id: number;
  academic_year_name?: string;
  is_current_year?: number;
  trade_id?: number | null;
  trade_code?: string | null;
  trade_name?: string | null;
  stream_id?: number | null;
  stream_code?: string | null;
  stream_name?: string | null;
  term?: string;
  marks_deadline?: string;
  notes?: string;
  class_student_count?: number;
  student_count?: number;
  draft_count?: number;
  submitted_count?: number;
  approved_count?: number;
  returned_count?: number;
  published_count?: number;
}

export interface ManagedTeacher {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  language: 'en' | 'fr';
  is_active: number;
  created_at: string;
  department_id?: number | null;
  department_name?: string | null;
  staff_code?: string;
  teacher_id_number: string;
  job_title?: string;
  qualifications?: string;
  specialization?: string;
  employment_type?: string;
  employment_status?: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE' | 'ON_LEAVE' | string;
  hire_date?: string;
  assignments: TeacherAssignmentRecord[];
  workload: {
    assignedClasses: number;
    assignedSubjects: number;
    assignmentPairs: number;
    expectedStudents: number;
    uniqueStudents?: number;
    enrolledStudents?: number;
    draftCount: number;
    submittedCount: number;
    approvedCount: number;
    returnedCount: number;
    publishedCount: number;
    totalEntries: number;
  };
}

export interface MarksSubmissionLog {
  id: number;
  school_id: number;
  teacher_user_id: number | null;
  teacher_name?: string | null;
  academic_year_id: number | null;
  academic_year_name?: string | null;
  class_id: number | null;
  class_name?: string | null;
  subject_id: number | null;
  subject_name?: string | null;
  subject_code?: string | null;
  term: string;
  action: 'SAVED_DRAFT' | 'SUBMITTED' | 'APPROVED' | 'RETURNED_FOR_CORRECTION' | 'PUBLISHED';
  entries_count: number;
  status_snapshot: string;
  note: string;
  actor_name?: string | null;
  created_at: string;
}

export interface MarksSubmissionRecipient {
  id: number;
  full_name: string;
  email: string;
  role: string;
  role_label: string;
  category: 'VP' | 'SECRETARY' | 'EXAM_OFFICER' | 'COORDINATOR' | 'PRINCIPAL' | 'OTHER';
  job_title: string;
  department_name: string;
}

export interface MarksSubmissionProgressItem {
  teacher_user_id: number;
  teacher_name: string;
  teacher_id_number?: string;
  class_id: number;
  class_name: string;
  subject_id: number;
  subject_name: string;
  subject_code: string;
  academic_year_id: number;
  academic_year_name: string;
  assigned_term: string;
  marks_deadline: string;
  class_students: number;
  entered_count: number;
  submitted_count: number;
  approved_count: number;
  returned_count: number;
  published_count: number;
}

export interface AdminMarkEntryRow {
  id: number;
  student_id: number;
  student_name: string;
  student_reg_no: string;
  class_id: number;
  class_name: string;
  subject_id: number;
  subject_name: string;
  subject_code: string;
  academic_year_id: number;
  academic_year_name: string;
  term: string;
  assessment_type: AssessmentType | string;
  ca_score: number;
  class_test_score: number;
  assignment_score: number;
  practical_score: number;
  exam_score: number;
  total_score: number;
  max_score: number;
  percentage: number;
  weighted_score: number;
  grade_letter: string;
  remarks: string;
  assessment_date: string;
  submission_status: MarksSubmissionStatus | string;
  review_note: string;
  teacher_name?: string;
  reviewer_name?: string;
  is_published: number;
  submitted_at?: string | null;
  reviewed_at?: string | null;
}

export interface TeacherMarkGridRow {
  studentId: number;
  studentRegNo: string;
  studentName: string;
  coefficient: number;
  weights: { caWeight: number; pracWeight: number; examWeight: number };
  resultId: number | null;
  assessmentType: AssessmentType | string;
  caScore: number;
  classTestScore: number;
  assignmentScore: number;
  practicalScore: number;
  examScore: number;
  totalScore: number;
  maxScore: number;
  percentage: number;
  weightedScore: number;
  gradeLetter: string;
  remarks: string;
  assessmentDate: string;
  submissionStatus: MarksSubmissionStatus | string;
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  assessments: Array<Record<string, unknown>>;
}

export interface MarksMatrixSubjectSummary {
  id: number;
  name: string;
  code: string;
  coefficient: number;
  maxScore: number;
  weights: { caWeight: number; pracWeight: number; examWeight: number };
  canEdit: boolean;
  assignedTeacherName: string | null;
  expectedStudents: number;
  savedCount: number;
  draftCount: number;
  submittedCount: number;
  approvedCount: number;
  returnedCount: number;
  publishedCount: number;
  missingCount: number;
  averageScore: number | null;
  passRate: number | null;
}

export interface MarksMatrixCell {
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  coefficient: number;
  canEdit: boolean;
  assignedTeacherName: string | null;
  weights: { caWeight: number; pracWeight: number; examWeight: number };
  maxScore: number;
  resultId: number | null;
  caScore: number;
  classTestScore: number;
  assignmentScore: number;
  practicalScore: number;
  examScore: number;
  totalScore: number;
  percentage: number;
  weightedScore: number;
  gradeLetter: string;
  remarks: string;
  submissionStatus: MarksSubmissionStatus | string;
  reviewNote: string;
}

export interface MarksMatrixStudentRow {
  studentId: number;
  studentRegNo: string;
  studentName: string;
  homeClassId: number | null;
  isCrossClass: boolean;
  offeredSubjects: MarksMatrixCell[];
  summary: {
    totalOffered: number;
    editableTotal: number;
    editableFilled: number;
    totalFilled: number;
    missingEditableCount: number;
    missingAllCount: number;
    weightedAverage: number;
    percentage: number;
    readyForReportCard: boolean;
  };
}

export interface MarksMatrixIncompleteItem {
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  missingStudents: Array<{ studentId: number; studentName: string; studentRegNo: string }>;
}

export interface TeacherMarksMatrixResponse {
  classInfo: { id: number; name: string; academic_year_id: number };
  academicYearId: number;
  term: string;
  assignedSubjectIds: number[];
  subjects: MarksMatrixSubjectSummary[];
  students: MarksMatrixStudentRow[];
  readiness: {
    totalEditableCells: number;
    filledEditableCells: number;
    missingEditableCells: number;
    totalOfferedCells: number;
    filledOfferedCells: number;
    allAssignedComplete: boolean;
    allReportCardSubjectsComplete: boolean;
    readySubjectsCount: number;
    totalAssignedSubjectsCount: number;
    draftEditableCount: number;
    submittedEditableCount: number;
    approvedEditableCount: number;
    returnedEditableCount: number;
    incompleteSummary: MarksMatrixIncompleteItem[];
    otherTeachersPendingSubjects: Array<{
      subjectId: number;
      subjectName: string;
      subjectCode: string;
      assignedTeacherName: string | null;
      missingCount: number;
    }>;
  };
}

export interface TeacherDashboardData {
  profile: {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    role: string;
    language: 'en' | 'fr';
    is_active: number;
    teacher_id_number: string;
    staff_code?: string;
    job_title?: string;
    qualifications?: string;
    specialization?: string;
    employment_type?: string;
    employment_status?: string;
    hire_date?: string;
    department_name?: string | null;
    department_name_fr?: string | null;
  };
  academicYears: Array<{ id: number; name: string; start_date: string; end_date: string; is_current: number }>;
  assignments: TeacherAssignmentRecord[];
  classes: Array<{
    id: number;
    name: string;
    section: string;
    academic_year_id: number;
    academic_year_name: string;
    education_system?: string;
    pathway_type?: string;
    trade_code?: string | null;
    trade_name?: string | null;
    stream_code?: string | null;
    stream_name?: string | null;
    students: Array<{
      id: number;
      student_reg_no: string;
      full_name: string;
      gender: string;
      class_id: number;
      academic_year_id: number;
      status: string;
      trade_code?: string | null;
      stream_code?: string | null;
      parent_name?: string;
      parent_phone?: string;
    }>;
  }>;
  announcements: Array<{ id: number; title_en: string; title_fr: string; body_en: string; body_fr: string; created_at: string }>;
  events: SchoolEvent[];
  timetable: TimetableSlot[];
  submissionLogs: MarksSubmissionLog[];
  returnedAlerts: Array<{
    id: number;
    class_id: number;
    class_name: string;
    subject_id: number;
    subject_name: string;
    term: string;
    review_note: string;
    reviewed_at: string;
    student_name: string;
  }>;
}

export interface DeveloperApiScopeDef {
  key: string;
  label: string;
}

export interface DeveloperApiPlan {
  id: number;
  code: string;
  name_en: string;
  name_fr: string;
  description_en: string;
  description_fr: string;
  billing_period: 'MONTHLY' | 'ANNUAL' | 'LIFETIME';
  duration_days: number;
  price: number;
  currency: string;
  monthly_request_quota: number;
  rate_limit_per_minute: number;
  max_api_keys: number;
  allowed_scopes: string[];
  allow_ip_allowlist?: boolean;
  allow_openapi_access?: boolean;
  allow_multi_school?: boolean;
  priority_support?: boolean;
  features: string[];
  is_featured: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface DeveloperAccount {
  id: number;
  full_name: string;
  company_name: string;
  email: string;
  phone: string;
  website_url: string;
  intended_use_case: string;
  status: 'ACTIVE' | 'SUSPENDED';
  created_at: string;
}

export interface DeveloperApiOrder {
  id: number;
  order_number: string;
  developer_id: number;
  developer_name?: string;
  developer_email?: string;
  company_name?: string;
  plan_id: number;
  plan_name?: string;
  plan_code?: string;
  school_id: number | null;
  billing_period: string;
  amount: number;
  currency: string;
  payment_method: 'MTN_MOMO' | 'ORANGE_MONEY' | string;
  transaction_ref: string;
  sender_number: string;
  payment_date: string;
  proof_stored_filename: string;
  proof_original_filename: string;
  notes: string;
  status: 'PAYMENT_UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | string;
  reviewed_at: string | null;
  review_note: string;
  created_at: string;
}

export interface DeveloperApiSubscription {
  id: number;
  developer_id: number;
  plan_id: number;
  plan_code?: string;
  plan_name?: string;
  billing_period?: string;
  price?: number;
  currency?: string;
  order_id: number | null;
  school_id: number | null;
  status: 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | string;
  starts_at: string;
  expires_at: string;
  monthly_request_quota: number;
  rate_limit_per_minute: number;
  max_api_keys: number;
  allowed_scopes: string[];
  allow_ip_allowlist?: boolean | number;
  allow_openapi_access?: boolean | number;
  allow_multi_school?: boolean | number;
  priority_support?: boolean | number;
  requests_used_month: number;
  quota_reset_at: string;
}

export interface DeveloperApplication {
  id: number;
  developer_id: number;
  name: string;
  slug: string;
  description: string;
  website_url: string;
  callback_url: string;
  environment: 'live' | 'test' | string;
  status: 'ACTIVE' | 'PAUSED' | string;
  active_keys_count?: number;
  created_at: string;
  updated_at?: string;
}

export interface DeveloperApiProduct {
  id?: number;
  code: string;
  name_en: string;
  name_fr: string;
  description_en: string;
  description_fr: string;
  required_scope: string;
  endpoints: Array<string | { method: string; path: string; summary?: string }>;
  is_active?: boolean;
  sort_order?: number;
}

export interface DeveloperWebhook {
  id: number;
  developer_id: number;
  application_id: number | null;
  application_name?: string | null;
  api_key_id: number | null;
  url: string;
  secret_prefix: string;
  events: string[];
  description: string;
  is_active: boolean | number;
  last_status_code: number | null;
  last_delivery_at: string | null;
  failure_count: number;
  created_at: string;
  updated_at?: string;
}

export interface DeveloperWebhookDelivery {
  id: number;
  webhook_id: number;
  webhook_url?: string;
  event_id: string;
  event_type: string;
  signature_header?: string;
  status: 'PENDING' | 'DELIVERED' | 'FAILED' | string;
  http_status: number | null;
  response_body?: string;
  attempt_count: number;
  max_attempts?: number;
  next_retry_at?: string | null;
  duration_ms: number | null;
  error_message: string;
  delivered_at: string | null;
  created_at: string;
}

export interface SubscriptionNotificationLog {
  id: number;
  subscription_id: number;
  school_id: number;
  school_name?: string;
  school_slug?: string;
  plan_name?: string;
  ends_at?: string;
  subscription_status?: string;
  recipient_email: string;
  interval_key: string;
  channel: string;
  locale: string;
  status: string;
  attempts: number;
  max_attempts: number;
  next_retry_at: string | null;
  last_error: string;
  sent_at: string | null;
  created_at: string;
}

export interface SecretsAuditItem {
  key: string;
  label: string;
  category: string;
  configured: boolean;
  source: string;
  probeStatus: 'OPERATIONAL' | 'FAILED' | 'CONFIGURED' | 'NOT_CONFIGURED' | 'AWAITING_CREDENTIALS' | 'WARNING' | string;
  probeLatencyMs: number | null;
  detail: string;
  lastCheckedAt: string;
}

export interface DeveloperApiKey {
  id: number;
  subscription_id: number;
  application_id?: number | null;
  application_name?: string | null;
  school_id: number | null;
  key_name: string;
  key_prefix: string;
  masked_key?: string;
  environment?: 'live' | 'test' | string;
  expires_at?: string | null;
  scopes: string[];
  allowed_ips: string;
  webhook_url: string;
  status: 'ACTIVE' | 'REVOKED' | string;
  last_used_at: string | null;
  total_requests: number;
  created_at: string;
  revoked_at: string | null;
  plan_name?: string;
  developer_name?: string;
  developer_email?: string;
  requests_used_month?: number;
  monthly_request_quota?: number;
}

export interface DeveloperApiUsageLog {
  id: number;
  api_key_id: number;
  developer_id: number;
  key_prefix?: string;
  key_name?: string;
  endpoint: string;
  method: string;
  status_code: number;
  latency_ms: number;
  ip_address: string;
  created_at: string;
}

export interface DeveloperApiCatalog {
  baseUrl: string;
  openApiUrl: string;
  scopes: DeveloperApiScopeDef[];
  webhookEvents?: string[];
  products?: DeveloperApiProduct[];
  paymentChannels: {
    mtn_momo_enabled: boolean;
    mtn_momo_number: string;
    mtn_momo_account_name: string;
    mtn_momo_instructions: string;
    orange_money_enabled: boolean;
    orange_money_number: string;
    orange_money_account_name: string;
    orange_money_instructions: string;
    support_email: string;
  };
  plans: DeveloperApiPlan[];
  endpoints: Array<{
    method: string;
    path: string;
    scope: string;
    summary: string;
  }>;
}

export interface RbacPermission {
  id: number;
  permission_key: string;
  module_key: string;
  action_key: string;
  label_en: string;
  label_fr: string;
  description: string;
  is_sensitive: number;
}

export interface RbacRole {
  id: number;
  school_id: number | null;
  code: string;
  name_en: string;
  name_fr: string;
  description: string;
  portal_key: string;
  hierarchy_level: number;
  is_system: number;
  is_active: number;
  user_count?: number;
  permissions: string[];
}

export interface PortalConfiguration {
  id: number;
  school_id: number | null;
  portal_key: string;
  title_en: string;
  title_fr: string;
  description: string;
  route_slug?: string;
  portal_branding_json?: string;
  login_policy_json?: string;
  allowed_modules_json: string;
  allowed_widgets_json: string;
  is_active: number;
}

export interface AuthPortalSettings {
  portal_title: string;
  welcome_headline_en: string;
  welcome_headline_fr: string;
  welcome_subtitle_en: string;
  welcome_subtitle_fr: string;
  support_notice: string;
  show_duty_post_cards: boolean;
  allow_username_login: boolean;
}

export interface RegistrationPolicySettings {
  parent_registration_enabled: boolean;
  parent_require_email_verification: boolean;
  parent_require_approval: boolean;
  parent_link_requires_approval: boolean;
  allow_direct_student_portal_reg: boolean;
}

export interface PublicPortalDirectoryItem {
  portal_key: string;
  title_en: string;
  title_fr: string;
  description: string;
  route_slug: string;
  is_active: boolean;
}

export interface PortalConfigAlert {
  id: number;
  school_id: number | null;
  user_id: number | null;
  duty_post_id: number | null;
  requested_portal_key: string;
  status: 'OPEN' | 'RESOLVED';
  note: string;
  user_name?: string;
  user_email?: string;
  created_at: string;
}

export interface DutyPost {
  id: number;
  school_id: number;
  code: string;
  title_en: string;
  title_fr: string;
  category: string;
  department_id: number | null;
  department_name?: string | null;
  default_role_id: number | null;
  default_role_code?: string | null;
  default_role_name?: string | null;
  portal_key: string;
  reports_to_post_id: number | null;
  reports_to_title?: string | null;
  approval_authority_level: number;
  description?: string;
  responsibilities?: string;
  is_active: number;
  active_holders?: number;
}

export interface ProvisionedUserRecord {
  id: number;
  school_id: number | null;
  full_name: string;
  email: string;
  username?: string | null;
  email_verified?: number;
  phone: string;
  role: UserRole;
  language: 'en' | 'fr';
  is_active: number;
  duty_post_id: number | null;
  duty_post_title?: string | null;
  duty_post_code?: string | null;
  department_id: number | null;
  department_name?: string | null;
  portal_key: string;
  must_change_password: number;
  last_login_at?: string | null;
  invited_at?: string | null;
  suspended_at?: string | null;
  suspended_reason?: string;
  staff_code?: string | null;
  job_title?: string | null;
  employment_status?: string | null;
  created_at: string;
  assignedRoles: Array<{ role_id: number; code: string; name_en: string; is_primary: boolean }>;
}

export interface EnterpriseAuditLog {
  id: number;
  school_id: number | null;
  actor_user_id: number | null;
  actor_email: string;
  actor_role: string;
  module_key: string;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json: string;
  after_json: string;
  correlation_id: string;
  ip_address: string;
  created_at: string;
}

export interface ApprovalRequestRecord {
  id: number;
  school_id: number;
  workflow_key: string;
  entity_type: string;
  entity_id: string;
  title: string;
  summary: string;
  amount: number;
  requested_by: number;
  requested_by_name?: string;
  requested_by_role?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewed_by?: number | null;
  reviewed_by_name?: string | null;
  review_note?: string;
  reviewed_at?: string | null;
  created_at: string;
}

export interface SchoolExpenseRecord {
  id: number;
  expense_ref: string;
  category: string;
  title: string;
  description: string;
  amount: number;
  currency: string;
  payment_method: string;
  payee_name: string;
  expense_date: string;
  receipt_ref: string;
  status: string;
  recorded_by_name?: string;
  created_at: string;
}

export interface StaffPayrollRecord {
  id: number;
  staff_user_id: number;
  staff_name?: string;
  staff_email?: string;
  staff_role?: string;
  staff_code?: string;
  job_title?: string;
  department_name?: string;
  bank_or_momo_account?: string;
  pay_period: string;
  base_salary: number;
  allowances: number;
  deductions: number;
  net_pay: number;
  currency: string;
  payment_status: 'DRAFT' | 'APPROVED' | 'PAID';
  payment_ref: string;
  paid_at?: string | null;
  notes: string;
}

export interface InventorySupplier {
  id: number;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  category: string;
  is_active: number;
}

export interface InventoryItem {
  id: number;
  item_code: string;
  name: string;
  category: string;
  unit: string;
  quantity_on_hand: number;
  reorder_level: number;
  unit_cost: number;
  location: string;
  supplier_id: number | null;
  supplier_name?: string | null;
  status: string;
}

export interface InventoryMovement {
  id: number;
  item_id: number;
  item_name?: string;
  item_code?: string;
  movement_type: 'STOCK_IN' | 'STOCK_OUT' | 'DAMAGE' | 'ADJUSTMENT';
  quantity: number;
  previous_qty: number;
  new_qty: number;
  department_name?: string | null;
  reference_note: string;
  recorded_by_name?: string;
  created_at: string;
}

export interface PurchaseRequestRecord {
  id: number;
  request_number: string;
  department_id: number | null;
  department_name?: string | null;
  supplier_id: number | null;
  supplier_name?: string | null;
  title: string;
  estimated_total: number;
  currency: string;
  justification: string;
  status: string;
  requested_by_name?: string;
  approved_by_name?: string;
  review_note?: string;
  created_at: string;
}

export interface SecurityVisitorRecord {
  id: number;
  visitor_name: string;
  id_document_type: string;
  id_document_number: string;
  phone: string;
  organization: string;
  purpose: string;
  host_staff_name: string;
  badge_number: string;
  vehicle_plate: string;
  check_in_at: string;
  check_out_at: string | null;
  status: 'CHECKED_IN' | 'CHECKED_OUT';
  notes: string;
}

export interface SecurityIncidentRecord {
  id: number;
  incident_ref: string;
  incident_date: string;
  incident_time: string;
  location: string;
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  action_taken: string;
  escalated_to_role: string;
  status: string;
  reported_by_name?: string;
}

export interface SecurityPatrolRecord {
  id: number;
  shift_name: string;
  checkpoint_name: string;
  patrol_time: string;
  status: string;
  notes: string;
  guard_name?: string;
}

export interface StudentPickupRecord {
  id: number;
  student_id: number;
  student_name?: string;
  student_reg_no?: string;
  class_name?: string;
  guardian_name: string;
  relationship: string;
  guardian_phone: string;
  id_verified: number;
  pickup_time: string;
  status: string;
  notes: string;
}

export interface CorrespondenceRecord {
  id: number;
  reference_number: string;
  direction: 'INCOMING' | 'OUTGOING';
  subject: string;
  sender_or_recipient: string;
  category: string;
  correspondence_date: string;
  summary: string;
  assigned_to_name?: string | null;
  status: string;
}

export interface IssuedCertificateRecord {
  id: number;
  certificate_number: string;
  verification_code: string;
  student_id: number | null;
  student_name?: string | null;
  student_reg_no?: string | null;
  staff_user_id: number | null;
  certificate_type: string;
  title: string;
  academic_year_name?: string | null;
  issued_date: string;
  notes: string;
  status: 'DRAFT' | 'VALID' | 'REVOKED';
  workflow_status?: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'ISSUED' | 'REVOKED';
  template_key?: string;
  body_text?: string;
  signatory_name?: string;
  signatory_title?: string;
  class_label?: string;
  registration_no_snapshot?: string;
  student_name_snapshot?: string;
  school_name_snapshot?: string;
  academic_period_label?: string;
  reissue_count?: number;
  parent_cert_id?: number | null;
  amendment_reason?: string;
  approved_at?: string | null;
  issued_at?: string | null;
  expires_at?: string | null;
  issued_by_name?: string | null;
  revoked_reason?: string;
}

export interface ExecutiveTaskRecord {
  id: number;
  title: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  due_date: string;
  assigned_to_user_id: number | null;
  assigned_to_name?: string | null;
  department_name?: string | null;
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED';
  created_by_name?: string | null;
}

export interface ManagementMeetingRecord {
  id: number;
  title: string;
  meeting_type: string;
  meeting_date: string;
  location: string;
  agenda: string;
  minutes_summary: string;
  status: string;
  created_by_name?: string | null;
}

export interface StudentWelfareRecord {
  id: number;
  student_id: number;
  student_name?: string;
  student_reg_no?: string;
  class_name?: string;
  record_date: string;
  category: string;
  is_confidential: number;
  summary: string;
  intervention_plan: string;
  follow_up_date: string;
  status: string;
  recorded_by_name?: string;
}

export interface StudentLifecycleEventRecord {
  id: number;
  student_id: number;
  event_type: string;
  from_class_name?: string | null;
  to_class_name?: string | null;
  academic_year_name?: string | null;
  effective_date: string;
  reason: string;
  document_ref: string;
  recorded_by_name?: string;
}

export interface PlatformCurrency {
  id?: number;
  code: string;
  name_en: string;
  name_fr: string;
  symbol: string;
  decimal_precision: number;
  locale: string;
  is_default: number;
  is_active: number;
  sort_order: number;
}

export interface ExchangeRate {
  id: number;
  school_id: number | null;
  base_currency: string;
  quote_currency: string;
  rate: number;
  effective_date: string;
  source: string;
  is_active: number;
  created_at?: string;
}

export interface SchoolCurrencyConfig {
  currency: string;
  symbol: string;
  precision: number;
  locale: string;
  allowedCurrencies: string[];
  multiCurrencyEnabled: boolean;
}

export interface SchoolLanguageConfig {
  defaultLanguage: 'en' | 'fr';
  allowedLanguages: Array<'en' | 'fr'>;
  bilingualEnabled: boolean;
  reportLanguageMode: 'en' | 'fr' | 'bilingual';
  terminologyMode: 'auto' | 'anglophone' | 'francophone' | 'bilingual';
}

export interface GradingScaleBand {
  id?: number;
  minScore: number;
  maxScore: number;
  minInclusive: boolean;
  maxInclusive: boolean;
  gradeLetter: string;
  gpaPoints: number;
  remarkEn: string;
  remarkFr: string;
  descriptionEn?: string;
  descriptionFr?: string;
  isPassing: boolean;
  colorHex?: string;
  sortOrder?: number;
}

export interface GradingScale {
  id: number;
  school_id: number;
  name_en: string;
  name_fr: string;
  education_system: string;
  max_score: number;
  passing_score: number;
  is_default: number;
  is_active: number;
  bands: GradingScaleBand[];
}

export interface CompetencyRemark {
  id?: number;
  code: string;
  labelEn: string;
  labelFr: string;
  descriptionEn: string;
  descriptionFr: string;
  minScore: number;
  maxScore: number;
  sortOrder: number;
}

export interface PerformanceLevel {
  id?: number;
  levelKey: string;
  titleEn: string;
  titleFr: string;
  summaryEn: string;
  summaryFr: string;
  minScore: number;
  maxScore: number;
  sortOrder: number;
}

export interface CommentBankItem {
  id: number;
  categoryId: number;
  code: string;
  commentEn: string;
  commentFr: string;
  tag: string;
  minScore: number | null;
  maxScore: number | null;
  isPositive: boolean;
}

export interface CommentCategory {
  id: number;
  code: string;
  titleEn: string;
  titleFr: string;
  descriptionEn: string;
  descriptionFr: string;
  headerColor: string;
  sortOrder: number;
  items: CommentBankItem[];
}

export interface CoverBlock {
  id: string;
  label: string;
  kind: 'header' | 'banner' | 'title' | 'badge' | 'student_card' | 'footer' | 'photos' | 'text' | 'contact' | 'logo';
  visible: boolean;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  lockAspect?: boolean;
  align?: 'left' | 'center' | 'right';
  fit?: 'cover' | 'contain';
  fontSizePt?: number;
  fontWeight?: 'normal' | 'bold';
  colorHex?: string;
  bgHex?: string;
  customTextEn?: string;
  customTextFr?: string;
}

export interface CoverPageLayout {
  backgroundHex: string;
  borderHex: string;
  borderWidthPt: number;
  marginMm: number;
  paddingMm: number;
  blocks: CoverBlock[];
  photoCaptions?: Record<string, string>;
}

export interface CoverLayoutConfig {
  front: CoverPageLayout;
  back: CoverPageLayout;
}

export interface ReportCardTemplateVersion {
  id: number;
  template_id: number;
  version_number: number;
  label: string;
  created_at: string;
}

export interface TranslationCheckResult {
  complete: boolean;
  missing: string[];
}

export interface ReportCardTemplate {
  id: number;
  name: string;
  templateCode: string;
  headerStyle: string;
  bannerColor: string;
  accentColor: string;
  ministryNameEn: string;
  ministryNameFr: string;
  regionalDelegationEn: string;
  regionalDelegationFr: string;
  divisionalDelegationEn: string;
  divisionalDelegationFr: string;
  schoolMottoEn: string;
  schoolMottoFr: string;
  pageOrder: string[];
  includeFrontCover: boolean;
  includeGradingReference: boolean;
  includeCommentBank: boolean;
  includeConductSection: boolean;
  includeBackCover: boolean;
  backCoverHeadlineEn: string;
  backCoverHeadlineFr: string;
  backCoverBodyEn: string;
  backCoverBodyFr: string;
  backCoverProgrammes: string[];
  footerNoteEn: string;
  footerNoteFr: string;
  coverLayout?: CoverLayoutConfig;
  versionNumber?: number;
}

export interface ParentMeetingRequestRecord {
  id: number;
  school_id: number;
  parent_id: number;
  student_id: number | null;
  target_staff_user_id: number | null;
  preferred_date: string;
  preferred_time: string;
  subject: string;
  notes: string;
  status: string;
  staff_response: string;
  student_name?: string;
  staff_name?: string;
  parent_name?: string;
  parent_phone?: string;
  created_at: string;
  updated_at: string;
}

export interface ConductEvaluation {
  id?: number;
  student_id?: number;
  academic_year_id?: number;
  class_id?: number | null;
  term?: string;
  unjustified_absences: number;
  justified_absences: number;
  late_arrivals: number;
  suspensions: number;
  detention_hours: number;
  conduct_rating: string;
  conduct_comment_en: string;
  conduct_comment_fr: string;
  class_teacher_comment: string;
  principal_comment: string;
  council_decision: string;
}

export interface ReportCardSubjectRow {
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  subjectNameEn: string;
  subjectNameFr: string;
  enrolmentType: string;
  coefficient: number;
  caScore: number;
  classTestScore: number;
  assignmentScore: number;
  practicalScore: number;
  examScore: number;
  totalScore: number;
  maxScore: number;
  percentage: number;
  weightedScore: number;
  gradeLetter: string;
  remarkEn: string;
  remarkFr: string;
  remarks: string;
  competencyCode: string;
  competencyLabelEn: string;
  competencyLabelFr: string;
  colorHex: string;
  isPassing: boolean;
  classMinScore: number | null;
  classMaxScore: number | null;
  classAvgScore: number | null;
  subjectRank: number | null;
  submissionStatus: string;
  hasPractical: boolean;
  hasResult: boolean;
}

export interface ReportCardVersionSummary {
  id: number;
  versionNumber: number;
  workflowStatus: string;
  amendmentReason: string;
  verificationCode: string;
  weightedAverage: number;
  createdAt: string;
  hasPdf: boolean;
  hasDocx?: boolean;
}

export interface ReportCardPacket {
  recordId: number | null;
  versionNumber: number;
  workflowStatus: string;
  amendmentReason: string;
  returnReason: string;
  verificationCode: string;
  verificationStatus: string;
  qrPayload: string;
  snapshotHash: string;
  documentSha256: string;
  publishedAt: string | null;
  term: string;
  academicYearId: number | null;
  academicYearName: string;
  languageMode: 'en' | 'fr' | 'bilingual';
  terminologyMode: 'anglophone' | 'francophone' | 'bilingual';
  designProfile?: 'NURSERY' | 'PRIMARY' | 'SECONDARY_TECHNICAL' | 'SECONDARY_GENERAL';
  designTheme?: {
    profile: 'NURSERY' | 'PRIMARY' | 'SECONDARY_TECHNICAL' | 'SECONDARY_GENERAL';
    templateCode: string;
    templateName: string;
    bannerColor: string;
    accentColor: string;
    secondaryAccentHex: string;
    surfaceBgHex: string;
    borderHex: string;
    badgeBgHex: string;
    bannerSubtextHex: string;
    headerBorderStyle: 'solid' | 'double' | 'rounded';
    headerTagEn: string;
    headerTagFr: string;
    titleEn: string;
    titleFr: string;
    subtitleEn: string;
    subtitleFr: string;
    isGolden: boolean;
  };
  nurseryAssessments?: Array<{
    areaNameEn: string;
    areaNameFr: string;
    category: string;
    indicatorCode: string;
    indicatorLabelEn: string;
    indicatorLabelFr: string;
    colorHex: string;
    teacherComment: string;
  }>;
  currency: {
    code: string;
    symbol: string;
    precision: number;
    locale: string;
  };
  school: {
    id: number;
    name: string;
    shortName: string;
    slogan: string;
    country: string;
    city: string;
    region: string;
    division: string;
    address: string;
    postalAddress: string;
    phone: string;
    email: string;
    website: string;
    registrationNumber: string;
    authorizationRef: string;
    authorizedSignatoryName: string;
    authorizedSignatoryTitle: string;
    issuerDeclaration: string;
  };
  student: {
    id: number;
    fullName: string;
    studentRegNo: string;
    dateOfBirth: string;
    placeOfBirth: string;
    gender: string;
    nationality: string;
    classId: number | null;
    className: string;
    classBadgeLabel: string;
    academicSection: string;
    educationSystem: string;
    pathwayType: string;
    tradeOrStreamLabel: string;
    parentName: string;
    parentPhone: string;
    guardianPhone: string;
    parentEmail: string;
    photoDocumentId: number | null;
    photoDownloadUrl: string | null;
  };
  summary: {
    subjectCount: number;
    totalCoefficient: number;
    totalWeightedScore: number;
    weightedAverage: number;
    annualAverage: number | null;
    overallGradeLetter: string;
    overallRemarkEn: string;
    overallRemarkFr: string;
    overallCompetencyCode: string;
    classRank: number | null;
    classSize: number;
    classAverage: number | null;
    classHighestAvg: number | null;
    classLowestAvg: number | null;
  };
  conduct: {
    unjustifiedAbsences: number;
    justifiedAbsences: number;
    lateArrivals: number;
    suspensions: number;
    detentionHours: number;
    conductRating: string;
    conductCommentEn: string;
    conductCommentFr: string;
    classTeacherComment: string;
    principalComment: string;
    councilDecision: string;
  };
  subjects: ReportCardSubjectRow[];
  gradingScale: {
    id: number | null;
    nameEn: string;
    nameFr: string;
    maxScore: number;
    passingScore: number;
    bands: GradingScaleBand[];
  };
  competencyRemarks: CompetencyRemark[];
  performanceLevels: PerformanceLevel[];
  commentCategories: CommentCategory[];
  template: ReportCardTemplate;
  brandingAssets: Record<
    string,
    {
      id: number;
      assetType: string;
      url: string;
      storedFilename: string;
      mimeType: string;
      originalFilename: string;
    }
  >;
  signatures: Array<{
    id: number;
    adminUserId: number;
    fullName: string;
    designation: string;
    version: number;
    signatureDate: string;
    storedFilename: string;
    imageUrl: string;
  }>;
  versions: ReportCardVersionSummary[];
}
