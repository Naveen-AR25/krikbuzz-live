import cors from 'cors';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config } from './src/config.js';
import authRoutes from './src/routes/auth.js';
import healthRoutes from './src/routes/health.js';
import matchRoutes from './src/routes/matches.js';
import { startSimulator, stopSimulator } from './src/simulator.js';
import { initStore, saveNow } from './src/store.js';
import { attachWebSocketServer } from './src/ws.js';

/**
 * Mounts all Krikbuzz Live API routes onto an Express app.
 * Shared cleanly between standalone backend/server.js and full-stack hosting.
 */
export function mountKrikbuzzRoutes(app) {
  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server / curl / Postman requests with no Origin header
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (config.allowedOrigins.has(normalized)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: false,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '100kb' }));

  app.use('/api', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchRoutes);

  // Return clean JSON on malformed JSON payloads
  app.use((err, _req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    return next(err);
  });
}

export async function startStandaloneServer() {
  await initStore();

  const app = express();
  app.use(cors({ origin: '*' }));
  mountKrikbuzzRoutes(app);

  // Friendly root response for quick Render health checks
  app.get('/', (_req, res) => {
    res.json({
      service: 'Krikbuzz Live Backend',
      health: '/api/health',
      ws: '/ws?matchId=demo&since=0',
    });
  });

  const server = http.createServer(app);
  attachWebSocketServer(server);
  startSimulator(config.demoMatchId);

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`Krikbuzz Live backend listening on http://localhost:${config.port}`);
    console.log(`WebSocket endpoint ready at ws://localhost:${config.port}/ws?matchId=demo&since=0`);
  });

  const shutdown = () => {
    stopSimulator();
    saveNow();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Run automatically only when invoked directly as `node server.js`
const isDirectRun =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  startStandaloneServer().catch((err) => {
    console.error('[server] Fatal startup error:', err);
    process.exit(1);
  });
}
