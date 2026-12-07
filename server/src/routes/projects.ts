import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { createApprovalRequest, handleZodError, nextDocNo } from '../utils/helpers.js';

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

projectsRouter.get('/', requirePermission('projects', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all<{
    contract_value: number;
    approved_budget: number;
    actual_expenditure: number;
    [k: string]: unknown;
  }>(
    `SELECT p.*, c.name AS customer_name, bu.name AS business_unit_name, u.full_name AS manager_name,
            (SELECT COUNT(*) FROM project_tasks pt WHERE pt.project_id = p.id AND pt.status != 'done') AS pending_tasks
     FROM projects p
     JOIN customers c ON c.id = p.customer_id
     LEFT JOIN business_units bu ON bu.id = p.business_unit_id
     LEFT JOIN users u ON u.id = p.project_manager_id
     WHERE p.company_id = ? ORDER BY p.id DESC`,
    cid
  );

  const enriched = rows.map((p) => ({
    ...p,
    expected_profit: p.contract_value - p.approved_budget,
    actual_profit: p.contract_value - p.actual_expenditure,
    budget_variance: p.approved_budget - p.actual_expenditure,
    is_over_budget: p.actual_expenditure > p.approved_budget,
  }));
  res.json({ projects: enriched });
});

projectsRouter.get('/:id', requirePermission('projects', 'view'), async (req, res) => {
  const id = Number(req.params.id);
  const cid = req.user!.companyId;
  const project = await db.get<{ contract_value: number; approved_budget: number; actual_expenditure: number; [k: string]: unknown }>(
    `SELECT p.*, c.name AS customer_name, c.contact_person, c.phone AS customer_phone, bu.name AS business_unit_name, u.full_name AS manager_name
     FROM projects p
     JOIN customers c ON c.id = p.customer_id
     LEFT JOIN business_units bu ON bu.id = p.business_unit_id
     LEFT JOIN users u ON u.id = p.project_manager_id
     WHERE p.id = ? AND p.company_id = ?`,
    id,
    cid
  );

  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const milestones = await db.all('SELECT * FROM project_milestones WHERE project_id = ? ORDER BY id', id);
  const tasks = await db.all<{ status: string }>(
    `SELECT pt.*, u.full_name AS assigned_name FROM project_tasks pt LEFT JOIN users u ON u.id = pt.assigned_to WHERE pt.project_id = ? ORDER BY pt.id DESC`,
    id
  );
  const expenses = await db.all('SELECT * FROM project_expenses WHERE project_id = ? ORDER BY id DESC', id);
  const contractors = await db.all('SELECT * FROM project_contractors WHERE project_id = ? ORDER BY id', id);
  const siteReports = await db.all(
    `SELECT spr.*, u.full_name AS reporter_name FROM site_progress_reports spr LEFT JOIN users u ON u.id = spr.reported_by WHERE spr.project_id = ? ORDER BY spr.id DESC`,
    id
  );

  res.json({
    project: {
      ...project,
      expected_profit: project.contract_value - project.approved_budget,
      actual_profit: project.contract_value - project.actual_expenditure,
      pending_activities: tasks.filter((t) => t.status !== 'done').length,
    },
    milestones,
    tasks,
    expenses,
    contractors,
    siteReports,
  });
});

projectsRouter.post('/', requirePermission('projects', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        name: z.string().min(3),
        customer_id: z.number().int(),
        business_unit_id: z.number().int().nullable().optional(),
        start_date: z.string(),
        target_end_date: z.string().optional(),
        contract_value: z.number().nonnegative(),
        approved_budget: z.number().nonnegative(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const code = await nextDocNo('projects', 'project_code', 'PRJ', cid);

    const prjId = await runInTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO projects (company_id, branch_id, business_unit_id, project_code, name, customer_id, project_manager_id, start_date, target_end_date, contract_value, approved_budget, status, budget_approval_status, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'pending', 0)`,
        cid,
        req.user!.branchId,
        data.business_unit_id ?? null,
        code,
        data.name,
        data.customer_id,
        req.user!.id,
        data.start_date,
        data.target_end_date ?? null,
        data.contract_value,
        data.approved_budget
      );
      const id = r.lastInsertRowid;
      await createApprovalRequest(
        {
          companyId: cid,
          module: 'projects',
          entityType: 'project_budget',
          entityId: id,
          entityRef: code,
          title: `Project Budget Approval: ${data.name}`,
          amount: data.approved_budget,
          requesterId: req.user!.id,
        },
        tx
      );
      return id;
    });

    res.status(201).json({ id: prjId, project_code: code });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create project' });
  }
});

projectsRouter.post('/:id/tasks', requirePermission('projects', 'edit'), async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const cid = req.user!.companyId;
    const prj = await db.get('SELECT id FROM projects WHERE id = ? AND company_id = ?', projectId, cid);
    if (!prj) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const data = z
      .object({
        title: z.string().min(2),
        priority: z.enum(['low', 'medium', 'high']).default('medium'),
        due_date: z.string().optional(),
        notes: z.string().optional(),
      })
      .parse(req.body);
    const r = await db.run(
      'INSERT INTO project_tasks (project_id, title, assigned_to, priority, due_date, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
      projectId,
      data.title,
      req.user!.id,
      data.priority,
      data.due_date ?? null,
      'todo',
      data.notes ?? ''
    );
    res.status(201).json({ id: r.lastInsertRowid });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to add task' });
  }
});

projectsRouter.patch('/:projectId/tasks/:taskId', requirePermission('projects', 'edit'), async (req, res) => {
  const projectId = Number(req.params.projectId);
  const taskId = Number(req.params.taskId);
  const cid = req.user!.companyId;
  const prj = await db.get('SELECT id FROM projects WHERE id = ? AND company_id = ?', projectId, cid);
  if (!prj) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }
  const { status, logged_hours } = req.body as { status?: string; logged_hours?: number };
  if (status) await db.run('UPDATE project_tasks SET status = ? WHERE id = ? AND project_id = ?', status, taskId, projectId);
  if (typeof logged_hours === 'number')
    await db.run('UPDATE project_tasks SET logged_hours = ? WHERE id = ? AND project_id = ?', logged_hours, taskId, projectId);
  res.json({ ok: true });
});

projectsRouter.post('/:id/expenses', requirePermission('projects', 'edit'), async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const cid = req.user!.companyId;
    const prj = await db.get('SELECT id FROM projects WHERE id = ? AND company_id = ?', projectId, cid);
    if (!prj) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const data = z
      .object({
        expense_type: z.enum(['material', 'labor', 'contractor', 'site', 'transport']),
        description: z.string().min(2),
        amount: z.number().positive(),
        expense_date: z.string().optional(),
      })
      .parse(req.body);

    const expDate = data.expense_date ?? new Date().toISOString().slice(0, 10);
    await runInTransaction(async (tx) => {
      await tx.run(
        `INSERT INTO project_expenses (project_id, company_id, expense_type, description, amount, expense_date, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        projectId,
        cid,
        data.expense_type,
        data.description,
        data.amount,
        expDate,
        req.user!.id
      );

      await tx.run(
        `UPDATE projects
         SET actual_expenditure = actual_expenditure + ?,
             material_cost = material_cost + ?,
             labor_cost = labor_cost + ?
         WHERE id = ? AND company_id = ?`,
        data.amount,
        data.expense_type === 'material' ? data.amount : 0,
        data.expense_type === 'labor' ? data.amount : 0,
        projectId,
        cid
      );
    });
    res.status(201).json({ ok: true });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to record project expense' });
  }
});

projectsRouter.post('/:id/site-reports', requirePermission('projects', 'edit'), async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const cid = req.user!.companyId;
    const data = z
      .object({
        progress_pct: z.number().min(0).max(100),
        summary: z.string().min(3),
        issues: z.string().optional(),
      })
      .parse(req.body);

    const today = new Date().toISOString().slice(0, 10);
    await runInTransaction(async (tx) => {
      await tx.run(
        `INSERT INTO site_progress_reports (project_id, report_date, reported_by, progress_pct, summary, issues)
         VALUES (?, ?, ?, ?, ?, ?)`,
        projectId,
        today,
        req.user!.id,
        data.progress_pct,
        data.summary,
        data.issues ?? ''
      );
      await tx.run('UPDATE projects SET completion_pct = ? WHERE id = ? AND company_id = ?', data.progress_pct, projectId, cid);
    });
    res.status(201).json({ ok: true });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to log site progress report' });
  }
});

projectsRouter.post('/:id/milestones', requirePermission('projects', 'edit'), async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const cid = req.user!.companyId;
    const proj = await db.get('SELECT id FROM projects WHERE id = ? AND company_id = ?', projectId, cid);
    if (!proj) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const data = z
      .object({
        title: z.string().min(2),
        due_date: z.string().optional(),
        weight_pct: z.number().min(0).max(100).default(20),
      })
      .parse(req.body);
    const r = await db.run(
      `INSERT INTO project_milestones (project_id, title, due_date, weight_pct, status) VALUES (?, ?, ?, ?, 'pending')`,
      projectId,
      data.title,
      data.due_date ?? null,
      data.weight_pct
    );
    res.status(201).json({ id: r.lastInsertRowid });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to add milestone' });
  }
});

projectsRouter.patch('/:id/milestones/:milestoneId', requirePermission('projects', 'edit'), async (req, res) => {
  const projectId = Number(req.params.id);
  const milestoneId = Number(req.params.milestoneId);
  const cid = req.user!.companyId;
  const proj = await db.get('SELECT id FROM projects WHERE id = ? AND company_id = ?', projectId, cid);
  if (!proj) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }
  const status = String(req.body.status || 'completed');
  await db.run(
    `UPDATE project_milestones SET status = ?, completed_at = CASE WHEN ? = 'completed' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id = ? AND project_id = ?`,
    status,
    status,
    milestoneId,
    projectId
  );
  res.json({ ok: true });
});

projectsRouter.post('/:id/contractors', requirePermission('projects', 'edit'), async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    const cid = req.user!.companyId;
    const proj = await db.get('SELECT id FROM projects WHERE id = ? AND company_id = ?', projectId, cid);
    if (!proj) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const data = z
      .object({
        contractor_name: z.string().min(2),
        scope: z.string().optional(),
        contract_amount: z.number().nonnegative().default(0),
      })
      .parse(req.body);
    const r = await db.run(
      `INSERT INTO project_contractors (project_id, contractor_name, scope, contract_amount, paid_amount, status) VALUES (?, ?, ?, ?, 0, 'active')`,
      projectId,
      data.contractor_name,
      data.scope ?? '',
      data.contract_amount
    );
    res.status(201).json({ id: r.lastInsertRowid });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to add contractor' });
  }
});

projectsRouter.post('/:id/complete', requirePermission('projects', 'approve'), async (req, res) => {
  const projectId = Number(req.params.id);
  const cid = req.user!.companyId;
  await db.run(
    "UPDATE projects SET status = 'completed', completion_pct = 100, completion_approved_by = ? WHERE id = ? AND company_id = ?",
    req.user!.id,
    projectId,
    cid
  );
  await logAudit({
    companyId: cid,
    userId: req.user!.id,
    userEmail: req.user!.email,
    roleCode: req.user!.roleCode,
    module: 'projects',
    action: 'APPROVE_PROJECT_COMPLETION',
    entityType: 'project',
    entityId: projectId,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});
