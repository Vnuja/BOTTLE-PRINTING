import { badRequest } from './errors.js';

export const isOid = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

export function oid(v, name) {
  if (!isOid(String(v ?? ''))) throw badRequest(`${name} is invalid`);
  return String(v);
}

export function num(v, name, o = {}) {
  const { min = -Infinity, max = Infinity, int = false, required = true, def } = o;
  if (v === undefined || v === null || v === '') {
    if (required) throw badRequest(`${name} is required`);
    return def;
  }
  const n = Number(v);
  if (!Number.isFinite(n)) throw badRequest(`${name} must be a number`);
  if (int && !Number.isInteger(n)) throw badRequest(`${name} must be a whole number`);
  if (n < min) throw badRequest(`${name} must be at least ${min}`);
  if (n > max) throw badRequest(`${name} must be at most ${max}`);
  return n;
}

export function str(v, name, o = {}) {
  const { required = false, max = 1000, oneOf, def = '' } = o;
  if (v === undefined || v === null || String(v).trim() === '') {
    if (required) throw badRequest(`${name} is required`);
    return def;
  }
  const s = String(v).trim();
  if (s.length > max) throw badRequest(`${name} must be at most ${max} characters`);
  if (oneOf && !oneOf.includes(s)) throw badRequest(`${name} must be one of: ${oneOf.join(', ')}`);
  return s;
}

export function date(v, name, o = {}) {
  const { required = true } = o;
  if (v === undefined || v === null || v === '') {
    if (required) throw badRequest(`${name} is required`);
    return undefined;
  }
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw badRequest(`${name} is not a valid date`);
  return d;
}
