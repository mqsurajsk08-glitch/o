import React, { useCallback, useEffect, useState } from 'react';
import { Plus, CalendarCheck, Wallet } from 'lucide-react';
import { api, can, formatInr } from '../lib/api';
import type { AuthUser, OrgMeta } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const HrPage: React.FC<{ user: AuthUser; orgMeta: OrgMeta | null }> = ({ user, orgMeta }) => {
  const [tab, setTab] = useState<'employees' | 'attendance' | 'leaves' | 'payroll'>('employees');
  const [employees, setEmployees] = useState<any[]>([]);
  const [scopedToSelf, setScopedToSelf] = useState(false);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [payroll, setPayroll] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  const [showEmpModal, setShowEmpModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [empForm, setEmpForm] = useState({ full_name: '', designation: '', department_id: '', base_salary: 40000, hra: 16000, allowances: 5000, deductions: 2000, email: '', phone: '' });
  const [leaveForm, setLeaveForm] = useState({ leave_type: 'Casual Leave', start_date: '', end_date: '', days: 1, reason: '' });

  const loadAll = useCallback(async () => {
    const [e, a, l, p] = await Promise.all([
      api<{ employees: any[]; scopedToSelf: boolean }>('/hr/employees'),
      api<{ attendance: any[] }>('/hr/attendance'),
      api<{ leaves: any[] }>('/hr/leaves'),
      api<{ payroll: any[] }>('/hr/payroll'),
    ]);
    setEmployees(e.employees);
    setScopedToSelf(e.scopedToSelf);
    setAttendance(a.attendance);
    setLeaves(l.leaves);
    setPayroll(p.payroll);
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
      {scopedToSelf && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Role Security Active: Employee access is strictly restricted to your own profile, attendance, leave and payslip records.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-200/70 p-1">
          {(['employees', 'attendance', 'leaves', 'payroll'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {can(user, 'hr', 'create') && (
            <>
              <button
                onClick={async () => {
                  await api('/hr/attendance', { method: 'POST', body: JSON.stringify({ status: 'present' }) });
                  notify('Today’s attendance marked as Present.');
                  loadAll();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <CalendarCheck className="h-3.5 w-3.5" /> Check-In Today
              </button>
              <button onClick={() => setShowLeaveModal(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Plus className="h-3.5 w-3.5" /> Apply Leave
              </button>
              {!scopedToSelf && (
                <button onClick={() => setShowEmpModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
                  <Plus className="h-3.5 w-3.5" /> Onboard Employee
                </button>
              )}
            </>
          )}
          {can(user, 'hr', 'approve') && !scopedToSelf && (
            <button
              onClick={async () => {
                const month = new Date().toISOString().slice(0, 7);
                const r = await api<{ processed: number }>('/hr/payroll/run', { method: 'POST', body: JSON.stringify({ pay_month: month, working_days: 26 }) });
                notify(`Processed ${month} payroll for ${r.processed} employees.`);
                loadAll();
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Wallet className="h-3.5 w-3.5" /> Run Monthly Payroll
            </button>
          )}
        </div>
      </div>

      {tab === 'employees' && (
        <SectionCard title="Employee Directory & Salary Structure">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 pr-3">Name</th>
                  <th className="py-2.5 pr-3">Designation</th>
                  <th className="py-2.5 pr-3">Department</th>
                  <th className="py-2.5 pr-3">Shift</th>
                  <th className="py-2.5 pr-3 text-right">Monthly Gross</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2.5 pr-3 font-semibold">{e.employee_code}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{e.full_name}</td>
                    <td className="py-2.5 pr-3">{e.designation}</td>
                    <td className="py-2.5 pr-3">{e.department_name || '-'}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{e.shift_name}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatInr(e.base_salary + e.hra + e.allowances)}</td>
                    <td className="py-2.5"><StatusBadge status={e.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'attendance' && (
        <SectionCard title="Attendance & Shift Logs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Employee</th>
                  <th className="py-2.5 pr-3">Shift</th>
                  <th className="py-2.5 pr-3">Check-In / Out</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3 tabular-nums">{a.attendance_date}</td>
                    <td className="py-2.5 pr-3 font-medium">{a.employee_code} — {a.full_name}</td>
                    <td className="py-2.5 pr-3">{a.shift_name}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{a.check_in || '-'} / {a.check_out || '-'}</td>
                    <td className="py-2.5"><StatusBadge status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'leaves' && (
        <SectionCard title="Leave Requests">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Employee</th>
                  <th className="py-2.5 pr-3">Leave Type</th>
                  <th className="py-2.5 pr-3">Dates</th>
                  <th className="py-2.5 pr-3 text-right">Days</th>
                  <th className="py-2.5 pr-3">Reason</th>
                  <th className="py-2.5">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaves.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-3 font-medium">{l.full_name}</td>
                    <td className="py-2.5 pr-3">{l.leave_type}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{l.start_date} → {l.end_date}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{l.days}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{l.reason}</td>
                    <td className="py-2.5"><StatusBadge status={l.approval_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'payroll' && (
        <SectionCard title="Payroll Runs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Month</th>
                  <th className="py-2.5 pr-3">Employee</th>
                  <th className="py-2.5 pr-3 text-right">Days</th>
                  <th className="py-2.5 pr-3 text-right">Gross</th>
                  <th className="py-2.5 pr-3 text-right">Deductions</th>
                  <th className="py-2.5 text-right">Net Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payroll.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-semibold">{p.pay_month}</td>
                    <td className="py-2.5 pr-3">{p.employee_code} — {p.full_name}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{p.present_days}/{p.working_days}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{formatInr(p.gross_salary)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-rose-700">{formatInr(p.deductions)}</td>
                    <td className="py-2.5 text-right font-bold tabular-nums text-emerald-700">{formatInr(p.net_salary)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <Modal open={showEmpModal} onClose={() => setShowEmpModal(false)} title="Onboard Employee">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/hr/employees', {
              method: 'POST',
              body: JSON.stringify({ ...empForm, department_id: empForm.department_id ? Number(empForm.department_id) : null }),
            });
            setShowEmpModal(false);
            notify('Employee onboarded.');
            loadAll();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Full Name" value={empForm.full_name} onChange={(e) => setEmpForm({ ...empForm, full_name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Designation" value={empForm.designation} onChange={(e) => setEmpForm({ ...empForm, designation: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <select value={empForm.department_id} onChange={(e) => setEmpForm({ ...empForm, department_id: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="">Department</option>
              {orgMeta?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <input type="number" required placeholder="Base Salary" value={empForm.base_salary} onChange={(e) => setEmpForm({ ...empForm, base_salary: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" placeholder="HRA" value={empForm.hra} onChange={(e) => setEmpForm({ ...empForm, hra: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Employee</button>
        </form>
      </Modal>

      <Modal open={showLeaveModal} onClose={() => setShowLeaveModal(false)} title="Apply Leave (Submits for Approval)">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/hr/leaves', { method: 'POST', body: JSON.stringify({ ...leaveForm, days: Number(leaveForm.days) }) });
            setShowLeaveModal(false);
            notify('Leave request submitted.');
            loadAll();
          }}
          className="space-y-3 text-xs"
        >
          <select value={leaveForm.leave_type} onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="Casual Leave">Casual Leave</option>
            <option value="Privilege Leave">Privilege Leave</option>
            <option value="Sick Leave">Sick Leave</option>
          </select>
          <div className="grid grid-cols-3 gap-3">
            <input type="date" required value={leaveForm.start_date} onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="date" required value={leaveForm.end_date} onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" min={0.5} step={0.5} required value={leaveForm.days} onChange={(e) => setLeaveForm({ ...leaveForm, days: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <input placeholder="Reason" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Submit Leave Request</button>
        </form>
      </Modal>
    </div>
  );
};
