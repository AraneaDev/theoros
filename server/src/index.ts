import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import dotenv from 'dotenv';
import createTables from './migrate.js';
import pool, { query } from './db.js';
import { startRetentionScheduler, stopRetentionScheduler } from './retention.js';
import { startUptimeChecker, stopUptimeChecker } from './services/uptimeChecker.js';
import { startErrorSpikeDetector, stopErrorSpikeDetector } from './services/errorSpikeDetector.js';
import { startGoalCompletionDetector, stopGoalCompletionDetector } from './services/goalCompletionDetector.js';
import { startPartitionManager, stopPartitionManager } from './services/partitionManager.js';
import * as serviceHealth from './services/serviceHealth.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import ingestRoutes from './routes/ingest.js';
import projectRoutes from './routes/projects.js';
import statsRoutes from './routes/stats/index.js';
import dataRoutes from './routes/data.js';
import dataSubjectRoutes from './routes/dataSubject.js';
import twoFactorRoutes from './routes/two-factor.js';
import settingsRoutes from './routes/settings.js';
import accountRoutes from './routes/account.js';
import memberRoutes from './routes/members.js';
import annotationRoutes from './routes/annotations.js';
import eventDefinitionRoutes from './routes/event-definitions.js';
import goalsRoutes from './routes/goals.js';
import webhookRoutes from './routes/webhooks.js';
import inviteRoutes from './routes/invites.js';
import serverEventsRoutes from './routes/serverEvents.js';
import savedViewsRoutes from './routes/savedViews.js';
import anomalyConfigRoutes from './routes/anomalyConfig.js';
import reportScheduleRoutes from './routes/reportSchedules.js';
import sdkSriRoutes from './routes/sdkSri.js';
import bugReportsRoutes from './routes/bugReports.js';
import sourceMapsRoutes from './routes/sourceMaps.js';
import fingerprintRulesRoutes from './routes/fingerprintRules.js';
import adminLogRoutes from './routes/adminLogs.js';
import websocketRoutes from './websocket/routes.js';
import { wsManager } from './websocket/manager.js';
import { corsOptionsFor } from './cors.js';
import { registerStatic, isStaticRequest } from './static.js';
import { loadSettings } from './settings.js';
import { initGeoIP } from './services/geoip.js';
import { queryCache } from './cache.js';
import { ingestBuffer } from './services/ingestBuffer.js';
import { startWebhookRecovery, stopWebhookRecovery } from './services/webhookRecovery.js';
import { startAnomalyDetector, stopAnomalyDetector } from './services/anomalyDetector.js';
import { startReportScheduler, stopReportScheduler } from './services/reportScheduler.js';
import { initRedis, getRedis, disconnectRedis, redisHealthStatus } from './redis.js';
import { setLogger, initLogBuffer, shutdownLogBuffer } from './utils/logger.js';
import { AppError } from '../../shared/errors.js';

dotenv.config();

// Initialise Redis client early (lazyConnect — no actual connection yet)
// so it's available for rate-limiter registration below.
// The actual .connect() happens in start().
initRedis();

// Validate required environment variables at startup
const requiredEnvVars = ['DATABASE_URL', 'JWT_SECRET'];
const missingEnvVars = requiredEnvVars.filter(v => !process.env[v]);
if (missingEnvVars.length > 0) {
  console.error(`FATAL: Missing required environment variables: ${missingEnvVars.join(', ')}`);
  process.exit(1);
}

// TOTP_ENCRYPTION_KEY validation
const totpKey = process.env.TOTP_ENCRYPTION_KEY;
const allZeros = '0'.repeat(64);
if (process.env.NODE_ENV === 'production') {
  if (!totpKey || totpKey === allZeros) {
    console.error('FATAL: TOTP_ENCRYPTION_KEY is required in production and must not be the all-zeros default.');
    console.error('Generate one with: openssl rand -hex 32');
    process.exit(1);
  }
} else if (!totpKey || totpKey === allZeros) {
  console.warn('WARNING: TOTP_ENCRYPTION_KEY is not set. 2FA setup will fail until a key is configured.');
  console.warn('Generate one with: openssl rand -hex 32');
}

// Only believe X-Forwarded-* from a reverse proxy on a private network. The port
// may be exposed directly, and a spoofed client IP would defeat rate limiting.
const server = Fastify({ logger: true, trustProxy: ['loopback', 'linklocal', 'uniquelocal'] });

// Global Error Handler
server.setErrorHandler(function (error, request, reply) {
  if (error instanceof AppError) {
    this.log.warn({ err: error, req: request });
    reply.status(error.statusCode).send({ error: error.message });
  } else {
    // Fastify handles native validation errors (400) automatically, but we log 500s here.
    const errObj = error as any;
    const statusCode = errObj.statusCode || 500;
    if (statusCode === 500) {
      this.log.error({ err: error, req: request }, 'Unhandled Server Error');
    } else {
      this.log.warn({ err: error, req: request });
    }
    reply.status(statusCode).send({
      error: statusCode === 500 ? 'Internal Server Error' : errObj.message
    });
  }
});

// CORS configuration - use CORS_ORIGINS env var (comma-separated) or default to localhost
const corsOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map(o => o.trim())
  : ['http://localhost:5173', 'http://localhost:3000'];

server.register(cors, { delegator: corsOptionsFor(corsOrigins) });

// CSRF protection - validate Origin header on state-changing requests
// Defense in depth: even though we use JWT in Authorization header (not cookies),
// we still validate Origin for POST/PUT/DELETE requests in production
server.addHook('preHandler', async (request, reply) => {
  const method = request.method;
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    // Skip origin check for ingest endpoint (SDK requests from various origins)
    // and server-side events endpoint (server-to-server, API key auth)
    if (request.url === '/ingest' || request.url.startsWith('/ingest?')) return;
    if (request.url === '/api/v1/events' || request.url.startsWith('/api/v1/events?')) return;

    const origin = request.headers.origin;
    const referer = request.headers.referer;

    // In non-development environments, require valid Origin or Referer header
    if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') {
      if (!origin && !referer) {
        return reply.code(403).send({ error: 'Origin validation failed' });
      }

      const validOrigin = origin ? corsOrigins.some(o => {
        const allowed = o.toLowerCase();
        const check = origin.toLowerCase();
        if (allowed === check) return true;
        if (allowed.startsWith('*.')) {
          try {
            const hostname = new URL(check).hostname;
            const domain = allowed.slice(2);
            return hostname === domain || hostname.endsWith('.' + domain);
          } catch { return false; }
        }
        return false;
      }) : false;

      const validReferer = referer ? corsOrigins.some(o => {
        try {
          const refOrigin = new URL(referer).origin.toLowerCase();
          return refOrigin === o.toLowerCase();
        } catch { return false; }
      }) : false;

      if (!validOrigin && !validReferer) {
        return reply.code(403).send({ error: 'Origin validation failed' });
      }
    }
  }
});

// End-to-end tests log in far more often than people do. Never honoured in production.
const rateLimitDisabled = process.env.DISABLE_RATE_LIMIT === 'true' && process.env.NODE_ENV !== 'production';

// Rate limiting - global limit with stricter limits for auth
// Uses Redis store when available for correct multi-instance behaviour
server.register(rateLimit, {
  max: 100, // 100 requests per minute globally
  timeWindow: '1 minute',
  allowList: (request) => rateLimitDisabled || isStaticRequest(request),
  keyGenerator: (request) => {
    return request.ip;
  },
  redis: getRedis() ?? undefined,
  errorResponseBuilder: () => ({
    statusCode: 429,
    error: 'Too Many Requests',
    message: 'Rate limit exceeded. Please try again later.'
  })
});

// Security headers
// Static files set their own Cache-Control and may override the CSP (see static.ts).
server.addHook('onSend', async (_request, reply) => {
  reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('X-Frame-Options', 'DENY');
  if (!reply.hasHeader('Cache-Control')) {
    reply.header('Cache-Control', 'no-store');
  }
  if (process.env.NODE_ENV === 'production') {
    reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (!reply.hasHeader('Content-Security-Policy')) {
    reply.header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'");
  }
  reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
});

// Dashboard, SDK, downloads and docs
server.register(async (instance) => registerStatic(instance));

// API v1 routes (versioned prefix for future compatibility)
server.register(async (api) => {
  api.register(authRoutes);
  api.register(adminRoutes);
  api.register(projectRoutes);
  api.register(statsRoutes);
  api.register(dataRoutes);
  api.register(dataSubjectRoutes);
  api.register(twoFactorRoutes);
  api.register(settingsRoutes);
  api.register(accountRoutes);
  api.register(memberRoutes);
  api.register(annotationRoutes);
  api.register(eventDefinitionRoutes);
  api.register(goalsRoutes);
  api.register(webhookRoutes);
  api.register(inviteRoutes);
  api.register(savedViewsRoutes);
  api.register(anomalyConfigRoutes);
  api.register(reportScheduleRoutes);
  api.register(sdkSriRoutes);
  api.register(bugReportsRoutes);
  api.register(sourceMapsRoutes);
  api.register(fingerprintRulesRoutes);
  api.register(adminLogRoutes);
}, { prefix: '/api/v1' });

// Ingest endpoint at root (SDK uses this directly)
server.register(ingestRoutes);

// Server-side event ingestion (API key auth, full path defined in route)
server.register(serverEventsRoutes);

// WebSocket support
server.register(websocket);
server.register(websocketRoutes);

server.get('/health', async (_request, reply) => {
  try {
    // Check database connectivity
    await query('SELECT 1');
    const bufferStats = await ingestBuffer.getStats();
    const redisStatus = await redisHealthStatus();
    const services = serviceHealth.getAll();
    const servicesHealthy = serviceHealth.allHealthy();
    return {
      status: servicesHealthy ? 'ok' : 'degraded',
      database: 'connected',
      redis: redisStatus,
      buffer: {
        size: bufferStats.size,
        max: bufferStats.maxSize,
        flushRate: bufferStats.flushRate,
      },
      services,
    };
  } catch {
    const bufferStats = await ingestBuffer.getStats();
    return reply.code(503).send({
      status: 'unhealthy',
      database: 'disconnected',
      redis: 'unknown',
      buffer: {
        size: bufferStats.size,
        max: bufferStats.maxSize,
        flushRate: bufferStats.flushRate,
      },
    });
  }
});

// Graceful shutdown handler
async function gracefulShutdown(signal: string) {
  server.log.info(`Received ${signal}, shutting down gracefully...`);

  // Stop accepting new connections
  try {
    await server.close();
  } catch (error) {
    server.log.error(error, 'Error closing server');
  }

  // Stop retention scheduler
  stopRetentionScheduler();

  // Stop uptime checker
  stopUptimeChecker();

  // Stop error spike detector
  stopErrorSpikeDetector();

  // Stop goal completion detector
  stopGoalCompletionDetector();

  // Stop partition manager
  stopPartitionManager();

  // Stop webhook recovery
  stopWebhookRecovery();

  // Stop anomaly detector
  stopAnomalyDetector();

  // Stop report scheduler
  stopReportScheduler();

  // Clean up WebSocket timers and connections
  wsManager.shutdown();

  // Flush remaining events in the ingestion buffer before closing DB
  try {
    await ingestBuffer.shutdown();
  } catch (error) {
    server.log.error(error, 'Error flushing ingest buffer during shutdown');
  }

  // Flush remaining log entries before closing DB
  try {
    await shutdownLogBuffer();
  } catch (error) {
    server.log.error(error, 'Error flushing log buffer during shutdown');
  }

  // Clean up cache invalidation timers
  queryCache.shutdown();

  // Disconnect Redis
  try {
    await disconnectRedis();
  } catch (error) {
    server.log.error(error, 'Error disconnecting Redis');
  }

  // Close database pool
  try {
    await pool.end();
  } catch (error) {
    server.log.error(error, 'Error closing database pool');
  }

  process.exit(0);
}

const start = async () => {
  try {
    // Wire up structured logging for background services
    setLogger(server.log as Parameters<typeof setLogger>[0]);

    // Connect to Redis (if configured)
    const redis = initRedis();
    if (redis) {
      await redis.connect();
    }

    // Run migrations
    await createTables();

    // Initialise log buffer (DB is ready after migrations)
    initLogBuffer(
      (text, params) => query(text, params as any),
      (entry) => wsManager.broadcastLogEntry(entry)
    );

    // Load settings from DB (after migrations ensure table exists)
    await loadSettings();

    // Load GeoIP database for country-level geolocation (graceful if missing)
    await initGeoIP();

    // Register background services for health monitoring
    // Values MUST match each service's actual CHECK_INTERVAL_MS / CLEANUP_INTERVAL_MS
    serviceHealth.register('retentionScheduler', 24 * 60 * 60 * 1000); // 24 hours (retention.ts)
    serviceHealth.register('uptimeChecker', 5 * 60 * 1000);            // 5 min (uptimeChecker.ts)
    serviceHealth.register('errorSpikeDetector', 5 * 60 * 1000);       // 5 min (errorSpikeDetector.ts)
    serviceHealth.register('goalCompletionDetector', 5 * 60 * 1000);   // 5 min (goalCompletionDetector.ts)
    serviceHealth.register('partitionManager', 24 * 60 * 60 * 1000);   // 24 hours (partitionManager.ts)
    serviceHealth.register('ingestBuffer', 2 * 1000);                   // 2 sec (ingestBuffer.ts)
    serviceHealth.register('webhookRecovery', 15 * 60 * 1000);         // 15 min (webhookRecovery.ts)
    serviceHealth.register('anomalyDetector', 15 * 60 * 1000);         // 15 min (anomalyDetector.ts)
    serviceHealth.register('reportScheduler', 15 * 60 * 1000);         // 15 min (reportScheduler.ts)

    // Start automated data retention scheduler
    startRetentionScheduler();

    // Start uptime awareness checker
    startUptimeChecker();

    // Start error spike detector
    startErrorSpikeDetector();

    // Start goal completion detector
    startGoalCompletionDetector();

    // Start partition manager (ensures monthly partitions exist)
    startPartitionManager();

    // Start the event ingestion buffer (flushes to DB in batches)
    ingestBuffer.start();

    // Start webhook recovery service (probes disabled webhooks)
    startWebhookRecovery();

    // Start anomaly detector (traffic, conversion, performance checks)
    startAnomalyDetector();

    // Start report scheduler (digest delivery to webhooks)
    startReportScheduler();

    // Start WebSocket manager background timers (session cleanup)
    wsManager.start();

    await server.listen({ port: Number(process.env.PORT) || 3000, host: '0.0.0.0' });

    // Register shutdown handlers after server starts
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Handle unhandled rejections — log but continue running
    process.on('unhandledRejection', (reason, promise) => {
      server.log.error({ reason, promise }, 'Unhandled promise rejection');
    });

    // Handle uncaught exceptions — log and gracefully shut down
    process.on('uncaughtException', (err) => {
      server.log.fatal({ err }, 'Uncaught exception — shutting down');
      gracefulShutdown('uncaughtException');
    });
  } catch (error) {
    server.log.error(error);
    process.exit(1);
  }
};

start();