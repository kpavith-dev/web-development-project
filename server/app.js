import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { apiLimiter } from './middleware/rateLimitMiddleware.js';
import { requestLogger, logger } from './utils/logger.js';
import { corsOrigin } from './utils/cors.js';
import { securityHeaders } from './utils/securityHeaders.js';
import { createApiDocsRouter, isApiDocsEnabled } from './docs/apiDocs.js';
import { LOCAL_UPLOAD_ROOT } from './services/storage/index.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import areaRoutes from './routes/areaRoutes.js';
import slotRoutes from './routes/slotRoutes.js';
import reservationRoutes from './routes/reservationRoutes.js';
import securityRoutes from './routes/securityRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import vehicleRoutes from './routes/vehicleRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import feedbackRoutes from './routes/feedbackRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import { transactionSupportStatus } from './utils/mongoTransactions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.join(__dirname, '..', 'client', 'dist');

// Every API router and the path it is mounted under.
export const apiRoutes = [
  ['/api/auth', authRoutes],
  ['/api/users', userRoutes],
  ['/api/areas', areaRoutes],
  ['/api/slots', slotRoutes],
  ['/api/reservations', reservationRoutes],
  ['/api/security', securityRoutes],
  ['/api/dashboard', dashboardRoutes],
  ['/api/vehicles', vehicleRoutes],
  ['/api/reports', reportRoutes],
  ['/api/feedback', feedbackRoutes],
  ['/api/notifications', notificationRoutes]
];

const healthCheck = (_req, res) => res.json({
  success: true,
  service: 'smart-campus-parking-server',
  database: mongoose.connection.readyState === 1 ? 'connected' : 'unavailable',
  // Bookings and check-in/check-out need MongoDB transactions (a replica set); see server.js.
  transactions: transactionSupportStatus()
});

const apiIndex = (_req, res) => res.json({
  success: true,
  message: 'Smart Campus Parking API is running.',
  health: '/api/health',
  ...(isApiDocsEnabled() ? { docs: '/api/docs' } : {})
});

const requireDatabase = (_req, res, next) => (mongoose.connection.readyState === 1
  ? next()
  : res.status(503).json({ success: false, message: 'Database is temporarily unavailable. Check the MongoDB connection and Atlas network access.' }));

const apiNotFound = (req, res) => res.status(404).json({ success: false, message: `No API route for ${req.method} ${req.originalUrl}` });

const serveClientApp = (app) => {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
};

// Express identifies error handlers by their four parameters, so _next must stay.
const errorHandler = (err, req, res, _next) => {
  logger.error('Unhandled error', err, { path: req.path, method: req.method });
  const status = err.status || 500;
  const hideDetails = process.env.NODE_ENV === 'production' && status >= 500;
  res.status(status).json({ success: false, message: hideDetails ? 'Server error' : (err.message || 'Server error') });
};

export const resolveTrustProxy = (value = process.env.TRUST_PROXY) => {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed === 'false' || trimmed === '0' || trimmed === '') return false;
  if (trimmed === 'true') return true;
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  if (trimmed.includes(',')) return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  return trimmed;
};

export const createApp = () => {
  // Local-driver uploads (and files stored before a switch to S3) stay reachable at /uploads.
  fs.mkdirSync(LOCAL_UPLOAD_ROOT, { recursive: true });
  const app = express();
  // Reverse proxy IP handling: only trust proxy headers if TRUST_PROXY is explicitly configured.
  // When unset or false, direct client socket IP is used to prevent X-Forwarded-For spoofing.
  app.set('trust proxy', resolveTrustProxy(process.env.TRUST_PROXY));
  app.use(securityHeaders());
  app.use(cors({ origin: corsOrigin }));
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  app.use(express.json());
  app.use(requestLogger);
  app.use('/uploads', express.static(LOCAL_UPLOAD_ROOT));
  app.get('/api/health', healthCheck);
  app.get('/api', apiIndex);
  // Mounted before the database check and rate limiter so the docs load without MongoDB.
  if (isApiDocsEnabled()) app.use('/api/docs', createApiDocsRouter());
  app.use('/api', requireDatabase);
  app.use('/api/', apiLimiter);
  for (const [mountPath, router] of apiRoutes) app.use(mountPath, router);
  // Unknown API paths get JSON, never the SPA's index.html.
  app.use('/api', apiNotFound);
  if (process.env.NODE_ENV === 'production' && fs.existsSync(clientDist)) serveClientApp(app);
  app.use(errorHandler);
  return app;
};

export default createApp;
