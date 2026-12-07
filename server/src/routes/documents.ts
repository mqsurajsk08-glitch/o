import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { db } from '../db/connection.js';
import { logAudit, requireAuth } from '../middleware/auth.js';

const defaultUploadDir = process.env.NETLIFY ? path.join(os.tmpdir(), 'omneity-uploads') : './data/uploads';
const uploadDir = path.resolve(process.cwd(), process.env.ERP_UPLOAD_DIR || defaultUploadDir);
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '');
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
});

export const documentsRouter = Router();
documentsRouter.use(requireAuth);

documentsRouter.get('/', async (req, res) => {
  const cid = req.user!.companyId;
  const module = typeof req.query.module === 'string' ? req.query.module : '';
  const entityId = req.query.entityId ? Number(req.query.entityId) : null;
  const rows =
    module && entityId
      ? await db.all(
          `SELECT d.*, u.full_name AS uploaded_by_name FROM documents d
           LEFT JOIN users u ON u.id = d.uploaded_by
           WHERE d.company_id = ? AND d.module = ? AND d.entity_id = ?
           ORDER BY d.id DESC`,
          cid,
          module,
          entityId
        )
      : await db.all(
          `SELECT d.*, u.full_name AS uploaded_by_name FROM documents d
           LEFT JOIN users u ON u.id = d.uploaded_by
           WHERE d.company_id = ? ORDER BY d.id DESC LIMIT 100`,
          cid
        );
  res.json({ documents: rows });
});

documentsRouter.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }
  const module = String(req.body.module || 'general');
  const entityType = String(req.body.entityType || 'record');
  const entityId = Number(req.body.entityId || 0);
  const cid = req.user!.companyId;

  const result = await db.run(
    `INSERT INTO documents (company_id, module, entity_type, entity_id, file_name, stored_name, mime_type, file_size, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    cid,
    module,
    entityType,
    entityId,
    req.file.originalname,
    req.file.filename,
    req.file.mimetype,
    req.file.size,
    req.user!.id
  );

  await logAudit({
    companyId: cid,
    userId: req.user!.id,
    userEmail: req.user!.email,
    roleCode: req.user!.roleCode,
    module,
    action: 'UPLOAD_DOCUMENT',
    entityType,
    entityId,
    details: { fileName: req.file.originalname, size: req.file.size },
    ipAddress: req.ip,
  });

  res.status(201).json({
    id: result.lastInsertRowid,
    file_name: req.file.originalname,
    file_size: req.file.size,
  });
});

documentsRouter.get('/:id/download', async (req, res) => {
  const id = Number(req.params.id);
  const cid = req.user!.companyId;
  const doc = await db.get<{ stored_name: string; file_name: string }>(
    'SELECT * FROM documents WHERE id = ? AND company_id = ?',
    id,
    cid
  );
  if (!doc) {
    res.status(404).json({ error: 'Document not found' });
    return;
  }
  const filePath = path.join(uploadDir, path.basename(doc.stored_name));
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'File missing on storage' });
    return;
  }
  res.download(filePath, doc.file_name);
});
