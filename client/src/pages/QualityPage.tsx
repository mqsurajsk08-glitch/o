import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldCheck } from 'lucide-react';
import { api, can } from '../lib/api';
import type { AuthUser } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const QualityPage: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [inspections, setInspections] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ stage: 'in_process', reference_type: 'work_order', reference_id: '', item_id: '', sample_size: 10, passed_qty: 10, failed_qty: 0, result: 'pass', ncr_raised: false, capa_action: '' });

  const loadAll = useCallback(async () => {
    const [q, it] = await Promise.all([
      api<{ inspections: any[] }>('/operations/quality'),
      api<{ items: any[] }>('/inventory/items').catch(() => ({ items: [] })),
    ]);
    setInspections(q.inspections);
    setItems(it.items);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        {can(user, 'quality', 'create') && (
          <button onClick={() => setShowModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" /> New Quality Inspection
          </button>
        )}
      </div>

      <SectionCard title="Quality Inspections, Non-Conformance (NCR) & CAPA" subtitle="Incoming, In-Process and Finished Product Quality Control">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 pr-3">QC No</th>
                <th className="py-2.5 pr-3">Stage</th>
                <th className="py-2.5 pr-3">Reference</th>
                <th className="py-2.5 pr-3">Item</th>
                <th className="py-2.5 pr-3 text-right">Pass / Fail</th>
                <th className="py-2.5 pr-3">Result</th>
                <th className="py-2.5 pr-3">NCR / CAPA</th>
                <th className="py-2.5">Approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inspections.map((q) => (
                <tr key={q.id}>
                  <td className="py-2.5 pr-3 font-semibold">{q.inspection_no}</td>
                  <td className="py-2.5 pr-3 capitalize">{q.stage.replace('_', ' ')}</td>
                  <td className="py-2.5 pr-3">{q.reference_id || '-'}</td>
                  <td className="py-2.5 pr-3">{q.item_name || '-'}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{q.passed_qty} / {q.failed_qty}</td>
                  <td className="py-2.5 pr-3"><StatusBadge status={q.result} /></td>
                  <td className="py-2.5 pr-3 text-slate-600">{q.ncr_raised ? `NCR: ${q.capa_action}` : 'None'}</td>
                  <td className="py-2.5">
                    {q.status === 'approved' ? (
                      <StatusBadge status="approved" />
                    ) : can(user, 'quality', 'approve') ? (
                      <button
                        onClick={async () => {
                          await api(`/operations/quality/${q.id}/approve`, { method: 'PATCH' });
                          loadAll();
                        }}
                        className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700"
                      >
                        <ShieldCheck className="h-3 w-3" /> Approve
                      </button>
                    ) : (
                      <StatusBadge status={q.status} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <Modal open={showModal} onClose={() => setShowModal(false)} title="Record Quality Inspection">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/operations/quality', {
              method: 'POST',
              body: JSON.stringify({
                ...form,
                item_id: form.item_id ? Number(form.item_id) : null,
                sample_size: Number(form.sample_size),
                passed_qty: Number(form.passed_qty),
                failed_qty: Number(form.failed_qty),
              }),
            });
            setShowModal(false);
            loadAll();
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="incoming">Incoming Material</option>
              <option value="in_process">In-Process</option>
              <option value="finished">Finished Product</option>
            </select>
            <input placeholder="Reference (e.g. WO-2026-102)" value={form.reference_id} onChange={(e) => setForm({ ...form, reference_id: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <select value={form.item_id} onChange={(e) => setForm({ ...form, item_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Item</option>
            {items.map((it) => <option key={it.id} value={it.id}>{it.sku} — {it.name}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-3">
            <input type="number" min={1} placeholder="Sample Size" value={form.sample_size} onChange={(e) => setForm({ ...form, sample_size: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} placeholder="Passed Qty" value={form.passed_qty} onChange={(e) => setForm({ ...form, passed_qty: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} placeholder="Failed Qty" value={form.failed_qty} onChange={(e) => setForm({ ...form, failed_qty: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <select value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="pass">Pass</option>
            <option value="conditional">Conditional Pass</option>
            <option value="fail">Fail</option>
          </select>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.ncr_raised} onChange={(e) => setForm({ ...form, ncr_raised: e.target.checked })} />
            Raise Non-Conformance Report (NCR)
          </label>
          {form.ncr_raised && (
            <input placeholder="CAPA Action Plan" value={form.capa_action} onChange={(e) => setForm({ ...form, capa_action: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          )}
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Inspection</button>
        </form>
      </Modal>
    </div>
  );
};
