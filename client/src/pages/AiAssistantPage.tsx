import React, { useEffect, useState } from 'react';
import { Sparkles, Send, ShieldCheck, AlertTriangle, Database, Cpu } from 'lucide-react';
import { api } from '../lib/api';
import { SectionCard } from '../components/UiKit';

const SAMPLE_PROMPTS = [
  'What is our total sales this month?',
  'Which projects are exceeding their budgets?',
  'Which products are running low in stock?',
  'Which customers have pending payments?',
  'What is the production efficiency this week?',
  'Which machines have frequent breakdowns?',
  'Which department has the highest expenses?',
  'What is the current project completion status?',
  'Which purchase orders are awaiting approval?',
];

export const AiAssistantPage: React.FC = () => {
  const [insights, setInsights] = useState<any[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<Array<{ question: string; response: any }>>([]);

  useEffect(() => {
    api<{ insights: any[]; disclaimer: string }>('/ai/insights')
      .then((res) => {
        setInsights(res.insights);
        setDisclaimer(res.disclaimer);
      })
      .catch(() => {});
  }, []);

  const askAi = async (qText: string) => {
    if (!qText.trim()) return;
    setLoading(true);
    try {
      const res = await api<any>('/ai/query', {
        method: 'POST',
        body: JSON.stringify({ question: qText }),
      });
      setHistory((prev) => [{ question: qText, response: res }, ...prev]);
      setQuestion('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* AI7 Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-sky-950 p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-3 py-1 text-[11px] font-semibold text-sky-300">
              <Sparkles className="h-3.5 w-3.5" /> AI7 — Control Intelligence
            </div>
            <h2 className="mt-2 text-xl font-bold">Enterprise Natural-Language ERP Assistant</h2>
            <p className="mt-1 text-xs text-slate-300 max-w-2xl">
              {disclaimer || 'Queries only your role-authorized ERP tables. Verified operational records and AI-generated forecasts are strictly separated.'}
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-xs text-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> Role-Based Data Filtering Active
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAi(question);
          }}
          className="mt-5 flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask AI7 about sales, budgets, stock alerts, production efficiency, breakdowns, or pending approvals..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:border-sky-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> {loading ? 'Analyzing...' : 'Ask AI7'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SAMPLE_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => askAi(p)}
              className="rounded-lg border border-slate-700 bg-slate-800/60 px-2.5 py-1 text-[11px] text-slate-300 hover:border-sky-500 hover:text-white transition"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Responses */}
      {history.map((item, idx) => (
        <div key={idx} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="text-sm font-bold text-slate-900">Q: {item.question}</div>
          <p className="text-sm text-slate-700 leading-relaxed">{item.response.answer}</p>

          {item.response.blockedModules?.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              Restricted Modules Blocked by RBAC: <strong>{item.response.blockedModules.join(', ')}</strong>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Verified ERP Facts */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 mb-2">
                <Database className="h-4 w-4" /> Verified ERP Records (Live SQL)
              </div>
              {item.response.verifiedFacts?.length > 0 ? (
                <div className="space-y-2">
                  {item.response.verifiedFacts.map((f: any, i: number) => (
                    <div key={i} className="rounded-lg bg-white border border-emerald-100 px-3 py-2 text-xs">
                      <div className="flex justify-between font-semibold text-slate-900">
                        <span>{f.label}</span>
                        <span className="tabular-nums">{f.value}</span>
                      </div>
                      <div className="text-[10px] text-emerald-700">{f.source}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No verified metrics returned for this query.</p>
              )}
            </div>

            {/* AI7 Advisory Forecasts & Recommendations */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900 mb-2">
                <Cpu className="h-4 w-4" /> AI7 Recommendations &amp; Forecasts (Advisory)
              </div>
              {item.response.aiRecommendations?.length > 0 ? (
                <div className="space-y-2">
                  {item.response.aiRecommendations.map((rec: any, i: number) => (
                    <div key={i} className="rounded-lg bg-white border border-indigo-100 px-3 py-2 text-xs text-slate-800">
                      <span className="inline-block rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-800 mr-2">
                        AI {rec.type}
                      </span>
                      {rec.text}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No advisory recommendations triggered.</p>
              )}
            </div>
          </div>
        </div>
      ))}

      {/* Automated Management Insights */}
      <SectionCard title="Automated AI7 Control Intelligence Insights" subtitle="Real-time anomalies, demand forecasts and predictive alerts">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {insights.map((ins, idx) => (
            <div
              key={idx}
              className={`rounded-xl border p-4 text-xs ${
                ins.severity === 'critical'
                  ? 'border-rose-200 bg-rose-50/70'
                  : ins.severity === 'warning'
                    ? 'border-amber-200 bg-amber-50/70'
                    : 'border-sky-200 bg-sky-50/70'
              }`}
            >
              <div className="flex items-center justify-between font-bold text-slate-900">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> {ins.category}
                </span>
                <span className="rounded bg-white/80 px-2 py-0.5 text-[10px] uppercase">AI Advisory</span>
              </div>
              <p className="mt-1.5 font-semibold text-slate-900">{ins.title}</p>
              <p className="mt-1 text-slate-700">{ins.detail}</p>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
};
