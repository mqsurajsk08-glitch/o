import type { Response } from 'express';
import { ZodError } from 'zod';
import { db, type DbClient } from '../db/connection.js';

export function handleZodError(res: Response, err: unknown): boolean {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    });
    return true;
  }
  return false;
}

export async function nextDocNo(table: string, column: string, prefix: string, companyId: number, client: DbClient = db): Promise<string> {
  const year = new Date().getFullYear();
  const fullPrefix = `${prefix}-${year}-`;
  const row = await client.get<{ code: string }>(
    `SELECT ${column} AS code FROM ${table}
     WHERE company_id = ? AND ${column} LIKE ?
     ORDER BY id DESC LIMIT 1`,
    companyId,
    `${fullPrefix}%`
  );

  let seq = 1;
  if (row?.code) {
    const tail = row.code.slice(fullPrefix.length);
    const parsed = parseInt(tail, 10);
    if (!Number.isNaN(parsed)) seq = parsed + 1;
  }
  return `${fullPrefix}${String(seq).padStart(3, '0')}`;
}

export async function createApprovalRequest(
  params: {
    companyId: number;
    module: string;
    entityType: string;
    entityId: number;
    entityRef: string;
    title: string;
    amount?: number;
    requesterId: number;
  },
  client: DbClient = db
): Promise<number> {
  const res = await client.run(
    `INSERT INTO approvals (company_id, module, entity_type, entity_id, entity_ref, title, amount, requester_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    params.companyId,
    params.module,
    params.entityType,
    params.entityId,
    params.entityRef,
    params.title,
    params.amount ?? 0,
    params.requesterId
  );
  return res.lastInsertRowid;
}

export async function dispatchNotification(
  params: {
    companyId: number;
    userId?: number | null;
    title: string;
    message: string;
    linkModule?: string;
    channels?: Array<'in_app' | 'email' | 'whatsapp'>;
  },
  client: DbClient = db
): Promise<void> {
  const channels = params.channels ?? ['in_app'];
  for (const ch of channels) {
    let deliveryStatus = 'delivered';
    if (ch === 'email' && !process.env.ERP_EMAIL_WEBHOOK_URL) {
      deliveryStatus = 'queued_unconfigured';
    }
    if (ch === 'whatsapp' && !process.env.ERP_WHATSAPP_WEBHOOK_URL) {
      deliveryStatus = 'queued_unconfigured';
    }
    await client.run(
      `INSERT INTO notifications (company_id, user_id, channel, title, message, link_module, delivery_status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      params.companyId,
      params.userId ?? null,
      ch,
      params.title,
      params.message,
      params.linkModule ?? null,
      deliveryStatus
    );
  }
}
