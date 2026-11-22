import { Counter } from '../models/Counter.js';

export async function nextSeq(key, session) {
  const c = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session },
  );
  return c.seq;
}

export const fmt = (prefix, n, width = 4) => `${prefix}${String(n).padStart(width, '0')}`;
