import React, { useCallback, useEffect, useState } from 'react';
import { Plus, PlayCircle } from 'lucide-react';
import { api, can, formatInr } from '../lib/api';
import type { AuthUser } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const ProductionPage: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [tab, setTab] = useState<'work-orders' | 'boms'>('work-orders');
  const [workOrders, setWorkOrders] = useState<any[]>([]);
  const [boms, setBoms] = useState<any[]>([]);
  const [machines, setMachines] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  const [showWoModal, setShowWoModal] = useState(false);
  const [outputWo, setOutputWo] = useState<any | null>(null);

  const [woForm, setWoForm] = useState({ bom_id: '', machine_id: '', planned_qty: 10, planned_start: '', planned_end: '' });
  const [outForm, setOutForm] = useState({ actual_qty: 0, rejected_qty: 0, wastage_qty: 0, labor_hours: 8, labor_cost: 5000, material_cost: 25000, status: 'in_progress', transfer_to_warehouse_id: '' });

  const loadAll = useCallback(async () => {
    const [wo, b, m, w] = await Promise.all([
      api<{ workOrders: any[] }>('/production/work-orders'),
      api<{ boms: any[] }>('/production/boms'),
      api<{ machines: any[] }>('/operations/machines').catch(() => ({ machines: [] })),
      api<{ warehouses: any[] }>('/inventory/warehouses').catch(() => ({ warehouses: [] })),
    ]);
    setWorkOrders(wo.workOrders);
    setBoms(b.boms);
    setMachines(m.machines);
    setWarehouses(w.warehouses);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const notify = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 4000);
  };

  const createWo = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/production/work-orders', {
      method: 'POST',
      body: JSON.stringify({
        bom_id: Number(woForm.bom_id),
        machine_id: woForm.machine_id ? Number(woForm.machine_id) : null,
        planned_qty: Number(woForm.planned_qty),
        planned_start: woForm.planned_start || undefined,
        planned_end: woForm.planned_end || undefined,
      }),
    });
    setShowWoModal(false);
    notify('Work Order scheduled.');
    loadAll();
  };

  const submitOutput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outputWo) return;
    await api(`/production/work-orders/${outputWo.id}/record-output`, {
      method: 'POST',
      body: JSON.stringify({
        ...outForm,
        actual_qty: Number(outForm.actual_qty),
        rejected_qty: Number(outForm.rejected_qty),
        wastage_qty: Number(outForm.wastage_qty),
        labor_hours: Number(outForm.labor_hours),
        labor_cost: Number(outForm.labor_cost),
        material_cost: Number(outForm.material_cost),
        transfer_to_warehouse_id: outForm.transfer_to_warehouse_id ? Number(outForm.transfer_to_warehouse_id) : null,
      }),
    });
    setOutputWo(null);
    notify('Work order production output & cost updated.');
    loadAll();
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5 rounded-xl bg-slate-200/70 p-1">
          <button onClick={() => setTab('work-orders')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === 'work-orders' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
            Work Orders &amp; Efficiency
          </button>
          <button onClick={() => setTab('boms')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === 'boms' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
            Bills of Materials (BOM)
          </button>
        </div>

        {can(user, 'production', 'create') && (
          <button onClick={() => setShowWoModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
            <Plus className="h-3.5 w-3.5" /> Schedule Work Order
          </button>
        )}
      </div>

      {tab === 'work-orders' && (
        <SectionCard title="Manufacturing Work Orders" subtitle="Planned vs Actual Output, Wastage, Rejection Rate & Cost per Unit">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">WO No</th>
                  <th className="py-2.5 pr-3">Product / BOM</th>
                  <th className="py-2.5 pr-3">Machine</th>
                  <th className="py-2.5 pr-3 text-right">Planned / Actual</th>
                  <th className="py-2.5 pr-3 text-right">Efficiency</th>
                  <th className="py-2.5 pr-3 text-right">Rej % / Waste</th>
                  <th className="py-2.5 pr-3 text-right">Cost / Unit</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workOrders.map((wo) => (
                  <tr key={wo.id}>
                    <td className="py-2.5 pr-3 font-semibold">{wo.wo_no}</td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900">{wo.finished_item_name}</div>
                      <div className="text-[11px] text-slate-500">{wo.bom_code}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{wo.machine_name || '-'}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{wo.planned_qty} / <strong>{wo.actual_qty}</strong></td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{wo.efficiency_pct}%</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{wo.rejection_rate_pct}% / {wo.wastage_qty}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{formatInr(wo.cost_per_unit)}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={wo.status} /></td>
                    <td className="py-2.5">
                      {can(user, 'production', 'edit') && (
                        <button
                          onClick={() => {
                            setOutputWo(wo);
                            setOutForm({
                              actual_qty: wo.actual_qty || wo.planned_qty,
                              rejected_qty: wo.rejected_qty || 0,
                              wastage_qty: wo.wastage_qty || 0,
                              labor_hours: wo.labor_hours || 8,
                              labor_cost: wo.labor_cost || 15000,
                              material_cost: wo.material_cost || 50000,
                              status: wo.status === 'planned' ? 'in_progress' : wo.status,
                              transfer_to_warehouse_id: '',
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                        >
                          <PlayCircle className="h-3 w-3" /> Update Output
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

      {tab === 'boms' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {boms.map((b) => (
            <SectionCard key={b.id} title={`${b.bom_code} — ${b.name}`} subtitle={`Finished SKU: ${b.finished_sku} | Batch Qty: ${b.standard_batch_qty}`}>
              <div className="space-y-1.5 text-xs">
                <div className="text-slate-500">Labor: {formatInr(b.labor_cost_per_unit)}/unit • Overhead: {formatInr(b.overhead_cost_per_unit)}/unit</div>
                <div className="mt-2 divide-y divide-slate-100 border-t border-slate-100 pt-2">
                  {b.components?.map((c: any) => (
                    <div key={c.id} className="py-1.5 flex justify-between">
                      <span>{c.sku} — {c.item_name}</span>
                      <span className="font-semibold tabular-nums">{c.qty_per_batch} {c.unit} ({c.wastage_pct}% waste)</span>
                    </div>
                  ))}
                </div>
              </div>
            </SectionCard>
          ))}
        </div>
      )}

      <Modal open={showWoModal} onClose={() => setShowWoModal(false)} title="Schedule Production Work Order">
        <form onSubmit={createWo} className="space-y-3 text-xs">
          <select required value={woForm.bom_id} onChange={(e) => setWoForm({ ...woForm, bom_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select BOM</option>
            {boms.map((b) => <option key={b.id} value={b.id}>{b.bom_code} — {b.finished_item_name}</option>)}
          </select>
          <select value={woForm.machine_id} onChange={(e) => setWoForm({ ...woForm, machine_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Allocate Machine (Optional)</option>
            {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}
          </select>
          <input type="number" min={1} required placeholder="Planned Qty" value={woForm.planned_qty} onChange={(e) => setWoForm({ ...woForm, planned_qty: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" value={woForm.planned_start} onChange={(e) => setWoForm({ ...woForm, planned_start: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="date" value={woForm.planned_end} onChange={(e) => setWoForm({ ...woForm, planned_end: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Create Work Order</button>
        </form>
      </Modal>

      <Modal open={Boolean(outputWo)} onClose={() => setOutputWo(null)} title={`Record Production Output — ${outputWo?.wo_no || ''}`}>
        <form onSubmit={submitOutput} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Actual Qty</label>
              <input type="number" min={0} value={outForm.actual_qty} onChange={(e) => setOutForm({ ...outForm, actual_qty: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Rejected Qty</label>
              <input type="number" min={0} value={outForm.rejected_qty} onChange={(e) => setOutForm({ ...outForm, rejected_qty: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Wastage Qty</label>
              <input type="number" min={0} value={outForm.wastage_qty} onChange={(e) => setOutForm({ ...outForm, wastage_qty: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Labor Hours</label>
              <input type="number" min={0} value={outForm.labor_hours} onChange={(e) => setOutForm({ ...outForm, labor_hours: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Labor Cost</label>
              <input type="number" min={0} value={outForm.labor_cost} onChange={(e) => setOutForm({ ...outForm, labor_cost: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Material Cost</label>
              <input type="number" min={0} value={outForm.material_cost} onChange={(e) => setOutForm({ ...outForm, material_cost: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
          </div>
          <select value={outForm.status} onChange={(e) => setOutForm({ ...outForm, status: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="in_progress">In Progress</option>
            <option value="qc_pending">QC Pending</option>
            <option value="rework">Rework Required</option>
            <option value="completed">Completed</option>
          </select>
          {outForm.status === 'completed' && (
            <select value={outForm.transfer_to_warehouse_id} onChange={(e) => setOutForm({ ...outForm, transfer_to_warehouse_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="">Optional: Transfer Finished Goods to Warehouse</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          )}
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Production Progress</button>
        </form>
      </Modal>
    </div>
  );
};
