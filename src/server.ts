/**
 * HTTP server entry point.
 */
import app from './app';
import { env } from './config/env';
import { ensureBuckets } from './services/storage.service';
import { logger } from './utils/logger';

const server = app.listen(env.PORT, '0.0.0.0', () => {
  logger.info(`🚀 City Problem Reporter running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  // Non-blocking: create the public storage buckets if they don't exist yet.
  void ensureBuckets();
});

server.keepAliveTimeout = 65_000; // longer than typical load balancer idle timeouts

function shutdown(signal: string) {
  logger.info(`${signal} received — shutting down gracefully`);
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason: reason instanceof Error ? reason.stack : String(reason) });
});
process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { message: err.message, stack: err.stack });
  process.exit(1);
});
