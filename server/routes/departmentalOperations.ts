import crypto from 'crypto';
import { Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticate,
  hasPermission,
  requireAnyPermission,
  requirePermission,
  requireSchoolContext,
  wrapRouterAsync,
} from '../security.ts';
import { buildCurrencySnapshotFields, getSchoolCurrencyConfig } from '../services/currencyAndI18nService.ts';
import { writeEnterpriseAuditLog } from '../services/rbacService.ts';
import { generateOfficialCertificatePdf, type CertificateDesignVariant } from '../services/certificatePdfService.ts';
import { uploadCloudObject } from '../services/storageService.ts';
import { loadSchoolBrandingBuffers } from './progressionAndHonourRolls.ts';

export const departmentalOperationsRouter = wrapRouterAsync(Router());

function randomRef(prefix: string): string {
  const ym = new Date().toISOString().slice(0, 7).replace('-', '');
  const rnd = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${ym}-${rnd}`;
}

async function assertSchoolModuleFlag(
  schoolId: number,
  flagColumn:
    | 'inventory_enabled'
    | 'security_enabled'
    | 'discipline_enabled'
    | 'hr_payroll_enabled'
    | 'certificates_enabled'
    | 'welfare_enabled'
    | 'secretary_enabled'
): Promise<boolean> {
  const row = (await db
    .prepare(`SELECT * FROM school_module_settings WHERE school_id = ?`)
    .get(schoolId)) as Record<string, unknown> | undefined;
  if (!row) return true;
  if (row[flagColumn] === undefined) return true;
  return Number(row[flagColumn]) === 1;
}

// ============================================================================
// 1. BURSAR CASHBOOK EXPENSES & FINANCIAL SUMMARY REPORTS
// ============================================================================

departmentalOperationsRouter.get(
  '/finance/expenses',
  authenticate,
  requireSchoolContext,
  requirePermission('finance:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const expenses = await db
      .prepare(
        `SELECT e.*, u.full_name AS recorded_by_name, ap.full_name AS approved_by_name
         FROM school_expenses e
         LEFT JOIN users u ON u.id = e.recorded_by
         LEFT JOIN users ap ON ap.id = e.approved_by
         WHERE e.school_id = ?
         ORDER BY e.expense_date DESC, e.id DESC`
      )
      .all(sid);
    res.json({ expenses });
  }
);

departmentalOperationsRouter.post(
  '/finance/expenses',
  authenticate,
  requireSchoolContext,
  requirePermission('expenses:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { category, title, description, amount, paymentMethod, payeeName, expenseDate, receiptRef } = req.body ?? {};
    const numAmount = Number(amount);
    if (!title || Number.isNaN(numAmount) || numAmount <= 0) {
      res.status(400).json({ error: 'Expense title and a positive amount are required.' });
      return;
    }

    const curSnap = await buildCurrencySnapshotFields(sid);
    const expenseRef = randomRef('EXP');
    const cleanDate = String(expenseDate || new Date().toISOString().slice(0, 10)).slice(0, 10);

    const ins = await db
      .prepare(
        `INSERT INTO school_expenses (
          school_id, expense_ref, category, title, description, amount, currency, currency_label_snapshot,
          payment_method, payee_name, expense_date, receipt_ref, status, recorded_by, approved_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECORDED', ?, ?)`
      )
      .run(
        sid,
        expenseRef,
        String(category || 'SUPPLIES').toUpperCase(),
        String(title).trim(),
        String(description || '').trim(),
        numAmount,
        curSnap.currencySnapshot,
        curSnap.currencyLabelSnapshot,
        String(paymentMethod || 'CASH').toUpperCase(),
        String(payeeName || '').trim(),
        cleanDate,
        String(receiptRef || '').trim(),
        req.user!.id,
        req.user!.id
      );

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'finance',
      action: 'EXPENSE_RECORDED',
      entityType: 'school_expense',
      entityId: Number(ins.lastInsertRowid),
      after: { expenseRef, title, amount: numAmount, category },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: Number(ins.lastInsertRowid), expenseRef });
  }
);

departmentalOperationsRouter.get(
  '/finance/summary-reports',
  authenticate,
  requireSchoolContext,
  requirePermission('finance:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const invoiceStats = await db
      .prepare(
        `SELECT COALESCE(SUM(total_amount), 0) AS total_billed,
                COALESCE(SUM(confirmed_paid), 0) AS total_collected,
                COALESCE(SUM(CASE WHEN total_amount > confirmed_paid THEN total_amount - confirmed_paid ELSE 0 END), 0) AS total_outstanding,
                COUNT(*) AS invoice_count
         FROM student_invoices WHERE school_id = ? AND status != 'CANCELLED'`
      )
      .get<{ total_billed: number; total_collected: number; total_outstanding: number; invoice_count: number }>(sid);

    const expenseStats = await db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total_expenses, COUNT(*) AS expense_count
         FROM school_expenses WHERE school_id = ? AND status != 'VOID'`
      )
      .get<{ total_expenses: number; expense_count: number }>(sid);

    const expensesByCategory = await db
      .prepare(
        `SELECT category, COALESCE(SUM(amount), 0) AS total_amount, COUNT(*) AS entry_count
         FROM school_expenses WHERE school_id = ? AND status != 'VOID'
         GROUP BY category ORDER BY total_amount DESC`
      )
      .all(sid);

    const collectionsByMethod = await db
      .prepare(
        `SELECT payment_method, COALESCE(SUM(amount_confirmed), 0) AS total_amount, COUNT(*) AS tx_count
         FROM payment_transactions WHERE school_id = ? AND status = 'CONFIRMED'
         GROUP BY payment_method ORDER BY total_amount DESC`
      )
      .all(sid);

    const topDebtors = await db
      .prepare(
        `SELECT st.id AS student_id, st.full_name AS student_name, st.student_reg_no,
                c.name AS class_name,
                COALESCE(SUM(si.total_amount - si.confirmed_paid), 0) AS balance_due
         FROM student_invoices si
         JOIN students st ON st.id = si.student_id
         LEFT JOIN classes c ON c.id = st.class_id
         WHERE si.school_id = ? AND si.status != 'CANCELLED' AND si.total_amount > si.confirmed_paid
         GROUP BY st.id, st.full_name, st.student_reg_no, c.name
         ORDER BY balance_due DESC
         LIMIT 25`
      )
      .all(sid);

    const payrollTotals = hasPermission(req.user!, 'payroll:view')
      ? await db
          .prepare(
            `SELECT COALESCE(SUM(net_pay), 0) AS total_net_payroll, COUNT(*) AS payroll_rows
             FROM staff_payroll_records WHERE school_id = ? AND payment_status = 'PAID'`
          )
          .get<{ total_net_payroll: number; payroll_rows: number }>(sid)
      : null;

    const totalCollected = Number(invoiceStats?.total_collected ?? 0);
    const totalExpenses = Number(expenseStats?.total_expenses ?? 0);

    res.json({
      totals: {
        totalBilled: Number(invoiceStats?.total_billed ?? 0),
        totalCollected,
        totalOutstanding: Number(invoiceStats?.total_outstanding ?? 0),
        totalExpenses,
        netCashflow: totalCollected - totalExpenses,
        invoiceCount: Number(invoiceStats?.invoice_count ?? 0),
        expenseCount: Number(expenseStats?.expense_count ?? 0),
        paidPayrollTotal: payrollTotals ? Number(payrollTotals.total_net_payroll ?? 0) : null,
      },
      expensesByCategory,
      collectionsByMethod,
      topDebtors,
    });
  }
);

// ============================================================================
// 2. RESTRICTED HR & PAYROLL LEDGER
// ============================================================================

departmentalOperationsRouter.get(
  '/hr/payroll',
  authenticate,
  requireSchoolContext,
  requirePermission('payroll:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'hr_payroll_enabled'))) {
      res.status(403).json({ error: 'HR & Payroll module is disabled for this school.' });
      return;
    }

    const payPeriod = String(req.query.payPeriod || '').trim();
    const records = (await db
      .prepare(
        `SELECT pr.*, u.full_name AS staff_name, u.email AS staff_email, u.role AS staff_role,
                sp.staff_code, sp.job_title, sp.bank_or_momo_account, d.name_en AS department_name
         FROM staff_payroll_records pr
         JOIN users u ON u.id = pr.staff_user_id
         LEFT JOIN staff_profiles sp ON sp.user_id = pr.staff_user_id
         LEFT JOIN departments d ON d.id = sp.department_id
         WHERE pr.school_id = ?
         ORDER BY pr.pay_period DESC, u.full_name ASC`
      )
      .all(sid)) as Array<Record<string, unknown>>;

    const filtered = payPeriod ? records.filter((r) => String(r.pay_period || '') === payPeriod) : records;
    res.json({ payrollRecords: filtered });
  }
);

departmentalOperationsRouter.post(
  '/hr/payroll/generate',
  authenticate,
  requireSchoolContext,
  requirePermission('payroll:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'hr_payroll_enabled'))) {
      res.status(403).json({ error: 'HR & Payroll module is disabled for this school.' });
      return;
    }

    const payPeriod = String(req.body?.payPeriod || new Date().toISOString().slice(0, 7)).trim();
    if (!/^\d{4}-\d{2}$/.test(payPeriod)) {
      res.status(400).json({ error: 'payPeriod must be in YYYY-MM format.' });
      return;
    }

    const schoolCur = await getSchoolCurrencyConfig(sid);

    const activeStaff = (await db
      .prepare(
        `SELECT u.id AS user_id, COALESCE(sp.base_salary, 0) AS base_salary,
                COALESCE(NULLIF(sp.salary_currency, ''), ?) AS currency
         FROM users u
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         WHERE u.school_id = ? AND u.is_active = 1 AND u.role NOT IN ('parent', 'student', 'platform_super_admin')`
      )
      .all(schoolCur.currency, sid)) as Array<{ user_id: number; base_salary: number; currency: string }>;

    let createdCount = 0;
    await db.transaction(async () => {
      for (const st of activeStaff) {
        const base = Math.max(0, Number(st.base_salary ?? 0));
        const curCode = String(st.currency || schoolCur.currency || 'XAF').toUpperCase();
        const curLabel = curCode === schoolCur.currency ? schoolCur.symbol : curCode;
        const resIns = await db
          .prepare(
            `INSERT OR IGNORE INTO staff_payroll_records (
              school_id, staff_user_id, pay_period, base_salary, allowances, deductions, net_pay, currency, currency_label_snapshot, payment_status, prepared_by
            ) VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, 'DRAFT', ?)`
          )
          .run(sid, st.user_id, payPeriod, base, base, curCode, curLabel, req.user!.id);
        if (resIns.changes > 0) createdCount += 1;
      }
    });

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'payroll',
      action: 'PAYROLL_BATCH_GENERATED',
      entityType: 'staff_payroll',
      entityId: payPeriod,
      after: { payPeriod, createdCount },
      ipAddress: req.ip,
    });

    res.status(201).json({ ok: true, payPeriod, createdCount });
  }
);

departmentalOperationsRouter.post(
  '/hr/payroll',
  authenticate,
  requireSchoolContext,
  requirePermission('payroll:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { staffUserId, payPeriod, baseSalary, allowances, deductions, notes } = req.body ?? {};
    const uid = Number(staffUserId);
    const period = String(payPeriod || new Date().toISOString().slice(0, 7)).trim();
    if (!uid || !/^\d{4}-\d{2}$/.test(period)) {
      res.status(400).json({ error: 'Valid staffUserId and YYYY-MM payPeriod are required.' });
      return;
    }

    const base = Math.max(0, Number(baseSalary ?? 0));
    const allow = Math.max(0, Number(allowances ?? 0));
    const ded = Math.max(0, Number(deductions ?? 0));
    const net = Math.max(0, base + allow - ded);

    const curSnap = await buildCurrencySnapshotFields(sid);

    await db
      .prepare(
        `INSERT INTO staff_payroll_records (
          school_id, staff_user_id, pay_period, base_salary, allowances, deductions, net_pay, currency, currency_label_snapshot, payment_status, notes, prepared_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)
        ON CONFLICT(school_id, staff_user_id, pay_period) DO UPDATE SET
          base_salary = excluded.base_salary,
          allowances = excluded.allowances,
          deductions = excluded.deductions,
          net_pay = excluded.net_pay,
          notes = excluded.notes`
      )
      .run(sid, uid, period, base, allow, ded, net, curSnap.currencySnapshot, curSnap.currencyLabelSnapshot, String(notes || '').trim(), req.user!.id);

    res.status(201).json({ ok: true, netPay: net });
  }
);

departmentalOperationsRouter.patch(
  '/hr/payroll/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('payroll:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const existing = (await db
      .prepare(`SELECT * FROM staff_payroll_records WHERE id = ? AND school_id = ?`)
      .get(id, sid)) as
      | {
          id: number;
          base_salary: number;
          allowances: number;
          deductions: number;
          payment_status: string;
          payment_ref: string;
          notes: string;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Payroll record not found.' });
      return;
    }

    const body = req.body ?? {};
    const base = body.baseSalary !== undefined ? Math.max(0, Number(body.baseSalary)) : Number(existing.base_salary);
    const allow = body.allowances !== undefined ? Math.max(0, Number(body.allowances)) : Number(existing.allowances);
    const ded = body.deductions !== undefined ? Math.max(0, Number(body.deductions)) : Number(existing.deductions);
    const net = Math.max(0, base + allow - ded);
    const nextStatus = body.paymentStatus ? String(body.paymentStatus).toUpperCase() : existing.payment_status;
    if (!['DRAFT', 'APPROVED', 'PAID'].includes(nextStatus)) {
      res.status(400).json({ error: 'paymentStatus must be DRAFT, APPROVED, or PAID.' });
      return;
    }

    await db
      .prepare(
        `UPDATE staff_payroll_records SET
           base_salary = ?,
           allowances = ?,
           deductions = ?,
           net_pay = ?,
           payment_status = ?,
           payment_ref = ?,
           notes = ?,
           approved_by = CASE WHEN ? IN ('APPROVED', 'PAID') THEN ? ELSE approved_by END,
           paid_at = CASE WHEN ? = 'PAID' THEN COALESCE(paid_at, datetime('now')) ELSE paid_at END
         WHERE id = ? AND school_id = ?`
      )
      .run(
        base,
        allow,
        ded,
        net,
        nextStatus,
        String(body.paymentRef ?? existing.payment_ref ?? '').trim(),
        String(body.notes ?? existing.notes ?? '').trim(),
        nextStatus,
        req.user!.id,
        nextStatus,
        id,
        sid
      );

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'payroll',
      action: `PAYROLL_${nextStatus}`,
      entityType: 'staff_payroll',
      entityId: id,
      after: { netPay: net, paymentStatus: nextStatus },
      ipAddress: req.ip,
    });

    res.json({ ok: true, netPay: net, paymentStatus: nextStatus });
  }
);

// ============================================================================
// 3. INVENTORY, SUPPLIERS, STOCK MOVEMENTS & PROCUREMENT
// ============================================================================

departmentalOperationsRouter.get(
  '/inventory/overview',
  authenticate,
  requireSchoolContext,
  requirePermission('inventory:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'inventory_enabled'))) {
      res.status(403).json({ error: 'Inventory & Procurement module is disabled for this school.' });
      return;
    }

    const suppliers = await db
      .prepare(`SELECT * FROM inventory_suppliers WHERE school_id = ? ORDER BY name ASC`)
      .all(sid);
    const items = await db
      .prepare(
        `SELECT i.*, s.name AS supplier_name
         FROM inventory_items i
         LEFT JOIN inventory_suppliers s ON s.id = i.supplier_id
         WHERE i.school_id = ?
         ORDER BY i.name ASC`
      )
      .all(sid);
    const movements = await db
      .prepare(
        `SELECT m.*, i.name AS item_name, i.item_code, d.name_en AS department_name, u.full_name AS recorded_by_name
         FROM inventory_stock_movements m
         JOIN inventory_items i ON i.id = m.item_id
         LEFT JOIN departments d ON d.id = m.issued_to_department_id
         LEFT JOIN users u ON u.id = m.recorded_by
         WHERE m.school_id = ?
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 100`
      )
      .all(sid);
    const purchaseRequests = await db
      .prepare(
        `SELECT pr.*, d.name_en AS department_name, s.name AS supplier_name,
                ru.full_name AS requested_by_name, au.full_name AS approved_by_name
         FROM purchase_requests pr
         LEFT JOIN departments d ON d.id = pr.department_id
         LEFT JOIN inventory_suppliers s ON s.id = pr.supplier_id
         LEFT JOIN users ru ON ru.id = pr.requested_by
         LEFT JOIN users au ON au.id = pr.approved_by
         WHERE pr.school_id = ?
         ORDER BY pr.created_at DESC`
      )
      .all(sid);

    res.json({ suppliers, items, movements, purchaseRequests });
  }
);

departmentalOperationsRouter.post(
  '/inventory/suppliers',
  authenticate,
  requireSchoolContext,
  requirePermission('inventory:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { name, contactPerson, phone, email, address, category } = req.body ?? {};
    if (!name) {
      res.status(400).json({ error: 'Supplier name is required.' });
      return;
    }
    const ins = await db
      .prepare(
        `INSERT INTO inventory_suppliers (school_id, name, contact_person, phone, email, address, category, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        sid,
        String(name).trim(),
        String(contactPerson || '').trim(),
        String(phone || '').trim(),
        String(email || '').trim(),
        String(address || '').trim(),
        String(category || 'GENERAL').toUpperCase()
      );
    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  }
);

departmentalOperationsRouter.post(
  '/inventory/items',
  authenticate,
  requireSchoolContext,
  requirePermission('inventory:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { itemCode, name, category, unit, quantityOnHand, reorderLevel, unitCost, location, supplierId } = req.body ?? {};
    if (!name) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    const cleanCode = String(itemCode || `INV-${Date.now().toString(36).toUpperCase()}`).trim().toUpperCase();
    const qty = Math.max(0, Number(quantityOnHand ?? 0));

    const ins = await db
      .prepare(
        `INSERT INTO inventory_items (
          school_id, item_code, name, category, unit, quantity_on_hand, reorder_level, unit_cost, location, supplier_id, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
      )
      .run(
        sid,
        cleanCode,
        String(name).trim(),
        String(category || 'CONSUMABLE').toUpperCase(),
        String(unit || 'PCS').toUpperCase(),
        qty,
        Math.max(0, Number(reorderLevel ?? 5)),
        Math.max(0, Number(unitCost ?? 0)),
        String(location || '').trim(),
        supplierId ? Number(supplierId) : null
      );

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'inventory',
      action: 'INVENTORY_ITEM_CREATED',
      entityType: 'inventory_item',
      entityId: Number(ins.lastInsertRowid),
      after: { itemCode: cleanCode, name, quantityOnHand: qty },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: Number(ins.lastInsertRowid), itemCode: cleanCode });
  }
);

departmentalOperationsRouter.post(
  '/inventory/movements',
  authenticate,
  requireSchoolContext,
  requirePermission('inventory:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { itemId, movementType, quantity, issuedToDepartmentId, issuedToUserId, referenceNote } = req.body ?? {};
    const mType = String(movementType || '').toUpperCase();
    const qty = Number(quantity);
    if (!itemId || !['STOCK_IN', 'STOCK_OUT', 'DAMAGE', 'ADJUSTMENT'].includes(mType) || Number.isNaN(qty) || qty <= 0) {
      res.status(400).json({ error: 'Valid itemId, movementType (STOCK_IN/STOCK_OUT/DAMAGE/ADJUSTMENT), and positive quantity are required.' });
      return;
    }

    const result = await db.transaction(async () => {
      const item = (await db
        .prepare(`SELECT id, name, quantity_on_hand FROM inventory_items WHERE id = ? AND school_id = ?`)
        .get(Number(itemId), sid)) as { id: number; name: string; quantity_on_hand: number } | undefined;
      if (!item) {
        return { error: 'Inventory item not found.', status: 404 as const };
      }

      const prevQty = Number(item.quantity_on_hand);
      let newQty = prevQty;
      if (mType === 'STOCK_IN') newQty = prevQty + qty;
      else if (mType === 'STOCK_OUT' || mType === 'DAMAGE') newQty = prevQty - qty;
      else if (mType === 'ADJUSTMENT') newQty = qty;

      if (newQty < 0) {
        return { error: `Insufficient stock for "${item.name}". Available: ${prevQty}.`, status: 400 as const };
      }

      await db
        .prepare(`UPDATE inventory_items SET quantity_on_hand = ?, updated_at = datetime('now') WHERE id = ? AND school_id = ?`)
        .run(newQty, item.id, sid);

      const ins = await db
        .prepare(
          `INSERT INTO inventory_stock_movements (
            school_id, item_id, movement_type, quantity, previous_qty, new_qty,
            issued_to_department_id, issued_to_user_id, reference_note, recorded_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          sid,
          item.id,
          mType,
          qty,
          prevQty,
          newQty,
          issuedToDepartmentId ? Number(issuedToDepartmentId) : null,
          issuedToUserId ? Number(issuedToUserId) : null,
          String(referenceNote || '').trim(),
          req.user!.id
        );

      return { id: Number(ins.lastInsertRowid), previousQty: prevQty, newQty };
    });

    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'inventory',
      action: `STOCK_${mType}`,
      entityType: 'inventory_item',
      entityId: Number(itemId),
      after: result,
      ipAddress: req.ip,
    });

    res.status(201).json(result);
  }
);

departmentalOperationsRouter.post(
  '/inventory/purchase-requests',
  authenticate,
  requireSchoolContext,
  requirePermission('inventory:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { departmentId, supplierId, title, items, estimatedTotal, justification } = req.body ?? {};
    if (!title) {
      res.status(400).json({ error: 'Purchase request title is required.' });
      return;
    }
    const reqNum = randomRef('PR');
    const school = await db.prepare(`SELECT currency FROM schools WHERE id = ?`).get<{ currency: string }>(sid);
    const total = Math.max(0, Number(estimatedTotal ?? 0));

    const ins = await db.transaction(async () => {
      const pr = await db
        .prepare(
          `INSERT INTO purchase_requests (
            school_id, request_number, department_id, supplier_id, title, items_json, estimated_total, currency, justification, status, requested_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
        )
        .run(
          sid,
          reqNum,
          departmentId ? Number(departmentId) : null,
          supplierId ? Number(supplierId) : null,
          String(title).trim(),
          JSON.stringify(Array.isArray(items) ? items : []),
          total,
          school?.currency || 'XAF',
          String(justification || '').trim(),
          req.user!.id
        );
      const prId = Number(pr.lastInsertRowid);

      await db
        .prepare(
          `INSERT INTO approval_requests (
            school_id, workflow_key, entity_type, entity_id, title, summary, amount, requested_by, status
          ) VALUES (?, 'PURCHASE_REQUEST', 'purchase_request', ?, ?, ?, ?, ?, 'PENDING')`
        )
        .run(sid, String(prId), `${reqNum}: ${String(title).trim()}`, String(justification || '').trim(), total, req.user!.id);

      return prId;
    });

    res.status(201).json({ id: ins, requestNumber: reqNum });
  }
);

departmentalOperationsRouter.patch(
  '/inventory/purchase-requests/:id/review',
  authenticate,
  requireSchoolContext,
  requirePermission('procurement:approve'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const { decision, reviewNote } = req.body ?? {};
    const status = String(decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED', 'ORDERED', 'RECEIVED'].includes(status)) {
      res.status(400).json({ error: 'Invalid purchase request status.' });
      return;
    }

    const existing = await db
      .prepare(`SELECT id, request_number FROM purchase_requests WHERE id = ? AND school_id = ?`)
      .get<{ id: number; request_number: string }>(id, sid);
    if (!existing) {
      res.status(404).json({ error: 'Purchase request not found.' });
      return;
    }

    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE purchase_requests SET status = ?, approved_by = ?, reviewed_at = datetime('now'), review_note = ?
           WHERE id = ? AND school_id = ?`
        )
        .run(status, req.user!.id, String(reviewNote || '').trim(), id, sid);

      if (status === 'APPROVED' || status === 'REJECTED') {
        await db
          .prepare(
            `UPDATE approval_requests SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = datetime('now')
             WHERE school_id = ? AND workflow_key = 'PURCHASE_REQUEST' AND entity_id = ? AND status = 'PENDING'`
          )
          .run(status, req.user!.id, String(reviewNote || '').trim(), sid, String(id));
      }
    });

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'inventory',
      action: `PURCHASE_REQUEST_${status}`,
      entityType: 'purchase_request',
      entityId: id,
      after: { status, reviewNote },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status });
  }
);

// ============================================================================
// 4. CAMPUS SECURITY & GATE CONTROL
// ============================================================================

departmentalOperationsRouter.get(
  '/security/overview',
  authenticate,
  requireSchoolContext,
  requirePermission('security:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'security_enabled'))) {
      res.status(403).json({ error: 'Security & Gate Control module is disabled for this school.' });
      return;
    }

    const visitors = await db
      .prepare(`SELECT * FROM security_visitors WHERE school_id = ? ORDER BY check_in_at DESC, id DESC LIMIT 120`)
      .all(sid);
    const incidents = await db
      .prepare(
        `SELECT si.*, u.full_name AS reported_by_name
         FROM security_incidents si
         LEFT JOIN users u ON u.id = si.reported_by
         WHERE si.school_id = ?
         ORDER BY si.created_at DESC LIMIT 100`
      )
      .all(sid);
    const patrols = await db
      .prepare(
        `SELECT sp.*, u.full_name AS guard_name
         FROM security_patrols sp
         LEFT JOIN users u ON u.id = COALESCE(sp.guard_user_id, sp.recorded_by)
         WHERE sp.school_id = ?
         ORDER BY sp.created_at DESC LIMIT 100`
      )
      .all(sid);
    const pickups = await db
      .prepare(
        `SELECT sp.*, st.full_name AS student_name, st.student_reg_no, c.name AS class_name
         FROM student_pickups sp
         JOIN students st ON st.id = sp.student_id
         LEFT JOIN classes c ON c.id = st.class_id
         WHERE sp.school_id = ?
         ORDER BY sp.pickup_time DESC LIMIT 100`
      )
      .all(sid);

    res.json({ visitors, incidents, patrols, pickups });
  }
);

departmentalOperationsRouter.post(
  '/security/visitors',
  authenticate,
  requireSchoolContext,
  requirePermission('security:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const {
      visitorName,
      idDocumentType,
      idDocumentNumber,
      phone,
      organization,
      purpose,
      hostStaffName,
      studentId,
      badgeNumber,
      vehiclePlate,
      notes,
    } = req.body ?? {};
    if (!visitorName || !purpose) {
      res.status(400).json({ error: 'Visitor full name and purpose of visit are required.' });
      return;
    }

    const badge = String(badgeNumber || `VIS-${crypto.randomInt(100, 999)}`).trim();
    const ins = await db
      .prepare(
        `INSERT INTO security_visitors (
          school_id, visitor_name, id_document_type, id_document_number, phone, organization,
          purpose, host_staff_name, student_id, badge_number, vehicle_plate, status, recorded_by, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CHECKED_IN', ?, ?)`
      )
      .run(
        sid,
        String(visitorName).trim(),
        String(idDocumentType || 'NATIONAL_ID').toUpperCase(),
        String(idDocumentNumber || '').trim(),
        String(phone || '').trim(),
        String(organization || '').trim(),
        String(purpose).trim(),
        String(hostStaffName || '').trim(),
        studentId ? Number(studentId) : null,
        badge,
        String(vehiclePlate || '').trim().toUpperCase(),
        req.user!.id,
        String(notes || '').trim()
      );

    res.status(201).json({ id: Number(ins.lastInsertRowid), badgeNumber: badge });
  }
);

departmentalOperationsRouter.patch(
  '/security/visitors/:id/checkout',
  authenticate,
  requireSchoolContext,
  requirePermission('security:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const upd = await db
      .prepare(
        `UPDATE security_visitors SET status = 'CHECKED_OUT', check_out_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(id, sid);
    if (upd.changes === 0) {
      res.status(404).json({ error: 'Visitor record not found.' });
      return;
    }
    res.json({ ok: true });
  }
);

departmentalOperationsRouter.post(
  '/security/incidents',
  authenticate,
  requireSchoolContext,
  requirePermission('security:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { incidentDate, incidentTime, location, category, severity, description, actionTaken, escalatedToRole } =
      req.body ?? {};
    if (!description) {
      res.status(400).json({ error: 'Incident description is required.' });
      return;
    }
    const ref = randomRef('SEC');
    const ins = await db
      .prepare(
        `INSERT INTO security_incidents (
          school_id, incident_ref, incident_date, incident_time, location, category, severity,
          description, action_taken, escalated_to_role, status, reported_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
      )
      .run(
        sid,
        ref,
        String(incidentDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(incidentTime || new Date().toISOString().slice(11, 16)),
        String(location || '').trim(),
        String(category || 'SAFETY_HAZARD').toUpperCase(),
        String(severity || 'MEDIUM').toUpperCase(),
        String(description).trim(),
        String(actionTaken || '').trim(),
        String(escalatedToRole || '').trim(),
        req.user!.id
      );

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'security',
      action: 'SECURITY_INCIDENT_REPORTED',
      entityType: 'security_incident',
      entityId: Number(ins.lastInsertRowid),
      after: { incidentRef: ref, severity, category },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: Number(ins.lastInsertRowid), incidentRef: ref });
  }
);

departmentalOperationsRouter.patch(
  '/security/incidents/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('security:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const { status, actionTaken } = req.body ?? {};
    const nextStatus = String(status || 'RESOLVED').toUpperCase();
    await db
      .prepare(
        `UPDATE security_incidents SET
           status = ?,
           action_taken = CASE WHEN ? != '' THEN ? ELSE action_taken END,
           resolved_by = CASE WHEN ? IN ('RESOLVED', 'CLOSED') THEN ? ELSE resolved_by END,
           resolved_at = CASE WHEN ? IN ('RESOLVED', 'CLOSED') THEN datetime('now') ELSE resolved_at END
         WHERE id = ? AND school_id = ?`
      )
      .run(
        nextStatus,
        String(actionTaken || '').trim(),
        String(actionTaken || '').trim(),
        nextStatus,
        req.user!.id,
        nextStatus,
        id,
        sid
      );
    res.json({ ok: true });
  }
);

departmentalOperationsRouter.post(
  '/security/patrols',
  authenticate,
  requireSchoolContext,
  requirePermission('security:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { shiftName, checkpointName, patrolTime, status, notes } = req.body ?? {};
    if (!checkpointName) {
      res.status(400).json({ error: 'Checkpoint name is required.' });
      return;
    }
    const ins = await db
      .prepare(
        `INSERT INTO security_patrols (
          school_id, guard_user_id, shift_name, checkpoint_name, patrol_time, status, notes, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        req.user!.id,
        String(shiftName || 'DAY_SHIFT').toUpperCase(),
        String(checkpointName).trim(),
        String(patrolTime || new Date().toISOString().slice(0, 16).replace('T', ' ')),
        String(status || 'ALL_CLEAR').toUpperCase(),
        String(notes || '').trim(),
        req.user!.id
      );
    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  }
);

departmentalOperationsRouter.post(
  '/security/pickups',
  authenticate,
  requireSchoolContext,
  requirePermission('security:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { studentId, guardianName, relationship, guardianPhone, idVerified, authorizedByParent, notes } =
      req.body ?? {};
    if (!studentId || !guardianName) {
      res.status(400).json({ error: 'Student and guardian name are required.' });
      return;
    }
    const st = await db
      .prepare(`SELECT id FROM students WHERE id = ? AND school_id = ?`)
      .get(Number(studentId), sid);
    if (!st) {
      res.status(404).json({ error: 'Student not found in this school.' });
      return;
    }
    const ins = await db
      .prepare(
        `INSERT INTO student_pickups (
          school_id, student_id, guardian_name, relationship, guardian_phone, id_verified, authorized_by_parent, status, recorded_by, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?)`
      )
      .run(
        sid,
        Number(studentId),
        String(guardianName).trim(),
        String(relationship || 'PARENT').toUpperCase(),
        String(guardianPhone || '').trim(),
        idVerified === false ? 0 : 1,
        authorizedByParent === false ? 0 : 1,
        req.user!.id,
        String(notes || '').trim()
      );
    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  }
);

// ============================================================================
// 5. SCHOOL SECRETARY, CORRESPONDENCE & VERIFIABLE CERTIFICATES
// ============================================================================

departmentalOperationsRouter.get(
  '/secretary/correspondence',
  authenticate,
  requireSchoolContext,
  requirePermission('secretary:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'secretary_enabled'))) {
      res.status(403).json({ error: 'Secretariat module is disabled for this school.' });
      return;
    }
    const rows = await db
      .prepare(
        `SELECT oc.*, u.full_name AS assigned_to_name, ru.full_name AS recorded_by_name
         FROM official_correspondence oc
         LEFT JOIN users u ON u.id = oc.assigned_to_user_id
         LEFT JOIN users ru ON ru.id = oc.recorded_by
         WHERE oc.school_id = ?
         ORDER BY oc.correspondence_date DESC, oc.id DESC`
      )
      .all(sid);
    res.json({ correspondence: rows });
  }
);

departmentalOperationsRouter.post(
  '/secretary/correspondence',
  authenticate,
  requireSchoolContext,
  requirePermission('secretary:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { direction, subject, senderOrRecipient, category, correspondenceDate, summary, assignedToUserId } =
      req.body ?? {};
    if (!subject || !senderOrRecipient) {
      res.status(400).json({ error: 'Subject and sender/recipient are required.' });
      return;
    }
    const ref = randomRef('CORR');
    const ins = await db
      .prepare(
        `INSERT INTO official_correspondence (
          school_id, reference_number, direction, subject, sender_or_recipient, category,
          correspondence_date, summary, assigned_to_user_id, status, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'LOGGED', ?)`
      )
      .run(
        sid,
        ref,
        String(direction || 'INCOMING').toUpperCase(),
        String(subject).trim(),
        String(senderOrRecipient).trim(),
        String(category || 'GENERAL').toUpperCase(),
        String(correspondenceDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(summary || '').trim(),
        assignedToUserId ? Number(assignedToUserId) : null,
        req.user!.id
      );

    res.status(201).json({ id: Number(ins.lastInsertRowid), referenceNumber: ref });
  }
);

departmentalOperationsRouter.patch(
  '/secretary/correspondence/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('secretary:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const { status } = req.body ?? {};
    await db
      .prepare(`UPDATE official_correspondence SET status = ? WHERE id = ? AND school_id = ?`)
      .run(String(status || 'PROCESSED').toUpperCase(), id, sid);
    res.json({ ok: true });
  }
);

function buildDefaultCertificateBody(type: string, studentName: string, regNo: string, classLabel: string, schoolName: string, academicPeriod: string): string {
  const cleanType = type.toUpperCase();
  const stuPhrase = regNo ? `${studentName} (Registration No: ${regNo})` : studentName;
  const clsPhrase = classLabel ? ` in class ${classLabel}` : '';
  const yrPhrase = academicPeriod ? ` for the academic period ${academicPeriod}` : '';
  if (cleanType.includes('ATTENDANCE')) {
    return `This certifies that ${stuPhrase} has been regularly attending classes${clsPhrase} at ${schoolName}${yrPhrase} in accordance with the official attendance register.`;
  }
  if (cleanType.includes('COMPLETION')) {
    return `This certifies that ${stuPhrase} has successfully completed the prescribed programme of study${clsPhrase} at ${schoolName}${yrPhrase}.`;
  }
  if (cleanType.includes('ACADEMIC')) {
    return `This certifies that ${stuPhrase} is recognized by ${schoolName} for official academic standing${clsPhrase}${yrPhrase}, based on verified school records.`;
  }
  return `This certifies that ${stuPhrase} is a duly registered student${clsPhrase} at ${schoolName}${yrPhrase}. This attestation is issued upon request for all lawful purposes.`;
}

departmentalOperationsRouter.get(
  '/secretary/certificates',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:view', 'secretary:manage', 'academics:manage', 'students:view'], 'parent', 'student'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'certificates_enabled'))) {
      res.status(403).json({ error: 'Certificates module is disabled for this school.' });
      return;
    }

    let extraFilter = '';
    const params: unknown[] = [sid];
    if (req.user!.role === 'parent') {
      extraFilter = `AND COALESCE(ic.workflow_status, 'ISSUED') IN ('ISSUED', 'REVOKED') AND ic.student_id IN (SELECT s.id FROM students s JOIN parents p ON p.id = s.parent_id WHERE p.user_id = ? AND p.school_id = ?)`;
      params.push(req.user!.id, sid);
    } else if (req.user!.role === 'student') {
      extraFilter = `AND COALESCE(ic.workflow_status, 'ISSUED') IN ('ISSUED', 'REVOKED') AND ic.student_id IN (SELECT s.id FROM students s WHERE s.user_id = ? AND s.school_id = ?)`;
      params.push(req.user!.id, sid);
    }

    const certificates = await db
      .prepare(
        `SELECT ic.*, st.full_name AS student_name, st.student_reg_no,
                c.name AS current_class_name,
                ay.name AS academic_year_name, iu.full_name AS issued_by_name, au.full_name AS approved_by_name
         FROM issued_certificates ic
         LEFT JOIN students st ON st.id = ic.student_id
         LEFT JOIN classes c ON c.id = st.class_id
         LEFT JOIN academic_years ay ON ay.id = ic.academic_year_id
         LEFT JOIN users iu ON iu.id = ic.issued_by
         LEFT JOIN users au ON au.id = ic.approved_by
         WHERE ic.school_id = ? ${extraFilter}
         ORDER BY ic.id DESC`
      )
      .all(...params);

    res.json({ certificates });
  }
);

// Creates a DRAFT certificate — never auto-issues before preview/approval/confirmation!
departmentalOperationsRouter.post(
  '/secretary/certificates',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'certificates_enabled'))) {
      res.status(403).json({ error: 'Certificates module is disabled for this school.' });
      return;
    }

    const {
      studentId,
      staffUserId,
      certificateType,
      title,
      academicYearId,
      issuedDate,
      notes,
      templateKey,
      bodyText,
      signatoryName,
      signatoryTitle,
      expiresAt,
      academicPeriodLabel,
    } = req.body ?? {};
    if (!title || (!studentId && !staffUserId)) {
      res.status(400).json({ error: 'Certificate title and either studentId or staffUserId are required.' });
      return;
    }

    const school = (await db.prepare(`SELECT name FROM schools WHERE id = ?`).get(sid)) as { name?: string } | undefined;
    const schoolName = school?.name || 'KRR GLOBAL School';
    let recipientName = '';
    let regNo = '';
    let classLabel = '';

    if (studentId) {
      const stu = (await db
        .prepare(
          `SELECT st.full_name, st.student_reg_no, c.name AS class_name
           FROM students st LEFT JOIN classes c ON c.id = st.class_id
           WHERE st.id = ? AND st.school_id = ?`
        )
        .get(Number(studentId), sid)) as { full_name: string; student_reg_no: string; class_name?: string } | undefined;
      if (!stu) {
        res.status(404).json({ error: 'Selected student not found in this school.' });
        return;
      }
      recipientName = stu.full_name;
      regNo = stu.student_reg_no || '';
      classLabel = stu.class_name || '';
    } else if (staffUserId) {
      const stf = (await db.prepare(`SELECT full_name FROM users WHERE id = ? AND school_id = ?`).get(Number(staffUserId), sid)) as { full_name: string } | undefined;
      if (!stf) {
        res.status(404).json({ error: 'Selected staff member not found in this school.' });
        return;
      }
      recipientName = stf.full_name;
    }

    let periodLabel = String(academicPeriodLabel || '').trim();
    if (!periodLabel && academicYearId) {
      const ay = (await db.prepare(`SELECT name FROM academic_years WHERE id = ?`).get(Number(academicYearId))) as { name?: string } | undefined;
      periodLabel = ay?.name || '';
    }

    const cleanType = String(certificateType || 'ENROLLMENT_ATTESTATION').toUpperCase();
    const resolvedBody = String(bodyText || '').trim() || buildDefaultCertificateBody(cleanType, recipientName, regNo, classLabel, schoolName, periodLabel);
    const certNumber = randomRef('CERT');
    const verCode = `KRR-CERT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const ins = await db
      .prepare(
        `INSERT INTO issued_certificates (
          school_id, certificate_number, verification_code, student_id, staff_user_id,
          certificate_type, title, academic_year_id, issued_date, notes,
          status, workflow_status, template_key, body_text, signatory_name, signatory_title,
          class_label, registration_no_snapshot, student_name_snapshot, school_name_snapshot,
          academic_period_label, expires_at, issued_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        certNumber,
        verCode,
        studentId ? Number(studentId) : null,
        staffUserId ? Number(staffUserId) : null,
        cleanType,
        String(title).trim(),
        academicYearId ? Number(academicYearId) : null,
        String(issuedDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(notes || '').trim(),
        String(templateKey || 'STANDARD').toUpperCase(),
        resolvedBody,
        String(signatoryName || req.user!.full_name || '').trim(),
        String(signatoryTitle || 'Principal / Vice Principal').trim(),
        classLabel,
        regNo,
        recipientName,
        schoolName,
        periodLabel,
        String(expiresAt || '').trim().slice(0, 10),
        req.user!.id
      );

    const id = Number(ins.lastInsertRowid);
    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'certificates',
      action: 'CERTIFICATE_DRAFT_CREATED',
      entityType: 'issued_certificate',
      entityId: id,
      after: { certificateNumber: certNumber, verificationCode: verCode, title, workflowStatus: 'DRAFT' },
      ipAddress: req.ip,
    });

    res.status(201).json({
      id,
      certificateNumber: certNumber,
      verificationCode: verCode,
      workflowStatus: 'DRAFT',
      bodyText: resolvedBody,
    });
  }
);

// Edit draft / pending approval fields prior to official issuance
departmentalOperationsRouter.put(
  '/secretary/certificates/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const existing = (await db
      .prepare(`SELECT * FROM issued_certificates WHERE id = ? AND school_id = ?`)
      .get(id, sid)) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }
    if (['ISSUED', 'REVOKED'].includes(String(existing.workflow_status || ''))) {
      res.status(409).json({ error: 'Officially issued or revoked certificates cannot be edited directly. Use the reissue or revocation workflow.' });
      return;
    }
    const b = req.body ?? {};
    await db
      .prepare(
        `UPDATE issued_certificates
         SET title = ?, certificate_type = ?, template_key = ?, body_text = ?,
             signatory_name = ?, signatory_title = ?, class_label = ?,
             student_name_snapshot = ?, registration_no_snapshot = ?,
             academic_period_label = ?, issued_date = ?, expires_at = ?, notes = ?,
             updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(
        b.title !== undefined ? String(b.title).trim() : String(existing.title),
        b.certificateType !== undefined ? String(b.certificateType).toUpperCase() : String(existing.certificate_type),
        b.templateKey !== undefined ? String(b.templateKey).toUpperCase() : String(existing.template_key || 'STANDARD'),
        b.bodyText !== undefined ? String(b.bodyText).trim() : String(existing.body_text || ''),
        b.signatoryName !== undefined ? String(b.signatoryName).trim() : String(existing.signatory_name || ''),
        b.signatoryTitle !== undefined ? String(b.signatoryTitle).trim() : String(existing.signatory_title || ''),
        b.classLabel !== undefined ? String(b.classLabel).trim() : String(existing.class_label || ''),
        b.studentNameSnapshot !== undefined ? String(b.studentNameSnapshot).trim() : String(existing.student_name_snapshot || ''),
        b.registrationNoSnapshot !== undefined ? String(b.registrationNoSnapshot).trim() : String(existing.registration_no_snapshot || ''),
        b.academicPeriodLabel !== undefined ? String(b.academicPeriodLabel).trim() : String(existing.academic_period_label || ''),
        b.issuedDate !== undefined ? String(b.issuedDate).slice(0, 10) : String(existing.issued_date),
        b.expiresAt !== undefined ? String(b.expiresAt).slice(0, 10) : String(existing.expires_at || ''),
        b.notes !== undefined ? String(b.notes).trim() : String(existing.notes || ''),
        id,
        sid
      );
    res.json({ ok: true, id });
  }
);

departmentalOperationsRouter.post(
  '/secretary/certificates/:id/submit-approval',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    await db
      .prepare(`UPDATE issued_certificates SET workflow_status = 'PENDING_APPROVAL', updated_at = datetime('now') WHERE id = ? AND school_id = ? AND workflow_status = 'DRAFT'`)
      .run(id, sid);
    res.json({ ok: true, workflowStatus: 'PENDING_APPROVAL' });
  }
);

departmentalOperationsRouter.post(
  '/secretary/certificates/:id/approve',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    await db
      .prepare(
        `UPDATE issued_certificates
         SET workflow_status = 'APPROVED', approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND school_id = ? AND workflow_status IN ('DRAFT', 'PENDING_APPROVAL')`
      )
      .run(req.user!.id, id, sid);
    res.json({ ok: true, workflowStatus: 'APPROVED' });
  }
);

// Officially Issue certificate after review/approval and generate immutable PDF
departmentalOperationsRouter.post(
  '/secretary/certificates/:id/issue',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const cert = (await db
      .prepare(
        `SELECT ic.*, st.full_name AS student_name, st.student_reg_no, c.name AS class_name, ay.name AS academic_year_name
         FROM issued_certificates ic
         LEFT JOIN students st ON st.id = ic.student_id
         LEFT JOIN classes c ON c.id = st.class_id
         LEFT JOIN academic_years ay ON ay.id = ic.academic_year_id
         WHERE ic.id = ? AND ic.school_id = ?`
      )
      .get(id, sid)) as Record<string, unknown> | undefined;
    if (!cert) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }
    if (String(cert.workflow_status) === 'REVOKED') {
      res.status(409).json({ error: 'Revoked certificates cannot be issued directly.' });
      return;
    }

    const brand = await loadSchoolBrandingBuffers(sid);
    const issuedDate = String(req.body?.issuedDate || cert.issued_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const variantRaw = String(cert.template_key || 'STANDARD').toUpperCase();
    const variant: CertificateDesignVariant =
      variantRaw === 'GOLD_HONOUR_ROLL' || variantRaw === 'SILVER_HONOUR_ROLL' || variantRaw === 'CLASS_HONOUR_ROLL'
        ? variantRaw
        : 'STANDARD';

    const recipientName = String(cert.student_name_snapshot || cert.student_name || 'Official Holder');
    const regNo = String(cert.registration_no_snapshot || cert.student_reg_no || '');
    const classLabel = String(cert.class_label || cert.class_name || '');
    const periodLabel = String(cert.academic_period_label || cert.academic_year_name || '');
    const bodyText = String(cert.body_text || '').trim() || buildDefaultCertificateBody(String(cert.certificate_type), recipientName, regNo, classLabel, brand.schoolName, periodLabel);

    const pdfBuf = await generateOfficialCertificatePdf({
      variant,
      schoolName: brand.schoolName,
      schoolMotto: brand.schoolMotto,
      schoolAddress: brand.schoolAddress,
      schoolContact: brand.schoolContact,
      logoBuffer: brand.logoBuffer,
      stampBuffer: brand.stampBuffer,
      title: String(cert.title),
      certificateType: String(cert.certificate_type),
      certificateNumber: String(cert.certificate_number),
      verificationCode: String(cert.verification_code),
      recipientName,
      registrationNo: regNo,
      classLabel,
      academicPeriod: periodLabel,
      bodyText,
      issuedDate,
      signatoryName: String(cert.signatory_name || req.user!.full_name || 'Authorized Official'),
      signatoryTitle: String(cert.signatory_title || 'Principal / Vice Principal'),
      status: 'ISSUED',
      reissueCount: Number(cert.reissue_count || 0),
    });

    const stored = await uploadCloudObject({
      schoolId: sid,
      ownerUserId: req.user!.id,
      bucket: 'general-attachments',
      entityType: 'issued_certificate',
      entityId: String(id),
      originalFilename: `${cert.certificate_number}.pdf`,
      buffer: pdfBuf,
      mimeType: 'application/pdf',
      ext: '.pdf',
      isImageMedia: false,
      accessLevel: 'PRIVATE',
    });

    await db
      .prepare(
        `UPDATE issued_certificates
         SET status = 'VALID', workflow_status = 'ISSUED', issued_date = ?, issued_by = ?, issued_at = datetime('now'),
             approved_by = COALESCE(approved_by, ?), approved_at = CASE WHEN COALESCE(approved_at, '') = '' THEN datetime('now') ELSE approved_at END,
             pdf_file_uuid = ?, body_text = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(issuedDate, req.user!.id, req.user!.id, stored.file_uuid, bodyText, id, sid);

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'certificates',
      action: 'CERTIFICATE_ISSUED',
      entityType: 'issued_certificate',
      entityId: id,
      after: { certificateNumber: cert.certificate_number, verificationCode: cert.verification_code, issuedDate },
      ipAddress: req.ip,
    });

    res.json({ ok: true, id, status: 'VALID', workflowStatus: 'ISSUED' });
  }
);

// Authorized Amendment / Reissue copy preserving original record & audit trail
departmentalOperationsRouter.post(
  '/secretary/certificates/:id/reissue',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const original = (await db
      .prepare(`SELECT * FROM issued_certificates WHERE id = ? AND school_id = ?`)
      .get(id, sid)) as Record<string, unknown> | undefined;
    if (!original) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }
    const reason = String(req.body?.reason || 'Official amended reissue').trim();
    const nextCount = Number(original.reissue_count || 0) + 1;
    const newCertNumber = `${original.certificate_number}-R${nextCount}`;
    const newVerCode = `KRR-CERT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const ins = await db
      .prepare(
        `INSERT INTO issued_certificates (
          school_id, certificate_number, verification_code, student_id, staff_user_id,
          certificate_type, title, academic_year_id, issued_date, notes,
          status, workflow_status, template_key, body_text, signatory_name, signatory_title,
          class_label, registration_no_snapshot, student_name_snapshot, school_name_snapshot,
          academic_period_label, reissue_count, parent_cert_id, amendment_reason,
          issued_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        newCertNumber,
        newVerCode,
        original.student_id || null,
        original.staff_user_id || null,
        original.certificate_type,
        original.title,
        original.academic_year_id || null,
        new Date().toISOString().slice(0, 10),
        String(req.body?.notes || original.notes || ''),
        original.template_key || 'STANDARD',
        String(req.body?.bodyText || original.body_text || ''),
        String(req.body?.signatoryName || original.signatory_name || ''),
        String(req.body?.signatoryTitle || original.signatory_title || ''),
        original.class_label || '',
        original.registration_no_snapshot || '',
        original.student_name_snapshot || '',
        original.school_name_snapshot || '',
        original.academic_period_label || '',
        nextCount,
        id,
        reason,
        req.user!.id
      );

    const newId = Number(ins.lastInsertRowid);
    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'certificates',
      action: 'CERTIFICATE_REISSUE_DRAFT_CREATED',
      entityType: 'issued_certificate',
      entityId: newId,
      after: { parentCertId: id, newCertNumber, reissueCount: nextCount, reason },
      ipAddress: req.ip,
    });
    res.status(201).json({ id: newId, certificateNumber: newCertNumber, verificationCode: newVerCode, reissueCount: nextCount });
  }
);

// Preview or Download genuine Certificate PDF (strict tenant + parent/student ownership checks!)
departmentalOperationsRouter.get(
  '/secretary/certificates/:id/pdf',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const isInline = req.query.inline === '1';

    const cert = (await db
      .prepare(
        `SELECT ic.*, st.full_name AS student_name, st.student_reg_no, st.user_id AS student_user_id, st.parent_id,
                c.name AS class_name, ay.name AS academic_year_name, u.full_name AS staff_name
         FROM issued_certificates ic
         LEFT JOIN students st ON st.id = ic.student_id
         LEFT JOIN classes c ON c.id = st.class_id
         LEFT JOIN academic_years ay ON ay.id = ic.academic_year_id
         LEFT JOIN users u ON u.id = ic.staff_user_id
         WHERE ic.id = ? AND ic.school_id = ?`
      )
      .get(id, sid)) as Record<string, unknown> | undefined;

    if (!cert) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }

    const isStaffManager =
      hasPermission(req.user!, 'secretary:manage') ||
      hasPermission(req.user!, 'secretary:view') ||
      hasPermission(req.user!, 'academics:manage');

    if (!isStaffManager) {
      if (!['ISSUED', 'REVOKED'].includes(String(cert.workflow_status || 'ISSUED'))) {
        res.status(403).json({ error: 'Draft certificates cannot be viewed by parents or students.' });
        return;
      }
      if (req.user!.role === 'student' && Number(cert.student_user_id) !== req.user!.id) {
        res.status(403).json({ error: 'Access denied to another student certificate.' });
        return;
      }
      if (req.user!.role === 'parent') {
        const own = await db
          .prepare(`SELECT id FROM parents WHERE id = ? AND user_id = ? AND school_id = ?`)
          .get(Number(cert.parent_id || 0), req.user!.id, sid);
        if (!own) {
          res.status(403).json({ error: 'Access denied to certificate belonging to another family.' });
          return;
        }
      }
    }

    const brand = await loadSchoolBrandingBuffers(sid);
    const variantRaw = String(cert.template_key || 'STANDARD').toUpperCase();
    const variant: CertificateDesignVariant =
      variantRaw === 'GOLD_HONOUR_ROLL' || variantRaw === 'SILVER_HONOUR_ROLL' || variantRaw === 'CLASS_HONOUR_ROLL'
        ? variantRaw
        : 'STANDARD';
    const recipientName = String(cert.student_name_snapshot || cert.student_name || cert.staff_name || 'Official Holder');
    const regNo = String(cert.registration_no_snapshot || cert.student_reg_no || '');
    const classLabel = String(cert.class_label || cert.class_name || '');
    const periodLabel = String(cert.academic_period_label || cert.academic_year_name || '');
    const bodyText = String(cert.body_text || '').trim() || buildDefaultCertificateBody(String(cert.certificate_type), recipientName, regNo, classLabel, brand.schoolName, periodLabel);

    const wf = String(cert.workflow_status || 'ISSUED');
    const statusNorm =
      String(cert.status) === 'REVOKED' || wf === 'REVOKED'
        ? 'REVOKED'
        : wf === 'DRAFT'
          ? 'DRAFT'
          : wf === 'PENDING_APPROVAL'
            ? 'PENDING_APPROVAL'
            : wf === 'APPROVED'
              ? 'APPROVED'
              : 'ISSUED';

    const pdf = await generateOfficialCertificatePdf({
      variant,
      schoolName: brand.schoolName,
      schoolMotto: brand.schoolMotto,
      schoolAddress: brand.schoolAddress,
      schoolContact: brand.schoolContact,
      logoBuffer: brand.logoBuffer,
      stampBuffer: brand.stampBuffer,
      title: String(cert.title),
      certificateType: String(cert.certificate_type),
      certificateNumber: String(cert.certificate_number),
      verificationCode: String(cert.verification_code),
      recipientName,
      registrationNo: regNo,
      classLabel,
      academicPeriod: periodLabel,
      bodyText,
      issuedDate: String(cert.issued_date || new Date().toISOString().slice(0, 10)),
      signatoryName: String(cert.signatory_name || 'Authorized Official'),
      signatoryTitle: String(cert.signatory_title || 'Principal / Vice Principal'),
      status: statusNorm,
      revokedReason: String(cert.revoked_reason || ''),
      reissueCount: Number(cert.reissue_count || 0),
    });

    const safeName = `${String(cert.certificate_number).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${isInline ? 'inline' : 'attachment'}; filename="${safeName}"`);
    res.setHeader('Content-Length', String(pdf.length));
    res.send(pdf);
  }
);

departmentalOperationsRouter.patch(
  '/secretary/certificates/:id/revoke',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const { status, reason } = req.body ?? {};
    const nextStatus = status === 'VALID' ? 'VALID' : 'REVOKED';
    const nextWf = nextStatus === 'VALID' ? 'ISSUED' : 'REVOKED';
    await db
      .prepare(`UPDATE issued_certificates SET status = ?, workflow_status = ?, revoked_reason = ?, updated_at = datetime('now') WHERE id = ? AND school_id = ?`)
      .run(nextStatus, nextWf, nextStatus === 'REVOKED' ? String(reason || 'Revoked by school secretariat').trim() : '', id, sid);

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'issued_certificate',
      entityId: id,
      action: `CERTIFICATE_${nextStatus}`,
      details: { reason: reason || '' },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status: nextStatus, workflowStatus: nextWf });
  }
);

// Public Certificate / Attestation Authenticity Lookup (minimum necessary info only!)
departmentalOperationsRouter.get('/public/verify-certificate/:code', async (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const row = await db
    .prepare(
      `SELECT ic.certificate_number, ic.verification_code, ic.certificate_type, ic.title,
              ic.issued_date, ic.expires_at, ic.status, ic.workflow_status, ic.revoked_reason,
              ic.student_name_snapshot, ic.school_name_snapshot, ic.academic_period_label,
              sc.name AS school_name, sc.slug AS school_slug,
              st.full_name AS student_name,
              u.full_name AS staff_name,
              ay.name AS academic_year_name
       FROM issued_certificates ic
       JOIN schools sc ON sc.id = ic.school_id
       LEFT JOIN students st ON st.id = ic.student_id
       LEFT JOIN users u ON u.id = ic.staff_user_id
       LEFT JOIN academic_years ay ON ay.id = ic.academic_year_id
       WHERE (UPPER(ic.verification_code) = ? OR UPPER(ic.certificate_number) = ?)
         AND COALESCE(ic.workflow_status, 'ISSUED') IN ('ISSUED', 'REVOKED')`
    )
    .get<Record<string, unknown>>(code, code);

  if (!row) {
    res.status(404).json({
      verified: false,
      status: 'NOT_FOUND',
      error: 'Certificate verification code not found in official school registry.',
    });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const expiresAt = String(row.expires_at || '').trim();
  const isExpired = expiresAt !== '' && expiresAt < today;
  const resolvedStatus =
    row.status === 'REVOKED' || row.workflow_status === 'REVOKED'
      ? 'REVOKED'
      : isExpired
        ? 'EXPIRED'
        : 'VALID';

  res.json({
    verified: resolvedStatus === 'VALID',
    status: resolvedStatus,
    certificate: {
      certificate_number: row.certificate_number,
      verification_code: row.verification_code,
      certificate_type: row.certificate_type,
      title: row.title,
      issued_date: row.issued_date,
      expires_at: expiresAt || null,
      status: resolvedStatus,
      revoked_reason: resolvedStatus === 'REVOKED' ? row.revoked_reason : null,
      school_name: row.school_name_snapshot || row.school_name,
      school_slug: row.school_slug,
      recipient_name: row.student_name_snapshot || row.student_name || row.staff_name || 'Official Holder',
      academic_year_name: row.academic_period_label || row.academic_year_name || null,
    },
  });
});

// ============================================================================
// 6. EXECUTIVE TASKS, MANAGEMENT MEETINGS, WELFARE, LIFECYCLE & PARENT MEETINGS
// ============================================================================

departmentalOperationsRouter.get(
  '/executive/tasks',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const canSeeAll = hasPermission(req.user!, 'tasks:manage') || hasPermission(req.user!, 'dashboard:view');
    const rows = canSeeAll
      ? await db
          .prepare(
            `SELECT et.*, au.full_name AS assigned_to_name, cu.full_name AS created_by_name, d.name_en AS department_name
             FROM executive_tasks et
             LEFT JOIN users au ON au.id = et.assigned_to_user_id
             LEFT JOIN users cu ON cu.id = et.created_by
             LEFT JOIN departments d ON d.id = et.department_id
             WHERE et.school_id = ?
             ORDER BY CASE WHEN et.status = 'OPEN' THEN 0 ELSE 1 END, et.created_at DESC`
          )
          .all(sid)
      : await db
          .prepare(
            `SELECT et.*, au.full_name AS assigned_to_name, cu.full_name AS created_by_name, d.name_en AS department_name
             FROM executive_tasks et
             LEFT JOIN users au ON au.id = et.assigned_to_user_id
             LEFT JOIN users cu ON cu.id = et.created_by
             LEFT JOIN departments d ON d.id = et.department_id
             WHERE et.school_id = ? AND (et.assigned_to_user_id = ? OR et.created_by = ?)
             ORDER BY et.created_at DESC`
          )
          .all(sid, req.user!.id, req.user!.id);

    res.json({ tasks: rows });
  }
);

departmentalOperationsRouter.post(
  '/executive/tasks',
  authenticate,
  requireSchoolContext,
  requirePermission('tasks:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { title, description, priority, dueDate, assignedToUserId, departmentId } = req.body ?? {};
    if (!title) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const assignedId = assignedToUserId ? Number(assignedToUserId) : null;
    if (assignedId !== null) {
      const targetUser = await db
        .prepare(`SELECT id FROM users WHERE id = ? AND school_id = ? AND is_active = 1`)
        .get(assignedId, sid);
      if (!targetUser) {
        res.status(400).json({ error: 'Assigned staff member does not belong to this school tenant.' });
        return;
      }
    }
    const deptId = departmentId ? Number(departmentId) : null;
    if (deptId !== null) {
      const targetDept = await db
        .prepare(`SELECT id FROM departments WHERE id = ? AND school_id = ?`)
        .get(deptId, sid);
      if (!targetDept) {
        res.status(400).json({ error: 'Selected department does not belong to this school tenant.' });
        return;
      }
    }
    const ins = await db
      .prepare(
        `INSERT INTO executive_tasks (
          school_id, title, description, priority, due_date, assigned_to_user_id, department_id, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
      )
      .run(
        sid,
        String(title).trim(),
        String(description || '').trim(),
        String(priority || 'MEDIUM').toUpperCase(),
        String(dueDate || '').slice(0, 10),
        assignedId,
        deptId,
        req.user!.id
      );
    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'tasks',
      action: 'EXECUTIVE_TASK_CREATED',
      entityType: 'executive_task',
      entityId: Number(ins.lastInsertRowid),
      after: { title: String(title).trim(), assignedToUserId: assignedId, departmentId: deptId },
      ipAddress: req.ip,
    });
    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  }
);

departmentalOperationsRouter.patch(
  '/executive/tasks/:id',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const task = (await db
      .prepare(`SELECT id, assigned_to_user_id, created_by FROM executive_tasks WHERE id = ? AND school_id = ?`)
      .get(id, sid)) as { id: number; assigned_to_user_id: number | null; created_by: number | null } | undefined;

    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (!hasPermission(req.user!, 'tasks:manage') && task.assigned_to_user_id !== req.user!.id) {
      res.status(403).json({ error: 'Insufficient permissions to update this task.' });
      return;
    }

    const nextStatus = String(req.body?.status || 'COMPLETED').toUpperCase();
    await db
      .prepare(
        `UPDATE executive_tasks SET
           status = ?,
           completed_at = CASE WHEN ? = 'COMPLETED' THEN datetime('now') ELSE NULL END
         WHERE id = ? AND school_id = ?`
      )
      .run(nextStatus, nextStatus, id, sid);
    res.json({ ok: true, status: nextStatus });
  }
);

departmentalOperationsRouter.get(
  '/executive/meetings',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['tasks:manage', 'secretary:view', 'dashboard:view']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const meetings = await db
      .prepare(
        `SELECT mm.*, u.full_name AS created_by_name
         FROM management_meetings mm
         LEFT JOIN users u ON u.id = mm.created_by
         WHERE mm.school_id = ?
         ORDER BY mm.meeting_date DESC, mm.id DESC`
      )
      .all(sid);
    res.json({ meetings });
  }
);

departmentalOperationsRouter.post(
  '/executive/meetings',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['tasks:manage', 'secretary:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { title, meetingType, meetingDate, location, agenda, minutesSummary, attendees } = req.body ?? {};
    if (!title || !meetingDate) {
      res.status(400).json({ error: 'Meeting title and date are required.' });
      return;
    }
    const ins = await db
      .prepare(
        `INSERT INTO management_meetings (
          school_id, title, meeting_type, meeting_date, location, agenda, minutes_summary, attendees_json, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED', ?)`
      )
      .run(
        sid,
        String(title).trim(),
        String(meetingType || 'EXECUTIVE').toUpperCase(),
        String(meetingDate).slice(0, 10),
        String(location || '').trim(),
        String(agenda || '').trim(),
        String(minutesSummary || '').trim(),
        JSON.stringify(Array.isArray(attendees) ? attendees : []),
        req.user!.id
      );
    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  }
);

departmentalOperationsRouter.patch(
  '/executive/meetings/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['tasks:manage', 'secretary:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const { status, minutesSummary } = req.body ?? {};
    await db
      .prepare(
        `UPDATE management_meetings SET
           status = COALESCE(NULLIF(?, ''), status),
           minutes_summary = COALESCE(NULLIF(?, ''), minutes_summary)
         WHERE id = ? AND school_id = ?`
      )
      .run(String(status || '').toUpperCase(), String(minutesSummary || '').trim(), id, sid);
    res.json({ ok: true });
  }
);

departmentalOperationsRouter.get(
  '/welfare/records',
  authenticate,
  requireSchoolContext,
  requirePermission('welfare:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'welfare_enabled'))) {
      res.status(403).json({ error: 'Student Welfare module is disabled for this school.' });
      return;
    }
    const records = await db
      .prepare(
        `SELECT wr.*, st.full_name AS student_name, st.student_reg_no, c.name AS class_name, u.full_name AS recorded_by_name
         FROM student_welfare_records wr
         JOIN students st ON st.id = wr.student_id
         LEFT JOIN classes c ON c.id = st.class_id
         LEFT JOIN users u ON u.id = wr.recorded_by
         WHERE wr.school_id = ?
         ORDER BY wr.record_date DESC, wr.id DESC`
      )
      .all(sid);
    res.json({ welfareRecords: records });
  }
);

departmentalOperationsRouter.post(
  '/welfare/records',
  authenticate,
  requireSchoolContext,
  requirePermission('welfare:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertSchoolModuleFlag(sid, 'welfare_enabled'))) {
      res.status(403).json({ error: 'Student Welfare module is disabled for this school.' });
      return;
    }
    const { studentId, recordDate, category, isConfidential, summary, interventionPlan, followUpDate } = req.body ?? {};
    if (!studentId || !summary) {
      res.status(400).json({ error: 'Student and welfare summary are required.' });
      return;
    }
    const ownedStudent = await db
      .prepare(`SELECT id FROM students WHERE id = ? AND school_id = ?`)
      .get(Number(studentId), sid);
    if (!ownedStudent) {
      res.status(404).json({ error: 'Student record not found in this school tenant.' });
      return;
    }
    const ins = await db
      .prepare(
        `INSERT INTO student_welfare_records (
          school_id, student_id, record_date, category, is_confidential, summary, intervention_plan, follow_up_date, status, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
      )
      .run(
        sid,
        Number(studentId),
        String(recordDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(category || 'COUNSELING').toUpperCase(),
        isConfidential === false ? 0 : 1,
        String(summary).trim(),
        String(interventionPlan || '').trim(),
        String(followUpDate || '').slice(0, 10),
        req.user!.id
      );

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'welfare',
      action: 'WELFARE_RECORD_CREATED',
      entityType: 'student_welfare_record',
      entityId: Number(ins.lastInsertRowid),
      after: { studentId: Number(studentId), category },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  }
);

departmentalOperationsRouter.patch(
  '/welfare/records/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('welfare:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const { status, interventionPlan } = req.body ?? {};
    await db
      .prepare(
        `UPDATE student_welfare_records SET
           status = COALESCE(NULLIF(?, ''), status),
           intervention_plan = COALESCE(NULLIF(?, ''), intervention_plan)
         WHERE id = ? AND school_id = ?`
      )
      .run(String(status || '').toUpperCase(), String(interventionPlan || '').trim(), id, sid);
    res.json({ ok: true });
  }
);

departmentalOperationsRouter.get(
  '/students/:id/lifecycle',
  authenticate,
  requireSchoolContext,
  requirePermission('students:view'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const studentId = Number(req.params.id);
    const events = await db
      .prepare(
        `SELECT sle.*, fc.name AS from_class_name, tc.name AS to_class_name, ay.name AS academic_year_name,
                u.full_name AS recorded_by_name
         FROM student_lifecycle_events sle
         LEFT JOIN classes fc ON fc.id = sle.from_class_id
         LEFT JOIN classes tc ON tc.id = sle.to_class_id
         LEFT JOIN academic_years ay ON ay.id = sle.academic_year_id
         LEFT JOIN users u ON u.id = sle.recorded_by
         WHERE sle.school_id = ? AND sle.student_id = ?
         ORDER BY sle.effective_date DESC, sle.id DESC`
      )
      .all(sid, studentId);
    res.json({ events });
  }
);

departmentalOperationsRouter.post(
  '/students/:id/lifecycle',
  authenticate,
  requireSchoolContext,
  requirePermission('students:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const studentId = Number(req.params.id);
    const { eventType, toClassId, academicYearId, effectiveDate, reason, documentRef } = req.body ?? {};
    const evt = String(eventType || '').toUpperCase();
    const VALID_EVENTS = new Set([
      'PROMOTED',
      'REPEATED',
      'TRANSFERRED',
      'GRADUATED',
      'SUSPENDED',
      'REINSTATED',
      'WITHDRAWN',
      'ALUMNI',
    ]);
    if (!VALID_EVENTS.has(evt)) {
      res.status(400).json({ error: 'Invalid student lifecycle eventType.' });
      return;
    }

    const student = (await db
      .prepare(`SELECT id, class_id, academic_year_id, status FROM students WHERE id = ? AND school_id = ?`)
      .get(studentId, sid)) as
      | { id: number; class_id: number | null; academic_year_id: number | null; status: string }
      | undefined;
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const statusByEvent: Record<string, string> = {
      PROMOTED: 'ACTIVE',
      REPEATED: 'ACTIVE',
      REINSTATED: 'ACTIVE',
      TRANSFERRED: 'TRANSFERRED',
      GRADUATED: 'GRADUATED',
      SUSPENDED: 'SUSPENDED',
      WITHDRAWN: 'WITHDRAWN',
      ALUMNI: 'ALUMNI',
    };

    const nextStudentStatus = statusByEvent[evt] || student.status;
    const nextClassId = toClassId ? Number(toClassId) : student.class_id;
    const nextYearId = academicYearId ? Number(academicYearId) : student.academic_year_id;
    const effDate = String(effectiveDate || new Date().toISOString().slice(0, 10)).slice(0, 10);

    const eventId = await db.transaction(async () => {
      const ins = await db
        .prepare(
          `INSERT INTO student_lifecycle_events (
            school_id, student_id, event_type, from_class_id, to_class_id, academic_year_id,
            effective_date, reason, document_ref, recorded_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          sid,
          studentId,
          evt,
          student.class_id,
          toClassId ? Number(toClassId) : null,
          nextYearId,
          effDate,
          String(reason || '').trim(),
          String(documentRef || '').trim(),
          req.user!.id
        );

      await db
        .prepare(`UPDATE students SET status = ?, class_id = ?, academic_year_id = ? WHERE id = ? AND school_id = ?`)
        .run(nextStudentStatus, nextClassId, nextYearId, studentId, sid);

      if (nextYearId && nextClassId && ['PROMOTED', 'REPEATED', 'TRANSFERRED', 'GRADUATED'].includes(evt)) {
        await db
          .prepare(
            `INSERT INTO academic_history (
              school_id, student_id, academic_year_id, from_class_id, to_class_id, action, notes, recorded_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(sid, studentId, nextYearId, student.class_id, nextClassId, evt, String(reason || '').trim(), req.user!.id);
      }

      return Number(ins.lastInsertRowid);
    });

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'students',
      action: `STUDENT_LIFECYCLE_${evt}`,
      entityType: 'student',
      entityId: studentId,
      before: { status: student.status, classId: student.class_id },
      after: { status: nextStudentStatus, classId: nextClassId, eventId },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: eventId, studentStatus: nextStudentStatus });
  }
);

departmentalOperationsRouter.get(
  '/parent-meetings',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:view', 'secretary:manage', 'discipline:view', 'marks:enter'], 'parent'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (req.user!.role === 'parent') {
      const parent = await db
        .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ?`)
        .get<{ id: number }>(sid, req.user!.id);
      if (!parent) {
        res.json({ meetings: [] });
        return;
      }
      const rows = await db
        .prepare(
          `SELECT pmr.*, st.full_name AS student_name, u.full_name AS staff_name
           FROM parent_meeting_requests pmr
           LEFT JOIN students st ON st.id = pmr.student_id
           LEFT JOIN users u ON u.id = pmr.target_staff_user_id
           WHERE pmr.school_id = ? AND pmr.parent_id = ?
           ORDER BY pmr.created_at DESC`
        )
        .all(sid, parent.id);
      res.json({ meetings: rows });
      return;
    }

    const rows = await db
      .prepare(
        `SELECT pmr.*, p.full_name AS parent_name, p.phone AS parent_phone,
                st.full_name AS student_name, u.full_name AS staff_name
         FROM parent_meeting_requests pmr
         JOIN parents p ON p.id = pmr.parent_id
         LEFT JOIN students st ON st.id = pmr.student_id
         LEFT JOIN users u ON u.id = pmr.target_staff_user_id
         WHERE pmr.school_id = ?
         ORDER BY CASE WHEN pmr.status = 'REQUESTED' THEN 0 ELSE 1 END, pmr.preferred_date ASC`
      )
      .all(sid);
    res.json({ meetings: rows });
  }
);

departmentalOperationsRouter.post(
  '/parent-meetings',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'discipline:manage'], 'parent'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { studentId, targetStaffUserId, preferredDate, preferredTime, subject, notes, parentId } = req.body ?? {};
    if (!preferredDate || !subject) {
      res.status(400).json({ error: 'Preferred date and meeting subject are required.' });
      return;
    }

    let resolvedParentId = parentId ? Number(parentId) : null;
    if (req.user!.role === 'parent') {
      const p = await db
        .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ?`)
        .get<{ id: number }>(sid, req.user!.id);
      if (!p) {
        res.status(404).json({ error: 'Parent profile not found.' });
        return;
      }
      resolvedParentId = p.id;
    }
    if (!resolvedParentId) {
      res.status(400).json({ error: 'parentId is required.' });
      return;
    }

    const ins = await db
      .prepare(
        `INSERT INTO parent_meeting_requests (
          school_id, parent_id, student_id, target_staff_user_id, preferred_date, preferred_time, subject, notes, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED')`
      )
      .run(
        sid,
        resolvedParentId,
        studentId ? Number(studentId) : null,
        targetStaffUserId ? Number(targetStaffUserId) : null,
        String(preferredDate).slice(0, 10),
        String(preferredTime || '09:00').slice(0, 10),
        String(subject).trim(),
        String(notes || '').trim()
      );
    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  }
);

departmentalOperationsRouter.patch(
  '/parent-meetings/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'discipline:manage', 'marks:enter']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const { status, staffResponse } = req.body ?? {};
    const nextStatus = String(status || 'CONFIRMED').toUpperCase();
    if (!['CONFIRMED', 'RESCHEDULED', 'COMPLETED', 'DECLINED'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid meeting status.' });
      return;
    }
    await db
      .prepare(
        `UPDATE parent_meeting_requests SET
           status = ?,
           staff_response = ?,
           updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(nextStatus, String(staffResponse || '').trim(), id, sid);
    res.json({ ok: true, status: nextStatus });
  }
);

departmentalOperationsRouter.get(
  '/reports/executive-summary',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['dashboard:view', 'reports:view']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const studentCount = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM students WHERE school_id = ? AND status = 'ACTIVE'`)
      .get<{ cnt: number }>(sid);
    const staffCount = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE school_id = ? AND is_active = 1 AND role NOT IN ('parent', 'student', 'platform_super_admin')`)
      .get<{ cnt: number }>(sid);
    const pendingAdmissions = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM admissions WHERE school_id = ? AND status IN ('SUBMITTED', 'UNDER_REVIEW')`)
      .get<{ cnt: number }>(sid);

    let finance: Record<string, unknown> | null = null;
    if (hasPermission(req.user!, 'finance:view')) {
      const inv = await db
        .prepare(
          `SELECT COALESCE(SUM(total_amount), 0) AS billed,
                  COALESCE(SUM(confirmed_paid), 0) AS collected,
                  COALESCE(SUM(CASE WHEN total_amount > confirmed_paid THEN total_amount - confirmed_paid ELSE 0 END), 0) AS outstanding
           FROM student_invoices WHERE school_id = ? AND status != 'CANCELLED'`
        )
        .get<{ billed: number; collected: number; outstanding: number }>(sid);
      const exp = await db
        .prepare(`SELECT COALESCE(SUM(amount), 0) AS total_expenses FROM school_expenses WHERE school_id = ? AND status != 'VOID'`)
        .get<{ total_expenses: number }>(sid);
      const pendingMoMo = await db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM payment_submissions
           WHERE school_id = ? AND status IN ('PENDING_ADMINISTRATOR_VERIFICATION', 'ADDITIONAL_EVIDENCE_REQUIRED', 'FLAGGED_INVESTIGATION')`
        )
        .get<{ cnt: number }>(sid);
      finance = {
        billed: Number(inv?.billed ?? 0),
        collected: Number(inv?.collected ?? 0),
        outstanding: Number(inv?.outstanding ?? 0),
        expenses: Number(exp?.total_expenses ?? 0),
        pendingMoMoCount: Number(pendingMoMo?.cnt ?? 0),
      };
    }

    let inventory: Record<string, unknown> | null = null;
    if (hasPermission(req.user!, 'inventory:view')) {
      const lowStock = await db
        .prepare(`SELECT COUNT(*) AS cnt FROM inventory_items WHERE school_id = ? AND quantity_on_hand <= reorder_level`)
        .get<{ cnt: number }>(sid);
      const pendingPR = await db
        .prepare(`SELECT COUNT(*) AS cnt FROM purchase_requests WHERE school_id = ? AND status = 'PENDING'`)
        .get<{ cnt: number }>(sid);
      inventory = {
        lowStockCount: Number(lowStock?.cnt ?? 0),
        pendingPurchaseRequests: Number(pendingPR?.cnt ?? 0),
      };
    }

    let security: Record<string, unknown> | null = null;
    if (hasPermission(req.user!, 'security:view')) {
      const onsite = await db
        .prepare(`SELECT COUNT(*) AS cnt FROM security_visitors WHERE school_id = ? AND status = 'CHECKED_IN'`)
        .get<{ cnt: number }>(sid);
      const openIncidents = await db
        .prepare(`SELECT COUNT(*) AS cnt FROM security_incidents WHERE school_id = ? AND status = 'OPEN'`)
        .get<{ cnt: number }>(sid);
      security = {
        visitorsOnsite: Number(onsite?.cnt ?? 0),
        openIncidents: Number(openIncidents?.cnt ?? 0),
      };
    }

    const pendingApprovals = hasPermission(req.user!, 'approvals:manage')
      ? await db
          .prepare(`SELECT COUNT(*) AS cnt FROM approval_requests WHERE school_id = ? AND status = 'PENDING'`)
          .get<{ cnt: number }>(sid)
      : null;

    res.json({
      activeStudents: Number(studentCount?.cnt ?? 0),
      activeStaff: Number(staffCount?.cnt ?? 0),
      pendingAdmissions: Number(pendingAdmissions?.cnt ?? 0),
      pendingApprovals: pendingApprovals ? Number(pendingApprovals.cnt ?? 0) : null,
      finance,
      inventory,
      security,
    });
  }
);
