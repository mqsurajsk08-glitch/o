import { Router } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { db } from '../db/connection.js';
import { hasPermission, logAudit, requireAuth, requirePermission } from '../middleware/auth.js';

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

interface ReportSpec {
  key: string;
  title: string;
  requiredModule: string;
  columns: Array<{ header: string; key: string; width?: number }>;
  fetchRows: (companyId: number) => Promise<Array<Record<string, unknown>>>;
}

const REPORT_SPECS: ReportSpec[] = [
  {
    key: 'daily_monthly_sales',
    title: 'Daily & Monthly Sales Report',
    requiredModule: 'crm',
    columns: [
      { header: 'Invoice No', key: 'invoice_no', width: 18 },
      { header: 'Date', key: 'invoice_date', width: 14 },
      { header: 'Customer', key: 'customer_name', width: 28 },
      { header: 'Business Unit', key: 'business_unit', width: 26 },
      { header: 'Subtotal (INR)', key: 'subtotal', width: 16 },
      { header: 'GST (INR)', key: 'gst', width: 14 },
      { header: 'Total (INR)', key: 'total_amount', width: 16 },
      { header: 'Status', key: 'status', width: 12 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT i.invoice_no, i.invoice_date, c.name AS customer_name, COALESCE(bu.name, '-') AS business_unit,
                i.subtotal, (i.cgst_amount + i.sgst_amount + i.igst_amount) AS gst, i.total_amount, i.status
         FROM invoices i
         LEFT JOIN customers c ON c.id = i.customer_id
         LEFT JOIN business_units bu ON bu.id = i.business_unit_id
         WHERE i.company_id = ? AND i.invoice_type = 'sales'
         ORDER BY i.invoice_date DESC`,
        cid
      ),
  },
  {
    key: 'customer_outstanding',
    title: 'Customer Outstanding Report',
    requiredModule: 'finance',
    columns: [
      { header: 'Customer Code', key: 'customer_code', width: 16 },
      { header: 'Customer Name', key: 'name', width: 30 },
      { header: 'Total Invoiced', key: 'invoiced', width: 18 },
      { header: 'Total Collected', key: 'collected', width: 18 },
      { header: 'Outstanding Balance', key: 'outstanding', width: 20 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT c.customer_code, c.name,
                COALESCE(SUM(i.total_amount), 0) AS invoiced,
                COALESCE(SUM(i.paid_amount), 0) AS collected,
                COALESCE(SUM(i.total_amount - i.paid_amount), 0) AS outstanding
         FROM customers c
         LEFT JOIN invoices i ON i.customer_id = c.id AND i.invoice_type = 'sales'
         WHERE c.company_id = ?
         GROUP BY c.id, c.customer_code, c.name ORDER BY outstanding DESC`,
        cid
      ),
  },
  {
    key: 'vendor_outstanding',
    title: 'Vendor Outstanding Report',
    requiredModule: 'finance',
    columns: [
      { header: 'Vendor Code', key: 'vendor_code', width: 16 },
      { header: 'Vendor Name', key: 'name', width: 30 },
      { header: 'Total Billed', key: 'billed', width: 18 },
      { header: 'Total Paid', key: 'paid', width: 18 },
      { header: 'Payable Balance', key: 'outstanding', width: 20 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT v.vendor_code, v.name,
                COALESCE(SUM(i.total_amount), 0) AS billed,
                COALESCE(SUM(i.paid_amount), 0) AS paid,
                COALESCE(SUM(i.total_amount - i.paid_amount), 0) AS outstanding
         FROM vendors v
         LEFT JOIN invoices i ON i.vendor_id = v.id AND i.invoice_type = 'purchase'
         WHERE v.company_id = ?
         GROUP BY v.id, v.vendor_code, v.name ORDER BY outstanding DESC`,
        cid
      ),
  },
  {
    key: 'inventory_valuation',
    title: 'Inventory Valuation Report',
    requiredModule: 'inventory',
    columns: [
      { header: 'SKU', key: 'sku', width: 14 },
      { header: 'Item Name', key: 'name', width: 32 },
      { header: 'Type', key: 'item_type', width: 16 },
      { header: 'Warehouse', key: 'warehouse_name', width: 24 },
      { header: 'Qty On Hand', key: 'qty_on_hand', width: 14 },
      { header: 'Unit Cost', key: 'unit_cost', width: 14 },
      { header: 'Total Value', key: 'total_value', width: 16 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT i.sku, i.name, i.item_type, w.name AS warehouse_name, s.qty_on_hand, s.unit_cost,
                (s.qty_on_hand * s.unit_cost) AS total_value
         FROM inventory_stock s
         JOIN items i ON i.id = s.item_id
         JOIN warehouses w ON w.id = s.warehouse_id
         WHERE s.company_id = ? ORDER BY total_value DESC`,
        cid
      ),
  },
  {
    key: 'stock_movement',
    title: 'Stock Movement Report',
    requiredModule: 'inventory',
    columns: [
      { header: 'Date', key: 'created_at', width: 20 },
      { header: 'SKU', key: 'sku', width: 14 },
      { header: 'Item', key: 'item_name', width: 28 },
      { header: 'Type', key: 'movement_type', width: 18 },
      { header: 'Warehouse', key: 'warehouse_name', width: 22 },
      { header: 'Qty', key: 'qty', width: 12 },
      { header: 'Ref', key: 'reference_id', width: 16 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT sm.created_at, i.sku, i.name AS item_name, sm.movement_type, w.name AS warehouse_name, sm.qty, COALESCE(sm.reference_id, '-') AS reference_id
         FROM stock_movements sm
         JOIN items i ON i.id = sm.item_id
         JOIN warehouses w ON w.id = sm.warehouse_id
         WHERE sm.company_id = ? ORDER BY sm.id DESC LIMIT 200`,
        cid
      ),
  },
  {
    key: 'production_performance',
    title: 'Production Performance Report',
    requiredModule: 'production',
    columns: [
      { header: 'Work Order', key: 'wo_no', width: 16 },
      { header: 'Finished Item', key: 'item_name', width: 28 },
      { header: 'Planned Qty', key: 'planned_qty', width: 14 },
      { header: 'Actual Qty', key: 'actual_qty', width: 14 },
      { header: 'Rejected', key: 'rejected_qty', width: 12 },
      { header: 'Efficiency %', key: 'efficiency_pct', width: 14 },
      { header: 'Total Cost', key: 'total_cost', width: 16 },
      { header: 'Status', key: 'status', width: 14 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT wo.wo_no, i.name AS item_name, wo.planned_qty, wo.actual_qty, wo.rejected_qty,
                CASE WHEN wo.planned_qty > 0 THEN ROUND(CAST((wo.actual_qty / wo.planned_qty) * 100 AS NUMERIC), 1) ELSE 0 END AS efficiency_pct,
                wo.total_cost, wo.status
         FROM work_orders wo
         JOIN boms b ON b.id = wo.bom_id
         JOIN items i ON i.id = b.finished_item_id
         WHERE wo.company_id = ? ORDER BY wo.id DESC`,
        cid
      ),
  },
  {
    key: 'project_profitability',
    title: 'Project Profitability Report',
    requiredModule: 'projects',
    columns: [
      { header: 'Project Code', key: 'project_code', width: 16 },
      { header: 'Project Name', key: 'name', width: 30 },
      { header: 'Contract Value', key: 'contract_value', width: 16 },
      { header: 'Approved Budget', key: 'approved_budget', width: 16 },
      { header: 'Actual Spend', key: 'actual_expenditure', width: 16 },
      { header: 'Completion %', key: 'completion_pct', width: 14 },
      { header: 'Actual Profit', key: 'actual_profit', width: 16 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT project_code, name, contract_value, approved_budget, actual_expenditure, completion_pct,
                (contract_value - actual_expenditure) AS actual_profit
         FROM projects WHERE company_id = ? ORDER BY id DESC`,
        cid
      ),
  },
  {
    key: 'employee_performance',
    title: 'Employee Task & Productivity Report',
    requiredModule: 'hr',
    columns: [
      { header: 'Employee Code', key: 'employee_code', width: 16 },
      { header: 'Full Name', key: 'full_name', width: 26 },
      { header: 'Department', key: 'department_name', width: 22 },
      { header: 'Tasks Assigned', key: 'tasks_assigned', width: 16 },
      { header: 'Tasks Completed', key: 'tasks_done', width: 16 },
      { header: 'Logged Hours', key: 'logged_hours', width: 14 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT e.employee_code, e.full_name, COALESCE(d.name, '-') AS department_name,
                (SELECT COUNT(*) FROM project_tasks pt WHERE pt.assigned_to = e.user_id) AS tasks_assigned,
                (SELECT COUNT(*) FROM project_tasks pt WHERE pt.assigned_to = e.user_id AND pt.status = 'done') AS tasks_done,
                (SELECT COALESCE(SUM(pt.logged_hours), 0) FROM project_tasks pt WHERE pt.assigned_to = e.user_id) AS logged_hours
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE e.company_id = ? ORDER BY e.id`,
        cid
      ),
  },
  {
    key: 'attendance_payroll',
    title: 'Attendance & Payroll Report',
    requiredModule: 'hr',
    columns: [
      { header: 'Pay Month', key: 'pay_month', width: 14 },
      { header: 'Emp Code', key: 'employee_code', width: 14 },
      { header: 'Name', key: 'full_name', width: 26 },
      { header: 'Present Days', key: 'present_days', width: 14 },
      { header: 'Gross Salary', key: 'gross_salary', width: 16 },
      { header: 'Deductions', key: 'deductions', width: 14 },
      { header: 'Net Salary', key: 'net_salary', width: 16 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT pr.pay_month, e.employee_code, e.full_name, pr.present_days, pr.gross_salary, pr.deductions, pr.net_salary
         FROM payroll_runs pr
         JOIN employees e ON e.id = pr.employee_id
         WHERE pr.company_id = ? ORDER BY pr.pay_month DESC, e.id`,
        cid
      ),
  },
  {
    key: 'machine_downtime',
    title: 'Machine Downtime & Maintenance Report',
    requiredModule: 'maintenance',
    columns: [
      { header: 'Machine Code', key: 'machine_code', width: 16 },
      { header: 'Machine Name', key: 'name', width: 28 },
      { header: 'Status', key: 'status', width: 14 },
      { header: 'Breakdowns', key: 'breakdown_count', width: 14 },
      { header: 'Total Downtime (Hrs)', key: 'downtime_hours', width: 20 },
      { header: 'Maintenance Cost', key: 'maintenance_cost', width: 18 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT m.machine_code, m.name, m.status, m.breakdown_count,
                COALESCE(SUM(ml.downtime_hours), 0) AS downtime_hours,
                COALESCE(SUM(ml.total_cost), 0) AS maintenance_cost
         FROM machines m
         LEFT JOIN maintenance_logs ml ON ml.machine_id = m.id
         WHERE m.company_id = ? GROUP BY m.id, m.machine_code, m.name, m.status, m.breakdown_count ORDER BY downtime_hours DESC`,
        cid
      ),
  },
  {
    key: 'department_expenditure',
    title: 'Department-wise Expenditure Report',
    requiredModule: 'finance',
    columns: [
      { header: 'Department Code', key: 'code', width: 18 },
      { header: 'Department Name', key: 'name', width: 28 },
      { header: 'Expense Entries', key: 'entries', width: 16 },
      { header: 'Base Amount', key: 'base_amount', width: 16 },
      { header: 'GST Amount', key: 'gst_amount', width: 14 },
      { header: 'Total Expenditure', key: 'total_amount', width: 18 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT d.code, d.name, COUNT(e.id) AS entries,
                COALESCE(SUM(e.amount), 0) AS base_amount,
                COALESCE(SUM(e.gst_amount), 0) AS gst_amount,
                COALESCE(SUM(e.amount + e.gst_amount), 0) AS total_amount
         FROM departments d
         LEFT JOIN expenses e ON e.department_id = d.id AND e.company_id = d.company_id
         WHERE d.company_id = ? GROUP BY d.id, d.code, d.name ORDER BY total_amount DESC`,
        cid
      ),
  },
  {
    key: 'purchase_analysis',
    title: 'Purchase Analysis Report',
    requiredModule: 'purchase',
    columns: [
      { header: 'PO No', key: 'po_no', width: 16 },
      { header: 'PO Date', key: 'po_date', width: 14 },
      { header: 'Vendor', key: 'vendor_name', width: 28 },
      { header: 'Subtotal', key: 'subtotal', width: 16 },
      { header: 'GST', key: 'gst_amount', width: 14 },
      { header: 'Total Amount', key: 'total_amount', width: 16 },
      { header: 'Status', key: 'status', width: 16 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT po.po_no, po.po_date, v.name AS vendor_name, po.subtotal, po.gst_amount, po.total_amount, po.status
         FROM purchase_orders po
         JOIN vendors v ON v.id = po.vendor_id
         WHERE po.company_id = ? ORDER BY po.id DESC`,
        cid
      ),
  },
  {
    key: 'gst_report',
    title: 'GST Tax Summary & Filing Report',
    requiredModule: 'finance',
    columns: [
      { header: 'Invoice No', key: 'invoice_no', width: 16 },
      { header: 'Type', key: 'invoice_type', width: 12 },
      { header: 'Date', key: 'invoice_date', width: 14 },
      { header: 'Taxable Value', key: 'subtotal', width: 16 },
      { header: 'CGST', key: 'cgst_amount', width: 14 },
      { header: 'SGST', key: 'sgst_amount', width: 14 },
      { header: 'IGST', key: 'igst_amount', width: 14 },
      { header: 'Total Invoice', key: 'total_amount', width: 16 },
    ],
    fetchRows: (cid) =>
      db.all(
        `SELECT invoice_no, invoice_type, invoice_date, subtotal, cgst_amount, sgst_amount, igst_amount, total_amount
         FROM invoices WHERE company_id = ? ORDER BY invoice_date DESC`,
        cid
      ),
  },
];

reportsRouter.get('/catalog', requirePermission('reports', 'view'), (req, res) => {
  const available = REPORT_SPECS.filter((r) => hasPermission(req.user!, r.requiredModule, 'view')).map((r) => ({
    key: r.key,
    title: r.title,
    requiredModule: r.requiredModule,
  }));
  res.json({ reports: available });
});

reportsRouter.get('/:key', requirePermission('reports', 'view'), async (req, res) => {
  const spec = REPORT_SPECS.find((r) => r.key === req.params.key);
  if (!spec) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }
  if (!hasPermission(req.user!, spec.requiredModule, 'view')) {
    res.status(403).json({ error: `Forbidden: requires view permission on ${spec.requiredModule}` });
    return;
  }
  const rows = await spec.fetchRows(req.user!.companyId);
  res.json({ key: spec.key, title: spec.title, columns: spec.columns, rows });
});

reportsRouter.get('/:key/export', requirePermission('reports', 'export'), async (req, res) => {
  const spec = REPORT_SPECS.find((r) => r.key === req.params.key);
  if (!spec) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }
  if (!hasPermission(req.user!, spec.requiredModule, 'view')) {
    res.status(403).json({ error: `Forbidden: requires view permission on ${spec.requiredModule}` });
    return;
  }

  const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
  const rows = await spec.fetchRows(req.user!.companyId);

  await logAudit({
    companyId: req.user!.companyId,
    userId: req.user!.id,
    userEmail: req.user!.email,
    roleCode: req.user!.roleCode,
    module: 'reports',
    action: `EXPORT_${format.toUpperCase()}`,
    entityType: 'report',
    entityId: spec.key,
    ipAddress: req.ip,
  });

  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Omneity ERP - Powered by AI7';
    const sheet = workbook.addWorksheet(spec.title.slice(0, 31));
    sheet.columns = spec.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 18 }));
    sheet.getRow(1).font = { bold: true };
    for (const r of rows) {
      sheet.addRow(r);
    }
    const buf = await workbook.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="omneity-${spec.key}.xlsx"`);
    res.send(Buffer.from(buf));
    return;
  }

  const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  doc.on('end', () => {
    const pdfBuf = Buffer.concat(chunks);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="omneity-${spec.key}.pdf"`);
    res.send(pdfBuf);
  });

  doc.fontSize(15).text(`OMNEITY ERP — ${spec.title}`, { align: 'left' });
  doc.fontSize(9).fillColor('#555555').text(`Generated by ${req.user!.fullName} | Powered by AI7 Control Intelligence | ${new Date().toISOString()}`);
  doc.moveDown(0.8);

  const colWidth = Math.floor((doc.page.width - 72) / spec.columns.length);
  let y = doc.y;

  doc.fontSize(8).fillColor('#0f172a').font('Helvetica-Bold');
  spec.columns.forEach((c, idx) => {
    doc.text(c.header, 36 + idx * colWidth, y, { width: colWidth - 4, ellipsis: true });
  });
  y += 18;
  doc.moveTo(36, y - 3).lineTo(doc.page.width - 36, y - 3).stroke('#cbd5e1');

  doc.font('Helvetica').fontSize(8).fillColor('#1e293b');
  for (const row of rows) {
    if (y > doc.page.height - 50) {
      doc.addPage();
      y = 40;
    }
    spec.columns.forEach((c, idx) => {
      const val = row[c.key] !== undefined && row[c.key] !== null ? String(row[c.key]) : '-';
      doc.text(val, 36 + idx * colWidth, y, { width: colWidth - 4, ellipsis: true });
    });
    y += 16;
  }

  if (rows.length === 0) {
    doc.text('No records found for this report.', 36, y + 8);
  }
  doc.end();
});
