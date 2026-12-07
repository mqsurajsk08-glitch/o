import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Wrench, CheckCircle2, Sparkles } from 'lucide-react';
import { api, can, formatInr } from '../lib/api';
import type { AuthUser, OrgMeta } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const MaintenancePage: React.FC<{ user: AuthUser; orgMeta: OrgMeta | null }> = ({ user, orgMeta }) => {
  const [machines, setMachines] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [showMachineModal, setShowMachineModal] = useState(false);
  const [showLogModal, setShowLogModal] = useState(false);

  const [mForm, setMForm] = useState({ machine_code: '', name: '', model: '', manufacturer: '', business_unit_id: '', next_service_date: '' });
  const [lForm, setLForm] = useState({ machine_id: '', maintenance_type: 'breakdown', downtime_hours: 4, spare_parts_cost: 0, labor_cost: 0, issue_description: '' });

  const loadAll = useCallback(async () => {
    const [m, l] = await Promise.all([
      api<{ machines: any[] }>('/operations/machines'),
      api<{ logs: any[] }>('/operations/maintenance-logs'),
    ]);
    setMachines(m.machines);
    setLogs(l.logs);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const notify = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 4000);
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {can(user, 'maintenance', 'create') && (
          <>
            <button onClick={() => setShowMachineModal(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
              <Plus className="h-3.5 w-3.5" /> Register Machine
            </button>
            <button onClick={() => setShowLogModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
              <Wrench className="h-3.5 w-3.5" /> Report Breakdown / Schedule PM
            </button>
          </>
        )}
      </div>

      <SectionCard title="Industrial Machinery Registry & AI7 Predictive Risk" subtitle="Specs, runtime, downtime and advisory predictive failure risk">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 pr-3">Code</th>
                <th className="py-2.5 pr-3">Machine</th>
                <th className="py-2.5 pr-3">Runtime Hrs</th>
                <th className="py-2.5 pr-3 text-right">Breakdowns</th>
                <th className="py-2.5 pr-3 text-right">Downtime</th>
                <th className="py-2.5 pr-3 text-right">Maint. Cost</th>
                <th className="py-2.5 pr-3">AI Predictive Risk</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {machines.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 pr-3 font-semibold">{m.machine_code}</td>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-900">{m.name}</div>
                    <div className="text-[11px] text-slate-500">{m.manufacturer} {m.model}</div>
                  </td>
                  <td className="py-2.5 pr-3 tabular-nums">{m.runtime_hours} h</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-semibold">{m.breakdown_count}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{m.total_downtime_hours} h</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{formatInr(m.total_maintenance_cost)}</td>
                  <td className="py-2.5 pr-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                      <Sparkles className="h-3 w-3 text-sky-600" />
                      {m.ai_predictive_risk_score}% ({m.ai_predictive_risk_level})
                    </span>
                  </td>
                  <td className="py-2.5"><StatusBadge status={m.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Maintenance Requests & Breakdown Logs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 pr-3">Machine</th>
                <th className="py-2.5 pr-3">Type</th>
                <th className="py-2.5 pr-3">Issue</th>
                <th className="py-2.5 pr-3 text-right">Downtime</th>
                <th className="py-2.5 pr-3 text-right">Total Cost</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-3 font-semibold">{l.machine_code} — {l.machine_name}</td>
                  <td className="py-2.5 pr-3"><StatusBadge status={l.maintenance_type} /></td>
                  <td className="py-2.5 pr-3">{l.issue_description}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{l.downtime_hours} h</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{formatInr(l.total_cost)}</td>
                  <td className="py-2.5 pr-3"><StatusBadge status={l.status} /></td>
                  <td className="py-2.5">
                    {l.status !== 'completed' && can(user, 'maintenance', 'edit') && (
                      <button
                        onClick={async () => {
                          await api(`/operations/maintenance-logs/${l.id}/complete`, { method: 'PATCH', body: JSON.stringify({ resolution_notes: 'Resolved and tested' }) });
                          notify('Maintenance marked completed; machine operational.');
                          loadAll();
                        }}
                        className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <Modal open={showMachineModal} onClose={() => setShowMachineModal(false)} title="Register Machine">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/operations/machines', {
              method: 'POST',
              body: JSON.stringify({ ...mForm, business_unit_id: mForm.business_unit_id ? Number(mForm.business_unit_id) : null }),
            });
            setShowMachineModal(false);
            notify('Machine registered.');
            loadAll();
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Machine Code" value={mForm.machine_code} onChange={(e) => setMForm({ ...mForm, machine_code: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <select value={mForm.business_unit_id} onChange={(e) => setMForm({ ...mForm, business_unit_id: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="">Business Unit</option>
              {orgMeta?.businessUnits.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <input required placeholder="Machine Name" value={mForm.name} onChange={(e) => setMForm({ ...mForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="Manufacturer" value={mForm.manufacturer} onChange={(e) => setMForm({ ...mForm, manufacturer: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="Model" value={mForm.model} onChange={(e) => setMForm({ ...mForm, model: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Machine</button>
        </form>
      </Modal>

      <Modal open={showLogModal} onClose={() => setShowLogModal(false)} title="Log Maintenance / Breakdown">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/operations/maintenance-logs', {
              method: 'POST',
              body: JSON.stringify({
                ...lForm,
                machine_id: Number(lForm.machine_id),
                downtime_hours: Number(lForm.downtime_hours),
                spare_parts_cost: Number(lForm.spare_parts_cost),
                labor_cost: Number(lForm.labor_cost),
              }),
            });
            setShowLogModal(false);
            notify('Maintenance request logged.');
            loadAll();
          }}
          className="space-y-3 text-xs"
        >
          <select required value={lForm.machine_id} onChange={(e) => setLForm({ ...lForm, machine_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Machine</option>
            {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}
          </select>
          <select value={lForm.maintenance_type} onChange={(e) => setLForm({ ...lForm, maintenance_type: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="breakdown">Breakdown</option>
            <option value="preventive">Preventive Maintenance</option>
            <option value="predictive">Predictive Intervention</option>
          </select>
          <input required placeholder="Issue / Scope Description" value={lForm.issue_description} onChange={(e) => setLForm({ ...lForm, issue_description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-3 gap-3">
            <input type="number" placeholder="Downtime Hrs" value={lForm.downtime_hours} onChange={(e) => setLForm({ ...lForm, downtime_hours: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" placeholder="Spares Cost" value={lForm.spare_parts_cost} onChange={(e) => setLForm({ ...lForm, spare_parts_cost: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" placeholder="Labor Cost" value={lForm.labor_cost} onChange={(e) => setLForm({ ...lForm, labor_cost: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Submit Request</button>
        </form>
      </Modal>
    </div>
  );
};
