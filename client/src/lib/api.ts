import type { AuthUser, PermissionAction } from '../types/erp';

const TOKEN_KEY = 'omneity_erp_token';

export function getStoredToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token: string): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`/api${path}`, { ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    const errObj = data as { error?: string; details?: Array<{ path: string; message: string }> };
    const detailMsg = errObj?.details?.map((d) => `${d.path}: ${d.message}`).join('; ');
    throw new Error(detailMsg ? `${errObj.error}: ${detailMsg}` : errObj?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function can(user: AuthUser | null, module: string, action: PermissionAction = 'view'): boolean {
  if (!user) return false;
  if (user.roleCode === 'super_admin') return true;
  const p = user.permissions[module];
  if (!p) return false;
  return Boolean(p[`can_${action}`]);
}

export function formatInr(amount: number | null | undefined): string {
  const n = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatNumber(val: number | null | undefined): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(val || 0));
}
