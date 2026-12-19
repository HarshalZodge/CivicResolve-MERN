const { sanitizeText } = require('../utils/sanitize');

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // Malformed JSON payload from express.json()
  if (err instanceof SyntaxError && (err.status === 400 || err.type === 'entity.parse.failed')) {
    console.warn(`[HTTP 400] ${req.method} ${req.path}: Malformed JSON payload`);
    return res.status(400).json({
      success: false,
      error: 'Invalid JSON payload',
      details: 'Malformed JSON in request body',
    });
  }

  // Oversized JSON / request payload from express.json()
  if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
    console.warn(`[HTTP 413] ${req.method} ${req.path}: Payload too large`);
    return res.status(413).json({
      success: false,
      error: 'Payload too large',
      details: 'Request body exceeds the 5MB limit',
    });
  }

  // MongoDB / Mongoose connectivity or buffering timeout errors
  if (
    err.name === 'MongooseServerSelectionError' ||
    err.name === 'MongoServerSelectionError' ||
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoNetworkTimeoutError' ||
    (err.name === 'MongooseError' && /buffering timed out/i.test(err.message || ''))
  ) {
    console.error(
      `[HTTP 503] ${req.method} ${req.path}: Database unavailable (${err.name}): ${sanitizeText(err.message || '')}`
    );
    return res.status(503).json({
      success: false,
      error: 'Database unavailable',
      detail: 'Database connection is temporarily unavailable. Please verify MongoDB connectivity and try again.',
    });
  }

  // Mongoose validation error
  if (err.name === 'ValidationError' && err.errors) {
    const messages = Object.values(err.errors).map((e) => sanitizeText(e.message));
    console.warn(`[HTTP 400] ${req.method} ${req.path}: Validation Error`);
    return res.status(400).json({
      success: false,
      error: 'Validation Error',
      details: messages,
    });
  }

  // Mongoose duplicate key error
  if (err.code === 11000) {
    const field = err.keyValue ? Object.keys(err.keyValue)[0] : 'field';
    console.warn(`[HTTP 400] ${req.method} ${req.path}: Duplicate Entry (${field})`);
    return res.status(400).json({
      success: false,
      error: 'Duplicate Entry',
      details: `${field} already exists`,
    });
  }

  // Mongoose CastError (invalid ObjectId)
  if (err.name === 'CastError') {
    console.warn(`[HTTP 400] ${req.method} ${req.path}: Invalid ID format`);
    return res.status(400).json({
      success: false,
      error: 'Invalid ID format',
      details: 'Resource not found',
    });
  }

  // Multer file upload errors
  if (err.code === 'LIMIT_FILE_SIZE') {
    console.warn(`[HTTP 400] ${req.method} ${req.path}: File too large`);
    return res.status(400).json({
      success: false,
      error: 'File too large',
      details: 'Maximum file size is 5MB',
    });
  }

  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    console.warn(`[HTTP 400] ${req.method} ${req.path}: Unexpected upload field`);
    return res.status(400).json({
      success: false,
      error: 'Invalid file field',
      details: 'Unexpected file upload field',
    });
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    console.warn(`[HTTP 401] ${req.method} ${req.path}: Invalid token`);
    return res.status(401).json({
      success: false,
      error: 'Invalid token',
      details: 'Authentication failed',
    });
  }

  if (err.name === 'TokenExpiredError') {
    console.warn(`[HTTP 401] ${req.method} ${req.path}: Token expired`);
    return res.status(401).json({
      success: false,
      error: 'Token expired',
      details: 'Please log in again',
    });
  }

  const statusCode = Number.isInteger(err.statusCode)
    ? err.statusCode
    : Number.isInteger(err.status)
      ? err.status
      : 500;

  const safeLogMessage = sanitizeText(err.message || 'Internal Server Error');
  if (statusCode >= 500) {
    console.error(`[HTTP ${statusCode}] ${req.method} ${req.path}: ${safeLogMessage}`);
    return res.status(statusCode).json({
      success: false,
      error: 'Internal Server Error',
    });
  }

  console.warn(`[HTTP ${statusCode}] ${req.method} ${req.path}: ${safeLogMessage}`);
  return res.status(statusCode).json({
    success: false,
    error: safeLogMessage || 'Request failed',
    detail: safeLogMessage || 'Request failed',
  });
};

module.exports = errorHandler;
