import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { config } from './config.js';
import { AppError } from './lib/errors.js';
import { requireAuth } from './middleware/auth.js';
import authRoutes from './modules/auth/auth.routes.js';
import settingsRoutes from './modules/settings/settings.routes.js';
import { suppliersRoutes, bottleTypesRoutes } from './modules/masters/masters.routes.js';
import purchasesRoutes from './modules/purchases/purchases.routes.js';
import batchesRoutes from './modules/batches/batches.routes.js';
import ordersRoutes from './modules/orders/orders.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import searchRoutes from './modules/search/search.routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '200kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/', (_req, res) => res.json({ name: 'ONEFINE Bottle API', status: 'ok', health: '/api/v1/health' }));

  const api = express.Router();
  api.get('/health', (_req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }));
  api.use('/auth', authRoutes);

  // Everything below requires a signed-in user. Versioned (/api/v1) for future integrations.
  api.use(requireAuth);
  api.use('/settings', settingsRoutes);
  api.use('/suppliers', suppliersRoutes);
  api.use('/bottle-types', bottleTypesRoutes);
  api.use('/purchases', purchasesRoutes);
  api.use('/batches', batchesRoutes);
  api.use('/orders', ordersRoutes);
  api.use('/', dashboardRoutes);
  api.use('/', searchRoutes);
  app.use('/api/v1', api);

  app.use('/api', (_req, _res, next) => next(new AppError(404, 'Endpoint not found', 'NOT_FOUND')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    let status = err.status || 500;
    let code = err.code || 'ERROR';
    let message = err.message;
    if (err.name === 'ValidationError') {
      status = 400;
      code = 'VALIDATION';
      message = Object.values(err.errors).map((e) => e.message).join('; ');
    } else if (err.name === 'CastError') {
      status = 400;
      code = 'BAD_REQUEST';
      message = `Invalid value for ${err.path}`;
    } else if (err.code === 11000) {
      status = 409;
      code = 'DUPLICATE';
      message = `Already exists: ${Object.keys(err.keyPattern || {}).join(', ') || 'duplicate value'}`;
    } else if (err.type === 'entity.parse.failed') {
      status = 400;
      code = 'BAD_JSON';
      message = 'Request body is not valid JSON';
    }
    if (status >= 500) {
      console.error(err);
      message = 'Something went wrong on the server';
    }
    res.status(status).json({ error: { code, message, details: err.details } });
  });

  return app;
}
