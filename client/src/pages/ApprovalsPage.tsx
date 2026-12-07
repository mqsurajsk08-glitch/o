import React, { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { api, can, formatInr } from '../lib/api';
import type { AuthUser } from '../types/erp';
import { SectionCard, StatusBadge } from '../components/UiKit';

export const ApprovalsPage: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [approvals, setApprovals] = useState<any[]>([]);
  const [comments, setComments] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState('');

  const loadAll = useCallback(async () => {
    const res = await api<{ approvals: any[] }>('/approvals');
    setApprovals(res.approvals);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const decide = async (id: number, decision: 'approved' | 'rejected') => {
    await api(`/approvals/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, comments: comments[id] || '' }),
    });
    setMsg(`Request ${decision}.`);
    setTimeout(() => setMsg(''), 3500);
    loadAll();
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <SectionCard title="Configurable Approval Workflows" subtitle="Purchase Requisitions, POs, Quotations, Sales Orders, Expenses, Leaves & Project Budgets">
        <div className="space-y-3">
          {approvals.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-900">{a.entity_ref}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">{a.module}</span>
                  <StatusBadge status={a.status} />
                </div>
                <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                <p className="text-xs text-slate-500">
                  Requester: <strong>{a.requester_name}</strong> • Date: {a.request_date}
                  {a.amount > 0 ? ` • Value: ${formatInr(a.amount)}` : ''}
                </p>
                {a.approver_name && (
                  <p className="text-xs text-slate-600">
                    Decision by <strong>{a.approver_name}</strong> at {a.action_at} {a.comments ? `— "${a.comments}"` : ''}
                  </p>
                )}
              </div>

              {a.status === 'pending' && can(user, 'approvals', 'approve') && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    placeholder="Approval comments..."
                    value={comments[a.id] || ''}
                    onChange={(e) => setComments({ ...comments, [a.id]: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-48"
                  />
                  <button
                    onClick={() => decide(a.id, 'approved')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => decide(a.id, 'rejected')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    <X className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
};
