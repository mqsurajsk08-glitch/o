import React, { useCallback, useEffect, useState } from 'react';
import {
  IndianRupee,
  TrendingUp,
  Briefcase,
  Package,
  AlertTriangle,
  Factory,
  Users,
  Wrench,
  Download,
  Filter,
  ClipboardCheck,
} from 'lucide-react';
import { api, can, downloadFile, formatInr } from '../lib/api';
import type { AuthUser, OrgMeta } from '../types/erp';
import { KpiCard, SectionCard, StatusBadge } from '../components/UiKit';
import { BarChart, DonutChart } from '../components/Charts';

interface DashboardData {
  financialSummary: {
    totalRevenue: number;
    monthlySales: number;
    totalExpenses: number;
    grossProfit: number;
    netProfit: number;
    pendingCustomerPayments: number;
    pendingSupplierPayments: number;
  } | null;
  businessUnitRevenue: Array<{ name: string; revenue: number }>;
  projects: {
    activeCount: number;
    totalCount: number;
    avgCompletionPct: number;
    overBudgetCount: number;
    list: Array<{
      id: number;
      project_code: string;
      name: string;
      contract_value: number;
      approved_budget: number;
      actual_expenditure: number;
      completion_pct: number;
      status: string;
    }>;
  };
  production: {
    plannedQty: number;
    actualQty: number;
    rejectedQty: number;
    totalWorkOrders: number;
    efficiencyPct: number;
  };
  inventory: {
    totalValue: number;
    lowStockCount: number;
    lowStockItems: Array<{ id: number; sku: string; name: string; unit: string; total_qty: number; reorder_level: number }>;
  };
  attendanceSummary: {
    totalEmployees: number;
    presentCount: number;
    latestDate: string | null;
    attendanceRatePct: number;
  } | null;
  machinery: {
    totalDowntimeHours: number;
    maintenanceCost: number;
    statusBreakdown: Array<{ status: string; count: number }>;
  };
  deptPerformance: Array<{ id: number; name: string; headcount: number; expenses: number }>;
  pendingApprovalsCount: number;
}

export const DashboardPage: React.FC<{ user: AuthUser; orgMeta: OrgMeta | null; onNavigate: (tab: string) => void }> = ({
  user,
  orgMeta,
  onNavigate,
}) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [customers, setCustomers] = useState<Array<{ id: number; name: string }>>([]);
  const [filters, setFilters] = useState({
    from: '',
    to: '',
    branchId: '',
    businessUnitId: '',
    departmentId: '',
    projectId: '',
    customerId: '',
  });
  const [loading, setLoading] = useState(true);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params.set(k, v);
      });
      const res = await api<DashboardData>(`/dashboard?${params.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    if (can(user, 'crm', 'view')) {
      api<{ customers: Array<{ id: number; name: string }> }>('/crm/customers')
        .then((r) => setCustomers(r.customers))
        .catch(() => {});
    }
  }, [user]);

  const machineColors: Record<string, string> = {
    operational: '#10b981',
    maintenance: '#f59e0b',
    breakdown: '#ef4444',
    idle: '#94a3b8',
  };

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Filter className="h-4 w-4 text-sky-600" /> Executive Filters
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {can(user, 'reports', 'export') && (
              <>
                <button
                  onClick={() => downloadFile('/reports/project_profitability/export?format=xlsx', 'omneity-executive-projects.xlsx')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" /> Excel Export
                </button>
                <button
                  onClick={() => downloadFile('/reports/daily_monthly_sales/export?format=pdf', 'omneity-sales-summary.pdf')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" /> PDF Report
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
          <input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            title="From Date"
          />
          <input
            type="date"
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            title="To Date"
          />
          <select
            value={filters.branchId}
            onChange={(e) => setFilters({ ...filters, branchId: e.target.value })}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
          >
            <option value="">All Branches</option>
            {orgMeta?.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            value={filters.businessUnitId}
            onChange={(e) => setFilters({ ...filters, businessUnitId: e.target.value })}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
          >
            <option value="">All Business Units</option>
            {orgMeta?.businessUnits.map((bu) => (
              <option key={bu.id} value={bu.id}>
                {bu.name}
              </option>
            ))}
          </select>
          <select
            value={filters.departmentId}
            onChange={(e) => setFilters({ ...filters, departmentId: e.target.value })}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
          >
            <option value="">All Departments</option>
            {orgMeta?.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={filters.projectId}
            onChange={(e) => setFilters({ ...filters, projectId: e.target.value })}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
          >
            <option value="">All Projects</option>
            {data?.projects.list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.project_code}
              </option>
            ))}
          </select>
          <select
            value={filters.customerId}
            onChange={(e) => setFilters({ ...filters, customerId: e.target.value })}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
          >
            <option value="">All Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && !data ? (
        <div className="p-12 text-center text-sm text-slate-500">Loading Omneity ERP metrics...</div>
      ) : data ? (
        <>
          {/* Financial KPIs (Role-guarded) */}
          {data.financialSummary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Total Revenue (Invoiced)"
                value={formatInr(data.financialSummary.totalRevenue)}
                subtitle={`This month: ${formatInr(data.financialSummary.monthlySales)}`}
                icon={<IndianRupee className="h-5 w-5" />}
                accent="sky"
              />
              <KpiCard
                title="Gross / Net Profit"
                value={formatInr(data.financialSummary.netProfit)}
                subtitle={`Gross: ${formatInr(data.financialSummary.grossProfit)} | Exp: ${formatInr(data.financialSummary.totalExpenses)}`}
                icon={<TrendingUp className="h-5 w-5" />}
                accent="emerald"
              />
              <KpiCard
                title="Pending Customer Payments (AR)"
                value={formatInr(data.financialSummary.pendingCustomerPayments)}
                subtitle="Receivables awaiting collection"
                icon={<IndianRupee className="h-5 w-5" />}
                accent="amber"
              />
              <KpiCard
                title="Pending Supplier Payments (AP)"
                value={formatInr(data.financialSummary.pendingSupplierPayments)}
                subtitle="Vendor invoices due"
                icon={<IndianRupee className="h-5 w-5" />}
                accent="rose"
              />
            </div>
          )}

          {/* Operational KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <KpiCard
              title="Active Projects"
              value={`${data.projects.activeCount} / ${data.projects.totalCount}`}
              subtitle={`Avg completion: ${data.projects.avgCompletionPct}% (${data.projects.overBudgetCount} over budget)`}
              icon={<Briefcase className="h-5 w-5" />}
              accent="indigo"
            />
            <KpiCard
              title="Production Output"
              value={`${data.production.actualQty} / ${data.production.plannedQty}`}
              subtitle={`Efficiency: ${data.production.efficiencyPct}% | Rej: ${data.production.rejectedQty}`}
              icon={<Factory className="h-5 w-5" />}
              accent="sky"
            />
            <KpiCard
              title="Inventory Value"
              value={formatInr(data.inventory.totalValue)}
              subtitle={`${data.inventory.lowStockCount} low-stock alerts`}
              icon={<Package className="h-5 w-5" />}
              accent={data.inventory.lowStockCount > 0 ? 'amber' : 'emerald'}
            />
            <KpiCard
              title="Machine Downtime"
              value={`${data.machinery.totalDowntimeHours} hrs`}
              subtitle={`Maint. Spend: ${formatInr(data.machinery.maintenanceCost)}`}
              icon={<Wrench className="h-5 w-5" />}
              accent="rose"
            />
            {data.attendanceSummary ? (
              <KpiCard
                title="Employee Attendance"
                value={`${data.attendanceSummary.attendanceRatePct}%`}
                subtitle={`${data.attendanceSummary.presentCount}/${data.attendanceSummary.totalEmployees} present (${data.attendanceSummary.latestDate || '-'})`}
                icon={<Users className="h-5 w-5" />}
                accent="emerald"
              />
            ) : (
              <KpiCard
                title="Pending Approvals"
                value={String(data.pendingApprovalsCount)}
                subtitle="Workflow items awaiting decision"
                icon={<ClipboardCheck className="h-5 w-5" />}
                accent="amber"
              />
            )}
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {data.businessUnitRevenue.length > 0 && (
              <SectionCard title="Revenue by Business Unit" subtitle="Across Omneity Group verticals">
                <BarChart data={data.businessUnitRevenue.map((b) => ({ label: b.name, value: b.revenue }))} formatValue={formatInr} />
              </SectionCard>
            )}

            <SectionCard title="Department Performance" subtitle="Recorded departmental expenditure">
              <BarChart
                data={data.deptPerformance.map((d) => ({ label: `${d.name} (${d.headcount} staff)`, value: d.expenses }))}
                formatValue={formatInr}
                colorClass="bg-indigo-600"
              />
            </SectionCard>

            <SectionCard title="Machinery Fleet Health" subtitle="Live shop-floor machine status">
              <DonutChart
                segments={data.machinery.statusBreakdown.map((s) => ({
                  label: s.status.toUpperCase(),
                  value: s.count,
                  color: machineColors[s.status] || '#64748b',
                }))}
                centerValue={`${data.machinery.totalDowntimeHours}h`}
                centerLabel="Downtime"
              />
            </SectionCard>
          </div>

          {/* Projects Completion & Low Stock Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <SectionCard
              title="Project Completion & Budget Status"
              actions={
                can(user, 'projects', 'view') && (
                  <button onClick={() => onNavigate('projects')} className="text-xs font-semibold text-sky-600 hover:underline">
                    Open Projects →
                  </button>
                )
              }
            >
              <div className="space-y-3">
                {data.projects.list.map((p) => {
                  const over = p.actual_expenditure > p.approved_budget;
                  return (
                    <div key={p.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {p.project_code} — {p.name}
                        </span>
                        <StatusBadge status={over ? 'overdue' : p.status} />
                      </div>
                      <div className="mt-2 h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div className="h-full bg-sky-600 rounded-full" style={{ width: `${p.completion_pct}%` }} />
                      </div>
                      <div className="mt-1.5 flex justify-between text-[11px] text-slate-600 tabular-nums">
                        <span>Completion: {p.completion_pct}%</span>
                        <span>
                          Spend: {formatInr(p.actual_expenditure)} / Budget: {formatInr(p.approved_budget)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>

            <SectionCard
              title="Low-Stock & Reorder Alerts"
              actions={
                can(user, 'inventory', 'view') && (
                  <button onClick={() => onNavigate('inventory')} className="text-xs font-semibold text-sky-600 hover:underline">
                    Manage Stock →
                  </button>
                )
              }
            >
              {data.inventory.lowStockItems.length === 0 ? (
                <p className="text-xs text-emerald-700">All SKUs are above reorder levels.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.inventory.lowStockItems.map((it) => (
                    <div key={it.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">{it.name}</p>
                          <p className="text-[11px] text-slate-500">SKU: {it.sku}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-xs font-bold text-rose-600">
                          {it.total_qty} {it.unit}
                        </p>
                        <p className="text-[11px] text-slate-500">Reorder at {it.reorder_level}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </>
      ) : null}
    </div>
  );
};
