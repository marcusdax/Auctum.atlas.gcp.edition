/**
 * RoofPro CRM — Backend Server
 *
 * Transforms Atlas Helios storm intelligence into RoofPro CRM:
 * - Retains NOAA weather/storm tracking (maps, alerts, forecasts)
 * - Adds CRM: leads, jobs, estimates, calendar, job feed, documents, reporting
 * - WebSocket for real-time job feed & notifications
 * - Redis for sessions, caching, and pub/sub
 * - Prisma + PostgreSQL for all data
 */

// Load .env before any module reads process.env (ES imports are evaluated first).
import 'dotenv/config';
import { createServer } from 'http';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { Server as SocketIOServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import winston from 'winston';
import { prisma, ensurePrismaReady } from './prisma';
import { seedDemo } from './scripts/seedDemo';
import jwt from 'jsonwebtoken';

import v1Router from './routes/index';
import { JWT_SECRET } from './config/secrets';
import { originChecker } from './config/origins';
import { SERVABLE_UPLOAD_EXTENSIONS } from './middleware/upload';
import { authMiddleware, AuthRequest } from './middleware/auth';
import { compressionMiddleware } from './middleware/compression';
import fs from 'fs';
import { fileURLToPath } from 'url';

// Configure environment
dotenv.config();

// Logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      ),
    }),
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/combined.log' }),
  ],
});

// Ensure logs directory exists
if (!fs.existsSync('logs')) {
  fs.mkdirSync('logs');
}

const app = express();
// Trust X-Forwarded-For only from private-network proxies (the bundled nginx), so
// per-IP rate limits on public routes see the visitor, not the proxy, and a
// client talking to the API directly cannot spoof its address.
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const server = createServer(app);

// ─── Socket.IO ───────────────────────────────────────────
const envOrigins = (
  process.env.FRONTEND_URL ||
  'http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3003,http://localhost:3004'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const allowedOrigins = Array.from(
  new Set([
    ...envOrigins,
    'https://auctum-atlas.com',
    'https://www.auctum-atlas.com',
  ])
);
const allowTunnelCors = process.env.ALLOW_TUNNEL_CORS === 'true';
const AISTUDIO_HOST = /^ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i;
const PRODUCTION_HOST = /^(www\.)?auctum-atlas\.com$/i;
const baseOriginChecker = originChecker(allowedOrigins, allowTunnelCors);
const corsOriginOption: cors.CorsOptions['origin'] = (origin, callback) => {
  if (origin) {
    try {
      const u = new URL(origin);
      if (
        u.protocol === 'https:' &&
        (AISTUDIO_HOST.test(u.hostname) || PRODUCTION_HOST.test(u.hostname))
      ) {
        return callback(null, true);
      }
    } catch {
      // fall through
    }
  }
  return baseOriginChecker(origin, callback);
};

const io = new SocketIOServer(server, {
  cors: {
    origin: corsOriginOption,
    credentials: true,
  },
});

// Try to use Redis adapter, fall back to in-memory
async function setupSocketAdapter() {
  try {
    const { getRedis } = await import('./config/redis');
    const redis = getRedis();
    if (redis) {
      // Use a dedicated subscriber connection so the shared cache client never
      // enters subscriber mode. ioredis forbids regular commands (get/setex/del)
      // on a subscribed connection, and cacheGet/cacheSet/cacheDel reuse this
      // same client via the redis config module.
      const RedisCtor = (await import('ioredis')).default;
      // Dedicated pub/sub connection. `maxRetriesPerRequest: null` + an explicit
      // error listener keep an unreachable Redis from crashing the API process;
      // Socket.IO simply keeps retrying while the in-memory state serves traffic.
      const subRedis = new RedisCtor(process.env.REDIS_URL || 'redis://localhost:6379', {
        maxRetriesPerRequest: null,
        enableReadyCheck: true,
      });
      subRedis.on('error', (err: Error) => {
        logger.warn('Redis subscriber error (Socket.IO will retry)', { error: err.message });
      });
      io.adapter(createAdapter(redis, subRedis));
      logger.info('Socket.IO using Redis adapter');
    } else {
      logger.info('Socket.IO using in-memory adapter (no Redis)');
    }
  } catch (err) {
    logger.warn('Redis adapter unavailable, using in-memory', {
      error: (err as Error).message,
    });
  }
}

setupSocketAdapter();

// ─── Middleware ──────────────────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: false,
    frameguard: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin: corsOriginOption,
    credentials: true,
  })
);
app.use(compressionMiddleware);
app.use(morgan('combined', { stream: { write: (msg) => logger.info(msg.trim()) } }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve uploaded files (documents, attachments, logos, estimate PDFs, etc.)
const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
// Serve only known document/media extensions, never sniffed: an uploaded file must
// not be able to run as HTML or SVG script on the app's own origin.
app.use('/uploads', (req, res, next) => {
  let decoded: string;
  try {
    decoded = decodeURIComponent(req.path);
  } catch {
    return res.status(400).json({ error: 'Bad file path', code: 'BAD_PATH' });
  }
  const ext = path.extname(decoded).toLowerCase();
  if (!SERVABLE_UPLOAD_EXTENSIONS.has(ext)) {
    return res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.use('/uploads', express.static(uploadDir, { dotfiles: 'deny', index: false }));

// Request logging
app.use((req, _res, next) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  next();
});

// ─── Socket.IO Connection Handler ───────────────────────
io.on('connection', (socket) => {
  logger.info('Client connected', { socketId: socket.id });

  // Authenticate socket via JWT
  const token = socket.handshake.auth?.token;
  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET) as {
        userId: string;
        companyId: string;
      };
      socket.data.userId = payload.userId;
      socket.data.companyId = payload.companyId;

      // Join company room for company-wide broadcasts
      socket.join(`company:${payload.companyId}`);

      // Join per-user room so direct notifications reach this client
      // (route handlers emit `notification.new` to `user:${userId}`)
      socket.join(`user:${payload.userId}`);
    } catch (err) {
      logger.warn('Socket auth failed', { error: (err as Error).message });
    }
  }

  // Join job-specific rooms
  socket.on('join:job', (jobId: string) => {
    socket.join(`job:${jobId}`);
  });

  socket.on('leave:job', (jobId: string) => {
    socket.leave(`job:${jobId}`);
  });

  // Join AUCTUM Space rooms for live streaming, WebRTC signaling & live tape chat
  socket.on('join:space', (spaceId: string) => {
    if (typeof spaceId === 'string' && spaceId) socket.join(`space:${spaceId}`);
  });

  socket.on('leave:space', (spaceId: string) => {
    if (typeof spaceId === 'string' && spaceId) socket.leave(`space:${spaceId}`);
  });

  socket.on('field:live:signal', (msg: { spaceId?: string; sessionId?: string; kind?: string; payload?: unknown }) => {
    if (!socket.data.companyId) return;
    const targetRoom = msg?.spaceId ? `space:${msg.spaceId}` : `company:${socket.data.companyId}`;
    socket.to(targetRoom).emit('field:live:signal', {
      ...msg,
      fromSocketId: socket.id,
      fromUserId: socket.data.userId,
    });
  });

  socket.on('field:live:chat', (msg: { spaceId?: string; sessionId?: string; body?: string; authorName?: string }) => {
    if (!socket.data.companyId || !msg?.body) return;
    const payload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sessionId: msg.sessionId,
      spaceId: msg.spaceId,
      body: String(msg.body).slice(0, 500),
      authorName: typeof msg.authorName === 'string' ? msg.authorName.slice(0, 60) : 'Field Operator',
      at: new Date().toISOString(),
    };
    const targetRoom = msg.spaceId ? `space:${msg.spaceId}` : `company:${socket.data.companyId}`;
    io.to(targetRoom).emit('field:live:chat', payload);
  });

  // Heartbeat pong for client RTT measurement
  socket.on('ping', (ts: unknown) => {
    socket.emit('pong', ts);
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    logger.info('Client disconnected', { socketId: socket.id });
  });
});

// Make io available to route handlers (set before route handlers run)
app.set('io', io);

// ─── Web-vitals ingest (sendBeacon, unauthenticated, best-effort) ─────
app.post('/api/analytics/vitals', (req, res) => {
  const metric = req.body && typeof req.body === 'object' ? req.body : {};
  const name = typeof metric.name === 'string' ? metric.name.slice(0, 16) : 'unknown';
  const value = Number(metric.value);
  if (Number.isFinite(value) && Number.isFinite(Number(metric.timestamp))) {
    logger.debug('web-vital', {
      name,
      value: Math.round(value * 100) / 100,
      rating: typeof metric.rating === 'string' ? metric.rating.slice(0, 16) : undefined,
      navigationType: typeof metric.navigationType === 'string' ? metric.navigationType.slice(0, 24) : undefined,
      url: typeof metric.url === 'string' ? metric.url.slice(0, 300) : undefined,
    });
  }
  res.status(204).end();
});

// ─── API Routes ──────────────────────────────────────────
app.use('/api/v1', v1Router);

// ─── Error Handling ──────────────────────────────────────
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // Body-parser errors happen before any router: answer with a client error, not a 500.
  const parserError = err as Error & { type?: string; status?: number; statusCode?: number };
  if (parserError.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Invalid JSON body',
      code: 'INVALID_JSON',
      timestamp: new Date().toISOString(),
    });
  }
  if (parserError.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'Request body too large',
      code: 'PAYLOAD_TOO_LARGE',
      timestamp: new Date().toISOString(),
    });
  }

  logger.error('Unhandled error', {
    error: err.message,
    stack: err.stack,
  });

  res.status(500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    timestamp: new Date().toISOString(),
  });
});

// ─── API 404 handler ─────────────────────────────────────
app.use('/api', (_req, res) => {
  res.status(404).json({
    error: 'Endpoint not found',
    timestamp: new Date().toISOString(),
  });
});

// ─── Frontend SPA static serving ─────────────────────────
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const frontendDistCandidates = [
  path.resolve(process.cwd(), '../frontend/dist'),
  path.resolve(currentDir, '../../frontend/dist'),
  path.resolve(process.cwd(), 'frontend/dist'),
];
const frontendDist = frontendDistCandidates.find((dir) =>
  fs.existsSync(path.join(dir, 'index.html'))
);

if (frontendDist) {
  app.get('/sw.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(frontendDist, 'sw.js'));
  });
  app.use(express.static(frontendDist, { index: false }));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
} else {
  app.use((_req, res) => {
    res.status(404).json({
      error: 'Endpoint not found',
      timestamp: new Date().toISOString(),
    });
  });
}

// ─── Start Server ────────────────────────────────────────
async function startServer() {
  const mocked = await ensurePrismaReady();
  try {
    const userCount = mocked ? 0 : await prisma.user.count();
    if (mocked || userCount === 0) {
      const seeded = await seedDemo();
      logger.info(mocked ? '[AI Studio] Seeded in-memory demo dataset' : '[Cloud SQL] Seeded initial PostgreSQL demo dataset', seeded);
    }
  } catch (err) {
    logger.warn('Demo seed skipped or failed', { error: (err as Error).message });
  }

  server.listen(PORT, HOST, () => {
    logger.info(`🚀 RoofPro CRM API Server running on http://${HOST}:${PORT}`);
    logger.info(`📊 Health check: http://localhost:${PORT}/api/v1/health`);
    if (frontendDist) {
      logger.info(`🖥️  Serving frontend SPA from ${frontendDist}`);
    }
  });
}

startServer();

export { app, io, server };
export default server;
