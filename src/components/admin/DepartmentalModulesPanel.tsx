import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  Eye,
  FileCheck2,
  HeartHandshake,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import { formatMoney, Lang } from '../../i18n';
import type {
  AcademicClass,
  ApprovalRequestRecord,
  CorrespondenceRecord,
  Department,
  EnterpriseAuditLog,
  ExecutiveTaskRecord,
  InventoryItem,
  InventoryMovement,
  InventorySupplier,
  IssuedCertificateRecord,
  ManagementMeetingRecord,
  ParentMeetingRequestRecord,
  PurchaseRequestRecord,
  SchoolExpenseRecord,
  SecurityIncidentRecord,
  SecurityPatrolRecord,
  SecurityVisitorRecord,
  StaffPayrollRecord,
  Student,
  StudentLifecycleEventRecord,
  StudentPickupRecord,
  StudentWelfareRecord,
  User,
} from '../../types';

interface ViewProps {
  user: User;
  currency?: string;
  lang: Lang;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

function hasPerm(user: User, key: string): boolean {
  if (user.role === 'platform_super_admin') return true;
  return Boolean(user.permissions?.includes('*') || user.permissions?.includes(key));
}

// ============================================================================
// 1. BURSAR EXPENSES CASHBOOK & FINANCIAL SUMMARY
// ============================================================================

export function ExpensesCashbookView({ user, currency = 'XAF', onSuccess, onError }: ViewProps) {
  const [expenses, setExpenses] = useState<SchoolExpenseRecord[]>([]);
  const [summary, setSummary] = useState<{
    totals: {
      totalBilled: number;
      totalCollected: number;
      totalOutstanding: number;
      totalExpenses: number;
      netCashflow: number;
      paidPayrollTotal: number | null;
    };
    expensesByCategory: Array<{ category: string; total_amount: number; entry_count: number }>;
    topDebtors: Array<{ student_id: number; student_name: string; student_reg_no: string; class_name: string; balance_due: number }>;
  } | null>(null);

  const [form, setForm] = useState({
    category: 'SUPPLIES',
    title: '',
    amount: '',
    paymentMethod: 'CASH',
    payeeName: '',
    expenseDate: new Date().toISOString().slice(0, 10),
    receiptRef: '',
    description: '',
  });

  const canManage = hasPerm(user, 'expenses:manage');

  async function load() {
    try {
      const [expRes, sumRes] = await Promise.all([
        apiJson<{ expenses: SchoolExpenseRecord[] }>('/api/finance/expenses'),
        apiJson<{
          totals: {
            totalBilled: number;
            totalCollected: number;
            totalOutstanding: number;
            totalExpenses: number;
            netCashflow: number;
            paidPayrollTotal: number | null;
          };
          expensesByCategory: Array<{ category: string; total_amount: number; entry_count: number }>;
          topDebtors: Array<{ student_id: number; student_name: string; student_reg_no: string; class_name: string; balance_due: number }>;
        }>('/api/finance/summary-reports'),
      ]);
      setExpenses(expRes.expenses || []);
      setSummary(sumRes);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [user.school_id]);

  async function handleRecordExpense(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiJson<{ expenseRef: string }>('/api/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      });
      onSuccess(`Expense recorded (${res.expenseRef}).`);
      setForm({
        category: 'SUPPLIES',
        title: '',
        amount: '',
        paymentMethod: 'CASH',
        payeeName: '',
        expenseDate: new Date().toISOString().slice(0, 10),
        receiptRef: '',
        description: '',
      });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-medium text-slate-500">Fee Collections</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatMoney(summary.totals.totalCollected, currency)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-medium text-slate-500">Total Recorded Expenses</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
              {formatMoney(summary.totals.totalExpenses, currency)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-medium text-slate-500">Net Cashflow</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatMoney(summary.totals.netCashflow, currency)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-medium text-slate-500">Outstanding Receivables</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {formatMoney(summary.totals.totalOutstanding, currency)}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {canManage && (
          <form
            onSubmit={handleRecordExpense}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Wallet className="h-4 w-4 text-blue-600" />
              Record Cashbook Expenditure
            </h3>
            <input
              required
              placeholder="Expense Title *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="SUPPLIES">Supplies</option>
                <option value="UTILITIES">Utilities & Power</option>
                <option value="MAINTENANCE">Maintenance & Repairs</option>
                <option value="PROCUREMENT">Procurement</option>
                <option value="EVENTS">Academic / Campus Events</option>
                <option value="ALLOWANCES">Staff Allowances</option>
                <option value="OTHER">Other</option>
              </select>
              <input
                required
                type="number"
                min="1"
                step="any"
                placeholder={`Amount (${currency}) *`}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="CASH">Cash</option>
                <option value="MTN_MOMO">MTN MoMo</option>
                <option value="ORANGE_MONEY">Orange Money</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
              </select>
              <input
                type="date"
                value={form.expenseDate}
                onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <input
              placeholder="Payee / Vendor Name"
              value={form.payeeName}
              onChange={(e) => setForm({ ...form, payeeName: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              placeholder="Receipt / Voucher Ref"
              value={form.receiptRef}
              onChange={(e) => setForm({ ...form, receiptRef: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              className="w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Save Expense Entry
            </button>
          </form>
        )}

        <div className={canManage ? 'lg:col-span-8' : 'lg:col-span-12'}>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <tr>
                  <th className="px-4 py-3">Ref & Date</th>
                  <th className="px-4 py-3">Item & Payee</th>
                  <th className="px-4 py-3">Category / Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      No cashbook expenses recorded yet.
                    </td>
                  </tr>
                ) : (
                  expenses.map((ex) => (
                    <tr key={ex.id}>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">{ex.expense_ref}</div>
                        <div className="text-slate-500">{ex.expense_date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{ex.title}</div>
                        <div className="text-xs text-slate-500">
                          {ex.payee_name || 'School Expense'} {ex.receipt_ref ? `· Voucher: ${ex.receipt_ref}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="rounded border border-slate-200 px-1.5 py-0.5 font-medium dark:border-slate-700">
                          {ex.category}
                        </span>
                        <div className="mt-1 text-slate-500">{ex.payment_method}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {formatMoney(ex.amount, ex.currency || currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {summary && summary.topDebtors.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Top Outstanding Fee Balances</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {summary.topDebtors.slice(0, 9).map((d) => (
              <div
                key={d.student_id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
              >
                <div>
                  <div className="font-medium text-slate-900 dark:text-white">{d.student_name}</div>
                  <div className="text-slate-500">
                    {d.student_reg_no} · {d.class_name || 'Unassigned'}
                  </div>
                </div>
                <div className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {formatMoney(d.balance_due, currency)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. RESTRICTED HR & PAYROLL VIEW
// ============================================================================

export function HrPayrollView({ user, currency = 'XAF', onSuccess, onError }: ViewProps) {
  const [payPeriod, setPayPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [records, setRecords] = useState<StaffPayrollRecord[]>([]);
  const [busy, setBusy] = useState(false);

  const canManage = hasPerm(user, 'payroll:manage');

  async function load(period = payPeriod) {
    try {
      const res = await apiJson<{ payrollRecords: StaffPayrollRecord[] }>(
        `/api/hr/payroll?payPeriod=${encodeURIComponent(period)}`
      );
      setRecords(res.payrollRecords || []);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [user.school_id, payPeriod]);

  async function handleGenerateRun() {
    setBusy(true);
    try {
      const res = await apiJson<{ createdCount: number }>('/api/hr/payroll/generate', {
        method: 'POST',
        body: JSON.stringify({ payPeriod }),
      });
      onSuccess(`Generated ${res.createdCount} payroll draft record(s) for ${payPeriod}.`);
      await load(payPeriod);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdatePayroll(rec: StaffPayrollRecord, status: 'APPROVED' | 'PAID') {
    try {
      await apiJson(`/api/hr/payroll/${rec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus: status }),
      });
      onSuccess(`Payroll for ${rec.staff_name} marked ${status}.`);
      await load(payPeriod);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  const totalNet = records.reduce((acc, r) => acc + Number(r.net_pay || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <DollarSign className="h-4 w-4 text-emerald-600" />
            Restricted Staff Payroll Ledger
          </h3>
          <p className="text-xs text-slate-500">
            Total Period Net Pay: <span className="font-semibold tabular-nums">{formatMoney(totalNet, currency)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={payPeriod}
            onChange={(e) => setPayPeriod(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          {canManage && (
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateRun}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? 'Generating...' : 'Generate Pay Period'}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-3">Staff Member</th>
              <th className="px-4 py-3 text-right">Base Salary</th>
              <th className="px-4 py-3 text-right">Allowances</th>
              <th className="px-4 py-3 text-right">Deductions</th>
              <th className="px-4 py-3 text-right">Net Pay</th>
              <th className="px-4 py-3">Status</th>
              {canManage && <th className="px-4 py-3 text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {records.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No payroll records for {payPeriod}. Click &ldquo;Generate Pay Period&rdquo; to initialize from staff profiles.
                </td>
              </tr>
            ) : (
              records.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-white">{r.staff_name}</div>
                    <div className="text-xs text-slate-500">
                      {r.staff_role} {r.department_name ? `· ${r.department_name}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(r.base_salary, r.currency || currency)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-600">{formatMoney(r.allowances, r.currency || currency)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-rose-600">{formatMoney(r.deductions, r.currency || currency)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatMoney(r.net_pay, r.currency || currency)}</td>
                  <td className="px-4 py-3">
                    <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] font-medium dark:border-slate-700">
                      {r.payment_status}
                    </span>
                  </td>
                  {canManage && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {r.payment_status === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() => handleUpdatePayroll(r, 'APPROVED')}
                            className="rounded border border-blue-300 px-2 py-1 text-xs font-medium text-blue-700 dark:border-blue-800 dark:text-blue-300"
                          >
                            Approve
                          </button>
                        )}
                        {r.payment_status !== 'PAID' && (
                          <button
                            type="button"
                            onClick={() => handleUpdatePayroll(r, 'PAID')}
                            className="rounded border border-emerald-300 px-2 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:text-emerald-300"
                          >
                            Mark Paid
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 3. INVENTORY, SUPPLIERS & PROCUREMENT
// ============================================================================

export function InventoryProcurementView({ user, currency = 'XAF', onSuccess, onError }: ViewProps) {
  const [suppliers, setSuppliers] = useState<InventorySupplier[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [requests, setRequests] = useState<PurchaseRequestRecord[]>([]);

  const [itemForm, setItemForm] = useState({ name: '', category: 'CONSUMABLE', unit: 'PCS', quantityOnHand: '10', reorderLevel: '5', unitCost: '0', location: '' });
  const [moveForm, setMoveForm] = useState({ itemId: '', movementType: 'STOCK_OUT', quantity: '1', referenceNote: '' });
  const [prForm, setPrForm] = useState({ title: '', estimatedTotal: '', justification: '' });

  const canManage = hasPerm(user, 'inventory:manage');
  const canApprove = hasPerm(user, 'procurement:approve');

  async function load() {
    try {
      const res = await apiJson<{
        suppliers: InventorySupplier[];
        items: InventoryItem[];
        movements: InventoryMovement[];
        purchaseRequests: PurchaseRequestRecord[];
      }>('/api/inventory/overview');
      setSuppliers(res.suppliers || []);
      setItems(res.items || []);
      setMovements(res.movements || []);
      setRequests(res.purchaseRequests || []);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [user.school_id]);

  async function handleCreateItem(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/inventory/items', {
        method: 'POST',
        body: JSON.stringify({
          ...itemForm,
          quantityOnHand: Number(itemForm.quantityOnHand || 0),
          reorderLevel: Number(itemForm.reorderLevel || 5),
          unitCost: Number(itemForm.unitCost || 0),
        }),
      });
      onSuccess(`Added inventory item "${itemForm.name}".`);
      setItemForm({ name: '', category: 'CONSUMABLE', unit: 'PCS', quantityOnHand: '10', reorderLevel: '5', unitCost: '0', location: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleStockMove(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          itemId: Number(moveForm.itemId),
          movementType: moveForm.movementType,
          quantity: Number(moveForm.quantity),
          referenceNote: moveForm.referenceNote,
        }),
      });
      onSuccess('Stock movement recorded.');
      setMoveForm({ itemId: '', movementType: 'STOCK_OUT', quantity: '1', referenceNote: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handlePurchaseReq(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiJson<{ requestNumber: string }>('/api/inventory/purchase-requests', {
        method: 'POST',
        body: JSON.stringify({
          title: prForm.title,
          estimatedTotal: Number(prForm.estimatedTotal || 0),
          justification: prForm.justification,
        }),
      });
      onSuccess(`Purchase request ${res.requestNumber} submitted for approval.`);
      setPrForm({ title: '', estimatedTotal: '', justification: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleReviewPR(id: number, decision: 'APPROVED' | 'REJECTED') {
    try {
      await apiJson(`/api/inventory/purchase-requests/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      onSuccess(`Purchase request marked ${decision}.`);
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <form onSubmit={handleCreateItem} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
              <Package className="h-4 w-4 text-blue-600" /> Add Stock / Asset Item
            </h3>
            <input
              required
              placeholder="Item Name *"
              value={itemForm.name}
              onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={itemForm.category}
                onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="CONSUMABLE">Consumable</option>
                <option value="LAB_EQUIPMENT">Lab</option>
                <option value="ICT_ASSET">ICT Asset</option>
                <option value="FURNITURE">Furniture</option>
                <option value="STATIONERY">Stationery</option>
              </select>
              <input
                type="number"
                min="0"
                placeholder="Qty"
                value={itemForm.quantityOnHand}
                onChange={(e) => setItemForm({ ...itemForm, quantityOnHand: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="number"
                min="0"
                placeholder="Reorder"
                value={itemForm.reorderLevel}
                onChange={(e) => setItemForm({ ...itemForm, reorderLevel: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button type="submit" className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white">
              Register Item
            </button>
          </form>

          <form onSubmit={handleStockMove} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Record Stock Movement</h3>
            <select
              required
              value={moveForm.itemId}
              onChange={(e) => setMoveForm({ ...moveForm, itemId: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Select Item *</option>
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name} (On hand: {it.quantity_on_hand} {it.unit})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={moveForm.movementType}
                onChange={(e) => setMoveForm({ ...moveForm, movementType: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="STOCK_IN">Stock In (+)</option>
                <option value="STOCK_OUT">Stock Out (-)</option>
                <option value="DAMAGE">Damage / Loss (-)</option>
                <option value="ADJUSTMENT">Exact Count (=)</option>
              </select>
              <input
                required
                type="number"
                min="1"
                value={moveForm.quantity}
                onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <input
              placeholder="Note / Issued Department"
              value={moveForm.referenceNote}
              onChange={(e) => setMoveForm({ ...moveForm, referenceNote: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-700">
              Apply Movement
            </button>
          </form>

          <form onSubmit={handlePurchaseReq} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Raise Purchase Request</h3>
            <input
              required
              placeholder="Request Title *"
              value={prForm.title}
              onChange={(e) => setPrForm({ ...prForm, title: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              min="0"
              placeholder={`Estimated Cost (${currency})`}
              value={prForm.estimatedTotal}
              onChange={(e) => setPrForm({ ...prForm, estimatedTotal: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              placeholder="Justification"
              value={prForm.justification}
              onChange={(e) => setPrForm({ ...prForm, justification: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white">
              Submit Purchase Request
            </button>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold dark:border-slate-800">
            Stock Register ({items.length}) · Suppliers ({suppliers.length})
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
              <tr>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5 text-right">On Hand</th>
                <th className="px-3 py-2.5 text-right">Alert</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((it) => {
                const low = Number(it.quantity_on_hand) <= Number(it.reorder_level);
                return (
                  <tr key={it.id}>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-white">{it.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{it.item_code}</div>
                    </td>
                    <td className="px-3 py-2.5">{it.category}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {it.quantity_on_hand} {it.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          low
                            ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                            : 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        }`}
                      >
                        {low ? 'LOW STOCK' : 'OK'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold dark:border-slate-800">
              Procurement Requests ({requests.length})
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {requests.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">No purchase requests submitted.</div>
              ) : (
                requests.map((pr) => (
                  <div key={pr.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {pr.request_number} · {pr.title}
                      </div>
                      <div className="text-slate-500">
                        {formatMoney(pr.estimated_total, pr.currency || currency)} · Requested by {pr.requested_by_name}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold dark:border-slate-700">
                        {pr.status}
                      </span>
                      {canApprove && pr.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleReviewPR(pr.id, 'APPROVED')}
                            className="rounded border border-emerald-600 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewPR(pr.id, 'REJECTED')}
                            className="rounded border border-red-400 px-2 py-0.5 text-[11px] font-medium text-red-700"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 text-xs font-semibold uppercase text-slate-500">Recent Stock Movements</div>
            <div className="space-y-1.5 text-xs">
              {movements.slice(0, 8).map((m) => (
                <div key={m.id} className="flex items-center justify-between border-b border-slate-100 pb-1 dark:border-slate-800">
                  <span>
                    <strong className="font-mono">{m.movement_type}</strong> · {m.item_name} ({m.quantity})
                  </span>
                  <span className="tabular-nums text-slate-500">
                    {m.previous_qty} → {m.new_qty}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. CAMPUS SECURITY & GATE CONTROL VIEW
// ============================================================================

export function SecurityGateView({ user, onSuccess, onError }: ViewProps) {
  const [visitors, setVisitors] = useState<SecurityVisitorRecord[]>([]);
  const [incidents, setIncidents] = useState<SecurityIncidentRecord[]>([]);
  const [patrols, setPatrols] = useState<SecurityPatrolRecord[]>([]);
  const [pickups, setPickups] = useState<StudentPickupRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);

  const [visForm, setVisForm] = useState({ visitorName: '', phone: '', purpose: '', hostStaffName: '', vehiclePlate: '', idDocumentNumber: '' });
  const [incForm, setIncForm] = useState({ location: '', category: 'ACCESS_BREACH', severity: 'MEDIUM', description: '', actionTaken: '' });
  const [patrolForm, setPatrolForm] = useState({ shiftName: 'DAY_SHIFT', checkpointName: 'Main Gate & Perimeter', status: 'ALL_CLEAR', notes: '' });
  const [pickupForm, setPickupForm] = useState({ studentId: '', guardianName: '', relationship: 'PARENT', guardianPhone: '', notes: '' });

  const canManage = hasPerm(user, 'security:manage');

  async function load() {
    try {
      const [secRes, stRes] = await Promise.all([
        apiJson<{
          visitors: SecurityVisitorRecord[];
          incidents: SecurityIncidentRecord[];
          patrols: SecurityPatrolRecord[];
          pickups: StudentPickupRecord[];
        }>('/api/security/overview'),
        apiJson<{ students: Student[] }>('/api/students').catch(() => ({ students: [] })),
      ]);
      setVisitors(secRes.visitors || []);
      setIncidents(secRes.incidents || []);
      setPatrols(secRes.patrols || []);
      setPickups(secRes.pickups || []);
      setStudents(stRes.students || []);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [user.school_id]);

  async function handleVisitorIn(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiJson<{ badgeNumber: string }>('/api/security/visitors', {
        method: 'POST',
        body: JSON.stringify(visForm),
      });
      onSuccess(`Visitor checked in with badge ${res.badgeNumber}.`);
      setVisForm({ visitorName: '', phone: '', purpose: '', hostStaffName: '', vehiclePlate: '', idDocumentNumber: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleVisitorOut(id: number) {
    try {
      await apiJson(`/api/security/visitors/${id}/checkout`, { method: 'PATCH' });
      onSuccess('Visitor checked out.');
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleIncident(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiJson<{ incidentRef: string }>('/api/security/incidents', {
        method: 'POST',
        body: JSON.stringify(incForm),
      });
      onSuccess(`Security incident ${res.incidentRef} logged.`);
      setIncForm({ location: '', category: 'ACCESS_BREACH', severity: 'MEDIUM', description: '', actionTaken: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handlePatrol(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/security/patrols', { method: 'POST', body: JSON.stringify(patrolForm) });
      onSuccess('Patrol checkpoint recorded.');
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handlePickup(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/security/pickups', {
        method: 'POST',
        body: JSON.stringify({ ...pickupForm, studentId: Number(pickupForm.studentId) }),
      });
      onSuccess('Authorized student pickup logged.');
      setPickupForm({ studentId: '', guardianName: '', relationship: 'PARENT', guardianPhone: '', notes: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form onSubmit={handleVisitorIn} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <UserCheck className="h-4 w-4 text-blue-600" /> Gate Visitor & Vehicle Check-In
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Visitor Name *"
                value={visForm.visitorName}
                onChange={(e) => setVisForm({ ...visForm, visitorName: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                placeholder="ID Card Number"
                value={visForm.idDocumentNumber}
                onChange={(e) => setVisForm({ ...visForm, idDocumentNumber: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                required
                placeholder="Purpose of Visit *"
                value={visForm.purpose}
                onChange={(e) => setVisForm({ ...visForm, purpose: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                placeholder="Vehicle Plate (optional)"
                value={visForm.vehiclePlate}
                onChange={(e) => setVisForm({ ...visForm, vehiclePlate: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button type="submit" className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white">
              Issue Gate Badge & Check In
            </button>
          </form>

          <form onSubmit={handleIncident} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldAlert className="h-4 w-4 text-rose-600" /> Report Security / Safety Incident
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <input
                placeholder="Location (e.g. Gate B)"
                value={incForm.location}
                onChange={(e) => setIncForm({ ...incForm, location: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={incForm.category}
                onChange={(e) => setIncForm({ ...incForm, category: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="ACCESS_BREACH">Access Breach</option>
                <option value="SAFETY_HAZARD">Safety Hazard</option>
                <option value="PROPERTY_LOSS">Property / Lost & Found</option>
                <option value="EMERGENCY">Medical / Emergency</option>
              </select>
              <select
                value={incForm.severity}
                onChange={(e) => setIncForm({ ...incForm, severity: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
            <input
              required
              placeholder="Incident description *"
              value={incForm.description}
              onChange={(e) => setIncForm({ ...incForm, description: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white">
              Log Incident
            </button>
          </form>

          <form onSubmit={handlePickup} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Authorized Student Pickup Verification</h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                required
                value={pickupForm.studentId}
                onChange={(e) => setPickupForm({ ...pickupForm, studentId: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Select Student *</option>
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name} ({st.student_reg_no})
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Guardian Full Name *"
                value={pickupForm.guardianName}
                onChange={(e) => setPickupForm({ ...pickupForm, guardianName: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button type="submit" className="w-full rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white">
              Verify & Release Student
            </button>
          </form>

          <form onSubmit={handlePatrol} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Log Campus Patrol Round</h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Checkpoint *"
                value={patrolForm.checkpointName}
                onChange={(e) => setPatrolForm({ ...patrolForm, checkpointName: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={patrolForm.shiftName}
                onChange={(e) => setPatrolForm({ ...patrolForm, shiftName: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="DAY_SHIFT">Day Shift</option>
                <option value="NIGHT_SHIFT">Night Shift</option>
              </select>
            </div>
            <button type="submit" className="w-full rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-700">
              Record Patrol Checkpoint
            </button>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold dark:border-slate-800">
            Visitor Log ({visitors.filter((v) => v.status === 'CHECKED_IN').length} On-Site)
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {visitors.slice(0, 15).map((v) => (
              <div key={v.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {v.visitor_name} · <span className="font-mono text-blue-600">{v.badge_number}</span>
                  </div>
                  <div className="text-slate-500">
                    {v.purpose} {v.vehicle_plate ? `· Plate: ${v.vehicle_plate}` : ''}
                  </div>
                </div>
                {v.status === 'CHECKED_IN' && canManage ? (
                  <button
                    type="button"
                    onClick={() => handleVisitorOut(v.id)}
                    className="rounded border border-slate-300 px-2 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                  >
                    Check Out
                  </button>
                ) : (
                  <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] dark:border-slate-700">
                    {v.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 text-sm font-semibold text-slate-900 dark:text-white">
              Security Incidents ({incidents.length})
            </div>
            <div className="space-y-2 text-xs">
              {incidents.slice(0, 6).map((inc) => (
                <div key={inc.id} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      {inc.incident_ref} · {inc.category}
                    </span>
                    <span className="rounded border border-rose-300 px-1.5 py-0.5 text-[10px] text-rose-700 dark:border-rose-800 dark:text-rose-300">
                      {inc.severity} · {inc.status}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{inc.description}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 text-sm font-semibold text-slate-900 dark:text-white">
              Recent Pickups ({pickups.length}) & Patrols ({patrols.length})
            </div>
            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              {pickups.slice(0, 4).map((pk) => (
                <div key={pk.id}>
                  Pickup: <strong>{pk.student_name}</strong> released to {pk.guardian_name} ({pk.relationship})
                </div>
              ))}
              {patrols.slice(0, 4).map((pt) => (
                <div key={pt.id}>
                  Patrol: <strong>{pt.checkpoint_name}</strong> ({pt.shift_name}) — {pt.status}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. SCHOOL SECRETARY, CORRESPONDENCE, CERTIFICATES & PARENT MEETINGS
// ============================================================================

export function SecretaryCertificatesView({ user, onSuccess, onError }: ViewProps) {
  const [correspondence, setCorrespondence] = useState<CorrespondenceRecord[]>([]);
  const [certificates, setCertificates] = useState<IssuedCertificateRecord[]>([]);
  const [meetings, setMeetings] = useState<ParentMeetingRequestRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);

  const [corrForm, setCorrForm] = useState({ direction: 'INCOMING', subject: '', senderOrRecipient: '', category: 'GENERAL', summary: '' });
  const [certForm, setCertForm] = useState({
    studentId: '',
    certificateType: 'ENROLLMENT_ATTESTATION',
    title: 'Official Attestation of Enrollment',
    templateKey: 'STANDARD',
    bodyText: '',
    signatoryName: '',
    signatoryTitle: 'Principal / Vice Principal',
    academicPeriodLabel: '',
    expiresAt: '',
    notes: '',
  });
  const [editingCertId, setEditingCertId] = useState<number | null>(null);
  const [busyCertId, setBusyCertId] = useState<number | null>(null);

  const canManage = hasPerm(user, 'secretary:manage') || hasPerm(user, 'academics:manage');

  async function load() {
    try {
      const [corrRes, certRes, meetRes, stRes] = await Promise.all([
        apiJson<{ correspondence: CorrespondenceRecord[] }>('/api/secretary/correspondence').catch(() => ({ correspondence: [] })),
        apiJson<{ certificates: IssuedCertificateRecord[] }>('/api/secretary/certificates').catch(() => ({ certificates: [] })),
        apiJson<{ meetings: ParentMeetingRequestRecord[] }>('/api/parent-meetings').catch(() => ({ meetings: [] })),
        apiJson<{ students: Student[] }>('/api/students').catch(() => ({ students: [] })),
      ]);
      setCorrespondence(corrRes.correspondence || []);
      setCertificates(certRes.certificates || []);
      setMeetings(meetRes.meetings || []);
      setStudents(stRes.students || []);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [user.school_id]);

  async function handleAddCorrespondence(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiJson<{ referenceNumber: string }>('/api/secretary/correspondence', {
        method: 'POST',
        body: JSON.stringify(corrForm),
      });
      onSuccess(`Correspondence logged (${res.referenceNumber}).`);
      setCorrForm({ direction: 'INCOMING', subject: '', senderOrRecipient: '', category: 'GENERAL', summary: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  function resetCertForm() {
    setEditingCertId(null);
    setCertForm({
      studentId: '',
      certificateType: 'ENROLLMENT_ATTESTATION',
      title: 'Official Attestation of Enrollment',
      templateKey: 'STANDARD',
      bodyText: '',
      signatoryName: '',
      signatoryTitle: 'Principal / Vice Principal',
      academicPeriodLabel: '',
      expiresAt: '',
      notes: '',
    });
  }

  async function handleSaveCertificateDraft(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editingCertId) {
        await apiJson(`/api/secretary/certificates/${editingCertId}`, {
          method: 'PUT',
          body: JSON.stringify({
            title: certForm.title,
            certificateType: certForm.certificateType,
            templateKey: certForm.templateKey,
            bodyText: certForm.bodyText,
            signatoryName: certForm.signatoryName,
            signatoryTitle: certForm.signatoryTitle,
            academicPeriodLabel: certForm.academicPeriodLabel,
            expiresAt: certForm.expiresAt,
            notes: certForm.notes,
          }),
        });
        onSuccess('Certificate draft updated. Preview the PDF before approving and issuing.');
      } else {
        const res = await apiJson<{ certificateNumber: string; verificationCode: string }>('/api/secretary/certificates', {
          method: 'POST',
          body: JSON.stringify({ ...certForm, studentId: Number(certForm.studentId) }),
        });
        onSuccess(`Draft ${res.certificateNumber} created (not yet issued). Preview, edit if needed, approve, then issue.`);
      }
      resetCertForm();
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handlePreviewCertPdf(cert: IssuedCertificateRecord) {
    setBusyCertId(cert.id);
    try {
      const res = await fetchAuthenticatedBlob(`/api/secretary/certificates/${cert.id}/pdf`);
      openBlobDocument(res.blobUrl, res.filename || `${cert.certificate_number}.pdf`);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusyCertId(null);
    }
  }

  async function handleCertAction(cert: IssuedCertificateRecord, action: 'submit-approval' | 'approve' | 'issue' | 'reissue' | 'revoke') {
    setBusyCertId(cert.id);
    try {
      if (action === 'submit-approval') {
        await apiJson(`/api/secretary/certificates/${cert.id}/submit-approval`, { method: 'POST' });
        onSuccess(`Certificate ${cert.certificate_number} submitted for approval.`);
      } else if (action === 'approve') {
        await apiJson(`/api/secretary/certificates/${cert.id}/approve`, { method: 'POST' });
        onSuccess(`Certificate ${cert.certificate_number} approved and ready to issue.`);
      } else if (action === 'issue') {
        await apiJson(`/api/secretary/certificates/${cert.id}/issue`, { method: 'POST', body: JSON.stringify({}) });
        onSuccess(`Certificate ${cert.certificate_number} officially issued! Verification code: ${cert.verification_code}`);
      } else if (action === 'reissue') {
        const res = await apiJson<{ certificateNumber: string }>(`/api/secretary/certificates/${cert.id}/reissue`, {
          method: 'POST',
          body: JSON.stringify({ reason: 'Official amended reissue' }),
        });
        onSuccess(`Amended reissue draft ${res.certificateNumber} created while preserving the original record.`);
      } else if (action === 'revoke') {
        const isRevoked = cert.status === 'REVOKED' || cert.workflow_status === 'REVOKED';
        const next = isRevoked ? 'VALID' : 'REVOKED';
        await apiJson(`/api/secretary/certificates/${cert.id}/revoke`, {
          method: 'PATCH',
          body: JSON.stringify({ status: next, reason: next === 'REVOKED' ? 'Revoked by authorized school official' : '' }),
        });
        onSuccess(`Certificate ${cert.certificate_number} marked ${next}.`);
      }
      await load();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusyCertId(null);
    }
  }

  async function handleMeetingDecision(id: number, status: 'CONFIRMED' | 'DECLINED' | 'COMPLETED') {
    try {
      await apiJson(`/api/parent-meetings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, staffResponse: `Updated to ${status} by school office.` }),
      });
      onSuccess(`Parent meeting marked ${status}.`);
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form onSubmit={handleSaveCertificateDraft} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Award className="h-4 w-4 text-amber-600" />
                {editingCertId ? 'Edit Certificate Draft' : 'Prepare Certificate / Attestation Draft'}
              </h3>
              {editingCertId && (
                <button type="button" onClick={resetCertForm} className="text-[11px] font-semibold text-slate-500 hover:underline">
                  Cancel Edit
                </button>
              )}
            </div>
            {!editingCertId && (
              <select
                required
                value={certForm.studentId}
                onChange={(e) => setCertForm({ ...certForm, studentId: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Select Student *</option>
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name} ({st.student_reg_no})
                  </option>
                ))}
              </select>
            )}
            <div className="grid grid-cols-2 gap-2">
              <select
                value={certForm.certificateType}
                onChange={(e) => setCertForm({ ...certForm, certificateType: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="ENROLLMENT_ATTESTATION">Enrollment Attestation</option>
                <option value="CONDUCT_CLEARANCE">Good Conduct Certificate</option>
                <option value="TRANSFER_CERTIFICATE">Transfer Certificate</option>
                <option value="GRADUATION_DIPLOMA">Graduation / Completion</option>
                <option value="STUDENT_STATUS">Active Student Status</option>
              </select>
              <select
                value={certForm.templateKey}
                onChange={(e) => setCertForm({ ...certForm, templateKey: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="STANDARD">Standard Official Design</option>
                <option value="CLASS_HONOUR_ROLL">Class Honour Roll Design</option>
                <option value="SILVER_HONOUR_ROLL">Silver Honour Roll Design</option>
                <option value="GOLD_HONOUR_ROLL">Gold Honour Roll Design</option>
              </select>
            </div>
            <input
              required
              placeholder="Certificate Title *"
              value={certForm.title}
              onChange={(e) => setCertForm({ ...certForm, title: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Signatory Name (optional)"
                value={certForm.signatoryName}
                onChange={(e) => setCertForm({ ...certForm, signatoryName: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                placeholder="Signatory Title"
                value={certForm.signatoryTitle}
                onChange={(e) => setCertForm({ ...certForm, signatoryTitle: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Academic Period (e.g. 2025/2026)"
                value={certForm.academicPeriodLabel}
                onChange={(e) => setCertForm({ ...certForm, academicPeriodLabel: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="date"
                title="Optional expiry date"
                value={certForm.expiresAt}
                onChange={(e) => setCertForm({ ...certForm, expiresAt: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Custom certificate body text (leave blank for standard wording)"
              value={certForm.bodyText}
              onChange={(e) => setCertForm({ ...certForm, bodyText: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-md bg-[#0F2942] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#163A5C]">
              {editingCertId ? 'Save Draft Changes' : 'Create Draft (Preview Before Issuing)'}
            </button>
          </form>

          <form onSubmit={handleAddCorrespondence} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <FileCheck2 className="h-4 w-4 text-blue-600" /> Log Official Correspondence
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={corrForm.direction}
                onChange={(e) => setCorrForm({ ...corrForm, direction: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="INCOMING">Incoming Mail / Letter</option>
                <option value="OUTGOING">Outgoing Official Notice</option>
              </select>
              <input
                required
                placeholder="Sender or Recipient *"
                value={corrForm.senderOrRecipient}
                onChange={(e) => setCorrForm({ ...corrForm, senderOrRecipient: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <input
              required
              placeholder="Subject *"
              value={corrForm.subject}
              onChange={(e) => setCorrForm({ ...corrForm, subject: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-700">
              Register Correspondence
            </button>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
            Certificates &amp; Attestations Workflow ({certificates.length})
          </h4>
          <div className="space-y-2.5 text-xs max-h-[520px] overflow-y-auto">
            {certificates.map((c) => {
              const wf = String(c.workflow_status || (c.status === 'REVOKED' ? 'REVOKED' : c.status === 'VALID' ? 'ISSUED' : 'DRAFT')).toUpperCase();
              const isEditable = wf === 'DRAFT' || wf === 'PENDING_APPROVAL' || wf === 'APPROVED';
              const isBusy = busyCertId === c.id;
              return (
                <div key={c.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {c.title} — {c.student_name_snapshot || c.student_name || 'Holder'}
                        {Number(c.reissue_count || 0) > 0 && (
                          <span className="ml-1.5 text-[10px] font-mono text-amber-700 dark:text-amber-400">
                            (Reissue #{c.reissue_count})
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                        {c.certificate_number} · Verify: {c.verification_code}
                      </div>
                    </div>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-mono font-bold ${
                        wf === 'ISSUED'
                          ? 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-400'
                          : wf === 'REVOKED'
                            ? 'border-red-300 text-red-700 dark:border-red-800 dark:text-red-400'
                            : wf === 'APPROVED'
                              ? 'border-sky-300 text-sky-700 dark:border-sky-800 dark:text-sky-400'
                              : 'border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-400'
                      }`}
                    >
                      {wf}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handlePreviewCertPdf(c)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3 w-3" /> Preview PDF
                    </button>
                    {canManage && isEditable && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingCertId(c.id);
                          setCertForm({
                            studentId: c.student_id ? String(c.student_id) : '',
                            certificateType: c.certificate_type || 'ENROLLMENT_ATTESTATION',
                            title: c.title || '',
                            templateKey: c.template_key || 'STANDARD',
                            bodyText: c.body_text || '',
                            signatoryName: c.signatory_name || '',
                            signatoryTitle: c.signatory_title || 'Principal / Vice Principal',
                            academicPeriodLabel: c.academic_period_label || '',
                            expiresAt: c.expires_at || '',
                            notes: c.notes || '',
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    )}
                    {canManage && wf === 'DRAFT' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCertAction(c, 'submit-approval')}
                        className="inline-flex items-center gap-1 rounded border border-amber-300 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                      >
                        <Send className="h-3 w-3" /> Submit
                      </button>
                    )}
                    {canManage && (wf === 'DRAFT' || wf === 'PENDING_APPROVAL') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCertAction(c, 'approve')}
                        className="inline-flex items-center gap-1 rounded border border-sky-300 px-2 py-1 text-[11px] font-medium text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-300"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Approve
                      </button>
                    )}
                    {canManage && (wf === 'APPROVED' || wf === 'DRAFT' || wf === 'PENDING_APPROVAL') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCertAction(c, 'issue')}
                        className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                      >
                        <Award className="h-3 w-3" /> Issue Official
                      </button>
                    )}
                    {canManage && (wf === 'ISSUED' || wf === 'REVOKED') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCertAction(c, 'reissue')}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-3 w-3" /> Reissue
                      </button>
                    )}
                    {canManage && wf === 'ISSUED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCertAction(c, 'revoke')}
                        className="inline-flex items-center gap-1 rounded border border-rose-300 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
              Parent Appointment Requests ({meetings.length})
            </h4>
            <div className="space-y-2 text-xs">
              {meetings.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {m.subject} ({m.preferred_date} {m.preferred_time})
                    </div>
                    <div className="text-slate-500">
                      {m.parent_name} {m.student_name ? `re: ${m.student_name}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] dark:border-slate-700">
                      {m.status}
                    </span>
                    {canManage && m.status === 'REQUESTED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleMeetingDecision(m.id, 'CONFIRMED')}
                          className="rounded border border-emerald-500 px-2 py-0.5 text-[11px] text-emerald-700"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMeetingDecision(m.id, 'DECLINED')}
                          className="rounded border border-red-400 px-2 py-0.5 text-[11px] text-red-700"
                        >
                          Decline
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="mb-2 text-sm font-semibold text-slate-900 dark:text-white">
              Correspondence Log ({correspondence.length})
            </h4>
            <div className="space-y-1.5 text-xs">
              {correspondence.slice(0, 6).map((cr) => (
                <div key={cr.id} className="flex justify-between border-b border-slate-100 pb-1 dark:border-slate-800">
                  <span>
                    <strong className="font-mono">{cr.reference_number}</strong> ({cr.direction}) · {cr.subject}
                  </span>
                  <span className="text-slate-500">{cr.sender_or_recipient}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 6. EXECUTIVE APPROVALS, TASKS & MANAGEMENT MEETINGS
// ============================================================================

export function ExecutiveApprovalsView({ user, currency = 'XAF', onSuccess, onError }: ViewProps) {
  const [approvals, setApprovals] = useState<ApprovalRequestRecord[]>([]);
  const [tasks, setTasks] = useState<ExecutiveTaskRecord[]>([]);
  const [meetings, setMeetings] = useState<ManagementMeetingRecord[]>([]);

  const [taskForm, setTaskForm] = useState({ title: '', priority: 'HIGH', dueDate: '', description: '' });
  const [meetingForm, setMeetingForm] = useState({ title: '', meetingType: 'EXECUTIVE', meetingDate: new Date().toISOString().slice(0, 10), location: 'Boardroom', agenda: '' });

  const canDecideApprovals = hasPerm(user, 'approvals:manage') || hasPerm(user, 'procurement:approve');
  const canCreateTasks = hasPerm(user, 'tasks:manage');

  async function load() {
    try {
      const [apRes, tRes, mRes] = await Promise.all([
        apiJson<{ approvals: ApprovalRequestRecord[] }>('/api/approvals').catch(() => ({ approvals: [] })),
        apiJson<{ tasks: ExecutiveTaskRecord[] }>('/api/executive/tasks').catch(() => ({ tasks: [] })),
        apiJson<{ meetings: ManagementMeetingRecord[] }>('/api/executive/meetings').catch(() => ({ meetings: [] })),
      ]);
      setApprovals(apRes.approvals || []);
      setTasks(tRes.tasks || []);
      setMeetings(mRes.meetings || []);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [user.school_id]);

  async function handleDecide(id: number, decision: 'APPROVED' | 'REJECTED') {
    try {
      await apiJson(`/api/approvals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      onSuccess(`Approval request ${decision}.`);
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/executive/tasks', { method: 'POST', body: JSON.stringify(taskForm) });
      onSuccess('Executive directive / task created.');
      setTaskForm({ title: '', priority: 'HIGH', dueDate: '', description: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleCompleteTask(id: number) {
    try {
      await apiJson(`/api/executive/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'COMPLETED' }) });
      onSuccess('Task marked completed.');
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleCreateMeeting(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/executive/meetings', { method: 'POST', body: JSON.stringify(meetingForm) });
      onSuccess('Management meeting scheduled.');
      setMeetingForm({ title: '', meetingType: 'EXECUTIVE', meetingDate: new Date().toISOString().slice(0, 10), location: 'Boardroom', agenda: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <CheckCircle2 className="h-4 w-4 text-blue-600" />
          Cross-Department Approval Queue ({approvals.filter((a) => a.status === 'PENDING').length} Pending)
        </h3>
        <div className="space-y-2 text-xs">
          {approvals.length === 0 ? (
            <div className="text-slate-500">No escalated approvals in queue.</div>
          ) : (
            approvals.map((ap) => (
              <div key={ap.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {ap.title} ({ap.workflow_key})
                  </div>
                  <div className="text-slate-500">
                    Requested by {ap.requested_by_name} · Amount: {formatMoney(ap.amount, currency)} {ap.summary ? `· ${ap.summary}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold dark:border-slate-700">
                    {ap.status}
                  </span>
                  {canDecideApprovals && ap.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDecide(ap.id, 'APPROVED')}
                        className="rounded border border-emerald-600 px-2.5 py-1 font-medium text-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecide(ap.id, 'REJECTED')}
                        className="rounded border border-red-400 px-2.5 py-1 font-medium text-red-700"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Executive Tasks & Directives</h3>
          {canCreateTasks && (
            <form onSubmit={handleCreateTask} className="flex flex-wrap gap-2">
              <input
                required
                placeholder="Directive / Task *"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={taskForm.priority}
                onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
              <button type="submit" className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white">
                Assign
              </button>
            </form>
          )}
          <div className="space-y-2 text-xs">
            {tasks.map((tk) => (
              <div key={tk.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{tk.title}</div>
                  <div className="text-slate-500">
                    {tk.priority} · {tk.assigned_to_name || 'School Leadership'}
                  </div>
                </div>
                {tk.status !== 'COMPLETED' ? (
                  <button
                    type="button"
                    onClick={() => handleCompleteTask(tk.id)}
                    className="rounded border border-emerald-500 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
                  >
                    Complete
                  </button>
                ) : (
                  <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px]">COMPLETED</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Management & Staff Meetings</h3>
          {canCreateTasks && (
            <form onSubmit={handleCreateMeeting} className="flex flex-wrap gap-2">
              <input
                required
                placeholder="Meeting Title *"
                value={meetingForm.title}
                onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })}
                className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="date"
                value={meetingForm.meetingDate}
                onChange={(e) => setMeetingForm({ ...meetingForm, meetingDate: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button type="submit" className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-700">
                Schedule
              </button>
            </form>
          )}
          <div className="space-y-2 text-xs">
            {meetings.map((mm) => (
              <div key={mm.id} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {mm.title} · {mm.meeting_date}
                </div>
                <div className="text-slate-500">
                  {mm.meeting_type} · {mm.location} · {mm.status}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. STUDENT WELFARE & LIFECYCLE VIEW
// ============================================================================

export function WelfareLifecycleView({ user, onSuccess, onError }: ViewProps) {
  const [welfare, setWelfare] = useState<StudentWelfareRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [lifecycle, setLifecycle] = useState<StudentLifecycleEventRecord[]>([]);

  const [welForm, setWelForm] = useState({ studentId: '', category: 'COUNSELING', summary: '', interventionPlan: '' });
  const [lifeForm, setLifeForm] = useState({ eventType: 'PROMOTED', toClassId: '', reason: '' });

  const canManageWelfare = hasPerm(user, 'welfare:manage');
  const canViewWelfare = hasPerm(user, 'welfare:view');
  const canManageStudents = hasPerm(user, 'students:manage');

  async function load() {
    try {
      const [stRes, clsRes] = await Promise.all([
        apiJson<{ students: Student[] }>('/api/students'),
        apiJson<{ classes: AcademicClass[] }>('/api/school/academic-structure').catch(() => ({ classes: [] })),
      ]);
      setStudents(stRes.students || []);
      setClasses(clsRes.classes || []);
      if (canViewWelfare) {
        const wRes = await apiJson<{ welfareRecords: StudentWelfareRecord[] }>('/api/welfare/records').catch(() => ({ welfareRecords: [] }));
        setWelfare(wRes.welfareRecords || []);
      }
    } catch (err) {
      onError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [user.school_id]);

  useEffect(() => {
    if (!selectedStudentId) {
      setLifecycle([]);
      return;
    }
    apiJson<{ events: StudentLifecycleEventRecord[] }>(`/api/students/${selectedStudentId}/lifecycle`)
      .then((res) => setLifecycle(res.events || []))
      .catch(() => setLifecycle([]));
  }, [selectedStudentId]);

  async function handleAddWelfare(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/welfare/records', {
        method: 'POST',
        body: JSON.stringify({ ...welForm, studentId: Number(welForm.studentId) }),
      });
      onSuccess('Student welfare intervention recorded.');
      setWelForm({ studentId: '', category: 'COUNSELING', summary: '', interventionPlan: '' });
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function handleLifecycleEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudentId) return;
    try {
      await apiJson(`/api/students/${selectedStudentId}/lifecycle`, {
        method: 'POST',
        body: JSON.stringify({
          ...lifeForm,
          toClassId: lifeForm.toClassId ? Number(lifeForm.toClassId) : null,
        }),
      });
      onSuccess(`Student lifecycle event "${lifeForm.eventType}" applied.`);
      setLifeForm({ eventType: 'PROMOTED', toClassId: '', reason: '' });
      const res = await apiJson<{ events: StudentLifecycleEventRecord[] }>(`/api/students/${selectedStudentId}/lifecycle`);
      setLifecycle(res.events || []);
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <HeartHandshake className="h-4 w-4 text-rose-600" /> Student Welfare & Counseling
        </h3>
        {canManageWelfare && (
          <form onSubmit={handleAddWelfare} className="space-y-2">
            <select
              required
              value={welForm.studentId}
              onChange={(e) => setWelForm({ ...welForm, studentId: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Select Student *</option>
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.student_reg_no})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={welForm.category}
                onChange={(e) => setWelForm({ ...welForm, category: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="COUNSELING">Counseling</option>
                <option value="HEALTH_CLINIC">Health / Clinic</option>
                <option value="SAFEGUARDING">Safeguarding</option>
                <option value="FINANCIAL_HARDSHIP">Hardship Support</option>
              </select>
              <input
                placeholder="Intervention plan"
                value={welForm.interventionPlan}
                onChange={(e) => setWelForm({ ...welForm, interventionPlan: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <input
              required
              placeholder="Confidential case summary *"
              value={welForm.summary}
              onChange={(e) => setWelForm({ ...welForm, summary: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white">
              Save Welfare Record
            </button>
          </form>
        )}
        <div className="space-y-2 text-xs">
          {welfare.map((w) => (
            <div key={w.id} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-white">
                {w.student_name} · {w.category} ({w.status})
              </div>
              <div className="text-slate-600 dark:text-slate-300">{w.summary}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <ClipboardList className="h-4 w-4 text-blue-600" /> Student Lifecycle Transitions
        </h3>
        <select
          value={selectedStudentId}
          onChange={(e) => setSelectedStudentId(e.target.value)}
          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">Select Student to View / Update Lifecycle...</option>
          {students.map((st) => (
            <option key={st.id} value={st.id}>
              {st.full_name} ({st.student_reg_no}) — {st.status}
            </option>
          ))}
        </select>

        {selectedStudentId && canManageStudents && (
          <form onSubmit={handleLifecycleEvent} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-2">
              <select
                value={lifeForm.eventType}
                onChange={(e) => setLifeForm({ ...lifeForm, eventType: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="PROMOTED">Promoted</option>
                <option value="REPEATED">Repeated Class</option>
                <option value="TRANSFERRED">Transferred Out</option>
                <option value="GRADUATED">Graduated</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="REINSTATED">Reinstated</option>
                <option value="WITHDRAWN">Withdrawn</option>
                <option value="ALUMNI">Moved to Alumni</option>
              </select>
              <select
                value={lifeForm.toClassId}
                onChange={(e) => setLifeForm({ ...lifeForm, toClassId: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Target Class (optional)</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              placeholder="Official Reason / Remarks"
              value={lifeForm.reason}
              onChange={(e) => setLifeForm({ ...lifeForm, reason: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white">
              Record Lifecycle Transition
            </button>
          </form>
        )}

        <div className="space-y-2 text-xs">
          {lifecycle.map((ev) => (
            <div key={ev.id} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-white">
                {ev.event_type} · {ev.effective_date}
              </div>
              <div className="text-slate-500">
                {ev.from_class_name || '-'} → {ev.to_class_name || '-'} {ev.reason ? `· ${ev.reason}` : ''}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 8. CENTRALIZED AUDIT LOGS VIEW
// ============================================================================

export function AuditLogsView({ user, onError }: Pick<ViewProps, 'user' | 'onError'>) {
  const [logs, setLogs] = useState<EnterpriseAuditLog[]>([]);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');

  async function load() {
    if (!user.school_id) return;
    try {
      const res = await apiJson<{ logs: EnterpriseAuditLog[] }>('/api/audit-logs?limit=150');
      setLogs(res.logs || []);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, [user.school_id]);

  const filtered = logs.filter((l) => {
    if (moduleFilter && l.module_key !== moduleFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${l.actor_email} ${l.action} ${l.module_key} ${l.entity_type} ${l.entity_id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const modules = Array.from(new Set(logs.map((l) => l.module_key))).sort();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit logs by actor, action, or entity..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="">All Modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Module & Action</th>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">IP / Ref</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-2.5 tabular-nums text-slate-500">{l.created_at}</td>
                <td className="px-4 py-2.5">
                  <div className="font-medium text-slate-900 dark:text-white">{l.actor_email || `User #${l.actor_user_id}`}</div>
                  <div className="font-mono text-[10px] text-slate-500">{l.actor_role}</div>
                </td>
                <td className="px-4 py-2.5">
                  <span className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700">
                    {l.module_key}
                  </span>{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{l.action}</span>
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                  {l.entity_type}#{l.entity_id}
                </td>
                <td className="px-4 py-2.5 font-mono text-[10px] text-slate-500">{l.ip_address || l.correlation_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
