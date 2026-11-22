const env = process.env;

export const config = {
  port: Number(env.PORT || 4000),
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/onefine_bottles',
  jwtSecret: env.JWT_SECRET || '',
  jwtExpiresHours: Number(env.JWT_EXPIRES_HOURS || 12),
  useTransactions: env.USE_TRANSACTIONS !== 'false',
  clientOrigin: (env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  admin: {
    name: env.ADMIN_NAME || 'Administrator',
    email: (env.ADMIN_EMAIL || '').toLowerCase(),
    password: env.ADMIN_PASSWORD || '',
  },
};

export function assertConfig() {
  if (!config.jwtSecret || config.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters (see .env.example).');
  }
}
