const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const app = require('../app');
const { connectDB, disconnectDB } = require('../config/db');
const { getEnv, validateEnv } = require('../config/env');
const { shutdown } = require('../index');

function stubReadyState(state) {
  const originalDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => state,
  });

  return () => {
    if (originalDescriptor) {
      Object.defineProperty(mongoose.connection, 'readyState', originalDescriptor);
    } else {
      delete mongoose.connection.readyState;
    }
  };
}

test('Importing app.js does not automatically connect to MongoDB', () => {
  assert.equal(mongoose.connection.readyState, 0);
});

test('GET /api/health returns 200 and preserves exact contract when DB is connected', async () => {
  const restore = stubReadyState(1);
  try {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), [
      'embedding_model',
      'model',
      'service',
      'status',
    ]);
    assert.equal(res.body.status, 'online');
    assert.equal(res.body.service, 'CivicResolve API Engine');
    assert.equal(res.body.model, 'gemini-2.0-flash');
    assert.equal(res.body.embedding_model, 'text-embedding-004');
  } finally {
    restore();
  }
});

test('GET /api/health returns 503 when database is disconnected', async () => {
  const restore = stubReadyState(0);
  try {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 503);
    assert.equal(res.body.status, 'unavailable');
    assert.equal(res.body.service, 'CivicResolve API Engine');
    assert.equal(res.body.database, 'disconnected');
    assert.equal(res.body.model, 'gemini-2.0-flash');
    assert.equal(res.body.embedding_model, 'text-embedding-004');
  } finally {
    restore();
  }
});

test('Invalid API and non-API routes return 404 without leaking query secrets', async () => {
  const res1 = await request(app).get('/unknown-route');
  assert.equal(res1.status, 404);
  assert.equal(res1.body.success, false);
  assert.match(res1.body.error, /not found/i);

  const res2 = await request(app).get('/api/nonexistent?token=topsecret123');
  assert.equal(res2.status, 404);
  assert.equal(res2.body.success, false);
  assert.equal(JSON.stringify(res2.body).includes('topsecret123'), false);
});

test('Malformed JSON payload returns 400 Invalid JSON payload', async () => {
  const res = await request(app)
    .post('/api/health')
    .set('Content-Type', 'application/json')
    .send('{"broken": ');

  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error, 'Invalid JSON payload');
});

test('Oversized JSON payload (>5MB) returns 413 Payload too large', async () => {
  const oversized = JSON.stringify({ data: 'a'.repeat(5 * 1024 * 1024 + 2048) });
  const res = await request(app)
    .post('/api/health')
    .set('Content-Type', 'application/json')
    .send(oversized);

  assert.equal(res.status, 413);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error, 'Payload too large');
});

test('Successful JSON parsing handles standard and ~1MB payloads under 5MB limit', async () => {
  const testApp = app.createApp({
    registerTestRoutes: (instance) => {
      instance.post('/__test/echo', (req, res) => {
        res.status(200).json({ ok: true, keys: Object.keys(req.body), size: req.body.blob?.length || 0 });
      });
    },
  });

  const smallRes = await request(testApp)
    .post('/__test/echo')
    .send({ title: 'Broken streetlight', ward: 'Ward 1' });
  assert.equal(smallRes.status, 200);
  assert.equal(smallRes.body.ok, true);
  assert.deepEqual(smallRes.body.keys, ['title', 'ward']);

  const oneMbPayload = { blob: 'x'.repeat(1024 * 1024) };
  const largeRes = await request(testApp).post('/__test/echo').send(oneMbPayload);
  assert.equal(largeRes.status, 200);
  assert.equal(largeRes.body.size, 1024 * 1024);
});

test('Central error handler suppresses stack traces and redacts sensitive errors on 500', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';

  const testApp = app.createApp({
    registerTestRoutes: (instance) => {
      instance.get('/__test/boom', () => {
        throw new Error('Failed to reach mongodb+srv://admin:SuperSecretPass99@cluster0.example.net/db Bearer abc.def.ghi');
      });
      instance.get('/__test/validation', () => {
        const err = new Error('Validation failed');
        err.name = 'ValidationError';
        err.errors = { email: { message: 'Email is required' } };
        throw err;
      });
    },
  });

  try {
    const res500 = await request(testApp).get('/__test/boom');
    assert.equal(res500.status, 500);
    assert.deepEqual(res500.body, {
      success: false,
      error: 'Internal Server Error',
    });
    const serialized = JSON.stringify(res500.body);
    assert.equal(serialized.includes('SuperSecretPass99'), false);
    assert.equal(serialized.includes('mongodb+srv://'), false);
    assert.equal(serialized.includes('Bearer'), false);

    const res400 = await request(testApp).get('/__test/validation');
    assert.equal(res400.status, 400);
    assert.equal(res400.body.success, false);
    assert.equal(res400.body.error, 'Validation Error');
    assert.deepEqual(res400.body.details, ['Email is required']);
  } finally {
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
  }
});

test('connectDB rejects cleanly on missing URI and redacts credentials on connection failure', async (t) => {
  await assert.rejects(() => connectDB(''), /MONGODB_URI is required/);

  const originalConnect = mongoose.connect;
  t.after(() => {
    mongoose.connect = originalConnect;
  });

  mongoose.connect = async () => {
    throw new Error('Authentication failed for mongodb+srv://dbuser:MySecret123@cluster0.mongodb.net/civicresolve');
  };

  let caughtError;
  try {
    await connectDB('mongodb+srv://dbuser:MySecret123@cluster0.mongodb.net/civicresolve');
  } catch (err) {
    caughtError = err;
  }

  assert.ok(caughtError);
  assert.match(caughtError.message, /MongoDB connection failed/);
  assert.equal(caughtError.message.includes('MySecret123'), false);
  assert.equal(caughtError.message.includes('dbuser:'), false);
});

test('disconnectDB is a safe no-op when already disconnected', async () => {
  const restore = stubReadyState(0);
  try {
    await assert.doesNotReject(() => disconnectDB());
  } finally {
    restore();
  }
});

test('Environment configuration has no hardcoded JWT fallback and validates inputs', () => {
  const emptyEnv = getEnv({});
  assert.equal(emptyEnv.JWT_SECRET, undefined);
  assert.equal(emptyEnv.JSON_BODY_LIMIT, '5mb');

  assert.throws(
    () => validateEnv({}),
    /MONGODB_URI is required/
  );

  assert.throws(
    () => validateEnv({ MONGODB_URI: 'mongodb+srv://user:<db_password>@cluster0.mongodb.net/db' }),
    /<db_password>/
  );

  assert.throws(
    () =>
      validateEnv({
        MONGODB_URI: 'mongodb://localhost:27017/civicresolve',
        JWT_SECRET: 'civicresolve-secret-key-super-secure-2026',
      }),
    /insecure default/i
  );

  assert.throws(
    () =>
      validateEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://localhost:27017/civicresolve',
      }),
    /JWT_SECRET is required/
  );

  const valid = validateEnv({
    NODE_ENV: 'production',
    PORT: '8000',
    MONGODB_URI: 'mongodb://localhost:27017/civicresolve',
    CLIENT_URL: 'http://localhost:5173',
    JWT_SECRET: 'a-very-strong-random-test-secret-key-2026',
  });
  assert.equal(valid.PORT, 8000);
  assert.equal(valid.JSON_BODY_LIMIT, '5mb');
});

test('Graceful shutdown closes HTTP server before closing MongoDB connection', async (t) => {
  const events = [];
  const originalExit = process.exit;
  const originalClose = mongoose.connection.close;
  const restoreState = stubReadyState(1);

  t.after(() => {
    process.exit = originalExit;
    mongoose.connection.close = originalClose;
    restoreState();
  });

  let exitCode;
  process.exit = (code) => {
    exitCode = code;
    events.push(`exit:${code}`);
  };

  mongoose.connection.close = async () => {
    events.push('db:close');
  };

  const fakeServer = {
    listening: true,
    close: (cb) => {
      events.push('http:close');
      cb();
    },
  };

  await shutdown('SIGTERM', fakeServer);

  assert.equal(exitCode, 0);
  assert.deepEqual(events, ['http:close', 'db:close', 'exit:0']);
});
