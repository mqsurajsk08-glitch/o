import { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db/connection.js';
import { logAudit, requireAuth, requirePermission } from '../middleware/auth.js';
import { dispatchNotification, handleZodError } from '../utils/helpers.js';

export const approvalsRouter = Router();
approvalsRouter.use(requireAuth);

approvalsRouter.get('/', requirePermission('approvals', 'view'), async (req, res) => {
  const cid = req.user!.companyId;
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const rows =
    status === 'all'
      ? await db.all(
          `SELECT a.*, req_u.full_name AS requester_name, app_u.full_name AS approver_name
           FROM approvals a
           LEFT JOIN users req_u ON req_u.id = a.requester_id
           LEFT JOIN users app_u ON app_u.id = a.approver_id
           WHERE a.company_id = ?
           ORDER BY CASE WHEN a.status = 'pending' THEN 0 ELSE 1 END, a.id DESC`,
          cid
        )
      : await db.all(
          `SELECT a.*, req_u.full_name AS requester_name, app_u.full_name AS approver_name
           FROM approvals a
           LEFT JOIN users req_u ON req_u.id = a.requester_id
           LEFT JOIN users app_u ON app_u.id = a.approver_id
           WHERE a.company_id = ? AND a.status = ?
           ORDER BY a.id DESC`,
          cid,
          status
        );
  res.json({ approvals: rows });
});

approvalsRouter.post('/:id/decision', requirePermission('approvals', 'approve'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const cid = req.user!.companyId;
    const { decision, comments } = z
      .object({
        decision: z.enum(['approved', 'rejected']),
        comments: z.string().optional(),
      })
      .parse(req.body);

    const approval = await db.get<{
      id: number;
      module: string;
      entity_type: string;
      entity_id: number;
      entity_ref: string;
      title: string;
      requester_id: number;
      status: string;
    }>('SELECT * FROM approvals WHERE id = ? AND company_id = ?', id, cid);

    if (!approval) {
      res.status(404).json({ error: 'Approval record not found' });
      return;
    }
    if (approval.status !== 'pending') {
      res.status(400).json({ error: `Request is already ${approval.status}` });
      return;
    }

    await runInTransaction(async (tx) => {
      await tx.run(
        `UPDATE approvals
         SET status = ?, approver_id = ?, comments = ?, action_at = CURRENT_TIMESTAMP
         WHERE id = ? AND company_id = ?`,
        decision,
        req.user!.id,
        comments ?? '',
        id,
        cid
      );

      const newStatus = decision === 'approved' ? 'approved' : 'rejected';
      switch (approval.entity_type) {
        case 'purchase_requisition':
          await tx.run(
            'UPDATE purchase_requisitions SET approval_status = ?, status = ? WHERE id = ? AND company_id = ?',
            newStatus,
            decision === 'approved' ? 'approved' : 'rejected',
            approval.entity_id,
            cid
          );
          break;
        case 'purchase_order':
          await tx.run(
            'UPDATE purchase_orders SET approval_status = ?, status = ? WHERE id = ? AND company_id = ?',
            newStatus,
            decision === 'approved' ? 'issued' : 'cancelled',
            approval.entity_id,
            cid
          );
          break;
        case 'quotation':
          await tx.run(
            `UPDATE quotations SET approval_status = ?, status = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND company_id = ?`,
            newStatus,
            decision === 'approved' ? 'sent' : 'rejected',
            req.user!.id,
            approval.entity_id,
            cid
          );
          break;
        case 'sales_order':
          await tx.run(
            'UPDATE sales_orders SET approval_status = ?, status = ? WHERE id = ? AND company_id = ?',
            newStatus,
            decision === 'approved' ? 'confirmed' : 'cancelled',
            approval.entity_id,
            cid
          );
          break;
        case 'expense':
          await tx.run(
            'UPDATE expenses SET approval_status = ?, status = ? WHERE id = ? AND company_id = ?',
            newStatus,
            decision === 'approved' ? 'approved' : 'rejected',
            approval.entity_id,
            cid
          );
          break;
        case 'leave_request':
          await tx.run(
            'UPDATE leave_requests SET approval_status = ?, status = ?, approved_by = ? WHERE id = ? AND company_id = ?',
            newStatus,
            decision === 'approved' ? 'approved' : 'rejected',
            req.user!.id,
            approval.entity_id,
            cid
          );
          break;
        case 'project_budget':
          await tx.run(
            'UPDATE projects SET budget_approval_status = ? WHERE id = ? AND company_id = ?',
            newStatus,
            approval.entity_id,
            cid
          );
          break;
        default:
          break;
      }

      await dispatchNotification(
        {
          companyId: cid,
          userId: approval.requester_id,
          title: `${approval.entity_ref} ${decision.toUpperCase()}`,
          message: `${req.user!.fullName} ${decision} ${approval.title}${comments ? ` — "${comments}"` : ''}`,
          linkModule: approval.module,
          channels: ['in_app', 'email'],
        },
        tx
      );
    });

    await logAudit({
      companyId: cid,
      userId: req.user!.id,
      userEmail: req.user!.email,
      roleCode: req.user!.roleCode,
      module: 'approvals',
      action: `APPROVAL_${decision.toUpperCase()}`,
      entityType: approval.entity_type,
      entityId: approval.entity_id,
      details: { ref: approval.entity_ref, comments },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status: decision });
  } catch (err) {
    if (handleZodError(res, err)) return;
    console.error(err);
    res.status(500).json({ error: 'Approval decision failed' });
  }
});

approvalsRouter.get('/notifications', async (req, res) => {
  const cid = req.user!.companyId;
  const rows = await db.all(
    `SELECT * FROM notifications
     WHERE company_id = ? AND (user_id IS NULL OR user_id = ?) AND channel = 'in_app'
     ORDER BY id DESC LIMIT 40`,
    cid,
    req.user!.id
  );
  res.json({ notifications: rows });
});

approvalsRouter.post('/notifications/read-all', async (req, res) => {
  const cid = req.user!.companyId;
  await db.run('UPDATE notifications SET is_read = 1 WHERE company_id = ? AND (user_id IS NULL OR user_id = ?)', cid, req.user!.id);
  res.json({ ok: true });
});
