import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ArrowRight, FileCheck, Search } from 'lucide-react';
import { api, can, formatInr } from '../lib/api';
import type { AuthUser, OrgMeta } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';
import { BarChart } from '../components/Charts';

export const CrmPage: React.FC<{ user: AuthUser; orgMeta: OrgMeta | null }> = ({ user, orgMeta }) => {
  const [tab, setTab] = useState<'leads' | 'enquiries' | 'quotations' | 'orders' | 'customers' | 'pipeline'>('quotations');
  const [customers, setCustomers] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [enquiries, setEnquiries] = useState<any[]>([]);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [pipeline, setPipeline] = useState<{ stages: any[]; salespersonPerf: any[] }>({ stages: [], salespersonPerf: [] });
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');

  // Modals
  const [showCustModal, setShowCustModal] = useState(false);
  const [showLeadModal, setShowLeadModal] = useState(false);
  const [showQuoteModal, setShowQuoteModal] = useState(false);

  const [custForm, setCustForm] = useState({ name: '', gstin: '', contact_person: '', phone: '', city: '', state: '', business_unit_id: '' });
  const [leadForm, setLeadForm] = useState({ company_name: '', contact_name: '', phone: '', source: 'website', estimated_value: 500000, business_unit_id: '', next_followup_date: '' });
  const [quoteForm, setQuoteForm] = useState({ customer_id: '', business_unit_id: '', valid_until: '', notes: '', description: '', qty: 1, unit_price: 100000, gst_rate: 18 });

  const loadAll = useCallback(async () => {
    const [c, l, e, q, o, p] = await Promise.all([
      api<{ customers: any[] }>(`/crm/customers?q=${encodeURIComponent(search)}`),
      api<{ leads: any[] }>('/crm/leads'),
      api<{ enquiries: any[] }>('/crm/enquiries'),
      api<{ quotations: any[] }>('/crm/quotations'),
      api<{ salesOrders: any[] }>('/crm/sales-orders'),
      api<{ stages: any[]; salespersonPerf: any[] }>('/crm/pipeline-summary'),
    ]);
    setCustomers(c.customers);
    setLeads(l.leads);
    setEnquiries(e.enquiries);
    setQuotations(q.quotations);
    setOrders(o.salesOrders);
    setPipeline(p);
  }, [search]);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const notify = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(''), 4000);
  };

  const createCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/crm/customers', {
      method: 'POST',
      body: JSON.stringify({ ...custForm, business_unit_id: custForm.business_unit_id ? Number(custForm.business_unit_id) : null }),
    });
    setShowCustModal(false);
    setCustForm({ name: '', gstin: '', contact_person: '', phone: '', city: '', state: '', business_unit_id: '' });
    notify('Customer created successfully.');
    loadAll();
  };

  const createLead = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/crm/leads', {
      method: 'POST',
      body: JSON.stringify({
        ...leadForm,
        estimated_value: Number(leadForm.estimated_value),
        business_unit_id: leadForm.business_unit_id ? Number(leadForm.business_unit_id) : null,
      }),
    });
    setShowLeadModal(false);
    notify('Lead added to CRM pipeline.');
    loadAll();
  };

  const createQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/crm/quotations', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: Number(quoteForm.customer_id),
        business_unit_id: quoteForm.business_unit_id ? Number(quoteForm.business_unit_id) : null,
        valid_until: quoteForm.valid_until || undefined,
        notes: quoteForm.notes,
        items: [{ description: quoteForm.description, qty: Number(quoteForm.qty), unit_price: Number(quoteForm.unit_price), gst_rate: Number(quoteForm.gst_rate) }],
      }),
    });
    setShowQuoteModal(false);
    notify('Quotation created and submitted for approval.');
    loadAll();
  };

  const convertToOrder = async (qtId: number) => {
    try {
      const res = await api<{ so_no: string }>(`/crm/quotations/${qtId}/convert-to-order`, { method: 'POST' });
      notify(`Converted to Sales Order ${res.so_no}`);
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Conversion failed');
    }
  };

  const createInvoiceFromSo = async (soId: number) => {
    try {
      const res = await api<{ invoice_no: string }>(`/crm/sales-orders/${soId}/create-invoice`, { method: 'POST' });
      notify(`Generated Sales Invoice ${res.invoice_no}`);
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invoice generation failed');
    }
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-200/70 p-1">
          {(['quotations', 'orders', 'leads', 'enquiries', 'customers', 'pipeline'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can(user, 'crm', 'create') && (
            <>
              <button onClick={() => setShowLeadModal(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Plus className="h-3.5 w-3.5" /> New Lead
              </button>
              <button onClick={() => setShowCustModal(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Plus className="h-3.5 w-3.5" /> New Customer
              </button>
              <button onClick={() => setShowQuoteModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
                <Plus className="h-3.5 w-3.5" /> New Quotation
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'quotations' && (
        <SectionCard title="Quotations & Approval Workflow" subtitle="Lead → Enquiry → Quotation → Approval → Sales Order">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Quote No</th>
                  <th className="py-2.5 pr-3">Customer</th>
                  <th className="py-2.5 pr-3">Business Unit</th>
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3 text-right">Total (incl. GST)</th>
                  <th className="py-2.5 pr-3">Approval</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quotations.map((q) => (
                  <tr key={q.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{q.quotation_no}</td>
                    <td className="py-2.5 pr-3">{q.customer_name}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{q.business_unit_name || '-'}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{q.quote_date}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatInr(q.total_amount)}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={q.approval_status} /></td>
                    <td className="py-2.5 pr-3"><StatusBadge status={q.status} /></td>
                    <td className="py-2.5">
                      {q.approval_status === 'approved' && q.status !== 'converted' && can(user, 'crm', 'create') && (
                        <button
                          onClick={() => convertToOrder(q.id)}
                          className="inline-flex items-center gap-1 rounded bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                        >
                          Convert to SO <ArrowRight className="h-3 w-3" />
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

      {tab === 'orders' && (
        <SectionCard title="Sales Orders & Dispatch Tracking">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">SO No</th>
                  <th className="py-2.5 pr-3">Customer</th>
                  <th className="py-2.5 pr-3">Order Date</th>
                  <th className="py-2.5 pr-3 text-right">Total Amount</th>
                  <th className="py-2.5 pr-3">Delivery</th>
                  <th className="py-2.5 pr-3">Salesperson</th>
                  <th className="py-2.5">Billing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((so) => (
                  <tr key={so.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{so.so_no}</td>
                    <td className="py-2.5 pr-3">{so.customer_name}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{so.order_date}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatInr(so.total_amount)}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={so.delivery_status} /></td>
                    <td className="py-2.5 pr-3 text-slate-600">{so.salesperson_name || '-'}</td>
                    <td className="py-2.5">
                      {can(user, 'crm', 'create') && (
                        <button
                          onClick={() => createInvoiceFromSo(so.id)}
                          className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <FileCheck className="h-3 w-3" /> Generate Invoice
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

      {tab === 'leads' && (
        <SectionCard title="Sales Leads & Follow-ups">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Lead No</th>
                  <th className="py-2.5 pr-3">Company</th>
                  <th className="py-2.5 pr-3">Contact</th>
                  <th className="py-2.5 pr-3">Source</th>
                  <th className="py-2.5 pr-3 text-right">Est. Value</th>
                  <th className="py-2.5 pr-3">Next Follow-up</th>
                  <th className="py-2.5">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-3 font-semibold">{l.lead_no}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{l.company_name}</td>
                    <td className="py-2.5 pr-3">{l.contact_name} ({l.phone})</td>
                    <td className="py-2.5 pr-3 capitalize">{l.source}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums font-semibold">{formatInr(l.estimated_value)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{l.next_followup_date || '-'}</td>
                    <td className="py-2.5">
                      <select
                        disabled={!can(user, 'crm', 'edit')}
                        value={l.stage}
                        onChange={async (e) => {
                          await api(`/crm/leads/${l.id}`, { method: 'PATCH', body: JSON.stringify({ stage: e.target.value }) });
                          loadAll();
                        }}
                        className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                      >
                        {['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'].map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'enquiries' && (
        <SectionCard title="Technical Enquiries">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Enquiry No</th>
                  <th className="py-2.5 pr-3">Subject</th>
                  <th className="py-2.5 pr-3">Customer / Lead</th>
                  <th className="py-2.5 pr-3">Requirements</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enquiries.map((eq) => (
                  <tr key={eq.id}>
                    <td className="py-2.5 pr-3 font-semibold">{eq.enquiry_no}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{eq.subject}</td>
                    <td className="py-2.5 pr-3">{eq.customer_name || eq.lead_company || '-'}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{eq.requirements}</td>
                    <td className="py-2.5"><StatusBadge status={eq.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'customers' && (
        <SectionCard
          title="Customer Database & Credit Tracking"
          actions={
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer..."
                className="rounded-lg border border-slate-300 pl-8 pr-3 py-1 text-xs"
              />
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 pr-3">Customer Name</th>
                  <th className="py-2.5 pr-3">GSTIN</th>
                  <th className="py-2.5 pr-3">Contact</th>
                  <th className="py-2.5 pr-3">City</th>
                  <th className="py-2.5 pr-3 text-right">Credit Limit</th>
                  <th className="py-2.5 text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-3 font-semibold">{c.customer_code}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{c.name}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">{c.gstin || '-'}</td>
                    <td className="py-2.5 pr-3">{c.contact_person} • {c.phone}</td>
                    <td className="py-2.5 pr-3">{c.city}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{formatInr(c.credit_limit)}</td>
                    <td className="py-2.5 text-right tabular-nums font-semibold text-amber-700">{formatInr(c.outstanding_balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'pipeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <SectionCard title="Sales Pipeline by Stage" subtitle="Active lead values">
            <BarChart data={pipeline.stages.map((s) => ({ label: `${s.stage.toUpperCase()} (${s.count})`, value: s.value }))} formatValue={formatInr} />
          </SectionCard>
          <SectionCard title="Salesperson Performance" subtitle="Confirmed sales orders">
            <BarChart
              data={pipeline.salespersonPerf.map((s) => ({ label: `${s.full_name} (${s.orders_count} orders)`, value: s.total_sales }))}
              formatValue={formatInr}
              colorClass="bg-emerald-600"
            />
          </SectionCard>
        </div>
      )}

      {/* Modals */}
      <Modal open={showCustModal} onClose={() => setShowCustModal(false)} title="Add Customer">
        <form onSubmit={createCustomer} className="space-y-3 text-xs">
          <input required placeholder="Company / Customer Name" value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="GSTIN" value={custForm.gstin} onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <select value={custForm.business_unit_id} onChange={(e) => setCustForm({ ...custForm, business_unit_id: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="">Business Unit</option>
              {orgMeta?.businessUnits.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input placeholder="Contact Person" value={custForm.contact_person} onChange={(e) => setCustForm({ ...custForm, contact_person: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="Phone" value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="City" value={custForm.city} onChange={(e) => setCustForm({ ...custForm, city: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="State" value={custForm.state} onChange={(e) => setCustForm({ ...custForm, state: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Customer</button>
        </form>
      </Modal>

      <Modal open={showLeadModal} onClose={() => setShowLeadModal(false)} title="Create Sales Lead">
        <form onSubmit={createLead} className="space-y-3 text-xs">
          <input required placeholder="Prospect Company Name" value={leadForm.company_name} onChange={(e) => setLeadForm({ ...leadForm, company_name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Contact Name" value={leadForm.contact_name} onChange={(e) => setLeadForm({ ...leadForm, contact_name: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="Phone" value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" placeholder="Estimated Value (INR)" value={leadForm.estimated_value} onChange={(e) => setLeadForm({ ...leadForm, estimated_value: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="date" value={leadForm.next_followup_date} onChange={(e) => setLeadForm({ ...leadForm, next_followup_date: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Add Lead</button>
        </form>
      </Modal>

      <Modal open={showQuoteModal} onClose={() => setShowQuoteModal(false)} title="Create Quotation (Submits for Approval)">
        <form onSubmit={createQuote} className="space-y-3 text-xs">
          <select required value={quoteForm.customer_id} onChange={(e) => setQuoteForm({ ...quoteForm, customer_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Customer</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={quoteForm.business_unit_id} onChange={(e) => setQuoteForm({ ...quoteForm, business_unit_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Business Unit</option>
            {orgMeta?.businessUnits.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <input required placeholder="Line Item Description" value={quoteForm.description} onChange={(e) => setQuoteForm({ ...quoteForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-3 gap-3">
            <input type="number" min={1} required placeholder="Qty" value={quoteForm.qty} onChange={(e) => setQuoteForm({ ...quoteForm, qty: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} required placeholder="Unit Price" value={quoteForm.unit_price} onChange={(e) => setQuoteForm({ ...quoteForm, unit_price: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0} max={28} required placeholder="GST %" value={quoteForm.gst_rate} onChange={(e) => setQuoteForm({ ...quoteForm, gst_rate: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <input placeholder="Commercial Terms / Notes" value={quoteForm.notes} onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Create &amp; Submit Quotation</button>
        </form>
      </Modal>
    </div>
  );
};
