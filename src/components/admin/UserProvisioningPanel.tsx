import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Unlock,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiJson } from '../../api';
import type { Lang } from '../../i18n';
import type {
  Department,
  DutyPost,
  ProvisionedUserRecord,
  RbacRole,
  User,
} from '../../types';

interface UserProvisioningPanelProps {
  user: User;
  lang: Lang;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function UserProvisioningPanel({ user, lang, onSuccess, onError }: UserProvisioningPanelProps) {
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
  const [oneTimeSecret, setOneTimeSecret] = useState<{ email: string; tempPassword: string } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [provisionForm, setProvisionForm] = useState({
    fullName: '',
    email: '',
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
      const [uRes, catRes, dpRes, deptRes] = await Promise.all([
        apiJson<{ users: ProvisionedUserRecord[] }>('/api/users'),
        apiJson<{ roles: RbacRole[]; knownPortalKeys: string[] }>('/api/rbac/catalog'),
        apiJson<{ dutyPosts: DutyPost[] }>('/api/org/duty-posts').catch(() => ({ dutyPosts: [] })),
        apiJson<{ departments: Department[] }>('/api/school/departments').catch(() => ({ departments: [] })),
      ]);
      setUsers(uRes.users || []);
      setRoles((catRes.roles || []).filter((r) => r.code !== 'platform_super_admin'));
      setPortalKeys(catRes.knownPortalKeys || []);
      setDutyPosts(dpRes.dutyPosts || []);
      setDepartments(deptRes.departments || []);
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
        temporaryPassword?: string;
      }>('/api/users/provision', {
        method: 'POST',
        body: JSON.stringify({
          ...provisionForm,
          dutyPostId: provisionForm.dutyPostId ? Number(provisionForm.dutyPostId) : null,
          departmentId: provisionForm.departmentId ? Number(provisionForm.departmentId) : null,
        }),
      });
      if (res.temporaryPassword) {
        setOneTimeSecret({ email: res.email, tempPassword: res.temporaryPassword });
        setCopiedSecret(false);
      }
      onSuccess(`Provisioned login for ${res.email}.`);
      setProvisionForm({
        fullName: '',
        email: '',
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

  async function handleForceResetPassword(u: ProvisionedUserRecord) {
    try {
      const res = await apiJson<{ ok: boolean; temporaryPassword?: string }>(`/api/users/${u.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res.temporaryPassword) {
        setOneTimeSecret({ email: u.email, tempPassword: res.temporaryPassword });
        setCopiedSecret(false);
      }
      onSuccess(`Password reset for ${u.email}. Active sessions invalidated and first-login password change enforced.`);
      await loadAll();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  function startEdit(u: ProvisionedUserRecord) {
    setEditingUser(u);
    setEditForm({
      fullName: u.full_name,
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
      const hay = `${u.full_name} ${u.email} ${u.role} ${u.duty_post_title || ''} ${u.staff_code || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!user.school_id) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        Select a school tenant from the top bar to provision and manage school user accounts.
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
          </p>
        </div>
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

      {oneTimeSecret && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="h-4 w-4" />
                One-Time Temporary Credentials Ready for Handoff
              </div>
              <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">
                Account: <span className="font-mono font-semibold">{oneTimeSecret.email}</span> · Temp Password:{' '}
                <span className="rounded border border-emerald-300 bg-white px-2 py-0.5 font-mono font-bold text-slate-900 dark:border-emerald-700 dark:bg-slate-900 dark:text-white">
                  {oneTimeSecret.tempPassword}
                </span>{' '}
                (User will be forced to change this password at first login.)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(oneTimeSecret.tempPassword);
                  setCopiedSecret(true);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-600 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
              >
                {copiedSecret ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedSecret ? 'Copied' : 'Copy Password'}
              </button>
              <button
                type="button"
                onClick={() => setOneTimeSecret(null)}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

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
              type="text"
              placeholder="Initial Password (leave blank to auto-generate)"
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
              <th className="px-4 py-3">Status</th>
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
                        {u.email} {u.phone ? `· ${u.phone}` : ''}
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
    </div>
  );
}
