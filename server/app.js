const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { getEnv } = require('./config/env');
const { serveUploadedImage } = require('./middleware/upload');
const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');
const healthRoutes = require('./routes/healthRoutes');
const authRoutes = require('./routes/authRoutes');
const complaintsRoutes = require('./routes/complaintsRoutes');
const staffRoutes = require('./routes/staffRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');

/**
 * Builds the Express application without opening database connections
 * or binding an HTTP port on module import.
 */
function createApp(options = {}) {
  const env = getEnv();
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: env.CORS_ORIGINS.length === 1 ? env.CORS_ORIGINS[0] : env.CORS_ORIGINS,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // Enforce explicit 5MB JSON payload limit
  app.use(express.json({ limit: env.JSON_BODY_LIMIT }));

  // Serve validated uploaded images with nosniff and extension enforcement
  app.use('/uploads', serveUploadedImage);

  // Routes
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/complaints', complaintsRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/analytics', analyticsRoutes);

  // Optional hook for isolated middleware/error tests without exposing test routes in production
  if (typeof options.registerTestRoutes === 'function') {
    options.registerTestRoutes(app);
  }

  // 404 and centralized error handlers
  app.use(notFound);
  app.use(errorHandler);

  return app;
}

const app = createApp();
app.createApp = createApp;

module.exports = app;
