import mongoose from 'mongoose';
import { config } from './config.js';

/**
 * light = true (serverless / Vercel): only connect. Collections, indexes and the
 * replica-set check are done once by `npm run seed`, not on every cold start.
 */
export async function connectDb({ light = false } = {}) {
  mongoose.set('strictQuery', true);
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000, maxPoolSize: light ? 5 : 10 });
  }
  if (light) return;

  // Create collections + indexes up front: MongoDB cannot always create a
  // collection implicitly inside a transaction on older servers.
  for (const model of Object.values(mongoose.models)) {
    await model.createCollection().catch(() => {});
    await model.syncIndexes();
  }

  if (config.useTransactions) {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') {
      throw new Error(
        'MongoDB is not running as a replica set, so transactions are unavailable. Use MongoDB Atlas, start mongod with --replSet, or (development only) set USE_TRANSACTIONS=false.',
      );
    }
  } else {
    console.warn('WARNING: USE_TRANSACTIONS=false - stock updates are NOT atomic. Development only.');
  }
}
