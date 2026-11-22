// Vercel serverless entry point. Locally the API runs from src/index.js instead.
import { assertConfig } from '../src/config.js';
import { connectDb } from '../src/db.js';
import { createApp } from '../src/app.js';

let app;
let ready;

function init() {
  if (!ready) {
    ready = (async () => {
      assertConfig();
      await connectDb({ light: true });
      app = createApp();
    })().catch((err) => {
      ready = undefined; // allow a retry on the next request
      throw err;
    });
  }
  return ready;
}

export default async function handler(req, res) {
  try {
    await init();
  } catch (err) {
    console.error('Startup failed:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: {
          code: 'STARTUP',
          message:
            'The server could not start. Check MONGODB_URI, JWT_SECRET and CLIENT_ORIGIN in the Vercel environment variables, and that MongoDB Atlas allows connections from Vercel (Network Access). Details are in the Vercel function logs.',
        },
      }),
    );
    return;
  }
  return app(req, res);
}
