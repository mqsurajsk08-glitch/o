import React, { useCallback, useEffect, useState } from 'react';
import { Plus, IndianRupee, Landmark } from 'lucide-react';
import { api, can, formatInr } from '../lib/api';
import type { AuthUser, OrgMeta } from '../types/erp';
import { KpiCard, Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const FinancePage: React.FC<{ user: AuthUser; orgMeta: OrgMeta | null }> = ({ user, orgMeta }) => {
  const [tab, setTab] = useState<'statements' | 'invoices' | 'payments' | 'expenses'>('statements');
  const [overview, setOverview] = useState<any | null>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  const [payInv, setPayInv] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({ bank_account_id: '', amount: 0, payment_mode: 'NEFT', reference_no: '' });
  const [showExpModal, setShowExpModal] = useState(false);
  const [showInvModal, setShowInvModal] = useState(false);
  const [expForm, setExpForm] = useState({ category: 'Plant Utilities', description: '', amount: 0, gst_amount: 0, department_id: '' });
  const [invForm, setInvForm] = useState({ invoice_type: 'sales' as 'sales' | 'purchase', customer_id: '', vendor_id: '', business_unit_id: '', invoice_date: new Date().toISOString().slice(0, 10), due_date: '', subtotal: 100000, gst_rate: 18, is_interstate: false });

  const loadAll = useCallback(async () => {
    const [ov, inv, pay, exp, custRes, vendRes] = await Promise.all([
      api<any>('/finance/overview'),
      api<{ invoices: any[] }>('/finance/invoices'),
      api<{ payments: any[] }>('/finance/payments'),
      api<{ expenses: any[] }>('/finance/expenses'),
      api<{ customers: any[] }>('/crm/customers').catch(() => ({ customers: [] })),
      api<{ vendors: any[] }>('/purchase/vendors').catch(() => ({ vendors: [] })),
    ]);
    setOverview(ov);
    setInvoices(inv.invoices);
    setPayments(pay.payments);
    setExpenses(exp.expenses);
    setCustomers(custRes.customers);
    setVendors(vendRes.vendors);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const notify = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 4000);
  };

  const recordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv) return;
    try {
      const res = await api<{ payment_no: string }>('/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          direction: payInv.invoice_type === 'sales' ? 'receipt' : 'voucher',
          invoice_id: payInv.id,
          bank_account_id: Number(payForm.bank_account_id),
          amount: Number(payForm.amount),
          payment_mode: payForm.payment_mode,
          reference_no: payForm.reference_no,
        }),
      });
      setPayInv(null);
      notify(`Payment ${res.payment_no} posted and ledger updated.`);
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment failed');
    }
  };

  const createExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/finance/expenses', {
      method: 'POST',
      body: JSON.stringify({
        ...expForm,
        amount: Number(expForm.amount),
        gst_amount: Number(expForm.gst_amount),
        department_id: expForm.department_id ? Number(expForm.department_id) : null,
      }),
    });
    setShowExpModal(false);
    notify('Expense claim submitted for approval.');
    loadAll();
  };

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api<{ invoice_no: string }>('/finance/invoices', {
      method: 'POST',
      body: JSON.stringify({
        invoice_type: invForm.invoice_type,
        customer_id: invForm.invoice_type === 'sales' && invForm.customer_id ? Number(invForm.customer_id) : null,
        vendor_id: invForm.invoice_type === 'purchase' && invForm.vendor_id ? Number(invForm.vendor_id) : null,
        business_unit_id: invForm.business_unit_id ? Number(invForm.business_unit_id) : null,
        invoice_date: invForm.invoice_date,
        due_date: invForm.due_date || undefined,
        subtotal: Number(invForm.subtotal),
        gst_rate: Number(invForm.gst_rate),
        is_interstate: invForm.is_interstate,
      }),
    });
    setShowInvModal(false);
    notify(`Invoice ${res.invoice_no} generated.`);
    setTab('invoices');
    loadAll();
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-200/70 p-1">
          {(['statements', 'invoices', 'payments', 'expenses'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t === 'statements' ? 'P&L, GST & Balance Sheet' : t}
            </button>
          ))}
        </div>

        {can(user, 'finance', 'create') && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setShowInvModal(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Plus className="h-3.5 w-3.5" /> New Invoice
            </button>
            <button onClick={() => setShowExpModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Submit Expense Claim
            </button>
          </div>
        )}
      </div>

      {tab === 'statements' && overview && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title="Net Profit (Excl. GST)" value={formatInr(overview.pnl.netProfit)} subtitle={`Gross Profit: ${formatInr(overview.pnl.grossProfit)}`} icon={<IndianRupee className="h-5 w-5" />} accent="emerald" />
            <KpiCard title="Cash & Bank Liquidity" value={formatInr(overview.balanceSheetSummary.cashAndBank)} icon={<Landmark className="h-5 w-5" />} accent="sky" />
            <KpiCard title="Accounts Receivable (AR)" value={formatInr(overview.balanceSheetSummary.accountsReceivable)} subtitle={`Collected: ${formatInr(overview.cashFlow.inflowsCollected)}`} icon={<IndianRupee className="h-5 w-5" />} accent="amber" />
            <KpiCard title="Net GST Payable" value={formatInr(overview.gstSummary.netGstPayable)} subtitle={`Output: ${formatInr(overview.gstSummary.totalOutputGst)} | ITC: ${formatInr(overview.gstSummary.inputTaxCredit)}`} icon={<IndianRupee className="h-5 w-5" />} accent="indigo" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <SectionCard title="Profit & Loss Summary">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between"><span>Sales Revenue (Taxable)</span><span className="font-semibold tabular-nums">{formatInr(overview.pnl.revenueExclGst)}</span></div>
                <div className="flex justify-between"><span>Purchases / COGS</span><span className="font-semibold tabular-nums">({formatInr(overview.pnl.cogsPurchasesExclGst)})</span></div>
                <div className="flex justify-between border-t border-slate-100 pt-2"><span>Gross Profit</span><span className="font-bold tabular-nums">{formatInr(overview.pnl.grossProfit)}</span></div>
                <div className="flex justify-between"><span>Operating Expenses</span><span className="font-semibold tabular-nums">({formatInr(overview.pnl.operatingExpenses)})</span></div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
                  <span className="font-bold">Net Profit</span>
                  <span className="font-bold text-emerald-700 tabular-nums">{formatInr(overview.pnl.netProfit)}</span>
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Balance Sheet Snapshot & Cash Flow">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between"><span>Cash &amp; Bank</span><span className="font-semibold tabular-nums">{formatInr(overview.balanceSheetSummary.cashAndBank)}</span></div>
                <div className="flex justify-between"><span>Accounts Receivable</span><span className="font-semibold tabular-nums">{formatInr(overview.balanceSheetSummary.accountsReceivable)}</span></div>
                <div className="flex justify-between"><span>Inventory Valuation</span><span className="font-semibold tabular-nums">{formatInr(overview.balanceSheetSummary.inventoryAssetValue)}</span></div>
                <div className="flex justify-between"><span>Accounts Payable</span><span className="font-semibold text-rose-700 tabular-nums">({formatInr(overview.balanceSheetSummary.accountsPayable)})</span></div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="font-bold">Net Operating Cash Flow</span>
                  <span className="font-bold text-sky-700 tabular-nums">{formatInr(overview.cashFlow.netCashFlow)}</span>
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Bank & Cash Accounts">
              <div className="space-y-2.5">
                {overview.bankAccounts.map((ba: any) => (
                  <div key={ba.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                    <div className="flex justify-between font-semibold text-slate-900">
                      <span>{ba.account_name}</span>
                      <span className="tabular-nums">{formatInr(ba.current_balance)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">{ba.bank_name} • {ba.account_no_masked}</div>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {tab === 'invoices' && (
        <SectionCard title="Sales & Purchase Invoices (AP / AR)">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Invoice No</th>
                  <th className="py-2.5 pr-3">Type</th>
                  <th className="py-2.5 pr-3">Party</th>
                  <th className="py-2.5 pr-3">Date / Due</th>
                  <th className="py-2.5 pr-3 text-right">Total</th>
                  <th className="py-2.5 pr-3 text-right">Paid</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => {
                  const balance = inv.total_amount - inv.paid_amount;
                  return (
                    <tr key={inv.id}>
                      <td className="py-2.5 pr-3 font-semibold">{inv.invoice_no}</td>
                      <td className="py-2.5 pr-3 uppercase text-[11px] font-semibold">{inv.invoice_type}</td>
                      <td className="py-2.5 pr-3">{inv.customer_name || inv.vendor_name || '-'}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{inv.invoice_date} / {inv.due_date || '-'}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatInr(inv.total_amount)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{formatInr(inv.paid_amount)}</td>
                      <td className="py-2.5 pr-3"><StatusBadge status={inv.status} /></td>
                      <td className="py-2.5">
                        {balance > 1 && can(user, 'finance', 'create') && (
                          <button
                            onClick={() => {
                              setPayInv(inv);
                              setPayForm({ bank_account_id: String(overview?.bankAccounts?.[0]?.id || ''), amount: Math.round(balance), payment_mode: 'NEFT', reference_no: '' });
                            }}
                            className="rounded bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                          >
                            {inv.invoice_type === 'sales' ? 'Record Receipt' : 'Pay Voucher'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'payments' && (
        <SectionCard title="Payment Receipts & Vouchers">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Payment No</th>
                  <th className="py-2.5 pr-3">Direction</th>
                  <th className="py-2.5 pr-3">Invoice</th>
                  <th className="py-2.5 pr-3">Account</th>
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Mode / Ref</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-semibold">{p.payment_no}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={p.direction === 'receipt' ? 'paid' : 'sent'} /></td>
                    <td className="py-2.5 pr-3">{p.invoice_no || '-'}</td>
                    <td className="py-2.5 pr-3">{p.account_name}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{p.payment_date}</td>
                    <td className="py-2.5 pr-3">{p.payment_mode} • {p.reference_no || '-'}</td>
                    <td className="py-2.5 text-right font-bold tabular-nums">{formatInr(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'expenses' && (
        <SectionCard title="Department & Project Expenses">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Category</th>
                  <th className="py-2.5 pr-3">Description</th>
                  <th className="py-2.5 pr-3">Department</th>
                  <th className="py-2.5 pr-3 text-right">Amount (incl. GST)</th>
                  <th className="py-2.5">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-2.5 pr-3 tabular-nums">{ex.expense_date}</td>
                    <td className="py-2.5 pr-3 font-semibold">{ex.category}</td>
                    <td className="py-2.5 pr-3">{ex.description}</td>
                    <td className="py-2.5 pr-3">{ex.department_name || '-'}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatInr(ex.amount + ex.gst_amount)}</td>
                    <td className="py-2.5"><StatusBadge status={ex.approval_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <Modal open={Boolean(payInv)} onClose={() => setPayInv(null)} title={`Record Payment — ${payInv?.invoice_no || ''}`}>
        <form onSubmit={recordPayment} className="space-y-3 text-xs">
          <select required value={payForm.bank_account_id} onChange={(e) => setPayForm({ ...payForm, bank_account_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Bank / Cash Account</option>
            {overview?.bankAccounts.map((ba: any) => <option key={ba.id} value={ba.id}>{ba.account_name} ({formatInr(ba.current_balance)})</option>)}
          </select>
          <input type="number" min={1} required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <select value={payForm.payment_mode} onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="NEFT">NEFT</option>
              <option value="RTGS">RTGS</option>
              <option value="UPI">UPI</option>
              <option value="Cheque">Cheque</option>
            </select>
            <input placeholder="UTR / Reference No" value={payForm.reference_no} onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Post Payment</button>
        </form>
      </Modal>

      <Modal open={showExpModal} onClose={() => setShowExpModal(false)} title="Submit Expense Claim">
        <form onSubmit={createExpense} className="space-y-3 text-xs">
          <input required placeholder="Category (e.g. Site Travel, Consumables)" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required placeholder="Description" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min={1} required placeholder="Base Amount" value={expForm.amount || ''} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} placeholder="GST Amount" value={expForm.gst_amount || ''} onChange={(e) => setExpForm({ ...expForm, gst_amount: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <select value={expForm.department_id} onChange={(e) => setExpForm({ ...expForm, department_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Department</option>
            {orgMeta?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Submit for Approval</button>
        </form>
      </Modal>

      <Modal open={showInvModal} onClose={() => setShowInvModal(false)} title="Create Sales / Purchase GST Invoice">
        <form onSubmit={createInvoice} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <select value={invForm.invoice_type} onChange={(e) => setInvForm({ ...invForm, invoice_type: e.target.value as any })} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="sales">Sales Invoice (AR)</option>
              <option value="purchase">Purchase Invoice (AP)</option>
            </select>
            <select value={invForm.business_unit_id} onChange={(e) => setInvForm({ ...invForm, business_unit_id: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Business Unit</option>
              {orgMeta?.businessUnits.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          {invForm.invoice_type === 'sales' ? (
            <select required value={invForm.customer_id} onChange={(e) => setInvForm({ ...invForm, customer_id: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Select Customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          ) : (
            <select required value={invForm.vendor_id} onChange={(e) => setInvForm({ ...invForm, vendor_id: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Select Vendor</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          )}
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required value={invForm.invoice_date} onChange={(e) => setInvForm({ ...invForm, invoice_date: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="date" value={invForm.due_date} onChange={(e) => setInvForm({ ...invForm, due_date: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min={1} required placeholder="Taxable Subtotal (INR)" value={invForm.subtotal} onChange={(e) => setInvForm({ ...invForm, subtotal: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} max={28} required placeholder="GST %" value={invForm.gst_rate} onChange={(e) => setInvForm({ ...invForm, gst_rate: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <label className="flex items-center gap-2 font-semibold text-slate-700">
            <input type="checkbox" checked={invForm.is_interstate} onChange={(e) => setInvForm({ ...invForm, is_interstate: e.target.checked })} />
            Interstate Supply (Apply IGST instead of CGST + SGST)
          </label>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Generate Invoice</button>
        </form>
      </Modal>
    </div>
  );
};
