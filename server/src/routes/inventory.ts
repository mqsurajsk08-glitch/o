import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { handleZodError } from '../utils/helpers.js';

export const inventoryRouter = Router();
inventoryRouter.use(requireAuth);

inventoryRouter.get('/warehouses', requirePermission('inventory', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT w.*, b.name AS branch_name,
            (SELECT COALESCE(SUM(s.qty_on_hand * s.unit_cost), 0) FROM inventory_stock s WHERE s.warehouse_id = w.id) AS stock_value
     FROM warehouses w
     LEFT JOIN branches b ON b.id = w.branch_id
     WHERE w.company_id = ? ORDER BY w.id`,
    cid
  );
  res.json({ warehouses: rows });
});

inventoryRouter.post('/warehouses', requirePermission('inventory', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        code: z.string().min(2),
        name: z.string().min(2),
        location: z.string().optional(),
        branch_id: z.number().int().nullable().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const r = await db.run(
      'INSERT INTO warehouses (company_id, branch_id, code, name, location) VALUES (?, ?, ?, ?, ?)',
      cid,
      data.branch_id ?? req.user!.branchId,
      data.code.toUpperCase(),
      data.name,
      data.location ?? ''
    );
    res.status(201).json({ id: r.lastInsertRowid });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(400).json({ error: 'Failed to create warehouse' });
  }
});

inventoryRouter.get('/items', requirePermission('inventory', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const typeFilter = typeof req.query.item_type === 'string' ? req.query.item_type : '';
  const q = typeof req.query.q === 'string' ? `%${req.query.q.trim()}%` : '%';

  const rows = await db.all(
    `SELECT i.*,
            COALESCE((SELECT SUM(s.qty_on_hand) FROM inventory_stock s WHERE s.item_id = i.id AND s.company_id = i.company_id), 0) AS total_qty,
            COALESCE((SELECT SUM(s.qty_on_hand * s.unit_cost) FROM inventory_stock s WHERE s.item_id = i.id AND s.company_id = i.company_id), 0) AS total_value
     FROM items i
     WHERE i.company_id = ?
       AND (i.name LIKE ? OR i.sku LIKE ? OR COALESCE(i.barcode, '') LIKE ?)
       ${typeFilter ? 'AND i.item_type = ?' : ''}
     ORDER BY i.id DESC`,
    ...(typeFilter ? [cid, q, q, q, typeFilter] : [cid, q, q, q])
  );
  res.json({ items: rows });
});

inventoryRouter.post('/items', requirePermission('inventory', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        sku: z.string().min(2),
        name: z.string().min(2),
        category: z.string().optional(),
        item_type: z.enum(['raw_material', 'finished_goods', 'wip', 'spare_parts']),
        unit: z.string().default('PCS'),
        hsn_code: z.string().optional(),
        reorder_level: z.number().nonnegative().default(10),
        min_stock: z.number().nonnegative().default(5),
        standard_cost: z.number().nonnegative().default(0),
        selling_price: z.number().nonnegative().default(0),
        gst_rate: z.number().min(0).max(28).default(18),
        track_batch_serial: z.boolean().default(false),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const barcode = `890${String(Date.now()).slice(-9)}`;
    const qrPayload = JSON.stringify({ sku: data.sku.toUpperCase(), name: data.name, companyId: cid });
    const r = await db.run(
      `INSERT INTO items (company_id, sku, barcode, qr_payload, name, category, item_type, unit, hsn_code, reorder_level, min_stock, standard_cost, selling_price, gst_rate, track_batch_serial, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      cid,
      data.sku.toUpperCase(),
      barcode,
      qrPayload,
      data.name,
      data.category ?? 'General',
      data.item_type,
      data.unit,
      data.hsn_code ?? '',
      data.reorder_level,
      data.min_stock,
      data.standard_cost,
      data.selling_price,
      data.gst_rate,
      data.track_batch_serial ? 1 : 0
    );
    res.status(201).json({ id: r.lastInsertRowid, sku: data.sku.toUpperCase(), barcode, qr_payload: qrPayload });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(400).json({ error: 'Failed to create item (SKU may already exist)' });
  }
});

inventoryRouter.get('/stock', requirePermission('inventory', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT s.*, i.sku, i.name AS item_name, i.item_type, i.unit, i.reorder_level, w.name AS warehouse_name, w.code AS warehouse_code
     FROM inventory_stock s
     JOIN items i ON i.id = s.item_id
     JOIN warehouses w ON w.id = s.warehouse_id
     WHERE s.company_id = ?
     ORDER BY w.id, i.name`,
    cid
  );
  res.json({ stock: rows });
});

inventoryRouter.get('/movements', requirePermission('inventory', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT sm.*, i.sku, i.name AS item_name, i.unit, w.name AS warehouse_name, w2.name AS to_warehouse_name, u.full_name AS performed_by_name
     FROM stock_movements sm
     JOIN items i ON i.id = sm.item_id
     JOIN warehouses w ON w.id = sm.warehouse_id
     LEFT JOIN warehouses w2 ON w2.id = sm.to_warehouse_id
     LEFT JOIN users u ON u.id = sm.performed_by
     WHERE sm.company_id = ?
     ORDER BY sm.id DESC LIMIT 100`,
    cid
  );
  res.json({ movements: rows });
});

inventoryRouter.post('/movements', requirePermission('inventory', 'edit'), async (req, res) => {
  try {
    const data = z
      .object({
        item_id: z.number().int(),
        warehouse_id: z.number().int(),
        to_warehouse_id: z.number().int().nullable().optional(),
        movement_type: z.enum(['receipt', 'issue', 'return', 'transfer', 'adjustment']),
        qty: z.number().positive(),
        unit_cost: z.number().nonnegative().optional(),
        batch_no: z.string().optional(),
        serial_no: z.string().optional(),
        notes: z.string().optional(),
      })
      .parse(req.body);

    const cid = req.user!.companyId;
    const item = await db.get<{ id: number; name: string; standard_cost: number }>(
      'SELECT id, name, standard_cost FROM items WHERE id = ? AND company_id = ?',
      data.item_id,
      cid
    );
    if (!item) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    const batch = data.batch_no ?? '';
    const serial = data.serial_no ?? '';
    const cost = data.unit_cost ?? item.standard_cost;

    await runInTransaction(async (tx) => {
      if (data.movement_type === 'issue' || data.movement_type === 'transfer') {
        const current = (await tx.get<{ qty: number }>(
          `SELECT COALESCE(SUM(qty_on_hand), 0) AS qty FROM inventory_stock
           WHERE company_id = ? AND warehouse_id = ? AND item_id = ?`,
          cid,
          data.warehouse_id,
          data.item_id
        ))!;
        if (current.qty < data.qty) {
          throw new Error(`INSUFFICIENT_STOCK: Available ${current.qty}, requested ${data.qty}`);
        }
        let remaining = data.qty;
        const lots = await tx.all<{ id: number; qty_on_hand: number }>(
          `SELECT id, qty_on_hand FROM inventory_stock
           WHERE company_id = ? AND warehouse_id = ? AND item_id = ? AND qty_on_hand > 0
           ORDER BY id ASC`,
          cid,
          data.warehouse_id,
          data.item_id
        );
        for (const lot of lots) {
          if (remaining <= 0) break;
          const take = Math.min(lot.qty_on_hand, remaining);
          await tx.run(`UPDATE inventory_stock SET qty_on_hand = qty_on_hand - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, take, lot.id);
          remaining -= take;
        }
      }

      if (data.movement_type === 'transfer') {
        if (!data.to_warehouse_id || data.to_warehouse_id === data.warehouse_id) {
          throw new Error('INVALID_DEST_WAREHOUSE');
        }
        await tx.run(
          `INSERT INTO inventory_stock (company_id, warehouse_id, item_id, batch_no, serial_no, qty_on_hand, unit_cost)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(company_id, warehouse_id, item_id, batch_no, serial_no) DO UPDATE SET
             qty_on_hand = inventory_stock.qty_on_hand + excluded.qty_on_hand,
             updated_at = CURRENT_TIMESTAMP`,
          cid,
          data.to_warehouse_id,
          data.item_id,
          batch,
          serial,
          data.qty,
          cost
        );
      }

      if (data.movement_type === 'receipt' || data.movement_type === 'return' || data.movement_type === 'adjustment') {
        await tx.run(
          `INSERT INTO inventory_stock (company_id, warehouse_id, item_id, batch_no, serial_no, qty_on_hand, unit_cost)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(company_id, warehouse_id, item_id, batch_no, serial_no) DO UPDATE SET
             qty_on_hand = inventory_stock.qty_on_hand + excluded.qty_on_hand,
             unit_cost = excluded.unit_cost,
             updated_at = CURRENT_TIMESTAMP`,
          cid,
          data.warehouse_id,
          data.item_id,
          batch,
          serial,
          data.qty,
          cost
        );
      }

      await tx.run(
        `INSERT INTO stock_movements (company_id, item_id, warehouse_id, to_warehouse_id, movement_type, qty, unit_cost, batch_no, serial_no, performed_by, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        cid,
        data.item_id,
        data.warehouse_id,
        data.to_warehouse_id ?? null,
        data.movement_type,
        data.qty,
        cost,
        batch,
        serial,
        req.user!.id,
        data.notes ?? ''
      );
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'inventory',
      action: `STOCK_${data.movement_type.toUpperCase()}`,
      entityType: 'item',
      entityId: data.item_id,
      details: data,
      ipAddress: req.ip,
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    if (handleZodError(res, err)) return;
    if (err instanceof Error && err.message.startsWith('INSUFFICIENT_STOCK')) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error && err.message === 'INVALID_DEST_WAREHOUSE') {
      res.status(400).json({ error: 'Select a valid destination warehouse' });
      return;
    }
    res.status(500).json({ error: 'Stock movement failed' });
  }
});
