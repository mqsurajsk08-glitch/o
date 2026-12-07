import React from 'react';

export interface BarDatum {
  label: string;
  value: number;
  sublabel?: string;
}

export const BarChart: React.FC<{
  data: BarDatum[];
  formatValue?: (v: number) => string;
  colorClass?: string;
}> = ({ data, formatValue = (v) => String(v), colorClass = 'bg-sky-600' }) => {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="space-y-2.5">
      {data.map((d, idx) => {
        const pct = Math.max(2, Math.round((d.value / max) * 100));
        return (
          <div key={idx} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="truncate font-medium text-slate-700 pr-2">{d.label}</span>
              <span className="tabular-nums font-semibold text-slate-900 shrink-0">{formatValue(d.value)}</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-500 ${colorClass}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
      {data.length === 0 && <p className="text-xs text-slate-400">No chart data available.</p>}
    </div>
  );
};

export const DonutChart: React.FC<{
  segments: Array<{ label: string; value: number; color: string }>;
  centerLabel?: string;
  centerValue?: string;
}> = ({ segments, centerLabel, centerValue }) => {
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="12" />
          {total > 0 &&
            segments.map((seg, i) => {
              const frac = seg.value / total;
              const dash = frac * circumference;
              const el = (
                <circle
                  key={i}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="12"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += dash;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {centerValue && <span className="text-base font-bold text-slate-900 tabular-nums">{centerValue}</span>}
          {centerLabel && <span className="text-[10px] text-slate-500 uppercase tracking-wider">{centerLabel}</span>}
        </div>
      </div>
      <div className="flex-1 space-y-1.5 w-full">
        {segments.map((s, i) => (
          <div key={i} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-slate-700">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
            <span className="font-semibold tabular-nums text-slate-900">{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
