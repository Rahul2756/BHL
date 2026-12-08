import { config } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/db';
import { createApp } from './app';
import { ensureBfhlMasterData } from './utils/seedBfhlMaster';
import mongoose from 'mongoose';

async function startServer() {
  await connectDatabase();

  if (mongoose.connection.readyState === 1) {
    await ensureBfhlMasterData();
    console.log('[BFHL Master] Project, BOQ activities, and provisional checklist templates verified.');
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[BFHL Server] Running on http://localhost:${config.port} (${config.nodeEnv})`);
  });

  const shutdown = async () => {
    console.log('[BFHL Server] Shutting down gracefully...');
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[BFHL Server] Startup failed:', err);
  process.exit(1);
});
