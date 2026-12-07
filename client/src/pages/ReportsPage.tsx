import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { api, can, downloadFile } from '../lib/api';
import type { AuthUser } from '../types/erp';
import { SectionCard } from '../components/UiKit';

export const ReportsPage: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [catalog, setCatalog] = useState<Array<{ key: string; title: string; requiredModule: string }>>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [reportData, setReportData] = useState<{ title: string; columns: Array<{ header: string; key: string }>; rows: Array<Record<string, unknown>> } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api<{ reports: Array<{ key: string; title: string; requiredModule: string }> }>('/reports/catalog').then((res) => {
      setCatalog(res.reports);
      if (res.reports.length > 0) setSelectedKey(res.reports[0].key);
    });
  }, []);

  useEffect(() => {
    if (!selectedKey) return;
    setLoading(true);
    api<{ title: string; columns: Array<{ header: string; key: string }>; rows: Array<Record<string, unknown>> }>(`/reports/${selectedKey}`)
      .then((res) => setReportData(res))
      .finally(() => setLoading(false));
  }, [selectedKey]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
      <div className="lg:col-span-1 space-y-1.5">
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 px-2 pb-2">Authorized Reports ({catalog.length})</p>
          <div className="space-y-1">
            {catalog.map((r) => (
              <button
                key={r.key}
                onClick={() => setSelectedKey(r.key)}
                className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                  selectedKey === r.key ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {r.title}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="lg:col-span-3">
        <SectionCard
          title={reportData?.title || 'Select a Report'}
          subtitle="Live database query with PDF & Excel export"
          actions={
            selectedKey && can(user, 'reports', 'export') ? (
              <>
                <button
                  onClick={() => downloadFile(`/reports/${selectedKey}/export?format=xlsx`, `omneity-${selectedKey}.xlsx`)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Download Excel (.xlsx)
                </button>
                <button
                  onClick={() => downloadFile(`/reports/${selectedKey}/export?format=pdf`, `omneity-${selectedKey}.pdf`)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <FileText className="h-3.5 w-3.5" /> Download PDF (.pdf)
                </button>
              </>
            ) : null
          }
        >
          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">Generating report...</div>
          ) : reportData ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    {reportData.columns.map((c) => (
                      <th key={c.key} className="py-2.5 pr-4 whitespace-nowrap">{c.header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportData.rows.map((row, idx) => (
                    <tr key={idx}>
                      {reportData.columns.map((c) => (
                        <td key={c.key} className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                          {row[c.key] !== null && row[c.key] !== undefined ? String(row[c.key]) : '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {reportData.rows.length === 0 && <p className="py-6 text-center text-xs text-slate-400">No rows matched.</p>}
            </div>
          ) : null}
        </SectionCard>
      </div>
    </div>
  );
};
