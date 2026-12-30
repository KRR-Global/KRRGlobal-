import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  FileText,
  HardDrive,
  History,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  apiFormData,
  apiJson,
  applyPublicDomainConfig,
  fetchAuthenticatedBlob,
  getEffectiveApiBaseUrl,
  openBlobDocument,
} from '../../api';
import type { SecretsAuditItem } from '../../types';

interface InfrastructureControlPanelProps {
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type InfraSubTab = 'overview' | 'database' | 'storage' | 'auth' | 'email' | 'api_errors' | 'backups' | 'secrets';

interface InfraSettings {
  active_storage_provider: 'AUTO' | 'SUPABASE' | 'LOCAL_PRIVATE';
  cloudinary_enabled: number;
  signed_url_expiry_seconds: number;
  max_upload_size_mb: number;
  allowed_mime_types: string[];
  allowed_extensions: string[];
  retention_days: number;
  bucket_privacy: Record<string, 'PRIVATE' | 'PUBLIC'>;
  auth_require_email_verification: number;
  auth_min_password_length: number;
  auth_reset_expiry_minutes: number;
  auth_session_expiry_hours: number;
  auth_max_failed_attempts: number;
  auth_lockout_minutes: number;
  smtp_host_override: string;
  smtp_port_override: number;
  smtp_secure_override: number;
  smtp_user_override: string;
  smtp_pass_masked: string;
  smtp_pass_configured: boolean;
  smtp_from_override: string;
  smtp_sender_name: string;
  supabase_url_override?: string;
  supabase_key_masked?: string;
  supabase_key_configured?: boolean;
  supabase_source?: string;
  cloudinary_cloud_name_override?: string;
  cloudinary_api_key_override?: string;
  cloudinary_api_secret_masked?: string;
  cloudinary_api_secret_configured?: boolean;
  cloudinary_source?: string;
  gemini_api_key_masked?: string;
  gemini_api_key_configured?: boolean;
  gemini_source?: string;
  cron_secret_masked?: string;
  cron_secret_configured?: boolean;
  cron_source?: string;
  primary_domain_url: string;
  allowed_origins: string[];
  api_base_url_override: string;
  contact_recipient_email: string;
  api_rate_limit_per_minute: number;
  maintenance_mode: number;
  maintenance_message: string;
  backup_retention_count: number;
  updated_at: string | null;
}

interface InfraOverviewResponse {
  database: {
    driver: string;
    isPostgres: boolean;
    isNeon: boolean;
    environment: string;
    productionNeonEnforced: boolean;
    target: { host: string; database: string; sslMode: string; isNeonDomain: boolean; configured: boolean };
    pool: { totalCount: number; idleCount: number; waitingCount: number } | null;
    error: string | null;
    connection: { ok: boolean; driver: string; version: string; latencyMs: number; error?: string };
    localSqliteSourceAvailable: boolean;
    schemaMigrations: Array<{ version: string; description: string; applied_at: string }>;
    recentMigrations: Array<Record<string, unknown>>;
  };
  storage: {
    supabaseConfigured: boolean;
    cloudinaryConfigured: boolean;
    strictCloudEnforced?: boolean;
    buckets: string[];
    stats: Array<{ storage_provider: string; storage_bucket: string; file_count: number; total_bytes: number }>;
  };
  auth: {
    total_users: number;
    active_users: number;
    suspended_users: number;
    activeSessions: number;
    failedLoginsRecorded: number;
  };
  email: {
    configured: boolean;
    source: string;
    host: string;
    port: number;
    secure: boolean;
    user: string;
    from: string;
    senderName: string;
    contactRecipientEmail?: string;
    contactFormSmtpOnly?: boolean;
    logsSummary: { total: number; sent: number; failed: number; queued: number };
  };
  api: {
    officialDomain: string;
    apiBaseUrl: string;
    allowedOrigins?: string[];
    hasExplicitPrimaryDomain?: boolean;
    hasExplicitApiBaseUrl?: boolean;
    vercelRuntime: boolean;
    maintenanceMode: boolean;
    maintenanceMessage: string;
    rateLimitPerMinute: number;
    recordedErrorsCount: number;
  };
  backups: {
    recent: Array<BackupRecord>;
  };
  settings: InfraSettings;
}

interface BackupRecord {
  id: number;
  backup_id: string;
  backup_type: string;
  storage_provider: string;
  storage_bucket: string;
  object_key: string;
  tables_count: number;
  total_rows: number;
  size_bytes: number;
  checksum_sha256: string;
  status: string;
  notes: string;
  created_at: string;
}

interface CloudObjectRow {
  id: number;
  file_uuid: string;
  school_id: number | null;
  school_name?: string | null;
  entity_type: string;
  original_filename: string;
  storage_provider: string;
  storage_bucket: string;
  object_key: string;
  mime_type: string;
  file_ext: string;
  size_bytes: number;
  sha256: string;
  access_level: string;
  retention_status: string;
  created_at: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function InfrastructureControlPanel({ onNotify }: InfrastructureControlPanelProps) {
  const ALLOWED_INFRA_SUBTABS: InfraSubTab[] = [
    'overview',
    'database',
    'storage',
    'auth',
    'email',
    'api_errors',
    'backups',
    'secrets',
  ];
  const [subTab, setSubTab] = useState<InfraSubTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('krr_infra_subtab') as InfraSubTab | null;
      if (saved && ALLOWED_INFRA_SUBTABS.includes(saved)) {
        return saved;
      }
    } catch {
      // ignore storage access issues
    }
    return 'overview';
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem('krr_infra_subtab', subTab);
    } catch {
      // ignore storage access issues
    }
  }, [subTab]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [overview, setOverview] = useState<InfraOverviewResponse | null>(null);
  const [settingsForm, setSettingsForm] = useState<InfraSettings | null>(null);
  const [smtpPasswordInput, setSmtpPasswordInput] = useState('');
  const [supabaseKeyInput, setSupabaseKeyInput] = useState('');
  const [cloudinarySecretInput, setCloudinarySecretInput] = useState('');
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [cronSecretInput, setCronSecretInput] = useState('');
  const [allowedOriginsInput, setAllowedOriginsInput] = useState('');

  // Database tab state
  const [dbTestResult, setDbTestResult] = useState<{
    summary?: Record<string, unknown>;
    connection?: { ok: boolean; driver: string; version: string; latencyMs: number; error?: string };
  } | null>(null);
  const [tableCounts, setTableCounts] = useState<Array<{ table: string; count: number }>>([]);
  const [migrationReport, setMigrationReport] = useState<Record<string, unknown> | null>(null);
  const [confirmExecuteMigration, setConfirmExecuteMigration] = useState(false);

  // Storage tab state
  const [storageConnectivity, setStorageConnectivity] = useState<{
    supabase?: { configured: boolean; connected: boolean; bucketCount: number; missingBuckets?: string[]; error?: string };
    cloudinary?: { configured: boolean; connected: boolean; cloudName: string; error?: string };
  } | null>(null);
  const [cloudObjects, setCloudObjects] = useState<CloudObjectRow[]>([]);
  const [bucketFilter, setBucketFilter] = useState('');
  const [uploadBucket, setUploadBucket] = useState('school-documents');
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Auth tab state
  const [userSearch, setUserSearch] = useState('');
  const [usersList, setUsersList] = useState<
    Array<{
      id: number;
      full_name: string;
      email: string;
      role: string;
      is_active: number;
      school_name?: string | null;
      created_at: string;
    }>
  >([]);
  const [loginHistory, setLoginHistory] = useState<
    Array<{
      id: number;
      email: string;
      outcome: string;
      reason: string;
      ip_address: string;
      school_name?: string | null;
      created_at: string;
    }>
  >([]);

  // Email tab state
  const [testEmailTarget, setTestEmailTarget] = useState('');
  const [emailTestOutput, setEmailTestOutput] = useState<{
    verify?: { status: string; detail: string };
    send?: { sent: boolean; status: string; detail: string } | null;
  } | null>(null);

  // Live individual service testers (WhatsApp / Payment Gateways / Gemini)
  const [diagBusy, setDiagBusy] = useState<'whatsapp' | 'payments' | 'gemini' | null>(null);
  const [diagResult, setDiagResult] = useState<{
    service: string;
    status: string;
    detail: string;
    extra?: Array<{ label: string; status: string; detail: string }>;
  } | null>(null);

  // Errors & Audit/Backups tab state
  const [errorLogs, setErrorLogs] = useState<
    Array<{
      id: number;
      severity: string;
      source: string;
      method: string;
      path: string;
      status_code: number;
      message: string;
      created_at: string;
    }>
  >([]);
  const [backupsList, setBackupsList] = useState<BackupRecord[]>([]);
  const [backupNotes, setBackupNotes] = useState('');
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: number;
      actor_email: string;
      category: string;
      config_key: string;
      status: string;
      reason: string;
      ip_address: string;
      created_at: string;
    }>
  >([]);
  const [secretsAudit, setSecretsAudit] = useState<{
    checkedAt: string;
    probedLive: boolean;
    secrets: SecretsAuditItem[];
  } | null>(null);
  const [probingSecrets, setProbingSecrets] = useState(false);

  async function loadOverview() {
    const res = await apiJson<InfraOverviewResponse>('/api/infrastructure/overview');
    setOverview(res);
    setSettingsForm(res.settings);
    setAllowedOriginsInput((res.settings.allowed_origins || []).join('\n'));
    applyPublicDomainConfig({
      primaryDomainUrl: res.api.officialDomain,
      apiBaseUrl: res.api.apiBaseUrl,
      hasExplicitPrimaryDomain: res.api.hasExplicitPrimaryDomain,
      hasExplicitApiBaseUrl: res.api.hasExplicitApiBaseUrl,
    });
  }

  async function loadTabDetails(targetTab: InfraSubTab, currentSearch = userSearch, currentBucket = bucketFilter) {
    if (targetTab === 'database') {
      const tbls = await apiJson<{ tables: Array<{ table: string; count: number }> }>('/api/infrastructure/database/tables');
      setTableCounts(tbls.tables || []);
    } else if (targetTab === 'storage') {
      const q = currentBucket ? `?bucket=${encodeURIComponent(currentBucket)}` : '';
      const res = await apiJson<{ objects: CloudObjectRow[] }>(`/api/infrastructure/storage/objects${q}`);
      setCloudObjects(res.objects || []);
    } else if (targetTab === 'auth') {
      const q = currentSearch.trim() ? `?q=${encodeURIComponent(currentSearch.trim())}` : '';
      const [uRes, hRes] = await Promise.all([
        apiJson<{ users: typeof usersList }>(`/api/infrastructure/auth/users${q}`),
        apiJson<{ history: typeof loginHistory }>('/api/infrastructure/auth/login-history'),
      ]);
      setUsersList(uRes.users || []);
      setLoginHistory(hRes.history || []);
    } else if (targetTab === 'api_errors') {
      const res = await apiJson<{ errors: typeof errorLogs }>('/api/infrastructure/errors');
      setErrorLogs(res.errors || []);
    } else if (targetTab === 'backups') {
      const [bRes, aRes] = await Promise.all([
        apiJson<{ backups: BackupRecord[] }>('/api/infrastructure/backups'),
        apiJson<{ logs: typeof auditLogs }>('/api/infrastructure/audit-logs'),
      ]);
      setBackupsList(bRes.backups || []);
      setAuditLogs(aRes.logs || []);
    } else if (targetTab === 'secrets') {
      const res = await apiJson<{ checkedAt: string; probedLive: boolean; secrets: SecretsAuditItem[] }>(
        '/api/infrastructure/secrets-status'
      );
      setSecretsAudit(res);
    }
  }

  async function refreshAll(targetTab = subTab) {
    setLoading(true);
    try {
      await loadOverview();
      await loadTabDetails(targetTab);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshAll(subTab);
  }, [subTab]);

  async function saveSettings(partial: Record<string, unknown>, successMsg: string) {
    setBusy(true);
    try {
      const res = await apiJson<{ settings: InfraSettings }>('/api/infrastructure/settings', {
        method: 'PUT',
        body: JSON.stringify(partial),
      });
      setSettingsForm(res.settings);
      setAllowedOriginsInput((res.settings.allowed_origins || []).join('\n'));
      setSmtpPasswordInput('');
      setSupabaseKeyInput('');
      setCloudinarySecretInput('');
      setGeminiKeyInput('');
      setCronSecretInput('');
      await loadOverview();
      onNotify('success', successMsg);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDatabaseProbe() {
    setBusy(true);
    try {
      const res = await apiJson<NonNullable<typeof dbTestResult>>('/api/infrastructure/database/test', { method: 'POST' });
      setDbTestResult(res);
      await loadTabDetails('database');
      onNotify(
        res.connection?.ok ? 'success' : 'error',
        res.connection?.ok
          ? `Database verified (${res.connection.driver}, ${res.connection.latencyMs}ms).`
          : res.connection?.error || 'Database probe failed.'
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRunSqliteMigration(dryRun: boolean) {
    setBusy(true);
    try {
      const res = await apiJson<{ report: Record<string, unknown> }>('/api/infrastructure/database/migrate-sqlite', {
        method: 'POST',
        body: JSON.stringify({ dryRun }),
      });
      setMigrationReport(res.report);
      setConfirmExecuteMigration(false);
      await refreshAll('database');
      onNotify(
        'success',
        dryRun
          ? 'Dry-run SQLite-to-PostgreSQL audit completed.'
          : 'Pre-migration snapshot archived and SQLite-to-PostgreSQL migration completed.'
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleStorageProbe() {
    setBusy(true);
    try {
      const res = await apiJson<{ connectivity: NonNullable<typeof storageConnectivity> }>('/api/infrastructure/storage/test', {
        method: 'POST',
      });
      setStorageConnectivity(res.connectivity);
      onNotify('success', 'Cloud storage diagnostics completed.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleInitSupabaseBuckets() {
    setBusy(true);
    try {
      const res = await apiJson<{
        ok: boolean;
        createdOrVerified?: string[];
        created?: string[];
        existing?: string[];
        error?: string;
      }>('/api/infrastructure/storage/init-buckets', { method: 'POST' });
      await handleStorageProbe();
      const createdCount = Array.isArray(res.created) ? res.created.length : 0;
      const existingCount = Array.isArray(res.existing)
        ? res.existing.length
        : Array.isArray(res.createdOrVerified)
          ? res.createdOrVerified.length
          : 0;
      onNotify(
        res.ok ? 'success' : 'error',
        res.ok
          ? `Supabase buckets ready: ${createdCount} created, ${existingCount} already active.`
          : res.error || 'Bucket initialization failed.'
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadCloudTestFile(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile) {
      onNotify('error', 'Select a file (.pdf, .docx, .xlsx, .pptx, .jpg, .png, etc.) first.');
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      fd.append('bucket', uploadBucket);
      fd.append('entityType', 'infrastructure_vault');
      const res = await apiFormData<{ file: CloudObjectRow }>('/api/files/upload', fd);
      setUploadFile(null);
      await loadTabDetails('storage');
      await loadOverview();
      onNotify('success', `Uploaded "${res.file.original_filename}" to ${res.file.storage_provider} (${res.file.storage_bucket}).`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadCloudFile(uuid: string) {
    try {
      const { blobUrl } = await fetchAuthenticatedBlob(`/api/files/${uuid}/download`);
      openBlobDocument(blobUrl);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDeleteCloudFile(uuid: string) {
    setBusy(true);
    try {
      await apiJson(`/api/files/${uuid}`, { method: 'DELETE' });
      await loadTabDetails('storage');
      await loadOverview();
      onNotify('success', 'Cloud object removed and audit logged.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleUserActive(userId: number, nextActive: boolean) {
    setBusy(true);
    try {
      await apiJson(`/api/infrastructure/auth/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      await loadTabDetails('auth');
      await loadOverview();
      onNotify('success', nextActive ? 'User account activated.' : 'User account suspended and active sessions revoked.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTestEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiJson<NonNullable<typeof emailTestOutput>>('/api/infrastructure/email/test', {
        method: 'POST',
        body: JSON.stringify({ to: testEmailTarget.trim() }),
      });
      setEmailTestOutput(res);
      await loadOverview();
      onNotify(
        res.verify?.status === 'OPERATIONAL' ? 'success' : 'error',
        res.verify?.detail || 'SMTP test executed.'
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleTriggerBackup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiJson<{ backup: BackupRecord }>('/api/infrastructure/backups/trigger', {
        method: 'POST',
        body: JSON.stringify({ notes: backupNotes || 'Manual Super Admin verified cloud snapshot' }),
      });
      setBackupNotes('');
      await refreshAll('backups');
      onNotify(
        'success',
        `Verified snapshot ${res.backup.backup_id} created (${res.backup.tables_count} tables, ${res.backup.total_rows} rows, SHA-256 verified).`
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadBackup(backupId: string) {
    try {
      const { blobUrl } = await fetchAuthenticatedBlob(`/api/infrastructure/backups/${backupId}/download`);
      openBlobDocument(blobUrl, `${backupId}.json`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleRunSecretsProbe() {
    setProbingSecrets(true);
    try {
      const res = await apiJson<{ checkedAt: string; probedLive: boolean; secrets: SecretsAuditItem[] }>(
        '/api/infrastructure/secrets-status?probe=1'
      );
      setSecretsAudit(res);
      onNotify('success', 'All live connection checks completed.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setProbingSecrets(false);
    }
  }

  async function handleRunSingleDiagnostic(target: 'whatsapp' | 'payments' | 'gemini') {
    setDiagBusy(target);
    try {
      if (target === 'whatsapp') {
        const res = await apiJson<{ status: string; detail: string; source?: string; verifiedName?: string }>(
          '/api/infrastructure/whatsapp/test',
          { method: 'POST' }
        );
        setDiagResult({
          service: 'WhatsApp Cloud API',
          status: res.status,
          detail: `${res.detail}${res.verifiedName ? ` (Verified name: ${res.verifiedName})` : ''}${res.source ? ` · Source: ${sourceLabel(res.source === 'DB' ? 'INFRA_SETTINGS' : res.source)}` : ''}`,
        });
        onNotify(res.status === 'OPERATIONAL' ? 'success' : 'error', res.detail);
      } else if (target === 'payments') {
        const res = await apiJson<{
          status: string;
          detail: string;
          channels: Array<{ label: string; status: string; detail: string }>;
        }>('/api/infrastructure/payment-gateway/test', { method: 'POST' });
        setDiagResult({
          service: 'Payment Gateways (MTN MoMo & Orange Money)',
          status: res.status,
          detail: res.detail,
          extra: res.channels,
        });
        onNotify(res.status === 'OPERATIONAL' ? 'success' : 'error', res.detail);
      } else {
        const res = await apiJson<{ status: string; detail: string; source?: string }>(
          '/api/infrastructure/gemini/test',
          { method: 'POST' }
        );
        setDiagResult({
          service: 'Gemini API Key',
          status: res.status,
          detail: `${res.detail}${res.source ? ` · Source: ${sourceLabel(res.source)}` : ''}`,
        });
        onNotify(res.status === 'OPERATIONAL' ? 'success' : 'error', res.detail);
      }
      await refreshAll('secrets');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setDiagBusy(null);
    }
  }

  const sourceLabel = (src?: string) => {
    if (src === 'INFRA_SETTINGS' || src === 'DB') return 'Saved permanently in Database';
    if (src === 'INFRA_SETTINGS + ENV' || src === 'MIXED') return 'Database + Hosting Environment';
    if (src === 'ENV') return 'From Hosting Environment';
    return 'Not set up yet';
  };

  const friendlyStatusLabel = (status: string) => {
    if (status === 'OPERATIONAL' || status === 'ACTIVE') return 'Active & Working';
    if (status === 'CONFIGURED') return 'Saved (Untested)';
    if (status === 'WARNING') return 'Needs Attention';
    if (status === 'INVALID') return 'Invalid Credential';
    if (status === 'FAILED' || status === 'CONNECTION_FAILED') return 'Connection Failed';
    if (status === 'AWAITING_CREDENTIALS' || status === 'NOT_CONFIGURED') return 'Not Set Up Yet';
    return status.replace(/_/g, ' ');
  };

  const tabs: Array<{ id: InfraSubTab; label: string; icon: typeof Server }> = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'database', label: 'Database', icon: Database },
    { id: 'storage', label: 'Cloud Storage', icon: Cloud },
    { id: 'auth', label: 'Users & Security', icon: Lock },
    { id: 'email', label: 'Email (SMTP)', icon: Mail },
    { id: 'api_errors', label: 'Website & API', icon: ShieldAlert },
    { id: 'backups', label: 'Backups & Logs', icon: History },
    { id: 'secrets', label: 'Keys & Secrets', icon: KeyRound },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
            <ShieldCheck className="w-4 h-4" />
            Super Admin Settings
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">Cloud, Email &amp; Platform Settings</h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            Everything you save here is encrypted and stored permanently in your live Neon database. If a setting is left blank, the platform uses your hosting provider&apos;s environment variables.
          </p>
        </div>
        <button
          type="button"
          disabled={loading || busy}
          onClick={() => refreshAll(subTab)}
          className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 hover:opacity-95 disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* Sub-tab bar */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {!overview && loading ? (
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-500">
          Loading live infrastructure diagnostics...
        </div>
      ) : null}

      {/* 1. OVERVIEW & HEALTH */}
      {subTab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Primary Database</span>
                <span
                  className={`text-xs font-mono font-bold ${
                    overview.database.connection.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'
                  }`}
                >
                  {overview.database.connection.ok ? overview.database.driver : 'CONNECTION_FAILED'}
                </span>
              </div>
              <p className="text-sm font-bold">
                {overview.database.isNeon
                  ? `Neon PostgreSQL (${overview.database.target.host})`
                  : overview.database.isPostgres
                    ? 'PostgreSQL (PgLite Verification Mode)'
                    : 'SQLite Local Dev (Preview)'}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Latency: {overview.database.connection.latencyMs}ms · Production Guard:{' '}
                {overview.database.productionNeonEnforced ? 'Fail-Closed Enforced' : 'Dev Mode'}
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Cloud Storage &amp; Media</span>
                <span
                  className={`text-xs font-mono font-bold ${
                    overview.storage.supabaseConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {overview.storage.supabaseConfigured ? 'SUPABASE_READY' : 'LOCAL_PRIVATE_DEV'}
                </span>
              </div>
              <p className="text-sm font-bold">
                {overview.storage.buckets.length} Institutional Buckets · Active Policy: {overview.settings.active_storage_provider}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Cloudinary Media: {overview.storage.cloudinaryConfigured ? 'Configured' : 'Awaiting Credentials'}
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Official Domain &amp; API</span>
                <span
                  className={`text-xs font-mono font-bold ${
                    overview.api.maintenanceMode ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {overview.api.maintenanceMode ? 'MAINTENANCE_503' : 'LIVE_ROUTING'}
                </span>
              </div>
              <p className="text-sm font-bold truncate">{overview.api.apiBaseUrl}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Rate Limit: {overview.api.rateLimitPerMinute}/min · Recorded API Errors: {overview.api.recordedErrorsCount}
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Auth &amp; Accounts</span>
                <Users className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-sm font-bold">
                {overview.auth.active_users} Active / {overview.auth.total_users} Total Users
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Active Sessions: {overview.auth.activeSessions} · Suspended: {overview.auth.suspended_users} · Failed Logins:{' '}
                {overview.auth.failedLoginsRecorded}
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">SMTP Email Delivery</span>
                <span
                  className={`text-xs font-mono font-bold ${
                    overview.email.configured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {overview.email.configured ? overview.email.source : 'UNCONFIGURED'}
                </span>
              </div>
              <p className="text-sm font-bold">{overview.email.host || 'No SMTP Host Configured'}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Sent: {overview.email.logsSummary?.sent ?? 0} · Queued: {overview.email.logsSummary?.queued ?? 0} · Failed:{' '}
                {overview.email.logsSummary?.failed ?? 0}
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Verified Cloud Backups</span>
                <HardDrive className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-sm font-bold">{overview.backups.recent.length} Recent Verified Snapshot(s)</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Latest:{' '}
                {overview.backups.recent[0]
                  ? `${overview.backups.recent[0].backup_id} (${overview.backups.recent[0].total_rows} rows)`
                  : 'Trigger initial snapshot in Backups tab'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-bold mb-3">
              Applied Schema &amp; Infrastructure Migrations ({overview.database.schemaMigrations.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Version</th>
                    <th className="py-2 pr-4">Description</th>
                    <th className="py-2">Applied At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview.database.schemaMigrations.map((m) => (
                    <tr key={m.version}>
                      <td className="py-2.5 pr-4 font-mono font-semibold">{m.version}</td>
                      <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">{m.description}</td>
                      <td className="py-2.5 font-mono text-slate-500">{m.applied_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. NEON DATABASE & MIGRATION */}
      {subTab === 'database' && overview && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold">Database Diagnostics &amp; Drizzle ORM Engine</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Production deploys enforce <code>DATABASE_URL</code> (Neon PostgreSQL). In local preview without Neon secrets, SQLite Dev remains operational until cutover.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleDatabaseProbe}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 disabled:opacity-60"
              >
                <Database className="w-3.5 h-3.5" />
                Test Database Connection
              </button>
            </div>

            {dbTestResult?.connection && (
              <div
                className={`p-4 rounded-lg border text-xs ${
                  dbTestResult.connection.ok
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                }`}
              >
                <p className="font-bold">
                  {dbTestResult.connection.ok ? 'Connected' : 'Connection Failed'} · Driver: {dbTestResult.connection.driver} · Latency:{' '}
                  {dbTestResult.connection.latencyMs}ms
                </p>
                <p className="mt-1 font-mono">{dbTestResult.connection.version || dbTestResult.connection.error}</p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h2 className="font-display text-lg font-bold">PostgreSQL-Only Database Engine (Neon &amp; PGlite)</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              SQLite has been completely removed from KRR GLOBAL. Production deployments (Vercel and Netlify) connect exclusively to your Neon PostgreSQL database via <code>DATABASE_URL</code>, while local development and previews use embedded PostgreSQL (PGlite). Active Driver:{' '}
              <strong>{overview.database.driver}</strong>.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-bold mb-3">Live Database Table Row Inventory ({tableCounts.length} Tables)</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              {tableCounts.map((t) => (
                <div
                  key={t.table}
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                >
                  <span className="font-mono truncate pr-2">{t.table}</span>
                  <span className="font-mono font-bold tabular-nums">{t.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. SUPABASE & CLOUDINARY STORAGE */}
      {subTab === 'storage' && overview && settingsForm && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold">Permanent Cloud Storage Connections (Saved in Database)</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Keys entered here are encrypted and saved permanently to your live Neon database. Leaving a field blank automatically falls back to your hosting provider&apos;s environment variables.
              </p>
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              <div className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Supabase Storage</h3>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Source: {sourceLabel(settingsForm.supabase_source)}
                  </span>
                </div>
                <div className="space-y-3 text-sm">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Supabase Project URL</label>
                    <input
                      type="url"
                      placeholder="https://your-project.supabase.co"
                      value={settingsForm.supabase_url_override || ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, supabase_url_override: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Supabase Service Role Key {settingsForm.supabase_key_configured ? '(Saved)' : ''}
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder={settingsForm.supabase_key_masked || 'Enter service role key to store encrypted'}
                      value={supabaseKeyInput}
                      onChange={(e) => setSupabaseKeyInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      saveSettings(
                        {
                          supabase_url_override: settingsForm.supabase_url_override || '',
                          supabase_service_role_key_override: supabaseKeyInput || undefined,
                        },
                        'Supabase connection saved permanently to the database.'
                      )
                    }
                    className="px-4 py-2.5 min-h-[42px] text-sm font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
                  >
                    Save Supabase Settings
                  </button>
                  {settingsForm.supabase_key_masked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveSettings({ clearSupabaseKey: true }, 'Saved Supabase key cleared (env fallback active).')}
                      className="px-3.5 py-2.5 min-h-[42px] text-sm font-semibold rounded-lg border border-rose-300 text-rose-700 dark:text-rose-400"
                    >
                      Clear Saved Key
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Cloudinary Images &amp; Media</h3>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Source: {sourceLabel(settingsForm.cloudinary_source)}
                  </span>
                </div>
                <div className="space-y-3 text-sm">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Cloudinary Cloud Name</label>
                    <input
                      placeholder="e.g. my-school-cloud"
                      value={settingsForm.cloudinary_cloud_name_override || ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, cloudinary_cloud_name_override: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">API Key</label>
                      <input
                        placeholder="e.g. 1234567890"
                        value={settingsForm.cloudinary_api_key_override || ''}
                        onChange={(e) => setSettingsForm({ ...settingsForm, cloudinary_api_key_override: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        API Secret {settingsForm.cloudinary_api_secret_configured ? '(Saved)' : ''}
                      </label>
                      <input
                        type="password"
                        autoComplete="new-password"
                        placeholder={settingsForm.cloudinary_api_secret_masked || 'Enter API secret'}
                        value={cloudinarySecretInput}
                        onChange={(e) => setCloudinarySecretInput(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      saveSettings(
                        {
                          cloudinary_cloud_name_override: settingsForm.cloudinary_cloud_name_override || '',
                          cloudinary_api_key_override: settingsForm.cloudinary_api_key_override || '',
                          cloudinary_api_secret_override: cloudinarySecretInput || undefined,
                        },
                        'Cloudinary connection saved permanently to the database.'
                      )
                    }
                    className="px-4 py-2.5 min-h-[42px] text-sm font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
                  >
                    Save Cloudinary Settings
                  </button>
                  {settingsForm.cloudinary_api_secret_masked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveSettings({ clearCloudinarySecret: true }, 'Saved Cloudinary secret cleared (env fallback active).')}
                      className="px-3.5 py-2.5 min-h-[42px] text-sm font-semibold rounded-lg border border-rose-300 text-rose-700 dark:text-rose-400"
                    >
                      Clear Saved Secret
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-display text-lg font-bold">Storage Provider &amp; Security Policy</h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleStorageProbe}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700"
                  >
                    Test Connectivity
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleInitSupabaseBuckets}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
                  >
                    Init 13 Supabase Buckets
                  </button>
                </div>
              </div>

              {storageConnectivity && (
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-1.5">
                  <p>
                    <strong>Supabase Storage:</strong>{' '}
                    {storageConnectivity.supabase?.connected
                      ? `Connected (${storageConnectivity.supabase.bucketCount} buckets)`
                      : storageConnectivity.supabase?.error || 'Not configured'}
                  </p>
                  <p>
                    <strong>Cloudinary Media:</strong>{' '}
                    {storageConnectivity.cloudinary?.connected
                      ? `Connected (${storageConnectivity.cloudinary.cloudName})`
                      : storageConnectivity.cloudinary?.error || 'Not configured'}
                  </p>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Active Storage Provider</label>
                  <select
                    value={settingsForm.active_storage_provider}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        active_storage_provider: e.target.value as InfraSettings['active_storage_provider'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="AUTO">AUTO (Supabase Cloud + Cloudinary Images)</option>
                    <option value="SUPABASE">SUPABASE (Strict Cloud Buckets)</option>
                    <option value="LOCAL_PRIVATE" disabled={Boolean(overview?.storage.strictCloudEnforced)}>
                      {overview?.storage.strictCloudEnforced
                        ? 'LOCAL_PRIVATE (Disabled in Production)'
                        : 'LOCAL_PRIVATE (Local Preview Only)'}
                    </option>
                  </select>
                  {overview?.storage.strictCloudEnforced && (
                    <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                      Strict live cloud mode active: all uploads, branding assets, receipts, and backups require live Supabase Storage and/or Cloudinary. No local disk fallback is permitted.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Signed URL Expiry (seconds)</label>
                  <input
                    type="number"
                    min={60}
                    max={86400}
                    value={settingsForm.signed_url_expiry_seconds}
                    onChange={(e) => setSettingsForm({ ...settingsForm, signed_url_expiry_seconds: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Max Upload Size (MB)</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={settingsForm.max_upload_size_mb}
                    onChange={(e) => setSettingsForm({ ...settingsForm, max_upload_size_mb: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Retention Period (days)</label>
                  <input
                    type="number"
                    min={30}
                    max={36500}
                    value={settingsForm.retention_days}
                    onChange={(e) => setSettingsForm({ ...settingsForm, retention_days: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={settingsForm.cloudinary_enabled === 1}
                  onChange={(e) => setSettingsForm({ ...settingsForm, cloudinary_enabled: e.target.checked ? 1 : 0 })}
                />
                Enable Cloudinary optimization &amp; CDN transformations for raster images
              </label>

              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  saveSettings(
                    {
                      active_storage_provider: settingsForm.active_storage_provider,
                      cloudinary_enabled: settingsForm.cloudinary_enabled === 1,
                      signed_url_expiry_seconds: settingsForm.signed_url_expiry_seconds,
                      max_upload_size_mb: settingsForm.max_upload_size_mb,
                      retention_days: settingsForm.retention_days,
                    },
                    'Cloud storage & media policies updated.'
                  )
                }
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
              >
                Save Storage Policy
              </button>
            </div>

            <form
              onSubmit={handleUploadCloudTestFile}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <Upload className="w-4 h-4" />
                Unified Cloud Document &amp; Media Vault Upload
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Supports PDF, Word (.doc/.docx), Excel (.xls/.xlsx/.csv), PowerPoint (.ppt/.pptx), JPG/PNG/WebP, TXT, RTF, and ZIP with magic-byte validation and SHA-256 verification.
              </p>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Destination Cloud Bucket</label>
                  <select
                    value={uploadBucket}
                    onChange={(e) => setUploadBucket(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {overview.storage.buckets.map((b) => (
                      <option key={b} value={b}>
                        {b} ({settingsForm.bucket_privacy[b] || 'PRIVATE'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Select Document or Media File</label>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.rtf,.zip,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="w-full text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload to Cloud Vault
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <FileText className="w-4 h-4" />
                Cloud Storage Objects ({cloudObjects.length})
              </h2>
              <select
                value={bucketFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setBucketFilter(val);
                  loadTabDetails('storage', userSearch, val);
                }}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">All 13 Buckets</option>
                {overview.storage.buckets.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Filename</th>
                    <th className="py-2 pr-3">Bucket</th>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Size</th>
                    <th className="py-2 pr-3">Access</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {cloudObjects.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-500">
                        No cloud storage objects recorded yet.
                      </td>
                    </tr>
                  ) : (
                    cloudObjects.map((obj) => (
                      <tr key={obj.file_uuid}>
                        <td className="py-2.5 pr-3 font-medium">
                          {obj.original_filename}
                          {obj.school_name ? <span className="block text-[11px] text-slate-500">{obj.school_name}</span> : null}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">{obj.storage_bucket}</td>
                        <td className="py-2.5 pr-3 font-mono">{obj.storage_provider}</td>
                        <td className="py-2.5 pr-3 font-mono">{formatBytes(obj.size_bytes)}</td>
                        <td className="py-2.5 pr-3 font-mono">{obj.access_level}</td>
                        <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleDownloadCloudFile(obj.file_uuid)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCloudFile(obj.file_uuid)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-300 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. AUTH, SECURITY & USERS */}
      {subTab === 'auth' && settingsForm && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <KeyRound className="w-4 h-4" />
              Authentication &amp; Session Lockout Policies
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Min Password Length</label>
                <input
                  type="number"
                  min={6}
                  max={64}
                  value={settingsForm.auth_min_password_length}
                  onChange={(e) => setSettingsForm({ ...settingsForm, auth_min_password_length: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Reset Token Expiry (min)</label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={settingsForm.auth_reset_expiry_minutes}
                  onChange={(e) => setSettingsForm({ ...settingsForm, auth_reset_expiry_minutes: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Session TTL (hours)</label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={settingsForm.auth_session_expiry_hours}
                  onChange={(e) => setSettingsForm({ ...settingsForm, auth_session_expiry_hours: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Max Failed Attempts</label>
                <input
                  type="number"
                  min={3}
                  max={50}
                  value={settingsForm.auth_max_failed_attempts}
                  onChange={(e) => setSettingsForm({ ...settingsForm, auth_max_failed_attempts: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Lockout Duration (min)</label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={settingsForm.auth_lockout_minutes}
                  onChange={(e) => setSettingsForm({ ...settingsForm, auth_lockout_minutes: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                saveSettings(
                  {
                    auth_min_password_length: settingsForm.auth_min_password_length,
                    auth_reset_expiry_minutes: settingsForm.auth_reset_expiry_minutes,
                    auth_session_expiry_hours: settingsForm.auth_session_expiry_hours,
                    auth_max_failed_attempts: settingsForm.auth_max_failed_attempts,
                    auth_lockout_minutes: settingsForm.auth_lockout_minutes,
                  },
                  'Authentication security policies updated.'
                )
              }
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
            >
              Save Auth Policies
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold">Platform User Accounts ({usersList.length})</h2>
              <div className="flex gap-2">
                <input
                  placeholder="Search email or name..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => loadTabDetails('auth', userSearch, bucketFilter)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Filter
                </button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">School</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2 pr-3 font-medium">{u.full_name}</td>
                      <td className="py-2 pr-3 font-mono">{u.email}</td>
                      <td className="py-2 pr-3">{u.role}</td>
                      <td className="py-2 pr-3">{u.school_name || 'Platform Global'}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded font-mono font-bold ${
                            u.is_active ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {u.is_active ? 'ACTIVE' : 'SUSPENDED'}
                        </span>
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleUserActive(u.id, !u.is_active)}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {u.is_active ? 'Suspend' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-bold mb-3">Recent Authentication &amp; Lockout Events</h2>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Outcome</th>
                    <th className="py-2 pr-3">Reason</th>
                    <th className="py-2">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loginHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 pr-3 font-mono">{h.created_at}</td>
                      <td className="py-2 pr-3 font-mono">{h.email}</td>
                      <td className="py-2 pr-3 font-mono font-bold">{h.outcome}</td>
                      <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">{h.reason || 'Authenticated'}</td>
                      <td className="py-2 font-mono">{h.ip_address}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. SMTP & EMAIL SERVICES */}
      {subTab === 'email' && overview && settingsForm && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold">Email Server Settings (SMTP)</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Active source: <strong>{sourceLabel(overview.email.source)}</strong>. Settings saved here are encrypted and stored permanently in your live Neon database.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">SMTP Host</label>
                <input
                  placeholder="smtp.resend.com / smtp.zoho.com"
                  value={settingsForm.smtp_host_override}
                  onChange={(e) => setSettingsForm({ ...settingsForm, smtp_host_override: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Port</label>
                <input
                  type="number"
                  value={settingsForm.smtp_port_override}
                  onChange={(e) => setSettingsForm({ ...settingsForm, smtp_port_override: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">SMTP Username</label>
                <input
                  value={settingsForm.smtp_user_override}
                  onChange={(e) => setSettingsForm({ ...settingsForm, smtp_user_override: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  SMTP Password {settingsForm.smtp_pass_configured ? '(Configured)' : ''}
                </label>
                <input
                  type="password"
                  placeholder={settingsForm.smtp_pass_masked || 'Enter new password to store encrypted'}
                  value={smtpPasswordInput}
                  onChange={(e) => setSmtpPasswordInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">From Address</label>
                <input
                  placeholder="noreply@krrglobal.online"
                  value={settingsForm.smtp_from_override}
                  onChange={(e) => setSettingsForm({ ...settingsForm, smtp_from_override: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Sender Display Name</label>
                <input
                  value={settingsForm.smtp_sender_name}
                  onChange={(e) => setSettingsForm({ ...settingsForm, smtp_sender_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Contact Form Recipient Email (SMTP-Only Delivery)
                </label>
                <input
                  type="email"
                  placeholder="support@yourdomain.com (falls back to Support Email or From Address)"
                  value={settingsForm.contact_recipient_email || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, contact_recipient_email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  The public contact form strictly delivers through SMTP only—if SMTP is not configured or fails, submissions fail closed rather than pretending to send.
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={settingsForm.smtp_secure_override === 1}
                onChange={(e) => setSettingsForm({ ...settingsForm, smtp_secure_override: e.target.checked ? 1 : 0 })}
              />
              Use implicit TLS (port 465)
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  saveSettings(
                    {
                      smtp_host_override: settingsForm.smtp_host_override,
                      smtp_port_override: settingsForm.smtp_port_override,
                      smtp_secure_override: settingsForm.smtp_secure_override === 1,
                      smtp_user_override: settingsForm.smtp_user_override,
                      smtp_pass_override: smtpPasswordInput || undefined,
                      smtp_from_override: settingsForm.smtp_from_override,
                      smtp_sender_name: settingsForm.smtp_sender_name,
                      contact_recipient_email: settingsForm.contact_recipient_email,
                    },
                    'Encrypted SMTP & contact form settings saved.'
                  )
                }
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
              >
                Save SMTP Settings
              </button>
              {settingsForm.smtp_pass_masked && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => saveSettings({ clearSmtpPassword: true }, 'Stored SMTP password override cleared (hosting environment fallback active).')}
                  className="px-3 py-2 text-xs font-semibold rounded-lg border border-rose-300 text-rose-600"
                >
                  Clear Stored Password
                </button>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSendTestEmail}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold">Live SMTP Verification &amp; Test Dispatch</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Runs a live TCP/TLS handshake against the active SMTP server and optionally dispatches a real verification email.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Test Recipient Email (optional)</label>
                <input
                  type="email"
                  placeholder="admin@krrglobal.online"
                  value={testEmailTarget}
                  onChange={(e) => setTestEmailTarget(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
              >
                Verify SMTP &amp; Send Test Email
              </button>
            </div>
            {emailTestOutput && (
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-1">
                <p className="font-bold">Verify: {emailTestOutput.verify?.status}</p>
                <p>{emailTestOutput.verify?.detail}</p>
                {emailTestOutput.send ? (
                  <p className="pt-1 font-medium">
                    Dispatch: {emailTestOutput.send.status} — {emailTestOutput.send.detail}
                  </p>
                ) : null}
              </div>
            )}
          </form>
        </div>
      )}

      {/* 6. API, MAINTENANCE & ERROR LOGS */}
      {subTab === 'api_errors' && overview && settingsForm && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Live Domains, CORS Routing, Rate Limiting &amp; Maintenance Mode</h2>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-1.5">
              <p>
                <strong>Active Primary Domain:</strong> <code>{overview.api.officialDomain}</code> ·{' '}
                <strong>Active Public API:</strong> <code>{overview.api.apiBaseUrl}</code>
              </p>
              <p>
                <strong>Effective Runtime <code>VITE_API_BASE_URL</code>:</strong>{' '}
                <code>{getEffectiveApiBaseUrl() || '(same-origin /api)'}</code>
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Changes saved below take effect immediately in PostgreSQL for CORS origin checks, sitemap.xml, robots.txt, outbound email links, and browser API requests (used as the live runtime <code>VITE_API_BASE_URL</code> on deployed hosts—no rebuild required, with automatic same-origin fallback if unreachable). Local preview hosts stay on same-origin <code>/api</code>.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Primary Live Domain URL</label>
                <input
                  placeholder="https://krrglobal.online"
                  value={settingsForm.primary_domain_url || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, primary_domain_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Public API Base URL Override (optional)
                </label>
                <input
                  placeholder="Defaults to Primary Domain + /api"
                  value={settingsForm.api_base_url_override || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, api_base_url_override: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Additional Allowed Live Domains (CORS) — one domain per line
                </label>
                <textarea
                  rows={3}
                  placeholder={'https://www.krrglobal.online\nhttps://krr-global.vercel.app\nhttps://krr-global.netlify.app'}
                  value={allowedOriginsInput}
                  onChange={(e) => setAllowedOriginsInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Add every live custom domain or mirror allowed to call your API. <code>*.vercel.app</code> and <code>*.netlify.app</code> HTTPS preview domains are also supported.
                </p>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">API Rate Limit (req / min)</label>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  value={settingsForm.api_rate_limit_per_minute}
                  onChange={(e) => setSettingsForm({ ...settingsForm, api_rate_limit_per_minute: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Maintenance Notice Message</label>
                <input
                  placeholder="Scheduled database upgrade in progress..."
                  value={settingsForm.maintenance_message}
                  onChange={(e) => setSettingsForm({ ...settingsForm, maintenance_message: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-400">
              <input
                type="checkbox"
                checked={settingsForm.maintenance_mode === 1}
                onChange={(e) => setSettingsForm({ ...settingsForm, maintenance_mode: e.target.checked ? 1 : 0 })}
              />
              Enable Maintenance Mode (Returns HTTP 503 to tenant traffic while keeping Super Admin &amp; login operational)
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                saveSettings(
                  {
                    primary_domain_url: settingsForm.primary_domain_url,
                    api_base_url_override: settingsForm.api_base_url_override,
                    allowed_origins: allowedOriginsInput,
                    api_rate_limit_per_minute: settingsForm.api_rate_limit_per_minute,
                    maintenance_mode: settingsForm.maintenance_mode === 1,
                    maintenance_message: settingsForm.maintenance_message,
                  },
                  'Live domains, CORS allowlist, API rate limit & maintenance settings updated.'
                )
              }
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
            >
              Apply Live Domain, API &amp; Maintenance Settings
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-bold mb-3">System Error Telemetry ({errorLogs.length})</h2>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Severity</th>
                    <th className="py-2 pr-3">Endpoint</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {errorLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-500">
                        Zero recorded server errors.
                      </td>
                    </tr>
                  ) : (
                    errorLogs.map((e) => (
                      <tr key={e.id}>
                        <td className="py-2 pr-3 font-mono">{e.created_at}</td>
                        <td className="py-2 pr-3 font-mono font-bold">{e.severity}</td>
                        <td className="py-2 pr-3 font-mono">
                          {e.method} {e.path}
                        </td>
                        <td className="py-2 pr-3 font-mono">{e.status_code}</td>
                        <td className="py-2 text-rose-700 dark:text-rose-300">{e.message}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 7. VERIFIED BACKUPS & AUDIT TRAIL */}
      {subTab === 'backups' && settingsForm && (
        <div className="space-y-6">
          <form
            onSubmit={handleTriggerBackup}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold">Verified Full-Database Snapshots &amp; Checksums</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Exports every table with SHA-256 checksum verification to Supabase Cloud Storage (`system-backups` bucket) and private disk storage.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {busy ? 'Creating Backup...' : 'Create Verified Backup Now'}
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Snapshot Notes</label>
                <input
                  placeholder="e.g. Pre-term release snapshot"
                  value={backupNotes}
                  onChange={(e) => setBackupNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Backup Retention Count (Snapshots)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={settingsForm.backup_retention_count}
                    onChange={(e) => setSettingsForm({ ...settingsForm, backup_retention_count: Number(e.target.value) })}
                    className="flex-1 px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => saveSettings({ backup_retention_count: settingsForm.backup_retention_count }, 'Backup retention policy updated.')}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-bold mb-3">Cloud Backup Ledger ({backupsList.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Backup ID</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Tables / Rows</th>
                    <th className="py-2 pr-3">SHA-256 Digest</th>
                    <th className="py-2 text-right">Download</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {backupsList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-500">
                        No backups generated yet. Click "Create Verified Backup Now" above.
                      </td>
                    </tr>
                  ) : (
                    backupsList.map((b) => (
                      <tr key={b.backup_id}>
                        <td className="py-2.5 pr-3 font-mono font-semibold">{b.backup_id}</td>
                        <td className="py-2.5 pr-3 font-mono">{b.backup_type}</td>
                        <td className="py-2.5 pr-3 font-mono">{b.storage_provider}</td>
                        <td className="py-2.5 pr-3 font-mono">
                          {b.tables_count} / {b.total_rows}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">{b.checksum_sha256.slice(0, 18)}…</td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDownloadBackup(b.backup_id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Download className="w-3 h-3" />
                            JSON
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-bold mb-3">Infrastructure Audit Trail ({auditLogs.length})</h2>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Key</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {auditLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2 pr-3 font-mono">{a.created_at}</td>
                      <td className="py-2 pr-3 font-mono">{a.actor_email || 'System'}</td>
                      <td className="py-2 pr-3 font-mono">{a.category}</td>
                      <td className="py-2 pr-3 font-mono">{a.config_key}</td>
                      <td className="py-2 font-mono font-bold">{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 8. SECRETS & ENV CONFIGURATION AUDIT */}
      {subTab === 'secrets' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                Secrets &amp; Environment Configuration Readiness Audit
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Zero raw secret values or credentials are ever transmitted. Shows configuration boolean status, source, and live service probe telemetry.
              </p>
              {secretsAudit?.checkedAt && (
                <p className="text-[11px] font-mono text-slate-500 mt-1">
                  Last Checked: {secretsAudit.checkedAt} · Mode: {secretsAudit.probedLive ? 'Live Service Probe' : 'Configuration Inspection'}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={diagBusy !== null}
                onClick={() => handleRunSingleDiagnostic('whatsapp')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                {diagBusy === 'whatsapp' ? 'Testing WhatsApp...' : 'Test WhatsApp API'}
              </button>
              <button
                type="button"
                disabled={diagBusy !== null}
                onClick={() => handleRunSingleDiagnostic('payments')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                {diagBusy === 'payments' ? 'Checking MoMo...' : 'Test Payment Gateways'}
              </button>
              <button
                type="button"
                disabled={diagBusy !== null}
                onClick={() => handleRunSingleDiagnostic('gemini')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                {diagBusy === 'gemini' ? 'Validating Gemini...' : 'Validate Gemini Key'}
              </button>
              <button
                type="button"
                disabled={probingSecrets}
                onClick={handleRunSecretsProbe}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-sm font-semibold hover:opacity-95 disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${probingSecrets ? 'animate-spin' : ''}`} />
                {probingSecrets ? 'Checking Connections...' : 'Test All Connections'}
              </button>
            </div>
          </div>

          {diagResult && (
            <div
              className={`rounded-xl border p-5 space-y-2 text-sm ${
                diagResult.status === 'OPERATIONAL' || diagResult.status === 'ACTIVE'
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100'
                  : diagResult.status === 'WARNING'
                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100'
                    : 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-950 dark:text-rose-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">
                  {diagResult.service} — {friendlyStatusLabel(diagResult.status)}
                </p>
                <button type="button" onClick={() => setDiagResult(null)} className="text-xs font-semibold underline">
                  Dismiss
                </button>
              </div>
              <p>{diagResult.detail}</p>
              {diagResult.extra && diagResult.extra.length > 0 && (
                <div className="pt-2 space-y-1 text-xs border-t border-current/15">
                  {diagResult.extra.map((ch) => (
                    <p key={ch.label}>
                      <strong>{ch.label}:</strong> {friendlyStatusLabel(ch.status)} — {ch.detail}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {settingsForm && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div>
                <h3 className="font-display text-base font-bold">Optional Platform Keys (Saved Permanently in Database)</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  These keys are encrypted in your live Neon database and fall back to your hosting provider&apos;s environment variables if left empty.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Gemini API Key (AI Scanner &amp; WhatsApp Assistant) · <span className="font-normal text-slate-500">{sourceLabel(settingsForm.gemini_source)}</span>
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder={settingsForm.gemini_api_key_masked || 'Enter Gemini API key to store encrypted'}
                    value={geminiKeyInput}
                    onChange={(e) => setGeminiKeyInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  {settingsForm.gemini_api_key_masked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveSettings({ clearGeminiKey: true }, 'Saved Gemini key cleared (env fallback active).')}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Clear saved Gemini key
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Scheduled Reminders Secret (Cron) · <span className="font-normal text-slate-500">{sourceLabel(settingsForm.cron_source)}</span>
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder={settingsForm.cron_secret_masked || 'Enter cron secret token to store encrypted'}
                    value={cronSecretInput}
                    onChange={(e) => setCronSecretInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  {settingsForm.cron_secret_masked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveSettings({ clearCronSecret: true }, 'Saved Cron secret cleared (env fallback active).')}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Clear saved Cron secret
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={busy || (!geminiKeyInput.trim() && !cronSecretInput.trim())}
                onClick={() =>
                  saveSettings(
                    {
                      gemini_api_key_override: geminiKeyInput.trim() || undefined,
                      cron_secret_override: cronSecretInput.trim() || undefined,
                    },
                    'Platform keys saved permanently to the live database.'
                  )
                }
                className="px-5 py-2.5 min-h-[42px] rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-sm font-semibold disabled:opacity-50"
              >
                Save Keys Permanently
              </button>
            </div>
          )}

          {!secretsAudit ? (
            <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500">
              Loading environment configuration readiness audit...
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {secretsAudit.secrets.map((item) => (
                <div
                  key={item.key}
                  className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {item.category} · {item.key}
                      </span>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5">{item.label}</h3>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        item.probeStatus === 'OPERATIONAL' || item.probeStatus === 'ACTIVE'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.probeStatus === 'FAILED' || item.probeStatus === 'INVALID'
                            ? 'text-rose-700 dark:text-rose-400'
                            : item.probeStatus === 'CONFIGURED'
                              ? 'text-sky-700 dark:text-sky-400'
                              : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {friendlyStatusLabel(item.probeStatus)}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{item.detail}</p>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>Saved: {item.configured ? 'Yes' : 'No'}</span>
                    <span>Source: {sourceLabel(item.source)}</span>
                    {item.probeLatencyMs !== null && <span className="font-mono tabular-nums">{item.probeLatencyMs} ms</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
