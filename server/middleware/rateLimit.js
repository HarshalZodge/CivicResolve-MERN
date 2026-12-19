const activeStores = new Set();

function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/**
 * Creates a lightweight fixed-window per-IP rate limiter middleware.
 * Returns 429 Too Many Requests with Retry-After and X-RateLimit-* headers.
 */
function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 60,
  keyPrefix = 'default',
  message = 'Too many requests. Please try again later.',
} = {}) {
  const hits = new Map();
  activeStores.add(hits);

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const key = `${keyPrefix}:${getClientIp(req)}`;

    // Opportunistic cleanup to keep memory bounded
    if (hits.size > 1000) {
      for (const [entryKey, entry] of hits.entries()) {
        if (entry.resetAt <= now) {
          hits.delete(entryKey);
        }
      }
    }

    let record = hits.get(key);
    if (!record || record.resetAt <= now) {
      record = { count: 0, resetAt: now + windowMs };
      hits.set(key, record);
    }

    record.count += 1;
    const remaining = Math.max(0, max - record.count);
    const resetSeconds = Math.ceil(Math.max(0, record.resetAt - now) / 1000);

    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(remaining));
    res.set('X-RateLimit-Reset', String(Math.ceil(record.resetAt / 1000)));

    if (record.count > max) {
      res.set('Retry-After', String(Math.max(1, resetSeconds)));
      return res.status(429).json({
        success: false,
        error: message,
        detail: message,
      });
    }

    return next();
  };
}

function resetAllRateLimiters() {
  for (const store of activeStores) {
    store.clear();
  }
}

module.exports = {
  createRateLimiter,
  resetAllRateLimiters,
};
