import crypto from 'crypto';
import { db } from '../db.ts';

export interface PermissionDef {
  permission_key: string;
  module_key: string;
  action_key: string;
  label_en: string;
  label_fr: string;
  description: string;
  is_sensitive: number;
}

export interface PortalConfigDef {
  portal_key: string;
  title_en: string;
  title_fr: string;
  description: string;
  route_slug: string;
  allowed_modules: string[];
  allowed_widgets: string[];
}

export interface SystemRoleTemplate {
  code: string;
  name_en: string;
  name_fr: string;
  description: string;
  portal_key: string;
  hierarchy_level: number;
  permissions: string[];
}

export const KNOWN_PORTAL_KEYS = [
  'super_admin',
  'executive_admin',
  'principal_portal',
  'vice_principal_portal',
  'bursar_portal',
  'secretary_portal',
  'discipline_portal',
  'welfare_portal',
  'security_portal',
  'hod_portal',
  'exam_officer_portal',
  'academic_coordinator_portal',
  'hr_portal',
  'inventory_portal',
  'library_portal',
  'health_portal',
  'transport_portal',
  'boarding_portal',
  'ict_portal',
  'teacher_portal',
  'nursery_portal',
  'primary_portal',
  'parent_portal',
  'student_portal',
  'staff_workspace',
] as const;

export const DEFAULT_PORTAL_ROUTE_SLUGS: Record<string, string> = {
  super_admin: '/super-admin',
  executive_admin: '/executive-admin',
  principal_portal: '/principal',
  vice_principal_portal: '/vice-principal',
  bursar_portal: '/bursar',
  secretary_portal: '/secretary',
  discipline_portal: '/discipline-master',
  welfare_portal: '/welfare',
  security_portal: '/security',
  hod_portal: '/hod',
  exam_officer_portal: '/exam-officer',
  academic_coordinator_portal: '/academic-coordinator',
  hr_portal: '/hr',
  inventory_portal: '/inventory',
  library_portal: '/library',
  health_portal: '/health',
  transport_portal: '/transport',
  boarding_portal: '/boarding',
  ict_portal: '/ict',
  teacher_portal: '/teacher',
  nursery_portal: '/nursery',
  primary_portal: '/primary',
  parent_portal: '/parent',
  student_portal: '/student',
  staff_workspace: '/staff',
};

export const DEFAULT_PORTAL_CONFIGS: PortalConfigDef[] = [
  {
    portal_key: 'super_admin',
    title_en: 'Platform Super Administration Headquarters',
    title_fr: 'Quartier Général Super Administration',
    description: 'Full multi-tenant platform authority, RBAC governance, user provisioning, cloud infrastructure, and SaaS control.',
    route_slug: '/super-admin',
    allowed_modules: ['saas_control', 'infrastructure_cloud', 'rbac_center', 'user_provisioning', 'org_structure', 'overview', 'finance', 'academics', 'operations', 'inventory', 'security', 'secretary', 'discipline', 'hr_payroll', 'audit', 'reports'],
    allowed_widgets: ['platform_kpis', 'portal_alerts', 'tenant_health', 'audit_stream', 'revenue_overview'],
  },
  {
    portal_key: 'executive_admin',
    title_en: 'School Executive Administration Portal',
    title_fr: 'Portail Direction Générale Établissement',
    description: 'Proprietor and School Administrator control center across academics, finance, staff, and campus operations.',
    route_slug: '/executive-admin',
    allowed_modules: ['overview', 'rbac_center', 'user_provisioning', 'org_structure', 'verify_payments', 'fees_config', 'admissions_ocr', 'academics', 'teachers_marks', 'operations', 'hr_staff', 'hr_payroll', 'inventory', 'security', 'secretary', 'discipline', 'reports', 'audit', 'settings'],
    allowed_widgets: ['enrollment_kpis', 'finance_summary', 'approvals_queue', 'staff_attendance', 'audit_stream'],
  },
  {
    portal_key: 'principal_portal',
    title_en: 'Principal Command Portal',
    title_fr: 'Portail du Chef d’Établissement',
    description: 'Academic oversight, approvals, staff performance, financial authorization summary, discipline escalation, and executive reporting.',
    route_slug: '/principal',
    allowed_modules: ['overview', 'academics', 'teachers_marks', 'approvals', 'executive_tasks', 'hr_staff', 'discipline', 'welfare', 'secretary', 'inventory', 'security', 'finance_overview', 'reports', 'audit', 'messaging'],
    allowed_widgets: ['academic_performance', 'approvals_queue', 'discipline_summary', 'finance_summary', 'executive_tasks'],
  },
  {
    portal_key: 'vice_principal_portal',
    title_en: 'Vice Principal Academic & Operations Portal',
    title_fr: 'Portail du Censeur / Vice-Principal',
    description: 'Timetables, curriculum coverage, teacher supervision, marks verification, report card exports, student attendance, and leave coordination.',
    route_slug: '/vice-principal',
    allowed_modules: ['academics', 'students_registry', 'teachers_marks', 'report_cards', 'timetable', 'curriculum_trades', 'operations', 'discipline', 'welfare', 'leave_requests', 'executive_tasks', 'reports', 'messaging'],
    allowed_widgets: ['marks_progress', 'attendance_today', 'timetable_overview', 'leave_queue', 'executive_tasks'],
  },
  {
    portal_key: 'bursar_portal',
    title_en: 'Bursar & School Finance Portal',
    title_fr: 'Portail Économat & Finance Scolaire',
    description: 'Tuition fee structures, Mobile Money verification, official PDF receipts, cashbook expenditures, debtors, payroll & purchase review.',
    route_slug: '/bursar',
    allowed_modules: ['verify_payments', 'momo_config', 'fees_config', 'receipts', 'expenses', 'hr_payroll', 'purchase_requests', 'financial_reports', 'reminders', 'messaging'],
    allowed_widgets: ['collections_summary', 'pending_momo_verifications', 'expense_cashbook', 'debtor_aging', 'payroll_status'],
  },
  {
    portal_key: 'secretary_portal',
    title_en: 'School Secretary & Registry Portal',
    title_fr: 'Portail Secrétariat & Registre Scolaire',
    description: 'Admissions registration, student files, approved report card exports (PDF/Word), parent communication, correspondence registry, certificates/attestations, and official notices.',
    route_slug: '/secretary',
    allowed_modules: ['admissions_ocr', 'students_registry', 'report_cards', 'correspondence', 'certificates', 'parent_meetings', 'announcements', 'events', 'messaging'],
    allowed_widgets: ['pending_admissions', 'correspondence_inbox', 'certificates_issued', 'meeting_requests'],
  },
  {
    portal_key: 'discipline_portal',
    title_en: 'Discipline Master & Conduct Portal',
    title_fr: 'Portail Surveillance Générale & Discipline',
    description: 'Student conduct incidents, hearings, lateness/absenteeism monitoring, parent summons, suspension recommendations, and welfare escalation.',
    route_slug: '/discipline-master',
    allowed_modules: ['discipline', 'attendance', 'welfare', 'parent_meetings', 'approvals', 'security_incidents', 'messaging'],
    allowed_widgets: ['open_incidents', 'repeat_absences', 'welfare_cases', 'parent_summons'],
  },
  {
    portal_key: 'welfare_portal',
    title_en: 'Student Welfare, Counseling & Health Portal',
    title_fr: 'Portail Suivi Social, Santé & Bien-Être',
    description: 'Student counseling interventions, clinic records, special-needs care, lifecycle tracking, and parent support coordination.',
    route_slug: '/welfare',
    allowed_modules: ['welfare', 'parent_meetings', 'students_registry', 'discipline', 'messaging'],
    allowed_widgets: ['welfare_cases', 'meeting_requests', 'announcements'],
  },
  {
    portal_key: 'security_portal',
    title_en: 'Campus Security & Gate Control Portal',
    title_fr: 'Portail Sécurité & Contrôle d’Accès',
    description: 'Duty rosters, visitor & vehicle check-in/out badges, authorized student pickups, campus patrols, lost & found, and emergency incidents.',
    route_slug: '/security',
    allowed_modules: ['security_visitors', 'security_pickups', 'security_patrols', 'security_incidents', 'announcements'],
    allowed_widgets: ['visitors_onsite', 'active_incidents', 'pickup_logs', 'patrol_checklist'],
  },
  {
    portal_key: 'hod_portal',
    title_en: 'Head of Department Workspace',
    title_fr: 'Espace Chef de Département',
    description: 'Departmental teachers, subject coverage, marks moderation, resource distribution, and purchase requests.',
    route_slug: '/hod',
    allowed_modules: ['academics', 'teachers_marks', 'curriculum_trades', 'resources', 'purchase_requests', 'executive_tasks', 'messaging'],
    allowed_widgets: ['dept_marks_progress', 'dept_staff', 'dept_requests'],
  },
  {
    portal_key: 'exam_officer_portal',
    title_en: 'Examinations & Report Card Moderation Portal',
    title_fr: 'Portail Examens & Contrôle des Notes',
    description: 'Marks submission tracking, grade moderation, merit rankings, report card verification, and anti-fraud scanner.',
    route_slug: '/exam-officer',
    allowed_modules: ['teachers_marks', 'academics', 'report_scanner', 'certificates', 'reports', 'messaging'],
    allowed_widgets: ['marks_progress', 'rankings_summary', 'scanner_alerts'],
  },
  {
    portal_key: 'academic_coordinator_portal',
    title_en: 'Academic Coordinator Portal',
    title_fr: 'Portail Coordination Pédagogique',
    description: 'Pathways, streams, technical trades, curriculum versioning, timetables, and academic progress monitoring.',
    route_slug: '/academic-coordinator',
    allowed_modules: ['academic_structure', 'curriculum_trades', 'timetable', 'teachers_marks', 'resources', 'reports', 'messaging'],
    allowed_widgets: ['curriculum_status', 'marks_progress', 'timetable_overview'],
  },
  {
    portal_key: 'hr_portal',
    title_en: 'Human Resources & Payroll Portal',
    title_fr: 'Portail Ressources Humaines & Paie',
    description: 'Staff lifecycle, contracts, duty post assignments, attendance logs, leave approvals, and restricted payroll runs.',
    route_slug: '/hr',
    allowed_modules: ['hr_staff', 'hr_payroll', 'staff_attendance', 'leave_requests', 'departments', 'messaging'],
    allowed_widgets: ['staff_headcount', 'pending_leaves', 'payroll_summary'],
  },
  {
    portal_key: 'inventory_portal',
    title_en: 'Inventory, Stores & Procurement Portal',
    title_fr: 'Portail Stocks, Équipements & Achats',
    description: 'Consumables & asset register, low-stock alerts, stock movements, supplier directory, and procurement requests.',
    route_slug: '/inventory',
    allowed_modules: ['inventory', 'suppliers', 'purchase_requests', 'messaging'],
    allowed_widgets: ['low_stock_alerts', 'pending_purchases', 'asset_valuation'],
  },
  {
    portal_key: 'library_portal',
    title_en: 'Library & Learning Resources Portal',
    title_fr: 'Portail Bibliothèque & Ressources',
    description: 'Book catalog, student borrowing & returns, overdue follow-up, and digital learning materials.',
    route_slug: '/library',
    allowed_modules: ['library', 'resources', 'messaging'],
    allowed_widgets: ['active_loans', 'overdue_books', 'catalog_stats'],
  },
  {
    portal_key: 'health_portal',
    title_en: 'School Infirmary & Health Portal',
    title_fr: 'Portail Infirmerie & Santé Scolaire',
    description: 'Student clinic visits, health alerts, medical welfare follow-up, and emergency parent contact logs.',
    route_slug: '/health',
    allowed_modules: ['welfare', 'students_registry', 'messaging'],
    allowed_widgets: ['welfare_cases', 'clinic_visits', 'parent_contacts'],
  },
  {
    portal_key: 'transport_portal',
    title_en: 'Transport & Fleet Logistics Portal',
    title_fr: 'Portail Transport Scolaire & Flotte',
    description: 'School bus routes, vehicle assignments, driver rosters, pickup safety logs, and campus transport alerts.',
    route_slug: '/transport',
    allowed_modules: ['campus_ops', 'students_registry', 'security_pickups', 'messaging'],
    allowed_widgets: ['active_routes', 'pickup_logs', 'fleet_alerts'],
  },
  {
    portal_key: 'boarding_portal',
    title_en: 'Boarding House & Dormitory Portal',
    title_fr: 'Portail Internat & Dortoirs',
    description: 'Dormitory allocations, roll calls, exeat/weekend passes, conduct logs, and student welfare oversight.',
    route_slug: '/boarding',
    allowed_modules: ['campus_ops', 'discipline', 'welfare', 'students_registry', 'messaging'],
    allowed_widgets: ['dorm_occupancy', 'welfare_cases', 'conduct_alerts'],
  },
  {
    portal_key: 'ict_portal',
    title_en: 'ICT, Labs & Digital Systems Portal',
    title_fr: 'Portail TIC, Laboratoires & Systèmes Numériques',
    description: 'Computer & science lab inventory, report card template configuration, anti-fraud scanner, and technical support.',
    route_slug: '/ict',
    allowed_modules: ['inventory', 'report_cards', 'report_scanner', 'resources', 'messaging'],
    allowed_widgets: ['lab_assets', 'scanner_alerts', 'support_tasks'],
  },
  {
    portal_key: 'teacher_portal',
    title_en: 'Teacher Classroom & Assessment Portal',
    title_fr: 'Portail Enseignant',
    description: 'Assigned classes & subjects, mark entry & submissions, attendance register, timetable, and parent messaging.',
    route_slug: '/teacher',
    allowed_modules: ['teacher_classes', 'teacher_marks', 'attendance', 'timetable', 'resources', 'messaging'],
    allowed_widgets: ['assigned_classes', 'marks_deadlines', 'returned_alerts'],
  },
  {
    portal_key: 'nursery_portal',
    title_en: 'Nursery School & Early Childhood Portal',
    title_fr: 'Portail Enseignement Maternel',
    description: 'Nursery classes, learning areas, qualitative assessments, daily attendance, authorized check-in/out logs, and parent progress reports.',
    route_slug: '/nursery',
    allowed_modules: ['nursery', 'nursery_attendance', 'nursery_collection_logs', 'nursery_assessments', 'nursery_report_cards', 'promotions', 'messaging'],
    allowed_widgets: ['nursery_attendance_today', 'collection_logs', 'qualitative_progress'],
  },
  {
    portal_key: 'primary_portal',
    title_en: 'Primary School Management Portal',
    title_fr: 'Portail Enseignement Primaire',
    description: 'Primary Classes 1–6 & streams, subjects, lesson plans, homework, weighted CA/exams, A4 report cards, and progression tracking.',
    route_slug: '/primary',
    allowed_modules: ['primary', 'primary_subjects', 'primary_lesson_plans', 'primary_homework', 'primary_exams', 'primary_report_cards', 'promotions', 'messaging'],
    allowed_widgets: ['primary_attendance_today', 'homework_due', 'primary_results_progress'],
  },
  {
    portal_key: 'parent_portal',
    title_en: 'Parent & Guardian Portal',
    title_fr: 'Portail Parent / Tuteur',
    description: 'Admissions tracking, children academics & attendance, fee invoices & Mobile Money proof submission, receipts, and meeting requests.',
    route_slug: '/parent',
    allowed_modules: ['parent_children', 'parent_admissions', 'parent_fees', 'parent_meetings', 'messaging'],
    allowed_widgets: ['children_cards', 'fee_balances', 'upcoming_events'],
  },
  {
    portal_key: 'student_portal',
    title_en: 'Student Learning Portal',
    title_fr: 'Portail Élève',
    description: 'Personal timetable, published report cards & results, attendance, fee summary, resources, and staff messaging.',
    route_slug: '/student',
    allowed_modules: ['student_profile', 'student_timetable', 'student_results', 'student_attendance', 'resources', 'messaging'],
    allowed_widgets: ['today_timetable', 'latest_results', 'attendance_summary'],
  },
  {
    portal_key: 'staff_workspace',
    title_en: 'Configurable Duty Workspace',
    title_fr: 'Espace Fonctionnel Configurable',
    description: 'Dynamic permission-driven staff workspace rendering only modules explicitly authorized for this duty post.',
    route_slug: '/staff',
    allowed_modules: ['overview', 'messaging', 'announcements', 'events'],
    allowed_widgets: ['authorized_modules', 'executive_tasks', 'announcements'],
  },
];

export const RBAC_PERMISSIONS_CATALOG: PermissionDef[] = [
  // Dashboard & Analytics
  { permission_key: 'dashboard:view', module_key: 'dashboard', action_key: 'view', label_en: 'View school executive summary', label_fr: 'Voir le tableau de bord', description: 'Access top-level school KPIs and activity summaries', is_sensitive: 0 },
  { permission_key: 'reports:view', module_key: 'reports', action_key: 'view', label_en: 'View institutional reports & exports', label_fr: 'Consulter les rapports', description: 'Generate academic, operational, and attendance reports', is_sensitive: 0 },
  { permission_key: 'audit:view', module_key: 'audit', action_key: 'view', label_en: 'View system & compliance audit logs', label_fr: 'Consulter le journal d’audit', description: 'Inspect immutable activity trails across modules', is_sensitive: 1 },

  // User Provisioning & RBAC
  { permission_key: 'rbac:manage', module_key: 'rbac', action_key: 'manage', label_en: 'Manage roles, permissions & portals', label_fr: 'Gérer les rôles et portails', description: 'Create/clone roles, toggle permissions, and bind duty portals', is_sensitive: 1 },
  { permission_key: 'users:view', module_key: 'users', action_key: 'view', label_en: 'View user accounts & login status', label_fr: 'Voir les comptes utilisateurs', description: 'List school accounts and role assignments', is_sensitive: 0 },
  { permission_key: 'users:provision', module_key: 'users', action_key: 'provision', label_en: 'Create, suspend & reset user accounts', label_fr: 'Créer et gérer les accès', description: 'Provision logins, force password resets, and activate/suspend users', is_sensitive: 1 },

  // Organization, Duty Posts & Departments
  { permission_key: 'org:view', module_key: 'departments', action_key: 'view', label_en: 'View departments & duty posts', label_fr: 'Voir l’organigramme', description: 'View campus departments, reporting lines, and duty posts', is_sensitive: 0 },
  { permission_key: 'org:manage', module_key: 'departments', action_key: 'manage', label_en: 'Configure departments & duty posts', label_fr: 'Configurer départements & postes', description: 'Create/edit departments, duty posts, and reporting hierarchy', is_sensitive: 1 },

  // Staff & HR / Payroll
  { permission_key: 'staff:view', module_key: 'staff', action_key: 'view', label_en: 'View staff directory & profiles', label_fr: 'Voir le personnel', description: 'Read staff profiles, qualifications, and assignments', is_sensitive: 0 },
  { permission_key: 'staff:manage', module_key: 'staff', action_key: 'manage', label_en: 'Manage staff records & attendance', label_fr: 'Gérer le personnel et présences', description: 'Add/edit staff records, contracts, attendance, and leave approvals', is_sensitive: 1 },
  { permission_key: 'payroll:view', module_key: 'payroll', action_key: 'view', label_en: 'View restricted staff payroll', label_fr: 'Voir la paie (restreint)', description: 'Access confidential salary and payroll ledger', is_sensitive: 1 },
  { permission_key: 'payroll:manage', module_key: 'payroll', action_key: 'manage', label_en: 'Prepare & approve staff payroll', label_fr: 'Gérer et valider la paie', description: 'Generate monthly pay runs, allowances, deductions, and payment status', is_sensitive: 1 },

  // Academics, Structure, Marks & Exams
  { permission_key: 'academics:view', module_key: 'academics', action_key: 'view', label_en: 'View classes, curriculum & timetables', label_fr: 'Voir la structure académique', description: 'Read academic years, classes, subjects, pathways, and timetables', is_sensitive: 0 },
  { permission_key: 'academics:manage', module_key: 'academics', action_key: 'manage', label_en: 'Configure classes, curriculum & timetables', label_fr: 'Configurer classes & emplois du temps', description: 'Manage academic years, classes, trades, streams, subjects, and timetables', is_sensitive: 1 },
  { permission_key: 'marks:enter', module_key: 'marks', action_key: 'enter', label_en: 'Enter & submit student marks', label_fr: 'Saisir les notes élèves', description: 'Record CA, tests, practicals, and exam scores for assigned classes', is_sensitive: 0 },
  { permission_key: 'marks:review', module_key: 'marks', action_key: 'review', label_en: 'Moderate, approve & publish marks', label_fr: 'Valider et publier les notes', description: 'Approve teacher submissions, lock report cards, and verify scans', is_sensitive: 1 },
  { permission_key: 'report_cards:configure', module_key: 'academics', action_key: 'configure', label_en: 'Configure report card templates, grading scales & comment bank', label_fr: 'Configurer bulletins, barèmes et banque d’appréciations', description: 'Customize multi-page report card design, grading scales, competency descriptors, and comment bank', is_sensitive: 1 },
  { permission_key: 'report_cards:approve', module_key: 'academics', action_key: 'approve', label_en: 'Verify & approve student report cards', label_fr: 'Vérifier et approuver les bulletins', description: 'Verify and approve submitted report card packets before publication', is_sensitive: 1 },
  { permission_key: 'report_cards:publish', module_key: 'academics', action_key: 'publish', label_en: 'Publish & amend official report cards', label_fr: 'Publier et amender les bulletins officiels', description: 'Freeze and publish versioned official A4 PDF report cards or initiate amended versions', is_sensitive: 1 },
  { permission_key: 'report_cards:export', module_key: 'academics', action_key: 'export', label_en: 'Export official student report cards (PDF & Word)', label_fr: 'Exporter les bulletins officiels (PDF et Word)', description: 'Download approved or published student report cards in A4 PDF and editable Word (.docx) formats', is_sensitive: 0 },

  // Students & Admissions
  { permission_key: 'students:view', module_key: 'students', action_key: 'view', label_en: 'View student profiles & academic history', label_fr: 'Voir les dossiers élèves', description: 'Search and view enrolled student records', is_sensitive: 0 },
  { permission_key: 'students:manage', module_key: 'students', action_key: 'manage', label_en: 'Manage student enrollment & lifecycle', label_fr: 'Gérer inscriptions & parcours', description: 'Enroll, edit, promote, transfer, suspend, or graduate students', is_sensitive: 1 },
  { permission_key: 'admissions:view', module_key: 'admissions', action_key: 'view', label_en: 'View admission applications', label_fr: 'Voir les demandes d’admission', description: 'Inspect online student applications and documents', is_sensitive: 0 },
  { permission_key: 'admissions:manage', module_key: 'admissions', action_key: 'manage', label_en: 'Review & approve admissions', label_fr: 'Traiter les admissions', description: 'Approve, reject, or request corrections on student applications', is_sensitive: 1 },

  // Finance, Mobile Money, Expenses & Adjustments
  { permission_key: 'finance:view', module_key: 'finance', action_key: 'view', label_en: 'View fee schedules, invoices & ledgers', label_fr: 'Consulter la situation financière', description: 'Inspect student balances, collection reports, and financial ledger', is_sensitive: 1 },
  { permission_key: 'finance:verify', module_key: 'finance', action_key: 'verify', label_en: 'Verify Mobile Money payments & issue receipts', label_fr: 'Vérifier les paiements & reçus', description: 'Approve/reject MoMo/OM proofs and issue official PDF receipts', is_sensitive: 1 },
  { permission_key: 'finance:configure', module_key: 'finance', action_key: 'configure', label_en: 'Configure fee schedules, installments & accounts', label_fr: 'Paramétrer frais & comptes MoMo', description: 'Manage fee rules, installment policies, discounts, and MoMo wallets', is_sensitive: 1 },
  { permission_key: 'finance:reverse', module_key: 'finance', action_key: 'reverse', label_en: 'Approve fee waivers, refunds & reversals', label_fr: 'Valider avoirs & annulations', description: 'Authorize audited reversals, exemptions, and refunds', is_sensitive: 1 },
  { permission_key: 'expenses:manage', module_key: 'expenses', action_key: 'manage', label_en: 'Record & manage school expenses', label_fr: 'Gérer les dépenses de l’école', description: 'Log cashbook outflows, supplier settlements, and expense categories', is_sensitive: 1 },

  // Inventory & Procurement
  { permission_key: 'inventory:view', module_key: 'inventory', action_key: 'view', label_en: 'View inventory items & suppliers', label_fr: 'Consulter les stocks', description: 'View stock balances, low-stock alerts, and procurement queue', is_sensitive: 0 },
  { permission_key: 'inventory:manage', module_key: 'inventory', action_key: 'manage', label_en: 'Manage stock movements & purchase requests', label_fr: 'Gérer stocks et achats', description: 'Create items, record stock in/out, and raise purchase requests', is_sensitive: 0 },
  { permission_key: 'procurement:approve', module_key: 'inventory', action_key: 'approve', label_en: 'Approve purchase orders & expenditures', label_fr: 'Approuver les bons d’achat', description: 'Authorize departmental purchase requests', is_sensitive: 1 },

  // Discipline & Welfare
  { permission_key: 'discipline:view', module_key: 'discipline', action_key: 'view', label_en: 'View student conduct & attendance registers', label_fr: 'Voir la discipline', description: 'Inspect disciplinary records and attendance logs', is_sensitive: 0 },
  { permission_key: 'discipline:manage', module_key: 'discipline', action_key: 'manage', label_en: 'Manage discipline incidents & hearings', label_fr: 'Gérer les dossiers disciplinaires', description: 'Record incidents, actions, parent notifications, and suspension requests', is_sensitive: 1 },
  { permission_key: 'welfare:view', module_key: 'welfare', action_key: 'view', label_en: 'View student welfare & counseling records', label_fr: 'Voir le suivi social & santé', description: 'Access counseling, clinic, and student support records', is_sensitive: 1 },
  { permission_key: 'welfare:manage', module_key: 'welfare', action_key: 'manage', label_en: 'Manage welfare & counseling interventions', label_fr: 'Gérer le suivi social', description: 'Log confidential welfare records and follow-up plans', is_sensitive: 1 },

  // Security & Gate Control
  { permission_key: 'security:view', module_key: 'security', action_key: 'view', label_en: 'View campus security logs & visitors', label_fr: 'Voir la sécurité du campus', description: 'Inspect visitor register, patrols, pickups, and incident logs', is_sensitive: 0 },
  { permission_key: 'security:manage', module_key: 'security', action_key: 'manage', label_en: 'Operate gate check-in, patrols & security alerts', label_fr: 'Gérer entrées, rondes & incidents', description: 'Check in/out visitors, verify pickups, log patrols and incidents', is_sensitive: 0 },

  // Secretary, Correspondence, Certificates & Campus Ops
  { permission_key: 'secretary:view', module_key: 'secretary', action_key: 'view', label_en: 'View correspondence & certificate registry', label_fr: 'Voir courriers & attestations', description: 'Access incoming/outgoing mail log and issued attestations', is_sensitive: 0 },
  { permission_key: 'secretary:manage', module_key: 'secretary', action_key: 'manage', label_en: 'Manage correspondence, certificates & meetings', label_fr: 'Gérer secrétariat & attestations', description: 'Log mail, issue numbered attestations, and schedule parent meetings', is_sensitive: 0 },

  // Executive Tasks, Approvals, Library, Transport, Boarding, Messaging, Settings
  { permission_key: 'approvals:manage', module_key: 'dashboard', action_key: 'approve', label_en: 'Review cross-department approval requests', label_fr: 'Valider les demandes d’approbation', description: 'Approve or reject escalated financial, HR, purchase, or discipline requests', is_sensitive: 1 },
  { permission_key: 'tasks:manage', module_key: 'dashboard', action_key: 'tasks', label_en: 'Assign executive tasks & management meetings', label_fr: 'Gérer tâches et réunions', description: 'Create executive directives, meetings, and minutes', is_sensitive: 0 },
  { permission_key: 'library:manage', module_key: 'library', action_key: 'manage', label_en: 'Manage library catalog & student loans', label_fr: 'Gérer la bibliothèque', description: 'Manage books, borrowing, and returns', is_sensitive: 0 },
  { permission_key: 'campus_ops:manage', module_key: 'transport', action_key: 'manage', label_en: 'Manage transport routes & boarding', label_fr: 'Gérer transport et internat', description: 'Manage school bus routes and dormitory allocations', is_sensitive: 0 },
  { permission_key: 'messaging:use', module_key: 'messaging', action_key: 'use', label_en: 'Send & receive internal portal messages', label_fr: 'Utiliser la messagerie interne', description: 'Communicate securely within school tenant', is_sensitive: 0 },
  { permission_key: 'settings:manage', module_key: 'settings', action_key: 'manage', label_en: 'Manage school settings, modules & public website', label_fr: 'Configurer établissement & site web', description: 'Edit school profile, branding, module toggles, and CMS pages', is_sensitive: 1 },

  // Multi-Level Education (Nursery, Primary, Secondary & Progression)
  { permission_key: 'education_levels:manage', module_key: 'academics', action_key: 'manage_levels', label_en: 'Configure education levels & school assignments', label_fr: 'Configurer les niveaux d’enseignement', description: 'Create/edit education levels, assign levels to schools, and manage global defaults', is_sensitive: 1 },
  { permission_key: 'nursery:view', module_key: 'nursery', action_key: 'view', label_en: 'View Nursery classes, attendance & assessments', label_fr: 'Consulter la section maternelle', description: 'Inspect Nursery classes, learning areas, attendance, and qualitative reports', is_sensitive: 0 },
  { permission_key: 'nursery:manage', module_key: 'nursery', action_key: 'manage', label_en: 'Manage Nursery operations, collection & qualitative reports', label_fr: 'Gérer le maternel, collectes et bilans qualitatifs', description: 'Manage Nursery classes, learners, learning areas, check-in/out logs, qualitative assessments, and reports', is_sensitive: 1 },
  { permission_key: 'primary:view', module_key: 'primary', action_key: 'view', label_en: 'View Primary classes, homework & assessments', label_fr: 'Consulter le cycle primaire', description: 'Inspect Primary classes, subjects, homework, lesson plans, and reports', is_sensitive: 0 },
  { permission_key: 'primary:manage', module_key: 'primary', action_key: 'manage', label_en: 'Manage Primary classes, exams, homework & report cards', label_fr: 'Gérer le primaire, devoirs, examens et bulletins', description: 'Manage Primary classes/streams, subjects, lesson plans, homework, weighted marks, and report cards', is_sensitive: 1 },
  { permission_key: 'promotions:view', module_key: 'promotions', action_key: 'view', label_en: 'View student progression & promotion history', label_fr: 'Voir les passages et promotions', description: 'View promotion candidates, recommendations, and progression ledger', is_sensitive: 0 },
  { permission_key: 'promotions:approve', module_key: 'promotions', action_key: 'approve', label_en: 'Approve student promotions, repetitions & transfers', label_fr: 'Approuver les promotions et redoublements', description: 'Approve or reject promotion/progression requests across Nursery, Primary, and Secondary', is_sensitive: 1 },
  { permission_key: 'medical:view', module_key: 'welfare', action_key: 'medical_view', label_en: 'View restricted student medical & allergy information', label_fr: 'Voir les informations médicales restreintes', description: 'Decrypt and view confidential student allergy, blood group, and special needs information', is_sensitive: 1 },
];

const ALL_SCHOOL_EXEC_PERMS = RBAC_PERMISSIONS_CATALOG.map((p) => p.permission_key);

export const SYSTEM_ROLE_TEMPLATES: SystemRoleTemplate[] = [
  {
    code: 'platform_super_admin',
    name_en: 'Platform Super Administrator',
    name_fr: 'Super Administrateur Plateforme',
    description: 'Full multi-tenant platform, RBAC, provisioning, infrastructure, and school override authority.',
    portal_key: 'super_admin',
    hierarchy_level: 100,
    permissions: ALL_SCHOOL_EXEC_PERMS,
  },
  {
    code: 'school_owner',
    name_en: 'School Proprietor / Owner',
    name_fr: 'Promoteur / Fondateur',
    description: 'Complete school governance across all academic, financial, HR, security, and operational modules.',
    portal_key: 'executive_admin',
    hierarchy_level: 95,
    permissions: ALL_SCHOOL_EXEC_PERMS,
  },
  {
    code: 'principal',
    name_en: 'Principal / Head of School',
    name_fr: 'Chef d’Établissement / Proviseur',
    description: 'Executive school authority overseeing academics, staff, approvals, finance summary, discipline, and reports.',
    portal_key: 'principal_portal',
    hierarchy_level: 90,
    permissions: ALL_SCHOOL_EXEC_PERMS,
  },
  {
    code: 'school_administrator',
    name_en: 'School Administrator',
    name_fr: 'Administrateur Scolaire',
    description: 'Delegated campus administration covering structure, admissions, operations, inventory, and reporting.',
    portal_key: 'executive_admin',
    hierarchy_level: 85,
    permissions: [
      'dashboard:view', 'reports:view', 'audit:view', 'users:view', 'users:provision', 'org:view', 'org:manage',
      'staff:view', 'staff:manage', 'academics:view', 'academics:manage', 'marks:review',
      'report_cards:configure', 'report_cards:approve', 'report_cards:publish', 'report_cards:export',
      'students:view', 'students:manage', 'admissions:view', 'admissions:manage',
      'finance:view', 'inventory:view', 'inventory:manage', 'procurement:approve',
      'discipline:view', 'discipline:manage', 'welfare:view', 'security:view', 'security:manage',
      'secretary:view', 'secretary:manage', 'approvals:manage', 'tasks:manage',
      'library:manage', 'campus_ops:manage', 'messaging:use', 'settings:manage',
    ],
  },
  {
    code: 'vice_principal',
    name_en: 'Vice Principal / Dean of Studies',
    name_fr: 'Censeur / Vice-Principal',
    description: 'Academic coordination, timetables, teacher supervision, marks moderation, report card exports, discipline escalation, and leaves.',
    portal_key: 'vice_principal_portal',
    hierarchy_level: 80,
    permissions: [
      'dashboard:view', 'reports:view', 'org:view', 'staff:view', 'academics:view', 'academics:manage',
      'marks:review', 'report_cards:configure', 'report_cards:approve', 'report_cards:publish', 'report_cards:export',
      'students:view', 'students:manage', 'admissions:view',
      'discipline:view', 'discipline:manage', 'welfare:view', 'welfare:manage',
      'approvals:manage', 'tasks:manage', 'library:manage', 'messaging:use',
    ],
  },
  {
    code: 'bursar',
    name_en: 'School Bursar',
    name_fr: 'Économe / Intendant',
    description: 'Full school financial control: fee configuration, Mobile Money verification, receipts, expenses, payroll & procurement review.',
    portal_key: 'bursar_portal',
    hierarchy_level: 75,
    permissions: [
      'dashboard:view', 'reports:view', 'students:view',
      'finance:view', 'finance:verify', 'finance:configure', 'finance:reverse',
      'expenses:manage', 'payroll:view', 'payroll:manage',
      'inventory:view', 'procurement:approve', 'messaging:use',
    ],
  },
  {
    code: 'accountant',
    name_en: 'School Accountant',
    name_fr: 'Comptable Scolaire',
    description: 'Day-to-day Mobile Money payment verification, ledger reconciliation, expense cashbook, and financial reporting.',
    portal_key: 'bursar_portal',
    hierarchy_level: 70,
    permissions: [
      'dashboard:view', 'reports:view', 'students:view',
      'finance:view', 'finance:verify', 'finance:configure', 'expenses:manage', 'payroll:view', 'messaging:use',
    ],
  },
  {
    code: 'school_secretary',
    name_en: 'School Secretary / Registrar',
    name_fr: 'Secrétaire Général / Greffe',
    description: 'Admissions processing, student dossiers, official correspondence, certificates/attestations, notices, and parent appointments.',
    portal_key: 'secretary_portal',
    hierarchy_level: 65,
    permissions: [
      'dashboard:view', 'students:view', 'students:manage', 'admissions:view', 'admissions:manage',
      'secretary:view', 'secretary:manage', 'report_cards:export', 'messaging:use', 'reports:view',
    ],
  },
  {
    code: 'admissions_officer',
    name_en: 'Admissions & Registry Officer',
    name_fr: 'Chargé des Admissions',
    description: 'Online admissions review, OCR document verification, student registration, and parent liaison.',
    portal_key: 'secretary_portal',
    hierarchy_level: 60,
    permissions: [
      'dashboard:view', 'students:view', 'students:manage', 'admissions:view', 'admissions:manage',
      'secretary:view', 'secretary:manage', 'campus_ops:manage', 'messaging:use',
    ],
  },
  {
    code: 'discipline_master',
    name_en: 'Discipline Master / Senior Warden',
    name_fr: 'Surveillant Général',
    description: 'Student conduct, attendance monitoring, disciplinary hearings, parent summons, and student welfare follow-up.',
    portal_key: 'discipline_portal',
    hierarchy_level: 65,
    permissions: [
      'dashboard:view', 'students:view', 'discipline:view', 'discipline:manage',
      'welfare:view', 'welfare:manage', 'security:view', 'messaging:use', 'reports:view',
    ],
  },
  {
    code: 'hod',
    name_en: 'Head of Department (HOD)',
    name_fr: 'Chef de Département / Animateur Pédagogique',
    description: 'Departmental teacher coordination, curriculum coverage, marks review, resources, and procurement requests.',
    portal_key: 'hod_portal',
    hierarchy_level: 60,
    permissions: [
      'dashboard:view', 'org:view', 'staff:view', 'academics:view', 'marks:enter', 'marks:review',
      'students:view', 'inventory:view', 'inventory:manage', 'messaging:use', 'reports:view',
    ],
  },
  {
    code: 'exam_officer',
    name_en: 'Examinations & Assessment Officer',
    name_fr: 'Chargé des Examens & Notes',
    description: 'Marks deadline monitoring, moderation, class rankings, report card verification & anti-fraud scanner.',
    portal_key: 'exam_officer_portal',
    hierarchy_level: 65,
    permissions: [
      'dashboard:view', 'academics:view', 'marks:review', 'report_cards:approve', 'report_cards:publish', 'report_cards:export', 'students:view',
      'secretary:view', 'reports:view', 'messaging:use',
    ],
  },
  {
    code: 'academic_coordinator',
    name_en: 'Academic Coordinator',
    name_fr: 'Coordinateur Pédagogique',
    description: 'Bilingual pathways, technical trades, curriculum alignment, timetables, and academic tracking.',
    portal_key: 'academic_coordinator_portal',
    hierarchy_level: 65,
    permissions: [
      'dashboard:view', 'academics:view', 'academics:manage', 'marks:review', 'report_cards:configure', 'report_cards:approve', 'report_cards:export',
      'students:view', 'reports:view', 'messaging:use',
    ],
  },
  {
    code: 'hr_officer',
    name_en: 'Human Resources Officer',
    name_fr: 'Responsable Ressources Humaines',
    description: 'Staff files, contract types, daily staff attendance, leave tracking, and payroll preparation.',
    portal_key: 'hr_portal',
    hierarchy_level: 65,
    permissions: [
      'dashboard:view', 'org:view', 'staff:view', 'staff:manage', 'payroll:view', 'payroll:manage', 'messaging:use', 'reports:view',
    ],
  },
  {
    code: 'inventory_officer',
    name_en: 'Inventory & Storekeeper Officer',
    name_fr: 'Gestionnaire des Stocks & Matériel',
    description: 'Assets & consumables catalog, stock in/out, supplier records, and purchase request preparation.',
    portal_key: 'inventory_portal',
    hierarchy_level: 55,
    permissions: [
      'dashboard:view', 'inventory:view', 'inventory:manage', 'messaging:use', 'reports:view',
    ],
  },
  {
    code: 'librarian',
    name_en: 'School Librarian',
    name_fr: 'Bibliothécaire',
    description: 'Library book inventory, student borrowing & returns, and study resource catalog.',
    portal_key: 'library_portal',
    hierarchy_level: 50,
    permissions: [
      'students:view', 'library:manage', 'messaging:use',
    ],
  },
  {
    code: 'welfare_officer',
    name_en: 'Student Welfare & Counseling Officer',
    name_fr: 'Conseiller Social & Bien-Être Scolaire',
    description: 'Manage student counseling, medical welfare logs, special support interventions, and parent meetings.',
    portal_key: 'welfare_portal',
    hierarchy_level: 60,
    permissions: [
      'dashboard:view', 'students:view', 'welfare:view', 'welfare:manage', 'discipline:view', 'messaging:use', 'reports:view',
    ],
  },
  {
    code: 'security_supervisor',
    name_en: 'Chief Security Supervisor',
    name_fr: 'Chef de Sécurité du Campus',
    description: 'Campus security rosters, visitor badges, pickup verifications, patrols, and security incident escalation.',
    portal_key: 'security_portal',
    hierarchy_level: 55,
    permissions: [
      'security:view', 'security:manage', 'students:view', 'messaging:use',
    ],
  },
  {
    code: 'security_personnel',
    name_en: 'Gate & Campus Security Officer',
    name_fr: 'Agent de Sécurité / Portier',
    description: 'Gate visitor check-in/check-out, vehicle log, student pickup verification, and patrol logs.',
    portal_key: 'security_portal',
    hierarchy_level: 40,
    permissions: [
      'security:view', 'security:manage', 'messaging:use',
    ],
  },
  {
    code: 'teacher',
    name_en: 'Classroom Teacher',
    name_fr: 'Enseignant',
    description: 'Assigned classes & subjects, student mark entry, attendance register, timetable, and parent messaging.',
    portal_key: 'teacher_portal',
    hierarchy_level: 45,
    permissions: [
      'academics:view', 'marks:enter', 'students:view', 'discipline:view', 'discipline:manage', 'library:manage', 'messaging:use',
    ],
  },
  {
    code: 'parent',
    name_en: 'Parent / Legal Guardian',
    name_fr: 'Parent / Tuteur',
    description: 'Manage family admissions, inspect children results & attendance, submit Mobile Money proofs, and request meetings.',
    portal_key: 'parent_portal',
    hierarchy_level: 20,
    permissions: ['messaging:use'],
  },
  {
    code: 'guidance_counselor',
    name_en: 'Guidance & Career Counselor',
    name_fr: 'Conseiller d’Orientation Scolaire',
    description: 'Student academic orientation, career advising, counseling follow-ups, and parent meetings.',
    portal_key: 'welfare_portal',
    hierarchy_level: 58,
    permissions: [
      'dashboard:view', 'students:view', 'academics:view', 'welfare:view', 'welfare:manage', 'reports:view', 'messaging:use',
    ],
  },
  {
    code: 'school_nurse',
    name_en: 'School Nurse / Infirmary Officer',
    name_fr: 'Infirmier / Responsable Infirmerie',
    description: 'Student clinic consultations, health welfare logs, medical follow-ups, and emergency guardian outreach.',
    portal_key: 'health_portal',
    hierarchy_level: 55,
    permissions: [
      'students:view', 'welfare:view', 'welfare:manage', 'messaging:use',
    ],
  },
  {
    code: 'transport_coordinator',
    name_en: 'Transport & Fleet Coordinator',
    name_fr: 'Coordinateur Transport Scolaire',
    description: 'Manage school bus routes, student transport rosters, pickup coordination, and fleet checks.',
    portal_key: 'transport_portal',
    hierarchy_level: 50,
    permissions: [
      'students:view', 'campus_ops:manage', 'security:view', 'messaging:use',
    ],
  },
  {
    code: 'boarding_master',
    name_en: 'Boarding Master / Houseparent',
    name_fr: 'Responsable Internat / Maître de Dortoir',
    description: 'Dormitory allocation, roll calls, boarding conduct oversight, and student welfare coordination.',
    portal_key: 'boarding_portal',
    hierarchy_level: 55,
    permissions: [
      'students:view', 'campus_ops:manage', 'discipline:view', 'discipline:manage', 'welfare:view', 'messaging:use',
    ],
  },
  {
    code: 'ict_officer',
    name_en: 'ICT & Lab Technician',
    name_fr: 'Informaticien / Technicien de Laboratoire',
    description: 'Maintain computer & science lab inventory, report card template layouts, and verification scanner tools.',
    portal_key: 'ict_portal',
    hierarchy_level: 58,
    permissions: [
      'dashboard:view', 'academics:view', 'inventory:view', 'inventory:manage', 'report_cards:configure', 'messaging:use',
    ],
  },
  {
    code: 'cashier',
    name_en: 'Fee Collector / Cashier',
    name_fr: 'Caissier / Collecteur des Frais',
    description: 'Verify Mobile Money fee proofs and issue official receipts without modifying fee rules or reversing entries.',
    portal_key: 'bursar_portal',
    hierarchy_level: 55,
    permissions: [
      'dashboard:view', 'students:view', 'finance:view', 'finance:verify', 'messaging:use',
    ],
  },
  {
    code: 'class_master',
    name_en: 'Class Master / Form Master',
    name_fr: 'Professeur Principal / Titulaire de Classe',
    description: 'Coordinate classroom marks, student conduct, attendance follow-up, and parent communication for assigned classes.',
    portal_key: 'hod_portal',
    hierarchy_level: 52,
    permissions: [
      'academics:view', 'marks:enter', 'marks:review', 'students:view', 'discipline:view', 'discipline:manage', 'reports:view', 'messaging:use',
    ],
  },
  {
    code: 'sports_coordinator',
    name_en: 'Sports & Extracurricular Coordinator',
    name_fr: 'Animateur Sportif & Activités Parascolaires',
    description: 'Coordinate school athletics, clubs, events, student participation, and team communications.',
    portal_key: 'staff_workspace',
    hierarchy_level: 45,
    permissions: [
      'students:view', 'discipline:view', 'messaging:use',
    ],
  },
  {
    code: 'communications_officer',
    name_en: 'Communications & Parent Liaison Officer',
    name_fr: 'Chargé de Communication & Relations Parents',
    description: 'Manage official notices, correspondence registry, parent appointments, and public outreach messages.',
    portal_key: 'secretary_portal',
    hierarchy_level: 55,
    permissions: [
      'dashboard:view', 'students:view', 'secretary:view', 'secretary:manage', 'reports:view', 'messaging:use',
    ],
  },
  {
    code: 'archivist',
    name_en: 'Records & Archives Officer',
    name_fr: 'Archiviste & Gestionnaire des Dossiers',
    description: 'Maintain historical student dossiers, certificates, and authorized report card PDF/Word archive exports.',
    portal_key: 'secretary_portal',
    hierarchy_level: 55,
    permissions: [
      'students:view', 'secretary:view', 'secretary:manage', 'report_cards:export', 'reports:view', 'messaging:use',
    ],
  },
  {
    code: 'head_teacher',
    name_en: 'Head Teacher (Nursery / Primary)',
    name_fr: 'Directeur / Directrice d’École',
    description: 'Leads Nursery and Primary operations, qualitative & exam approvals, teacher supervision, and promotion sign-off.',
    portal_key: 'primary_portal',
    hierarchy_level: 82,
    permissions: [
      'dashboard:view', 'reports:view', 'staff:view', 'academics:view', 'academics:manage',
      'nursery:view', 'nursery:manage', 'primary:view', 'primary:manage',
      'marks:enter', 'marks:review', 'report_cards:approve', 'report_cards:publish', 'report_cards:export',
      'promotions:view', 'promotions:approve', 'students:view', 'students:manage',
      'admissions:view', 'admissions:manage', 'discipline:view', 'welfare:view', 'medical:view', 'messaging:use',
    ],
  },
  {
    code: 'nursery_coordinator',
    name_en: 'Nursery Coordinator',
    name_fr: 'Coordinateur Maternel',
    description: 'Oversees Nursery classes, learning areas, check-in/out safety logs, qualitative assessments, and progress reports.',
    portal_key: 'nursery_portal',
    hierarchy_level: 68,
    permissions: [
      'dashboard:view', 'reports:view', 'students:view', 'students:manage',
      'nursery:view', 'nursery:manage', 'promotions:view', 'welfare:view', 'medical:view', 'messaging:use',
    ],
  },
  {
    code: 'primary_coordinator',
    name_en: 'Primary Coordinator',
    name_fr: 'Coordinateur Primaire',
    description: 'Oversees Primary Classes 1–6, streams, lesson plans, homework, weighted CA/exams, and report cards.',
    portal_key: 'primary_portal',
    hierarchy_level: 68,
    permissions: [
      'dashboard:view', 'reports:view', 'students:view', 'students:manage',
      'primary:view', 'primary:manage', 'marks:review', 'report_cards:approve', 'report_cards:export',
      'promotions:view', 'welfare:view', 'medical:view', 'messaging:use',
    ],
  },
  {
    code: 'nursery_teacher',
    name_en: 'Nursery Teacher',
    name_fr: 'Enseignant Maternel',
    description: 'Manages daily attendance, authorized collection logs, qualitative learning assessments, and parent updates.',
    portal_key: 'nursery_portal',
    hierarchy_level: 45,
    permissions: [
      'students:view', 'nursery:view', 'nursery:manage', 'promotions:view', 'messaging:use',
    ],
  },
  {
    code: 'primary_teacher',
    name_en: 'Primary Teacher',
    name_fr: 'Enseignant Primaire',
    description: 'Manages Primary attendance, lesson plans, homework, CA/exam marks entry, and progression recommendations.',
    portal_key: 'primary_portal',
    hierarchy_level: 45,
    permissions: [
      'academics:view', 'students:view', 'primary:view', 'primary:manage', 'marks:enter', 'promotions:view', 'messaging:use',
    ],
  },
  {
    code: 'student',
    name_en: 'Enrolled Student',
    name_fr: 'Élève Inscrit',
    description: 'View personal timetable, published results, attendance, study resources, and fee status.',
    portal_key: 'student_portal',
    hierarchy_level: 10,
    permissions: ['messaging:use'],
  },
];

export interface ResolvedRbacContext {
  permissions: string[];
  assignedRoles: Array<{
    id: number;
    code: string;
    name_en: string;
    name_fr: string;
    portal_key: string;
    hierarchy_level: number;
    is_primary: boolean;
  }>;
  dutyPost: {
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
  assignedPortal: string;
  portalRouteSlug: string;
  portalIsActive: boolean;
  authorizedPortals: string[];
  portalNeedsConfig: boolean;
}

const ROLE_TO_DEFAULT_PORTAL: Record<string, string> = {
  platform_super_admin: 'super_admin',
  school_owner: 'executive_admin',
  principal: 'principal_portal',
  vice_principal: 'vice_principal_portal',
  bursar: 'bursar_portal',
  accountant: 'bursar_portal',
  school_secretary: 'secretary_portal',
  admissions_officer: 'secretary_portal',
  discipline_master: 'discipline_portal',
  welfare_officer: 'welfare_portal',
  hod: 'hod_portal',
  exam_officer: 'exam_officer_portal',
  academic_coordinator: 'academic_coordinator_portal',
  school_administrator: 'executive_admin',
  hr_officer: 'hr_portal',
  inventory_officer: 'inventory_portal',
  librarian: 'library_portal',
  security_supervisor: 'security_portal',
  security_personnel: 'security_portal',
  guidance_counselor: 'welfare_portal',
  school_nurse: 'health_portal',
  transport_coordinator: 'transport_portal',
  boarding_master: 'boarding_portal',
  ict_officer: 'ict_portal',
  cashier: 'bursar_portal',
  class_master: 'hod_portal',
  sports_coordinator: 'staff_workspace',
  communications_officer: 'secretary_portal',
  archivist: 'secretary_portal',
  head_teacher: 'primary_portal',
  nursery_coordinator: 'nursery_portal',
  primary_coordinator: 'primary_portal',
  nursery_teacher: 'nursery_portal',
  primary_teacher: 'primary_portal',
  teacher: 'teacher_portal',
  parent: 'parent_portal',
  student: 'student_portal',
};

let rbacSeedDone = false;

export function resetRbacSeedCache(): void {
  rbacSeedDone = false;
}

export async function seedRbacCatalog(): Promise<void> {
  if (rbacSeedDone) return;

  const [existingExportPerm, existingPortals, existingRoles] = await Promise.all([
    db
      .prepare(`SELECT permission_key FROM rbac_permissions WHERE permission_key = 'report_cards:export'`)
      .get<{ permission_key: string }>(),
    db
      .prepare(`SELECT id, portal_key, route_slug FROM portal_configurations WHERE school_id IS NULL`)
      .all<{ id: number; portal_key: string; route_slug?: string }>(),
    db
      .prepare(`SELECT id, code FROM rbac_roles WHERE school_id IS NULL`)
      .all<{ id: number; code: string }>(),
  ]);
  const isNewExportPerm = !existingExportPerm;

  // 1. Batch upsert all RBAC permissions in a single query
  if (RBAC_PERMISSIONS_CATALOG.length > 0) {
    const placeholders = RBAC_PERMISSIONS_CATALOG.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
    const permParams: unknown[] = [];
    for (const perm of RBAC_PERMISSIONS_CATALOG) {
      permParams.push(
        perm.permission_key,
        perm.module_key,
        perm.action_key,
        perm.label_en,
        perm.label_fr,
        perm.description,
        perm.is_sensitive
      );
    }
    await db
      .prepare(
        `INSERT INTO rbac_permissions (permission_key, module_key, action_key, label_en, label_fr, description, is_sensitive)
         VALUES ${placeholders}
         ON CONFLICT(permission_key) DO UPDATE SET
           module_key = excluded.module_key,
           action_key = excluded.action_key,
           label_en = excluded.label_en,
           label_fr = excluded.label_fr,
           description = excluded.description,
           is_sensitive = excluded.is_sensitive`
      )
      .run(...permParams);
  }

  // 2. Insert missing portal configurations in batch; backfill any blank route_slug
  const portalMap = new Map(existingPortals.map((p) => [p.portal_key, p]));
  const missingPortals = DEFAULT_PORTAL_CONFIGS.filter((p) => !portalMap.has(p.portal_key));
  if (missingPortals.length > 0) {
    const placeholders = missingPortals.map(() => '(NULL, ?, ?, ?, ?, ?, ?, ?, 1)').join(', ');
    const portalParams: unknown[] = [];
    for (const portal of missingPortals) {
      portalParams.push(
        portal.portal_key,
        portal.title_en,
        portal.title_fr,
        portal.description,
        portal.route_slug,
        JSON.stringify(portal.allowed_modules),
        JSON.stringify(portal.allowed_widgets)
      );
    }
    await db
      .prepare(
        `INSERT INTO portal_configurations (
          school_id, portal_key, title_en, title_fr, description, route_slug, allowed_modules_json, allowed_widgets_json, is_active
        ) VALUES ${placeholders}`
      )
      .run(...portalParams);
  }
  const slugBackfills = DEFAULT_PORTAL_CONFIGS.filter((p) => {
    const existing = portalMap.get(p.portal_key);
    return existing && !existing.route_slug;
  });
  for (const p of slugBackfills) {
    const existing = portalMap.get(p.portal_key)!;
    await db
      .prepare(`UPDATE portal_configurations SET route_slug = ? WHERE id = ?`)
      .run(p.route_slug, existing.id);
  }

  // 3. Insert missing system roles in batch, then load complete map
  const roleIdByCode = new Map(existingRoles.map((r) => [r.code, r.id]));
  const newRoleCodes = new Set<string>();
  const missingRoles = SYSTEM_ROLE_TEMPLATES.filter((t) => !roleIdByCode.has(t.code));
  if (missingRoles.length > 0) {
    const placeholders = missingRoles.map(() => '(NULL, ?, ?, ?, ?, ?, ?, 1, 1)').join(', ');
    const roleParams: unknown[] = [];
    for (const tpl of missingRoles) {
      newRoleCodes.add(tpl.code);
      roleParams.push(tpl.code, tpl.name_en, tpl.name_fr, tpl.description, tpl.portal_key, tpl.hierarchy_level);
    }
    await db
      .prepare(
        `INSERT INTO rbac_roles (
          school_id, code, name_en, name_fr, description, portal_key, hierarchy_level, is_system, is_active
        ) VALUES ${placeholders}`
      )
      .run(...roleParams);
    const reloaded = await db
      .prepare(`SELECT id, code FROM rbac_roles WHERE school_id IS NULL`)
      .all<{ id: number; code: string }>();
    for (const r of reloaded) {
      roleIdByCode.set(r.code, r.id);
    }
  }

  // 4. Batch insert all role-permission grants in chunked multi-row queries
  const grantPairs: Array<[number, string]> = [];
  for (const tpl of SYSTEM_ROLE_TEMPLATES) {
    const roleId = roleIdByCode.get(tpl.code);
    if (!roleId) continue;
    const roleIsNew = newRoleCodes.has(tpl.code);
    for (const permKey of tpl.permissions) {
      if (roleIsNew || permKey !== 'report_cards:export' || isNewExportPerm) {
        grantPairs.push([roleId, permKey]);
      }
    }
  }
  const chunkSize = 150;
  for (let i = 0; i < grantPairs.length; i += chunkSize) {
    const chunk = grantPairs.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '(?, ?, 1)').join(', ');
    const params: unknown[] = [];
    for (const [roleId, permKey] of chunk) {
      params.push(roleId, permKey);
    }
    await db
      .prepare(
        `INSERT INTO rbac_role_permissions (role_id, permission_key, granted)
         VALUES ${placeholders}
         ON CONFLICT(role_id, permission_key) DO NOTHING`
      )
      .run(...params);
  }

  rbacSeedDone = true;
}

export async function seedSchoolOrganizationDefaults(schoolId: number): Promise<void> {
  await seedRbacCatalog();

  const existingDepts = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM departments WHERE school_id = ?`)
    .get<{ cnt: number }>(schoolId);
  if (Number(existingDepts?.cnt ?? 0) === 0) {
    const defaultDepts = [
      ['EXEC', 'Executive & Principal Office', 'Direction Générale'],
      ['ACAD', 'Academic Affairs & Teaching', 'Affaires Académiques & Enseignement'],
      ['FIN', 'Bursary & Accounts', 'Économat & Comptabilité'],
      ['SEC', 'Secretariat & Admissions', 'Secrétariat & Admissions'],
      ['DISC', 'Discipline & Student Welfare', 'Discipline & Vie Scolaire'],
      ['SECUR', 'Campus Security & Gate Control', 'Sécurité & Contrôle d’Accès'],
      ['INV', 'Stores, Library & Logistics', 'Stocks, Bibliothèque & Logistique'],
    ];
    for (const [code, en, fr] of defaultDepts) {
      await db
        .prepare(`INSERT OR IGNORE INTO departments (school_id, code, name_en, name_fr) VALUES (?, ?, ?, ?)`)
        .run(schoolId, code, en, fr);
    }
  }

  const deptRows = (await db
    .prepare(`SELECT id, code FROM departments WHERE school_id = ?`)
    .all(schoolId)) as Array<{ id: number; code: string }>;
  const deptMap = new Map(deptRows.map((d) => [d.code, d.id]));

  const sysRoles = (await db
    .prepare(`SELECT id, code FROM rbac_roles WHERE school_id IS NULL`)
    .all()) as Array<{ id: number; code: string }>;
  const roleMap = new Map(sysRoles.map((r) => [r.code, r.id]));

  const existingPostRows = (await db
    .prepare(`SELECT id, code FROM duty_posts WHERE school_id = ?`)
    .all(schoolId)) as Array<{ id: number; code: string }>;
  const existingPostCodes = new Map(existingPostRows.map((p) => [p.code, p.id]));

  const posts: Array<{
    code: string;
    titleEn: string;
    titleFr: string;
    category: string;
    deptCode: string;
    roleCode: string;
    portalKey: string;
    authority: number;
    reportsToCode?: string;
  }> = [
    { code: 'PRINCIPAL', titleEn: 'Principal / Head of School', titleFr: 'Proviseur / Principal', category: 'EXECUTIVE', deptCode: 'EXEC', roleCode: 'principal', portalKey: 'principal_portal', authority: 5 },
    { code: 'SCHOOL_ADMINISTRATOR', titleEn: 'School Administrator', titleFr: 'Administrateur Scolaire', category: 'EXECUTIVE', deptCode: 'EXEC', roleCode: 'school_administrator', portalKey: 'executive_admin', authority: 4, reportsToCode: 'PRINCIPAL' },
    { code: 'VICE_PRINCIPAL', titleEn: 'Vice Principal / Dean of Studies', titleFr: 'Censeur / Vice-Principal', category: 'EXECUTIVE', deptCode: 'ACAD', roleCode: 'vice_principal', portalKey: 'vice_principal_portal', authority: 4, reportsToCode: 'PRINCIPAL' },
    { code: 'ACADEMIC_COORDINATOR', titleEn: 'Academic Coordinator', titleFr: 'Coordinateur Pédagogique', category: 'ACADEMIC', deptCode: 'ACAD', roleCode: 'academic_coordinator', portalKey: 'academic_coordinator_portal', authority: 3, reportsToCode: 'VICE_PRINCIPAL' },
    { code: 'BURSAR', titleEn: 'School Bursar', titleFr: 'Économe', category: 'FINANCE', deptCode: 'FIN', roleCode: 'bursar', portalKey: 'bursar_portal', authority: 4, reportsToCode: 'PRINCIPAL' },
    { code: 'ACCOUNTANT', titleEn: 'School Accountant', titleFr: 'Comptable', category: 'FINANCE', deptCode: 'FIN', roleCode: 'accountant', portalKey: 'bursar_portal', authority: 3, reportsToCode: 'BURSAR' },
    { code: 'CASHIER', titleEn: 'Fee Collector / Cashier', titleFr: 'Caissier / Collecteur', category: 'FINANCE', deptCode: 'FIN', roleCode: 'cashier', portalKey: 'bursar_portal', authority: 2, reportsToCode: 'BURSAR' },
    { code: 'HR_OFFICER', titleEn: 'Human Resources Officer', titleFr: 'Responsable RH & Paie', category: 'ADMINISTRATIVE', deptCode: 'EXEC', roleCode: 'hr_officer', portalKey: 'hr_portal', authority: 3, reportsToCode: 'PRINCIPAL' },
    { code: 'SECRETARY', titleEn: 'School Secretary / Registrar', titleFr: 'Secrétaire Général', category: 'ADMINISTRATIVE', deptCode: 'SEC', roleCode: 'school_secretary', portalKey: 'secretary_portal', authority: 3, reportsToCode: 'PRINCIPAL' },
    { code: 'ADMISSIONS', titleEn: 'Admissions Officer', titleFr: 'Chargé des Admissions', category: 'ADMINISTRATIVE', deptCode: 'SEC', roleCode: 'admissions_officer', portalKey: 'secretary_portal', authority: 2, reportsToCode: 'SECRETARY' },
    { code: 'COMMUNICATIONS_OFFICER', titleEn: 'Communications & Parent Liaison Officer', titleFr: 'Chargé de Communication & Relations Parents', category: 'ADMINISTRATIVE', deptCode: 'SEC', roleCode: 'communications_officer', portalKey: 'secretary_portal', authority: 2, reportsToCode: 'SECRETARY' },
    { code: 'ARCHIVIST', titleEn: 'Records & Archives Officer', titleFr: 'Archiviste & Gestionnaire des Dossiers', category: 'ADMINISTRATIVE', deptCode: 'SEC', roleCode: 'archivist', portalKey: 'secretary_portal', authority: 2, reportsToCode: 'SECRETARY' },
    { code: 'DISCIPLINE_MASTER', titleEn: 'Discipline Master', titleFr: 'Surveillant Général', category: 'DISCIPLINE', deptCode: 'DISC', roleCode: 'discipline_master', portalKey: 'discipline_portal', authority: 3, reportsToCode: 'VICE_PRINCIPAL' },
    { code: 'WELFARE_OFFICER', titleEn: 'Student Welfare & Counseling Officer', titleFr: 'Conseiller Social & Bien-Être', category: 'DISCIPLINE', deptCode: 'DISC', roleCode: 'welfare_officer', portalKey: 'welfare_portal', authority: 2, reportsToCode: 'DISCIPLINE_MASTER' },
    { code: 'GUIDANCE_COUNSELOR', titleEn: 'Guidance & Career Counselor', titleFr: 'Conseiller d’Orientation', category: 'DISCIPLINE', deptCode: 'DISC', roleCode: 'guidance_counselor', portalKey: 'welfare_portal', authority: 2, reportsToCode: 'VICE_PRINCIPAL' },
    { code: 'SCHOOL_NURSE', titleEn: 'School Nurse / Infirmary Officer', titleFr: 'Infirmier Scolaire', category: 'SUPPORT', deptCode: 'DISC', roleCode: 'school_nurse', portalKey: 'health_portal', authority: 2, reportsToCode: 'PRINCIPAL' },
    { code: 'BOARDING_MASTER', titleEn: 'Boarding Master / Houseparent', titleFr: 'Responsable Internat', category: 'DISCIPLINE', deptCode: 'DISC', roleCode: 'boarding_master', portalKey: 'boarding_portal', authority: 2, reportsToCode: 'DISCIPLINE_MASTER' },
    { code: 'EXAM_OFFICER', titleEn: 'Examinations Officer', titleFr: 'Chargé des Examens', category: 'ACADEMIC', deptCode: 'ACAD', roleCode: 'exam_officer', portalKey: 'exam_officer_portal', authority: 3, reportsToCode: 'VICE_PRINCIPAL' },
    { code: 'HOD_ACADEMIC', titleEn: 'Head of Department', titleFr: 'Chef de Département', category: 'ACADEMIC', deptCode: 'ACAD', roleCode: 'hod', portalKey: 'hod_portal', authority: 2, reportsToCode: 'VICE_PRINCIPAL' },
    { code: 'CLASS_MASTER', titleEn: 'Class Master / Form Master', titleFr: 'Professeur Principal', category: 'TEACHING', deptCode: 'ACAD', roleCode: 'class_master', portalKey: 'hod_portal', authority: 2, reportsToCode: 'HOD_ACADEMIC' },
    { code: 'TEACHER', titleEn: 'Subject / Classroom Teacher', titleFr: 'Enseignant', category: 'TEACHING', deptCode: 'ACAD', roleCode: 'teacher', portalKey: 'teacher_portal', authority: 1, reportsToCode: 'HOD_ACADEMIC' },
    { code: 'SPORTS_COORDINATOR', titleEn: 'Sports & Extracurricular Coordinator', titleFr: 'Animateur Sportif & Clubs', category: 'SUPPORT', deptCode: 'DISC', roleCode: 'sports_coordinator', portalKey: 'staff_workspace', authority: 1, reportsToCode: 'DISCIPLINE_MASTER' },
    { code: 'SECURITY_SUPERVISOR', titleEn: 'Security Supervisor', titleFr: 'Chef de Sécurité', category: 'SECURITY', deptCode: 'SECUR', roleCode: 'security_supervisor', portalKey: 'security_portal', authority: 2, reportsToCode: 'PRINCIPAL' },
    { code: 'GATE_OFFICER', titleEn: 'Campus Gate Security Officer', titleFr: 'Agent de Sécurité', category: 'SECURITY', deptCode: 'SECUR', roleCode: 'security_personnel', portalKey: 'security_portal', authority: 1, reportsToCode: 'SECURITY_SUPERVISOR' },
    { code: 'STOREKEEPER', titleEn: 'Storekeeper & Inventory Officer', titleFr: 'Gestionnaire des Stocks', category: 'SUPPORT', deptCode: 'INV', roleCode: 'inventory_officer', portalKey: 'inventory_portal', authority: 2, reportsToCode: 'BURSAR' },
    { code: 'LIBRARIAN', titleEn: 'School Librarian', titleFr: 'Bibliothécaire', category: 'SUPPORT', deptCode: 'INV', roleCode: 'librarian', portalKey: 'library_portal', authority: 1, reportsToCode: 'VICE_PRINCIPAL' },
    { code: 'ICT_OFFICER', titleEn: 'ICT & Lab Technician', titleFr: 'Informaticien / Labo', category: 'SUPPORT', deptCode: 'INV', roleCode: 'ict_officer', portalKey: 'ict_portal', authority: 2, reportsToCode: 'VICE_PRINCIPAL' },
    { code: 'TRANSPORT_COORDINATOR', titleEn: 'Transport & Fleet Coordinator', titleFr: 'Coordinateur Transport', category: 'SUPPORT', deptCode: 'INV', roleCode: 'transport_coordinator', portalKey: 'transport_portal', authority: 2, reportsToCode: 'BURSAR' },
  ];

  const insertedPostIds = new Map<string, number>(existingPostCodes);
  for (const p of posts) {
    if (existingPostCodes.has(p.code)) continue;
    const res = await db
      .prepare(
        `INSERT OR IGNORE INTO duty_posts (
          school_id, code, title_en, title_fr, category, department_id, default_role_id,
          portal_key, reports_to_post_id, approval_authority_level, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        schoolId,
        p.code,
        p.titleEn,
        p.titleFr,
        p.category,
        deptMap.get(p.deptCode) ?? null,
        roleMap.get(p.roleCode) ?? null,
        p.portalKey,
        p.reportsToCode ? insertedPostIds.get(p.reportsToCode) ?? null : null,
        p.authority
      );
    if (res.lastInsertRowid) {
      insertedPostIds.set(p.code, Number(res.lastInsertRowid));
    }
  }

  const wfCount = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM approval_workflows WHERE school_id = ?`)
    .get<{ cnt: number }>(schoolId);
  if (Number(wfCount?.cnt ?? 0) === 0) {
    const workflows = [
      ['PAYMENT_REVERSAL', 'Financial Reversal / Refund Authorization', 'principal', 4],
      ['FEE_EXEMPTION', 'Fee Exemption & Scholarship Approval', 'bursar', 4],
      ['PURCHASE_REQUEST', 'Departmental Procurement Approval', 'bursar', 3],
      ['STAFF_LEAVE', 'Staff Leave & Absence Approval', 'principal', 4],
      ['SUSPENSION_RECOMMENDATION', 'Student Suspension Authorization', 'principal', 4],
      ['GRADE_CORRECTION', 'Locked Marks Correction Authorization', 'vice_principal', 3],
    ];
    for (const [key, name, reqRole, minLvl] of workflows) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO approval_workflows (school_id, workflow_key, name_en, required_role_code, min_authority_level, is_active)
           VALUES (?, ?, ?, ?, ?, 1)`
        )
        .run(schoolId, key, name, reqRole, minLvl);
    }
  }
}

export async function resolveUserRbacContext(userRow: {
  id: number;
  school_id: number | null;
  role: string;
  duty_post_id?: number | null;
  portal_key?: string | null;
}): Promise<ResolvedRbacContext> {
  await seedRbacCatalog();

  if (userRow.role === 'platform_super_admin') {
    return {
      permissions: ['*', ...RBAC_PERMISSIONS_CATALOG.map((p) => p.permission_key)],
      assignedRoles: [
        {
          id: 0,
          code: 'platform_super_admin',
          name_en: 'Platform Super Administrator',
          name_fr: 'Super Administrateur Plateforme',
          portal_key: 'super_admin',
          hierarchy_level: 100,
          is_primary: true,
        },
      ],
      dutyPost: null,
      assignedPortal: 'super_admin',
      portalRouteSlug: '/super-admin',
      portalIsActive: true,
      authorizedPortals: [...KNOWN_PORTAL_KEYS],
      portalNeedsConfig: false,
    };
  }

  // Gather explicitly assigned roles from user_role_assignments
  const explicitRoles = (await db
    .prepare(
      `SELECT r.id, r.code, r.name_en, r.name_fr, r.portal_key, r.hierarchy_level, ura.is_primary
       FROM user_role_assignments ura
       JOIN rbac_roles r ON r.id = ura.role_id
       WHERE ura.user_id = ? AND r.is_active = 1
       ORDER BY ura.is_primary DESC, r.hierarchy_level DESC, r.id ASC`
    )
    .all(userRow.id)) as Array<{
    id: number;
    code: string;
    name_en: string;
    name_fr: string;
    portal_key: string;
    hierarchy_level: number;
    is_primary: number;
  }>;

  // Resolve primary system/school role matching users.role if not already in explicitRoles
  const baseRole = (await db
    .prepare(
      `SELECT id, code, name_en, name_fr, portal_key, hierarchy_level
       FROM rbac_roles
       WHERE code = ? AND is_active = 1 AND (school_id = ? OR school_id IS NULL)
       ORDER BY CASE WHEN school_id IS NOT NULL THEN 0 ELSE 1 END, id ASC
       LIMIT 1`
    )
    .get(userRow.role, userRow.school_id)) as
    | {
        id: number;
        code: string;
        name_en: string;
        name_fr: string;
        portal_key: string;
        hierarchy_level: number;
      }
    | undefined;

  const assignedRoles: ResolvedRbacContext['assignedRoles'] = [];
  const seenRoleIds = new Set<number>();

  for (const er of explicitRoles) {
    seenRoleIds.add(er.id);
    assignedRoles.push({
      id: er.id,
      code: er.code,
      name_en: er.name_en,
      name_fr: er.name_fr,
      portal_key: er.portal_key,
      hierarchy_level: Number(er.hierarchy_level ?? 50),
      is_primary: Boolean(er.is_primary),
    });
  }

  if (baseRole && !seenRoleIds.has(baseRole.id)) {
    assignedRoles.unshift({
      id: baseRole.id,
      code: baseRole.code,
      name_en: baseRole.name_en,
      name_fr: baseRole.name_fr,
      portal_key: baseRole.portal_key,
      hierarchy_level: Number(baseRole.hierarchy_level ?? 50),
      is_primary: assignedRoles.length === 0,
    });
    seenRoleIds.add(baseRole.id);
  }

  // Auto-assign matching school duty post for operational staff roles lacking one
  let effectiveDutyPostId = userRow.duty_post_id;
  if (
    !effectiveDutyPostId &&
    userRow.school_id &&
    !['platform_super_admin', 'parent', 'student'].includes(userRow.role)
  ) {
    try {
      await seedSchoolOrganizationDefaults(userRow.school_id);
      const targetPortal = ROLE_TO_DEFAULT_PORTAL[userRow.role] || '';
      const roleId = baseRole?.id ?? null;
      let matchedPost: { id: number; department_id: number | null } | undefined;
      if (roleId !== null) {
        matchedPost = (await db
          .prepare(
            `SELECT id, department_id FROM duty_posts
             WHERE school_id = ? AND is_active = 1 AND default_role_id = ?
             ORDER BY approval_authority_level DESC, id ASC
             LIMIT 1`
          )
          .get(userRow.school_id, roleId)) as { id: number; department_id: number | null } | undefined;
      }
      if (!matchedPost && targetPortal) {
        matchedPost = (await db
          .prepare(
            `SELECT id, department_id FROM duty_posts
             WHERE school_id = ? AND is_active = 1 AND portal_key = ?
             ORDER BY approval_authority_level DESC, id ASC
             LIMIT 1`
          )
          .get(userRow.school_id, targetPortal)) as { id: number; department_id: number | null } | undefined;
      }

      if (matchedPost) {
        effectiveDutyPostId = matchedPost.id;
        await db
          .prepare(
            `UPDATE users
             SET duty_post_id = ?, department_id = COALESCE(department_id, ?)
             WHERE id = ? AND duty_post_id IS NULL`
          )
          .run(matchedPost.id, matchedPost.department_id ?? null, userRow.id);
        if (baseRole?.id) {
          await db
            .prepare(
              `INSERT OR IGNORE INTO user_role_assignments (user_id, role_id, school_id, is_primary)
               VALUES (?, ?, ?, 1)`
            )
            .run(userRow.id, baseRole.id, userRow.school_id);
        }
      }
    } catch {
      // non-fatal auto-assignment fallback
    }
  }

  // Load duty post if assigned
  let dutyPost: ResolvedRbacContext['dutyPost'] = null;
  if (effectiveDutyPostId) {
    const dp = (await db
      .prepare(
        `SELECT dp.*, d.name_en AS department_name
         FROM duty_posts dp
         LEFT JOIN departments d ON d.id = dp.department_id
         WHERE dp.id = ? AND dp.is_active = 1`
      )
      .get(effectiveDutyPostId)) as
      | {
          id: number;
          code: string;
          title_en: string;
          title_fr: string;
          category: string;
          department_id: number | null;
          department_name?: string | null;
          default_role_id: number | null;
          portal_key: string;
          reports_to_post_id: number | null;
          approval_authority_level: number;
        }
      | undefined;

    if (dp) {
      dutyPost = {
        id: dp.id,
        code: dp.code,
        title_en: dp.title_en,
        title_fr: dp.title_fr,
        category: dp.category,
        department_id: dp.department_id,
        department_name: dp.department_name ?? null,
        portal_key: dp.portal_key,
        reports_to_post_id: dp.reports_to_post_id,
        approval_authority_level: Number(dp.approval_authority_level ?? 1),
      };

      if (dp.default_role_id && !seenRoleIds.has(dp.default_role_id)) {
        const dpRole = (await db
          .prepare(`SELECT id, code, name_en, name_fr, portal_key, hierarchy_level FROM rbac_roles WHERE id = ? AND is_active = 1`)
          .get(dp.default_role_id)) as
          | {
              id: number;
              code: string;
              name_en: string;
              name_fr: string;
              portal_key: string;
              hierarchy_level: number;
            }
          | undefined;
        if (dpRole) {
          seenRoleIds.add(dpRole.id);
          assignedRoles.push({
            id: dpRole.id,
            code: dpRole.code,
            name_en: dpRole.name_en,
            name_fr: dpRole.name_fr,
            portal_key: dpRole.portal_key,
            hierarchy_level: Number(dpRole.hierarchy_level ?? 50),
            is_primary: false,
          });
        }
      }
    }
  }

  // Collect union of granted permissions across all assigned roles
  const permSet = new Set<string>();
  const roleIds = Array.from(seenRoleIds);
  if (roleIds.length > 0) {
    const placeholders = roleIds.map(() => '?').join(', ');
    const permRows = (await db
      .prepare(
        `SELECT DISTINCT permission_key
         FROM rbac_role_permissions
         WHERE role_id IN (${placeholders}) AND granted = 1`
      )
      .all(...roleIds)) as Array<{ permission_key: string }>;
    for (const pr of permRows) {
      permSet.add(pr.permission_key);
    }
  }

  // Determine portal key in priority order: explicit user override -> duty post -> primary role -> role default -> staff_workspace
  const candidatePortal =
    String(userRow.portal_key || '').trim() ||
    String(dutyPost?.portal_key || '').trim() ||
    assignedRoles.find((r) => r.is_primary)?.portal_key ||
    assignedRoles[0]?.portal_key ||
    ROLE_TO_DEFAULT_PORTAL[userRow.role] ||
    'staff_workspace';

  const knownSet = new Set<string>(KNOWN_PORTAL_KEYS);
  let portalNeedsConfig = false;
  let assignedPortal = candidatePortal;

  if (!knownSet.has(candidatePortal)) {
    const customPortal = await db
      .prepare(
        `SELECT portal_key, is_active FROM portal_configurations
         WHERE portal_key = ? AND (school_id = ? OR school_id IS NULL)
         ORDER BY CASE WHEN school_id IS NOT NULL THEN 0 ELSE 1 END
         LIMIT 1`
      )
      .get<{ portal_key: string; is_active: number }>(candidatePortal, userRow.school_id);
    if (!customPortal) {
      portalNeedsConfig = true;
      assignedPortal = 'staff_workspace';
      // Record non-blocking alert for Super Admin if none open for this user/portal
      try {
        const openAlert = await db
          .prepare(
            `SELECT id FROM portal_config_alerts
             WHERE user_id = ? AND requested_portal_key = ? AND status = 'OPEN' LIMIT 1`
          )
          .get(userRow.id, candidatePortal);
        if (!openAlert) {
          await db
            .prepare(
              `INSERT INTO portal_config_alerts (school_id, user_id, duty_post_id, requested_portal_key, status, note)
               VALUES (?, ?, ?, ?, 'OPEN', ?)`
            )
            .run(
              userRow.school_id,
              userRow.id,
              dutyPost?.id ?? null,
              candidatePortal,
              `Portal template "${candidatePortal}" is not yet configured; fallback workspace activated.`
            );
        }
      } catch {
        // non-fatal alert recording
      }
    }
  }

  const globalPortalMeta = (await db
    .prepare(
      `SELECT route_slug, is_active FROM portal_configurations
       WHERE portal_key = ? AND school_id IS NULL
       LIMIT 1`
    )
    .get(assignedPortal)) as { route_slug?: string; is_active?: number } | undefined;

  const schoolPortalMeta = userRow.school_id
    ? ((await db
        .prepare(
          `SELECT route_slug, is_active FROM portal_configurations
           WHERE portal_key = ? AND school_id = ?
           LIMIT 1`
        )
        .get(assignedPortal, userRow.school_id)) as { route_slug?: string; is_active?: number } | undefined)
    : undefined;

  const globalActive = globalPortalMeta ? Number(globalPortalMeta.is_active) === 1 : true;
  const schoolActive = schoolPortalMeta ? Number(schoolPortalMeta.is_active) === 1 : true;
  const portalIsActive = userRow.role === 'platform_super_admin' ? true : globalActive && schoolActive;
  const portalRouteSlug =
    schoolPortalMeta?.route_slug?.trim() ||
    globalPortalMeta?.route_slug?.trim() ||
    DEFAULT_PORTAL_ROUTE_SLUGS[assignedPortal] ||
    '/staff';

  const authPortalsSet = new Set<string>([assignedPortal]);
  if (userRow.portal_key?.trim()) authPortalsSet.add(userRow.portal_key.trim());
  if (dutyPost?.portal_key?.trim()) authPortalsSet.add(dutyPost.portal_key.trim());
  for (const r of assignedRoles) {
    if (r.portal_key?.trim()) authPortalsSet.add(r.portal_key.trim());
  }
  if (userRow.role === 'school_owner' || userRow.role === 'school_administrator') {
    authPortalsSet.add('executive_admin');
    authPortalsSet.add('principal_portal');
  }

  return {
    permissions: Array.from(permSet),
    assignedRoles,
    dutyPost,
    assignedPortal,
    portalRouteSlug,
    portalIsActive,
    authorizedPortals: Array.from(authPortalsSet),
    portalNeedsConfig,
  };
}

export async function writeEnterpriseAuditLog(params: {
  schoolId: number | null;
  actorUserId: number | null;
  actorEmail?: string;
  actorRole?: string;
  moduleKey: string;
  action: string;
  entityType: string;
  entityId: string | number;
  before?: unknown;
  after?: unknown;
  correlationId?: string;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (
          school_id, actor_user_id, actor_email, actor_role, module_key, action, entity_type, entity_id,
          before_json, after_json, correlation_id, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.schoolId,
        params.actorUserId,
        params.actorEmail ?? '',
        params.actorRole ?? '',
        params.moduleKey,
        params.action,
        params.entityType,
        String(params.entityId),
        JSON.stringify(params.before ?? {}),
        JSON.stringify(params.after ?? {}),
        params.correlationId || crypto.randomUUID().slice(0, 12),
        params.ipAddress ?? ''
      );
  } catch (err) {
    console.error('Failed to write enterprise audit log:', err);
  }
}
