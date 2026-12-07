import React, { useCallback, useEffect, useState } from 'react';
import { Plus, CheckCircle2, PackageCheck } from 'lucide-react';
import { api, can, formatInr } from '../lib/api';
import type { AuthUser } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const PurchasePage: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [tab, setTab] = useState<'orders' | 'requisitions' | 'vendors' | 'grns'>('orders');
  const [vendors, setVendors] = useState<any[]>([]);
  const [prs, setPrs] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [grns, setGrns] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  const [showVendorModal, setShowVendorModal] = useState(false);
  const [showPrModal, setShowPrModal] = useState(false);
  const [showPoModal, setShowPoModal] = useState(false);
  const [showGrnModal, setShowGrnModal] = useState(false);
  const [quotePr, setQuotePr] = useState<any | null>(null);

  const [vendorForm, setVendorForm] = useState({ name: '', gstin: '', contact_person: '', phone: '', category: '' });
  const [prForm, setPrForm] = useState({ description: '', item_id: '', qty: 10, estimated_unit_cost: 5000, priority: 'normal', notes: '' });
  const [poForm, setPoForm] = useState({ vendor_id: '', pr_id: '', item_id: '', description: '', qty: 10, unit_price: 5000, gst_rate: 18 });
  const [vQuoteForm, setVQuoteForm] = useState({ vendor_id: '', quote_ref: '', quoted_amount: 50000, lead_time_days: 7, payment_terms: 'Net 30', is_selected: true, notes: '' });
  const [grnForm, setGrnForm] = useState({ po_id: '', warehouse_id: '', item_id: '', ordered_qty: 10, received_qty: 10, accepted_qty: 10, unit_cost: 5000, remarks: '' });

  const loadAll = useCallback(async () => {
    const [v, pr, po, g, it, wh] = await Promise.all([
      api<{ vendors: any[] }>('/purchase/vendors'),
      api<{ requisitions: any[] }>('/purchase/requisitions'),
      api<{ purchaseOrders: any[] }>('/purchase/orders'),
      api<{ grns: any[] }>('/purchase/grns'),
      api<{ items: any[] }>('/inventory/items').catch(() => ({ items: [] })),
      api<{ warehouses: any[] }>('/inventory/warehouses').catch(() => ({ warehouses: [] })),
    ]);
    setVendors(v.vendors);
    setPrs(pr.requisitions);
    setOrders(po.purchaseOrders);
    setGrns(g.grns);
    setItems(it.items);
    setWarehouses(wh.warehouses);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const notify = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 4000);
  };

  const createVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/purchase/vendors', { method: 'POST', body: JSON.stringify(vendorForm) });
    setShowVendorModal(false);
    notify('Vendor registered (pending verification).');
    loadAll();
  };

  const verifyVendor = async (id: number) => {
    await api(`/purchase/vendors/${id}/verify`, { method: 'PATCH', body: JSON.stringify({ verification_status: 'verified' }) });
    notify('Vendor verified.');
    loadAll();
  };

  const createPr = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/purchase/requisitions', {
      method: 'POST',
      body: JSON.stringify({
        priority: prForm.priority,
        notes: prForm.notes,
        items: [{ item_id: prForm.item_id ? Number(prForm.item_id) : null, description: prForm.description, qty: Number(prForm.qty), estimated_unit_cost: Number(prForm.estimated_unit_cost) }],
      }),
    });
    setShowPrModal(false);
    notify('Purchase Requisition submitted for approval.');
    loadAll();
  };

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/purchase/orders', {
      method: 'POST',
      body: JSON.stringify({
        vendor_id: Number(poForm.vendor_id),
        pr_id: poForm.pr_id ? Number(poForm.pr_id) : null,
        items: [{ item_id: poForm.item_id ? Number(poForm.item_id) : null, description: poForm.description, qty: Number(poForm.qty), unit_price: Number(poForm.unit_price), gst_rate: Number(poForm.gst_rate) }],
      }),
    });
    setShowPoModal(false);
    setPoForm({ vendor_id: '', pr_id: '', item_id: '', description: '', qty: 10, unit_price: 5000, gst_rate: 18 });
    notify('Purchase Order created and queued for manager approval.');
    loadAll();
  };

  const addVendorQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotePr) return;
    await api(`/purchase/requisitions/${quotePr.id}/quotes`, {
      method: 'POST',
      body: JSON.stringify({
        ...vQuoteForm,
        vendor_id: Number(vQuoteForm.vendor_id),
        quoted_amount: Number(vQuoteForm.quoted_amount),
        lead_time_days: Number(vQuoteForm.lead_time_days),
      }),
    });
    setQuotePr(null);
    notify('Vendor comparative quotation added.');
    loadAll();
  };

  const openPoFromPr = (pr: any) => {
    const selectedQuote = pr.quotes?.find((q: any) => q.is_selected) || pr.quotes?.[0];
    setPoForm({
      vendor_id: selectedQuote ? String(selectedQuote.vendor_id) : '',
      pr_id: String(pr.id),
      item_id: '',
      description: pr.notes || `Supply against ${pr.pr_no}`,
      qty: 1,
      unit_price: selectedQuote ? Number(selectedQuote.quoted_amount) : 5000,
      gst_rate: 18,
    });
    setShowPoModal(true);
  };

  const createGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/purchase/grns', {
        method: 'POST',
        body: JSON.stringify({
          po_id: Number(grnForm.po_id),
          warehouse_id: Number(grnForm.warehouse_id),
          remarks: grnForm.remarks,
          items: [
            {
              item_id: Number(grnForm.item_id),
              ordered_qty: Number(grnForm.ordered_qty),
              received_qty: Number(grnForm.received_qty),
              accepted_qty: Number(grnForm.accepted_qty),
              unit_cost: Number(grnForm.unit_cost),
            },
          ],
        }),
      });
      setShowGrnModal(false);
      notify('GRN recorded and accepted stock added to warehouse inventory.');
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'GRN failed');
    }
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-200/70 p-1">
          {(['orders', 'requisitions', 'vendors', 'grns'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t === 'grns' ? 'GRN & Receipts' : t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {can(user, 'purchase', 'create') && (
            <>
              <button onClick={() => setShowVendorModal(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Plus className="h-3.5 w-3.5" /> Add Vendor
              </button>
              <button onClick={() => setShowPrModal(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Plus className="h-3.5 w-3.5" /> New PR
              </button>
              <button onClick={() => setShowPoModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
                <Plus className="h-3.5 w-3.5" /> Create PO
              </button>
              <button onClick={() => setShowGrnModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600">
                <PackageCheck className="h-3.5 w-3.5" /> Receive GRN
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'orders' && (
        <SectionCard title="Purchase Orders" subtitle="PR → Manager Approval → PO → Material Receipt → QC → Invoice">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">PO No</th>
                  <th className="py-2.5 pr-3">Vendor</th>
                  <th className="py-2.5 pr-3">PO Date</th>
                  <th className="py-2.5 pr-3 text-right">Total Amount</th>
                  <th className="py-2.5 pr-3">Approval</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((po) => (
                  <tr key={po.id}>
                    <td className="py-2.5 pr-3 font-semibold">{po.po_no}</td>
                    <td className="py-2.5 pr-3">{po.vendor_name}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{po.po_date}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatInr(po.total_amount)}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={po.approval_status} /></td>
                    <td className="py-2.5"><StatusBadge status={po.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'requisitions' && (
        <SectionCard title="Purchase Requisitions & Comparative Vendor Quotations">
          <div className="space-y-3">
            {prs.map((pr) => (
              <div key={pr.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-slate-900">{pr.pr_no}</span>
                    <span className="ml-2 text-xs text-slate-500">by {pr.requester_name} ({pr.department_name || 'Dept'})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={pr.priority} />
                    <StatusBadge status={pr.approval_status} />
                    {can(user, 'purchase', 'create') && (
                      <>
                        <button
                          onClick={() => setQuotePr(pr)}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          + Add Vendor Quote
                        </button>
                        {pr.approval_status === 'approved' && (
                          <button
                            onClick={() => openPoFromPr(pr)}
                            className="rounded bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                          >
                            Convert to PO
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-xs text-slate-600">{pr.notes}</p>
                {pr.quotes?.length > 0 && (
                  <div className="mt-3 rounded-lg bg-slate-50 p-3">
                    <p className="text-[11px] font-semibold text-slate-700 mb-1.5">Comparative Vendor Quotations</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {pr.quotes.map((q: any) => (
                        <div key={q.id} className={`rounded border p-2 text-xs ${q.is_selected ? 'border-emerald-300 bg-emerald-50/70' : 'border-slate-200 bg-white'}`}>
                          <div className="flex justify-between font-semibold">
                            <span>{q.vendor_name}</span>
                            <span>{formatInr(q.quoted_amount)}</span>
                          </div>
                          <div className="text-[11px] text-slate-500">Lead: {q.lead_time_days}d | {q.payment_terms} {q.is_selected ? '• SELECTED' : ''}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {tab === 'vendors' && (
        <SectionCard title="Vendor Registry & Performance">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 pr-3">Vendor Name</th>
                  <th className="py-2.5 pr-3">Category</th>
                  <th className="py-2.5 pr-3">GSTIN</th>
                  <th className="py-2.5 pr-3 text-right">Total Spend</th>
                  <th className="py-2.5 pr-3">Verification</th>
                  <th className="py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vendors.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-3 font-semibold">{v.vendor_code}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{v.name}</td>
                    <td className="py-2.5 pr-3">{v.category}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">{v.gstin || '-'}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{formatInr(v.total_spend)}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={v.verification_status} /></td>
                    <td className="py-2.5">
                      {v.verification_status !== 'verified' && can(user, 'purchase', 'approve') && (
                        <button onClick={() => verifyVendor(v.id)} className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100">
                          <CheckCircle2 className="h-3 w-3" /> Verify
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'grns' && (
        <SectionCard title="Goods Received Notes (GRN)">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">GRN No</th>
                  <th className="py-2.5 pr-3">PO No</th>
                  <th className="py-2.5 pr-3">Vendor</th>
                  <th className="py-2.5 pr-3">Warehouse</th>
                  <th className="py-2.5 pr-3">Received Date</th>
                  <th className="py-2.5">QC Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grns.map((g) => (
                  <tr key={g.id}>
                    <td className="py-2.5 pr-3 font-semibold">{g.grn_no}</td>
                    <td className="py-2.5 pr-3">{g.po_no}</td>
                    <td className="py-2.5 pr-3">{g.vendor_name}</td>
                    <td className="py-2.5 pr-3">{g.warehouse_name}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{g.received_date}</td>
                    <td className="py-2.5"><StatusBadge status={g.qc_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* Modals */}
      <Modal open={showVendorModal} onClose={() => setShowVendorModal(false)} title="Register Vendor">
        <form onSubmit={createVendor} className="space-y-3 text-xs">
          <input required placeholder="Vendor Name" value={vendorForm.name} onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="GSTIN" value={vendorForm.gstin} onChange={(e) => setVendorForm({ ...vendorForm, gstin: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="Category" value={vendorForm.category} onChange={(e) => setVendorForm({ ...vendorForm, category: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="Contact Person" value={vendorForm.contact_person} onChange={(e) => setVendorForm({ ...vendorForm, contact_person: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="Phone" value={vendorForm.phone} onChange={(e) => setVendorForm({ ...vendorForm, phone: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Register Vendor</button>
        </form>
      </Modal>

      <Modal open={showPrModal} onClose={() => setShowPrModal(false)} title="Create Purchase Requisition">
        <form onSubmit={createPr} className="space-y-3 text-xs">
          <select value={prForm.item_id} onChange={(e) => {
            const it = items.find((x) => String(x.id) === e.target.value);
            setPrForm({ ...prForm, item_id: e.target.value, description: it ? it.name : prForm.description, estimated_unit_cost: it ? it.standard_cost : prForm.estimated_unit_cost });
          }} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Optional: Link Inventory SKU</option>
            {items.map((it) => <option key={it.id} value={it.id}>{it.sku} — {it.name}</option>)}
          </select>
          <input required placeholder="Item / Material Description" value={prForm.description} onChange={(e) => setPrForm({ ...prForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-3 gap-3">
            <input type="number" min={1} required placeholder="Qty" value={prForm.qty} onChange={(e) => setPrForm({ ...prForm, qty: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} required placeholder="Est. Unit Cost" value={prForm.estimated_unit_cost} onChange={(e) => setPrForm({ ...prForm, estimated_unit_cost: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <select value={prForm.priority} onChange={(e) => setPrForm({ ...prForm, priority: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <input placeholder="Justification / Notes" value={prForm.notes} onChange={(e) => setPrForm({ ...prForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Submit PR for Approval</button>
        </form>
      </Modal>

      <Modal open={showPoModal} onClose={() => setShowPoModal(false)} title="Create Purchase Order">
        <form onSubmit={createPo} className="space-y-3 text-xs">
          <select required value={poForm.vendor_id} onChange={(e) => setPoForm({ ...poForm, vendor_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Vendor</option>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.verification_status})</option>)}
          </select>
          <select value={poForm.item_id} onChange={(e) => {
            const it = items.find((x) => String(x.id) === e.target.value);
            setPoForm({ ...poForm, item_id: e.target.value, description: it ? it.name : poForm.description, unit_price: it ? it.standard_cost : poForm.unit_price });
          }} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Optional: Link Inventory SKU</option>
            {items.map((it) => <option key={it.id} value={it.id}>{it.sku} — {it.name}</option>)}
          </select>
          <input required placeholder="Item Description" value={poForm.description} onChange={(e) => setPoForm({ ...poForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-3 gap-3">
            <input type="number" min={1} required placeholder="Qty" value={poForm.qty} onChange={(e) => setPoForm({ ...poForm, qty: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} required placeholder="Unit Price" value={poForm.unit_price} onChange={(e) => setPoForm({ ...poForm, unit_price: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} max={28} required placeholder="GST %" value={poForm.gst_rate} onChange={(e) => setPoForm({ ...poForm, gst_rate: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Create &amp; Submit PO</button>
        </form>
      </Modal>

      <Modal open={showGrnModal} onClose={() => setShowGrnModal(false)} title="Receive Goods (GRN → Warehouse Stock)">
        <form onSubmit={createGrn} className="space-y-3 text-xs">
          <select required value={grnForm.po_id} onChange={(e) => setGrnForm({ ...grnForm, po_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Approved Purchase Order</option>
            {orders.filter((o) => o.approval_status === 'approved').map((o) => <option key={o.id} value={o.id}>{o.po_no} — {o.vendor_name}</option>)}
          </select>
          <select required value={grnForm.warehouse_id} onChange={(e) => setGrnForm({ ...grnForm, warehouse_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Receiving Warehouse</option>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <select required value={grnForm.item_id} onChange={(e) => setGrnForm({ ...grnForm, item_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Item SKU</option>
            {items.map((it) => <option key={it.id} value={it.id}>{it.sku} — {it.name}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-3">
            <input type="number" min={1} required placeholder="Received Qty" value={grnForm.received_qty} onChange={(e) => setGrnForm({ ...grnForm, received_qty: Number(e.target.value), accepted_qty: Number(e.target.value), ordered_qty: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} required placeholder="Accepted Qty" value={grnForm.accepted_qty} onChange={(e) => setGrnForm({ ...grnForm, accepted_qty: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} required placeholder="Unit Cost" value={grnForm.unit_cost} onChange={(e) => setGrnForm({ ...grnForm, unit_cost: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-emerald-700 py-2 font-semibold text-white">Post GRN &amp; Update Stock</button>
        </form>
      </Modal>

      <Modal open={Boolean(quotePr)} onClose={() => setQuotePr(null)} title={`Add Comparative Vendor Quote — ${quotePr?.pr_no || ''}`}>
        <form onSubmit={addVendorQuote} className="space-y-3 text-xs">
          <select required value={vQuoteForm.vendor_id} onChange={(e) => setVQuoteForm({ ...vQuoteForm, vendor_id: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">Select Vendor</option>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-3">
            <input type="number" min={1} required placeholder="Quoted Amount" value={vQuoteForm.quoted_amount} onChange={(e) => setVQuoteForm({ ...vQuoteForm, quoted_amount: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={1} required placeholder="Lead Days" value={vQuoteForm.lead_time_days} onChange={(e) => setVQuoteForm({ ...vQuoteForm, lead_time_days: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="Quote Ref" value={vQuoteForm.quote_ref} onChange={(e) => setVQuoteForm({ ...vQuoteForm, quote_ref: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <input placeholder="Payment Terms" value={vQuoteForm.payment_terms} onChange={(e) => setVQuoteForm({ ...vQuoteForm, payment_terms: e.target.value })} className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
            <label className="flex items-center gap-1.5 font-semibold text-slate-700">
              <input type="checkbox" checked={vQuoteForm.is_selected} onChange={(e) => setVQuoteForm({ ...vQuoteForm, is_selected: e.target.checked })} />
              Selected L1
            </label>
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Vendor Quote</button>
        </form>
      </Modal>
    </div>
  );
};
