import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { createApprovalRequest, dispatchNotification, handleZodError, nextDocNo } from '../utils/helpers.js';

export const crmRouter = Router();
crmRouter.use(requireAuth);

crmRouter.get('/customers', requirePermission('crm', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const q = typeof req.query.q === 'string' ? `%${req.query.q.trim()}%` : '%';
  const rows = await db.all(
    `SELECT c.*, bu.name AS business_unit_name,
            (SELECT COALESCE(SUM(total_amount - paid_amount), 0) FROM invoices i WHERE i.customer_id = c.id AND i.invoice_type = 'sales') AS outstanding_balance
     FROM customers c
     LEFT JOIN business_units bu ON bu.id = c.business_unit_id
     WHERE c.company_id = ? AND (c.name LIKE ? OR c.customer_code LIKE ? OR COALESCE(c.city, '') LIKE ?)
     ORDER BY c.id DESC`,
    cid,
    q,
    q,
    q
  );
  res.json({ customers: rows });
});

crmRouter.post('/customers', requirePermission('crm', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        name: z.string().min(2),
        business_unit_id: z.number().int().nullable().optional(),
        gstin: z.string().optional(),
        contact_person: z.string().optional(),
        email: z.string().email().optional().or(z.literal('')),
        phone: z.string().optional(),
        billing_address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        credit_limit: z.number().nonnegative().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const code = await nextDocNo('customers', 'customer_code', 'CUST', cid);
    const result = await db.run(
      `INSERT INTO customers (company_id, business_unit_id, customer_code, name, gstin, contact_person, email, phone, billing_address, city, state, credit_limit, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      cid,
      data.business_unit_id ?? null,
      code,
      data.name,
      data.gstin ?? '',
      data.contact_person ?? '',
      data.email ?? '',
      data.phone ?? '',
      data.billing_address ?? '',
      data.city ?? '',
      data.state ?? '',
      data.credit_limit ?? 0
    );
    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'crm',
      action: 'CREATE_CUSTOMER',
      entityType: 'customer',
      entityId: result.lastInsertRowid,
      details: { code, name: data.name },
      ipAddress: req.ip,
    });
    res.status(201).json({ id: result.lastInsertRowid, customer_code: code });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create customer' });
  }
});

crmRouter.get('/leads', requirePermission('crm', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT l.*, bu.name AS business_unit_name, u.full_name AS assigned_name
     FROM leads l
     LEFT JOIN business_units bu ON bu.id = l.business_unit_id
     LEFT JOIN users u ON u.id = l.assigned_to
     WHERE l.company_id = ? ORDER BY l.id DESC`,
    cid
  );
  res.json({ leads: rows });
});

crmRouter.post('/leads', requirePermission('crm', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        company_name: z.string().min(2),
        contact_name: z.string().min(2),
        email: z.string().optional(),
        phone: z.string().optional(),
        source: z.string().optional(),
        stage: z.enum(['new', 'contacted', 'qualified', 'proposal', 'won', 'lost']).optional(),
        estimated_value: z.number().nonnegative().optional(),
        business_unit_id: z.number().int().nullable().optional(),
        next_followup_date: z.string().optional(),
        notes: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const leadNo = await nextDocNo('leads', 'lead_no', 'LD', cid);
    const result = await db.run(
      `INSERT INTO leads (company_id, business_unit_id, branch_id, lead_no, company_name, contact_name, email, phone, source, stage, estimated_value, assigned_to, next_followup_date, notes, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      cid,
      data.business_unit_id ?? null,
      req.user!.branchId,
      leadNo,
      data.company_name,
      data.contact_name,
      data.email ?? '',
      data.phone ?? '',
      data.source ?? 'direct',
      data.stage ?? 'new',
      data.estimated_value ?? 0,
      req.user!.id,
      data.next_followup_date ?? null,
      data.notes ?? ''
    );
    res.status(201).json({ id: result.lastInsertRowid, lead_no: leadNo });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create lead' });
  }
});

crmRouter.patch('/leads/:id', requirePermission('crm', 'edit'), async (req, res) => {
  const id = Number(req.params.id);
  const cid = req.user!.companyId;
  const { stage, next_followup_date, notes } = req.body as { stage?: string; next_followup_date?: string; notes?: string };
  if (stage) await db.run('UPDATE leads SET stage = ? WHERE id = ? AND company_id = ?', stage, id, cid);
  if (next_followup_date !== undefined)
    await db.run('UPDATE leads SET next_followup_date = ? WHERE id = ? AND company_id = ?', next_followup_date, id, cid);
  if (notes !== undefined) await db.run('UPDATE leads SET notes = ? WHERE id = ? AND company_id = ?', notes, id, cid);
  res.json({ ok: true });
});

crmRouter.get('/enquiries', requirePermission('crm', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT e.*, c.name AS customer_name, l.company_name AS lead_company, bu.name AS business_unit_name
     FROM enquiries e
     LEFT JOIN customers c ON c.id = e.customer_id
     LEFT JOIN leads l ON l.id = e.lead_id
     LEFT JOIN business_units bu ON bu.id = e.business_unit_id
     WHERE e.company_id = ? ORDER BY e.id DESC`,
    cid
  );
  res.json({ enquiries: rows });
});

crmRouter.post('/enquiries', requirePermission('crm', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        customer_id: z.number().int().nullable().optional(),
        lead_id: z.number().int().nullable().optional(),
        business_unit_id: z.number().int().nullable().optional(),
        subject: z.string().min(3),
        requirements: z.string().optional(),
        expected_close_date: z.string().optional(),
        new_customer: z
          .object({
            name: z.string().min(2),
            contact_person: z.string().optional(),
            phone: z.string().optional(),
            email: z.string().optional(),
            city: z.string().optional(),
          })
          .optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const created = await runInTransaction(async (tx) => {
      let customerId = data.customer_id ?? null;
      if (!customerId && data.new_customer) {
        const code = await nextDocNo('customers', 'customer_code', 'CUST', cid, tx);
        const custRes = await tx.run(
          `INSERT INTO customers (company_id, business_unit_id, customer_code, name, contact_person, phone, email, city, is_demo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
          cid,
          data.business_unit_id ?? null,
          code,
          data.new_customer.name,
          data.new_customer.contact_person ?? '',
          data.new_customer.phone ?? '',
          data.new_customer.email ?? '',
          data.new_customer.city ?? ''
        );
        customerId = custRes.lastInsertRowid;
      }
      const enqNo = await nextDocNo('enquiries', 'enquiry_no', 'ENQ', cid, tx);
      const result = await tx.run(
        `INSERT INTO enquiries (company_id, lead_id, customer_id, business_unit_id, enquiry_no, subject, requirements, expected_close_date, assigned_to, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        cid,
        data.lead_id ?? null,
        customerId,
        data.business_unit_id ?? null,
        enqNo,
        data.subject,
        data.requirements ?? '',
        data.expected_close_date ?? null,
        req.user!.id
      );
      return { id: result.lastInsertRowid, enquiry_no: enqNo, customer_id: customerId };
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'crm',
      action: 'CREATE_ENQUIRY',
      entityType: 'enquiry',
      entityId: created.id,
      details: { enquiry_no: created.enquiry_no, customer_id: created.customer_id },
      ipAddress: req.ip,
    });
    res.status(201).json(created);
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create enquiry' });
  }
});

crmRouter.get('/communications', requirePermission('crm', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT cc.*, c.name AS customer_name, u.full_name AS logged_by_name
     FROM customer_communications cc
     LEFT JOIN customers c ON c.id = cc.customer_id
     LEFT JOIN users u ON u.id = cc.logged_by
     WHERE cc.company_id = ? ORDER BY cc.id DESC LIMIT 50`,
    cid
  );
  res.json({ communications: rows });
});

crmRouter.post('/communications', requirePermission('crm', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        customer_id: z.number().int().nullable().optional(),
        lead_id: z.number().int().nullable().optional(),
        channel: z.enum(['call', 'email', 'meeting', 'whatsapp', 'site_visit']),
        summary: z.string().min(2),
        followup_date: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const result = await db.run(
      `INSERT INTO customer_communications (company_id, customer_id, lead_id, channel, summary, followup_date, logged_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      cid,
      data.customer_id ?? null,
      data.lead_id ?? null,
      data.channel,
      data.summary,
      data.followup_date ?? null,
      req.user!.id
    );
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to log communication' });
  }
});

crmRouter.get('/quotations', requirePermission('crm', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const quotes = await db.all(
    `SELECT q.*, c.name AS customer_name, bu.name AS business_unit_name, u.full_name AS created_by_name
     FROM quotations q
     JOIN customers c ON c.id = q.customer_id
     LEFT JOIN business_units bu ON bu.id = q.business_unit_id
     LEFT JOIN users u ON u.id = q.created_by
     WHERE q.company_id = ? ORDER BY q.id DESC`,
    cid
  );
  res.json({ quotations: quotes });
});

crmRouter.post('/quotations', requirePermission('crm', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        customer_id: z.number().int(),
        business_unit_id: z.number().int().nullable().optional(),
        enquiry_id: z.number().int().nullable().optional(),
        valid_until: z.string().optional(),
        notes: z.string().optional(),
        submitForApproval: z.boolean().optional(),
        items: z
          .array(
            z.object({
              item_id: z.number().int().nullable().optional(),
              description: z.string().min(2),
              hsn_code: z.string().optional(),
              qty: z.number().positive(),
              unit_price: z.number().nonnegative(),
              gst_rate: z.number().min(0).max(28).default(18),
            })
          )
          .min(1),
      })
      .parse(req.body);

    const cid = req.user!.companyId;
    const cust = await db.get<{ id: number; name: string }>('SELECT id, name FROM customers WHERE id = ? AND company_id = ?', data.customer_id, cid);
    if (!cust) {
      res.status(400).json({ error: 'Customer not found' });
      return;
    }

    let subtotal = 0;
    let gstAmount = 0;
    const computedItems = data.items.map((it) => {
      const base = it.qty * it.unit_price;
      const gst = base * (it.gst_rate / 100);
      subtotal += base;
      gstAmount += gst;
      return { ...it, line_total: base + gst };
    });
    const total = subtotal + gstAmount;
    const qtNo = await nextDocNo('quotations', 'quotation_no', 'QT', cid);
    const quoteDate = new Date().toISOString().slice(0, 10);

    const qtId = await runInTransaction(async (tx) => {
      const resQt = await tx.run(
        `INSERT INTO quotations (company_id, branch_id, business_unit_id, quotation_no, customer_id, enquiry_id, quote_date, valid_until, subtotal, gst_amount, total_amount, status, approval_status, created_by, notes, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'pending', ?, ?, 0)`,
        cid,
        req.user!.branchId,
        data.business_unit_id ?? null,
        qtNo,
        data.customer_id,
        data.enquiry_id ?? null,
        quoteDate,
        data.valid_until ?? null,
        subtotal,
        gstAmount,
        total,
        req.user!.id,
        data.notes ?? ''
      );
      const id = resQt.lastInsertRowid;
      for (const it of computedItems) {
        await tx.run(
          `INSERT INTO quotation_items (quotation_id, item_id, description, hsn_code, qty, unit_price, gst_rate, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          id,
          it.item_id ?? null,
          it.description,
          it.hsn_code ?? '',
          it.qty,
          it.unit_price,
          it.gst_rate,
          it.line_total
        );
      }

      if (data.enquiry_id) {
        await tx.run("UPDATE enquiries SET status = 'quoted' WHERE id = ? AND company_id = ?", data.enquiry_id, cid);
      }

      if (data.submitForApproval !== false) {
        await createApprovalRequest(
          {
            companyId: cid,
            module: 'crm',
            entityType: 'quotation',
            entityId: id,
            entityRef: qtNo,
            title: `Quotation ${qtNo} for ${cust.name}`,
            amount: total,
            requesterId: req.user!.id,
          },
          tx
        );
      }
      return id;
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'crm',
      action: 'CREATE_QUOTATION',
      entityType: 'quotation',
      entityId: qtId,
      details: { qtNo, total },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: qtId, quotation_no: qtNo, total_amount: total });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create quotation' });
  }
});

crmRouter.get('/quotations/:id', requirePermission('crm', 'view'), async (req, res) => {
  const qtId = Number(req.params.id);
  const cid = req.user!.companyId;
  const quotation = await db.get(
    `SELECT q.*, c.name AS customer_name, c.contact_person, c.email AS customer_email, c.phone AS customer_phone, c.gstin AS customer_gstin,
            c.city AS customer_city, c.state AS customer_state, bu.name AS business_unit_name, u.full_name AS created_by_name
     FROM quotations q
     JOIN customers c ON c.id = q.customer_id
     LEFT JOIN business_units bu ON bu.id = q.business_unit_id
     LEFT JOIN users u ON u.id = q.created_by
     WHERE q.id = ? AND q.company_id = ?`,
    qtId,
    cid
  );
  if (!quotation) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }
  const items = await db.all('SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY id', qtId);
  res.json({ quotation, items });
});

crmRouter.get('/quotations/:id/pdf', requirePermission('crm', 'view'), async (req, res) => {
  const qtId = Number(req.params.id);
  const cid = req.user!.companyId;
  const q = await db.get<{
    id: number;
    quotation_no: string;
    quote_date: string;
    valid_until: string | null;
    subtotal: number;
    gst_amount: number;
    total_amount: number;
    status: string;
    approval_status: string;
    notes: string;
    customer_name: string;
    contact_person: string | null;
    customer_phone: string | null;
    customer_email: string | null;
    customer_gstin: string | null;
    business_unit_name: string | null;
    created_by_name: string | null;
  }>(
    `SELECT q.*, c.name AS customer_name, c.contact_person, c.phone AS customer_phone, c.email AS customer_email,
            c.gstin AS customer_gstin, bu.name AS business_unit_name, u.full_name AS created_by_name
     FROM quotations q
     JOIN customers c ON c.id = q.customer_id
     LEFT JOIN business_units bu ON bu.id = q.business_unit_id
     LEFT JOIN users u ON u.id = q.created_by
     WHERE q.id = ? AND q.company_id = ?`,
    qtId,
    cid
  );
  if (!q) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }
  const items = await db.all<{
    description: string;
    hsn_code: string | null;
    qty: number;
    unit_price: number;
    gst_rate: number;
    line_total: number;
  }>('SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY id', qtId);

  const doc = new PDFDocument({ margin: 42, size: 'A4' });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  doc.on('end', () => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${q.quotation_no}.pdf"`);
    res.send(Buffer.concat(chunks));
  });

  doc.fontSize(18).fillColor('#0f172a').text('OMNEITY GROUP — COMMERCIAL QUOTATION');
  doc.fontSize(9).fillColor('#475569').text('Powered by AI7 – Control Intelligence');
  doc.moveDown(0.8);

  doc.fontSize(10).fillColor('#0f172a');
  doc.text(`Quotation No: ${q.quotation_no}    |    Date: ${q.quote_date}${q.valid_until ? `    |    Valid Until: ${q.valid_until}` : ''}`);
  doc.text(`Business Unit: ${q.business_unit_name || 'General'}    |    Status: ${q.status.toUpperCase()} (Approval: ${q.approval_status.toUpperCase()})`);
  doc.moveDown(0.6);

  doc.fontSize(11).text('Bill To / Customer Details');
  doc.fontSize(9).fillColor('#334155');
  doc.text(q.customer_name);
  if (q.contact_person) doc.text(`Attn: ${q.contact_person}`);
  if (q.customer_phone || q.customer_email) doc.text(`Contact: ${[q.customer_phone, q.customer_email].filter(Boolean).join(' | ')}`);
  if (q.customer_gstin) doc.text(`GSTIN: ${q.customer_gstin}`);
  doc.moveDown(0.8);

  doc.fontSize(11).fillColor('#0f172a').text('Scope & Commercial Schedule');
  doc.moveDown(0.3);
  items.forEach((it, idx) => {
    doc.fontSize(9).fillColor('#0f172a').text(`${idx + 1}. ${it.description}${it.hsn_code ? ` (HSN ${it.hsn_code})` : ''}`);
    doc.fillColor('#475569').text(
      `   Qty: ${it.qty} x INR ${Number(it.unit_price).toLocaleString('en-IN')} + GST ${it.gst_rate}% = INR ${Number(it.line_total).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    );
  });

  doc.moveDown(0.8);
  doc.fontSize(10).fillColor('#0f172a');
  doc.text(`Subtotal: INR ${Number(q.subtotal).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
  doc.text(`GST Total: INR ${Number(q.gst_amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
  doc.fontSize(12).text(`Grand Total: INR ${Number(q.total_amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);

  if (q.notes) {
    doc.moveDown(0.8);
    doc.fontSize(9).fillColor('#334155').text(`Terms & Notes: ${q.notes}`);
  }
  doc.moveDown(1);
  doc.fontSize(8).fillColor('#64748b').text(`Prepared by: ${q.created_by_name || 'Sales Team'} — O Enterprise ERP`);
  doc.end();
});

crmRouter.post('/quotations/:id/send', requirePermission('crm', 'edit'), async (req, res) => {
  try {
    const qtId = Number(req.params.id);
    const cid = req.user!.companyId;
    const data = z
      .object({
        channel: z.enum(['email', 'whatsapp', 'manual']).default('email'),
        recipient: z.string().optional(),
        message: z.string().optional(),
      })
      .parse(req.body ?? {});

    const q = await db.get<{
      id: number;
      quotation_no: string;
      customer_id: number;
      total_amount: number;
      customer_name: string;
      customer_email: string | null;
      customer_phone: string | null;
    }>(
      `SELECT q.id, q.quotation_no, q.customer_id, q.total_amount, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone
       FROM quotations q JOIN customers c ON c.id = q.customer_id
       WHERE q.id = ? AND q.company_id = ?`,
      qtId,
      cid
    );
    if (!q) {
      res.status(404).json({ error: 'Quotation not found' });
      return;
    }

    const recipient = data.recipient?.trim() || (data.channel === 'whatsapp' ? q.customer_phone : q.customer_email) || q.customer_name;
    const summary =
      data.message?.trim() ||
      `Sent Quotation ${q.quotation_no} (INR ${Number(q.total_amount).toLocaleString('en-IN')}) via ${data.channel.toUpperCase()} to ${recipient}`;

    await runInTransaction(async (tx) => {
      await tx.run("UPDATE quotations SET status = 'sent' WHERE id = ? AND company_id = ?", qtId, cid);
      await tx.run(
        `INSERT INTO customer_communications (company_id, customer_id, lead_id, channel, summary, followup_date, logged_by)
         VALUES (?, ?, NULL, ?, ?, NULL, ?)`,
        cid,
        q.customer_id,
        data.channel === 'manual' ? 'call' : data.channel,
        summary,
        req.user!.id
      );
      await dispatchNotification(
        {
          companyId: cid,
          userId: req.user!.id,
          channels: [data.channel === 'whatsapp' ? 'whatsapp' : data.channel === 'email' ? 'email' : 'in_app'],
          title: `Quotation ${q.quotation_no} Sent`,
          message: summary,
          linkModule: 'crm',
        },
        tx
      );
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'crm',
      action: 'SEND_QUOTATION',
      entityType: 'quotation',
      entityId: qtId,
      details: { quotation_no: q.quotation_no, channel: data.channel, recipient },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status: 'sent', quotation_no: q.quotation_no, recipient });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to send quotation' });
  }
});

crmRouter.post('/quotations/:id/convert-to-order', requirePermission('crm', 'create'), async (req, res) => {
  const qtId = Number(req.params.id);
  const cid = req.user!.companyId;
  const qt = await db.get<{
    id: number;
    branch_id: number | null;
    business_unit_id: number | null;
    customer_id: number;
    subtotal: number;
    gst_amount: number;
    total_amount: number;
    approval_status: string;
  }>('SELECT * FROM quotations WHERE id = ? AND company_id = ?', qtId, cid);
  if (!qt) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }
  if (qt.approval_status !== 'approved') {
    res.status(400).json({ error: 'Quotation must be approved before converting to a Sales Order' });
    return;
  }
  const qtItems = await db.all<{
    item_id: number | null;
    description: string;
    qty: number;
    unit_price: number;
    gst_rate: number;
    line_total: number;
  }>('SELECT * FROM quotation_items WHERE quotation_id = ?', qtId);

  const soNo = await nextDocNo('sales_orders', 'so_no', 'SO', cid);
  const orderDate = new Date().toISOString().slice(0, 10);
  const soId = await runInTransaction(async (tx) => {
    const r = await tx.run(
      `INSERT INTO sales_orders (company_id, branch_id, business_unit_id, so_no, quotation_id, customer_id, order_date, subtotal, gst_amount, total_amount, status, approval_status, delivery_status, sales_person_id, created_by, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'approved', 'pending', ?, ?, 0)`,
      cid,
      qt.branch_id,
      qt.business_unit_id,
      soNo,
      qt.id,
      qt.customer_id,
      orderDate,
      qt.subtotal,
      qt.gst_amount,
      qt.total_amount,
      req.user!.id,
      req.user!.id
    );
    const id = r.lastInsertRowid;
    for (const it of qtItems) {
      await tx.run(
        `INSERT INTO sales_order_items (sales_order_id, item_id, description, qty, unit_price, gst_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id,
        it.item_id,
        it.description,
        it.qty,
        it.unit_price,
        it.gst_rate,
        it.line_total
      );
    }
    await tx.run("UPDATE quotations SET status = 'converted' WHERE id = ?", qt.id);
    return id;
  });

  res.status(201).json({ id: soId, so_no: soNo });
});

crmRouter.get('/sales-orders', requirePermission('crm', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT so.*, c.name AS customer_name, bu.name AS business_unit_name, u.full_name AS salesperson_name
     FROM sales_orders so
     JOIN customers c ON c.id = so.customer_id
     LEFT JOIN business_units bu ON bu.id = so.business_unit_id
     LEFT JOIN users u ON u.id = so.sales_person_id
     WHERE so.company_id = ? ORDER BY so.id DESC`,
    cid
  );
  res.json({ salesOrders: rows });
});

crmRouter.patch('/sales-orders/:id/delivery', requirePermission('crm', 'edit'), async (req, res) => {
  const id = Number(req.params.id);
  const cid = req.user!.companyId;
  const delivery_status = String(req.body.delivery_status || 'dispatched');
  await db.run('UPDATE sales_orders SET delivery_status = ? WHERE id = ? AND company_id = ?', delivery_status, id, cid);
  res.json({ ok: true });
});

crmRouter.post('/sales-orders/:id/create-invoice', requirePermission('crm', 'create'), async (req, res) => {
  const soId = Number(req.params.id);
  const cid = req.user!.companyId;
  const so = await db.get<{
    id: number;
    branch_id: number | null;
    business_unit_id: number | null;
    customer_id: number;
    subtotal: number;
    gst_amount: number;
    total_amount: number;
  }>('SELECT * FROM sales_orders WHERE id = ? AND company_id = ?', soId, cid);
  if (!so) {
    res.status(404).json({ error: 'Sales order not found' });
    return;
  }
  const existingInv = await db.get("SELECT id, invoice_no FROM invoices WHERE sales_order_id = ? AND company_id = ? AND invoice_type = 'sales'", soId, cid);
  if (existingInv) {
    res.status(400).json({ error: 'Invoice already generated for this Sales Order', invoice: existingInv });
    return;
  }
  const invNo = await nextDocNo('invoices', 'invoice_no', 'INV', cid);
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const halfGst = so.gst_amount / 2;
  const resInv = await db.run(
    `INSERT INTO invoices (company_id, branch_id, business_unit_id, invoice_no, invoice_type, customer_id, sales_order_id, invoice_date, due_date, subtotal, cgst_amount, sgst_amount, igst_amount, total_amount, paid_amount, status, created_by, is_demo)
     VALUES (?, ?, ?, ?, 'sales', ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 'unpaid', ?, 0)`,
    cid,
    so.branch_id,
    so.business_unit_id,
    invNo,
    so.customer_id,
    so.id,
    today,
    due,
    so.subtotal,
    halfGst,
    halfGst,
    so.total_amount,
    req.user!.id
  );
  res.status(201).json({ id: resInv.lastInsertRowid, invoice_no: invNo });
});

crmRouter.get('/pipeline-summary', requirePermission('crm', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const stages = await db.all(
    `SELECT stage, COUNT(*) AS count, COALESCE(SUM(estimated_value), 0) AS value
     FROM leads WHERE company_id = ? GROUP BY stage`,
    cid
  );
  const salespersonPerf = await db.all(
    `SELECT u.full_name, COUNT(so.id) AS orders_count, COALESCE(SUM(so.total_amount), 0) AS total_sales
     FROM users u
     LEFT JOIN sales_orders so ON so.sales_person_id = u.id AND so.company_id = u.company_id
     WHERE u.company_id = ?
     GROUP BY u.id, u.full_name
     HAVING COUNT(so.id) > 0 OR u.id IN (SELECT DISTINCT assigned_to FROM leads WHERE company_id = ? AND assigned_to IS NOT NULL)`,
    cid,
    cid
  );
  res.json({ stages, salespersonPerf });
});
