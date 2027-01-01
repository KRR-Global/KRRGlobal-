import crypto from 'crypto';
import { Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticate,
  escapeHtml,
  getAuthPolicySettings,
  hashPassword,
  hashToken,
  requireAnyPermission,
  requirePermission,
  requireSchoolContext,
  wrapRouterAsync,
} from '../security.ts';
import { sendEmailNotification } from '../services/notificationService.ts';
import {
  KNOWN_PORTAL_KEYS,
  seedRbacCatalog,
  seedSchoolOrganizationDefaults,
  writeEnterpriseAuditLog,
} from '../services/rbacService.ts';
import { assertTenantQuota, SaasLimitError } from '../services/saasService.ts';

export const rbacAndProvisioningRouter = wrapRouterAsync(Router());

// ---------------------------------------------------------------------------
// 1. RBAC CATALOG, ROLES, PERMISSIONS & PORTALS
// ---------------------------------------------------------------------------

rbacAndProvisioningRouter.get(
  '/rbac/catalog',
  authenticate,
  requireAnyPermission(['rbac:manage', 'users:view', 'users:provision', 'org:view', 'org:manage', 'staff:view', 'dashboard:view']),
  async (req, res) => {
    await seedRbacCatalog();
    const sid = req.effectiveSchoolId ?? null;
    if (sid) {
      await seedSchoolOrganizationDefaults(sid);
    }

    const permissions = await db
      .prepare(`SELECT * FROM rbac_permissions ORDER BY module_key ASC, action_key ASC, permission_key ASC`)
      .all();

    const isSuperCaller = req.user!.role === 'platform_super_admin';
    const portals = (sid
      ? await db
          .prepare(
            `SELECT * FROM portal_configurations
             WHERE (school_id = ? OR school_id IS NULL)
             ORDER BY CASE WHEN school_id IS NOT NULL THEN 0 ELSE 1 END, portal_key ASC`
          )
          .all(sid)
      : await db
          .prepare(`SELECT * FROM portal_configurations WHERE school_id IS NULL ORDER BY portal_key ASC`)
          .all()) as Array<Record<string, unknown>>;

    const roles = (sid
      ? await db
          .prepare(
            `SELECT r.*,
                    (SELECT COUNT(*) FROM users u WHERE u.role = r.code AND u.school_id = ?) AS user_count
             FROM rbac_roles r
             WHERE r.school_id = ? OR r.school_id IS NULL
             ORDER BY r.hierarchy_level DESC, r.is_system DESC, r.name_en ASC`
          )
          .all(sid, sid)
      : await db
          .prepare(
            `SELECT r.*,
                    (SELECT COUNT(*) FROM users u WHERE u.role = r.code) AS user_count
             FROM rbac_roles r
             WHERE r.school_id IS NULL
             ORDER BY r.hierarchy_level DESC, r.name_en ASC`
          )
          .all()) as Array<Record<string, unknown> & { id: number; code?: string }>;

    const rolePermRows = (await db
      .prepare(`SELECT role_id, permission_key FROM rbac_role_permissions WHERE granted = 1`)
      .all()) as Array<{ role_id: number; permission_key: string }>;

    const permMap = new Map<number, string[]>();
    for (const rp of rolePermRows) {
      const arr = permMap.get(rp.role_id) ?? [];
      arr.push(rp.permission_key);
      permMap.set(rp.role_id, arr);
    }

    const enrichedRoles = roles
      .filter((r) => isSuperCaller || r.code !== 'platform_super_admin')
      .map((r) => ({
        ...r,
        permissions: permMap.get(r.id) ?? [],
      }));

    const filteredPortals = isSuperCaller
      ? portals
      : portals.filter((p) => String(p.portal_key || '') !== 'super_admin');

    const visiblePortalKeys = isSuperCaller
      ? KNOWN_PORTAL_KEYS
      : KNOWN_PORTAL_KEYS.filter((k) => k !== 'super_admin');

    const portalAlerts = sid
      ? await db
          .prepare(
            `SELECT pca.*, u.full_name AS user_name, u.email AS user_email
             FROM portal_config_alerts pca
             LEFT JOIN users u ON u.id = pca.user_id
             WHERE pca.school_id = ? AND pca.status = 'OPEN'
             ORDER BY pca.created_at DESC`
          )
          .all(sid)
      : await db
          .prepare(
            `SELECT pca.*, u.full_name AS user_name, u.email AS user_email
             FROM portal_config_alerts pca
             LEFT JOIN users u ON u.id = pca.user_id
             WHERE pca.status = 'OPEN'
             ORDER BY pca.created_at DESC`
          )
          .all();

    res.json({
      permissions,
      portals: filteredPortals,
      roles: enrichedRoles,
      portalAlerts,
      knownPortalKeys: visiblePortalKeys,
    });
  }
);

rbacAndProvisioningRouter.post(
  '/rbac/roles',
  authenticate,
  requirePermission('rbac:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId ?? null;
    const { code, nameEn, nameFr, description, portalKey, hierarchyLevel, permissions } = req.body ?? {};
    const cleanCode = String(code || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');

    if (!cleanCode || !nameEn) {
      res.status(400).json({ error: 'Role code and English name are required.' });
      return;
    }
    if (cleanCode === 'platform_super_admin') {
      res.status(403).json({ error: 'Cannot create or overwrite platform_super_admin.' });
      return;
    }

    const targetPortal = String(portalKey || 'staff_workspace').trim() || 'staff_workspace';
    const clash = sid
      ? await db
          .prepare(`SELECT id FROM rbac_roles WHERE code = ? AND (school_id = ? OR school_id IS NULL)`)
          .get(cleanCode, sid)
      : await db.prepare(`SELECT id FROM rbac_roles WHERE code = ? AND school_id IS NULL`).get(cleanCode);
    if (clash) {
      res.status(409).json({ error: `Role code "${cleanCode}" already exists.` });
      return;
    }

    const permKeys: string[] = Array.isArray(permissions) ? permissions.map(String) : [];

    const roleId = await db.transaction(async () => {
      const ins = await db
        .prepare(
          `INSERT INTO rbac_roles (
            school_id, code, name_en, name_fr, description, portal_key, hierarchy_level, is_system, is_active, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`
        )
        .run(
          sid,
          cleanCode,
          String(nameEn).trim(),
          String(nameFr || nameEn).trim(),
          String(description || '').trim(),
          targetPortal,
          Math.max(1, Math.min(90, Number(hierarchyLevel ?? 50))),
          req.user!.id
        );
      const id = Number(ins.lastInsertRowid);
      for (const pk of permKeys) {
        await db
          .prepare(`INSERT OR IGNORE INTO rbac_role_permissions (role_id, permission_key, granted) VALUES (?, ?, 1)`)
          .run(id, pk);
      }
      return id;
    });

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'rbac',
      action: 'RBAC_ROLE_CREATED',
      entityType: 'rbac_role',
      entityId: roleId,
      after: { code: cleanCode, nameEn, portalKey: targetPortal, permissions: permKeys },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: roleId, code: cleanCode });
  }
);

rbacAndProvisioningRouter.post(
  '/rbac/roles/:id/clone',
  authenticate,
  requirePermission('rbac:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId ?? null;
    const sourceId = Number(req.params.id);
    const source = (await db
      .prepare(`SELECT * FROM rbac_roles WHERE id = ?`)
      .get(sourceId)) as
      | {
          id: number;
          school_id: number | null;
          code: string;
          name_en: string;
          name_fr: string;
          description: string;
          portal_key: string;
          hierarchy_level: number;
        }
      | undefined;

    if (!source || (source.school_id !== null && source.school_id !== sid && req.user!.role !== 'platform_super_admin')) {
      res.status(404).json({ error: 'Source role not found.' });
      return;
    }

    const { code, nameEn, nameFr, portalKey } = req.body ?? {};
    const newCode = String(code || `${source.code}_custom_${Date.now().toString(36).slice(-4)}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');

    const clash = sid
      ? await db
          .prepare(`SELECT id FROM rbac_roles WHERE code = ? AND (school_id = ? OR school_id IS NULL)`)
          .get(newCode, sid)
      : await db.prepare(`SELECT id FROM rbac_roles WHERE code = ? AND school_id IS NULL`).get(newCode);
    if (clash) {
      res.status(409).json({ error: `Role code "${newCode}" already exists.` });
      return;
    }

    const sourcePerms = (await db
      .prepare(`SELECT permission_key FROM rbac_role_permissions WHERE role_id = ? AND granted = 1`)
      .all(source.id)) as Array<{ permission_key: string }>;

    const newId = await db.transaction(async () => {
      const ins = await db
        .prepare(
          `INSERT INTO rbac_roles (
            school_id, code, name_en, name_fr, description, portal_key, hierarchy_level, is_system, is_active, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`
        )
        .run(
          sid,
          newCode,
          String(nameEn || `${source.name_en} (Custom)`).trim(),
          String(nameFr || `${source.name_fr} (Personnalisé)`).trim(),
          source.description || '',
          String(portalKey || source.portal_key || 'staff_workspace').trim(),
          Math.min(89, Number(source.hierarchy_level ?? 50)),
          req.user!.id
        );
      const id = Number(ins.lastInsertRowid);
      for (const p of sourcePerms) {
        await db
          .prepare(`INSERT OR IGNORE INTO rbac_role_permissions (role_id, permission_key, granted) VALUES (?, ?, 1)`)
          .run(id, p.permission_key);
      }
      return id;
    });

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'rbac',
      action: 'RBAC_ROLE_CLONED',
      entityType: 'rbac_role',
      entityId: newId,
      before: { sourceRoleId: source.id, sourceCode: source.code },
      after: { id: newId, code: newCode, portalKey: portalKey || source.portal_key },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: newId, code: newCode });
  }
);

rbacAndProvisioningRouter.put(
  '/rbac/roles/:id/permissions',
  authenticate,
  requirePermission('rbac:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId ?? null;
    const roleId = Number(req.params.id);
    const role = (await db
      .prepare(`SELECT * FROM rbac_roles WHERE id = ?`)
      .get(roleId)) as
      | { id: number; school_id: number | null; code: string; name_en: string; is_system: number; portal_key: string }
      | undefined;

    if (!role) {
      res.status(404).json({ error: 'Role not found.' });
      return;
    }
    if (role.code === 'platform_super_admin') {
      res.status(403).json({ error: 'Platform Super Admin permissions are immutable.' });
      return;
    }
    if (role.school_id !== null && role.school_id !== sid && req.user!.role !== 'platform_super_admin') {
      res.status(403).json({ error: 'Cannot modify a role belonging to another school.' });
      return;
    }
    if (role.school_id === null && req.user!.role !== 'platform_super_admin') {
      res.status(403).json({
        error: 'System role templates can only be customized directly by Platform Super Admin. Clone this role to customize permissions for your school.',
      });
      return;
    }

    const { permissions, portalKey, nameEn, nameFr, description, isActive } = req.body ?? {};
    const validCatalog = new Set(
      ((await db.prepare(`SELECT permission_key FROM rbac_permissions`).all()) as Array<{ permission_key: string }>).map(
        (p) => p.permission_key
      )
    );
    const nextPerms: string[] = Array.isArray(permissions)
      ? Array.from(new Set(permissions.map(String).filter((k) => validCatalog.has(k))))
      : [];

    const prevPerms = (
      (await db
        .prepare(`SELECT permission_key FROM rbac_role_permissions WHERE role_id = ? AND granted = 1`)
        .all(roleId)) as Array<{ permission_key: string }>
    ).map((r) => r.permission_key);

    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE rbac_roles SET
             name_en = ?,
             name_fr = ?,
             description = ?,
             portal_key = ?,
             is_active = ?
           WHERE id = ?`
        )
        .run(
          String(nameEn ?? role.name_en).trim(),
          String(nameFr ?? role.name_en).trim(),
          String(description ?? '').trim(),
          String(portalKey ?? role.portal_key).trim(),
          isActive === undefined ? 1 : isActive ? 1 : 0,
          roleId
        );

      if (Array.isArray(permissions)) {
        await db.prepare(`DELETE FROM rbac_role_permissions WHERE role_id = ?`).run(roleId);
        for (const pk of nextPerms) {
          await db
            .prepare(`INSERT OR IGNORE INTO rbac_role_permissions (role_id, permission_key, granted) VALUES (?, ?, 1)`)
            .run(roleId, pk);
        }
      }
    });

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'rbac',
      action: 'RBAC_ROLE_PERMISSIONS_UPDATED',
      entityType: 'rbac_role',
      entityId: roleId,
      before: { permissions: prevPerms, portalKey: role.portal_key },
      after: { permissions: Array.isArray(permissions) ? nextPerms : prevPerms, portalKey: portalKey ?? role.portal_key },
      ipAddress: req.ip,
    });

    res.json({ ok: true, permissions: Array.isArray(permissions) ? nextPerms : prevPerms });
  }
);

rbacAndProvisioningRouter.delete(
  '/rbac/roles/:id',
  authenticate,
  requirePermission('rbac:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId ?? null;
    const roleId = Number(req.params.id);
    const role = (await db
      .prepare(`SELECT * FROM rbac_roles WHERE id = ?`)
      .get(roleId)) as { id: number; school_id: number | null; code: string; is_system: number } | undefined;

    if (!role) {
      res.status(404).json({ error: 'Role not found.' });
      return;
    }
    if (role.is_system) {
      res.status(400).json({ error: 'Built-in system roles cannot be deleted.' });
      return;
    }
    if (role.school_id !== sid && req.user!.role !== 'platform_super_admin') {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const activeUsers = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = ?`)
      .get<{ cnt: number }>(role.code);
    if (Number(activeUsers?.cnt ?? 0) > 0) {
      res.status(400).json({ error: 'Reassign active users before deleting this custom role.' });
      return;
    }

    await db.prepare(`DELETE FROM rbac_role_permissions WHERE role_id = ?`).run(roleId);
    await db.prepare(`DELETE FROM rbac_roles WHERE id = ?`).run(roleId);

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'rbac',
      action: 'RBAC_ROLE_DELETED',
      entityType: 'rbac_role',
      entityId: roleId,
      before: role,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

rbacAndProvisioningRouter.put(
  '/rbac/portals',
  authenticate,
  requirePermission('rbac:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId ?? null;
    const {
      portalKey,
      titleEn,
      titleFr,
      description,
      routeSlug,
      portalBranding,
      loginPolicy,
      allowedModules,
      allowedWidgets,
      isActive,
    } = req.body ?? {};
    const cleanKey = String(portalKey || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    if (!cleanKey || !titleEn) {
      res.status(400).json({ error: 'portalKey and titleEn are required.' });
      return;
    }

    const rawSlug = String(routeSlug || `/${cleanKey.replace(/_/g, '-')}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9/_-]/g, '');
    const normalizedSlug = rawSlug.startsWith('/') ? rawSlug : `/${rawSlug}`;

    // Strict tenant vs system boundary: schools manage their own school portals only
    if (req.user!.role !== 'platform_super_admin') {
      if (!sid) {
        res.status(403).json({ error: 'Only Platform Super Admin can modify global system portal templates.' });
        return;
      }
      if (cleanKey === 'super_admin' || normalizedSlug === '/super-admin') {
        res.status(403).json({ error: 'Only Platform Super Admin can manage the Super Admin portal.' });
        return;
      }
    }

    const existing = sid
      ? await db
          .prepare(`SELECT id FROM portal_configurations WHERE school_id = ? AND portal_key = ?`)
          .get<{ id: number }>(sid, cleanKey)
      : await db
          .prepare(`SELECT id FROM portal_configurations WHERE school_id IS NULL AND portal_key = ?`)
          .get<{ id: number }>(cleanKey);

    const modulesJson = JSON.stringify(Array.isArray(allowedModules) ? allowedModules : []);
    const widgetsJson = JSON.stringify(Array.isArray(allowedWidgets) ? allowedWidgets : []);
    const brandingJson = portalBranding !== undefined ? JSON.stringify(portalBranding) : '{}';
    const loginPolicyJson = loginPolicy !== undefined ? JSON.stringify(loginPolicy) : '{}';

    if (existing) {
      await db
        .prepare(
          `UPDATE portal_configurations SET
             title_en = ?, title_fr = ?, description = ?, route_slug = ?,
             portal_branding_json = ?, login_policy_json = ?,
             allowed_modules_json = ?, allowed_widgets_json = ?, is_active = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(
          String(titleEn).trim(),
          String(titleFr || titleEn).trim(),
          String(description || '').trim(),
          normalizedSlug,
          brandingJson,
          loginPolicyJson,
          modulesJson,
          widgetsJson,
          isActive === false ? 0 : 1,
          existing.id
        );
    } else {
      await db
        .prepare(
          `INSERT INTO portal_configurations (
            school_id, portal_key, title_en, title_fr, description, route_slug,
            portal_branding_json, login_policy_json, allowed_modules_json, allowed_widgets_json, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          sid,
          cleanKey,
          String(titleEn).trim(),
          String(titleFr || titleEn).trim(),
          String(description || '').trim(),
          normalizedSlug,
          brandingJson,
          loginPolicyJson,
          modulesJson,
          widgetsJson,
          isActive === false ? 0 : 1
        );
    }

    if (sid) {
      await db
        .prepare(
          `UPDATE portal_config_alerts SET status = 'RESOLVED', resolved_by = ?, resolved_at = datetime('now')
           WHERE school_id = ? AND requested_portal_key = ? AND status = 'OPEN'`
        )
        .run(req.user!.id, sid, cleanKey);
    }

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'rbac',
      action: 'PORTAL_CONFIG_SAVED',
      entityType: 'portal_configuration',
      entityId: cleanKey,
      after: { titleEn, routeSlug: normalizedSlug, isActive: isActive !== false, allowedModules, allowedWidgets },
      ipAddress: req.ip,
    });

    res.json({ ok: true, portalKey: cleanKey, routeSlug: normalizedSlug, isActive: isActive !== false });
  }
);

rbacAndProvisioningRouter.post(
  '/rbac/portal-alerts/:id/resolve',
  authenticate,
  requirePermission('rbac:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId ?? null;
    const alertId = Number(req.params.id);
    if (sid) {
      await db
        .prepare(
          `UPDATE portal_config_alerts SET status = 'RESOLVED', resolved_by = ?, resolved_at = datetime('now')
           WHERE id = ? AND school_id = ?`
        )
        .run(req.user!.id, alertId, sid);
    } else {
      await db
        .prepare(
          `UPDATE portal_config_alerts SET status = 'RESOLVED', resolved_by = ?, resolved_at = datetime('now')
           WHERE id = ?`
        )
        .run(req.user!.id, alertId);
    }
    res.json({ ok: true });
  }
);

// ---------------------------------------------------------------------------
// 2. ORGANISATIONAL DUTY POSTS & REPORTING LINES
// ---------------------------------------------------------------------------

rbacAndProvisioningRouter.get(
  '/org/duty-posts',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['org:view', 'org:manage', 'users:view', 'users:provision', 'staff:view']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    await seedSchoolOrganizationDefaults(sid);
    const posts = await db
      .prepare(
        `SELECT dp.*,
                d.name_en AS department_name,
                r.code AS default_role_code, r.name_en AS default_role_name,
                parent_dp.title_en AS reports_to_title,
                (SELECT COUNT(*) FROM users u WHERE u.school_id = dp.school_id AND u.duty_post_id = dp.id AND u.is_active = 1) AS active_holders
         FROM duty_posts dp
         LEFT JOIN departments d ON d.id = dp.department_id
         LEFT JOIN rbac_roles r ON r.id = dp.default_role_id
         LEFT JOIN duty_posts parent_dp ON parent_dp.id = dp.reports_to_post_id
         WHERE dp.school_id = ?
         ORDER BY dp.approval_authority_level DESC, dp.title_en ASC`
      )
      .all(sid);
    res.json({ dutyPosts: posts });
  }
);

rbacAndProvisioningRouter.post(
  '/org/duty-posts',
  authenticate,
  requireSchoolContext,
  requirePermission('org:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const {
      code,
      titleEn,
      titleFr,
      category,
      departmentId,
      defaultRoleId,
      portalKey,
      reportsToPostId,
      approvalAuthorityLevel,
      description,
      responsibilities,
    } = req.body ?? {};
    if (!titleEn) {
      res.status(400).json({ error: 'Duty post English title is required.' });
      return;
    }
    const cleanCode = String(code || titleEn)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_')
      .slice(0, 48);

    const clash = await db
      .prepare(`SELECT id FROM duty_posts WHERE school_id = ? AND code = ?`)
      .get(sid, cleanCode);
    if (clash) {
      res.status(409).json({ error: `Duty post code "${cleanCode}" already exists.` });
      return;
    }

    const ins = await db
      .prepare(
        `INSERT INTO duty_posts (
          school_id, code, title_en, title_fr, category, department_id, default_role_id,
          portal_key, reports_to_post_id, approval_authority_level, responsibilities, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        sid,
        cleanCode,
        String(titleEn).trim(),
        String(titleFr || titleEn).trim(),
        String(category || 'SUPPORT').toUpperCase(),
        departmentId ? Number(departmentId) : null,
        defaultRoleId ? Number(defaultRoleId) : null,
        String(portalKey || 'staff_workspace').trim(),
        reportsToPostId ? Number(reportsToPostId) : null,
        Math.max(1, Math.min(5, Number(approvalAuthorityLevel ?? 1))),
        String(responsibilities ?? description ?? '').trim()
      );

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'org',
      action: 'DUTY_POST_CREATED',
      entityType: 'duty_post',
      entityId: Number(ins.lastInsertRowid),
      after: { code: cleanCode, titleEn, portalKey },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: Number(ins.lastInsertRowid), code: cleanCode });
  }
);

rbacAndProvisioningRouter.patch(
  '/org/duty-posts/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('org:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const postId = Number(req.params.id);
    const existing = (await db
      .prepare(`SELECT * FROM duty_posts WHERE id = ? AND school_id = ?`)
      .get(postId, sid)) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Duty post not found.' });
      return;
    }

    const body = req.body ?? {};
    const reportsToId =
      body.reportsToPostId !== undefined
        ? body.reportsToPostId && Number(body.reportsToPostId) !== postId
          ? Number(body.reportsToPostId)
          : null
        : (existing.reports_to_post_id as number | null);

    await db
      .prepare(
        `UPDATE duty_posts SET
           title_en = ?,
           title_fr = ?,
           category = ?,
           department_id = ?,
           default_role_id = ?,
           portal_key = ?,
           reports_to_post_id = ?,
           approval_authority_level = ?,
           responsibilities = ?,
           is_active = ?
         WHERE id = ? AND school_id = ?`
      )
      .run(
        String(body.titleEn ?? existing.title_en).trim(),
        String(body.titleFr ?? existing.title_fr).trim(),
        String(body.category ?? existing.category).toUpperCase(),
        body.departmentId !== undefined ? (body.departmentId ? Number(body.departmentId) : null) : existing.department_id,
        body.defaultRoleId !== undefined ? (body.defaultRoleId ? Number(body.defaultRoleId) : null) : existing.default_role_id,
        String(body.portalKey ?? existing.portal_key).trim(),
        reportsToId,
        Math.max(1, Math.min(5, Number(body.approvalAuthorityLevel ?? existing.approval_authority_level ?? 1))),
        String(body.responsibilities ?? body.description ?? existing.responsibilities ?? '').trim(),
        body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active ?? 1),
        postId,
        sid
      );

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'org',
      action: 'DUTY_POST_UPDATED',
      entityType: 'duty_post',
      entityId: postId,
      before: existing,
      after: body,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

rbacAndProvisioningRouter.delete(
  '/org/duty-posts/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('org:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const postId = Number(req.params.id);
    const holders = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE school_id = ? AND duty_post_id = ?`)
      .get<{ cnt: number }>(sid, postId);
    if (Number(holders?.cnt ?? 0) > 0) {
      res.status(400).json({ error: 'Reassign users holding this duty post before deleting it.' });
      return;
    }
    await db.prepare(`DELETE FROM duty_posts WHERE id = ? AND school_id = ?`).run(postId, sid);
    res.json({ ok: true });
  }
);

// ---------------------------------------------------------------------------
// 3. SUPER ADMIN & EXECUTIVE USER PROVISIONING CENTER
// ---------------------------------------------------------------------------

rbacAndProvisioningRouter.get(
  '/users',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['users:view', 'users:provision']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const roleFilter = String(req.query.role || '').trim();
    const statusFilter = String(req.query.status || '').trim().toUpperCase();
    const search = String(req.query.search || '').trim().toLowerCase();

    const rows = (await db
      .prepare(
        `SELECT u.id, u.school_id, u.full_name, u.email, u.username, u.phone, u.role, u.language,
                u.is_active, u.email_verified, u.duty_post_id, u.department_id, u.portal_key,
                u.must_change_password, u.suspended_reason,
                u.last_password_changed_at, u.last_login_at, u.invited_at, u.created_at,
                dp.title_en AS duty_post_title, dp.code AS duty_post_code,
                d.name_en AS department_name,
                sp.staff_code, sp.job_title, sp.employment_status
         FROM users u
         LEFT JOIN duty_posts dp ON dp.id = u.duty_post_id
         LEFT JOIN departments d ON d.id = COALESCE(u.department_id, dp.department_id)
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         WHERE u.school_id = ?
         ORDER BY u.is_active DESC, u.created_at DESC`
      )
      .all(sid)) as Array<Record<string, unknown> & { id: number; role: string; is_active: number; full_name: string; email: string }>;

    const userRoleRows = (await db
      .prepare(
        `SELECT ura.user_id, r.id AS role_id, r.code, r.name_en, ura.is_primary
         FROM user_role_assignments ura
         JOIN rbac_roles r ON r.id = ura.role_id
         WHERE ura.school_id = ?`
      )
      .all(sid)) as Array<{ user_id: number; role_id: number; code: string; name_en: string; is_primary: number }>;

    const rolesByUser = new Map<number, Array<{ role_id: number; code: string; name_en: string; is_primary: boolean }>>();
    for (const ur of userRoleRows) {
      const list = rolesByUser.get(ur.user_id) ?? [];
      list.push({ role_id: ur.role_id, code: ur.code, name_en: ur.name_en, is_primary: Boolean(ur.is_primary) });
      rolesByUser.set(ur.user_id, list);
    }

    const filtered = rows
      .filter((u) => {
        if (roleFilter && u.role !== roleFilter) {
          const extra = rolesByUser.get(u.id) ?? [];
          if (!extra.some((r) => r.code === roleFilter)) return false;
        }
        if (statusFilter === 'ACTIVE' && Number(u.is_active) !== 1) return false;
        if (statusFilter === 'SUSPENDED' && Number(u.is_active) !== 0) return false;
        if (search) {
          const hay = `${u.full_name} ${u.email} ${u.username || ''} ${u.role} ${u.duty_post_title || ''} ${u.staff_code || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((u) => ({
        ...u,
        assignedRoles: rolesByUser.get(u.id) ?? [],
      }));

    res.json({ users: filtered });
  }
);

rbacAndProvisioningRouter.post(
  '/users/provision',
  authenticate,
  requireSchoolContext,
  requirePermission('users:provision'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const body = req.body ?? {};
    const {
      fullName,
      email,
      username,
      phone,
      password,
      role,
      roleIds,
      dutyPostId,
      departmentId,
      portalKey,
      language,
      mustChangePassword,
      jobTitle,
      employmentType,
    } = body;

    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanUsername = String(username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const cleanRole = String(role || 'teacher').trim().toLowerCase();

    if (!fullName || !cleanEmail) {
      res.status(400).json({ error: 'Full name and email are required.' });
      return;
    }
    if (cleanRole === 'platform_super_admin') {
      res.status(403).json({ error: 'Cannot provision platform_super_admin accounts from tenant provisioning.' });
      return;
    }

    const validRole = await db
      .prepare(`SELECT id, code, portal_key FROM rbac_roles WHERE code = ? AND is_active = 1 AND (school_id = ? OR school_id IS NULL)`)
      .get<{ id: number; code: string; portal_key: string }>(cleanRole, sid);
    if (!validRole) {
      res.status(400).json({ error: `Role "${cleanRole}" is not registered or active in RBAC catalog.` });
      return;
    }

    if (!['parent', 'student'].includes(cleanRole)) {
      try {
        await assertTenantQuota(sid, { kind: 'staff' });
      } catch (err) {
        if (err instanceof SaasLimitError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        throw err;
      }
    }

    const existingEmail = await db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(cleanEmail);
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    if (cleanUsername) {
      const existingUsername = await db
        .prepare(`SELECT id FROM users WHERE username IS NOT NULL AND username != '' AND LOWER(username) = ?`)
        .get(cleanUsername);
      if (existingUsername) {
        res.status(409).json({ error: `Username "${cleanUsername}" is already taken.` });
        return;
      }
    }

    const policy = await getAuthPolicySettings();
    const useActivationLink = !password || String(password).trim() === '';
    const explicitPassword = useActivationLink ? '' : String(password);
    if (!useActivationLink && explicitPassword.length < policy.auth_min_password_length) {
      res.status(400).json({ error: `Password must be at least ${policy.auth_min_password_length} characters.` });
      return;
    }

    const forceChange = mustChangePassword !== undefined ? (mustChangePassword ? 1 : 0) : useActivationLink ? 1 : 0;

    let resolvedPortalKey = String(portalKey || '').trim();
    let resolvedDeptId = departmentId ? Number(departmentId) : null;
    if (dutyPostId) {
      const dp = await db
        .prepare(`SELECT portal_key, department_id FROM duty_posts WHERE id = ? AND school_id = ?`)
        .get<{ portal_key: string; department_id: number | null }>(Number(dutyPostId), sid);
      if (dp) {
        if (!resolvedPortalKey) resolvedPortalKey = dp.portal_key;
        if (!resolvedDeptId) resolvedDeptId = dp.department_id;
      }
    }

    const extraRoleIds: number[] = Array.isArray(roleIds)
      ? Array.from(new Set(roleIds.map(Number).filter((n) => !Number.isNaN(n) && n > 0)))
      : [];
    if (!extraRoleIds.includes(validRole.id)) {
      extraRoleIds.unshift(validRole.id);
    }

    const unguessableBootstrap = crypto.randomBytes(32).toString('hex');
    const rawActivationToken = useActivationLink ? crypto.randomBytes(24).toString('hex') : '';
    const activationExpiresAt = useActivationLink
      ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      : null;

    const userId = await db.transaction(async () => {
      const ins = await db
        .prepare(
          `INSERT INTO users (
            school_id, full_name, email, username, phone, password_hash, role, language,
            duty_post_id, department_id, portal_key, must_change_password, email_verified, invited_at, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), 1)`
        )
        .run(
          sid,
          String(fullName).trim(),
          cleanEmail,
          cleanUsername,
          String(phone || '').trim(),
          hashPassword(useActivationLink ? unguessableBootstrap : explicitPassword),
          cleanRole,
          language === 'fr' ? 'fr' : 'en',
          dutyPostId ? Number(dutyPostId) : null,
          resolvedDeptId,
          resolvedPortalKey,
          forceChange,
          useActivationLink ? 0 : 1
        );
      const id = Number(ins.lastInsertRowid);

      if (useActivationLink && rawActivationToken && activationExpiresAt) {
        await db
          .prepare(
            `INSERT INTO account_verification_tokens (user_id, token_hash, expires_at)
             VALUES (?, ?, ?)`
          )
          .run(id, hashToken(rawActivationToken), activationExpiresAt);
      }

      for (let i = 0; i < extraRoleIds.length; i++) {
        await db
          .prepare(
            `INSERT OR IGNORE INTO user_role_assignments (school_id, user_id, role_id, is_primary, assigned_by)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(sid, id, extraRoleIds[i], extraRoleIds[i] === validRole.id ? 1 : 0, req.user!.id);
      }

      if (!['parent', 'student'].includes(cleanRole)) {
        const staffCode = `STF-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`;
        await db
          .prepare(
            `INSERT OR IGNORE INTO staff_profiles (
              school_id, user_id, department_id, staff_code, job_title, employment_type, employment_status, hire_date
            ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', CURRENT_DATE)`
          )
          .run(
            sid,
            id,
            resolvedDeptId,
            staffCode,
            String(jobTitle || validRole.code.replace(/_/g, ' ')).trim(),
            String(employmentType || 'FULL_TIME').toUpperCase()
          );
      }

      return id;
    });

    if (useActivationLink && rawActivationToken) {
      const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
      const activateUrl = `${baseUrl}/?activate_token=${encodeURIComponent(rawActivationToken)}`;
      const schoolRow = await db.prepare(`SELECT name FROM schools WHERE id = ?`).get<{ name: string }>(sid);
      await sendEmailNotification({
        schoolId: sid,
        to: cleanEmail,
        subject: `[${schoolRow?.name || 'KRR GLOBAL'}] Account Activation Link`,
        category: 'ACCOUNT_ACTIVATION',
        html: `<p>Dear ${escapeHtml(String(fullName).trim())},</p>
               <p>Your account (${escapeHtml(cleanRole.replace(/_/g, ' '))}) has been provisioned at ${escapeHtml(schoolRow?.name || 'KRR GLOBAL')}.</p>
               <p>Use this single-use link to set your password and activate your access (valid for 24 hours):</p>
               <p><a href="${escapeHtml(activateUrl)}">${escapeHtml(activateUrl)}</a></p>`,
      });
    }

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'users',
      action: 'USER_PROVISIONED',
      entityType: 'user',
      entityId: userId,
      after: {
        email: cleanEmail,
        role: cleanRole,
        dutyPostId: dutyPostId ?? null,
        mustChangePassword: Boolean(forceChange),
        activationMethod: useActivationLink ? 'ACTIVATION_LINK_EMAIL' : 'EXPLICIT_PASSWORD',
      },
      ipAddress: req.ip,
    });

    res.status(201).json({
      id: userId,
      email: cleanEmail,
      username: cleanUsername || undefined,
      role: cleanRole,
      mustChangePassword: Boolean(forceChange),
      activationMethod: useActivationLink ? 'ACTIVATION_LINK_EMAIL' : 'EXPLICIT_PASSWORD',
      activationExpiresAt: activationExpiresAt ?? undefined,
    });
  }
);

rbacAndProvisioningRouter.patch(
  '/users/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('users:provision'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const targetId = Number(req.params.id);
    const existing = (await db
      .prepare(
        `SELECT id, school_id, full_name, email, username, phone, role, language, is_active,
                duty_post_id, department_id, portal_key, must_change_password, suspended_reason
         FROM users WHERE id = ? AND school_id = ?`
      )
      .get(targetId, sid)) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'User account not found in this school.' });
      return;
    }
    if (existing.role === 'platform_super_admin') {
      res.status(403).json({ error: 'Platform Super Admin accounts cannot be edited here.' });
      return;
    }

    const body = req.body ?? {};
    const nextRole = body.role ? String(body.role).trim().toLowerCase() : String(existing.role);
    if (nextRole === 'platform_super_admin') {
      res.status(403).json({ error: 'Cannot elevate a school user to platform_super_admin.' });
      return;
    }

    if (body.role) {
      const validRole = await db
        .prepare(`SELECT id FROM rbac_roles WHERE code = ? AND is_active = 1 AND (school_id = ? OR school_id IS NULL)`)
        .get(nextRole, sid);
      if (!validRole) {
        res.status(400).json({ error: `Role "${nextRole}" is not active or registered.` });
        return;
      }
    }

    const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active);
    if (targetId === req.user!.id && nextActive === 0) {
      res.status(400).json({ error: 'You cannot suspend your own active administrator account.' });
      return;
    }

    const suspendedReason =
      nextActive === 0 ? String(body.suspendedReason || existing.suspended_reason || 'Suspended by administrator').trim() : '';

    const nextUsername =
      body.username !== undefined
        ? String(body.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')
        : String(existing.username || '');
    if (nextUsername && nextUsername !== String(existing.username || '').toLowerCase()) {
      const clash = await db
        .prepare(`SELECT id FROM users WHERE username IS NOT NULL AND username != '' AND LOWER(username) = ? AND id != ?`)
        .get(nextUsername, targetId);
      if (clash) {
        res.status(409).json({ error: `Username "${nextUsername}" is already taken.` });
        return;
      }
    }

    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE users SET
             full_name = ?,
             username = ?,
             phone = ?,
             role = ?,
             language = ?,
             duty_post_id = ?,
             department_id = ?,
             portal_key = ?,
             must_change_password = ?,
             is_active = ?,
             suspended_reason = ?
           WHERE id = ? AND school_id = ?`
        )
        .run(
          String(body.fullName ?? existing.full_name).trim(),
          nextUsername,
          String(body.phone ?? existing.phone ?? '').trim(),
          nextRole,
          body.language === 'fr' ? 'fr' : body.language === 'en' ? 'en' : String(existing.language || 'en'),
          body.dutyPostId !== undefined ? (body.dutyPostId ? Number(body.dutyPostId) : null) : existing.duty_post_id,
          body.departmentId !== undefined ? (body.departmentId ? Number(body.departmentId) : null) : existing.department_id,
          body.portalKey !== undefined ? String(body.portalKey || '').trim() : String(existing.portal_key || ''),
          body.mustChangePassword !== undefined ? (body.mustChangePassword ? 1 : 0) : Number(existing.must_change_password ?? 0),
          nextActive,
          suspendedReason,
          targetId,
          sid
        );

      if (Array.isArray(body.roleIds)) {
        const cleanIds = Array.from(new Set(body.roleIds.map(Number).filter((n: number) => !Number.isNaN(n) && n > 0)));
        await db.prepare(`DELETE FROM user_role_assignments WHERE user_id = ? AND school_id = ?`).run(targetId, sid);
        for (let i = 0; i < cleanIds.length; i++) {
          await db
            .prepare(
              `INSERT OR IGNORE INTO user_role_assignments (school_id, user_id, role_id, is_primary, assigned_by)
               VALUES (?, ?, ?, ?, ?)`
            )
            .run(sid, targetId, cleanIds[i], i === 0 ? 1 : 0, req.user!.id);
        }
      }

      if (nextActive === 0) {
        await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
      }
    });

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'users',
      action: nextActive === 0 ? 'USER_SUSPENDED' : 'USER_UPDATED',
      entityType: 'user',
      entityId: targetId,
      before: existing,
      after: { ...body, isActive: Boolean(nextActive), role: nextRole },
      ipAddress: req.ip,
    });

    res.json({ ok: true, isActive: Boolean(nextActive) });
  }
);

rbacAndProvisioningRouter.post(
  '/users/:id/reset-password',
  authenticate,
  requireSchoolContext,
  requirePermission('users:provision'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const targetId = Number(req.params.id);
    const existing = (await db
      .prepare(`SELECT id, full_name, email, role FROM users WHERE id = ? AND school_id = ?`)
      .get(targetId, sid)) as { id: number; full_name: string; email: string; role: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'User account not found in this school.' });
      return;
    }
    if (existing.role === 'platform_super_admin') {
      res.status(403).json({ error: 'Cannot reset Platform Super Admin password here.' });
      return;
    }

    const policy = await getAuthPolicySettings();
    const minLen = Math.max(8, Number(policy.auth_min_password_length || 8));
    const autoGenerate = Boolean(req.body?.autoGenerate);
    let provided = req.body?.newPassword ? String(req.body.newPassword).trim() : '';
    if (!provided && autoGenerate) {
      const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      const lower = 'abcdefghijkmnpqrstuvwxyz';
      const digits = '23456789';
      const symbols = '@#$!%*?';
      const all = upper + lower + digits + symbols;
      const pick = (pool: string) => pool[crypto.randomInt(0, pool.length)];
      const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
      while (chars.length < Math.max(12, minLen)) chars.push(pick(all));
      for (let i = chars.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        const tmp = chars[i];
        chars[i] = chars[j];
        chars[j] = tmp;
      }
      provided = chars.join('');
    }
    const useResetLink = !provided;
    if (!useResetLink && provided.length < minLen) {
      res.status(400).json({ error: `Password must be at least ${minLen} characters.` });
      return;
    }

    const rawResetToken = useResetLink ? crypto.randomBytes(24).toString('hex') : '';
    const resetExpiresAt = useResetLink
      ? new Date(Date.now() + policy.auth_reset_expiry_minutes * 60 * 1000).toISOString()
      : null;

    await db.transaction(async () => {
      if (useResetLink && rawResetToken && resetExpiresAt) {
        await db
          .prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`)
          .run(targetId);
        await db
          .prepare(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`)
          .run(targetId, hashToken(rawResetToken), resetExpiresAt);
        await db
          .prepare(
            `UPDATE users SET
               must_change_password = 1,
               last_password_changed_at = datetime('now')
             WHERE id = ? AND school_id = ?`
          )
          .run(targetId, sid);
      } else {
        await db
          .prepare(
            `UPDATE users SET
               password_hash = ?,
               must_change_password = 1,
               email_verified = 1,
               is_active = 1,
               last_password_changed_at = datetime('now')
             WHERE id = ? AND school_id = ?`
          )
          .run(hashPassword(provided), targetId, sid);
        await db
          .prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`)
          .run(targetId);
      }
      await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
    });

    if (useResetLink && rawResetToken) {
      const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
      const resetLink = `${baseUrl}/?reset_token=${encodeURIComponent(rawResetToken)}`;
      const schoolRow = await db.prepare(`SELECT name FROM schools WHERE id = ?`).get<{ name: string }>(sid);
      await sendEmailNotification({
        schoolId: sid,
        to: existing.email,
        subject: `[${schoolRow?.name || 'KRR GLOBAL'}] Password Reset Required`,
        category: 'PASSWORD_RESET',
        html: `<p>Dear ${escapeHtml(existing.full_name || existing.email)},</p>
               <p>An administrator initiated a password reset for your account. Use this single-use link within ${policy.auth_reset_expiry_minutes} minutes:</p>
               <p><a href="${escapeHtml(resetLink)}">${escapeHtml(resetLink)}</a></p>`,
      });
    }

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'users',
      action: 'USER_PASSWORD_RESET_BY_ADMIN',
      entityType: 'user',
      entityId: targetId,
      after: {
        email: existing.email,
        mustChangePassword: true,
        sessionsRevoked: true,
        resetMethod: useResetLink ? 'RESET_LINK_EMAIL' : autoGenerate ? 'TEMP_PASSWORD_GENERATED' : 'EXPLICIT_PASSWORD',
      },
      ipAddress: req.ip,
    });

    res.json({
      ok: true,
      mustChangePassword: true,
      resetMethod: useResetLink ? 'RESET_LINK_EMAIL' : 'TEMP_PASSWORD',
      resetExpiresAt: resetExpiresAt ?? undefined,
      sessionsRevoked: true,
      ...(useResetLink ? {} : { tempPassword: provided }),
    });
  }
);

rbacAndProvisioningRouter.post(
  '/users/:id/revoke-sessions',
  authenticate,
  requireSchoolContext,
  requirePermission('users:provision'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const targetId = Number(req.params.id);
    const existing = (await db
      .prepare(`SELECT id, email, role FROM users WHERE id = ? AND school_id = ?`)
      .get(targetId, sid)) as { id: number; email: string; role: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'User account not found in this school.' });
      return;
    }
    if (existing.role === 'platform_super_admin') {
      res.status(403).json({ error: 'Cannot revoke Platform Super Admin sessions here.' });
      return;
    }
    const del = await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'users',
      action: 'USER_SESSIONS_REVOKED',
      entityType: 'user',
      entityId: targetId,
      after: { email: existing.email, sessionsRevoked: del.changes },
      ipAddress: req.ip,
    });
    res.json({ ok: true, sessionsRevoked: del.changes });
  }
);

rbacAndProvisioningRouter.get(
  '/users/:id/activity',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['users:view', 'users:provision']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const targetId = Number(req.params.id);
    const userRow = (await db
      .prepare(`SELECT id, email, full_name, last_login_at, invited_at FROM users WHERE id = ? AND school_id = ?`)
      .get(targetId, sid)) as { id: number; email: string; full_name: string; last_login_at: string | null; invited_at: string | null } | undefined;
    if (!userRow) {
      res.status(404).json({ error: 'User account not found in this school.' });
      return;
    }
    const logins = await db
      .prepare(
        `SELECT id, outcome, reason, ip_address, user_agent, created_at
         FROM user_login_history
         WHERE user_id = ? OR LOWER(email) = LOWER(?)
         ORDER BY id DESC LIMIT 30`
      )
      .all(targetId, userRow.email);
    const activeSessions = await db
      .prepare(`SELECT id, ip_address, user_agent, expires_at, created_at FROM sessions WHERE user_id = ? ORDER BY id DESC`)
      .all(targetId);
    res.json({ user: userRow, logins, activeSessions });
  }
);

// ---------------------------------------------------------------------------
// 4. CENTRALIZED ENTERPRISE AUDIT LOGS & APPROVAL WORKFLOWS
// ---------------------------------------------------------------------------

rbacAndProvisioningRouter.get(
  '/audit-logs',
  authenticate,
  requireSchoolContext,
  requirePermission('audit:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const moduleKey = String(req.query.moduleKey || '').trim();
    const actionFilter = String(req.query.action || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();
    const limit = Math.max(10, Math.min(250, Number(req.query.limit ?? 120)));

    const rows = (await db
      .prepare(
        `SELECT * FROM audit_logs
         WHERE school_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT ?`
      )
      .all(sid, limit)) as Array<Record<string, unknown>>;

    const filtered = rows.filter((r) => {
      if (moduleKey && String(r.module_key || '') !== moduleKey) return false;
      if (actionFilter && String(r.action || '') !== actionFilter) return false;
      if (search) {
        const hay = `${r.actor_email || ''} ${r.module_key || ''} ${r.action || ''} ${r.entity_type || ''} ${r.entity_id || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    res.json({ logs: filtered });
  }
);

rbacAndProvisioningRouter.get(
  '/approvals',
  authenticate,
  requireSchoolContext,
  requireAnyPermission([
    'approvals:manage',
    'dashboard:view',
    'finance:view',
    'finance:reverse',
    'inventory:manage',
    'procurement:approve',
    'discipline:manage',
    'staff:manage',
  ]),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const status = String(req.query.status || '').trim().toUpperCase();
    const rows = (await db
      .prepare(
        `SELECT ar.*,
                req_u.full_name AS requested_by_name, req_u.role AS requested_by_role,
                rev_u.full_name AS reviewed_by_name
         FROM approval_requests ar
         LEFT JOIN users req_u ON req_u.id = ar.requested_by
         LEFT JOIN users rev_u ON rev_u.id = ar.reviewed_by
         WHERE ar.school_id = ?
         ORDER BY CASE WHEN ar.status = 'PENDING' THEN 0 ELSE 1 END, ar.created_at DESC`
      )
      .all(sid)) as Array<Record<string, unknown>>;

    const filtered = status ? rows.filter((r) => String(r.status || '') === status) : rows;
    const workflows = await db
      .prepare(`SELECT * FROM approval_workflows WHERE school_id = ? ORDER BY min_authority_level DESC`)
      .all(sid);
    res.json({ approvals: filtered, workflows });
  }
);

rbacAndProvisioningRouter.post(
  '/approvals',
  authenticate,
  requireSchoolContext,
  requireAnyPermission([
    'approvals:manage',
    'finance:view',
    'finance:verify',
    'inventory:manage',
    'discipline:manage',
    'staff:manage',
    'marks:enter',
  ]),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { workflowKey, entityType, entityId, title, justification, amount, payload } = req.body ?? {};
    const wfKey = String(workflowKey || 'GENERAL').toUpperCase();
    if (!title) {
      res.status(400).json({ error: 'Approval request title is required.' });
      return;
    }

    const ins = await db
      .prepare(
        `INSERT INTO approval_requests (
          school_id, workflow_key, entity_type, entity_id, requested_by, title, summary, amount, payload_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
      )
      .run(
        sid,
        wfKey,
        String(entityType || 'general'),
        entityId ? String(entityId) : '',
        req.user!.id,
        String(title).trim(),
        String(justification || '').trim(),
        Number(amount ?? 0),
        JSON.stringify(payload ?? {})
      );

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'approvals',
      action: 'APPROVAL_REQUEST_SUBMITTED',
      entityType: 'approval_request',
      entityId: Number(ins.lastInsertRowid),
      after: { workflowKey: wfKey, title, amount: Number(amount ?? 0) },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: Number(ins.lastInsertRowid), status: 'PENDING' });
  }
);

rbacAndProvisioningRouter.patch(
  '/approvals/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['approvals:manage', 'finance:reverse', 'procurement:approve']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const { decision, decisionNotes } = req.body ?? {};
    const nextStatus = String(decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(nextStatus)) {
      res.status(400).json({ error: 'decision must be APPROVED or REJECTED.' });
      return;
    }

    const row = (await db
      .prepare(`SELECT * FROM approval_requests WHERE id = ? AND school_id = ?`)
      .get(id, sid)) as
      | { id: number; workflow_key: string; entity_type: string; entity_id: string; status: string; amount: number }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Approval request not found.' });
      return;
    }
    if (row.status !== 'PENDING') {
      res.status(400).json({ error: 'This approval request has already been decided.' });
      return;
    }

    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE approval_requests SET
             status = ?,
             reviewed_by = ?,
             review_note = ?,
             reviewed_at = datetime('now')
           WHERE id = ? AND school_id = ?`
        )
        .run(nextStatus, req.user!.id, String(decisionNotes || '').trim(), id, sid);

      if (row.workflow_key === 'PURCHASE_REQUEST' && row.entity_id) {
        await db
          .prepare(
            `UPDATE purchase_requests SET status = ?, approved_by = ?, reviewed_at = datetime('now'), review_note = ?
             WHERE id = ? AND school_id = ?`
          )
          .run(nextStatus, req.user!.id, String(decisionNotes || '').trim(), Number(row.entity_id), sid);
      }
    });

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'approval_request',
      entityId: id,
      action: `APPROVAL_${nextStatus}`,
      details: { workflowKey: row.workflow_key, decisionNotes: decisionNotes || '' },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status: nextStatus });
  }
);
