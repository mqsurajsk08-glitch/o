import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { hashPassword } from '../security/crypto.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { handleZodError } from '../utils/helpers.js';

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

settingsRouter.get('/org-meta', async (req, res) => {
  const cid = req.user!.companyId;
  const company = await db.get('SELECT id, code, name, gstin, pan, address, currency FROM companies WHERE id = ?', cid);
  const branches = await db.all('SELECT id, code, name, city, state, is_active FROM branches WHERE company_id = ? ORDER BY id', cid);
  const businessUnits = await db.all('SELECT id, code, name, description, is_active FROM business_units WHERE company_id = ? ORDER BY id', cid);
  const departments = await db.all('SELECT id, branch_id, code, name, head_user_id FROM departments WHERE company_id = ? ORDER BY id', cid);
  res.json({ company, branches, businessUnits, departments });
});

settingsRouter.post('/business-units', requirePermission('settings', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        code: z.string().min(2).max(20),
        name: z.string().min(2).max(120),
        description: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const result = await db.run(
      'INSERT INTO business_units (company_id, code, name, description) VALUES (?, ?, ?, ?)',
      cid,
      data.code.toUpperCase(),
      data.name,
      data.description ?? ''
    );
    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'settings',
      action: 'CREATE_BUSINESS_UNIT',
      entityType: 'business_unit',
      entityId: result.lastInsertRowid,
      details: data,
      ipAddress: req.ip,
    });
    res.status(201).json({ id: result.lastInsertRowid, ...data });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(400).json({ error: 'Unable to create business unit (code may already exist)' });
  }
});

settingsRouter.post('/branches', requirePermission('settings', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        code: z.string().min(2).max(20),
        name: z.string().min(2),
        city: z.string().optional(),
        state: z.string().optional(),
        address: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const result = await db.run(
      'INSERT INTO branches (company_id, code, name, city, state, address) VALUES (?, ?, ?, ?, ?, ?)',
      cid,
      data.code.toUpperCase(),
      data.name,
      data.city ?? '',
      data.state ?? '',
      data.address ?? ''
    );
    res.status(201).json({ id: result.lastInsertRowid, ...data });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(400).json({ error: 'Unable to create branch' });
  }
});

settingsRouter.get('/roles', requirePermission('settings', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const roles = await db.all<{ id: number; code: string; name: string; description: string; is_system: number }>(
    'SELECT id, code, name, description, is_system FROM roles WHERE company_id = ? ORDER BY id',
    cid
  );
  const perms = await db.all<{
    role_id: number;
    module: string;
    can_view: number;
    can_create: number;
    can_edit: number;
    can_approve: number;
    can_export: number;
    can_delete: number;
  }>(
    `SELECT rp.* FROM role_permissions rp
     JOIN roles r ON r.id = rp.role_id
     WHERE r.company_id = ?`,
    cid
  );

  const grouped = roles.map((r) => ({
    ...r,
    permissions: perms.filter((p) => p.role_id === r.id),
  }));
  res.json({ roles: grouped });
});

settingsRouter.put('/roles/:id/permissions', requirePermission('settings', 'edit'), async (req, res) => {
  try {
    const roleId = Number(req.params.id);
    const cid = req.user!.companyId;
    const role = await db.get<{ id: number; code: string }>('SELECT id, code FROM roles WHERE id = ? AND company_id = ?', roleId, cid);
    if (!role) {
      res.status(404).json({ error: 'Role not found' });
      return;
    }

    const schema = z.object({
      permissions: z.array(
        z.object({
          module: z.string(),
          can_view: z.boolean(),
          can_create: z.boolean(),
          can_edit: z.boolean(),
          can_approve: z.boolean(),
          can_export: z.boolean(),
          can_delete: z.boolean(),
        })
      ),
    });
    const { permissions } = schema.parse(req.body);

    await runInTransaction(async (tx) => {
      for (const p of permissions) {
        await tx.run(
          `INSERT INTO role_permissions (role_id, module, can_view, can_create, can_edit, can_approve, can_export, can_delete)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(role_id, module) DO UPDATE SET
             can_view = excluded.can_view,
             can_create = excluded.can_create,
             can_edit = excluded.can_edit,
             can_approve = excluded.can_approve,
             can_export = excluded.can_export,
             can_delete = excluded.can_delete`,
          roleId,
          p.module,
          p.can_view ? 1 : 0,
          p.can_create ? 1 : 0,
          p.can_edit ? 1 : 0,
          p.can_approve ? 1 : 0,
          p.can_export ? 1 : 0,
          p.can_delete ? 1 : 0
        );
      }
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'settings',
      action: 'UPDATE_ROLE_PERMISSIONS',
      entityType: 'role',
      entityId: roleId,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to update permissions' });
  }
});

settingsRouter.get('/users', requirePermission('settings', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const users = await db.all(
    `SELECT u.id, u.employee_code, u.full_name, u.email, u.phone, u.is_active, u.mfa_enabled, u.is_demo, u.last_login_at,
            r.id AS role_id, r.name AS role_name, r.code AS role_code,
            b.name AS branch_name, d.name AS department_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN branches b ON b.id = u.branch_id
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.company_id = ?
     ORDER BY u.id DESC`,
    cid
  );
  res.json({ users });
});

settingsRouter.post('/users', requirePermission('settings', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        full_name: z.string().min(2),
        email: z.string().email(),
        password: z.string().min(8),
        role_id: z.number().int(),
        branch_id: z.number().int().nullable().optional(),
        department_id: z.number().int().nullable().optional(),
        employee_code: z.string().optional(),
        phone: z.string().optional(),
      })
      .parse(req.body);

    const cid = req.user!.companyId;
    const roleCheck = await db.get('SELECT id FROM roles WHERE id = ? AND company_id = ?', data.role_id, cid);
    if (!roleCheck) {
      res.status(400).json({ error: 'Invalid role for company' });
      return;
    }

    const { hash, salt } = hashPassword(data.password);
    const result = await db.run(
      `INSERT INTO users (company_id, branch_id, department_id, role_id, employee_code, full_name, email, phone, password_hash, password_salt, is_active, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
      cid,
      data.branch_id ?? null,
      data.department_id ?? null,
      data.role_id,
      data.employee_code ?? null,
      data.full_name,
      data.email.toLowerCase(),
      data.phone ?? null,
      hash,
      salt
    );

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'settings',
      action: 'CREATE_USER',
      entityType: 'user',
      entityId: result.lastInsertRowid,
      details: { email: data.email, role_id: data.role_id },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(400).json({ error: 'Failed to create user (email may already exist)' });
  }
});

settingsRouter.patch('/users/:id', requirePermission('settings', 'edit'), async (req, res) => {
  const userId = Number(req.params.id);
  const cid = req.user!.companyId;
  const existing = await db.get('SELECT id FROM users WHERE id = ? AND company_id = ?', userId, cid);
  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const { is_active, role_id, mfa_enabled } = req.body as {
    is_active?: boolean;
    role_id?: number;
    mfa_enabled?: boolean;
  };
  if (typeof is_active === 'boolean') {
    await db.run('UPDATE users SET is_active = ? WHERE id = ? AND company_id = ?', is_active ? 1 : 0, userId, cid);
  }
  if (typeof role_id === 'number') {
    await db.run('UPDATE users SET role_id = ? WHERE id = ? AND company_id = ?', role_id, userId, cid);
  }
  if (typeof mfa_enabled === 'boolean') {
    await db.run('UPDATE users SET mfa_enabled = ? WHERE id = ? AND company_id = ?', mfa_enabled ? 1 : 0, userId, cid);
  }
  await logAudit({
    companyId: cid,
    userId: req.user!.id,
    userEmail: req.user!.email,
    roleCode: req.user!.roleCode,
    module: 'settings',
    action: 'UPDATE_USER',
    entityType: 'user',
    entityId: userId,
    details: req.body,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

settingsRouter.get('/audit-logs', requirePermission('settings', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const moduleFilter = typeof req.query.module === 'string' ? req.query.module : '';
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const logs = moduleFilter
    ? await db.all('SELECT * FROM audit_logs WHERE company_id = ? AND module = ? ORDER BY id DESC LIMIT ?', cid, moduleFilter, limit)
    : await db.all('SELECT * FROM audit_logs WHERE company_id = ? ORDER BY id DESC LIMIT ?', cid, limit);
  res.json({ logs });
});

settingsRouter.get('/backup', requirePermission('settings', 'export'), async (req, res) => {
  const cid = req.user!.companyId;
  const tables = [
    'companies',
    'branches',
    'business_units',
    'departments',
    'customers',
    'vendors',
    'items',
    'inventory_stock',
    'quotations',
    'sales_orders',
    'purchase_orders',
    'work_orders',
    'projects',
    'invoices',
    'payments',
    'machines',
    'quality_inspections',
    'service_tickets',
  ];
  const snapshot: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    companyId: cid,
  };
  for (const t of tables) {
    const col = t === 'companies' ? 'id' : 'company_id';
    snapshot[t] = await db.all(`SELECT * FROM ${t} WHERE ${col} = ?`, cid);
  }
  await logAudit({
    companyId: cid,
    userId: req.user!.id,
    userEmail: req.user!.email,
    roleCode: req.user!.roleCode,
    module: 'settings',
    action: 'EXPORT_BACKUP_SNAPSHOT',
    ipAddress: req.ip,
  });
  res.setHeader('Content-Disposition', `attachment; filename="omneity-erp-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(snapshot);
});
