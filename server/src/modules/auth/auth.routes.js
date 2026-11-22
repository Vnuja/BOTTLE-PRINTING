import { Router } from 'express';
import { User } from '../../models/User.js';
import { config } from '../../config.js';
import { signToken } from '../../lib/jwt.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { h, unauthorized, badRequest, notFound, AppError } from '../../lib/errors.js';
import { str, oid } from '../../lib/validate.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';

const r = Router();

// Very small in-memory brute-force guard (per IP + email). Use a gateway rate limiter in production for more.
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
function tooMany(key) {
  const now = Date.now();
  const rec = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  attempts.set(key, rec);
  return rec.length >= MAX_ATTEMPTS;
}

r.post('/login', h(async (req, res) => {
  const email = str(req.body.email, 'Email', { required: true }).toLowerCase();
  const password = str(req.body.password, 'Password', { required: true, max: 200 });
  const key = `${req.ip}:${email}`;
  if (tooMany(key)) throw new AppError(429, 'Too many attempts. Try again later.', 'RATE_LIMIT');
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = user && user.active && (await verifyPassword(password, user.passwordHash));
  if (!ok) {
    attempts.get(key).push(Date.now());
    throw unauthorized('Invalid email or password');
  }
  attempts.delete(key);
  const token = signToken({ sub: String(user._id), role: user.role }, config.jwtSecret, config.jwtExpiresHours);
  res.json({ data: { token, user: { _id: user._id, name: user.name, email: user.email, role: user.role } } });
}));

r.get('/me', requireAuth, (req, res) => res.json({ data: req.user }));

// User management (administrator only)
r.get('/users', requireAuth, requireRole('admin'), h(async (_req, res) => {
  res.json({ data: await User.find().sort({ name: 1 }).lean() });
}));

r.post('/users', requireAuth, requireRole('admin'), h(async (req, res) => {
  const password = str(req.body.password, 'Password', { required: true, max: 200 });
  if (password.length < 8) throw badRequest('Password must be at least 8 characters');
  const user = await User.create({
    name: str(req.body.name, 'Name', { required: true, max: 120 }),
    email: str(req.body.email, 'Email', { required: true, max: 200 }),
    role: str(req.body.role || 'operator', 'Role', { oneOf: ['admin', 'operator'] }),
    passwordHash: await hashPassword(password),
  });
  res.status(201).json({ data: { _id: user._id, name: user.name, email: user.email, role: user.role, active: user.active } });
}));

r.patch('/users/:id', requireAuth, requireRole('admin'), h(async (req, res) => {
  oid(req.params.id, 'User id');
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('User not found');
  if (String(user._id) === String(req.user._id) && req.body.active === false) throw badRequest('You cannot deactivate your own account');
  if (req.body.role !== undefined) {
    if (String(user._id) === String(req.user._id) && req.body.role !== 'admin') throw badRequest('You cannot remove your own administrator role');
    user.role = str(req.body.role, 'Role', { oneOf: ['admin', 'operator'] });
  }
  if (req.body.active !== undefined) user.active = !!req.body.active;
  await user.save();
  res.json({ data: { _id: user._id, name: user.name, email: user.email, role: user.role, active: user.active } });
}));

export default r;
