import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Download, Shield, Building2, History } from 'lucide-react';
import { api, can, downloadFile } from '../lib/api';
import type { AuthUser, OrgMeta } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const SettingsPage: React.FC<{ user: AuthUser; orgMeta: OrgMeta | null; onRefreshOrg: () => void }> = ({
  user,
  orgMeta,
  onRefreshOrg,
}) => {
  const [tab, setTab] = useState<'users' | 'roles' | 'business-units' | 'audit' | 'security'>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [mfaEnabled, setMfaEnabled] = useState(Boolean(user.mfaEnabled));
  const [msg, setMsg] = useState('');

  const [showUserModal, setShowUserModal] = useState(false);
  const [showBuModal, setShowBuModal] = useState(false);
  const [userForm, setUserForm] = useState({ full_name: '', email: '', password: '', role_id: '', branch_id: '', department_id: '' });
  const [buForm, setBuForm] = useState({ code: '', name: '', description: '' });

  const loadAll = useCallback(async () => {
    const [u, r, l] = await Promise.all([
      api<{ users: any[] }>('/settings/users'),
      api<{ roles: any[] }>('/settings/roles'),
      api<{ logs: any[] }>('/settings/audit-logs?limit=80'),
    ]);
    setUsers(u.users);
    setRoles(r.roles);
    if (!selectedRoleId && r.roles.length > 0) setSelectedRoleId(r.roles[0].id);
    setLogs(l.logs);
  }, [selectedRoleId]);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const notify = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 4000);
  };

  const selectedRole = roles.find((r) => r.id === selectedRoleId);

  const togglePerm = (module: string, field: string) => {
    if (!selectedRole) return;
    setRoles((prev) =>
      prev.map((r) =>
        r.id === selectedRole.id
          ? {
              ...r,
              permissions: r.permissions.map((p: any) =>
                p.module === module ? { ...p, [field]: p[field] ? 0 : 1 } : p
              ),
            }
          : r
      )
    );
  };

  const savePermissions = async () => {
    if (!selectedRole) return;
    await api(`/settings/roles/${selectedRole.id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({
        permissions: selectedRole.permissions.map((p: any) => ({
          module: p.module,
          can_view: Boolean(p.can_view),
          can_create: Boolean(p.can_create),
          can_edit: Boolean(p.can_edit),
          can_approve: Boolean(p.can_approve),
          can_export: Boolean(p.can_export),
          can_delete: Boolean(p.can_delete),
        })),
      }),
    });
    notify(`Saved permission matrix for ${selectedRole.name}.`);
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-200/70 p-1">
          {(['users', 'roles', 'business-units', 'audit', 'security'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
              {t.replace('-', ' ')}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {can(user, 'settings', 'export') && (
            <button
              onClick={() => downloadFile('/settings/backup', `omneity-erp-backup-${new Date().toISOString().slice(0, 10)}.json`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <Download className="h-3.5 w-3.5" /> Export Backup Snapshot
            </button>
          )}
        </div>
      </div>

      {tab === 'users' && (
        <SectionCard
          title="User Accounts & Role Assignment"
          actions={
            can(user, 'settings', 'create') && (
              <button onClick={() => setShowUserModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
                <Plus className="h-3.5 w-3.5" /> Create User
              </button>
            )
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Name</th>
                  <th className="py-2.5 pr-3">Email</th>
                  <th className="py-2.5 pr-3">Role</th>
                  <th className="py-2.5 pr-3">Branch / Dept</th>
                  <th className="py-2.5 pr-3">MFA</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{u.full_name}</td>
                    <td className="py-2.5 pr-3">{u.email}</td>
                    <td className="py-2.5 pr-3 font-medium text-sky-800">{u.role_name}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{u.branch_name || '-'} • {u.department_name || '-'}</td>
                    <td className="py-2.5 pr-3">{u.mfa_enabled ? 'Enabled' : 'Off'}</td>
                    <td className="py-2.5"><StatusBadge status={u.is_active ? 'active' : 'cancelled'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'roles' && (
        <SectionCard
          title="Configurable Role & Permission Matrix"
          subtitle="Granular View, Create, Edit, Approve, Export and Delete controls across all 13 ERP roles"
          actions={
            can(user, 'settings', 'edit') && (
              <button onClick={savePermissions} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
                Save Role Permissions
              </button>
            )
          }
        >
          <div className="mb-4 flex flex-wrap gap-1.5">
            {roles.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelectedRoleId(r.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  selectedRoleId === r.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>

          {selectedRole && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Module</th>
                    <th className="py-2 px-3 text-center">View</th>
                    <th className="py-2 px-3 text-center">Create</th>
                    <th className="py-2 px-3 text-center">Edit</th>
                    <th className="py-2 px-3 text-center">Approve</th>
                    <th className="py-2 px-3 text-center">Export</th>
                    <th className="py-2 px-3 text-center">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedRole.permissions.map((p: any) => (
                    <tr key={p.module}>
                      <td className="py-2 pr-3 font-semibold uppercase">{p.module}</td>
                      {(['can_view', 'can_create', 'can_edit', 'can_approve', 'can_export', 'can_delete'] as const).map((col) => (
                        <td key={col} className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            disabled={!can(user, 'settings', 'edit')}
                            checked={Boolean(p[col])}
                            onChange={() => togglePerm(p.module, col)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {tab === 'business-units' && (
        <SectionCard
          title="Configurable Business Units & Branches"
          subtitle="Add new verticals as Omneity Group expands"
          actions={
            can(user, 'settings', 'create') && (
              <button onClick={() => setShowBuModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
                <Plus className="h-3.5 w-3.5" /> Add Business Unit
              </button>
            )
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {orgMeta?.businessUnits.map((bu) => (
              <div key={bu.id} className="rounded-xl border border-slate-200 p-4 text-xs">
                <div className="flex items-center gap-2 font-bold text-sky-700"><Building2 className="h-4 w-4" /> {bu.code}</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">{bu.name}</div>
                <div className="mt-1 text-slate-600">{bu.description}</div>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {tab === 'audit' && (
        <SectionCard title="Immutable Security & Action Audit Trail">
          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Module</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 tabular-nums text-slate-500">{l.created_at}</td>
                    <td className="py-2 pr-3">{l.user_email || '-'}</td>
                    <td className="py-2 pr-3">{l.role_code || '-'}</td>
                    <td className="py-2 pr-3 uppercase font-semibold">{l.module}</td>
                    <td className="py-2 pr-3 font-mono text-[11px]">{l.action}</td>
                    <td className="py-2 text-slate-600">{l.entity_type ? `${l.entity_type} #${l.entity_id}` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'security' && (
        <SectionCard title="Account Security & Multi-Factor Authentication">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4 text-xs">
            <div className="flex items-center gap-3">
              <Shield className="h-6 w-6 text-sky-600" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Multi-Factor Authentication (MFA / OTP)</div>
                <div className="text-slate-500">Require a 6-digit verification code when signing into {user.email}</div>
              </div>
            </div>
            <button
              onClick={async () => {
                const res = await api<{ mfaEnabled: boolean }>('/auth/mfa/toggle', {
                  method: 'POST',
                  body: JSON.stringify({ enabled: !mfaEnabled }),
                });
                setMfaEnabled(res.mfaEnabled);
                notify(`MFA ${res.mfaEnabled ? 'enabled' : 'disabled'} for your account.`);
              }}
              className={`rounded-lg px-4 py-2 font-semibold text-white ${mfaEnabled ? 'bg-rose-600' : 'bg-emerald-700'}`}
            >
              {mfaEnabled ? 'Disable MFA' : 'Enable MFA'}
            </button>
          </div>
        </SectionCard>
      )}

      <Modal open={showUserModal} onClose={() => setShowUserModal(false)} title="Create ERP User">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/settings/users', {
              method: 'POST',
              body: JSON.stringify({
                ...userForm,
                role_id: Number(userForm.role_id),
                branch_id: userForm.branch_id ? Number(userForm.branch_id) : null,
                department_id: userForm.department_id ? Number(userForm.department_id) : null,
              }),
            });
            setShowUserModal(false);
            notify('User created.');
            loadAll();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Full Name" value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required type="email" placeholder="Work Email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required type="password" minLength={8} placeholder="Password (min 8 chars)" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <select required value={userForm.role_id} onChange={(e) => setUserForm({ ...userForm, role_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Assign Role</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Create User</button>
        </form>
      </Modal>

      <Modal open={showBuModal} onClose={() => setShowBuModal(false)} title="Add Business Unit">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/settings/business-units', { method: 'POST', body: JSON.stringify(buForm) });
            setShowBuModal(false);
            setBuForm({ code: '', name: '', description: '' });
            notify('Business Unit added.');
            onRefreshOrg();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Code (e.g. BU-SOLAR)" value={buForm.code} onChange={(e) => setBuForm({ ...buForm, code: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required placeholder="Business Unit Name" value={buForm.name} onChange={(e) => setBuForm({ ...buForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input placeholder="Description" value={buForm.description} onChange={(e) => setBuForm({ ...buForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Business Unit</button>
        </form>
      </Modal>
    </div>
  );
};
