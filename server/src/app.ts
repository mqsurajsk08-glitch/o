import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import fs from 'node:fs';
import { isPostgresMode } from './db/connection.js';
import { initializeSchema } from './db/schema.js';
import { seedDemoDatabaseIfEmpty } from './db/seed.js';
import { authRouter } from './routes/auth.js';
import { settingsRouter } from './routes/settings.js';
import { approvalsRouter } from './routes/approvals.js';
import { documentsRouter } from './routes/documents.js';
import { dashboardRouter } from './routes/dashboard.js';
import { crmRouter } from './routes/crm.js';
import { purchaseRouter } from './routes/purchase.js';
import { inventoryRouter } from './routes/inventory.js';
import { productionRouter } from './routes/production.js';
import { projectsRouter } from './routes/projects.js';
import { financeRouter } from './routes/finance.js';
import { hrRouter } from './routes/hr.js';
import { operationsRouter } from './routes/operations.js';
import { aiRouter } from './routes/ai.js';
import { reportsRouter } from './routes/reports.js';

let initPromise: Promise<void> | null = null;

export function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await initializeSchema();
      if (process.env.ERP_ALLOW_DEMO_SEED !== 'false') {
        await seedDemoDatabaseIfEmpty();
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function createApp() {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Omneity ERP API',
      poweredBy: 'AI7 - Control Intelligence',
      databaseBackend: isPostgresMode ? 'supabase-postgresql' : 'sqlite-local',
      timestamp: new Date().toISOString(),
    });
  });

  // Lazy-initialize schema and seed before API routes
  app.use('/api', async (_req, res, next) => {
    try {
      await ensureInitialized();
      next();
    } catch (err) {
      console.error('DB Initialization Error:', err);
      res.status(503).json({
        error: isPostgresMode
          ? 'Database unavailable. Check DATABASE_URL environment variable and Supabase status.'
          : 'Local database initialization failed.',
      });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/approvals', approvalsRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/crm', crmRouter);
  app.use('/api/purchase', purchaseRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/production', productionRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/hr', hrRouter);
  app.use('/api/operations', operationsRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/reports', reportsRouter);

  if (!process.env.NETLIFY) {
    const clientDist = path.resolve(process.cwd(), '../client/dist');
    if (fs.existsSync(clientDist)) {
      app.use(express.static(clientDist));
      app.get(/^(?!\/api).*/, (_req, res) => {
        res.sendFile(path.join(clientDist, 'index.html'));
      });
    }
  }

  return app;
}
