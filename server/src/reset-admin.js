// Creates the administrator from ADMIN_EMAIL / ADMIN_PASSWORD in .env, or resets
// that account's password, role and active flag if it already exists.
//   npm run reset-admin
import mongoose from 'mongoose';
import { config } from './config.js';
import { User } from './models/User.js';
import { hashPassword } from './lib/password.js';

const { name, email, password } = config.admin;
if (!email || password.length < 8) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 8 characters) in .env first.');
  process.exit(1);
}

await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
const passwordHash = await hashPassword(password);
const existing = await User.findOne({ email });
if (existing) {
  existing.passwordHash = passwordHash;
  existing.role = 'admin';
  existing.active = true;
  await existing.save();
  console.log(`Reset password for existing administrator ${email}`);
} else {
  await User.create({ name, email, role: 'admin', passwordHash });
  console.log(`Created administrator ${email}`);
}
const users = await User.find().select('email role active').lean();
console.log('Users in database:', users.map((u) => `${u.email} (${u.role}${u.active ? '' : ', inactive'})`).join(', '));
await mongoose.disconnect();
