import mongoose from 'mongoose';
import { config } from '../config.js';

/**
 * Runs fn(session) inside a MongoDB transaction (auto-retried on transient
 * conflicts). Every stock / cost change goes through here so a reservation,
 * payment or receipt either fully happens or not at all.
 */
export async function withTx(fn) {
  if (!config.useTransactions) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
