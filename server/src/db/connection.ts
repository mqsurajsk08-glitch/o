import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Pool, type PoolClient } from 'pg';

export interface RunResult {
  lastInsertRowid: number;
  changes: number;
}

export interface DbClient {
  isPostgres: boolean;
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
}

const pgUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '';
export const isPostgresMode = Boolean(pgUrl.trim());

const OMNEITY_TABLES = new Set([
  'companies',
  'branches',
  'business_units',
  'departments',
  'roles',
  'role_permissions',
  'users',
  'user_sessions',
  'audit_logs',
  'warehouses',
  'items',
  'inventory_stock',
  'stock_movements',
  'customers',
  'leads',
  'enquiries',
  'customer_communications',
  'quotations',
  'quotation_items',
  'sales_orders',
  'sales_order_items',
  'vendors',
  'purchase_requisitions',
  'purchase_requisition_items',
  'vendor_quotes',
  'purchase_orders',
  'purchase_order_items',
  'goods_received_notes',
  'grn_items',
  'machines',
  'maintenance_logs',
  'boms',
  'bom_components',
  'work_orders',
  'projects',
  'project_milestones',
  'project_tasks',
  'project_expenses',
  'project_contractors',
  'site_progress_reports',
  'bank_accounts',
  'invoices',
  'payments',
  'expenses',
  'employees',
  'attendance',
  'leave_requests',
  'payroll_runs',
  'quality_inspections',
  'service_tickets',
  'approvals',
  'notifications',
  'documents',
]);

/**
 * Translates positional `?` placeholders and qualifies Omneity ERP tables with `omneity_erp.`
 * outside single-quoted SQL string literals so it coexists safely on shared Supabase instances.
 */
function normalizePgSql(sql: string): string {
  const replacedDates = sql
    .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/date\('now'\)/gi, 'CURRENT_DATE');

  let out = '';
  let paramIdx = 1;
  let i = 0;
  let inSingle = false;

  while (i < replacedDates.length) {
    const ch = replacedDates[i];
    if (ch === "'") {
      if (inSingle && replacedDates[i + 1] === "'") {
        out += "''";
        i += 2;
        continue;
      }
      inSingle = !inSingle;
      out += ch;
      i++;
    } else if (!inSingle && ch === '?') {
      out += `$${paramIdx++}`;
      i++;
    } else if (!inSingle && /[a-zA-Z_]/.test(ch)) {
      let end = i + 1;
      while (end < replacedDates.length && /[a-zA-Z0-9_]/.test(replacedDates[end])) end++;
      const word = replacedDates.slice(i, end);
      const prevChar = i > 0 ? replacedDates[i - 1] : '';
      if (prevChar !== '.' && OMNEITY_TABLES.has(word.toLowerCase())) {
        out += `omneity_erp.${word}`;
      } else {
        out += word;
      }
      i = end;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function makePgClient(executor: Pool | PoolClient): DbClient {
  return {
    isPostgres: true,
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      const res = await executor.query(normalizePgSql(sql), params);
      return res.rows[0] as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      const res = await executor.query(normalizePgSql(sql), params);
      return res.rows as T[];
    },
    async run(sql: string, ...params: unknown[]): Promise<RunResult> {
      let pgSql = normalizePgSql(sql).trim();
      const isInsert = /^insert\s+into\s+/i.test(pgSql);
      if (isInsert && !/\breturning\b/i.test(pgSql)) {
        pgSql = `${pgSql} RETURNING id`;
      }
      const res = await executor.query(pgSql, params);
      const id = res.rows?.[0]?.id !== undefined ? Number(res.rows[0].id) : 0;
      return { lastInsertRowid: id, changes: res.rowCount ?? 0 };
    },
    async exec(sql: string): Promise<void> {
      await executor.query(sql);
    },
  };
}

let sqliteInstance: DatabaseSync | null = null;
let pgPool: Pool | null = null;
let activeDb: DbClient;

if (isPostgresMode) {
  pgPool = new Pool({
    connectionString: pgUrl,
    max: 3,
    idleTimeoutMillis: 25000,
    connectionTimeoutMillis: 10000,
    ssl: pgUrl.includes('localhost') || pgUrl.includes('127.0.0.1') ? undefined : { rejectUnauthorized: false },
  });
  activeDb = makePgClient(pgPool);
} else {
  const defaultDbPath = process.env.NETLIFY ? path.join(os.tmpdir(), 'omneity_erp.db') : './data/omneity_erp.db';
  const dbPath = path.resolve(process.cwd(), process.env.ERP_DB_PATH || defaultDbPath);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  sqliteInstance = new DatabaseSync(dbPath);
  sqliteInstance.exec('PRAGMA foreign_keys = ON;');
  sqliteInstance.exec('PRAGMA journal_mode = WAL;');
  sqliteInstance.exec('PRAGMA busy_timeout = 5000;');

  const sqlite = sqliteInstance;
  activeDb = {
    isPostgres: false,
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      return sqlite.prepare(sql).get(...(params as any[])) as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      return sqlite.prepare(sql).all(...(params as any[])) as T[];
    },
    async run(sql: string, ...params: unknown[]): Promise<RunResult> {
      const info = sqlite.prepare(sql).run(...(params as any[]));
      return {
        lastInsertRowid: Number(info.lastInsertRowid || 0),
        changes: Number(info.changes || 0),
      };
    },
    async exec(sql: string): Promise<void> {
      sqlite.exec(sql);
    },
  };
}

export const db = activeDb;

export async function runInTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(makePgClient(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  sqliteInstance!.exec('BEGIN IMMEDIATE;');
  try {
    const result = await fn(activeDb);
    sqliteInstance!.exec('COMMIT;');
    return result;
  } catch (err) {
    sqliteInstance!.exec('ROLLBACK;');
    throw err;
  }
}

export async function closeDb(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
  }
  if (sqliteInstance) {
    sqliteInstance.close();
  }
}
