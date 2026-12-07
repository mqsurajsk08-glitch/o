import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { handleZodError, nextDocNo } from '../utils/helpers.js';

export const operationsRouter = Router();
operationsRouter.use(requireAuth);

operationsRouter.get('/machines', requirePermission('maintenance', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const machines = await db.all<{
    runtime_hours: number;
    breakdown_count: number;
    next_service_date: string | null;
    status: string;
    [k: string]: unknown;
  }>(
    `SELECT m.*, bu.name AS business_unit_name,
            COALESCE((SELECT SUM(ml.downtime_hours) FROM maintenance_logs ml WHERE ml.machine_id = m.id), 0) AS total_downtime_hours,
            COALESCE((SELECT SUM(ml.total_cost) FROM maintenance_logs ml WHERE ml.machine_id = m.id), 0) AS total_maintenance_cost
     FROM machines m
     LEFT JOIN business_units bu ON bu.id = m.business_unit_id
     WHERE m.company_id = ? ORDER BY m.id DESC`,
    cid
  );

  const today = new Date().toISOString().slice(0, 10);
  const enriched = machines.map((m) => {
    let riskScore = Math.min(95, m.breakdown_count * 18 + Math.floor(m.runtime_hours / 300));
    if (m.next_service_date && m.next_service_date < today) riskScore = Math.min(99, riskScore + 20);
    if (m.status === 'breakdown') riskScore = 99;
    const riskLevel = riskScore >= 65 ? 'high' : riskScore >= 35 ? 'medium' : 'low';
    return {
      ...m,
      ai_predictive_risk_score: riskScore,
      ai_predictive_risk_level: riskLevel,
    };
  });
  res.json({ machines: enriched });
});

operationsRouter.post('/machines', requirePermission('maintenance', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        machine_code: z.string().min(2),
        name: z.string().min(2),
        model: z.string().optional(),
        manufacturer: z.string().optional(),
        serial_no: z.string().optional(),
        business_unit_id: z.number().int().nullable().optional(),
        next_service_date: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const today = new Date().toISOString().slice(0, 10);
    const r = await db.run(
      `INSERT INTO machines (company_id, branch_id, business_unit_id, machine_code, name, model, manufacturer, serial_no, install_date, next_service_date, status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'operational', 0)`,
      cid,
      req.user!.branchId,
      data.business_unit_id ?? null,
      data.machine_code.toUpperCase(),
      data.name,
      data.model ?? '',
      data.manufacturer ?? '',
      data.serial_no ?? '',
      today,
      data.next_service_date ?? null
    );
    res.status(201).json({ id: r.lastInsertRowid });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(400).json({ error: 'Failed to register machine' });
  }
});

operationsRouter.get('/maintenance-logs', requirePermission('maintenance', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT ml.*, m.machine_code, m.name AS machine_name, u.full_name AS assigned_name
     FROM maintenance_logs ml
     JOIN machines m ON m.id = ml.machine_id
     LEFT JOIN users u ON u.id = ml.assigned_to
     WHERE ml.company_id = ? ORDER BY ml.id DESC`,
    cid
  );
  res.json({ logs: rows });
});

operationsRouter.post('/maintenance-logs', requirePermission('maintenance', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        machine_id: z.number().int(),
        maintenance_type: z.enum(['preventive', 'breakdown', 'predictive']),
        scheduled_date: z.string().optional(),
        downtime_hours: z.number().nonnegative().default(0),
        spare_parts_cost: z.number().nonnegative().default(0),
        labor_cost: z.number().nonnegative().default(0),
        issue_description: z.string().min(3),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const totalCost = data.spare_parts_cost + data.labor_cost;

    const logId = await runInTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO maintenance_logs (company_id, machine_id, maintenance_type, reported_by, assigned_to, scheduled_date, downtime_hours, spare_parts_cost, labor_cost, total_cost, issue_description, status, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0)`,
        cid,
        data.machine_id,
        data.maintenance_type,
        req.user!.id,
        req.user!.id,
        data.scheduled_date ?? new Date().toISOString().slice(0, 10),
        data.downtime_hours,
        data.spare_parts_cost,
        data.labor_cost,
        totalCost,
        data.issue_description
      );
      if (data.maintenance_type === 'breakdown') {
        await tx.run("UPDATE machines SET status = 'breakdown', breakdown_count = breakdown_count + 1 WHERE id = ? AND company_id = ?", data.machine_id, cid);
      } else {
        await tx.run("UPDATE machines SET status = 'maintenance' WHERE id = ? AND company_id = ?", data.machine_id, cid);
      }
      return r.lastInsertRowid;
    });
    res.status(201).json({ id: logId });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create maintenance request' });
  }
});

operationsRouter.patch('/maintenance-logs/:id/complete', requirePermission('maintenance', 'edit'), async (req, res) => {
  const id = Number(req.params.id);
  const cid = req.user!.companyId;
  const log = await db.get<{ id: number; machine_id: number }>('SELECT id, machine_id FROM maintenance_logs WHERE id = ? AND company_id = ?', id, cid);
  if (!log) {
    res.status(404).json({ error: 'Maintenance log not found' });
    return;
  }
  const { resolution_notes, downtime_hours, spare_parts_cost, labor_cost } = req.body as {
    resolution_notes?: string;
    downtime_hours?: number;
    spare_parts_cost?: number;
    labor_cost?: number;
  };
  const today = new Date().toISOString().slice(0, 10);
  await runInTransaction(async (tx) => {
    const sp = Number(spare_parts_cost ?? 0);
    const lb = Number(labor_cost ?? 0);
    await tx.run(
      `UPDATE maintenance_logs
       SET status = 'completed', completed_date = ?,
           resolution_notes = COALESCE(?, resolution_notes),
           downtime_hours = CASE WHEN ? > 0 THEN ? ELSE downtime_hours END,
           spare_parts_cost = CASE WHEN ? > 0 THEN ? ELSE spare_parts_cost END,
           labor_cost = CASE WHEN ? > 0 THEN ? ELSE labor_cost END,
           total_cost = CASE WHEN (? + ?) > 0 THEN (? + ?) ELSE total_cost END
       WHERE id = ? AND company_id = ?`,
      today,
      resolution_notes ?? null,
      downtime_hours ?? 0,
      downtime_hours ?? 0,
      sp,
      sp,
      lb,
      lb,
      sp,
      lb,
      sp,
      lb,
      id,
      cid
    );

    await tx.run("UPDATE machines SET status = 'operational', last_service_date = ? WHERE id = ? AND company_id = ?", today, log.machine_id, cid);
  });
  res.json({ ok: true });
});

operationsRouter.get('/quality', requirePermission('quality', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT q.*, i.sku, i.name AS item_name, u.full_name AS inspector_name
     FROM quality_inspections q
     LEFT JOIN items i ON i.id = q.item_id
     LEFT JOIN users u ON u.id = q.inspector_id
     WHERE q.company_id = ? ORDER BY q.id DESC`,
    cid
  );
  res.json({ inspections: rows });
});

operationsRouter.post('/quality', requirePermission('quality', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        stage: z.enum(['incoming', 'in_process', 'finished']),
        reference_type: z.string().optional(),
        reference_id: z.string().optional(),
        item_id: z.number().int().nullable().optional(),
        sample_size: z.number().positive(),
        passed_qty: z.number().nonnegative(),
        failed_qty: z.number().nonnegative().default(0),
        result: z.enum(['pass', 'fail', 'conditional']),
        ncr_raised: z.boolean().default(false),
        capa_action: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const qcNo = await nextDocNo('quality_inspections', 'inspection_no', 'QC', cid);
    const today = new Date().toISOString().slice(0, 10);
    const r = await db.run(
      `INSERT INTO quality_inspections (company_id, branch_id, inspection_no, stage, reference_type, reference_id, item_id, inspector_id, inspection_date, sample_size, passed_qty, failed_qty, result, ncr_raised, capa_action, status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0)`,
      cid,
      req.user!.branchId,
      qcNo,
      data.stage,
      data.reference_type ?? '',
      data.reference_id ?? '',
      data.item_id ?? null,
      req.user!.id,
      today,
      data.sample_size,
      data.passed_qty,
      data.failed_qty,
      data.result,
      data.ncr_raised ? 1 : 0,
      data.capa_action ?? ''
    );
    res.status(201).json({ id: r.lastInsertRowid, inspection_no: qcNo });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create quality inspection' });
  }
});

operationsRouter.patch('/quality/:id/approve', requirePermission('quality', 'approve'), async (req, res) => {
  const id = Number(req.params.id);
  const cid = req.user!.companyId;
  await db.run("UPDATE quality_inspections SET status = 'approved', approved_by = ? WHERE id = ? AND company_id = ?", req.user!.id, id, cid);
  await logAudit({
    companyId: cid,
    userId: req.user!.id,
    userEmail: req.user!.email,
    roleCode: req.user!.roleCode,
    module: 'quality',
    action: 'APPROVE_QC_INSPECTION',
    entityType: 'quality_inspection',
    entityId: id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

operationsRouter.get('/service', requirePermission('service', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT st.*, c.name AS customer_name, p.project_code, u.full_name AS engineer_name, bu.name AS business_unit_name
     FROM service_tickets st
     JOIN customers c ON c.id = st.customer_id
     LEFT JOIN projects p ON p.id = st.project_id
     LEFT JOIN users u ON u.id = st.assigned_engineer_id
     LEFT JOIN business_units bu ON bu.id = st.business_unit_id
     WHERE st.company_id = ? ORDER BY st.id DESC`,
    cid
  );
  res.json({ tickets: rows });
});

operationsRouter.post('/service', requirePermission('service', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        customer_id: z.number().int(),
        project_id: z.number().int().nullable().optional(),
        business_unit_id: z.number().int().nullable().optional(),
        ticket_type: z.enum(['installation', 'complaint', 'preventive_service', 'warranty']),
        subject: z.string().min(3),
        description: z.string().optional(),
        priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
        warranty_status: z.enum(['in_warranty', 'out_of_warranty', 'amc']).default('in_warranty'),
        visit_date: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const ticketNo = await nextDocNo('service_tickets', 'ticket_no', 'SRV', cid);
    const r = await db.run(
      `INSERT INTO service_tickets (company_id, branch_id, business_unit_id, ticket_no, customer_id, project_id, ticket_type, subject, description, priority, warranty_status, assigned_engineer_id, visit_date, status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0)`,
      cid,
      req.user!.branchId,
      data.business_unit_id ?? null,
      ticketNo,
      data.customer_id,
      data.project_id ?? null,
      data.ticket_type,
      data.subject,
      data.description ?? '',
      data.priority,
      data.warranty_status,
      req.user!.id,
      data.visit_date ?? null
    );
    res.status(201).json({ id: r.lastInsertRowid, ticket_no: ticketNo });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create service ticket' });
  }
});

operationsRouter.patch('/service/:id', requirePermission('service', 'edit'), async (req, res) => {
  const id = Number(req.params.id);
  const cid = req.user!.companyId;
  const { status, visit_report, spare_parts_used, resolution_notes, feedback_rating } = req.body as {
    status?: string;
    visit_report?: string;
    spare_parts_used?: string;
    resolution_notes?: string;
    feedback_rating?: number;
  };
  await db.run(
    `UPDATE service_tickets
     SET status = COALESCE(?, status),
         visit_report = COALESCE(?, visit_report),
         spare_parts_used = COALESCE(?, spare_parts_used),
         resolution_notes = COALESCE(?, resolution_notes),
         feedback_rating = COALESCE(?, feedback_rating)
     WHERE id = ? AND company_id = ?`,
    status ?? null,
    visit_report ?? null,
    spare_parts_used ?? null,
    resolution_notes ?? null,
    feedback_rating ?? null,
    id,
    cid
  );
  res.json({ ok: true });
});
