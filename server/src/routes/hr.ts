import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { createApprovalRequest, handleZodError, nextDocNo } from '../utils/helpers.js';

export const hrRouter = Router();
hrRouter.use(requireAuth);

function isHrPrivileged(roleCode: string): boolean {
  return ['super_admin', 'owner_director', 'general_manager', 'hr_manager', 'accounts_manager', 'department_head'].includes(roleCode);
}

hrRouter.get('/employees', requirePermission('hr', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const privileged = isHrPrivileged(req.user!.roleCode);
  const rows = privileged
    ? await db.all(
        `SELECT e.*, d.name AS department_name, b.name AS branch_name
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN branches b ON b.id = e.branch_id
         WHERE e.company_id = ? ORDER BY e.id DESC`,
        cid
      )
    : await db.all(
        `SELECT e.*, d.name AS department_name, b.name AS branch_name
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN branches b ON b.id = e.branch_id
         WHERE e.company_id = ? AND e.user_id = ?`,
        cid,
        req.user!.id
      );
  res.json({ employees: rows, scopedToSelf: !privileged });
});

hrRouter.post('/employees', requirePermission('hr', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        full_name: z.string().min(2),
        designation: z.string().min(2),
        department_id: z.number().int().nullable().optional(),
        branch_id: z.number().int().nullable().optional(),
        join_date: z.string().optional(),
        shift_name: z.string().default('General (09:00-18:00)'),
        base_salary: z.number().nonnegative(),
        hra: z.number().nonnegative().default(0),
        allowances: z.number().nonnegative().default(0),
        deductions: z.number().nonnegative().default(0),
        phone: z.string().optional(),
        email: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const code = await nextDocNo('employees', 'employee_code', 'EMP', cid);
    const r = await db.run(
      `INSERT INTO employees (company_id, branch_id, department_id, employee_code, full_name, designation, join_date, shift_name, base_salary, hra, allowances, deductions, phone, email, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      cid,
      data.branch_id ?? req.user!.branchId,
      data.department_id ?? req.user!.departmentId,
      code,
      data.full_name,
      data.designation,
      data.join_date ?? new Date().toISOString().slice(0, 10),
      data.shift_name,
      data.base_salary,
      data.hra,
      data.allowances,
      data.deductions,
      data.phone ?? '',
      data.email ?? ''
    );
    res.status(201).json({ id: r.lastInsertRowid, employee_code: code });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to onboard employee' });
  }
});

hrRouter.get('/attendance', requirePermission('hr', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const privileged = isHrPrivileged(req.user!.roleCode);
  const rows = privileged
    ? await db.all(
        `SELECT a.*, e.employee_code, e.full_name, d.name AS department_name
         FROM attendance a
         JOIN employees e ON e.id = a.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE a.company_id = ? ORDER BY a.attendance_date DESC, a.id DESC LIMIT 100`,
        cid
      )
    : await db.all(
        `SELECT a.*, e.employee_code, e.full_name, d.name AS department_name
         FROM attendance a
         JOIN employees e ON e.id = a.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE a.company_id = ? AND e.user_id = ? ORDER BY a.attendance_date DESC LIMIT 30`,
        cid,
        req.user!.id
      );
  res.json({ attendance: rows });
});

hrRouter.post('/attendance', requirePermission('hr', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        employee_id: z.number().int().optional(),
        attendance_date: z.string().optional(),
        check_in: z.string().optional(),
        check_out: z.string().optional(),
        status: z.enum(['present', 'absent', 'half_day', 'leave', 'wfh']).default('present'),
        notes: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    let empId = data.employee_id;
    if (!empId || !isHrPrivileged(req.user!.roleCode)) {
      const selfEmp = await db.get<{ id: number }>('SELECT id FROM employees WHERE user_id = ? AND company_id = ?', req.user!.id, cid);
      if (!selfEmp) {
        res.status(400).json({ error: 'No employee profile linked to user' });
        return;
      }
      empId = selfEmp.id;
    }
    const dt = data.attendance_date ?? new Date().toISOString().slice(0, 10);
    await db.run(
      `INSERT INTO attendance (company_id, employee_id, attendance_date, check_in, check_out, status, shift_name, notes)
       VALUES (?, ?, ?, ?, ?, ?, 'General (09:00-18:00)', ?)
       ON CONFLICT(employee_id, attendance_date) DO UPDATE SET
         check_in = COALESCE(excluded.check_in, attendance.check_in),
         check_out = COALESCE(excluded.check_out, attendance.check_out),
         status = excluded.status,
         notes = excluded.notes`,
      cid,
      empId,
      dt,
      data.check_in ?? '09:00',
      data.check_out ?? null,
      data.status,
      data.notes ?? ''
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to record attendance' });
  }
});

hrRouter.get('/leaves', requirePermission('hr', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const privileged = isHrPrivileged(req.user!.roleCode);
  const rows = privileged
    ? await db.all(
        `SELECT lr.*, e.employee_code, e.full_name
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id
         WHERE lr.company_id = ? ORDER BY lr.id DESC`,
        cid
      )
    : await db.all(
        `SELECT lr.*, e.employee_code, e.full_name
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id
         WHERE lr.company_id = ? AND e.user_id = ? ORDER BY lr.id DESC`,
        cid,
        req.user!.id
      );
  res.json({ leaves: rows });
});

hrRouter.post('/leaves', requirePermission('hr', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        employee_id: z.number().int().optional(),
        leave_type: z.string().min(2),
        start_date: z.string(),
        end_date: z.string(),
        days: z.number().positive(),
        reason: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    let emp: { id: number; full_name: string } | undefined;
    if (data.employee_id && isHrPrivileged(req.user!.roleCode)) {
      emp = await db.get<{ id: number; full_name: string }>('SELECT id, full_name FROM employees WHERE id = ? AND company_id = ?', data.employee_id, cid);
    } else {
      emp = await db.get<{ id: number; full_name: string }>('SELECT id, full_name FROM employees WHERE user_id = ? AND company_id = ?', req.user!.id, cid);
    }
    if (!emp) {
      res.status(400).json({ error: 'Employee profile not found' });
      return;
    }

    const lvId = await runInTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO leave_requests (company_id, employee_id, leave_type, start_date, end_date, days, reason, status, approval_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'pending')`,
        cid,
        emp!.id,
        data.leave_type,
        data.start_date,
        data.end_date,
        data.days,
        data.reason ?? ''
      );
      const id = r.lastInsertRowid;
      await createApprovalRequest(
        {
          companyId: cid,
          module: 'hr',
          entityType: 'leave_request',
          entityId: id,
          entityRef: `LV-${id}`,
          title: `${data.leave_type} (${data.days} days) - ${emp!.full_name}`,
          requesterId: req.user!.id,
        },
        tx
      );
      return id;
    });
    res.status(201).json({ id: lvId });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to submit leave request' });
  }
});

hrRouter.get('/payroll', requirePermission('hr', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const privileged = isHrPrivileged(req.user!.roleCode);
  const rows = privileged
    ? await db.all(
        `SELECT pr.*, e.employee_code, e.full_name, e.designation
         FROM payroll_runs pr
         JOIN employees e ON e.id = pr.employee_id
         WHERE pr.company_id = ? ORDER BY pr.pay_month DESC, pr.id DESC`,
        cid
      )
    : await db.all(
        `SELECT pr.*, e.employee_code, e.full_name, e.designation
         FROM payroll_runs pr
         JOIN employees e ON e.id = pr.employee_id
         WHERE pr.company_id = ? AND e.user_id = ? ORDER BY pr.pay_month DESC`,
        cid,
        req.user!.id
      );
  res.json({ payroll: rows });
});

hrRouter.post('/payroll/run', requirePermission('hr', 'approve'), async (req, res) => {
  try {
    const { pay_month, working_days } = z
      .object({
        pay_month: z.string().regex(/^\d{4}-\d{2}$/),
        working_days: z.number().positive().default(26),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const employees = await db.all<{ id: number; base_salary: number; hra: number; allowances: number; deductions: number }>(
      "SELECT id, base_salary, hra, allowances, deductions FROM employees WHERE company_id = ? AND status = 'active'",
      cid
    );

    let processed = 0;
    await runInTransaction(async (tx) => {
      for (const e of employees) {
        const gross = Number(e.base_salary) + Number(e.hra) + Number(e.allowances);
        const net = Math.max(0, gross - Number(e.deductions));
        await tx.run(
          `INSERT INTO payroll_runs (company_id, employee_id, pay_month, working_days, present_days, gross_salary, deductions, net_salary, status, processed_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'processed', ?)
           ON CONFLICT(employee_id, pay_month) DO UPDATE SET
             gross_salary = excluded.gross_salary,
             deductions = excluded.deductions,
             net_salary = excluded.net_salary,
             processed_by = excluded.processed_by`,
          cid,
          e.id,
          pay_month,
          working_days,
          working_days,
          gross,
          e.deductions,
          net,
          req.user!.id
        );
        processed++;
      }
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'hr',
      action: 'RUN_PAYROLL',
      details: { pay_month, employeesProcessed: processed },
      ipAddress: req.ip,
    });
    res.status(201).json({ ok: true, processed });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Payroll run failed' });
  }
});
