import 'dotenv/config';
import { createApp, ensureInitialized } from './app.js';

const PORT = Number(process.env.PORT || 4000);
const app = createApp();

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
