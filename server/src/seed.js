import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import { config, assertConfig } from './config.js';
import { User } from './models/User.js';
import { hashPassword } from './lib/password.js';

/** Creates the first administrator from ADMIN_* env vars when no users exist. */
export async function bootstrapAdmin() {
  if ((await User.countDocuments()) > 0) return false;
  const { name, email, password } = config.admin;
  if (!email || password.length < 8) {
    console.warn('No users exist. Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) in .env and restart (or run "npm run seed").');
    return false;
  }
  await User.create({ name, email, role: 'admin', passwordHash: await hashPassword(password) });
  console.log(`Created administrator ${email}`);
  return true;
}

// `npm run seed`
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  assertConfig();
  const { connectDb } = await import('./db.js');
  const { getSettings } = await import('./models/Setting.js');
  await connectDb();
  await getSettings(null);
  const created = await bootstrapAdmin();
  if (!created) console.log('Nothing to do (users already exist or ADMIN_* not set).');
  await mongoose.disconnect();
}
