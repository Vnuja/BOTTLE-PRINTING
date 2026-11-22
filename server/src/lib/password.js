import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [s, k] = String(stored || '').split(':');
  if (!s || !k) return false;
  const key = await scrypt(password, Buffer.from(s, 'hex'), 64);
  const expected = Buffer.from(k, 'hex');
  return expected.length === key.length && crypto.timingSafeEqual(expected, key);
}
