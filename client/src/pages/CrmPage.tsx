import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ArrowRight, FileCheck, Search, Send, Download, MessageSquare } from 'lucide-react';
import { api, can, downloadFile, formatInr } from '../lib/api';
import type { AuthUser, OrgMeta } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';
import { BarChart } from '../components/Charts';

export const CrmPage: React.FC<{ user: AuthUser; orgMeta: OrgMeta | null }> = ({ user, orgMeta }) => {
  const [tab, setTab] = useState<'leads' | 'enquiries' | 'quotations' | 'orders' | 'customers' | 'communications' | 'pipeline'>('quotations');
  const [customers, setCustomers] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [enquiries, setEnquiries] = useState<any[]>([]);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [communications, setCommunications] = useState<any[]>([]);
  const [pipeline, setPipeline] = useState<{ stages: any[]; salespersonPerf: any[] }>({ stages: [], salespersonPerf: [] });
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');

  // Modals
  const [showCustModal, setShowCustModal] = useState(false);
  const [showLeadModal, setShowLeadModal] = useState(false);
  const [showEnqModal, setShowEnqModal] = useState(false);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [showCommModal, setShowCommModal] = useState(false);
  const [sendModalQuote, setSendModalQuote] = useState<any | null>(null);

  const [custForm, setCustForm] = useState({ name: '', gstin: '', contact_person: '', phone: '', city: '', state: '', business_unit_id: '' });
  const [leadForm, setLeadForm] = useState({ company_name: '', contact_name: '', phone: '', source: 'website', estimated_value: 500000, business_unit_id: '', next_followup_date: '' });
  const [enqForm, setEnqForm] = useState({
    mode: 'new_customer' as 'existing' | 'new_customer',
    customer_id: '',
    lead_id: '',
    business_unit_id: '',
    subject: '',
    requirements: '',
    expected_close_date: '',
    new_name: '',
    new_contact: '',
    new_phone: '',
    new_email: '',
    new_city: '',
  });
  const [quoteForm, setQuoteForm] = useState({ customer_id: '', business_unit_id: '', enquiry_id: '', valid_until: '', notes: '', description: '', qty: 1, unit_price: 100000, gst_rate: 18 });
  const [sendForm, setSendForm] = useState({ channel: 'email' as 'email' | 'whatsapp' | 'manual', recipient: '', message: '' });
  const [commForm, setCommForm] = useState({ customer_id: '', channel: 'call' as 'call' | 'email' | 'meeting' | 'whatsapp' | 'site_visit', summary: '', followup_date: '' });

  const loadAll = useCallback(async () => {
    const [c, l, e, q, o, cm, p] = await Promise.all([
      api<{ customers: any[] }>(`/crm/customers?q=${encodeURIComponent(search)}`),
      api<{ leads: any[] }>('/crm/leads'),
      api<{ enquiries: any[] }>('/crm/enquiries'),
      api<{ quotations: any[] }>('/crm/quotations'),
      api<{ salesOrders: any[] }>('/crm/sales-orders'),
      api<{ communications: any[] }>('/crm/communications'),
      api<{ stages: any[]; salespersonPerf: any[] }>('/crm/pipeline-summary'),
    ]);
    setCustomers(c.customers);
    setLeads(l.leads);
    setEnquiries(e.enquiries);
    setQuotations(q.quotations);
    setOrders(o.salesOrders);
    setCommunications(cm.communications);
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

  const createEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      business_unit_id: enqForm.business_unit_id ? Number(enqForm.business_unit_id) : null,
      subject: enqForm.subject,
      requirements: enqForm.requirements,
      expected_close_date: enqForm.expected_close_date || undefined,
    };
    if (enqForm.mode === 'new_customer') {
      payload.new_customer = {
        name: enqForm.new_name,
        contact_person: enqForm.new_contact,
        phone: enqForm.new_phone,
        email: enqForm.new_email,
        city: enqForm.new_city,
      };
    } else {
      payload.customer_id = enqForm.customer_id ? Number(enqForm.customer_id) : null;
      payload.lead_id = enqForm.lead_id ? Number(enqForm.lead_id) : null;
    }
    const res = await api<{ enquiry_no: string }>('/crm/enquiries', { method: 'POST', body: JSON.stringify(payload) });
    setShowEnqModal(false);
    setEnqForm({ mode: 'new_customer', customer_id: '', lead_id: '', business_unit_id: '', subject: '', requirements: '', expected_close_date: '', new_name: '', new_contact: '', new_phone: '', new_email: '', new_city: '' });
    notify(`Customer enquiry ${res.enquiry_no} logged.`);
    setTab('enquiries');
    loadAll();
  };

  const openQuoteFromEnquiry = (eq: any) => {
    setQuoteForm({
      customer_id: eq.customer_id ? String(eq.customer_id) : '',
      business_unit_id: eq.business_unit_id ? String(eq.business_unit_id) : '',
      enquiry_id: String(eq.id),
      valid_until: '',
      notes: eq.requirements || '',
      description: eq.subject || '',
      qty: 1,
      unit_price: 100000,
      gst_rate: 18,
    });
    setShowQuoteModal(true);
  };

  const createQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/crm/quotations', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: Number(quoteForm.customer_id),
        business_unit_id: quoteForm.business_unit_id ? Number(quoteForm.business_unit_id) : null,
        enquiry_id: quoteForm.enquiry_id ? Number(quoteForm.enquiry_id) : null,
        valid_until: quoteForm.valid_until || undefined,
        notes: quoteForm.notes,
        items: [{ description: quoteForm.description, qty: Number(quoteForm.qty), unit_price: Number(quoteForm.unit_price), gst_rate: Number(quoteForm.gst_rate) }],
      }),
    });
    setShowQuoteModal(false);
    setQuoteForm({ customer_id: '', business_unit_id: '', enquiry_id: '', valid_until: '', notes: '', description: '', qty: 1, unit_price: 100000, gst_rate: 18 });
    notify('Quotation created and submitted for approval.');
    setTab('quotations');
    loadAll();
  };

  const openSendModal = (q: any) => {
    const cust = customers.find((c) => c.id === q.customer_id);
    setSendModalQuote(q);
    setSendForm({
      channel: 'email',
      recipient: cust?.email || cust?.phone || q.customer_name || '',
      message: `Dear ${q.customer_name}, please find attached Quotation ${q.quotation_no} for INR ${Number(q.total_amount).toLocaleString('en-IN')}.`,
    });
  };

  const sendQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendModalQuote) return;
    await api(`/crm/quotations/${sendModalQuote.id}/send`, {
      method: 'POST',
      body: JSON.stringify(sendForm),
    });
    notify(`Quotation ${sendModalQuote.quotation_no} sent via ${sendForm.channel.toUpperCase()} & logged.`);
    setSendModalQuote(null);
    loadAll();
  };

  const logCommunication = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/crm/communications', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: commForm.customer_id ? Number(commForm.customer_id) : null,
        channel: commForm.channel,
        summary: commForm.summary,
        followup_date: commForm.followup_date || undefined,
      }),
    });
    setShowCommModal(false);
    setCommForm({ customer_id: '', channel: 'call', summary: '', followup_date: '' });
    notify('Communication history logged.');
    loadAll();
  };

  const updateDeliveryStatus = async (soId: number, delivery_status: string) => {
    await api(`/crm/sales-orders/${soId}/delivery`, {
      method: 'PATCH',
      body: JSON.stringify({ delivery_status }),
    });
    notify('Sales order delivery status updated.');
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
          {(['enquiries', 'quotations', 'orders', 'leads', 'customers', 'communications', 'pipeline'] as const).map((t) => (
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
              <button onClick={() => setShowEnqModal(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100">
                <Plus className="h-3.5 w-3.5" /> New Enquiry
              </button>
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => downloadFile(`/crm/quotations/${q.id}/pdf`, `${q.quotation_no}.pdf`)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          title="Download Quotation PDF"
                        >
                          <Download className="h-3 w-3" /> PDF
                        </button>
                        {can(user, 'crm', 'edit') && (
                          <button
                            onClick={() => openSendModal(q)}
                            className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            <Send className="h-3 w-3" /> {q.status === 'sent' ? 'Resend' : 'Send'}
                          </button>
                        )}
                        {q.approval_status === 'approved' && q.status !== 'converted' && can(user, 'crm', 'create') && (
                          <button
                            onClick={() => convertToOrder(q.id)}
                            className="inline-flex items-center gap-1 rounded bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                          >
                            Convert to SO <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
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
                    <td className="py-2.5 pr-3">
                      {can(user, 'crm', 'edit') ? (
                        <select
                          value={so.delivery_status}
                          onChange={(e) => updateDeliveryStatus(so.id, e.target.value)}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium"
                        >
                          <option value="pending">pending</option>
                          <option value="in_production">in_production</option>
                          <option value="dispatched">dispatched</option>
                          <option value="delivered">delivered</option>
                        </select>
                      ) : (
                        <StatusBadge status={so.delivery_status} />
                      )}
                    </td>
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
        <SectionCard
          title="Customer Enquiries & Technical Intake"
          subtitle="Log customer approaches and generate commercial quotations directly"
          actions={
            can(user, 'crm', 'create') && (
              <button onClick={() => setShowEnqModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white">
                <Plus className="h-3 w-3" /> Log Enquiry
              </button>
            )
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Enquiry No</th>
                  <th className="py-2.5 pr-3">Subject</th>
                  <th className="py-2.5 pr-3">Customer / Lead</th>
                  <th className="py-2.5 pr-3">Requirements</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enquiries.map((eq) => (
                  <tr key={eq.id}>
                    <td className="py-2.5 pr-3 font-semibold">{eq.enquiry_no}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{eq.subject}</td>
                    <td className="py-2.5 pr-3">{eq.customer_name || eq.lead_company || '-'}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{eq.requirements}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={eq.status} /></td>
                    <td className="py-2.5">
                      {can(user, 'crm', 'create') && (
                        <button
                          onClick={() => openQuoteFromEnquiry(eq)}
                          className="inline-flex items-center gap-1 rounded bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                        >
                          Prepare Quote <ArrowRight className="h-3 w-3" />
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

      {tab === 'communications' && (
        <SectionCard
          title="Customer Communication History & Follow-ups"
          actions={
            can(user, 'crm', 'create') && (
              <button onClick={() => setShowCommModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white">
                <MessageSquare className="h-3 w-3" /> Log Interaction
              </button>
            )
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Channel</th>
                  <th className="py-2.5 pr-3">Customer</th>
                  <th className="py-2.5 pr-3">Summary</th>
                  <th className="py-2.5 pr-3">Next Follow-up</th>
                  <th className="py-2.5">Logged By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {communications.map((cm) => (
                  <tr key={cm.id}>
                    <td className="py-2.5 pr-3 uppercase font-semibold text-slate-700">{cm.channel}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{cm.customer_name || '-'}</td>
                    <td className="py-2.5 pr-3 text-slate-700">{cm.summary}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{cm.followup_date || '-'}</td>
                    <td className="py-2.5 text-slate-600">{cm.logged_by_name || '-'}</td>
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
          {quoteForm.enquiry_id && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] text-sky-900">
              Preparing quotation against Enquiry #{quoteForm.enquiry_id} (will mark enquiry as Quoted)
            </div>
          )}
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

      <Modal open={showEnqModal} onClose={() => setShowEnqModal(false)} title="Log Customer Enquiry">
        <form onSubmit={createEnquiry} className="space-y-3 text-xs">
          <div className="flex gap-2 rounded-lg bg-slate-100 p-1">
            <button type="button" onClick={() => setEnqForm({ ...enqForm, mode: 'new_customer' })} className={`flex-1 rounded-md py-1.5 font-semibold ${enqForm.mode === 'new_customer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
              New Approaching Customer
            </button>
            <button type="button" onClick={() => setEnqForm({ ...enqForm, mode: 'existing' })} className={`flex-1 rounded-md py-1.5 font-semibold ${enqForm.mode === 'existing' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
              Existing Customer / Lead
            </button>
          </div>
          {enqForm.mode === 'new_customer' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <input required placeholder="Customer / Company Name" value={enqForm.new_name} onChange={(e) => setEnqForm({ ...enqForm, new_name: e.target.value })} className="col-span-2 rounded-lg border border-slate-300 px-3 py-2" />
              <input placeholder="Contact Person" value={enqForm.new_contact} onChange={(e) => setEnqForm({ ...enqForm, new_contact: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input placeholder="Phone / WhatsApp" value={enqForm.new_phone} onChange={(e) => setEnqForm({ ...enqForm, new_phone: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input placeholder="Email" value={enqForm.new_email} onChange={(e) => setEnqForm({ ...enqForm, new_email: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input placeholder="City" value={enqForm.new_city} onChange={(e) => setEnqForm({ ...enqForm, new_city: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <select value={enqForm.customer_id} onChange={(e) => setEnqForm({ ...enqForm, customer_id: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="">Select Existing Customer</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={enqForm.lead_id} onChange={(e) => setEnqForm({ ...enqForm, lead_id: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="">Or Link Lead (optional)</option>
                {leads.map((l) => <option key={l.id} value={l.id}>{l.company_name}</option>)}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <select value={enqForm.business_unit_id} onChange={(e) => setEnqForm({ ...enqForm, business_unit_id: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Business Unit</option>
              {orgMeta?.businessUnits.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input type="date" value={enqForm.expected_close_date} onChange={(e) => setEnqForm({ ...enqForm, expected_close_date: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <input required placeholder="Enquiry Subject (e.g. 150 KLD STP Plant Requirement)" value={enqForm.subject} onChange={(e) => setEnqForm({ ...enqForm, subject: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <textarea rows={3} placeholder="Technical Requirements & Site Scope" value={enqForm.requirements} onChange={(e) => setEnqForm({ ...enqForm, requirements: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Customer Enquiry</button>
        </form>
      </Modal>

      <Modal open={!!sendModalQuote} onClose={() => setSendModalQuote(null)} title={sendModalQuote ? `Send Quotation ${sendModalQuote.quotation_no}` : 'Send Quotation'}>
        <form onSubmit={sendQuotation} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <select value={sendForm.channel} onChange={(e) => setSendForm({ ...sendForm, channel: e.target.value as any })} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="email">Email Dispatch</option>
              <option value="whatsapp">WhatsApp Dispatch</option>
              <option value="manual">Manual / In-Person</option>
            </select>
            <input required placeholder="Recipient Email / Phone" value={sendForm.recipient} onChange={(e) => setSendForm({ ...sendForm, recipient: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <textarea required rows={3} placeholder="Covering message sent with quotation..." value={sendForm.message} onChange={(e) => setSendForm({ ...sendForm, message: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-700">Send Quotation &amp; Log Dispatch</button>
        </form>
      </Modal>

      <Modal open={showCommModal} onClose={() => setShowCommModal(false)} title="Log Customer Communication">
        <form onSubmit={logCommunication} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <select required value={commForm.customer_id} onChange={(e) => setCommForm({ ...commForm, customer_id: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Select Customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={commForm.channel} onChange={(e) => setCommForm({ ...commForm, channel: e.target.value as any })} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="call">Phone Call</option>
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="meeting">Meeting</option>
              <option value="site_visit">Site Visit</option>
            </select>
          </div>
          <textarea required rows={3} placeholder="Discussion summary & next steps..." value={commForm.summary} onChange={(e) => setCommForm({ ...commForm, summary: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input type="date" value={commForm.followup_date} onChange={(e) => setCommForm({ ...commForm, followup_date: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Communication Log</button>
        </form>
      </Modal>
    </div>
  );
};
