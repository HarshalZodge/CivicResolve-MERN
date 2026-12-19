const app = require('./app');
const { validateEnv } = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { startSlaScheduler, stopSlaScheduler } = require('./services/slaService');

let activeServer = null;
let isShuttingDown = false;

async function shutdown(signal, server = activeServer) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`Received ${signal}. Starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    stopSlaScheduler();

    if (server && server.listening) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      console.log('HTTP server closed');
    }

    await disconnectDB();
    clearTimeout(forceExitTimer);
    console.log('Graceful shutdown complete');
    process.exit(0);
  } catch (err) {
    clearTimeout(forceExitTimer);
    console.error(`Error during graceful shutdown: ${err.message}`);
    process.exit(1);
  }
}

async function startServer() {
  const env = validateEnv(process.env, { requireDb: true, requireJwt: true });
  await connectDB(env.MONGODB_URI);

  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(env.PORT, () => {
      console.log(`CivicResolve API Engine running on port ${env.PORT}`);
      console.log(`Environment: ${env.NODE_ENV}`);
      resolve(instance);
    });
    instance.on('error', reject);
  });

  activeServer = server;
  startSlaScheduler();

  process.once('SIGINT', () => shutdown('SIGINT', server));
  process.once('SIGTERM', () => shutdown('SIGTERM', server));

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error(`Server startup aborted: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { startServer, shutdown };
