import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/connection.js';
import { hashToken, verifyToken } from '../security/crypto.js';

export type PermissionAction = 'view' | 'create' | 'edit' | 'approve' | 'export' | 'delete';

export interface ModulePermission {
  can_view: number;
  can_create: number;
  can_edit: number;
  can_approve: number;
  can_export: number;
  can_delete: number;
}

export interface AuthUser {
  id: number;
  companyId: number;
  companyName: string;
  branchId: number | null;
  departmentId: number | null;
  roleId: number;
  roleCode: string;
  roleName: string;
  employeeCode: string | null;
  fullName: string;
  email: string;
  sessionId: number;
  permissions: Record<string, ModulePermission>;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (typeof req.query.token === 'string' && req.query.token.trim()) {
      token = req.query.token.trim();
    }

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session token' });
      return;
    }

    const tokenHash = hashToken(token);
    const session = await db.get<{ id: number; expires_at: string; revoked_at: string | null }>(
      `SELECT id, expires_at, revoked_at FROM user_sessions
       WHERE id = ? AND user_id = ? AND company_id = ? AND token_hash = ?`,
      payload.sid,
      payload.uid,
      payload.cid,
      tokenHash
    );

    if (!session || session.revoked_at) {
      res.status(401).json({ error: 'Session revoked or invalid' });
      return;
    }

    if (new Date(session.expires_at).getTime() < Date.now()) {
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    const userRow = await db.get<{
      id: number;
      company_id: number;
      company_name: string;
      branch_id: number | null;
      department_id: number | null;
      role_id: number;
      role_code: string;
      role_name: string;
      employee_code: string | null;
      full_name: string;
      email: string;
      is_active: number;
    }>(
      `SELECT u.id, u.company_id, c.name AS company_name, u.branch_id, u.department_id,
              u.role_id, r.code AS role_code, r.name AS role_name, u.employee_code,
              u.full_name, u.email, u.is_active
       FROM users u
       JOIN companies c ON c.id = u.company_id
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = ? AND u.company_id = ?`,
      payload.uid,
      payload.cid
    );

    if (!userRow || !userRow.is_active) {
      res.status(401).json({ error: 'User account inactive or not found' });
      return;
    }

    const permsRows = await db.all<{ module: string } & ModulePermission>(
      `SELECT module, can_view, can_create, can_edit, can_approve, can_export, can_delete
       FROM role_permissions WHERE role_id = ?`,
      userRow.role_id
    );

    const permissions: Record<string, ModulePermission> = {};
    for (const row of permsRows) {
      permissions[row.module] = {
        can_view: row.can_view,
        can_create: row.can_create,
        can_edit: row.can_edit,
        can_approve: row.can_approve,
        can_export: row.can_export,
        can_delete: row.can_delete,
      };
    }

    req.user = {
      id: userRow.id,
      companyId: userRow.company_id,
      companyName: userRow.company_name,
      branchId: userRow.branch_id,
      departmentId: userRow.department_id,
      roleId: userRow.role_id,
      roleCode: userRow.role_code,
      roleName: userRow.role_name,
      employeeCode: userRow.employee_code,
      fullName: userRow.full_name,
      email: userRow.email,
      sessionId: session.id,
      permissions,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function hasPermission(user: AuthUser, module: string, action: PermissionAction): boolean {
  if (user.roleCode === 'super_admin') return true;
  const modPerm = user.permissions[module];
  if (!modPerm) return false;
  const key = `can_${action}` as keyof ModulePermission;
  return Boolean(modPerm[key]);
}

export function requirePermission(module: string, action: PermissionAction) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!hasPermission(req.user, module, action)) {
      await logAudit({
        companyId: req.user.companyId,
        userId: req.user.id,
        userEmail: req.user.email,
        roleCode: req.user.roleCode,
        module,
        action: `DENIED_${action.toUpperCase()}`,
        details: { path: req.originalUrl, method: req.method },
        ipAddress: req.ip,
      });
      res.status(403).json({
        error: `Forbidden: Role '${req.user.roleName}' lacks '${action}' permission for module '${module}'`,
      });
      return;
    }
    next();
  };
}

export async function logAudit(params: {
  companyId: number;
  userId?: number | null;
  userEmail?: string | null;
  roleCode?: string | null;
  module: string;
  action: string;
  entityType?: string;
  entityId?: string | number;
  details?: unknown;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db.run(
      `INSERT INTO audit_logs
       (company_id, user_id, user_email, role_code, module, action, entity_type, entity_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params.companyId,
      params.userId ?? null,
      params.userEmail ?? null,
      params.roleCode ?? null,
      params.module,
      params.action,
      params.entityType ?? null,
      params.entityId !== undefined ? String(params.entityId) : null,
      params.details !== undefined ? JSON.stringify(params.details) : null,
      params.ipAddress ?? null
    );
  } catch (err) {
    console.error('Audit log error:', err);
  }
}
