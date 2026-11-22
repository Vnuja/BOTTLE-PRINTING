import { config } from '../config.js';
import { verifyToken } from '../lib/jwt.js';
import { unauthorized, forbidden, h } from '../lib/errors.js';
import { User } from '../models/User.js';

export const requireAuth = h(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const payload = verifyToken(token, config.jwtSecret);
  if (!payload) throw unauthorized('Session expired. Please sign in again.');
  const user = await User.findById(payload.sub).lean();
  if (!user || !user.active) throw unauthorized('This account is not active');
  req.user = { _id: user._id, name: user.name, email: user.email, role: user.role };
  next();
});

export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user?.role)) return next(forbidden('Administrator access required'));
  next();
};
