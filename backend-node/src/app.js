import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { pool } from './db.js';
import { authRouter } from './auth.js';
import { adminRouter, studentRouter } from './exams.js';
import { HttpError, handler } from './http.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());

app.get('/healthz', handler(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
}));

app.use('/api', (req, _res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
    const allowed = process.env.APP_ORIGIN || 'http://localhost:5173';
    if (req.headers.origin !== allowed) return next(new HttpError(403, 'Origin not allowed.'));
  }
  next();
});
app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/student', studentRouter);
app.use((_req, _res, next) => next(new HttpError(404, 'Not found.')));
app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: 'Invalid JSON.' });
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error.code === '23503') return res.status(409).json({ error: 'Related record is in use.' });
  if (error.code === '23505') return res.status(409).json({ error: 'Record already exists.' });
  if (error.code === '23514') return res.status(400).json({ error: 'Invalid data.' });
  console.error('Request failed:', error.code || error.name || 'unknown');
  res.status(500).json({ error: 'Server error.' });
});
