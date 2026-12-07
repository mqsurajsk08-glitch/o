import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { createApprovalRequest, handleZodError, nextDocNo } from '../utils/helpers.js';

export const financeRouter = Router();
financeRouter.use(requireAuth);

financeRouter.get('/overview', requirePermission('finance', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const bankAccounts = await db.all<{ current_balance: number }>('SELECT * FROM bank_accounts WHERE company_id = ? ORDER BY id', cid);
  const salesAgg = (await db.get<Record<string, number>>(
    `SELECT COALESCE(SUM(subtotal), 0) AS subtotal,
            COALESCE(SUM(cgst_amount), 0) AS cgst,
            COALESCE(SUM(sgst_amount), 0) AS sgst,
            COALESCE(SUM(igst_amount), 0) AS igst,
            COALESCE(SUM(total_amount), 0) AS total,
            COALESCE(SUM(paid_amount), 0) AS collected,
            COALESCE(SUM(total_amount - paid_amount), 0) AS ar_outstanding
     FROM invoices WHERE company_id = ? AND invoice_type = 'sales'`,
    cid
  ))!;

  const purchaseAgg = (await db.get<Record<string, number>>(
    `SELECT COALESCE(SUM(subtotal), 0) AS subtotal,
            COALESCE(SUM(cgst_amount + sgst_amount + igst_amount), 0) AS input_gst,
            COALESCE(SUM(total_amount), 0) AS total,
            COALESCE(SUM(paid_amount), 0) AS paid,
            COALESCE(SUM(total_amount - paid_amount), 0) AS ap_outstanding
     FROM invoices WHERE company_id = ? AND invoice_type = 'purchase'`,
    cid
  ))!;

  const opex = Number(
    (await db.get<{ total: number }>('SELECT COALESCE(SUM(amount + gst_amount), 0) AS total FROM expenses WHERE company_id = ?', cid))!.total
  );

  const payrollOutflow = Number(
    (await db.get<{ total: number }>('SELECT COALESCE(SUM(net_salary), 0) AS total FROM payroll_runs WHERE company_id = ?', cid))!.total
  );

  const cashBalance = bankAccounts.reduce((acc, b) => acc + Number(b.current_balance), 0);
  const invValue = Number(
    (await db.get<{ val: number }>('SELECT COALESCE(SUM(qty_on_hand * unit_cost), 0) AS val FROM inventory_stock WHERE company_id = ?', cid))!.val
  );

  const outputGst = Number(salesAgg.cgst) + Number(salesAgg.sgst) + Number(salesAgg.igst);
  const netGstPayable = Math.max(0, outputGst - Number(purchaseAgg.input_gst));
  const netProfit = Number(salesAgg.subtotal) - Number(purchaseAgg.subtotal) - opex;

  res.json({
    bankAccounts,
    pnl: {
      revenueExclGst: Number(salesAgg.subtotal),
      cogsPurchasesExclGst: Number(purchaseAgg.subtotal),
      operatingExpenses: opex,
      payrollOutflow,
      grossProfit: Number(salesAgg.subtotal) - Number(purchaseAgg.subtotal),
      netProfit,
    },
    balanceSheetSummary: {
      cashAndBank: cashBalance,
      accountsReceivable: Number(salesAgg.ar_outstanding),
      inventoryAssetValue: invValue,
      accountsPayable: Number(purchaseAgg.ap_outstanding),
      netGstLiability: netGstPayable,
    },
    cashFlow: {
      inflowsCollected: Number(salesAgg.collected),
      outflowsPaid: Number(purchaseAgg.paid) + opex,
      netCashFlow: Number(salesAgg.collected) - (Number(purchaseAgg.paid) + opex),
    },
    gstSummary: {
      outputCgst: Number(salesAgg.cgst),
      outputSgst: Number(salesAgg.sgst),
      outputIgst: Number(salesAgg.igst),
      totalOutputGst: outputGst,
      inputTaxCredit: Number(purchaseAgg.input_gst),
      netGstPayable,
    },
  });
});

financeRouter.get('/invoices', requirePermission('finance', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const type = typeof req.query.type === 'string' ? req.query.type : '';
  const rows = await db.all(
    `SELECT i.*, c.name AS customer_name, v.name AS vendor_name, p.project_code
     FROM invoices i
     LEFT JOIN customers c ON c.id = i.customer_id
     LEFT JOIN vendors v ON v.id = i.vendor_id
     LEFT JOIN projects p ON p.id = i.project_id
     WHERE i.company_id = ? ${type ? 'AND i.invoice_type = ?' : ''}
     ORDER BY i.id DESC`,
    ...(type ? [cid, type] : [cid])
  );
  res.json({ invoices: rows });
});

financeRouter.post('/invoices', requirePermission('finance', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        invoice_type: z.enum(['sales', 'purchase']),
        customer_id: z.number().int().nullable().optional(),
        vendor_id: z.number().int().nullable().optional(),
        project_id: z.number().int().nullable().optional(),
        business_unit_id: z.number().int().nullable().optional(),
        invoice_date: z.string(),
        due_date: z.string().optional(),
        subtotal: z.number().positive(),
        gst_rate: z.number().min(0).max(28).default(18),
        is_interstate: z.boolean().default(false),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const prefix = data.invoice_type === 'sales' ? 'INV' : 'PINV';
    const invNo = await nextDocNo('invoices', 'invoice_no', prefix, cid);
    const gstTotal = data.subtotal * (data.gst_rate / 100);
    const cgst = data.is_interstate ? 0 : gstTotal / 2;
    const sgst = data.is_interstate ? 0 : gstTotal / 2;
    const igst = data.is_interstate ? gstTotal : 0;
    const total = data.subtotal + gstTotal;

    const r = await db.run(
      `INSERT INTO invoices (company_id, branch_id, business_unit_id, invoice_no, invoice_type, customer_id, vendor_id, project_id, invoice_date, due_date, subtotal, cgst_amount, sgst_amount, igst_amount, total_amount, paid_amount, status, created_by, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unpaid', ?, 0)`,
      cid,
      req.user!.branchId,
      data.business_unit_id ?? null,
      invNo,
      data.invoice_type,
      data.customer_id ?? null,
      data.vendor_id ?? null,
      data.project_id ?? null,
      data.invoice_date,
      data.due_date ?? null,
      data.subtotal,
      cgst,
      sgst,
      igst,
      total,
      req.user!.id
    );

    res.status(201).json({ id: r.lastInsertRowid, invoice_no: invNo, total_amount: total });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to create invoice' });
  }
});

financeRouter.get('/payments', requirePermission('finance', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT p.*, i.invoice_no, ba.account_name
     FROM payments p
     LEFT JOIN invoices i ON i.id = p.invoice_id
     LEFT JOIN bank_accounts ba ON ba.id = p.bank_account_id
     WHERE p.company_id = ? ORDER BY p.id DESC`,
    cid
  );
  res.json({ payments: rows });
});

financeRouter.post('/payments', requirePermission('finance', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        direction: z.enum(['receipt', 'voucher']),
        invoice_id: z.number().int(),
        bank_account_id: z.number().int(),
        amount: z.number().positive(),
        payment_mode: z.string().default('NEFT'),
        reference_no: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const inv = await db.get<{ id: number; total_amount: number; paid_amount: number; customer_id: number | null; vendor_id: number | null }>(
      'SELECT * FROM invoices WHERE id = ? AND company_id = ?',
      data.invoice_id,
      cid
    );
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }
    const remaining = inv.total_amount - inv.paid_amount;
    if (data.amount > remaining + 0.01) {
      res.status(400).json({ error: `Payment exceeds outstanding balance (${remaining.toFixed(2)})` });
      return;
    }

    const payNo = await nextDocNo('payments', 'payment_no', data.direction === 'receipt' ? 'RCPT' : 'PAY', cid);
    const today = new Date().toISOString().slice(0, 10);

    await runInTransaction(async (tx) => {
      await tx.run(
        `INSERT INTO payments (company_id, payment_no, direction, invoice_id, bank_account_id, party_type, party_id, amount, payment_date, payment_mode, reference_no, recorded_by, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        cid,
        payNo,
        data.direction,
        inv.id,
        data.bank_account_id,
        data.direction === 'receipt' ? 'customer' : 'vendor',
        data.direction === 'receipt' ? inv.customer_id : inv.vendor_id,
        data.amount,
        today,
        data.payment_mode,
        data.reference_no ?? '',
        req.user!.id
      );

      const newPaid = inv.paid_amount + data.amount;
      const newStatus = newPaid >= inv.total_amount - 0.01 ? 'paid' : 'partial';
      await tx.run('UPDATE invoices SET paid_amount = ?, status = ? WHERE id = ?', newPaid, newStatus, inv.id);

      const delta = data.direction === 'receipt' ? data.amount : -data.amount;
      await tx.run('UPDATE bank_accounts SET current_balance = current_balance + ? WHERE id = ? AND company_id = ?', delta, data.bank_account_id, cid);
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'finance',
      action: 'RECORD_PAYMENT',
      entityType: 'invoice',
      entityId: inv.id,
      details: { payNo, amount: data.amount },
      ipAddress: req.ip,
    });

    res.status(201).json({ payment_no: payNo });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

financeRouter.get('/expenses', requirePermission('finance', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT e.*, d.name AS department_name, p.project_code, u.full_name AS submitted_by_name
     FROM expenses e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN projects p ON p.id = e.project_id
     LEFT JOIN users u ON u.id = e.submitted_by
     WHERE e.company_id = ? ORDER BY e.id DESC`,
    cid
  );
  res.json({ expenses: rows });
});

financeRouter.post('/expenses', requirePermission('finance', 'create'), async (req, res) => {
  try {
    const data = z
      .object({
        category: z.string().min(2),
        description: z.string().min(2),
        amount: z.number().positive(),
        gst_amount: z.number().nonnegative().default(0),
        department_id: z.number().int().nullable().optional(),
        project_id: z.number().int().nullable().optional(),
        expense_date: z.string().optional(),
      })
      .parse(req.body);
    const cid = req.user!.companyId;
    const dt = data.expense_date ?? new Date().toISOString().slice(0, 10);

    const expId = await runInTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO expenses (company_id, branch_id, department_id, project_id, category, description, amount, gst_amount, expense_date, status, approval_status, submitted_by, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', 'pending', ?, 0)`,
        cid,
        req.user!.branchId,
        data.department_id ?? req.user!.departmentId,
        data.project_id ?? null,
        data.category,
        data.description,
        data.amount,
        data.gst_amount,
        dt,
        req.user!.id
      );
      const id = r.lastInsertRowid;
      await createApprovalRequest(
        {
          companyId: cid,
          module: 'finance',
          entityType: 'expense',
          entityId: id,
          entityRef: `EXP-${id}`,
          title: `${data.category}: ${data.description}`,
          amount: data.amount + data.gst_amount,
          requesterId: req.user!.id,
        },
        tx
      );
      return id;
    });
    res.status(201).json({ id: expId });
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'Failed to submit expense' });
  }
});
