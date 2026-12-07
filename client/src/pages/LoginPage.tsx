import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, Mail, Sparkles, ArrowRight, AlertCircle } from 'lucide-react';
import { api, setStoredToken } from '../lib/api';
import type { AuthUser } from '../types/erp';

interface DemoAccount {
  email: string;
  full_name: string;
  role_name: string;
  role_code: string;
}

export const LoginPage: React.FC<{ onLogin: (user: AuthUser) => void }> = ({ onLogin }) => {
  const [email, setEmail] = useState('director@omneity-demo.in');
  const [password, setPassword] = useState('Omneity@2026');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [demoOtpHint, setDemoOtpHint] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api<{ accounts: DemoAccount[] }>('/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts || []))
      .catch(() => {});
  }, []);

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{
        mfaRequired?: boolean;
        demoOtpHint?: string;
        token?: string;
        user?: AuthUser & { permissions: Array<{ module: string; can_view: number; can_create: number; can_edit: number; can_approve: number; can_export: number; can_delete: number }> };
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, mfaCode: mfaRequired ? mfaCode : undefined }),
      });

      if (res.mfaRequired) {
        setMfaRequired(true);
        setDemoOtpHint(res.demoOtpHint || null);
        setLoading(false);
        return;
      }

      if (res.token && res.user) {
        setStoredToken(res.token);
        const permMap: AuthUser['permissions'] = {};
        if (Array.isArray(res.user.permissions)) {
          for (const p of res.user.permissions) {
            permMap[p.module] = p;
          }
        }
        onLogin({ ...res.user, permissions: permMap });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-1/2 bg-gradient-to-br from-slate-900 via-slate-950 to-sky-950 p-8 lg:p-14 flex flex-col justify-between text-white border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="inline-flex items-center gap-2.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3.5 py-1 text-xs font-medium text-sky-300">
            <Sparkles className="h-3.5 w-3.5" /> Powered by AI7 — Control Intelligence
          </div>
          <h1 className="mt-6 text-3xl lg:text-4xl font-bold tracking-tight">Omneity ERP</h1>
          <p className="mt-3 text-slate-300 text-sm lg:text-base max-w-lg leading-relaxed">
            Centralised industrial Enterprise Resource Planning platform for Road Safety, Water Treatment (WTP / STP / ETP / RO), Engineering Machinery, SPM &amp; Hydraulics, and Field Services.
          </p>
        </div>

        <div className="mt-8 space-y-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">Demo Environment Notice</p>
            <p className="mt-1 text-xs text-amber-100/90 leading-relaxed">
              Records loaded in this workspace are clearly labeled <strong>[DEMO]</strong> for evaluation only. Click any role below to test Role-Based Access Control (password: <code className="bg-slate-900/70 px-1.5 py-0.5 rounded">Omneity@2026</code>).
            </p>
          </div>

          {demoAccounts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('Omneity@2026');
                    setMfaRequired(false);
                    setError('');
                  }}
                  className={`text-left rounded-lg border px-3 py-2 text-xs transition ${
                    email === acc.email
                      ? 'border-sky-400 bg-sky-500/20 text-white'
                      : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="font-semibold text-white truncate">{acc.role_name}</div>
                  <div className="text-[11px] text-slate-400 truncate">{acc.email}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="mt-8 text-xs text-slate-500">Developed &amp; Powered by AI7 • Control Intelligence</p>
      </div>

      {/* Right Sign-in Form */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 lg:p-14 bg-slate-50">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-slate-900 flex items-center justify-center text-sky-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Sign in to Omneity ERP</h2>
              <p className="text-xs text-slate-500">Enterprise role-authenticated session</p>
            </div>
          </div>

          {error && (
            <div className="mt-5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={submitLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Work Email</label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  placeholder="name@omneity-demo.in"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            {mfaRequired && (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5">
                <label className="block text-xs font-semibold text-sky-900 mb-1">6-Digit MFA Verification Code</label>
                <input
                  type="text"
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="Enter 6-digit OTP"
                  className="w-full rounded-lg border border-sky-300 bg-white px-3 py-2 text-sm tracking-widest focus:border-sky-600 focus:outline-none"
                />
                {demoOtpHint && <p className="mt-1.5 text-[11px] text-sky-800">Demo OTP (dev mode): <strong>{demoOtpHint}</strong></p>}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition"
            >
              {loading ? 'Authenticating...' : mfaRequired ? 'Verify MFA & Sign In' : 'Sign In'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
