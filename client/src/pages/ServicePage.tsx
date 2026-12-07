import React, { useCallback, useEffect, useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { api, can } from '../lib/api';
import type { AuthUser } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const ServicePage: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [tickets, setTickets] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ customer_id: '', ticket_type: 'complaint', subject: '', description: '', priority: 'medium', warranty_status: 'in_warranty', visit_date: '' });

  const loadAll = useCallback(async () => {
    const [t, c] = await Promise.all([
      api<{ tickets: any[] }>('/operations/service'),
      api<{ customers: any[] }>('/crm/customers').catch(() => ({ customers: [] })),
    ]);
    setTickets(t.tickets);
    setCustomers(c.customers);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        {can(user, 'service', 'create') && (
          <button onClick={() => setShowModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" /> Log Service / Complaint
          </button>
        )}
      </div>

      <SectionCard title="Customer Complaints, Installations & Warranty Service">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 pr-3">Ticket No</th>
                <th className="py-2.5 pr-3">Type</th>
                <th className="py-2.5 pr-3">Customer</th>
                <th className="py-2.5 pr-3">Subject</th>
                <th className="py-2.5 pr-3">Warranty</th>
                <th className="py-2.5 pr-3">Engineer</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 pr-3 font-semibold">{t.ticket_no}</td>
                  <td className="py-2.5 pr-3 capitalize">{t.ticket_type.replace('_', ' ')}</td>
                  <td className="py-2.5 pr-3">{t.customer_name}</td>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-900">{t.subject}</div>
                    {t.visit_report && <div className="text-[11px] text-slate-500">{t.visit_report}</div>}
                  </td>
                  <td className="py-2.5 pr-3"><StatusBadge status={t.warranty_status} /></td>
                  <td className="py-2.5 pr-3">{t.engineer_name || '-'}</td>
                  <td className="py-2.5 pr-3"><StatusBadge status={t.status} /></td>
                  <td className="py-2.5">
                    {t.status !== 'resolved' && t.status !== 'closed' && can(user, 'service', 'edit') && (
                      <button
                        onClick={async () => {
                          await api(`/operations/service/${t.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'resolved', visit_report: 'Site service completed and verified with customer', feedback_rating: 5 }),
                          });
                          loadAll();
                        }}
                        className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Resolve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <Modal open={showModal} onClose={() => setShowModal(false)} title="Create Service Request / Installation">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/operations/service', {
              method: 'POST',
              body: JSON.stringify({ ...form, customer_id: Number(form.customer_id) }),
            });
            setShowModal(false);
            loadAll();
          }}
          className="space-y-3 text-xs"
        >
          <select required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Customer</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-3">
            <select value={form.ticket_type} onChange={(e) => setForm({ ...form, ticket_type: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="complaint">Complaint</option>
              <option value="installation">Installation</option>
              <option value="preventive_service">Preventive Service</option>
              <option value="warranty">Warranty Claim</option>
            </select>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <select value={form.warranty_status} onChange={(e) => setForm({ ...form, warranty_status: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="in_warranty">In Warranty</option>
              <option value="amc">AMC</option>
              <option value="out_of_warranty">Out of Warranty</option>
            </select>
          </div>
          <input required placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <textarea placeholder="Issue / Installation Details" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" rows={3} />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Log Service Ticket</button>
        </form>
      </Modal>
    </div>
  );
};
