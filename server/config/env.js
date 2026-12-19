const path = require('path');
const dotenv = require('dotenv');

// Load .env once without overwriting explicitly injected environment variables
dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  quiet: true,
});

const INSECURE_JWT_PLACEHOLDERS = new Set([
  'civicresolve-secret-key-super-secure-2026',
  'your_jwt_secret',
  'your-secret-key',
  'changeme',
  'secret',
  'default',
]);

function parseOrigins(raw) {
  if (!raw || typeof raw !== 'string') {
    return ['http://localhost:5173'];
  }
  const list = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return list.length > 0 ? list : ['http://localhost:5173'];
}

function getEnv(source = process.env) {
  const portRaw = source.PORT !== undefined && source.PORT !== '' ? Number(source.PORT) : 8000;
  const maxFileSizeRaw =
    source.MAX_FILE_SIZE_BYTES !== undefined && source.MAX_FILE_SIZE_BYTES !== ''
      ? Number(source.MAX_FILE_SIZE_BYTES)
      : 5 * 1024 * 1024;
  const tokenExpireRaw =
    source.ACCESS_TOKEN_EXPIRE_MINUTES !== undefined && source.ACCESS_TOKEN_EXPIRE_MINUTES !== ''
      ? Number(source.ACCESS_TOKEN_EXPIRE_MINUTES)
      : 60 * 24 * 7;

  const clientOrigins = parseOrigins(source.CLIENT_URL);

  return {
    NODE_ENV: source.NODE_ENV || 'development',
    PORT: portRaw,
    MONGODB_URI: source.MONGODB_URI ? source.MONGODB_URI.trim() : '',
    CLIENT_URL: clientOrigins[0],
    CORS_ORIGINS: clientOrigins,
    JWT_SECRET: source.JWT_SECRET ? source.JWT_SECRET.trim() : undefined,
    JWT_ALGORITHM: 'HS256',
    ACCESS_TOKEN_EXPIRE_MINUTES: tokenExpireRaw,
    GEMINI_API_KEY: source.GEMINI_API_KEY ? source.GEMINI_API_KEY.trim() : '',
    GEMINI_MODEL_NAME: (source.GEMINI_MODEL_NAME || 'gemini-2.0-flash').replace(/^models\//, ''),
    GEMINI_EMBEDDING_MODEL: (source.GEMINI_EMBEDDING_MODEL || 'text-embedding-004').replace(/^models\//, ''),
    UPLOAD_DIR: source.UPLOAD_DIR || 'uploads',
    MAX_FILE_SIZE_BYTES: maxFileSizeRaw,
    JSON_BODY_LIMIT: '5mb',
    ALLOWED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/jpg'],
  };
}

function validateEnv(source = process.env, options = {}) {
  const {
    requireDb = true,
    requireJwt = source.NODE_ENV === 'production',
  } = options;

  const env = getEnv(source);
  const errors = [];

  if (!['development', 'test', 'production'].includes(env.NODE_ENV)) {
    errors.push('NODE_ENV must be one of: development, test, production');
  }

  if (!Number.isInteger(env.PORT) || env.PORT < 1 || env.PORT > 65535) {
    errors.push('PORT must be an integer between 1 and 65535');
  }

  if (!Number.isInteger(env.MAX_FILE_SIZE_BYTES) || env.MAX_FILE_SIZE_BYTES <= 0) {
    errors.push('MAX_FILE_SIZE_BYTES must be a positive integer');
  }

  if (!Number.isFinite(env.ACCESS_TOKEN_EXPIRE_MINUTES) || env.ACCESS_TOKEN_EXPIRE_MINUTES <= 0) {
    errors.push('ACCESS_TOKEN_EXPIRE_MINUTES must be a positive number');
  }

  for (const origin of env.CORS_ORIGINS) {
    if (origin === '*') continue;
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.push('CLIENT_URL must use http:// or https://');
      }
    } catch {
      errors.push('CLIENT_URL must contain valid URL(s)');
    }
  }

  if (requireDb) {
    if (!env.MONGODB_URI) {
      errors.push('MONGODB_URI is required');
    } else if (!/^mongodb(\+srv)?:\/\//i.test(env.MONGODB_URI)) {
      errors.push('MONGODB_URI must start with mongodb:// or mongodb+srv://');
    } else if (env.MONGODB_URI.includes('<db_password>')) {
      errors.push('MONGODB_URI contains an unreplaced <db_password> placeholder');
    }
  }

  if (requireJwt && !env.JWT_SECRET) {
    errors.push('JWT_SECRET is required');
  }

  if (env.JWT_SECRET !== undefined) {
    if (INSECURE_JWT_PLACEHOLDERS.has(env.JWT_SECRET.toLowerCase())) {
      errors.push('JWT_SECRET must not use an insecure default or placeholder value');
    } else if (env.JWT_SECRET.length < 16) {
      errors.push('JWT_SECRET must be at least 16 characters long');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.join('; ')}`);
  }

  return Object.freeze(env);
}

function getJwtSecret(source = process.env) {
  const env = validateEnv(source, { requireDb: false, requireJwt: true });
  return env.JWT_SECRET;
}

module.exports = {
  getEnv,
  validateEnv,
  getJwtSecret,
  parseOrigins,
  INSECURE_JWT_PLACEHOLDERS,
};
