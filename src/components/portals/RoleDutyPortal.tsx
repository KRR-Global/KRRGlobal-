import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  Baby,
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  GraduationCap,
  DollarSign,
  Download,
  FileCheck2,
  FileDown,
  Globe,
  HeartHandshake,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Package,
  PenTool,
  ScanSearch,
  Shield,
  ShieldAlert,
  Smartphone,
  Sun,
  ToggleLeft,
  UserPlus,
  Users,
  Video,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, isSubscriptionBlockedError, openBlobDocument } from '../../api';
import { formatMoney, Lang, t } from '../../i18n';
import type {
  AcademicClass,
  Admission,
  EducationStream,
  FeeStructure,
  OfficialReceipt,
  ParentMeetingRequestRecord,
  PaymentAccount,
  PaymentSubmission,
  ReportCardResponse,
  School,
  StaffProfile,
  Student,
  TechnicalTrade,
  User,
} from '../../types';
import { ChangePasswordCard } from '../ChangePasswordCard';
import { ReportCardDocument } from '../report-card/ReportCardDocument';
import { AcademicStructurePanel } from '../admin/AcademicStructurePanel';
import { BrandingAndSignaturePanel } from '../admin/BrandingAndSignaturePanel';
import {
  AuditLogsView,
  ExecutiveApprovalsView,
  ExpensesCashbookView,
  HrPayrollView,
  InventoryProcurementView,
  SecretaryCertificatesView,
  SecurityGateView,
  WelfareLifecycleView,
} from '../admin/DepartmentalModulesPanel';
import { FeeManagementPanel } from '../admin/FeeManagementPanel';
import { NurseryManagementPanel } from '../admin/NurseryManagementPanel';
import { PastQuestionsPanel } from '../admin/PastQuestionsPanel';
import { PrimaryManagementPanel } from '../admin/PrimaryManagementPanel';
import { RbacAndOrgPanel } from '../admin/RbacAndOrgPanel';
import { ReportCardConfigPanel } from '../admin/ReportCardConfigPanel';
import { ReportCardScannerPanel } from '../admin/ReportCardScannerPanel';
import { SchoolOperationsPanel } from '../admin/SchoolOperationsPanel';
import { SchoolWhatsappPanel } from '../admin/SchoolWhatsappPanel';
import { TeacherManagementPanel } from '../admin/TeacherManagementPanel';
import { TimetableManagementPanel } from '../admin/TimetableManagementPanel';
import { ProgressionSheetsPanel } from '../admin/ProgressionSheetsPanel';
import { HonourRollsPanel } from '../admin/HonourRollsPanel';
import { TradesStreamsSubjectsPanel } from '../admin/TradesStreamsSubjectsPanel';
import { UserProvisioningPanel } from '../admin/UserProvisioningPanel';
import { VirtualClassroomAdminPanel } from '../virtual-classroom/VirtualClassroomAdminPanel';
import { VirtualClassroomHub } from '../virtual-classroom/VirtualClassroomHub';
import { PORTAL_KEY_TO_ROUTE, navigateAppPath } from '../../routing';

interface RoleDutyPortalProps {
  user: User;
  school: School;
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLogout: () => void;
}

type DutyPortalTab =
  | 'overview'
  | 'verify_payments'
  | 'expenses_cashbook'
  | 'fees_config'
  | 'momo_config'
  | 'admissions_ocr'
  | 'students_directory'
  | 'teachers_marks'
  | 'timetable'
  | 'progression_sheets'
  | 'honour_rolls'
  | 'past_questions'
  | 'virtual_classroom'
  | 'academic_structure'
  | 'curriculum_trades'
  | 'report_card_config'
  | 'report_scanner'
  | 'operations'
  | 'hr_staff'
  | 'hr_payroll'
  | 'inventory_procurement'
  | 'security_gate'
  | 'secretary_certificates'
  | 'executive_approvals'
  | 'welfare_lifecycle'
  | 'messaging'
  | 'whatsapp_center'
  | 'nursery_section'
  | 'primary_section'
  | 'modules_resources'
  | 'branding_signatures'
  | 'rbac_org'
  | 'user_provisioning'
  | 'audit_logs'
  | 'security';

function hasPerm(user: User, key: string): boolean {
  if (user.role === 'platform_super_admin') return true;
  return Boolean(user.permissions?.includes('*') || user.permissions?.includes(key));
}

function getDefaultTabForPortal(user: User): DutyPortalTab {
  const portal = user.assignedPortal || user.portal_key || 'staff_workspace';
  if (portal === 'bursar_portal' && hasPerm(user, 'finance:view')) return 'verify_payments';
  if (portal === 'security_portal' && hasPerm(user, 'security:view')) return 'security_gate';
  if (portal === 'secretary_portal' && hasPerm(user, 'secretary:view')) return 'secretary_certificates';
  if (portal === 'inventory_portal' && hasPerm(user, 'inventory:view')) return 'inventory_procurement';
  if (portal === 'hr_portal' && (hasPerm(user, 'payroll:view') || hasPerm(user, 'staff:manage') || hasPerm(user, 'staff:view'))) {
    return hasPerm(user, 'payroll:view') ? 'hr_payroll' : 'hr_staff';
  }
  if (portal === 'welfare_portal' && hasPerm(user, 'welfare:view')) return 'welfare_lifecycle';
  if (portal === 'discipline_portal' && (hasPerm(user, 'discipline:view') || hasPerm(user, 'discipline:manage') || hasPerm(user, 'welfare:view'))) {
    return hasPerm(user, 'discipline:view') || hasPerm(user, 'discipline:manage') ? 'operations' : 'welfare_lifecycle';
  }
  if (portal === 'vice_principal_portal') {
    if (hasPerm(user, 'marks:review')) return 'teachers_marks';
    if (hasPerm(user, 'students:view') || hasPerm(user, 'report_cards:export')) return 'students_directory';
  }
  if (portal === 'hod_portal') {
    if (hasPerm(user, 'marks:review') || hasPerm(user, 'marks:enter')) return 'teachers_marks';
    if (hasPerm(user, 'academics:manage')) return 'curriculum_trades';
  }
  if (portal === 'exam_officer_portal' && hasPerm(user, 'marks:review')) return 'teachers_marks';
  if (portal === 'academic_coordinator_portal' && hasPerm(user, 'academics:manage')) return 'curriculum_trades';
  if (portal === 'library_portal' && (hasPerm(user, 'library:manage') || hasPerm(user, 'campus_ops:manage'))) return 'modules_resources';
  if (portal === 'health_portal' && hasPerm(user, 'welfare:view')) return 'welfare_lifecycle';
  if (portal === 'transport_portal' && (hasPerm(user, 'campus_ops:manage') || hasPerm(user, 'security:view'))) {
    return hasPerm(user, 'campus_ops:manage') ? 'modules_resources' : 'security_gate';
  }
  if (portal === 'boarding_portal' && (hasPerm(user, 'campus_ops:manage') || hasPerm(user, 'discipline:view') || hasPerm(user, 'welfare:view'))) {
    return hasPerm(user, 'campus_ops:manage') ? 'modules_resources' : 'operations';
  }
  if (portal === 'nursery_portal') return 'nursery_section';
  if (portal === 'primary_portal') return 'primary_section';
  if (portal === 'ict_portal') {
    if (hasPerm(user, 'report_cards:configure')) return 'report_card_config';
    if (hasPerm(user, 'inventory:view')) return 'inventory_procurement';
  }
  return 'overview';
}

const PORTAL_DISPLAY_NAMES: Record<string, string> = {
  principal_portal: 'Principal Executive Portal',
  vice_principal_portal: 'Vice Principal Portal',
  bursar_portal: 'Bursar & Finance Portal',
  secretary_portal: 'School Secretary & Registry Portal',
  discipline_portal: 'Discipline Master & Conduct Portal',
  welfare_portal: 'Student Welfare, Counseling & Health Portal',
  security_portal: 'Campus Security & Gate Portal',
  hod_portal: 'Head of Department Portal',
  exam_officer_portal: 'Examination Officer Portal',
  academic_coordinator_portal: 'Academic Coordinator Portal',
  hr_portal: 'Human Resources & Payroll Portal',
  inventory_portal: 'Inventory & Procurement Portal',
  library_portal: 'Library & Learning Resources Portal',
  health_portal: 'School Infirmary & Health Portal',
  transport_portal: 'Transport & Fleet Logistics Portal',
  boarding_portal: 'Boarding House & Dormitory Portal',
  ict_portal: 'ICT, Labs & Digital Systems Portal',
  nursery_portal: 'Nursery Education Portal',
  primary_portal: 'Primary Education Portal',
  staff_workspace: 'Staff Workspace',
};

export function RoleDutyPortal({
  user,
  school,
  lang,
  onChangeLang,
  theme,
  onToggleTheme,
  onLogout,
}: RoleDutyPortalProps) {
  const [tab, setTab] = useState<DutyPortalTab>(() => getDefaultTabForPortal(user));
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeSchool, setActiveSchool] = useState<School>(school);
  const [bannerError, setBannerError] = useState('');
  const [subscriptionBlocked, setSubscriptionBlocked] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState('');

  const [execSummary, setExecSummary] = useState<{
    activeStudents: number;
    activeStaff: number;
    pendingAdmissions: number;
    pendingApprovals: number | null;
    finance: { billed: number; collected: number; outstanding: number; expenses: number; pendingMoMoCount: number } | null;
    inventory: { lowStockCount: number; pendingPurchaseRequests: number } | null;
    security: { visitorsOnsite: number; openIncidents: number } | null;
  } | null>(null);

  const [students, setStudents] = useState<Student[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [roleRcPreview, setRoleRcPreview] = useState<ReportCardResponse | null>(null);
  const [roleRcTerm, setRoleRcTerm] = useState('Term 1');
  const [roleRcVersion, setRoleRcVersion] = useState<number | null>(null);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [assignClassByAdm, setAssignClassByAdm] = useState<Record<number, string>>({});
  const [admNoteById, setAdmNoteById] = useState<Record<number, string>>({});

  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [acadConfig, setAcadConfig] = useState<{
    academicYears: Array<{ id: number; name: string; is_current: number }>;
    classes: AcademicClass[];
    subjects: Array<{ id: number; name: string; code: string; coefficient: number }>;
    trades?: TechnicalTrade[];
    streams?: EducationStream[];
    feeStructures: FeeStructure[];
  }>({ academicYears: [], classes: [], subjects: [], trades: [], streams: [], feeStructures: [] });

  // Finance verification state
  const [submissions, setSubmissions] = useState<PaymentSubmission[]>([]);
  const [receipts, setReceipts] = useState<OfficialReceipt[]>([]);
  const [verifyNotes, setVerifyNotes] = useState<Record<number, string>>({});
  const [confirmAmounts, setConfirmAmounts] = useState<Record<number, string>>({});
  const [proofPreviewUrl, setProofPreviewUrl] = useState<{ url: string; mime: string; name: string } | null>(null);
  const [momoForm, setMomoForm] = useState({
    accountHolderName: '',
    phoneNumber: '',
    instructions: 'Dial *126# (MTN MoMo), transfer exact fee amount, and upload your transaction SMS/screenshot.',
    isActive: true,
  });
  const [omForm, setOmForm] = useState({
    accountHolderName: '',
    phoneNumber: '',
    instructions: 'Dial #150# (Orange Money), transfer exact fee amount, and upload your confirmation screenshot.',
    isActive: true,
  });

  // Parent meetings queue (for secretary / principal / discipline)
  const [parentMeetings, setParentMeetings] = useState<ParentMeetingRequestRecord[]>([]);
  const [meetingNotes, setMeetingNotes] = useState<Record<number, string>>({});

  // Personal assigned tasks queue (available to ALL authenticated staff roles)
  const [myTasks, setMyTasks] = useState<
    Array<{
      id: number;
      title: string;
      description: string;
      priority: string;
      due_date: string;
      status: string;
      assigned_to_user_id: number | null;
      assigned_to_name?: string | null;
      created_by_name?: string | null;
      department_name?: string | null;
    }>
  >([]);

  const portalKey = user.assignedPortal || user.portal_key || 'staff_workspace';
  const portalLabel = PORTAL_DISPLAY_NAMES[portalKey] || `${portalKey.replace(/_/g, ' ')}`;
  const currency = activeSchool.currency || 'XAF';

  const canOverview = hasPerm(user, 'dashboard:view') || hasPerm(user, 'reports:view');
  const canFinanceView = hasPerm(user, 'finance:view');
  const canFinanceManage =
    hasPerm(user, 'finance:verify') || hasPerm(user, 'finance:configure') || hasPerm(user, 'finance:reverse');
  const canFinanceConfigure = hasPerm(user, 'finance:configure');
  const canAdmissions = hasPerm(user, 'admissions:view') || hasPerm(user, 'admissions:manage');
  const canExportReportCards =
    ['platform_super_admin', 'school_owner', 'principal'].includes(user.role) ||
    hasPerm(user, 'report_cards:export');
  const canReportCardConfig =
    ['platform_super_admin', 'school_owner', 'principal'].includes(user.role) ||
    hasPerm(user, 'report_cards:configure');
  const canStudents = hasPerm(user, 'students:view') || hasPerm(user, 'students:manage') || canExportReportCards;
  const canMarksReview = hasPerm(user, 'marks:review') || hasPerm(user, 'marks:enter');
  const canReviewMarksStrict = hasPerm(user, 'marks:review');
  const canManageTeachers = hasPerm(user, 'staff:manage') || hasPerm(user, 'academics:manage');
  const canCurriculum = hasPerm(user, 'academics:manage');
  const canScanner = canAdmissions || canMarksReview || hasPerm(user, 'academics:manage');
  const canOperations =
    hasPerm(user, 'discipline:view') ||
    hasPerm(user, 'discipline:manage') ||
    hasPerm(user, 'academics:manage');
  const canHrStaff = hasPerm(user, 'staff:view') || hasPerm(user, 'staff:manage');
  const canPayroll = hasPerm(user, 'payroll:view') || hasPerm(user, 'payroll:manage');
  const canInventory = hasPerm(user, 'inventory:view') || hasPerm(user, 'inventory:manage');
  const canSecurity = hasPerm(user, 'security:view') || hasPerm(user, 'security:manage');
  const canSecretary = hasPerm(user, 'secretary:view') || hasPerm(user, 'secretary:manage');
  const canMarksView = canMarksReview || canSecretary || canExportReportCards;
  const canApprovals = hasPerm(user, 'approvals:manage') || hasPerm(user, 'tasks:manage') || canOverview;
  const canWelfare = hasPerm(user, 'welfare:view') || hasPerm(user, 'welfare:manage');
  const canMessaging = hasPerm(user, 'messaging:use') || canSecretary || canOverview;
  const canWhatsapp =
    [
      'platform_super_admin',
      'school_owner',
      'principal',
      'vice_principal',
      'school_administrator',
      'bursar',
      'accountant',
      'school_secretary',
      'admissions_officer',
      'discipline_master',
      'exam_officer',
      'academic_coordinator',
      'hod',
      'hr_officer',
    ].includes(user.role) || hasPerm(user, 'messaging:use');
  const canNursery =
    [
      'platform_super_admin',
      'school_owner',
      'principal',
      'vice_principal',
      'academic_coordinator',
      'nursery_coordinator',
      'nursery_teacher',
    ].includes(user.role) ||
    hasPerm(user, 'nursery:manage') ||
    hasPerm(user, 'academics:manage');
  const canPrimary =
    [
      'platform_super_admin',
      'school_owner',
      'principal',
      'vice_principal',
      'academic_coordinator',
      'head_teacher',
      'primary_coordinator',
      'primary_teacher',
      'exam_officer',
    ].includes(user.role) ||
    hasPerm(user, 'primary:manage') ||
    hasPerm(user, 'academics:manage');
  const canModules = hasPerm(user, 'library:manage') || hasPerm(user, 'campus_ops:manage') || hasPerm(user, 'settings:manage');
  const canBranding = hasPerm(user, 'settings:manage') || canFinanceManage;
  const canRbac = hasPerm(user, 'rbac:manage');
  const canProvision = hasPerm(user, 'users:provision') || hasPerm(user, 'users:view');
  const canAudit = hasPerm(user, 'audit:view');

  async function loadPortalData() {
    try {
      const cfgPromise = apiJson<typeof acadConfig>('/api/school/academics-config').catch(() => null);
      const summaryPromise = canOverview
        ? apiJson<NonNullable<typeof execSummary>>('/api/reports/executive-summary').catch(() => null)
        : Promise.resolve(null);
      const studentsPromise = canStudents ? apiJson<{ students: Student[] }>('/api/students').catch(() => ({ students: [] })) : Promise.resolve({ students: [] });
      const staffPromise =
        canHrStaff || canApprovals || canProvision || canSecretary
          ? apiJson<{ staff: StaffProfile[] }>('/api/school/staff').catch(() => ({ staff: [] }))
          : Promise.resolve({ staff: [] });
      const admPromise = canAdmissions ? apiJson<{ admissions: Admission[] }>('/api/admissions').catch(() => ({ admissions: [] })) : Promise.resolve({ admissions: [] });
      const finPromise = canFinanceView
        ? Promise.all([
            apiJson<{ submissions: PaymentSubmission[] }>('/api/payments/submissions').catch(() => ({ submissions: [] })),
            apiJson<{ receipts: OfficialReceipt[] }>('/api/receipts').catch(() => ({ receipts: [] })),
            apiJson<{ accounts: PaymentAccount[] }>('/api/school/payment-accounts').catch(() => ({ accounts: [] })),
          ])
        : Promise.resolve(null);
      const meetingsPromise =
        canSecretary || hasPerm(user, 'discipline:view')
          ? apiJson<{ meetings: ParentMeetingRequestRecord[] }>('/api/parent-meetings').catch(() => ({ meetings: [] }))
          : Promise.resolve({ meetings: [] });
      const tasksPromise = apiJson<{ tasks: typeof myTasks }>('/api/executive/tasks').catch(() => ({ tasks: [] }));

      const [cfg, sum, stRes, stfRes, admRes, finRes, mtgRes, taskRes] = await Promise.all([
        cfgPromise,
        summaryPromise,
        studentsPromise,
        staffPromise,
        admPromise,
        finPromise,
        meetingsPromise,
        tasksPromise,
      ]);

      if (cfg) setAcadConfig(cfg);
      if (sum) setExecSummary(sum);
      setStudents(stRes.students || []);
      setStaffList(stfRes.staff || []);
      setAdmissions(admRes.admissions || []);
      setParentMeetings(mtgRes.meetings || []);
      setMyTasks(taskRes.tasks || []);

      if (finRes) {
        const [subs, recs, accs] = finRes;
        setSubmissions(subs.submissions || []);
        setReceipts(recs.receipts || []);
        const mtn = accs.accounts?.find((a) => a.method === 'MTN_MOMO');
        if (mtn) {
          setMomoForm({
            accountHolderName: mtn.account_holder_name,
            phoneNumber: mtn.phone_number,
            instructions: mtn.instructions,
            isActive: Boolean(mtn.is_active),
          });
        }
        const om = accs.accounts?.find((a) => a.method === 'ORANGE_MONEY');
        if (om) {
          setOmForm({
            accountHolderName: om.account_holder_name,
            phoneNumber: om.phone_number,
            instructions: om.instructions,
            isActive: Boolean(om.is_active),
          });
        }
      }
    } catch (err) {
      if (isSubscriptionBlockedError(err)) {
        setSubscriptionBlocked(true);
      }
      setBannerError((err as Error).message);
    }
  }

  useEffect(() => {
    void loadPortalData();
  }, []);

  function notify(type: 'success' | 'error', msg: string) {
    if (type === 'success') {
      setBannerError('');
      setBannerSuccess(msg);
    } else {
      setBannerSuccess('');
      setBannerError(msg);
    }
  }

  async function downloadProtectedUrl(url: string) {
    try {
      const { blobUrl } = await fetchAuthenticatedBlob(url);
      openBlobDocument(blobUrl);
    } catch (err) {
      if (isSubscriptionBlockedError(err)) {
        setSubscriptionBlocked(true);
      }
      setBannerError((err as Error).message);
    }
  }

  async function openRoleReportCardPreview(studentId: number, term = roleRcTerm, versionNumber?: number | null) {
    setBannerError('');
    try {
      const qs = new URLSearchParams({ term });
      if (versionNumber) qs.set('version', String(versionNumber));
      const rc = await apiJson<ReportCardResponse>(`/api/students/${studentId}/report-card?${qs.toString()}`);
      setRoleRcPreview(rc);
      setRoleRcVersion(versionNumber ?? rc.packet?.versionNumber ?? null);
    } catch (err) {
      setBannerError((err as Error).message);
    }
  }

  async function previewProtectedProof(proofId: number, name: string) {
    try {
      const { blobUrl, mimeType } = await fetchAuthenticatedBlob(`/api/payments/proofs/${proofId}/download`);
      setProofPreviewUrl({ url: blobUrl, mime: mimeType, name });
    } catch (err) {
      setBannerError((err as Error).message);
    }
  }

  async function verifySubmission(subId: number, action: 'CONFIRM' | 'REJECT' | 'REQUEST_EVIDENCE') {
    setBannerError('');
    setBannerSuccess('');
    try {
      const res = await apiJson<{ receiptNumber?: string; status: string }>(`/api/payments/submissions/${subId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          confirmedAmount: confirmAmounts[subId] ? Number(confirmAmounts[subId]) : undefined,
          reasonOrNote: verifyNotes[subId] || '',
        }),
      });
      setBannerSuccess(
        action === 'CONFIRM'
          ? `Payment CONFIRMED. Official receipt ${res.receiptNumber} generated.`
          : `Submission updated to ${res.status}.`
      );
      await loadPortalData();
    } catch (err) {
      setBannerError((err as Error).message);
    }
  }

  async function savePaymentAccount(method: 'MTN_MOMO' | 'ORANGE_MONEY', form: typeof momoForm) {
    setBannerError('');
    setBannerSuccess('');
    try {
      await apiJson('/api/school/payment-accounts', {
        method: 'PUT',
        body: JSON.stringify({ method, ...form }),
      });
      setBannerSuccess(`${method === 'MTN_MOMO' ? 'MTN Mobile Money' : 'Orange Money'} account settings saved.`);
      await loadPortalData();
    } catch (err) {
      setBannerError((err as Error).message);
    }
  }

  async function reviewAdmission(admId: number, action: 'APPROVE' | 'REJECT' | 'REQUEST_CORRECTION') {
    setBannerError('');
    setBannerSuccess('');
    try {
      const res = await apiJson<{ studentRegNo?: string }>(`/api/admissions/${admId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          assignedClassId: assignClassByAdm[admId] ? Number(assignClassByAdm[admId]) : undefined,
          reasonOrNote: admNoteById[admId] || '',
        }),
      });
      setBannerSuccess(
        action === 'APPROVE'
          ? `Application approved and enrolled (${res.studentRegNo}).`
          : `Application updated (${action}).`
      );
      await loadPortalData();
    } catch (err) {
      setBannerError((err as Error).message);
    }
  }

  async function updateMeetingStatus(id: number, status: 'CONFIRMED' | 'RESCHEDULED' | 'COMPLETED' | 'DECLINED') {
    try {
      await apiJson(`/api/parent-meetings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, staffResponse: meetingNotes[id] || '' }),
      });
      setBannerSuccess(`Parent meeting request marked ${status}.`);
      await loadPortalData();
    } catch (err) {
      setBannerError((err as Error).message);
    }
  }

  async function updateTaskStatus(taskId: number, status: 'IN_PROGRESS' | 'COMPLETED') {
    try {
      await apiJson(`/api/executive/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBannerSuccess(`Task marked ${status.replace(/_/g, ' ').toLowerCase()}.`);
      await loadPortalData();
    } catch (err) {
      setBannerError((err as Error).message);
    }
  }

  const navItems: Array<{ id: DutyPortalTab; label: string; icon: typeof Activity; show: boolean }> = [
    { id: 'overview', label: 'Department Overview', icon: Activity, show: true },
    { id: 'executive_approvals', label: 'Tasks, Meetings & Approvals', icon: ClipboardCheck, show: canApprovals },
    { id: 'verify_payments', label: 'Payment Verification', icon: FileCheck2, show: canFinanceView },
    { id: 'expenses_cashbook', label: 'Expenses & Finance Reports', icon: DollarSign, show: canFinanceView },
    { id: 'fees_config', label: 'Fees & Installments', icon: Wallet, show: canFinanceConfigure },
    { id: 'momo_config', label: 'Mobile Money Channels', icon: Smartphone, show: canFinanceConfigure },
    { id: 'admissions_ocr', label: 'Admissions Review', icon: Award, show: canAdmissions },
    { id: 'students_directory', label: 'Students & Report Cards', icon: Users, show: canStudents },
    { id: 'welfare_lifecycle', label: 'Welfare & Lifecycle', icon: HeartHandshake, show: canWelfare },
    { id: 'teachers_marks', label: canMarksReview ? 'Teachers & Marks Review' : 'Submitted Marks & Roster', icon: FileCheck2, show: canMarksView },
    { id: 'timetable', label: lang === 'fr' ? 'Emploi du temps' : 'Timetable Builder', icon: CalendarDays, show: canCurriculum || canMarksReview || canOperations },
    { id: 'progression_sheets', label: lang === 'fr' ? 'Fiches de progression' : 'Progression Sheets', icon: FileCheck2, show: canCurriculum || canMarksReview || ['vice_principal', 'principal', 'hod', 'academic_coordinator'].includes(user.role) },
    { id: 'honour_rolls', label: lang === 'fr' ? 'Tableaux d’honneur' : 'Rankings & Honour Rolls', icon: Award, show: canCurriculum || canMarksReview || ['vice_principal', 'principal', 'exam_officer', 'academic_coordinator', 'hod'].includes(user.role) },
    { id: 'past_questions', label: lang === 'fr' ? 'Anciennes épreuves' : 'Past Exam Questions', icon: BookOpen, show: canCurriculum || canMarksReview || ['vice_principal', 'exam_officer', 'principal', 'academic_coordinator', 'hod'].includes(user.role) },
    { id: 'virtual_classroom', label: lang === 'fr' ? 'Classe Virtuelle' : 'Virtual Classroom', icon: Video, show: canMarksView || canCurriculum || canOperations },
    { id: 'academic_structure', label: 'Academic Systems', icon: BookOpen, show: canCurriculum },
    { id: 'curriculum_trades', label: 'Trades, Streams & Subjects', icon: Wrench, show: canCurriculum },
    { id: 'report_card_config', label: 'Report Card Configuration', icon: FileDown, show: canReportCardConfig },
    { id: 'report_scanner', label: 'Report Card Scanner', icon: ScanSearch, show: canScanner },
    { id: 'operations', label: 'Attendance & Discipline', icon: CalendarDays, show: canOperations },
    { id: 'hr_payroll', label: 'Payroll & Compensation', icon: Briefcase, show: canPayroll },
    { id: 'hr_staff', label: 'HR & Departments', icon: Users, show: canHrStaff },
    { id: 'inventory_procurement', label: 'Inventory & Procurement', icon: Package, show: canInventory },
    { id: 'security_gate', label: 'Campus Security & Gate', icon: ShieldAlert, show: canSecurity },
    { id: 'secretary_certificates', label: 'Secretariat & Certificates', icon: Building2, show: canSecretary },
    { id: 'nursery_section', label: 'Nursery Education', icon: Baby, show: canNursery },
    { id: 'primary_section', label: 'Primary Education', icon: GraduationCap, show: canPrimary },
    { id: 'messaging', label: 'Notices & Announcements', icon: MessageSquare, show: canMessaging },
    { id: 'whatsapp_center', label: 'WhatsApp Center', icon: Smartphone, show: canWhatsapp },
    { id: 'modules_resources', label: 'Library, Transport & Modules', icon: ToggleLeft, show: canModules },
    { id: 'branding_signatures', label: 'Branding & Signatures', icon: PenTool, show: canBranding },
    { id: 'rbac_org', label: 'Roles, Duty Posts & Portals', icon: Shield, show: canRbac },
    { id: 'user_provisioning', label: 'User Provisioning', icon: UserPlus, show: canProvision },
    { id: 'audit_logs', label: 'Activity Audit Logs', icon: Shield, show: canAudit },
    { id: 'security', label: 'Change My Password', icon: KeyRound, show: true },
  ];

  const activeNavLabel = navItems.find((n) => n.id === tab)?.label || 'Home Overview';

  const filteredStudents = students.filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.full_name.toLowerCase().includes(q) ||
      s.student_reg_no.toLowerCase().includes(q) ||
      (s.class_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-72 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/KRR_Global_Education_Emblem_fc14f529.png"
              alt="KRR GLOBAL Emblem"
              className="w-8 h-8 rounded-lg object-contain shrink-0"
            />
            <span className="font-display font-bold text-base tracking-tight truncate">KRR GLOBAL</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700"
            aria-label="Toggle Menu"
          >
            {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>

        <div className={`${mobileNavOpen ? 'block' : 'hidden'} lg:block p-4 space-y-5`}>
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800 space-y-1">
            <p className="text-xs font-semibold text-[#0F2942] dark:text-amber-400">
              {portalLabel}
            </p>
            <p className="font-semibold text-base pt-0.5 truncate">{user.full_name}</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
              {(lang === 'fr' ? user.dutyPost?.title_fr : user.dutyPost?.title_en) || user.dutyPost?.title_en || user.role.replace(/_/g, ' ')}
              {user.dutyPost?.department_name ? ` · ${user.dutyPost.department_name}` : ''}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{activeSchool.name}</p>
            {Array.isArray(user.authorizedPortals) && user.authorizedPortals.length > 1 && (
              <div className="pt-2">
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">
                  {lang === 'fr' ? 'Changer de poste' : 'Switch Duty Portal'}
                </label>
                <select
                  value={user.assignedPortal || user.portal_key || ''}
                  onChange={(e) => {
                    const nextRoute = PORTAL_KEY_TO_ROUTE[e.target.value];
                    if (nextRoute) navigateAppPath(nextRoute);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium"
                >
                  {user.authorizedPortals.map((pk) => (
                    <option key={pk} value={pk}>
                      {PORTAL_DISPLAY_NAMES[pk] || pk.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <nav className="space-y-1">
            {navItems
              .filter((n) => n.show)
              .map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-lg text-[15px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
          </nav>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <Globe className="w-3.5 h-3.5" /> Language
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => onChangeLang('en')}
                  className={`px-2 py-0.5 rounded font-semibold ${lang === 'en' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : ''}`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLang('fr')}
                  className={`px-2 py-0.5 rounded font-semibold ${lang === 'fr' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : ''}`}
                >
                  FR
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-full flex items-center justify-between py-1.5 text-slate-600 dark:text-slate-300"
            >
              <span>Theme</span>
              <span className="inline-flex items-center gap-1 font-medium">
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                {theme === 'dark' ? t(lang, 'lightMode') : t(lang, 'darkMode')}
              </span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center gap-2 py-2 text-rose-600 dark:text-rose-400 font-semibold hover:underline"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t(lang, 'signOut')}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800 text-sm">
          <p className="text-slate-600 dark:text-slate-400">
            <span>{portalLabel}</span>
            <span className="mx-2" aria-hidden="true">/</span>
            <strong className="text-slate-900 dark:text-white">{activeNavLabel}</strong>
          </p>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {activeSchool.name}
          </span>
        </div>
        {user.portalNeedsConfig && (
          <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Portal Configuration Notice — Staff Workspace Fallback Active</p>
              <p className="mt-0.5">
                Your assigned role or duty post does not yet have a dedicated portal template enabled. You have been routed to the safe Staff Workspace with your exact authorized permissions, and a notification has been queued for the Super Administrator.
              </p>
            </div>
          </div>
        )}

        {canExportReportCards && tab !== 'students_directory' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/25 px-4 py-2.5 text-xs text-sky-950 dark:text-sky-100">
            <div className="flex items-center gap-2">
              <FileDown className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
              <span>
                {lang === 'fr'
                  ? 'Votre poste est autorisé à exporter les bulletins officiels (PDF et Word).'
                  : 'Your duty post is authorized to export official student report cards (PDF & Word).'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTab('students_directory')}
              className="px-3 py-1.5 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] whitespace-nowrap"
            >
              {lang === 'fr' ? 'Ouvrir les bulletins' : 'Open Report Card Exports'}
            </button>
          </div>
        )}
        {subscriptionBlocked && (
          <div className="p-4 rounded-xl border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-sm text-amber-900 dark:text-amber-200 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>
              <strong>School Subscription Locked:</strong> Access is temporarily restricted pending subscription renewal. Please notify your School Administrator or Proprietor to submit renewal proof.
            </span>
          </div>
        )}
        {bannerError && (
          <div className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200 flex items-center justify-between gap-4">
            <span>{bannerError}</span>
            <button type="button" onClick={() => setBannerError('')} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        )}
        {bannerSuccess && (
          <div className="p-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-4">
            <span>{bannerSuccess}</span>
            <button type="button" onClick={() => setBannerSuccess('')} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        {tab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl font-bold">{portalLabel}</h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                {activeSchool.name} · Welcome, {user.full_name} ({user.dutyPost?.title_en || user.role.replace(/_/g, ' ')})
              </p>
            </div>

            {execSummary && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-xs text-slate-500">Active Students</span>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{execSummary.activeStudents}</p>
                  <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    Active Staff: {execSummary.activeStaff}
                  </p>
                </div>

                {execSummary.finance && (
                  <>
                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      <span className="text-xs text-slate-500">Collected School Fees</span>
                      <p className="mt-2 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatMoney(execSummary.finance.collected, currency, lang)}
                      </p>
                      <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                        Pending MoMo: {execSummary.finance.pendingMoMoCount}
                      </p>
                    </div>
                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      <span className="text-xs text-slate-500">Outstanding &amp; Expenses</span>
                      <p className="mt-2 font-mono text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
                        {formatMoney(execSummary.finance.outstanding, currency, lang)}
                      </p>
                      <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                        Expenses: {formatMoney(execSummary.finance.expenses, currency, lang)}
                      </p>
                    </div>
                  </>
                )}

                {execSummary.inventory && (
                  <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <span className="text-xs text-slate-500">Inventory &amp; Procurement</span>
                    <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                      {execSummary.inventory.pendingPurchaseRequests}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      Low Stock Alerts: {execSummary.inventory.lowStockCount}
                    </p>
                  </div>
                )}

                {execSummary.security && (
                  <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <span className="text-xs text-slate-500">Gate &amp; Campus Security</span>
                    <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{execSummary.security.visitorsOnsite}</p>
                    <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      Visitors On-Site · Open Incidents: {execSummary.security.openIncidents}
                    </p>
                  </div>
                )}

                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-xs text-slate-500">Admissions &amp; Approvals</span>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{execSummary.pendingAdmissions}</p>
                  <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    Pending Admissions
                    {execSummary.pendingApprovals !== null ? ` · Approvals: ${execSummary.pendingApprovals}` : ''}
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                  My Assigned Duties &amp; Tasks ({myTasks.length})
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Role: {user.role.replace(/_/g, ' ')} · Access items: {user.permissions?.length || 0}
                </span>
              </div>
              {myTasks.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No tasks are currently assigned to you. Use the quick links below to manage your daily duties.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {myTasks.slice(0, 8).map((tk) => (
                    <div key={tk.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white">{tk.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Priority: {tk.priority} · Status: {tk.status.replace(/_/g, ' ')}
                          {tk.due_date ? ` · Due: ${tk.due_date}` : ''}
                          {tk.department_name ? ` · ${tk.department_name}` : ''}
                        </p>
                        {tk.description && <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{tk.description}</p>}
                      </div>
                      {tk.status !== 'COMPLETED' && tk.status !== 'DONE' && (
                        <div className="flex items-center gap-2 shrink-0">
                          {tk.status === 'OPEN' && (
                            <button
                              type="button"
                              onClick={() => updateTaskStatus(tk.id, 'IN_PROGRESS')}
                              className="px-3 py-1.5 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              Start Task
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => updateTaskStatus(tk.id, 'COMPLETED')}
                            className="px-3 py-1.5 min-h-[38px] rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                          >
                            Mark Complete
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="font-display text-base font-bold">Your Tools &amp; Quick Navigation</h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {navItems
                  .filter((n) => n.show && n.id !== 'overview')
                  .map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className="p-4 min-h-[52px] rounded-lg border border-slate-200 dark:border-slate-800 hover:border-[#0F2942] dark:hover:border-amber-500 text-left flex items-center gap-3 transition-colors"
                      >
                        <Icon className="w-4 h-4 text-[#0F2942] dark:text-amber-400 shrink-0" />
                        <span className="text-sm font-semibold">{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>

            {parentMeetings.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 text-xs">
                <h2 className="font-display text-base font-bold">Parent Appointment Requests ({parentMeetings.length})</h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {parentMeetings.slice(0, 8).map((m) => (
                    <div key={m.id} className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-sm">
                          {m.subject} · <span className="font-mono text-xs">{m.preferred_date} {m.preferred_time}</span>
                        </p>
                        <p className="text-slate-500">
                          Parent: {m.parent_name || 'Parent'} {m.student_name ? `· Student: ${m.student_name}` : ''} · Status:{' '}
                          <strong>{m.status}</strong>
                        </p>
                      </div>
                      {m.status === 'REQUESTED' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            placeholder="Response note..."
                            value={meetingNotes[m.id] ?? ''}
                            onChange={(e) => setMeetingNotes({ ...meetingNotes, [m.id]: e.target.value })}
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={() => updateMeetingStatus(m.id, 'CONFIRMED')}
                            className="px-3 py-1 rounded bg-emerald-700 text-white font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => updateMeetingStatus(m.id, 'DECLINED')}
                            className="px-3 py-1 rounded border border-rose-400 text-rose-700 dark:text-rose-300 font-semibold"
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'verify_payments' && canFinanceView && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl font-bold">Mobile Money Verification &amp; Receipts</h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Verify MTN MoMo &amp; Orange Money transfers before issuing official QR-verified PDF receipts.
              </p>
            </div>

            {proofPreviewUrl && (
              <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Payment Evidence Preview · {proofPreviewUrl.name}</span>
                  <button
                    type="button"
                    onClick={() => setProofPreviewUrl(null)}
                    className="text-xs font-semibold px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                  >
                    Close
                  </button>
                </div>
                {proofPreviewUrl.mime.includes('pdf') ? (
                  <iframe src={proofPreviewUrl.url} title="Payment Proof PDF" className="w-full h-96 rounded border" />
                ) : (
                  <img src={proofPreviewUrl.url} alt="Payment evidence" className="max-h-96 rounded border object-contain" />
                )}
              </div>
            )}

            <div className="space-y-4">
              {submissions.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  No payment submissions found.
                </div>
              ) : (
                submissions.map((sub) => (
                  <div key={sub.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                      <div>
                        <p className="font-mono text-slate-500">
                          {sub.submission_ref} · {sub.status.replace(/_/g, ' ')}
                        </p>
                        <p className="font-display text-base font-bold">
                          {sub.student_name} ({sub.student_reg_no}) — {formatMoney(sub.amount_submitted, currency, lang)}
                        </p>
                      </div>
                      {sub.proof_id && (
                        <button
                          type="button"
                          onClick={() => previewProtectedProof(sub.proof_id!, sub.proof_filename || 'Proof')}
                          className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                        >
                          Inspect Evidence
                        </button>
                      )}
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2 font-mono">
                      <span>Method: {sub.payment_method} · {sub.transaction_ref}</span>
                      <span>Sender: {sub.sender_number}</span>
                      <span>Date: {sub.transaction_date}</span>
                    </div>
                    {sub.status !== 'CONFIRMED' && canFinanceManage ? (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <input
                          type="number"
                          placeholder={`Amount (${sub.amount_submitted})`}
                          value={confirmAmounts[sub.id] ?? ''}
                          onChange={(e) => setConfirmAmounts({ ...confirmAmounts, [sub.id]: e.target.value })}
                          className="w-40 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                        <input
                          placeholder="Verification note or rejection reason"
                          value={verifyNotes[sub.id] ?? ''}
                          onChange={(e) => setVerifyNotes({ ...verifyNotes, [sub.id]: e.target.value })}
                          className="flex-1 min-w-48 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() => verifySubmission(sub.id, 'CONFIRM')}
                          className="px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold"
                        >
                          Confirm &amp; Issue Receipt
                        </button>
                        <button
                          type="button"
                          onClick={() => verifySubmission(sub.id, 'REQUEST_EVIDENCE')}
                          className="px-3 py-1.5 rounded border border-amber-400 text-amber-700 dark:text-amber-300 font-semibold"
                        >
                          Request Evidence
                        </button>
                        <button
                          type="button"
                          onClick={() => verifySubmission(sub.id, 'REJECT')}
                          className="px-3 py-1.5 rounded border border-rose-400 text-rose-700 dark:text-rose-300 font-semibold"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      sub.receipt_id && (
                        <button
                          type="button"
                          onClick={() => downloadProtectedUrl(`/api/receipts/${sub.receipt_id}/pdf`)}
                          className="inline-flex items-center gap-1.5 font-semibold underline text-[#0F2942] dark:text-amber-400"
                        >
                          <Download className="w-3.5 h-3.5" /> Official Receipt {sub.receipt_number}
                        </button>
                      )
                    )}
                  </div>
                ))
              )}
            </div>

            {receipts.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
                <h2 className="font-display text-base font-bold">Issued Official Receipts ({receipts.length})</h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {receipts.slice(0, 20).map((rc) => (
                    <div key={rc.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong className="font-mono">{rc.receipt_number}</strong> · {rc.student_name} ·{' '}
                        <span className="font-mono tabular-nums">{formatMoney(rc.amount, rc.currency, lang)}</span>
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => downloadProtectedUrl(`/api/receipts/${rc.id}/pdf`)}
                          className="underline font-semibold text-[#0F2942] dark:text-amber-400"
                        >
                          {lang === 'fr' ? 'PDF' : 'Open PDF'}
                        </button>
                        {canFinanceManage && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await apiJson<{ reissueCount: number; receiptNumber: string }>(
                                  `/api/receipts/${rc.id}/reissue`,
                                  { method: 'POST', body: JSON.stringify({ reason: 'Authorized Bursar copy reissue' }) }
                                );
                                notify('success', `Reissued official copy #${res.reissueCount} for ${res.receiptNumber}.`);
                                await loadPortalData();
                              } catch (err) {
                                notify('error', (err as Error).message);
                              }
                            }}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {lang === 'fr' ? 'Réémettre copie' : 'Reissue Copy'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'momo_config' && canFinanceConfigure && (
          <div className="grid md:grid-cols-2 gap-6 text-sm">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="font-display text-lg font-bold">MTN Mobile Money Channel</h2>
              <input
                placeholder="Account Holder Name"
                value={momoForm.accountHolderName}
                onChange={(e) => setMomoForm({ ...momoForm, accountHolderName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="MTN MoMo Number"
                value={momoForm.phoneNumber}
                onChange={(e) => setMomoForm({ ...momoForm, phoneNumber: e.target.value })}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <textarea
                rows={3}
                value={momoForm.instructions}
                onChange={(e) => setMomoForm({ ...momoForm, instructions: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={momoForm.isActive}
                  onChange={(e) => setMomoForm({ ...momoForm, isActive: e.target.checked })}
                />
                Active for parent transfers
              </label>
              <button
                type="button"
                onClick={() => savePaymentAccount('MTN_MOMO', momoForm)}
                className="px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold"
              >
                Save MTN MoMo
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="font-display text-lg font-bold">Orange Money Channel</h2>
              <input
                placeholder="Account Holder Name"
                value={omForm.accountHolderName}
                onChange={(e) => setOmForm({ ...omForm, accountHolderName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Orange Money Number"
                value={omForm.phoneNumber}
                onChange={(e) => setOmForm({ ...omForm, phoneNumber: e.target.value })}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <textarea
                rows={3}
                value={omForm.instructions}
                onChange={(e) => setOmForm({ ...omForm, instructions: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={omForm.isActive}
                  onChange={(e) => setOmForm({ ...omForm, isActive: e.target.checked })}
                />
                Active for parent transfers
              </label>
              <button
                type="button"
                onClick={() => savePaymentAccount('ORANGE_MONEY', omForm)}
                className="px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold"
              >
                Save Orange Money
              </button>
            </div>
          </div>
        )}

        {tab === 'fees_config' && canFinanceConfigure && (
          <FeeManagementPanel
            currency={currency}
            lang={lang}
            academicYears={acadConfig.academicYears}
            classes={acadConfig.classes}
            trades={acadConfig.trades || []}
            streams={acadConfig.streams || []}
            feeStructures={acadConfig.feeStructures}
            students={students}
            onNotify={notify}
            onRefresh={loadPortalData}
          />
        )}

        {tab === 'expenses_cashbook' && canFinanceView && (
          <ExpensesCashbookView
            user={user}
            currency={currency}
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(msg) => notify('error', msg)}
          />
        )}

        {tab === 'admissions_ocr' && canAdmissions && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs">
            <h2 className="font-display text-lg font-bold">Student Admission Applications ({admissions.length})</h2>
            {admissions.length === 0 ? (
              <p className="text-slate-500">No applications found.</p>
            ) : (
              admissions.map((adm) => (
                <div key={adm.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm">{adm.student_full_name}</p>
                      <p className="font-mono text-slate-500">
                        {adm.application_number} · {adm.status} · Parent: {adm.parent_full_name} ({adm.telephone})
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {adm.documents.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => downloadProtectedUrl(`/api/documents/${d.id}/download`)}
                          className="underline text-[#0F2942] dark:text-amber-400"
                        >
                          {d.doc_type}
                        </button>
                      ))}
                    </div>
                  </div>
                  {!['ENROLLED', 'REJECTED'].includes(adm.status) && hasPerm(user, 'admissions:manage') && (
                    <div className="flex flex-col md:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <select
                        value={assignClassByAdm[adm.id] ?? (adm.requested_class_id ? String(adm.requested_class_id) : '')}
                        onChange={(e) => setAssignClassByAdm({ ...assignClassByAdm, [adm.id]: e.target.value })}
                        className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="">Assign Class...</option>
                        {acadConfig.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <input
                        placeholder="Review note..."
                        value={admNoteById[adm.id] ?? ''}
                        onChange={(e) => setAdmNoteById({ ...admNoteById, [adm.id]: e.target.value })}
                        className="flex-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={() => reviewAdmission(adm.id, 'APPROVE')}
                        className="px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold"
                      >
                        Approve &amp; Enroll
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewAdmission(adm.id, 'REQUEST_CORRECTION')}
                        className="px-3 py-1.5 rounded border border-amber-400 text-amber-700 dark:text-amber-300 font-semibold"
                      >
                        Request Correction
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewAdmission(adm.id, 'REJECT')}
                        className="px-3 py-1.5 rounded border border-rose-400 text-rose-700 dark:text-rose-300 font-semibold"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'students_directory' && canStudents && (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold">Enrolled Students Registry ({filteredStudents.length})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={roleRcTerm}
                    onChange={(e) => setRoleRcTerm(e.target.value)}
                    className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Term 1">Term 1</option>
                    <option value="Term 2">Term 2</option>
                    <option value="Term 3">Term 3</option>
                  </select>
                  <input
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student name, reg no, or class..."
                    className="w-full sm:w-72 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Reg No</th>
                      <th className="py-2 pr-4">Full Name</th>
                      <th className="py-2 pr-4">Class</th>
                      <th className="py-2 pr-4">Parent</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 text-right">Report Card</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredStudents.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-4 font-mono font-semibold">{s.student_reg_no}</td>
                        <td className="py-2.5 pr-4">{s.full_name}</td>
                        <td className="py-2.5 pr-4">{s.class_name || '—'}</td>
                        <td className="py-2.5 pr-4">{s.parent_name || '—'}</td>
                        <td className="py-2.5 pr-4 font-mono">{s.status}</td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => openRoleReportCardPreview(s.id, roleRcTerm, null)}
                            className="underline font-semibold text-[#0F2942] dark:text-amber-400"
                          >
                            Preview &amp; Export
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {roleRcPreview?.packet && (
              <div className="space-y-3">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setRoleRcPreview(null);
                      setRoleRcVersion(null);
                    }}
                    className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    Close Report Card Preview
                  </button>
                </div>
                <ReportCardDocument
                  packet={roleRcPreview.packet}
                  selectedVersion={roleRcVersion}
                  onSelectVersion={(v) => openRoleReportCardPreview(roleRcPreview.student.id, roleRcPreview.term, v)}
                  translationCheck={roleRcPreview.translationCheck}
                  canEditDraft={canMarksReview || hasPerm(user, 'report_cards:approve') || hasPerm(user, 'report_cards:publish')}
                  canOverrideGrades={hasPerm(user, 'marks:review') || hasPerm(user, 'report_cards:approve') || hasPerm(user, 'academics:manage')}
                  canApprovePublish={hasPerm(user, 'report_cards:approve') || hasPerm(user, 'report_cards:publish') || hasPerm(user, 'marks:review')}
                  canExportOfficial={canExportReportCards}
                  onPacketUpdated={(nextPacket, nextCheck) => {
                    setRoleRcPreview((prev) =>
                      prev
                        ? {
                            ...prev,
                            packet: nextPacket,
                            translationCheck: nextCheck ?? prev.translationCheck,
                            weightedAverage: nextPacket.summary.weightedAverage,
                            verificationCode: nextPacket.verificationCode,
                          }
                        : null
                    );
                  }}
                />
              </div>
            )}
          </div>
        )}

        {tab === 'welfare_lifecycle' && canWelfare && (
          <WelfareLifecycleView
            user={user}
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(msg) => notify('error', msg)}
          />
        )}

        {tab === 'timetable' && (canCurriculum || canMarksReview || canOperations) && (
          <TimetableManagementPanel
            lang={lang}
            classes={acadConfig.classes}
            subjects={acadConfig.subjects}
            teachers={staffList}
            academicYears={acadConfig.academicYears}
            canManage={canCurriculum}
          />
        )}

        {tab === 'progression_sheets' && (
          <ProgressionSheetsPanel
            lang={lang}
            classes={acadConfig.classes}
            subjects={acadConfig.subjects}
            teachers={staffList}
            academicYears={acadConfig.academicYears}
            onNotify={notify}
          />
        )}

        {tab === 'honour_rolls' && (
          <HonourRollsPanel
            lang={lang}
            classes={acadConfig.classes}
            academicYears={acadConfig.academicYears}
            onNotify={notify}
          />
        )}

        {tab === 'past_questions' && (
          <PastQuestionsPanel lang={lang} />
        )}

        {tab === 'virtual_classroom' && (canMarksView || canCurriculum || canOperations) && (
          <div className="space-y-8">
            <VirtualClassroomHub
              mode="admin"
              currentUserId={user.id}
              currentUserName={user.full_name}
              language={lang}
            />
            {canMarksReview && <VirtualClassroomAdminPanel scope="school_admin" language={lang} />}
          </div>
        )}

        {tab === 'teachers_marks' && canMarksView && (
          <TeacherManagementPanel
            lang={lang}
            academicYears={acadConfig.academicYears}
            classes={acadConfig.classes}
            subjects={acadConfig.subjects}
            onNotify={notify}
            initialSubView={canManageTeachers ? 'directory' : 'marks_review'}
            canManageTeachers={canManageTeachers}
            canReviewMarks={canReviewMarksStrict}
          />
        )}

        {tab === 'academic_structure' && canCurriculum && (
          <AcademicStructurePanel
            canEdit={canCurriculum}
            staffList={staffList}
            onNotify={notify}
            onStructureChanged={loadPortalData}
          />
        )}

        {tab === 'curriculum_trades' && canCurriculum && (
          <TradesStreamsSubjectsPanel
            canEdit={canCurriculum}
            classes={acadConfig.classes}
            staffList={staffList}
            onNotify={notify}
            onUpdated={loadPortalData}
          />
        )}

        {tab === 'report_card_config' && canReportCardConfig && (
          <ReportCardConfigPanel
            lang={lang}
            onNotify={notify}
            onOpenExports={() => setTab('students_directory')}
          />
        )}

        {tab === 'report_scanner' && canScanner && (
          <ReportCardScannerPanel
            canConfigure={hasPerm(user, 'settings:manage')}
            canReview={canAdmissions || canMarksReview}
            students={students}
            admissions={admissions}
            onNotify={notify}
          />
        )}

        {(tab === 'operations' || tab === 'hr_staff' || tab === 'messaging' || tab === 'modules_resources') && (
          <SchoolOperationsPanel
            section={tab}
            lang={lang}
            canAdmin={hasPerm(user, 'settings:manage') || hasPerm(user, 'staff:manage')}
            canAcademics={canOperations || canMarksReview}
            students={students}
            classes={acadConfig.classes}
            subjects={acadConfig.subjects}
            staffList={staffList}
            onNotify={notify}
            onRefreshStaff={loadPortalData}
          />
        )}

        {tab === 'hr_payroll' && canPayroll && (
          <HrPayrollView
            user={user}
            currency={currency}
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(msg) => notify('error', msg)}
          />
        )}

        {tab === 'inventory_procurement' && canInventory && (
          <InventoryProcurementView
            user={user}
            currency={currency}
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(msg) => notify('error', msg)}
          />
        )}

        {tab === 'security_gate' && canSecurity && (
          <SecurityGateView
            user={user}
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(msg) => notify('error', msg)}
          />
        )}

        {tab === 'secretary_certificates' && canSecretary && (
          <div className="space-y-6">
            <SecretaryCertificatesView
              user={user}
              lang={lang}
              onSuccess={(msg) => notify('success', msg)}
              onError={(msg) => notify('error', msg)}
            />
            {parentMeetings.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 text-xs">
                <h2 className="font-display text-base font-bold">Parent Appointment Desk ({parentMeetings.length})</h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {parentMeetings.map((m) => (
                    <div key={m.id} className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-2">
                      <div>
                        <p className="font-bold">
                          {m.subject} · <span className="font-mono">{m.preferred_date} {m.preferred_time}</span>
                        </p>
                        <p className="text-slate-500">
                          Parent: {m.parent_name || 'Parent'} ({m.parent_phone || '—'}) · Status: <strong>{m.status}</strong>
                        </p>
                      </div>
                      {m.status === 'REQUESTED' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateMeetingStatus(m.id, 'CONFIRMED')}
                            className="px-3 py-1 rounded bg-emerald-700 text-white font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => updateMeetingStatus(m.id, 'RESCHEDULED')}
                            className="px-3 py-1 rounded border border-amber-400 text-amber-700 dark:text-amber-300 font-semibold"
                          >
                            Reschedule
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'executive_approvals' && canApprovals && (
          <ExecutiveApprovalsView
            user={user}
            currency={currency}
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(msg) => notify('error', msg)}
          />
        )}

        {tab === 'branding_signatures' && canBranding && (
          <BrandingAndSignaturePanel
            school={activeSchool}
            canSettings={hasPerm(user, 'settings:manage')}
            canSignature={canFinanceManage || hasPerm(user, 'settings:manage')}
            onNotify={notify}
            onSchoolUpdated={(updated) => setActiveSchool(updated)}
          />
        )}

        {tab === 'rbac_org' && canRbac && (
          <RbacAndOrgPanel
            user={user}
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(msg) => notify('error', msg)}
          />
        )}

        {tab === 'user_provisioning' && canProvision && (
          <UserProvisioningPanel
            user={user}
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(msg) => notify('error', msg)}
          />
        )}

        {tab === 'audit_logs' && canAudit && (
          <AuditLogsView user={user} onError={(msg) => notify('error', msg)} />
        )}

        {tab === 'whatsapp_center' && canWhatsapp && (
          <SchoolWhatsappPanel lang={lang} onNotify={notify} />
        )}

        {tab === 'nursery_section' && canNursery && (
          <NurseryManagementPanel onNotify={notify} />
        )}

        {tab === 'primary_section' && canPrimary && (
          <PrimaryManagementPanel onNotify={notify} />
        )}

        {tab === 'security' && (
          <ChangePasswordCard
            lang={lang}
            onSuccess={(msg) => notify('success', msg)}
            onError={(err) => notify('error', err)}
          />
        )}
      </main>
    </div>
  );
}
