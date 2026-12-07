import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/connection.js';
import { hasPermission, logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { handleZodError } from '../utils/helpers.js';

export const aiRouter = Router();
aiRouter.use(requireAuth);

const fmtInr = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

interface AiResponsePayload {
  answer: string;
  verifiedDataNotice: string;
  verifiedFacts: Array<{ label: string; value: string; source: string }>;
  aiRecommendations: Array<{ type: 'forecast' | 'anomaly' | 'predictive' | 'workflow'; text: string }>;
  blockedModules: string[];
}

aiRouter.get('/insights', requirePermission('ai', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const user = req.user!;

  const insights: Array<{ category: string; title: string; detail: string; severity: 'info' | 'warning' | 'critical'; isAiGenerated: boolean }> = [];

  if (hasPermission(user, 'inventory', 'view')) {
    const lowStock = await db.all<{ sku: string; name: string; reorder_level: number; qty: number }>(
      `SELECT i.sku, i.name, i.reorder_level, COALESCE(SUM(s.qty_on_hand), 0) AS qty
       FROM items i LEFT JOIN inventory_stock s ON s.item_id = i.id AND s.company_id = i.company_id
       WHERE i.company_id = ? GROUP BY i.id, i.sku, i.name, i.reorder_level HAVING COALESCE(SUM(s.qty_on_hand), 0) <= i.reorder_level`,
      cid
    );
    if (lowStock.length > 0) {
      insights.push({
        category: 'Inventory Demand Forecast',
        title: `${lowStock.length} SKUs require immediate replenishment`,
        detail: `AI7 recommends raising Purchase Requisitions for ${lowStock.map((x) => `${x.sku} (${x.qty}/${x.reorder_level})`).join(', ')}.`,
        severity: 'warning',
        isAiGenerated: true,
      });
    }
  }

  if (hasPermission(user, 'projects', 'view')) {
    const overBudget = await db.all<{ project_code: string; name: string; approved_budget: number; actual_expenditure: number }>(
      `SELECT project_code, name, approved_budget, actual_expenditure
       FROM projects WHERE company_id = ? AND actual_expenditure > approved_budget`,
      cid
    );
    for (const p of overBudget) {
      const overrunPct = Math.round(((p.actual_expenditure - p.approved_budget) / p.approved_budget) * 100);
      insights.push({
        category: 'Project Cost Anomaly',
        title: `${p.project_code} exceeding approved budget (+${overrunPct}%)`,
        detail: `${p.name}: Expenditure ${fmtInr(p.actual_expenditure)} vs Budget ${fmtInr(p.approved_budget)}. Review transport & material variances.`,
        severity: 'critical',
        isAiGenerated: true,
      });
    }
  }

  if (hasPermission(user, 'maintenance', 'view')) {
    const riskyMachines = await db.all<{ machine_code: string; name: string; breakdown_count: number; runtime_hours: number; status: string }>(
      `SELECT machine_code, name, breakdown_count, runtime_hours, status
       FROM machines WHERE company_id = ? AND (breakdown_count >= 3 OR status = 'breakdown')`,
      cid
    );
    for (const m of riskyMachines) {
      insights.push({
        category: 'Predictive Maintenance Alert',
        title: `${m.machine_code} (${m.name}) high breakdown risk`,
        detail: `Recorded ${m.breakdown_count} breakdowns across ${m.runtime_hours} runtime hours. Schedule preventive overhaul to prevent unplanned shop-floor downtime.`,
        severity: 'warning',
        isAiGenerated: true,
      });
    }
  }

  if (hasPermission(user, 'finance', 'view')) {
    const overdue = (await db.get<{ cnt: number; amt: number }>(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount - paid_amount), 0) AS amt
       FROM invoices WHERE company_id = ? AND invoice_type = 'sales' AND status = 'overdue'`,
      cid
    ))!;
    if (overdue.cnt > 0) {
      insights.push({
        category: 'Receivables Anomaly',
        title: `${overdue.cnt} overdue customer invoice(s) totalling ${fmtInr(overdue.amt)}`,
        detail: 'Trigger automated payment follow-up reminders via CRM/Finance workflow.',
        severity: 'warning',
        isAiGenerated: true,
      });
    }
  }

  if (hasPermission(user, 'approvals', 'approve')) {
    const pend = Number((await db.get<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM approvals WHERE company_id = ? AND status = 'pending'", cid))!.cnt);
    if (pend > 0) {
      insights.push({
        category: 'Workflow Recommendation',
        title: `${pend} pending approval(s) in queue`,
        detail: 'Clearing pending POs and Quotations will prevent procurement lead-time delays.',
        severity: 'info',
        isAiGenerated: true,
      });
    }
  }

  res.json({
    disclaimer: 'AI7 Insights & Forecasts are advisory analytics derived from authorized ERP records and are distinct from audited accounting books.',
    insights,
  });
});

aiRouter.post('/query', requirePermission('ai', 'create'), async (req, res) => {
  try {
    const { question } = z.object({ question: z.string().min(2).max(500) }).parse(req.body);
    const q = question.toLowerCase();
    const cid = req.user!.companyId;
    const user = req.user!;

    const verifiedFacts: AiResponsePayload['verifiedFacts'] = [];
    const aiRecommendations: AiResponsePayload['aiRecommendations'] = [];
    const blockedModules: string[] = [];
    const narrativeParts: string[] = [];

    const checkAccess = (mod: string): boolean => {
      if (hasPermission(user, mod, 'view')) return true;
      blockedModules.push(mod);
      return false;
    };

    if (q.includes('sales') || q.includes('revenue') || q.includes('forecast')) {
      if (checkAccess('finance') || checkAccess('crm')) {
        const monthPrefix = new Date().toISOString().slice(0, 7);
        const invMonth = (await db.get<{ total: number; cnt: number }>(
          `SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS cnt
           FROM invoices WHERE company_id = ? AND invoice_type = 'sales' AND invoice_date LIKE ?`,
          cid,
          `${monthPrefix}%`
        ))!;
        const allSales = (await db.get<{ total: number }>(
          `SELECT COALESCE(SUM(total_amount), 0) AS total FROM invoices WHERE company_id = ? AND invoice_type = 'sales'`,
          cid
        ))!;
        const pipeline = (await db.get<{ val: number; cnt: number }>(
          `SELECT COALESCE(SUM(estimated_value), 0) AS val, COUNT(*) AS cnt FROM leads WHERE company_id = ? AND stage NOT IN ('won', 'lost')`,
          cid
        ))!;

        verifiedFacts.push(
          { label: `Sales Invoiced (${monthPrefix})`, value: `${fmtInr(invMonth.total)} (${invMonth.cnt} invoices)`, source: 'Verified Invoices' },
          { label: 'Cumulative Sales Revenue', value: fmtInr(allSales.total), source: 'Verified Invoices' },
          { label: 'Active CRM Pipeline', value: `${fmtInr(pipeline.val)} across ${pipeline.cnt} leads`, source: 'Verified CRM Leads' }
        );
        const projectedNextMonth = Number(invMonth.total) + Number(pipeline.val) * 0.35;
        aiRecommendations.push({
          type: 'forecast',
          text: `Projected next-30-day sales potential is ${fmtInr(projectedNextMonth)} assuming a 35% conversion rate on active pipeline leads.`,
        });
        narrativeParts.push(
          `Verified sales this month stand at ${fmtInr(invMonth.total)} across ${invMonth.cnt} invoice(s), with cumulative invoiced sales of ${fmtInr(allSales.total)}.`
        );
      } else {
        narrativeParts.push('Access Denied: Your role is not authorized to view Finance or CRM sales figures.');
      }
    }

    if (q.includes('project') || q.includes('budget') || q.includes('completion')) {
      if (checkAccess('projects')) {
        const projects = await db.all<{
          project_code: string;
          name: string;
          contract_value: number;
          approved_budget: number;
          actual_expenditure: number;
          completion_pct: number;
          status: string;
        }>(`SELECT project_code, name, contract_value, approved_budget, actual_expenditure, completion_pct, status FROM projects WHERE company_id = ?`, cid);
        const over = projects.filter((p) => p.actual_expenditure > p.approved_budget);
        for (const p of projects) {
          verifiedFacts.push({
            label: `${p.project_code} (${p.status})`,
            value: `${p.completion_pct}% complete | Spent ${fmtInr(p.actual_expenditure)} / Budget ${fmtInr(p.approved_budget)}`,
            source: 'Verified Project Ledger',
          });
        }
        if (over.length > 0) {
          narrativeParts.push(
            `${over.length} project(s) exceed budget: ${over.map((p) => `${p.project_code} (${fmtInr(p.actual_expenditure)} vs ${fmtInr(p.approved_budget)})`).join('; ')}.`
          );
          aiRecommendations.push({
            type: 'anomaly',
            text: `Require cost-control sign-off before releasing further transport or contractor vouchers on ${over.map((p) => p.project_code).join(', ')}.`,
          });
        } else {
          narrativeParts.push(`All ${projects.length} project(s) are currently within approved budgets.`);
        }
      } else {
        narrativeParts.push('Access Denied: Your role is not authorized to inspect Project budgets.');
      }
    }

    if (q.includes('stock') || q.includes('inventory') || q.includes('product') || q.includes('low')) {
      if (checkAccess('inventory')) {
        const low = await db.all<{ sku: string; name: string; unit: string; reorder_level: number; qty: number }>(
          `SELECT i.sku, i.name, i.unit, i.reorder_level, COALESCE(SUM(s.qty_on_hand), 0) AS qty
           FROM items i LEFT JOIN inventory_stock s ON s.item_id = i.id AND s.company_id = i.company_id
           WHERE i.company_id = ? GROUP BY i.id, i.sku, i.name, i.unit, i.reorder_level HAVING COALESCE(SUM(s.qty_on_hand), 0) <= i.reorder_level ORDER BY qty ASC`,
          cid
        );
        for (const it of low) {
          verifiedFacts.push({
            label: `${it.sku} - ${it.name}`,
            value: `${it.qty} ${it.unit} on hand (Reorder level: ${it.reorder_level})`,
            source: 'Verified Inventory Stock',
          });
        }
        narrativeParts.push(
          low.length
            ? `${low.length} item(s) are at or below reorder level: ${low.map((x) => `${x.name} (${x.qty} ${x.unit})`).join(', ')}.`
            : 'All inventory items are currently above reorder thresholds.'
        );
        if (low.length) {
          aiRecommendations.push({
            type: 'forecast',
            text: `AI7 Demand Forecast suggests auto-generating Purchase Requisitions for ${low.map((x) => x.sku).join(', ')} to cover the next 21 days of production.`,
          });
        }
      } else {
        narrativeParts.push('Access Denied: Your role is not authorized to view Inventory data.');
      }
    }

    if (q.includes('pending payment') || q.includes('outstanding') || q.includes('customer') || q.includes('receivable')) {
      if (checkAccess('finance')) {
        const custOut = await db.all<{ name: string; due: number; inv_count: number }>(
          `SELECT c.name, SUM(i.total_amount - i.paid_amount) AS due, COUNT(i.id) AS inv_count
           FROM invoices i
           JOIN customers c ON c.id = i.customer_id
           WHERE i.company_id = ? AND i.invoice_type = 'sales' AND (i.total_amount - i.paid_amount) > 0
           GROUP BY c.id, c.name ORDER BY due DESC`,
          cid
        );
        for (const c of custOut) {
          verifiedFacts.push({
            label: c.name,
            value: `${fmtInr(c.due)} pending across ${c.inv_count} invoice(s)`,
            source: 'Verified Accounts Receivable',
          });
        }
        narrativeParts.push(
          custOut.length
            ? `Customers with pending receivables: ${custOut.map((c) => `${c.name} (${fmtInr(c.due)})`).join(', ')}.`
            : 'No pending customer payments found.'
        );
      } else {
        narrativeParts.push('Access Denied: Restricted financial receivables data cannot be exposed to your role.');
      }
    }

    if (q.includes('production') || q.includes('efficiency') || q.includes('output')) {
      if (checkAccess('production')) {
        const agg = (await db.get<{ planned: number; actual: number; rejected: number; wastage: number }>(
          `SELECT COALESCE(SUM(planned_qty), 0) AS planned, COALESCE(SUM(actual_qty), 0) AS actual,
                  COALESCE(SUM(rejected_qty), 0) AS rejected, COALESCE(SUM(wastage_qty), 0) AS wastage
           FROM work_orders WHERE company_id = ?`,
          cid
        ))!;
        const eff = agg.planned ? Math.round((Number(agg.actual) / Number(agg.planned)) * 100) : 0;
        verifiedFacts.push(
          { label: 'Planned vs Actual Output', value: `${agg.actual} / ${agg.planned} units (${eff}% efficiency)`, source: 'Verified Work Orders' },
          { label: 'Rejected / Wastage', value: `${agg.rejected} rejected, ${agg.wastage} wastage units`, source: 'Verified Work Orders' }
        );
        narrativeParts.push(
          `Production efficiency across active and completed work orders is ${eff}% (${agg.actual} produced out of ${agg.planned} planned).`
        );
      } else {
        narrativeParts.push('Access Denied: Production data is not enabled for your role.');
      }
    }

    if (q.includes('machine') || q.includes('breakdown') || q.includes('maintenance') || q.includes('downtime')) {
      if (checkAccess('maintenance')) {
        const machines = await db.all<{ machine_code: string; name: string; breakdown_count: number; status: string; downtime: number }>(
          `SELECT m.machine_code, m.name, m.breakdown_count, m.status, COALESCE(SUM(ml.downtime_hours), 0) AS downtime
           FROM machines m LEFT JOIN maintenance_logs ml ON ml.machine_id = m.id
           WHERE m.company_id = ? GROUP BY m.id, m.machine_code, m.name, m.breakdown_count, m.status ORDER BY m.breakdown_count DESC`,
          cid
        );
        for (const m of machines) {
          verifiedFacts.push({
            label: `${m.machine_code} (${m.status})`,
            value: `${m.breakdown_count} breakdowns | ${m.downtime} hrs downtime`,
            source: 'Verified Maintenance Logs',
          });
        }
        const top = machines[0];
        if (top) {
          narrativeParts.push(
            `${top.name} (${top.machine_code}) has the highest breakdown frequency (${top.breakdown_count} breakdowns, ${top.downtime} hrs downtime).`
          );
          aiRecommendations.push({
            type: 'predictive',
            text: `Schedule preventive maintenance inspection on ${top.machine_code} before next high-load shift.`,
          });
        }
      } else {
        narrativeParts.push('Access Denied: Machinery maintenance records are not enabled for your role.');
      }
    }

    if (q.includes('department') || q.includes('expense')) {
      if (checkAccess('finance')) {
        const depts = await db.all<{ name: string; total: number }>(
          `SELECT d.name, COALESCE(SUM(e.amount + e.gst_amount), 0) AS total
           FROM departments d LEFT JOIN expenses e ON e.department_id = d.id AND e.company_id = d.company_id
           WHERE d.company_id = ? GROUP BY d.id, d.name ORDER BY total DESC`,
          cid
        );
        for (const d of depts.filter((x) => x.total > 0)) {
          verifiedFacts.push({ label: d.name, value: fmtInr(d.total), source: 'Verified Expense Ledger' });
        }
        if (depts[0]) {
          narrativeParts.push(`${depts[0].name} currently has the highest recorded expenses at ${fmtInr(depts[0].total)}.`);
        }
      } else {
        narrativeParts.push('Access Denied: Department financial expenses are restricted to authorized finance/executive roles.');
      }
    }

    if (q.includes('purchase order') || q.includes('approval') || q.includes('awaiting')) {
      if (checkAccess('purchase') || checkAccess('approvals')) {
        const pos = await db.all<{ po_no: string; vendor_name: string; total_amount: number }>(
          `SELECT po.po_no, v.name AS vendor_name, po.total_amount
           FROM purchase_orders po JOIN vendors v ON v.id = po.vendor_id
           WHERE po.company_id = ? AND po.approval_status = 'pending'`,
          cid
        );
        for (const po of pos) {
          verifiedFacts.push({
            label: po.po_no,
            value: `${po.vendor_name} — ${fmtInr(po.total_amount)} (Pending Approval)`,
            source: 'Verified Purchase Orders',
          });
        }
        narrativeParts.push(
          pos.length
            ? `${pos.length} Purchase Order(s) awaiting approval: ${pos.map((p) => `${p.po_no} (${fmtInr(p.total_amount)})`).join(', ')}.`
            : 'No Purchase Orders are currently awaiting approval.'
        );
      } else {
        narrativeParts.push('Access Denied: Purchase order records are not authorized for your role.');
      }
    }

    if (q.includes('salary') || q.includes('payroll') || q.includes('employee')) {
      if (!hasPermission(user, 'hr', 'view')) {
        blockedModules.push('hr');
        narrativeParts.push('Access Denied: HR & payroll records are restricted.');
      } else {
        const isPriv = ['super_admin', 'owner_director', 'general_manager', 'hr_manager', 'accounts_manager'].includes(user.roleCode);
        if (!isPriv) {
          narrativeParts.push('Scoped Access: You can only view your own personal HR profile in the HR module.');
        } else {
          const empCnt = Number((await db.get<{ c: number }>("SELECT COUNT(*) AS c FROM employees WHERE company_id = ? AND status = 'active'", cid))!.c);
          verifiedFacts.push({ label: 'Active Employees', value: String(empCnt), source: 'Verified HR Database' });
          narrativeParts.push(`There are ${empCnt} active employee records in the HR database.`);
        }
      }
    }

    if (narrativeParts.length === 0) {
      narrativeParts.push(
        `AI7 evaluated your query against your authorized ERP permissions (${user.roleName}). Try asking about monthly sales, over-budget projects, low-stock items, pending customer payments, production efficiency, machine breakdowns, department expenses, or purchase orders awaiting approval.`
      );
    }

    let finalAnswer = narrativeParts.join(' ');

    if (process.env.AI7_LLM_API_URL && process.env.AI7_LLM_API_KEY && verifiedFacts.length > 0) {
      try {
        const llmRes = await fetch(process.env.AI7_LLM_API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.AI7_LLM_API_KEY}`,
          },
          body: JSON.stringify({
            model: process.env.AI7_LLM_MODEL || 'gpt-4o-mini',
            messages: [
              {
                role: 'system',
                content:
                  'You are AI7 Control Intelligence for Omneity Group ERP. Summarize ONLY the verified facts provided. Clearly distinguish forecasts/recommendations from verified accounting records. Never invent numbers.',
              },
              {
                role: 'user',
                content: JSON.stringify({ question, verifiedFacts, aiRecommendations }),
              },
            ],
          }),
        });
        if (llmRes.ok) {
          const data = (await llmRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
          if (data.choices?.[0]?.message?.content) {
            finalAnswer = data.choices[0].message.content;
          }
        }
      } catch {
        // Fallback to deterministic response
      }
    }

    await logAudit({
      companyId: cid,
      userId: user.id,
      userEmail: user.email,
      roleCode: user.roleCode,
      module: 'ai',
      action: 'AI_QUERY',
      details: { question, blockedModules },
      ipAddress: req.ip,
    });

    res.json({
      answer: finalAnswer,
      verifiedDataNotice: 'Verified Facts come strictly from authorized live ERP tables; AI7 Forecasts/Recommendations are advisory only.',
      verifiedFacts,
      aiRecommendations,
      blockedModules,
    } satisfies AiResponsePayload);
  } catch (err) {
    if (handleZodError(res, err)) return;
    res.status(500).json({ error: 'AI7 query processing failed' });
  }
});
