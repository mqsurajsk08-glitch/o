import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { handleZodError, nextDocNo } from '../utils/helpers.js';

export const productionRouter = Router();
productionRouter.use(requireAuth);

productionRouter.get('/boms', requirePermission('production', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const boms = await db.all<{ id: number }>(
    `SELECT b.*, i.name AS finished_item_name, i.sku AS finished_sku, bu.name AS business_unit_name
     FROM boms b
     JOIN items i ON i.id = b.finished_item_id
     LEFT JOIN business_units bu ON bu.id = b.business_unit_id
     WHERE b.company_id = ? ORDER BY b.id DESC`,
    cid
  );

  const components = await db.all<{ bom_id: number }>(
    `SELECT bc.*, i.sku, i.name AS item_name, i.unit, i.standard_cost
     FROM bom_components bc
     JOIN items i ON i.id = bc.item_id
     JOIN boms b ON b.id = bc.bom_id
     WHERE b.company_id = ?`,
    cid
  );

  res.json({
    boms: boms.map((b) => ({
      ...b,
      components: components.filter((c) => c.bom_id === b.id),
    })),
  });
});

productionRouter.post('/boms', requirePermission('production', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        bom_code: z.string().min(2),
        name: z.string().min(2),
        finished_item_id: z.number().int(),
        business_unit_id: z.number().int().nullable().optional(),
        standard_batch_qty: z.number().positive().default(1),
        labor_cost_per_unit: z.number().nonnegative().default(0),
        overhead_cost_per_unit: z.number().nonnegative().default(0),
        components: z
          .array(
            z.object({
              item_id: z.number().int(),
              qty_per_batch: z.number().positive(),
              wastage_pct: z.number().min(0).max(50).default(0),
            })
          )
          .min(1),
      })
      .parse(req.body);

    const cid = req.user!.companyId;
    const bomId = await runInTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO boms (company_id, business_unit_id, bom_code, finished_item_id, name, standard_batch_qty, labor_cost_per_unit, overhead_cost_per_unit, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        cid,
        data.business_unit_id ?? null,
        data.bom_code.toUpperCase(),
        data.finished_item_id,
        data.name,
        data.standard_batch_qty,
        data.labor_cost_per_unit,
        data.overhead_cost_per_unit
      );
      const id = r.lastInsertRowid;
      for (const c of data.components) {
        await tx.run(`INSERT INTO bom_components (bom_id, item_id, qty_per_batch, wastage_pct) VALUES (?, ?, ?, ?)`, id, c.item_id, c.qty_per_batch, c.wastage_pct);
      }
      return id;
    });
    res.status(201).json({ id: bomId });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(400).json({ error: 'Failed to create BOM' });
  }
});

productionRouter.get('/work-orders', requirePermission('production', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all<{
    planned_qty: number;
    actual_qty: number;
    rejected_qty: number;
    total_cost: number;
    [k: string]: unknown;
  }>(
    `SELECT wo.*, b.name AS bom_name, b.bom_code, i.name AS finished_item_name,
            m.name AS machine_name, bu.name AS business_unit_name, u.full_name AS supervisor_name
     FROM work_orders wo
     JOIN boms b ON b.id = wo.bom_id
     JOIN items i ON i.id = b.finished_item_id
     LEFT JOIN machines m ON m.id = wo.machine_id
     LEFT JOIN business_units bu ON bu.id = wo.business_unit_id
     LEFT JOIN users u ON u.id = wo.supervisor_id
     WHERE wo.company_id = ? ORDER BY wo.id DESC`,
    cid
  );

  const enriched = rows.map((wo) => ({
    ...wo,
    efficiency_pct: wo.planned_qty > 0 ? Math.round((wo.actual_qty / wo.planned_qty) * 100) : 0,
    rejection_rate_pct:
      wo.actual_qty + wo.rejected_qty > 0 ? Number(((wo.rejected_qty / (wo.actual_qty + wo.rejected_qty)) * 100).toFixed(2)) : 0,
    cost_per_unit: wo.actual_qty > 0 ? Math.round(wo.total_cost / wo.actual_qty) : 0,
  }));
  res.json({ workOrders: enriched });
});

productionRouter.post('/work-orders', requirePermission('production', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        bom_id: z.number().int(),
        machine_id: z.number().int().nullable().optional(),
        sales_order_id: z.number().int().nullable().optional(),
        planned_qty: z.number().positive(),
        planned_start: z.string().optional(),
        planned_end: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const bom = await db.get<{ id: number; business_unit_id: number | null }>('SELECT id, business_unit_id FROM boms WHERE id = ? AND company_id = ?', data.bom_id, cid);
    if (!bom) {
      res.status(404).json({ error: 'BOM not found' });
      return;
    }

    const woNo = await nextDocNo('work_orders', 'wo_no', 'WO', cid);
    const r = await db.run(
      `INSERT INTO work_orders (company_id, branch_id, business_unit_id, wo_no, bom_id, sales_order_id, machine_id, planned_qty, planned_start, planned_end, status, supervisor_id, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'planned', ?, 0)`,
      cid,
      req.user!.branchId,
      bom.business_unit_id,
      woNo,
      bom.id,
      data.sales_order_id ?? null,
      data.machine_id ?? null,
      data.planned_qty,
      data.planned_start ?? new Date().toISOString().slice(0, 10),
      data.planned_end ?? null,
      req.user!.id
    );

    res.status(201).json({ id: r.lastInsertRowid, wo_no: woNo });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create work order' });
  }
});

productionRouter.post('/work-orders/:id/record-output', requirePermission('production', 'edit'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const cid = req.user!.companyId;
    const data = z
      .object({
        actual_qty: z.number().nonnegative(),
        rejected_qty: z.number().nonnegative().default(0),
        wastage_qty: z.number().nonnegative().default(0),
        labor_hours: z.number().nonnegative().default(0),
        labor_cost: z.number().nonnegative().default(0),
        material_cost: z.number().nonnegative().default(0),
        status: z.enum(['planned', 'in_progress', 'qc_pending', 'completed', 'rework']),
        transfer_to_warehouse_id: z.number().int().nullable().optional(),
      })
      .parse(req.body);

    const wo = await db.get<{ id: number; wo_no: string; finished_item_id: number; status: string }>(
      `SELECT wo.*, b.finished_item_id
       FROM work_orders wo
       JOIN boms b ON b.id = wo.bom_id
       WHERE wo.id = ? AND wo.company_id = ?`,
      id,
      cid
    );
    if (!wo) {
      res.status(404).json({ error: 'Work order not found' });
      return;
    }

    const totalCost = data.labor_cost + data.material_cost;
    const today = new Date().toISOString().slice(0, 10);
    await runInTransaction(async (tx) => {
      await tx.run(
        `UPDATE work_orders
         SET actual_qty = ?, rejected_qty = ?, wastage_qty = ?, labor_hours = ?, labor_cost = ?, material_cost = ?, total_cost = ?, status = ?,
             actual_end = CASE WHEN ? = 'completed' THEN ? ELSE actual_end END
         WHERE id = ? AND company_id = ?`,
        data.actual_qty,
        data.rejected_qty,
        data.wastage_qty,
        data.labor_hours,
        data.labor_cost,
        data.material_cost,
        totalCost,
        data.status,
        data.status,
        today,
        id,
        cid
      );

      if (data.status === 'completed' && data.transfer_to_warehouse_id && data.actual_qty > 0 && wo.status !== 'completed') {
        const unitCost = totalCost > 0 ? totalCost / data.actual_qty : 0;
        await tx.run(
          `INSERT INTO inventory_stock (company_id, warehouse_id, item_id, batch_no, serial_no, qty_on_hand, unit_cost)
           VALUES (?, ?, ?, ?, '', ?, ?)
           ON CONFLICT(company_id, warehouse_id, item_id, batch_no, serial_no) DO UPDATE SET
             qty_on_hand = inventory_stock.qty_on_hand + excluded.qty_on_hand,
             unit_cost = excluded.unit_cost,
             updated_at = CURRENT_TIMESTAMP`,
          cid,
          data.transfer_to_warehouse_id,
          wo.finished_item_id,
          wo.wo_no,
          data.actual_qty,
          unitCost
        );

        await tx.run(
          `INSERT INTO stock_movements (company_id, item_id, warehouse_id, movement_type, qty, unit_cost, reference_type, reference_id, batch_no, performed_by, notes)
           VALUES (?, ?, ?, 'production_output', ?, ?, 'work_order', ?, ?, ?, 'Finished goods transferred from production')`,
          cid,
          wo.finished_item_id,
          data.transfer_to_warehouse_id,
          data.actual_qty,
          unitCost,
          wo.wo_no,
          wo.wo_no,
          req.user!.id
        );
      }
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'production',
      action: 'UPDATE_WORK_ORDER_OUTPUT',
      entityType: 'work_order',
      entityId: id,
      details: data,
      ipAddress: req.ip,
    });

    res.json({ ok: true, total_cost: totalCost });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to update work order' });
  }
});
