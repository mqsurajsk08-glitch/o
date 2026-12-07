import React, { useCallback, useEffect, useState } from 'react';
import { Plus, FolderKanban, Upload, CheckCircle2, FileText } from 'lucide-react';
import { api, can, downloadFile, formatInr } from '../lib/api';
import type { AuthUser, OrgMeta } from '../types/erp';
import { KpiCard, Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const ProjectsPage: React.FC<{ user: AuthUser; orgMeta: OrgMeta | null }> = ({ user, orgMeta }) => {
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [docs, setDocs] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  const [showNewModal, setShowNewModal] = useState(false);
  const [newForm, setNewForm] = useState({ name: '', customer_id: '', business_unit_id: '', start_date: new Date().toISOString().slice(0, 10), contract_value: 2500000, approved_budget: 1800000 });
  const [taskTitle, setTaskTitle] = useState('');
  const [mileForm, setMileForm] = useState({ title: '', due_date: '', weight_pct: 20 });
  const [contrForm, setContrForm] = useState({ contractor_name: '', scope: '', contract_amount: 0 });
  const [expForm, setExpForm] = useState({ expense_type: 'site', description: '', amount: 0 });
  const [siteForm, setSiteForm] = useState({ progress_pct: 75, summary: '', issues: '' });

  const loadProjects = useCallback(async () => {
    const res = await api<{ projects: any[] }>('/projects');
    setProjects(res.projects);
    if (!selectedId && res.projects.length > 0) {
      setSelectedId(res.projects[0].id);
    }
  }, [selectedId]);

  const loadDetail = useCallback(async (id: number) => {
    const [d, docRes] = await Promise.all([
      api<any>(`/projects/${id}`),
      api<{ documents: any[] }>(`/documents?module=projects&entityId=${id}`),
    ]);
    setDetail(d);
    setDocs(docRes.documents);
    setSiteForm((s) => ({ ...s, progress_pct: d.project.completion_pct || 0 }));
  }, []);

  useEffect(() => {
    loadProjects().catch(() => {});
    api<{ customers: any[] }>('/crm/customers').then((r) => setCustomers(r.customers)).catch(() => {});
  }, [loadProjects]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId).catch(() => {});
  }, [selectedId, loadDetail]);

  const notify = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 4000);
  };

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api<{ id: number }>('/projects', {
      method: 'POST',
      body: JSON.stringify({
        ...newForm,
        customer_id: Number(newForm.customer_id),
        business_unit_id: newForm.business_unit_id ? Number(newForm.business_unit_id) : null,
        contract_value: Number(newForm.contract_value),
        approved_budget: Number(newForm.approved_budget),
      }),
    });
    setShowNewModal(false);
    notify('Project created and budget submitted for approval.');
    await loadProjects();
    setSelectedId(res.id);
  };

  const uploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedId) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('module', 'projects');
    fd.append('entityType', 'project');
    fd.append('entityId', String(selectedId));
    await api('/documents/upload', { method: 'POST', body: fd });
    notify(`Uploaded ${file.name}`);
    loadDetail(selectedId);
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {projects.map((p) => (
            <button
              key={p.id}
              onClick={() => setSelectedId(p.id)}
              className={`rounded-xl border px-3.5 py-2 text-left text-xs transition ${
                selectedId === p.id ? 'border-slate-900 bg-slate-900 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              <div className="font-bold">{p.project_code}</div>
              <div className={`text-[11px] truncate max-w-[200px] ${selectedId === p.id ? 'text-slate-300' : 'text-slate-500'}`}>{p.name}</div>
            </button>
          ))}
        </div>

        {can(user, 'projects', 'create') && (
          <button onClick={() => setShowNewModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800">
            <Plus className="h-3.5 w-3.5" /> Register Project
          </button>
        )}
      </div>

      {detail?.project && (
        <div className="space-y-5">
          {/* Project Dashboard Header */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-sky-700">{detail.project.project_code}</span>
                  <StatusBadge status={detail.project.status} />
                  {detail.project.actual_expenditure > detail.project.approved_budget && <StatusBadge status="overdue" />}
                </div>
                <h2 className="mt-1 text-lg font-bold text-slate-900">{detail.project.name}</h2>
                <p className="text-xs text-slate-500">
                  Client: {detail.project.customer_name} • PM: {detail.project.manager_name} • BU: {detail.project.business_unit_name || '-'}
                </p>
              </div>
              {detail.project.status !== 'completed' && can(user, 'projects', 'approve') && (
                <button
                  onClick={async () => {
                    await api(`/projects/${detail.project.id}/complete`, { method: 'POST' });
                    notify('Project completion approved.');
                    loadProjects();
                    loadDetail(detail.project.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  <CheckCircle2 className="h-4 w-4" /> Approve Completion
                </button>
              )}
            </div>
          </div>

          {/* 9 Required Project Dashboard Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <KpiCard title="Total Project Value" value={formatInr(detail.project.contract_value)} icon={<FolderKanban className="h-4 w-4" />} accent="sky" />
            <KpiCard title="Approved Budget" value={formatInr(detail.project.approved_budget)} subtitle={`Approval: ${detail.project.budget_approval_status}`} icon={<FolderKanban className="h-4 w-4" />} accent="indigo" />
            <KpiCard
              title="Actual Expenditure"
              value={formatInr(detail.project.actual_expenditure)}
              subtitle={`Mat: ${formatInr(detail.project.material_cost)} | Lab: ${formatInr(detail.project.labor_cost)}`}
              icon={<FolderKanban className="h-4 w-4" />}
              accent={detail.project.actual_expenditure > detail.project.approved_budget ? 'rose' : 'amber'}
            />
            <KpiCard
              title="Completion & Pending"
              value={`${detail.project.completion_pct}%`}
              subtitle={`${detail.project.pending_activities} pending activities`}
              icon={<FolderKanban className="h-4 w-4" />}
              accent="emerald"
            />
            <KpiCard
              title="Expected vs Actual Profit"
              value={formatInr(detail.project.actual_profit)}
              subtitle={`Expected: ${formatInr(detail.project.expected_profit)}`}
              icon={<FolderKanban className="h-4 w-4" />}
              accent={detail.project.actual_profit >= detail.project.expected_profit ? 'emerald' : 'amber'}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Tasks & Milestones */}
            <SectionCard title="Project Milestones & Tasks">
              <div className="space-y-3">
                {detail.milestones?.map((m: any) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{m.title}</span>
                      <span className="ml-2 text-slate-500">({m.weight_pct}% • Due {m.due_date || 'TBD'})</span>
                    </div>
                    {can(user, 'projects', 'edit') ? (
                      <select
                        value={m.status}
                        onChange={async (e) => {
                          await api(`/projects/${detail.project.id}/milestones/${m.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                          loadDetail(detail.project.id);
                        }}
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px]"
                      >
                        <option value="pending">pending</option>
                        <option value="in_progress">in_progress</option>
                        <option value="completed">completed</option>
                      </select>
                    ) : (
                      <StatusBadge status={m.status} />
                    )}
                  </div>
                ))}

                {can(user, 'projects', 'edit') && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!mileForm.title.trim()) return;
                      await api(`/projects/${detail.project.id}/milestones`, {
                        method: 'POST',
                        body: JSON.stringify({ ...mileForm, weight_pct: Number(mileForm.weight_pct), due_date: mileForm.due_date || undefined }),
                      });
                      setMileForm({ title: '', due_date: '', weight_pct: 20 });
                      notify('Milestone added.');
                      loadDetail(detail.project.id);
                    }}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
                  >
                    <input required placeholder="New Milestone..." value={mileForm.title} onChange={(e) => setMileForm({ ...mileForm, title: e.target.value })} className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5" />
                    <input type="date" value={mileForm.due_date} onChange={(e) => setMileForm({ ...mileForm, due_date: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5" />
                    <div className="flex gap-1">
                      <input type="number" min={1} max={100} value={mileForm.weight_pct} onChange={(e) => setMileForm({ ...mileForm, weight_pct: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-2 py-1.5" title="Weight %" />
                      <button type="submit" className="rounded-lg bg-slate-900 px-2.5 font-semibold text-white">+</button>
                    </div>
                  </form>
                )}

                <div className="border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold text-slate-700 mb-2">Contractors</p>
                  {can(user, 'projects', 'edit') && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!contrForm.contractor_name.trim()) return;
                        await api(`/projects/${detail.project.id}/contractors`, {
                          method: 'POST',
                          body: JSON.stringify({ ...contrForm, contract_amount: Number(contrForm.contract_amount) }),
                        });
                        setContrForm({ contractor_name: '', scope: '', contract_amount: 0 });
                        notify('Contractor added to project.');
                        loadDetail(detail.project.id);
                      }}
                      className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-2 text-xs"
                    >
                      <input required placeholder="Contractor name" value={contrForm.contractor_name} onChange={(e) => setContrForm({ ...contrForm, contractor_name: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5" />
                      <input placeholder="Scope of work" value={contrForm.scope} onChange={(e) => setContrForm({ ...contrForm, scope: e.target.value })} className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5" />
                      <div className="flex gap-1">
                        <input type="number" min={0} placeholder="Amount" value={contrForm.contract_amount || ''} onChange={(e) => setContrForm({ ...contrForm, contract_amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-2 py-1.5" />
                        <button type="submit" className="rounded-lg bg-slate-900 px-2.5 font-semibold text-white">+</button>
                      </div>
                    </form>
                  )}
                  <div className="space-y-1">
                    {detail.contractors?.map((c: any) => (
                      <div key={c.id} className="flex justify-between rounded bg-slate-50 px-2.5 py-1.5 text-xs">
                        <span><strong>{c.contractor_name}</strong>{c.scope ? ` — ${c.scope}` : ''}</span>
                        <span className="font-semibold tabular-nums">{formatInr(c.contract_amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold text-slate-700 mb-2">Tasks</p>
                  {can(user, 'projects', 'edit') && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!taskTitle.trim()) return;
                        await api(`/projects/${detail.project.id}/tasks`, { method: 'POST', body: JSON.stringify({ title: taskTitle }) });
                        setTaskTitle('');
                        loadDetail(detail.project.id);
                      }}
                      className="flex gap-2 mb-3"
                    >
                      <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add site/engineering task..." className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
                      <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">Add</button>
                    </form>
                  )}
                  <div className="divide-y divide-slate-100">
                    {detail.tasks?.map((t: any) => (
                      <div key={t.id} className="py-2 flex items-center justify-between text-xs gap-2">
                        <div>
                          <div className="font-medium text-slate-900">{t.title}</div>
                          <div className="text-[11px] text-slate-500">{t.assigned_name || 'Unassigned'} • {t.logged_hours}h</div>
                        </div>
                        <select
                          disabled={!can(user, 'projects', 'edit')}
                          value={t.status}
                          onChange={async (e) => {
                            await api(`/projects/${detail.project.id}/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                            loadDetail(detail.project.id);
                          }}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px] bg-white"
                        >
                          <option value="todo">To Do</option>
                          <option value="in_progress">In Progress</option>
                          <option value="done">Done</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </SectionCard>

            {/* Site Progress, Expenses & Document Uploads */}
            <div className="space-y-5">
              <SectionCard title="Record Site Progress Report">
                {can(user, 'projects', 'edit') && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api(`/projects/${detail.project.id}/site-reports`, { method: 'POST', body: JSON.stringify(siteForm) });
                      notify('Site progress report updated.');
                      loadProjects();
                      loadDetail(detail.project.id);
                    }}
                    className="space-y-2.5 text-xs mb-4"
                  >
                    <div className="flex items-center gap-3">
                      <label className="text-slate-600 font-semibold">Completion %:</label>
                      <input type="number" min={0} max={100} value={siteForm.progress_pct} onChange={(e) => setSiteForm({ ...siteForm, progress_pct: Number(e.target.value) })} className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5" />
                    </div>
                    <input required placeholder="Daily site progress summary" value={siteForm.summary} onChange={(e) => setSiteForm({ ...siteForm, summary: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-1.5" />
                    <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white">Log Site Report</button>
                  </form>
                )}
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {detail.siteReports?.map((sr: any) => (
                    <div key={sr.id} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                      <div className="flex justify-between font-semibold text-slate-900">
                        <span>{sr.report_date} ({sr.progress_pct}%)</span>
                        <span className="text-slate-500">{sr.reporter_name}</span>
                      </div>
                      <p className="mt-1 text-slate-700">{sr.summary}</p>
                    </div>
                  ))}
                </div>
              </SectionCard>

              <SectionCard
                title="Project Expenses & Documents"
                actions={
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" /> Upload Drawing / Doc
                    <input type="file" className="hidden" onChange={uploadDoc} />
                  </label>
                }
              >
                {can(user, 'projects', 'edit') && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api(`/projects/${detail.project.id}/expenses`, {
                        method: 'POST',
                        body: JSON.stringify({ ...expForm, amount: Number(expForm.amount) }),
                      });
                      setExpForm({ expense_type: 'site', description: '', amount: 0 });
                      notify('Project expense posted.');
                      loadProjects();
                      loadDetail(detail.project.id);
                    }}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-3 text-xs"
                  >
                    <select value={expForm.expense_type} onChange={(e) => setExpForm({ ...expForm, expense_type: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5 bg-white">
                      <option value="material">Material</option>
                      <option value="labor">Labor</option>
                      <option value="contractor">Contractor</option>
                      <option value="site">Site Expense</option>
                      <option value="transport">Transport</option>
                    </select>
                    <input required placeholder="Description" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5" />
                    <div className="flex gap-1.5">
                      <input type="number" min={1} required placeholder="Amount" value={expForm.amount || ''} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-2 py-1.5" />
                      <button type="submit" className="rounded-lg bg-slate-900 px-2.5 font-semibold text-white">+</button>
                    </div>
                  </form>
                )}

                {docs.length > 0 && (
                  <div className="mb-3 space-y-1">
                    {docs.map((d) => (
                      <button
                        key={d.id}
                        onClick={() => downloadFile(`/documents/${d.id}/download`, d.file_name)}
                        className="flex w-full items-center justify-between rounded bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900 hover:bg-sky-100"
                      >
                        <span className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> {d.file_name}</span>
                        <span className="text-[11px]">{Math.round(d.file_size / 1024)} KB</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="divide-y divide-slate-100 text-xs">
                  {detail.expenses?.map((ex: any) => (
                    <div key={ex.id} className="py-1.5 flex justify-between">
                      <span><StatusBadge status={ex.expense_type} /> {ex.description}</span>
                      <span className="font-semibold tabular-nums">{formatInr(ex.amount)}</span>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          </div>
        </div>
      )}

      <Modal open={showNewModal} onClose={() => setShowNewModal(false)} title="Register Engineering / Water Treatment Project">
        <form onSubmit={createProject} className="space-y-3 text-xs">
          <input required placeholder="Project Name (e.g. 200 KLD STP Plant)" value={newForm.name} onChange={(e) => setNewForm({ ...newForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <select required value={newForm.customer_id} onChange={(e) => setNewForm({ ...newForm, customer_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Customer</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={newForm.business_unit_id} onChange={(e) => setNewForm({ ...newForm, business_unit_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Business Unit</option>
            {orgMeta?.businessUnits.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-3">
            <input type="date" required value={newForm.start_date} onChange={(e) => setNewForm({ ...newForm, start_date: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" required placeholder="Contract Value" value={newForm.contract_value} onChange={(e) => setNewForm({ ...newForm, contract_value: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" required placeholder="Approved Budget" value={newForm.approved_budget} onChange={(e) => setNewForm({ ...newForm, approved_budget: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Register Project &amp; Submit Budget</button>
        </form>
      </Modal>
    </div>
  );
};
