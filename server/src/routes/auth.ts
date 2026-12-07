import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '../db/connection.js';
import { generateMfaCode, hashToken, signToken, verifyPassword } from '../security/crypto.js';
import { logAudit, requireAuth } from '../middleware/auth.js';
import { handleZodError } from '../utils/helpers.js';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
  mfaCode: z.string().optional(),
});

authRouter.post('/login', async (req, res) => {
  try {
    const { email, password, mfaCode } = loginSchema.parse(req.body);
    const user = await db.get<{
      id: number;
      company_id: number;
      branch_id: number | null;
      department_id: number | null;
      role_id: number;
      role_code: string;
      role_name: string;
      employee_code: string | null;
      full_name: string;
      email: string;
      password_hash: string;
      password_salt: string;
      mfa_enabled: number;
      mfa_code: string | null;
      is_active: number;
    }>(
      `SELECT u.id, u.company_id, u.branch_id, u.department_id, u.role_id, r.code AS role_code, r.name AS role_name,
              u.employee_code, u.full_name, u.email, u.password_hash, u.password_salt,
              u.mfa_enabled, u.mfa_code, u.is_active
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE lower(u.email) = lower(?)`,
      email.trim()
    );

    if (!user || !verifyPassword(password, user.password_hash, user.password_salt)) {
      if (user) {
        await logAudit({
          companyId: user.company_id,
          userId: user.id,
          userEmail: user.email,
          roleCode: user.role_code,
          module: 'auth',
          action: 'LOGIN_FAILED',
          ipAddress: req.ip,
        });
      }
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!user.is_active) {
      res.status(403).json({ error: 'Account is deactivated. Contact AI7 Administrator.' });
      return;
    }

    if (user.mfa_enabled) {
      if (!mfaCode) {
        const otp = generateMfaCode();
        await db.run('UPDATE users SET mfa_code = ? WHERE id = ?', otp, user.id);
        res.status(200).json({
          mfaRequired: true,
          message: 'MFA verification code required',
          demoOtpHint: process.env.NODE_ENV !== 'production' ? otp : undefined,
        });
        return;
      }
      if (user.mfa_code !== mfaCode.trim()) {
        res.status(401).json({ error: 'Invalid MFA verification code' });
        return;
      }
      await db.run('UPDATE users SET mfa_code = NULL WHERE id = ?', user.id);
    }

    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();
    const placeholderHash = crypto.randomBytes(16).toString('hex');
    const sessRes = await db.run(
      `INSERT INTO user_sessions (user_id, company_id, token_hash, ip_address, user_agent, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      user.id,
      user.company_id,
      placeholderHash,
      req.ip ?? null,
      req.headers['user-agent'] ?? null,
      expiresAt
    );

    const sessionId = sessRes.lastInsertRowid;
    const token = signToken({
      uid: user.id,
      cid: user.company_id,
      sid: sessionId,
      role: user.role_code,
    });
    await db.run('UPDATE user_sessions SET token_hash = ? WHERE id = ?', hashToken(token), sessionId);
    await db.run(`UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?`, user.id);

    await logAudit({
      companyId: user.company_id,
      userId: user.id,
      userEmail: user.email,
      roleCode: user.role_code,
      module: 'auth',
      action: 'LOGIN_SUCCESS',
      entityType: 'session',
      entityId: sessionId,
      ipAddress: req.ip,
    });

    const permsRows = await db.all(
      `SELECT module, can_view, can_create, can_edit, can_approve, can_export, can_delete
       FROM role_permissions WHERE role_id = ?`,
      user.role_id
    );

    res.json({
      token,
      expiresAt,
      user: {
        id: user.id,
        companyId: user.company_id,
        branchId: user.branch_id,
        departmentId: user.department_id,
        roleId: user.role_id,
        roleCode: user.role_code,
        roleName: user.role_name,
        employeeCode: user.employee_code,
        fullName: user.full_name,
        email: user.email,
        mfaEnabled: Boolean(user.mfa_enabled),
        permissions: permsRows,
      },
    });
  } catch (err) {
    if (handleZodError(res, err)) return;
    console.error(err);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  if (!req.user) return;
  await db.run(`UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?`, req.user.sessionId);
  await logAudit({
    companyId: req.user.companyId,
    userId: req.user.id,
    userEmail: req.user.email,
    roleCode: req.user.roleCode,
    module: 'auth',
    action: 'LOGOUT',
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  if (!req.user) return;
  const userMeta = await db.get<{ mfa_enabled: number }>('SELECT mfa_enabled FROM users WHERE id = ?', req.user.id);
  res.json({
    user: {
      ...req.user,
      mfaEnabled: Boolean(userMeta?.mfa_enabled),
    },
  });
});

authRouter.post('/mfa/toggle', requireAuth, async (req, res) => {
  if (!req.user) return;
  const enabled = Boolean(req.body?.enabled);
  await db.run('UPDATE users SET mfa_enabled = ? WHERE id = ? AND company_id = ?', enabled ? 1 : 0, req.user.id, req.user.companyId);
  await logAudit({
    companyId: req.user.companyId,
    userId: req.user.id,
    userEmail: req.user.email,
    roleCode: req.user.roleCode,
    module: 'auth',
    action: enabled ? 'MFA_ENABLED' : 'MFA_DISABLED',
    ipAddress: req.ip,
  });
  res.json({ mfaEnabled: enabled });
});

authRouter.get('/demo-accounts', async (_req, res) => {
  if (process.env.ERP_ALLOW_DEMO_SEED === 'false') {
    res.status(404).json({ error: 'Demo accounts disabled' });
    return;
  }
  const accounts = await db.all(
    `SELECT u.email, u.full_name, r.name AS role_name, r.code AS role_code
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.is_demo = 1 AND u.is_active = 1
     ORDER BY r.id ASC`
  );
  res.json({
    isDemo: true,
    defaultPasswordNote: 'Demo accounts use password Omneity@2026',
    accounts,
  });
});
