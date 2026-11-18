import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from './db.js';
import { HttpError, handler, validate } from './http.js';

export const authRouter = Router();
const COOKIE = 'portal_session';
const SESSION_MS = 12 * 60 * 60 * 1000;
const attempts = new Map();

const credentials = z.object({
  email: z.email().max(254).transform(v => v.trim().toLowerCase()),
  password: z.string().min(10).max(128),
});
const registration = credentials.extend({ name: z.string().trim().min(2).max(120) });

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function setCookie(req, res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: req.secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MS,
  });
}

function clearCookie(req, res) {
  res.clearCookie(COOKIE, { httpOnly: true, secure: req.secure, sameSite: 'lax', path: '/' });
}

function rateLimit(req, email) {
  const key = `${req.ip}:${email}`;
  const now = Date.now();
  const entry = attempts.get(key);
  if (entry && entry.until > now && entry.count >= 8) throw new HttpError(429, 'Too many attempts. Try again later.');
  if (attempts.size > 10000) attempts.clear();
  return key;
}

async function startSession(req, res, user) {
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES($1,$2,$3)',
    [hashToken(token), user.id, new Date(Date.now() + SESSION_MS)]);
  setCookie(req, res, token);
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export const requireAuth = handler(async (req, _res, next) => {
  const token = req.cookies?.[COOKIE];
  if (!token || typeof token !== 'string') throw new HttpError(401, 'Please log in.');
  const { rows } = await pool.query(`
    SELECT u.id, u.name, u.email, u.role FROM sessions s
    JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>now()`, [hashToken(token)]);
  if (!rows.length) throw new HttpError(401, 'Session expired. Please log in.');
  req.user = rows[0];
  next();
});

export function requireRole(role) {
  return (req, _res, next) => req.user?.role === role ? next() : next(new HttpError(403, 'Forbidden.'));
}

authRouter.post('/register', handler(async (req, res) => {
  const data = validate(registration, req.body);
  const hash = await bcrypt.hash(data.password, 12);
  const id = crypto.randomUUID();
  try {
    await pool.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',
      [id, data.name, data.email, hash, 'STUDENT']);
  } catch (error) {
    if (error.code === '23505') throw new HttpError(409, 'Email already registered.');
    throw error;
  }
  const user = await startSession(req, res, { id, name: data.name, email: data.email, role: 'STUDENT' });
  res.status(201).json({ user });
}));

authRouter.post('/login', handler(async (req, res) => {
  const data = validate(credentials, req.body);
  const key = rateLimit(req, data.email);
  const { rows } = await pool.query('SELECT id,name,email,role,password_hash FROM users WHERE email=$1', [data.email]);
  const valid = rows.length > 0 && await bcrypt.compare(data.password, rows[0].password_hash);
  if (!valid) {
    const prev = attempts.get(key);
    attempts.set(key, { count: (prev?.until > Date.now() ? prev.count : 0) + 1, until: Date.now() + 15 * 60 * 1000 });
    throw new HttpError(401, 'Invalid email or password.');
  }
  attempts.delete(key);
  const user = await startSession(req, res, rows[0]);
  res.json({ user });
}));

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
authRouter.post('/logout', requireAuth, handler(async (req, res) => {
  await pool.query('DELETE FROM sessions WHERE token_hash=$1', [hashToken(req.cookies[COOKIE])]);
  clearCookie(req, res);
  res.status(204).end();
}));
