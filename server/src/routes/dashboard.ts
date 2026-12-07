import { Router } from 'express';
import { db } from '../db/connection.js';
import { hasPermission, requireAuth, requirePermission } from '../middleware/auth.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get('/', requirePermission('dashboard', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const branchId = req.query.branchId ? Number(req.query.branchId) : null;
  const businessUnitId = req.query.businessUnitId ? Number(req.query.businessUnitId) : null;
  const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
  const projectId = req.query.projectId ? Number(req.query.projectId) : null;
  const customerId = req.query.customerId ? Number(req.query.customerId) : null;
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';

  const canViewFinance = hasPermission(req.user!, 'finance', 'view');
  const canViewHr = hasPermission(req.user!, 'hr', 'view');

  const invConds = ['company_id = ?'];
  const invParams: Array<string | number> = [cid];
  if (branchId) {
    invConds.push('branch_id = ?');
    invParams.push(branchId);
  }
  if (businessUnitId) {
    invConds.push('business_unit_id = ?');
    invParams.push(businessUnitId);
  }
  if (projectId) {
    invConds.push('project_id = ?');
    invParams.push(projectId);
  }
  if (customerId) {
    invConds.push('customer_id = ?');
    invParams.push(customerId);
  }
  if (from) {
    invConds.push('invoice_date >= ?');
    invParams.push(from);
  }
  if (to) {
    invConds.push('invoice_date <= ?');
    invParams.push(to);
  }
  const invWhere = invConds.join(' AND ');

  let financialSummary = null;
  let businessUnitRevenue: Array<{ name: string; revenue: number }> = [];
  if (canViewFinance || req.user!.roleCode === 'general_manager' || req.user!.roleCode === 'owner_director') {
    const salesAgg = (await db.get<{ total_revenue: number; pending_ar: number }>(
      `SELECT COALESCE(SUM(total_amount), 0) AS total_revenue,
              COALESCE(SUM(total_amount - paid_amount), 0) AS pending_ar
       FROM invoices WHERE ${invWhere} AND invoice_type = 'sales'`,
      ...invParams
    ))!;

    const monthPrefix = new Date().toISOString().slice(0, 7);
    const monthlySales = (await db.get<{ monthly_sales: number }>(
      `SELECT COALESCE(SUM(total_amount), 0) AS monthly_sales
       FROM invoices WHERE ${invWhere} AND invoice_type = 'sales' AND invoice_date LIKE ?`,
      ...invParams,
      `${monthPrefix}%`
    ))!;

    const purchaseAgg = (await db.get<{ total_purchases: number; pending_ap: number }>(
      `SELECT COALESCE(SUM(total_amount), 0) AS total_purchases,
              COALESCE(SUM(total_amount - paid_amount), 0) AS pending_ap
       FROM invoices WHERE ${invWhere} AND invoice_type = 'purchase'`,
      ...invParams
    ))!;

    const expConds = ['company_id = ?'];
    const expParams: Array<string | number> = [cid];
    if (branchId) {
      expConds.push('branch_id = ?');
      expParams.push(branchId);
    }
    if (departmentId) {
      expConds.push('department_id = ?');
      expParams.push(departmentId);
    }
    if (projectId) {
      expConds.push('project_id = ?');
      expParams.push(projectId);
    }
    if (from) {
      expConds.push('expense_date >= ?');
      expParams.push(from);
    }
    if (to) {
      expConds.push('expense_date <= ?');
      expParams.push(to);
    }
    const opExpenses = (await db.get<{ total_opex: number }>(
      `SELECT COALESCE(SUM(amount + gst_amount), 0) AS total_opex FROM expenses WHERE ${expConds.join(' AND ')}`,
      ...expParams
    ))!;

    const totalExpenses = Number(purchaseAgg.total_purchases) + Number(opExpenses.total_opex);
    const grossProfit = Number(salesAgg.total_revenue) - Number(purchaseAgg.total_purchases);
    const netProfit = Number(salesAgg.total_revenue) - totalExpenses;

    financialSummary = {
      totalRevenue: Number(salesAgg.total_revenue),
      monthlySales: Number(monthlySales.monthly_sales),
      totalExpenses,
      grossProfit,
      netProfit,
      pendingCustomerPayments: Number(salesAgg.pending_ar),
      pendingSupplierPayments: Number(purchaseAgg.pending_ap),
    };

    businessUnitRevenue = await db.all<{ name: string; revenue: number }>(
      `SELECT bu.name AS name, COALESCE(SUM(i.total_amount), 0) AS revenue
       FROM business_units bu
       LEFT JOIN invoices i ON i.business_unit_id = bu.id AND i.company_id = bu.company_id AND i.invoice_type = 'sales'
       WHERE bu.company_id = ?
       GROUP BY bu.id, bu.name
       ORDER BY revenue DESC`,
      cid
    );
  }

  const prjConds = ['company_id = ?'];
  const prjParams: Array<string | number> = [cid];
  if (branchId) {
    prjConds.push('branch_id = ?');
    prjParams.push(branchId);
  }
  if (businessUnitId) {
    prjConds.push('business_unit_id = ?');
    prjParams.push(businessUnitId);
  }
  if (projectId) {
    prjConds.push('id = ?');
    prjParams.push(projectId);
  }
  if (customerId) {
    prjConds.push('customer_id = ?');
    prjParams.push(customerId);
  }
  const projects = await db.all<{
    id: number;
    project_code: string;
    name: string;
    contract_value: number;
    approved_budget: number;
    actual_expenditure: number;
    completion_pct: number;
    status: string;
  }>(
    `SELECT id, project_code, name, contract_value, approved_budget, actual_expenditure, completion_pct, status
     FROM projects WHERE ${prjConds.join(' AND ')}`,
    ...prjParams
  );

  const activeProjects = projects.filter((p) => p.status === 'active' || p.status === 'planning');
  const avgProjectCompletion = projects.length
    ? Math.round(projects.reduce((acc, p) => acc + Number(p.completion_pct), 0) / projects.length)
    : 0;
  const overBudgetProjects = projects.filter((p) => p.actual_expenditure > p.approved_budget);

  const woConds = ['company_id = ?'];
  const woParams: Array<string | number> = [cid];
  if (branchId) {
    woConds.push('branch_id = ?');
    woParams.push(branchId);
  }
  if (businessUnitId) {
    woConds.push('business_unit_id = ?');
    woParams.push(businessUnitId);
  }
  const prodAgg = (await db.get<{ planned: number; actual: number; rejected: number; total_orders: number }>(
    `SELECT COALESCE(SUM(planned_qty), 0) AS planned,
            COALESCE(SUM(actual_qty), 0) AS actual,
            COALESCE(SUM(rejected_qty), 0) AS rejected,
            COUNT(*) AS total_orders
     FROM work_orders WHERE ${woConds.join(' AND ')}`,
    ...woParams
  ))!;

  const invVal = (await db.get<{ inventory_value: number }>(
    `SELECT COALESCE(SUM(s.qty_on_hand * s.unit_cost), 0) AS inventory_value
     FROM inventory_stock s
     JOIN warehouses w ON w.id = s.warehouse_id
     WHERE s.company_id = ? ${branchId ? 'AND w.branch_id = ?' : ''}`,
    ...(branchId ? [cid, branchId] : [cid])
  ))!;

  const lowStockItems = await db.all(
    `SELECT i.id, i.sku, i.name, i.unit, i.reorder_level, i.min_stock,
            COALESCE(SUM(s.qty_on_hand), 0) AS total_qty
     FROM items i
     LEFT JOIN inventory_stock s ON s.item_id = i.id AND s.company_id = i.company_id
     WHERE i.company_id = ? AND i.is_active = 1
     GROUP BY i.id, i.sku, i.name, i.unit, i.reorder_level, i.min_stock
     HAVING COALESCE(SUM(s.qty_on_hand), 0) <= i.reorder_level
     ORDER BY total_qty ASC`,
    cid
  );

  let attendanceSummary = null;
  if (canViewHr) {
    const empTotal = (await db.get<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM employees WHERE company_id = ? AND status = 'active'", cid))!;
    const latestAttDate = await db.get<{ dt: string | null }>('SELECT MAX(attendance_date) AS dt FROM attendance WHERE company_id = ?', cid);
    const presentCnt = latestAttDate?.dt
      ? (await db.get<{ cnt: number }>(
          `SELECT COUNT(*) AS cnt FROM attendance WHERE company_id = ? AND attendance_date = ? AND status IN ('present', 'wfh', 'half_day')`,
          cid,
          latestAttDate.dt
        ))!
      : { cnt: 0 };
    attendanceSummary = {
      totalEmployees: Number(empTotal.cnt),
      presentCount: Number(presentCnt.cnt),
      latestDate: latestAttDate?.dt ?? null,
      attendanceRatePct: empTotal.cnt ? Math.round((Number(presentCnt.cnt) / Number(empTotal.cnt)) * 100) : 0,
    };
  }

  const maintAgg = (await db.get<{ total_downtime: number; maintenance_cost: number }>(
    `SELECT COALESCE(SUM(downtime_hours), 0) AS total_downtime,
            COALESCE(SUM(total_cost), 0) AS maintenance_cost
     FROM maintenance_logs WHERE company_id = ?`,
    cid
  ))!;

  const machinesBreakdown = await db.all(`SELECT status, COUNT(*) AS count FROM machines WHERE company_id = ? GROUP BY status`, cid);

  const deptPerformance = await db.all(
    `SELECT d.id, d.name,
            (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.status = 'active') AS headcount,
            (SELECT COALESCE(SUM(ex.amount + ex.gst_amount), 0) FROM expenses ex WHERE ex.department_id = d.id) AS expenses
     FROM departments d
     WHERE d.company_id = ? ${departmentId ? 'AND d.id = ?' : ''}
     ORDER BY d.id`,
    ...(departmentId ? [cid, departmentId] : [cid])
  );

  const pendingApprovalsCount = Number(
    (await db.get<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM approvals WHERE company_id = ? AND status = 'pending'", cid))!.cnt
  );

  res.json({
    isDemoWorkspace: true,
    financialSummary,
    businessUnitRevenue,
    projects: {
      activeCount: activeProjects.length,
      totalCount: projects.length,
      avgCompletionPct: avgProjectCompletion,
      overBudgetCount: overBudgetProjects.length,
      list: projects,
    },
    production: {
      plannedQty: Number(prodAgg.planned),
      actualQty: Number(prodAgg.actual),
      rejectedQty: Number(prodAgg.rejected),
      totalWorkOrders: Number(prodAgg.total_orders),
      efficiencyPct: prodAgg.planned ? Math.round((Number(prodAgg.actual) / Number(prodAgg.planned)) * 100) : 0,
    },
    inventory: {
      totalValue: Number(invVal.inventory_value),
      lowStockCount: lowStockItems.length,
      lowStockItems,
    },
    attendanceSummary,
    machinery: {
      totalDowntimeHours: Number(maintAgg.total_downtime),
      maintenanceCost: Number(maintAgg.maintenance_cost),
      statusBreakdown: machinesBreakdown,
    },
    deptPerformance,
    pendingApprovalsCount,
  });
});
