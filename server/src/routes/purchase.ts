import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { createApprovalRequest, handleZodError, nextDocNo } from '../utils/helpers.js';

export const purchaseRouter = Router();
purchaseRouter.use(requireAuth);

purchaseRouter.get('/vendors', requirePermission('purchase', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT v.*,
            (SELECT COUNT(*) FROM purchase_orders po WHERE po.vendor_id = v.id) AS total_orders,
            (SELECT COALESCE(SUM(po.total_amount), 0) FROM purchase_orders po WHERE po.vendor_id = v.id) AS total_spend,
            (SELECT COALESCE(SUM(i.total_amount - i.paid_amount), 0) FROM invoices i WHERE i.vendor_id = v.id AND i.invoice_type = 'purchase') AS payable_balance
     FROM vendors v WHERE v.company_id = ? ORDER BY v.id DESC`,
    cid
  );
  res.json({ vendors: rows });
});

purchaseRouter.post('/vendors', requirePermission('purchase', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        name: z.string().min(2),
        gstin: z.string().optional(),
        pan: z.string().optional(),
        contact_person: z.string().optional(),
        email: z.string().optional(),
        phone: z.string().optional(),
        category: z.string().optional(),
        address: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const code = await nextDocNo('vendors', 'vendor_code', 'VEND', cid);
    const result = await db.run(
      `INSERT INTO vendors (company_id, vendor_code, name, gstin, pan, contact_person, email, phone, category, address, verification_status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0)`,
      cid,
      code,
      data.name,
      data.gstin ?? '',
      data.pan ?? '',
      data.contact_person ?? '',
      data.email ?? '',
      data.phone ?? '',
      data.category ?? '',
      data.address ?? ''
    );
    res.status(201).json({ id: result.lastInsertRowid, vendor_code: code });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create vendor' });
  }
});

purchaseRouter.patch('/vendors/:id/verify', requirePermission('purchase', 'approve'), async (req, res) => {
  const id = Number(req.params.id);
  const cid = req.user!.companyId;
  const status = req.body.verification_status === 'rejected' ? 'rejected' : 'verified';
  await db.run('UPDATE vendors SET verification_status = ? WHERE id = ? AND company_id = ?', status, id, cid);
  await logAudit({
    companyId: cid,
    userId: req.user!.id,
    userEmail: req.user!.email,
    roleCode: req.user!.roleCode,
    module: 'purchase',
    action: 'VERIFY_VENDOR',
    entityType: 'vendor',
    entityId: id,
    details: { status },
    ipAddress: req.ip,
  });
  res.json({ ok: true, verification_status: status });
});

purchaseRouter.get('/requisitions', requirePermission('purchase', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const prs = await db.all<{ id: number }>(
    `SELECT pr.*, u.full_name AS requester_name, d.name AS department_name
     FROM purchase_requisitions pr
     LEFT JOIN users u ON u.id = pr.requester_id
     LEFT JOIN departments d ON d.id = pr.department_id
     WHERE pr.company_id = ? ORDER BY pr.id DESC`,
    cid
  );

  const quotes = await db.all<{ pr_id: number }>(
    `SELECT vq.*, v.name AS vendor_name
     FROM vendor_quotes vq
     JOIN vendors v ON v.id = vq.vendor_id
     WHERE vq.company_id = ?`,
    cid
  );

  const items = await db.all<{ pr_id: number }>(
    `SELECT pri.*, i.sku, i.name AS item_name
     FROM purchase_requisition_items pri
     LEFT JOIN items i ON i.id = pri.item_id
     JOIN purchase_requisitions pr ON pr.id = pri.pr_id
     WHERE pr.company_id = ?`,
    cid
  );

  res.json({
    requisitions: prs.map((pr) => ({
      ...pr,
      items: items.filter((it) => it.pr_id === pr.id),
      quotes: quotes.filter((q) => q.pr_id === pr.id),
    })),
  });
});

purchaseRouter.post('/requisitions', requirePermission('purchase', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        required_date: z.string().optional(),
        priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
        notes: z.string().optional(),
        items: z
          .array(
            z.object({
              item_id: z.number().int().nullable().optional(),
              description: z.string().min(2),
              qty: z.number().positive(),
              estimated_unit_cost: z.number().nonnegative().default(0),
            })
          )
          .min(1),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const prNo = await nextDocNo('purchase_requisitions', 'pr_no', 'PR', cid);
    const estTotal = data.items.reduce((acc, it) => acc + it.qty * it.estimated_unit_cost, 0);

    const prId = await runInTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO purchase_requisitions (company_id, branch_id, department_id, pr_no, requester_id, required_date, priority, status, approval_status, notes, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted', 'pending', ?, 0)`,
        cid,
        req.user!.branchId,
        req.user!.departmentId,
        prNo,
        req.user!.id,
        data.required_date ?? null,
        data.priority,
        data.notes ?? ''
      );
      const id = r.lastInsertRowid;
      for (const it of data.items) {
        await tx.run(
          `INSERT INTO purchase_requisition_items (pr_id, item_id, description, qty, estimated_unit_cost) VALUES (?, ?, ?, ?, ?)`,
          id,
          it.item_id ?? null,
          it.description,
          it.qty,
          it.estimated_unit_cost
        );
      }
      await createApprovalRequest(
        {
          companyId: cid,
          module: 'purchase',
          entityType: 'purchase_requisition',
          entityId: id,
          entityRef: prNo,
          title: `Purchase Requisition ${prNo}`,
          amount: estTotal,
          requesterId: req.user!.id,
        },
        tx
      );
      return id;
    });

    res.status(201).json({ id: prId, pr_no: prNo });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create purchase requisition' });
  }
});

purchaseRouter.post('/requisitions/:id/quotes', requirePermission('purchase', 'create'), async (req, res) => {
  try {
    const prId = Number(req.params.id);
    const cid = req.user!.companyId;
    const data = z
      .object({
        vendor_id: z.number().int(),
        quote_ref: z.string().optional(),
        quoted_amount: z.number().positive(),
        lead_time_days: z.number().int().positive().default(7),
        payment_terms: z.string().default('Net 30'),
        is_selected: z.boolean().optional(),
        notes: z.string().optional(),
      })
      .parse(req.body);

    await runInTransaction(async (tx) => {
      if (data.is_selected) {
        await tx.run('UPDATE vendor_quotes SET is_selected = 0 WHERE pr_id = ? AND company_id = ?', prId, cid);
      }
      await tx.run(
        `INSERT INTO vendor_quotes (company_id, pr_id, vendor_id, quote_ref, quoted_amount, lead_time_days, payment_terms, is_selected, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        cid,
        prId,
        data.vendor_id,
        data.quote_ref ?? '',
        data.quoted_amount,
        data.lead_time_days,
        data.payment_terms,
        data.is_selected ? 1 : 0,
        data.notes ?? ''
      );
    });
    res.status(201).json({ ok: true });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to record vendor quote' });
  }
});

purchaseRouter.get('/orders', requirePermission('purchase', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT po.*, v.name AS vendor_name, bu.name AS business_unit_name, u.full_name AS created_by_name
     FROM purchase_orders po
     JOIN vendors v ON v.id = po.vendor_id
     LEFT JOIN business_units bu ON bu.id = po.business_unit_id
     LEFT JOIN users u ON u.id = po.created_by
     WHERE po.company_id = ? ORDER BY po.id DESC`,
    cid
  );
  res.json({ purchaseOrders: rows });
});

purchaseRouter.post('/orders', requirePermission('purchase', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        vendor_id: z.number().int(),
        pr_id: z.number().int().nullable().optional(),
        business_unit_id: z.number().int().nullable().optional(),
        expected_delivery: z.string().optional(),
        items: z
          .array(
            z.object({
              item_id: z.number().int().nullable().optional(),
              description: z.string().min(2),
              qty: z.number().positive(),
              unit_price: z.number().nonnegative(),
              gst_rate: z.number().min(0).max(28).default(18),
            })
          )
          .min(1),
      })
      .parse(req.body);

    const cid = req.user!.companyId;
    const vendor = await db.get<{ id: number; name: string }>('SELECT id, name FROM vendors WHERE id = ? AND company_id = ?', data.vendor_id, cid);
    if (!vendor) {
      res.status(400).json({ error: 'Vendor not found' });
      return;
    }

    let subtotal = 0;
    let gstAmount = 0;
    const lines = data.items.map((it) => {
      const base = it.qty * it.unit_price;
      const gst = base * (it.gst_rate / 100);
      subtotal += base;
      gstAmount += gst;
      return { ...it, line_total: base + gst };
    });
    const total = subtotal + gstAmount;
    const poNo = await nextDocNo('purchase_orders', 'po_no', 'PO', cid);
    const poDate = new Date().toISOString().slice(0, 10);

    const poId = await runInTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO purchase_orders (company_id, branch_id, business_unit_id, po_no, pr_id, vendor_id, po_date, expected_delivery, subtotal, gst_amount, total_amount, status, approval_status, created_by, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', 'pending', ?, 0)`,
        cid,
        req.user!.branchId,
        data.business_unit_id ?? null,
        poNo,
        data.pr_id ?? null,
        data.vendor_id,
        poDate,
        data.expected_delivery ?? null,
        subtotal,
        gstAmount,
        total,
        req.user!.id
      );
      const id = r.lastInsertRowid;
      for (const it of lines) {
        await tx.run(
          `INSERT INTO purchase_order_items (po_id, item_id, description, qty, unit_price, gst_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          id,
          it.item_id ?? null,
          it.description,
          it.qty,
          it.unit_price,
          it.gst_rate,
          it.line_total
        );
      }
      await createApprovalRequest(
        {
          companyId: cid,
          module: 'purchase',
          entityType: 'purchase_order',
          entityId: id,
          entityRef: poNo,
          title: `Purchase Order ${poNo} to ${vendor.name}`,
          amount: total,
          requesterId: req.user!.id,
        },
        tx
      );
      return id;
    });

    res.status(201).json({ id: poId, po_no: poNo, total_amount: total });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create purchase order' });
  }
});

purchaseRouter.get('/grns', requirePermission('purchase', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT g.*, po.po_no, v.name AS vendor_name, w.name AS warehouse_name
     FROM goods_received_notes g
     JOIN purchase_orders po ON po.id = g.po_id
     JOIN vendors v ON v.id = po.vendor_id
     JOIN warehouses w ON w.id = g.warehouse_id
     WHERE g.company_id = ? ORDER BY g.id DESC`,
    cid
  );
  res.json({ grns: rows });
});

purchaseRouter.post('/grns', requirePermission('purchase', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        po_id: z.number().int(),
        warehouse_id: z.number().int(),
        qc_status: z.enum(['passed', 'conditional', 'failed']).default('passed'),
        remarks: z.string().optional(),
        items: z
          .array(
            z.object({
              item_id: z.number().int(),
              ordered_qty: z.number().positive(),
              received_qty: z.number().nonnegative(),
              accepted_qty: z.number().nonnegative(),
              rejected_qty: z.number().nonnegative().default(0),
              unit_cost: z.number().nonnegative().default(0),
              batch_no: z.string().optional(),
            })
          )
          .min(1),
      })
      .parse(req.body);

    const cid = req.user!.companyId;
    const po = await db.get<{ id: number; po_no: string; approval_status: string }>(
      'SELECT id, po_no, approval_status FROM purchase_orders WHERE id = ? AND company_id = ?',
      data.po_id,
      cid
    );
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found' });
      return;
    }
    if (po.approval_status !== 'approved') {
      res.status(400).json({ error: 'Cannot receive goods against an unapproved PO' });
      return;
    }

    const grnNo = await nextDocNo('goods_received_notes', 'grn_no', 'GRN', cid);
    const today = new Date().toISOString().slice(0, 10);

    const grnId = await runInTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO goods_received_notes (company_id, branch_id, grn_no, po_id, warehouse_id, received_date, qc_status, received_by, remarks, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        cid,
        req.user!.branchId,
        grnNo,
        data.po_id,
        data.warehouse_id,
        today,
        data.qc_status,
        req.user!.id,
        data.remarks ?? ''
      );
      const id = r.lastInsertRowid;

      for (const it of data.items) {
        await tx.run(
          `INSERT INTO grn_items (grn_id, item_id, ordered_qty, received_qty, accepted_qty, rejected_qty) VALUES (?, ?, ?, ?, ?, ?)`,
          id,
          it.item_id,
          it.ordered_qty,
          it.received_qty,
          it.accepted_qty,
          it.rejected_qty
        );
        if (it.accepted_qty > 0) {
          const batch = it.batch_no || `GRN-${today}`;
          await tx.run(
            `INSERT INTO inventory_stock (company_id, warehouse_id, item_id, batch_no, serial_no, qty_on_hand, unit_cost)
             VALUES (?, ?, ?, ?, '', ?, ?)
             ON CONFLICT(company_id, warehouse_id, item_id, batch_no, serial_no) DO UPDATE SET
               qty_on_hand = inventory_stock.qty_on_hand + excluded.qty_on_hand,
               unit_cost = CASE WHEN excluded.unit_cost > 0 THEN excluded.unit_cost ELSE inventory_stock.unit_cost END,
               updated_at = CURRENT_TIMESTAMP`,
            cid,
            data.warehouse_id,
            it.item_id,
            batch,
            it.accepted_qty,
            it.unit_cost
          );
          await tx.run(
            `INSERT INTO stock_movements (company_id, item_id, warehouse_id, movement_type, qty, unit_cost, reference_type, reference_id, batch_no, performed_by, notes)
             VALUES (?, ?, ?, 'receipt', ?, ?, 'grn', ?, ?, ?, ?)`,
            cid,
            it.item_id,
            data.warehouse_id,
            it.accepted_qty,
            it.unit_cost,
            grnNo,
            batch,
            req.user!.id,
            `Received via ${grnNo} against ${po.po_no}`
          );
        }
      }
      await tx.run("UPDATE purchase_orders SET status = 'received' WHERE id = ?", po.id);
      return id;
    });

    res.status(201).json({ id: grnId, grn_no: grnNo });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to record GRN' });
  }
});
