import mongoose from 'mongoose';
import { config, assertConfig } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { getSettings } from './models/Setting.js';
import { bootstrapAdmin } from './seed.js';

assertConfig();
await connectDb();
await getSettings(null); // make sure the default settings (printing rates) exist
await bootstrapAdmin();

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`ONEFINE Bottle API listening on http://localhost:${config.port}/api/v1`);
});

const shutdown = async () => {
  server.close();
  await mongoose.disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
