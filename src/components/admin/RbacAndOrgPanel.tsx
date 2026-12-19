import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  GitBranch,
  Layers,
  Plus,
  Shield,
  Trash2,
} from 'lucide-react';
import { apiJson } from '../../api';
import type { Lang } from '../../i18n';
import type {
  Department,
  DutyPost,
  PortalConfigAlert,
  PortalConfiguration,
  RbacPermission,
  RbacRole,
  User,
} from '../../types';

interface RbacAndOrgPanelProps {
  user: User;
  lang: Lang;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
  initialSubTab?: 'roles' | 'duty_posts' | 'portals';
}

export function RbacAndOrgPanel({
  user,
  lang,
  onSuccess,
  onError,
  initialSubTab = 'roles',
}: RbacAndOrgPanelProps) {
  const [subTab, setSubTab] = useState<'roles' | 'duty_posts' | 'portals'>(initialSubTab);
  const [loading, setLoading] = useState(true);

  const [permissions, setPermissions] = useState<RbacPermission[]>([]);
  const [roles, setRoles] = useState<RbacRole[]>([]);
  const [portals, setPortals] = useState<PortalConfiguration[]>([]);
  const [alerts, setAlerts] = useState<PortalConfigAlert[]>([]);
  const [knownPortalKeys, setKnownPortalKeys] = useState<string[]>([]);
  const [dutyPosts, setDutyPosts] = useState<DutyPost[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);

  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [editingPerms, setEditingPerms] = useState<string[]>([]);
  const [editingPortalKey, setEditingPortalKey] = useState<string>('staff_workspace');
  const [savingRole, setSavingRole] = useState(false);

  const [newRoleOpen, setNewRoleOpen] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({
    code: '',
    nameEn: '',
    nameFr: '',
    description: '',
    portalKey: 'staff_workspace',
    hierarchyLevel: '50',
  });

  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const [newPostForm, setNewPostForm] = useState({
    titleEn: '',
    titleFr: '',
    code: '',
    category: 'ADMINISTRATIVE',
    departmentId: '',
    defaultRoleId: '',
    portalKey: 'staff_workspace',
    reportsToPostId: '',
    approvalAuthorityLevel: '2',
    description: '',
    isActive: true,
  });

  const [portalForm, setPortalForm] = useState({
    portalKey: '',
    titleEn: '',
    titleFr: '',
    routeSlug: '',
    description: '',
    allowedModules: '',
    allowedWidgets: '',
    isActive: true,
  });

  const canManageRbac =
    user.role === 'platform_super_admin' ||
    Boolean(user.permissions?.includes('*') || user.permissions?.includes('rbac:manage'));
  const canManageOrg =
    user.role === 'platform_super_admin' ||
    Boolean(user.permissions?.includes('*') || user.permissions?.includes('org:manage'));

  async function loadData() {
    setLoading(true);
    try {
      const cat = await apiJson<{
        permissions: RbacPermission[];
        roles: RbacRole[];
        portals: PortalConfiguration[];
        portalAlerts: PortalConfigAlert[];
        knownPortalKeys: string[];
      }>('/api/rbac/catalog');
      setPermissions(cat.permissions || []);
      setRoles(cat.roles || []);
      setPortals(cat.portals || []);
      setAlerts(cat.portalAlerts || []);
      setKnownPortalKeys(cat.knownPortalKeys || []);

      if (cat.roles?.length && !selectedRoleId) {
        const firstEditable = cat.roles.find((r) => r.code !== 'platform_super_admin') || cat.roles[0];
        setSelectedRoleId(firstEditable.id);
        setEditingPerms(firstEditable.permissions || []);
        setEditingPortalKey(firstEditable.portal_key || 'staff_workspace');
      }

      if (user.school_id) {
        const [dpRes, deptRes] = await Promise.all([
          apiJson<{ dutyPosts: DutyPost[] }>('/api/org/duty-posts').catch(() => ({ dutyPosts: [] })),
          apiJson<{ departments: Department[] }>('/api/school/departments').catch(() => ({ departments: [] })),
        ]);
        setDutyPosts(dpRes.dutyPosts || []);
        setDepartments(deptRes.departments || []);
      }
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [user.school_id]);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) || null;

  function handleSelectRole(r: RbacRole) {
    setSelectedRoleId(r.id);
    setEditingPerms(r.permissions || []);
    setEditingPortalKey(r.portal_key || 'staff_workspace');
  }

  function togglePerm(key: string) {
    setEditingPerms((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function handleSaveRolePermissions() {
    if (!selectedRole) return;
    setSavingRole(true);
    try {
      await apiJson(`/api/rbac/roles/${selectedRole.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({
          permissions: editingPerms,
          portalKey: editingPortalKey,
          nameEn: selectedRole.name_en,
          nameFr: selectedRole.name_fr,
          description: selectedRole.description,
        }),
      });
      onSuccess(
        lang === 'fr'
          ? `Permissions mises à jour pour ${selectedRole.name_fr || selectedRole.name_en}.`
          : `Permissions saved for ${selectedRole.name_en}.`
      );
      await loadData();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSavingRole(false);
    }
  }

  async function handleCloneRole(r: RbacRole) {
    const customSuffix = Date.now().toString(36).slice(-3);
    try {
      const created = await apiJson<{ id: number; code: string }>(`/api/rbac/roles/${r.id}/clone`, {
        method: 'POST',
        body: JSON.stringify({
          code: `${r.code}_custom_${customSuffix}`,
          nameEn: `${r.name_en} (Custom)`,
          nameFr: `${r.name_fr || r.name_en} (Personnalisé)`,
          portalKey: r.portal_key,
        }),
      });
      onSuccess(`Cloned "${r.name_en}" into customizable school role "${created.code}".`);
      await loadData();
      setSelectedRoleId(created.id);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiJson<{ id: number; code: string }>('/api/rbac/roles', {
        method: 'POST',
        body: JSON.stringify({
          ...newRoleForm,
          hierarchyLevel: Number(newRoleForm.hierarchyLevel || 50),
          permissions: ['dashboard:view', 'messaging:use'],
        }),
      });
      setNewRoleOpen(false);
      setNewRoleForm({ code: '', nameEn: '', nameFr: '', description: '', portalKey: 'staff_workspace', hierarchyLevel: '50' });
      onSuccess(`Role "${res.code}" created.`);
      await loadData();
      setSelectedRoleId(res.id);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleDeleteRole(r: RbacRole) {
    try {
      await apiJson(`/api/rbac/roles/${r.id}`, { method: 'DELETE' });
      onSuccess(`Deleted custom role "${r.name_en}".`);
      setSelectedRoleId(null);
      await loadData();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  function startEditDutyPost(dp: DutyPost) {
    setEditingPostId(dp.id);
    setNewPostForm({
      titleEn: dp.title_en || '',
      titleFr: dp.title_fr || '',
      code: dp.code || '',
      category: dp.category || 'ADMINISTRATIVE',
      departmentId: dp.department_id ? String(dp.department_id) : '',
      defaultRoleId: dp.default_role_id ? String(dp.default_role_id) : '',
      portalKey: dp.portal_key || 'staff_workspace',
      reportsToPostId: dp.reports_to_post_id ? String(dp.reports_to_post_id) : '',
      approvalAuthorityLevel: String(dp.approval_authority_level ?? 2),
      description: dp.responsibilities || '',
      isActive: dp.is_active !== 0,
    });
  }

  function resetDutyPostForm() {
    setEditingPostId(null);
    setNewPostForm({
      titleEn: '',
      titleFr: '',
      code: '',
      category: 'ADMINISTRATIVE',
      departmentId: '',
      defaultRoleId: '',
      portalKey: 'staff_workspace',
      reportsToPostId: '',
      approvalAuthorityLevel: '2',
      description: '',
      isActive: true,
    });
  }

  async function handleCreateDutyPost(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      ...newPostForm,
      departmentId: newPostForm.departmentId ? Number(newPostForm.departmentId) : null,
      defaultRoleId: newPostForm.defaultRoleId ? Number(newPostForm.defaultRoleId) : null,
      reportsToPostId: newPostForm.reportsToPostId ? Number(newPostForm.reportsToPostId) : null,
      approvalAuthorityLevel: Number(newPostForm.approvalAuthorityLevel || 2),
      isActive: newPostForm.isActive,
    };
    try {
      if (editingPostId) {
        await apiJson(`/api/org/duty-posts/${editingPostId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onSuccess('Duty post updated.');
      } else {
        await apiJson('/api/org/duty-posts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSuccess('Duty post created and added to organisational chart.');
      }
      resetDutyPostForm();
      await loadData();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleDeleteDutyPost(id: number) {
    try {
      await apiJson(`/api/org/duty-posts/${id}`, { method: 'DELETE' });
      onSuccess('Duty post deleted.');
      await loadData();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  function startEditPortal(p: PortalConfiguration) {
    let mods: string[] = [];
    let widgets: string[] = [];
    try {
      mods = JSON.parse(p.allowed_modules_json || '[]');
    } catch {
      mods = [];
    }
    try {
      widgets = JSON.parse(p.allowed_widgets_json || '[]');
    } catch {
      widgets = [];
    }
    setPortalForm({
      portalKey: p.portal_key,
      titleEn: p.title_en,
      titleFr: p.title_fr || '',
      routeSlug: p.route_slug || `/${p.portal_key.replace(/_/g, '-')}`,
      description: p.description || '',
      allowedModules: mods.join(', '),
      allowedWidgets: widgets.join(', '),
      isActive: p.is_active !== 0,
    });
  }

  async function handleSavePortalConfig(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/rbac/portals', {
        method: 'PUT',
        body: JSON.stringify({
          portalKey: portalForm.portalKey,
          titleEn: portalForm.titleEn,
          titleFr: portalForm.titleFr || portalForm.titleEn,
          routeSlug: portalForm.routeSlug.trim() || undefined,
          description: portalForm.description,
          isActive: portalForm.isActive,
          allowedModules: portalForm.allowedModules
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          allowedWidgets: portalForm.allowedWidgets
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      onSuccess(`Portal configuration saved for "${portalForm.portalKey}".`);
      setPortalForm({
        portalKey: '',
        titleEn: '',
        titleFr: '',
        routeSlug: '',
        description: '',
        allowedModules: '',
        allowedWidgets: '',
        isActive: true,
      });
      await loadData();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleResolveAlert(id: number) {
    try {
      await apiJson(`/api/rbac/portal-alerts/${id}/resolve`, { method: 'POST' });
      onSuccess('Portal configuration alert resolved.');
      await loadData();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  // Group permissions by module_key
  const groupedPerms = permissions.reduce<Record<string, RbacPermission[]>>((acc, p) => {
    const key = p.module_key || 'general';
    if (!acc[key]) acc[key] = [];
    acc[key].push(p);
    return acc;
  }, {});

  const canModifySelectedRole =
    canManageRbac &&
    selectedRole &&
    selectedRole.code !== 'platform_super_admin' &&
    (selectedRole.school_id !== null || user.role === 'platform_super_admin');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {lang === 'fr' ? 'Gouvernance RBAC, Postes & Portails' : 'RBAC Governance, Duty Posts & Portals'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {lang === 'fr'
              ? 'Configurez les rôles, permissions granulaires, organigramme hiérarchique et portails par fonction.'
              : 'Configure roles, granular permissions, organisational reporting hierarchy, and role-bound portals.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('roles')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
              subTab === 'roles'
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Shield className="h-4 w-4" />
            Roles & Permissions
          </button>
          <button
            type="button"
            onClick={() => setSubTab('duty_posts')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
              subTab === 'duty_posts'
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <GitBranch className="h-4 w-4" />
            Duty Posts & Org Chart
          </button>
          <button
            type="button"
            onClick={() => setSubTab('portals')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
              subTab === 'portals'
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Layers className="h-4 w-4" />
            Portals ({alerts.length > 0 ? `${alerts.length} Alert` : portals.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Loading RBAC & organisational catalog...
        </div>
      ) : null}

      {!loading && subTab === 'roles' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Registered Roles ({roles.length})
              </h3>
              {canManageRbac && (
                <button
                  type="button"
                  onClick={() => setNewRoleOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" /> New Role
                </button>
              )}
            </div>

            {newRoleOpen && (
              <form
                onSubmit={handleCreateRole}
                className="space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/50 p-3 dark:border-blue-900 dark:bg-slate-900"
              >
                <div className="text-xs font-semibold text-blue-900 dark:text-blue-200">Create Custom School Role</div>
                <input
                  required
                  placeholder="Role code (e.g. boarding_warden)"
                  value={newRoleForm.code}
                  onChange={(e) => setNewRoleForm({ ...newRoleForm, code: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  required
                  placeholder="Role name (English)"
                  value={newRoleForm.nameEn}
                  onChange={(e) => setNewRoleForm({ ...newRoleForm, nameEn: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={newRoleForm.portalKey}
                  onChange={(e) => setNewRoleForm({ ...newRoleForm, portalKey: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {knownPortalKeys.map((pk) => (
                    <option key={pk} value={pk}>
                      Portal: {pk}
                    </option>
                  ))}
                </select>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNewRoleOpen(false)}
                    className="rounded-md border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white">
                    Create
                  </button>
                </div>
              </form>
            )}

            <div className="max-h-[600px] space-y-1.5 overflow-y-auto pr-1">
              {roles.map((r) => {
                const active = r.id === selectedRoleId;
                return (
                  <div
                    key={r.id}
                    onClick={() => handleSelectRole(r)}
                    className={`cursor-pointer rounded-lg border p-3 transition ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-medium text-slate-900 dark:text-white">{r.name_en}</div>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {r.code} → {r.portal_key}
                        </div>
                      </div>
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {r.is_system ? 'SYSTEM' : 'CUSTOM'} · {r.permissions.length}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-8">
            {selectedRole ? (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{selectedRole.name_en}</h3>
                      <span className="rounded-md border border-slate-300 px-2 py-0.5 font-mono text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                        Level {selectedRole.hierarchy_level}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{selectedRole.description}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canManageRbac && selectedRole.code !== 'platform_super_admin' && (
                      <button
                        type="button"
                        onClick={() => handleCloneRole(selectedRole)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Copy className="h-3.5 w-3.5" /> Clone Role
                      </button>
                    )}
                    {canManageRbac && !selectedRole.is_system && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRole(selectedRole)}
                        className="inline-flex items-center gap-1 rounded-md border border-red-300 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    )}
                    {canModifySelectedRole && (
                      <button
                        type="button"
                        disabled={savingRole}
                        onClick={handleSaveRolePermissions}
                        className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {savingRole ? 'Saving...' : 'Save Permissions'}
                      </button>
                    )}
                  </div>
                </div>

                {!canModifySelectedRole && selectedRole.school_id === null && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    System role templates are locked at the school level. Click <strong>Clone Role</strong> to create an editable school-specific version with customized permissions.
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Assigned Landing Portal
                    </label>
                    <select
                      disabled={!canModifySelectedRole}
                      value={editingPortalKey}
                      onChange={(e) => setEditingPortalKey(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
                    >
                      {knownPortalKeys.map((pk) => (
                        <option key={pk} value={pk}>
                          {pk}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end justify-end text-xs text-slate-500 tabular-nums">
                    {editingPerms.length} / {permissions.length} permissions enabled
                  </div>
                </div>

                <div className="space-y-4">
                  {Object.entries(groupedPerms).map(([moduleKey, list]) => (
                    <div key={moduleKey} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {moduleKey}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {list.map((perm) => {
                          const checked = editingPerms.includes(perm.permission_key) || editingPerms.includes('*');
                          return (
                            <label
                              key={perm.permission_key}
                              className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2 text-xs transition ${
                                checked
                                  ? 'border-blue-300 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/20'
                                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={!canModifySelectedRole}
                                checked={checked}
                                onChange={() => togglePerm(perm.permission_key)}
                                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1 font-medium text-slate-800 dark:text-slate-100">
                                  <span>{lang === 'fr' ? perm.label_fr || perm.label_en : perm.label_en}</span>
                                  {perm.is_sensitive ? (
                                    <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                      SENSITIVE
                                    </span>
                                  ) : null}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">{perm.permission_key}</div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {!loading && subTab === 'duty_posts' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {canManageOrg && user.school_id && (
            <form
              onSubmit={handleCreateDutyPost}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Building2 className="h-4 w-4 text-blue-600" />
                {editingPostId ? 'Edit Duty Post & Portal Assignment' : 'Add Organisational Duty Post'}
              </h3>
              <input
                required
                placeholder="Post Title (English) *"
                value={newPostForm.titleEn}
                onChange={(e) => setNewPostForm({ ...newPostForm, titleEn: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                placeholder="Post Title (French)"
                value={newPostForm.titleFr}
                onChange={(e) => setNewPostForm({ ...newPostForm, titleFr: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Code (auto if blank)"
                  value={newPostForm.code}
                  onChange={(e) => setNewPostForm({ ...newPostForm, code: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={newPostForm.category}
                  onChange={(e) => setNewPostForm({ ...newPostForm, category: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="EXECUTIVE">Executive</option>
                  <option value="ACADEMIC">Academic</option>
                  <option value="TEACHING">Teaching</option>
                  <option value="FINANCE">Finance</option>
                  <option value="ADMINISTRATIVE">Administrative</option>
                  <option value="DISCIPLINE">Discipline</option>
                  <option value="SECURITY">Security</option>
                  <option value="SUPPORT">Support</option>
                </select>
              </div>
              <select
                value={newPostForm.departmentId}
                onChange={(e) => setNewPostForm({ ...newPostForm, departmentId: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">-- Department --</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name_en} ({d.code})
                  </option>
                ))}
              </select>
              <select
                value={newPostForm.defaultRoleId}
                onChange={(e) => setNewPostForm({ ...newPostForm, defaultRoleId: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">-- Default Role --</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name_en} ({r.code})
                  </option>
                ))}
              </select>
              <select
                value={newPostForm.portalKey}
                onChange={(e) => setNewPostForm({ ...newPostForm, portalKey: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {knownPortalKeys.map((pk) => (
                  <option key={pk} value={pk}>
                    Portal: {pk}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newPostForm.reportsToPostId}
                  onChange={(e) => setNewPostForm({ ...newPostForm, reportsToPostId: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Reports to: Top</option>
                  {dutyPosts.map((dp) => (
                    <option key={dp.id} value={dp.id}>
                      {dp.title_en}
                    </option>
                  ))}
                </select>
                <select
                  value={newPostForm.approvalAuthorityLevel}
                  onChange={(e) => setNewPostForm({ ...newPostForm, approvalAuthorityLevel: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="1">Authority Lvl 1</option>
                  <option value="2">Authority Lvl 2</option>
                  <option value="3">Authority Lvl 3</option>
                  <option value="4">Authority Lvl 4</option>
                  <option value="5">Authority Lvl 5</option>
                </select>
              </div>
              <textarea
                rows={2}
                placeholder="Responsibilities & duties summary"
                value={newPostForm.description}
                onChange={(e) => setNewPostForm({ ...newPostForm, description: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              {editingPostId && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={newPostForm.isActive}
                    onChange={(e) => setNewPostForm({ ...newPostForm, isActive: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  Duty post active (auto-assigned on login)
                </label>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  {editingPostId ? 'Save Duty Post' : 'Create Duty Post'}
                </button>
                {editingPostId && (
                  <button
                    type="button"
                    onClick={resetDutyPostForm}
                    className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium dark:border-slate-700"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}

          <div className={canManageOrg && user.school_id ? 'lg:col-span-8' : 'lg:col-span-12'}>
            {!user.school_id ? (
              <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                Select an active school tenant in the top bar to manage its organisational duty posts.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                    <tr>
                      <th className="px-4 py-3">Post & Department</th>
                      <th className="px-4 py-3">Default Role / Portal</th>
                      <th className="px-4 py-3">Reports To</th>
                      <th className="px-4 py-3 text-right">Authority</th>
                      <th className="px-4 py-3 text-right">Holders</th>
                      {canManageOrg && <th className="px-4 py-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {dutyPosts.map((dp) => (
                      <tr key={dp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900 dark:text-white">{dp.title_en}</span>
                            {dp.is_active === 0 && (
                              <span className="rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                                INACTIVE
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono">{dp.code}</span> · {dp.department_name || dp.category}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-slate-700 dark:text-slate-200">{dp.default_role_name || dp.default_role_code || '-'}</div>
                          <div className="font-mono text-slate-500">{dp.portal_key}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {dp.reports_to_title || 'Executive Head'}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">L{dp.approval_authority_level}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{dp.active_holders ?? 0}</td>
                        {canManageOrg && (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditDutyPost(dp)}
                                className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDutyPost(dp.id)}
                                className="rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                              >
                                Remove
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {!loading && subTab === 'portals' && (
        <div className="space-y-6">
          {alerts.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4" />
                Unconfigured Portal Alerts ({alerts.length})
              </div>
              {alerts.map((al) => (
                <div
                  key={al.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-3 text-xs dark:border-amber-900 dark:bg-slate-900"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white">{al.requested_portal_key}</span>{' '}
                    requested for {al.user_name || al.user_email || `User #${al.user_id}`}. {al.note}
                  </div>
                  {canManageRbac && (
                    <button
                      type="button"
                      onClick={() => handleResolveAlert(al.id)}
                      className="rounded border border-emerald-600 px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {canManageRbac && (
              <form
                onSubmit={handleSavePortalConfig}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Configure / Register Portal Template</h3>
                <input
                  required
                  placeholder="Portal Key (e.g. boarding_portal)"
                  value={portalForm.portalKey}
                  onChange={(e) => setPortalForm({ ...portalForm, portalKey: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  required
                  placeholder="Portal Title (English)"
                  value={portalForm.titleEn}
                  onChange={(e) => setPortalForm({ ...portalForm, titleEn: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  placeholder="Portal Title (French)"
                  value={portalForm.titleFr}
                  onChange={(e) => setPortalForm({ ...portalForm, titleFr: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  placeholder="Direct Route Slug (e.g. /welfare)"
                  value={portalForm.routeSlug}
                  onChange={(e) => setPortalForm({ ...portalForm, routeSlug: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  placeholder="Modules (comma-separated: overview, messaging, security)"
                  value={portalForm.allowedModules}
                  onChange={(e) => setPortalForm({ ...portalForm, allowedModules: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <textarea
                  rows={2}
                  placeholder="Description"
                  value={portalForm.description}
                  onChange={(e) => setPortalForm({ ...portalForm, description: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={portalForm.isActive}
                    onChange={(e) => setPortalForm({ ...portalForm, isActive: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  Portal active (uncheck to temporarily disable access)
                </label>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    Save Portal Template
                  </button>
                  {portalForm.portalKey && (
                    <button
                      type="button"
                      onClick={() =>
                        setPortalForm({
                          portalKey: '',
                          titleEn: '',
                          titleFr: '',
                          routeSlug: '',
                          description: '',
                          allowedModules: '',
                          allowedWidgets: '',
                          isActive: true,
                        })
                      }
                      className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium dark:border-slate-700"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </form>
            )}

            <div className={canManageRbac ? 'lg:col-span-8' : 'lg:col-span-12'}>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {portals.map((p) => {
                  let mods: string[] = [];
                  try {
                    mods = JSON.parse(p.allowed_modules_json || '[]');
                  } catch {
                    mods = [];
                  }
                  const active = p.is_active !== 0;
                  return (
                    <div
                      key={`${p.id}-${p.portal_key}`}
                      className={`rounded-xl border p-4 ${
                        active
                          ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                          : 'border-rose-300 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/20'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">{p.title_en}</div>
                          <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
                            {p.portal_key}
                            {p.route_slug ? ` · ${p.route_slug}` : ''}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
                            {p.school_id ? 'SCHOOL' : 'GLOBAL'}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              active
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                            }`}
                          >
                            {active ? 'ACTIVE' : 'DISABLED'}
                          </span>
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{p.description}</p>
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {mods.slice(0, 8).map((m) => (
                          <span
                            key={m}
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                      {canManageRbac && (
                        <div className="mt-3 flex justify-end border-t border-slate-200 pt-2 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => startEditPortal(p)}
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Edit / Toggle
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
