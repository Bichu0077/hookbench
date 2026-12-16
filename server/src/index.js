import http from 'node:http';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';

async function bootstrap() {
  await connectDB(env.mongodbUri);
  console.log(`[Hookbench] Connected to MongoDB`);

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.port, () => {
    console.log(`[Hookbench] API server listening on http://localhost:${env.port}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[Hookbench] Received ${signal}, shutting down gracefully...`);

    server.close(async () => {
      try {
        await disconnectDB();
        console.log('[Hookbench] Shutdown complete.');
        process.exit(0);
      } catch (err) {
        console.error('[Hookbench] Error during shutdown:', err);
        process.exit(1);
      }
    });

    setTimeout(() => {
      console.error('[Hookbench] Force closing after timeout');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Hookbench] Failed to start server:', err);
  process.exit(1);
});
