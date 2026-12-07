import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { createApp, ensureInitialized } from './app.js';

const PORT = Number(process.env.PORT || 4000);
const app = createApp();

const clientDist = path.resolve(import.meta.dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

ensureInitialized()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Omneity ERP Server (Powered by AI7 - Control Intelligence) running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
