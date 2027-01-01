import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  Search,
  Unlock,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { apiJson } from '../../api';
import type { Lang } from '../../i18n';
import type {
  Department,
  DutyPost,
  ProvisionedUserRecord,
  RbacRole,
  School,
  User,
} from '../../types';

interface UserProvisioningPanelProps {
  user: User;
  lang: Lang;
  schools?: School[];
  activeSchoolName?: string;
  onSelectSchool?: (schoolId: number | null) => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function UserProvisioningPanel({
  user,
  lang,
  schools,
  activeSchoolName,
  onSelectSchool,
  onSuccess,
  onError,
}: UserProvisioningPanelProps) {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<ProvisionedUserRecord[]>([]);
  const [roles, setRoles] = useState<RbacRole[]>([]);
  const [dutyPosts, setDutyPosts] = useState<DutyPost[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [portalKeys, setPortalKeys] = useState<string[]>([]);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [linkRequests, setLinkRequests] = useState<
    Array<{
      id: number;
      parent_name: string;
      parent_email: string;
      parent_phone: string;
      parent_verification_status?: string;
      student_id: number | null;
      student_reg_no: string;
      student_name_hint?: string;
      relationship: string;
      status: string;
      matched_student_name?: string | null;
      matched_student_reg_no?: string | null;
      matched_class_name?: string | null;
      review_note?: string;
      created_at: string;
    }>
  >([]);
  const [linkNotes, setLinkNotes] = useState<Record<number, string>>({});

  const [provisionForm, setProvisionForm] = useState({
    fullName: '',
    email: '',
    username: '',
    phone: '',
    role: 'teacher',
    dutyPostId: '',
    departmentId: '',
    portalKey: '',
    language: 'en',
    password: '',
    mustChangePassword: true,
    jobTitle: '',
    employmentType: 'FULL_TIME',
  });

  const [editingUser, setEditingUser] = useState<ProvisionedUserRecord | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    username: '',
    phone: '',
    role: '',
    dutyPostId: '',
    departmentId: '',
    portalKey: '',
    mustChangePassword: false,
  });

  const canProvision =
    user.role === 'platform_super_admin' ||
    Boolean(user.permissions?.includes('*') || user.permissions?.includes('users:provision'));

  async function loadAll() {
    if (!user.school_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [uRes, catRes, dpRes, deptRes, lrRes] = await Promise.all([
        apiJson<{ users: ProvisionedUserRecord[] }>('/api/users'),
        apiJson<{ roles: RbacRole[]; knownPortalKeys: string[] }>('/api/rbac/catalog'),
        apiJson<{ dutyPosts: DutyPost[] }>('/api/org/duty-posts').catch(() => ({ dutyPosts: [] })),
        apiJson<{ departments: Department[] }>('/api/school/departments').catch(() => ({ departments: [] })),
        apiJson<{ requests: typeof linkRequests }>('/api/school/parent-link-requests').catch(() => ({ requests: [] })),
      ]);
      setUsers(uRes.users || []);
      setRoles((catRes.roles || []).filter((r) => r.code !== 'platform_super_admin'));
      setPortalKeys(catRes.knownPortalKeys || []);
      setDutyPosts(dpRes.dutyPosts || []);
      setDepartments(deptRes.departments || []);
      setLinkRequests(lrRes.requests || []);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [user.school_id]);

  async function handleProvision(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiJson<{
        id: number;
        email: string;
        activationMethod?: string;
        emailSent?: boolean;
      }>('/api/users/provision', {
        method: 'POST',
        body: JSON.stringify({
          ...provisionForm,
          dutyPostId: provisionForm.dutyPostId ? Number(provisionForm.dutyPostId) : null,
          departmentId: provisionForm.departmentId ? Number(provisionForm.departmentId) : null,
        }),
      });
      onSuccess(
        res.activationMethod === 'ACTIVATION_LINK_EMAIL'
          ? `Provisioned account for ${res.email}. A single-use activation link has been dispatched to their email (valid 24 hours).`
          : `Provisioned login for ${res.email}.`
      );
      setProvisionForm({
        fullName: '',
        email: '',
        username: '',
        phone: '',
        role: 'teacher',
        dutyPostId: '',
        departmentId: '',
        portalKey: '',
        language: 'en',
        password: '',
        mustChangePassword: true,
        jobTitle: '',
        employmentType: 'FULL_TIME',
      });
      setFormOpen(false);
      await loadAll();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleSuspend(u: ProvisionedUserRecord) {
    const nextActive = Number(u.is_active) !== 1;
    try {
      await apiJson(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isActive: nextActive,
          suspendedReason: nextActive ? '' : 'Suspended by administrator from User Provisioning Center',
        }),
      });
      onSuccess(
        nextActive
          ? `Reactivated account ${u.email}.`
          : `Suspended account ${u.email} and revoked all active sessions.`
      );
      await loadAll();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  const [resetTarget, setResetTarget] = useState<ProvisionedUserRecord | null>(null);
  const [resetCustomPw, setResetCustomPw] = useState('');
  const [resetIssuedPw, setResetIssuedPw] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  async function handleForceResetPassword(u: ProvisionedUserRecord) {
    setResetTarget(u);
    setResetCustomPw('');
    setResetIssuedPw('');
  }

  async function executeResetPassword(mode: 'email' | 'auto' | 'custom') {
    if (!resetTarget) return;
    if (mode === 'custom' && resetCustomPw.trim().length < 8) {
      onError('Temporary password must be at least 8 characters.');
      return;
    }
    setResetBusy(true);
    try {
      const payload =
        mode === 'email' ? {} : mode === 'auto' ? { autoGenerate: true } : { newPassword: resetCustomPw.trim() };
      const res = await apiJson<{ ok: boolean; resetMethod?: string; tempPassword?: string }>(
        `/api/users/${resetTarget.id}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      if (mode === 'email') {
        onSuccess(`Single-use password reset link dispatched to ${resetTarget.email}. Active sessions invalidated.`);
        setResetTarget(null);
      } else {
        setResetIssuedPw(res.tempPassword || '');
        onSuccess(`Temporary password issued for ${resetTarget.email}. Mandatory change enforced on login.`);
      }
      await loadAll();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setResetBusy(false);
    }
  }

  async function handleRevokeSessions(u: ProvisionedUserRecord) {
    try {
      const res = await apiJson<{ ok: boolean; sessionsRevoked: number }>(`/api/users/${u.id}/revoke-sessions`, {
        method: 'POST',
      });
      onSuccess(`Revoked ${res.sessionsRevoked} active session(s) for ${u.email}.`);
      await loadAll();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleReviewLinkRequest(id: number, decision: 'APPROVED' | 'REJECTED') {
    setBusy(true);
    try {
      await apiJson(`/api/school/parent-link-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          decision,
          reviewNote: linkNotes[id] || '',
        }),
      });
      onSuccess(`Parent-student link request ${decision === 'APPROVED' ? 'approved and linked' : 'rejected'}.`);
      await loadAll();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(u: ProvisionedUserRecord) {
    setEditingUser(u);
    setEditForm({
      fullName: u.full_name,
      username: u.username || '',
      phone: u.phone || '',
      role: u.role,
      dutyPostId: u.duty_post_id ? String(u.duty_post_id) : '',
      departmentId: u.department_id ? String(u.department_id) : '',
      portalKey: u.portal_key || '',
      mustChangePassword: Boolean(u.must_change_password),
    });
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setBusy(true);
    try {
      await apiJson(`/api/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...editForm,
          dutyPostId: editForm.dutyPostId ? Number(editForm.dutyPostId) : null,
          departmentId: editForm.departmentId ? Number(editForm.departmentId) : null,
        }),
      });
      onSuccess(`Updated user ${editingUser.email}.`);
      setEditingUser(null);
      await loadAll();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const filteredUsers = users.filter((u) => {
    if (roleFilter && u.role !== roleFilter) return false;
    if (statusFilter === 'ACTIVE' && Number(u.is_active) !== 1) return false;
    if (statusFilter === 'SUSPENDED' && Number(u.is_active) !== 0) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${u.full_name} ${u.email} ${u.username || ''} ${u.role} ${u.duty_post_title || ''} ${u.staff_code || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!user.school_id) {
    const hasSchools = Boolean(schools && schools.length > 0);
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 space-y-3">
        <p>
          {hasSchools
            ? 'Select a school tenant below (or from the left sidebar) to provision and manage school user accounts.'
            : 'No school tenants are registered yet. Register or activate a school in SaaS Control first, then return here to provision its user accounts.'}
        </p>
        {hasSchools && onSelectSchool && (
          <select
            value=""
            onChange={(e) => {
              const id = e.target.value ? Number(e.target.value) : null;
              if (id) onSelectSchool(id);
            }}
            className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="">Choose a school...</option>
            {schools!.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {lang === 'fr' ? 'Centre de Provisionnement des Comptes' : 'User & Account Provisioning Center'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create staff & portal logins, assign duty posts, enforce first-login password updates, and revoke compromised sessions.
            {activeSchoolName ? ` Active school: ${activeSchoolName}.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {schools && schools.length > 0 && onSelectSchool && (
            <select
              value={user.school_id ?? ''}
              onChange={(e) => onSelectSchool(e.target.value ? Number(e.target.value) : null)}
              aria-label="Select school tenant"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {schools.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  School: {sc.name}
                </option>
              ))}
            </select>
          )}
          {canProvision && (
            <button
              type="button"
              onClick={() => setFormOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Provision User Account
            </button>
          )}
        </div>
      </div>

      {formOpen && canProvision && (
        <form
          onSubmit={handleProvision}
          className="space-y-4 rounded-xl border border-blue-200 bg-white p-5 shadow-sm dark:border-blue-900 dark:bg-slate-900"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Create New Login Account</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              required
              placeholder="Full Name *"
              value={provisionForm.fullName}
              onChange={(e) => setProvisionForm({ ...provisionForm, fullName: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              required
              type="email"
              placeholder="Email Address *"
              value={provisionForm.email}
              onChange={(e) => setProvisionForm({ ...provisionForm, email: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              placeholder="Username (optional, e.g. j.nfor)"
              value={provisionForm.username}
              onChange={(e) => setProvisionForm({ ...provisionForm, username: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              placeholder="Phone (+237...)"
              value={provisionForm.phone}
              onChange={(e) => setProvisionForm({ ...provisionForm, phone: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={provisionForm.role}
              onChange={(e) => setProvisionForm({ ...provisionForm, role: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.code}>
                  Role: {r.name_en} ({r.code})
                </option>
              ))}
            </select>
            <select
              value={provisionForm.dutyPostId}
              onChange={(e) => {
                const dp = dutyPosts.find((d) => String(d.id) === e.target.value);
                setProvisionForm({
                  ...provisionForm,
                  dutyPostId: e.target.value,
                  departmentId: dp?.department_id ? String(dp.department_id) : provisionForm.departmentId,
                  portalKey: dp?.portal_key || provisionForm.portalKey,
                  role: dp?.default_role_code || provisionForm.role,
                });
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">-- Duty Post (Optional) --</option>
              {dutyPosts.map((dp) => (
                <option key={dp.id} value={dp.id}>
                  {dp.title_en}
                </option>
              ))}
            </select>
            <select
              value={provisionForm.departmentId}
              onChange={(e) => setProvisionForm({ ...provisionForm, departmentId: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">-- Department (Optional) --</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name_en}
                </option>
              ))}
            </select>
            <select
              value={provisionForm.portalKey}
              onChange={(e) => setProvisionForm({ ...provisionForm, portalKey: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Portal: Auto from Duty Post / Role</option>
              {portalKeys.map((pk) => (
                <option key={pk} value={pk}>
                  Override Portal: {pk}
                </option>
              ))}
            </select>
            <input
              type="password"
              placeholder="Initial Password (leave blank to send activation link)"
              value={provisionForm.password}
              onChange={(e) => setProvisionForm({ ...provisionForm, password: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
              <input
                type="checkbox"
                checked={provisionForm.mustChangePassword}
                onChange={(e) => setProvisionForm({ ...provisionForm, mustChangePassword: e.target.checked })}
              />
              Force password change on first login
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      )}

      {editingUser && (
        <form
          onSubmit={handleSaveEdit}
          className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/40 p-4 dark:border-amber-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Edit Account: {editingUser.email}
            </h3>
            <button type="button" onClick={() => setEditingUser(null)} className="text-xs text-slate-500">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              required
              value={editForm.fullName}
              onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              placeholder="Username (optional)"
              value={editForm.username}
              onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={editForm.role}
              onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.code}>
                  {r.name_en} ({r.code})
                </option>
              ))}
            </select>
            <select
              value={editForm.dutyPostId}
              onChange={(e) => setEditForm({ ...editForm, dutyPostId: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">-- No Duty Post --</option>
              {dutyPosts.map((dp) => (
                <option key={dp.id} value={dp.id}>
                  {dp.title_en}
                </option>
              ))}
            </select>
            <select
              value={editForm.portalKey}
              onChange={(e) => setEditForm({ ...editForm, portalKey: e.target.value })}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Portal: Auto</option>
              {portalKeys.map((pk) => (
                <option key={pk} value={pk}>
                  {pk}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={editForm.mustChangePassword}
                onChange={(e) => setEditForm({ ...editForm, mustChangePassword: e.target.checked })}
              />
              Require password change
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Save Changes
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, role, or staff code..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="">All Roles</option>
          {roles.map((r) => (
            <option key={r.id} value={r.code}>
              {r.name_en}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active Only</option>
          <option value="SUSPENDED">Suspended Only</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-3">User & Contact</th>
              <th className="px-4 py-3">Role & Duty Post</th>
              <th className="px-4 py-3">Portal</th>
              <th className="px-4 py-3">Status & Last Login</th>
              {canProvision && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Loading school accounts...
                </td>
              </tr>
            ) : filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No user accounts match the current filter.
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => {
                const active = Number(u.is_active) === 1;
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{u.full_name}</div>
                      <div className="text-xs text-slate-500">
                        {u.email}
                        {u.username ? <span className="ml-1 font-mono text-slate-700 dark:text-slate-300">(@{u.username})</span> : null}
                        {u.phone ? ` · ${u.phone}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">{u.role}</div>
                      <div className="text-slate-500">{u.duty_post_title || u.department_name || 'Standard Assignment'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {u.portal_key || 'auto'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                            active
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
                          }`}
                        >
                          {active ? <UserCheck className="h-3 w-3" /> : <UserX className="h-3 w-3" />}
                          {active ? 'ACTIVE' : 'SUSPENDED'}
                        </span>
                        {u.must_change_password ? (
                          <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                            PW CHANGE REQ
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-500">
                        {u.last_login_at ? `Last login: ${String(u.last_login_at).slice(0, 16)}` : 'Never signed in'}
                      </div>
                    </td>
                    {canProvision && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(u)}
                            className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleForceResetPassword(u)}
                            className="inline-flex items-center gap-1 rounded border border-blue-300 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300"
                          >
                            <KeyRound className="h-3 w-3" /> Reset PW
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeSessions(u)}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                          >
                            <LogOut className="h-3 w-3" /> Revoke Sessions
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSuspend(u)}
                            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${
                              active
                                ? 'border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400'
                                : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300'
                            }`}
                          >
                            {active ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                            {active ? 'Suspend' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Parent-Student Link Request Approval Queue */}
      {canProvision && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Parent-Student Verification &amp; Link Requests ({linkRequests.filter((r) => r.status === 'PENDING').length} Pending)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Parents cannot access student records until school staff verify and approve each link request.
              </p>
            </div>
          </div>

          {linkRequests.length === 0 ? (
            <p className="text-xs text-slate-500">No parent-student link requests submitted for this school yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Parent / Guardian</th>
                    <th className="py-2 pr-3">Requested Student</th>
                    <th className="py-2 pr-3">Relationship</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {linkRequests.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-900 dark:text-white">{r.parent_name}</div>
                        <div className="text-slate-500">{r.parent_email} · {r.parent_phone}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {r.matched_student_name || r.student_name_hint || 'Manual match'}
                        </div>
                        <div className="font-mono text-slate-500">
                          {r.matched_student_reg_no || r.student_reg_no || 'No reg #'}
                          {r.matched_class_name ? ` · ${r.matched_class_name}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-medium">{r.relationship}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            r.status === 'APPROVED'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : r.status === 'REJECTED'
                                ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                                : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        {r.status === 'PENDING' ? (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <input
                              placeholder="Review note..."
                              value={linkNotes[r.id] || ''}
                              onChange={(e) => setLinkNotes({ ...linkNotes, [r.id]: e.target.value })}
                              className="w-32 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleReviewLinkRequest(r.id, 'APPROVED')}
                              className="inline-flex items-center gap-1 rounded border border-emerald-600 px-2 py-1 font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleReviewLinkRequest(r.id, 'REJECTED')}
                              className="inline-flex items-center gap-1 rounded border border-rose-500 px-2 py-1 font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-300"
                            >
                              <XCircle className="h-3 w-3" /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-500">{r.review_note || 'Reviewed'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Issue Temporary Password — {resetTarget.full_name}
                </h3>
                <p className="text-xs text-slate-500">{resetTarget.email} ({resetTarget.role})</p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Close
              </button>
            </div>
            {!resetIssuedPw ? (
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-slate-400">
                  Issue a temporary password (forced change on login) or send a single-use reset email link.
                </p>
                <input
                  type="text"
                  placeholder="Optional custom temp password (8+ chars)"
                  value={resetCustomPw}
                  onChange={(e) => setResetCustomPw(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void executeResetPassword('email')}
                    className="rounded-lg border border-slate-300 px-3 py-2 font-semibold dark:border-slate-700"
                  >
                    Email Link
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy || resetCustomPw.trim().length < 8}
                    onClick={() => void executeResetPassword('custom')}
                    className="rounded-lg border border-amber-500 px-3 py-2 font-semibold text-amber-800 disabled:opacity-50 dark:text-amber-300"
                  >
                    Use Custom PW
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void executeResetPassword('auto')}
                    className="rounded-lg bg-[#0F2942] px-3 py-2 font-semibold text-white disabled:opacity-50 dark:bg-amber-600"
                  >
                    Auto-Generate Temp PW
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    Share this one-time temporary password securely. It is hashed on the server and will not be displayed again.
                  </p>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 dark:border-amber-900 dark:bg-slate-950">
                    <code className="select-all break-all font-mono text-sm font-bold">{resetIssuedPw}</code>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(resetIssuedPw)}
                      className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-amber-600"
                    >
                      Copy
                    </button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="rounded-lg bg-[#0F2942] px-4 py-2 font-semibold text-white dark:bg-amber-600"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
