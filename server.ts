import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { mountKrikbuzzRoutes } from './backend/server.js';
import { config } from './backend/src/config.js';
import { startSimulator, stopSimulator } from './backend/src/simulator.js';
import { initStore, saveNow } from './backend/src/store.js';
import { attachWebSocketServer } from './backend/src/ws.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  await initStore();

  const app = express();
  app.set('trust proxy', 1);

  // Mount all Krikbuzz Live backend REST API routes (/api/*)
  mountKrikbuzzRoutes(app);

  const httpServer = http.createServer(app);

  // Attach native WebSocket server at /ws?matchId=<id>&since=<seq>
  attachWebSocketServer(httpServer);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Start always-live ball simulator for demo match
  startSimulator(config.demoMatchId);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Krikbuzz Live full-stack server running on http://localhost:${PORT}`);
    console.log(`Live WebSocket stream at ws://localhost:${PORT}/ws?matchId=demo&since=0`);
  });

  const shutdown = () => {
    stopSimulator();
    saveNow();
    httpServer.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[server.ts] Failed to start Krikbuzz Live:', err);
  process.exit(1);
});
