import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { resumeStuckClaims } from './services/claimPipeline.js';

async function start() {
  await connectDB(env.mongoUri);
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[api] ClaimLens API listening on port ${env.port}`);
  });

  const resumed = await resumeStuckClaims();
  if (resumed) console.log(`[api] resumed processing for ${resumed} claim(s)`);

  const shutdown = (signal) => {
    console.log(`[api] ${signal} received, shutting down`);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('[api] failed to start', err);
  process.exit(1);
});
