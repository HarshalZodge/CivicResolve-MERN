const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const { User, Department } = require('../models');
const { seedDatabase } = require('../utils/seed');
const { requireAuth, requireStaffOrAdmin } = require('../middleware/auth');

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

let mongoServer;
const TEST_JWT_SECRET = 'isolated-auth-test-jwt-secret-2026';
let previousJwtSecret;

test.before(async () => {
  previousJwtSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_JWT_SECRET;

  mongoServer = await MongoMemoryServer.create({
    instance: { launchTimeout: 30000 },
  });
  await mongoose.connect(mongoServer.getUri());
});

test.after(async () => {
  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }

  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test('POST /api/auth/register creates citizen user with numeric ID and returns JWT without password_hash', async () => {
  const res = await request(app).post('/api/auth/register').send({
    email: 'Alice.Citizen@CivicResolve.gov',
    name: 'Alice Citizen',
    password: 'StrongPassword123',
    ward: 'Ward 2 (North)',
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.token_type, 'bearer');
  assert.ok(res.body.access_token);
  assert.equal(typeof res.body.user.id, 'number');
  assert.equal(res.body.user.email, 'alice.citizen@civicresolve.gov');
  assert.equal(res.body.user.name, 'Alice Citizen');
  assert.equal(res.body.user.role, 'citizen');
  assert.equal(res.body.user.ward, 'Ward 2 (North)');
  assert.equal(res.body.user.department_id, null);
  assert.equal(res.body.user.password_hash, undefined);
  assert.equal(res.body.user._id, undefined);
});

test('POST /api/auth/register prevents duplicate email registration', async () => {
  const res = await request(app).post('/api/auth/register').send({
    email: 'alice.citizen@civicresolve.gov',
    name: 'Duplicate Alice',
    password: 'StrongPassword123',
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
  assert.match(res.body.error, /already exists/i);
  assert.match(res.body.detail, /already exists/i);
});

test('POST /api/auth/register prevents users from registering as staff or admin', async () => {
  const staffAttempt = await request(app).post('/api/auth/register').send({
    email: 'wannabe.staff@civicresolve.gov',
    name: 'Wannabe Staff',
    password: 'StrongPassword123',
    role: 'staff',
    department_id: 1,
  });
  assert.equal(staffAttempt.status, 403);
  assert.equal(staffAttempt.body.success, false);

  const adminAttempt = await request(app).post('/api/auth/register').send({
    email: 'wannabe.admin@civicresolve.gov',
    name: 'Wannabe Admin',
    password: 'StrongPassword123',
    role: 'admin',
  });
  assert.equal(adminAttempt.status, 403);
  assert.equal(adminAttempt.body.success, false);

  assert.equal(await User.findOne({ email: 'wannabe.staff@civicresolve.gov' }), null);
  assert.equal(await User.findOne({ email: 'wannabe.admin@civicresolve.gov' }), null);
});

test('POST /api/auth/register rejects invalid email and short/missing password', async () => {
  const badEmail = await request(app).post('/api/auth/register').send({
    email: 'not-an-email',
    name: 'Bad Email',
    password: 'StrongPassword123',
  });
  assert.equal(badEmail.status, 400);
  assert.equal(badEmail.body.success, false);

  const shortPassword = await request(app).post('/api/auth/register').send({
    email: 'shortpass@civicresolve.gov',
    name: 'Short Pass',
    password: '123',
  });
  assert.equal(shortPassword.status, 400);
  assert.equal(shortPassword.body.success, false);
});

test('POST /api/auth/login succeeds with valid credentials and rejects incorrect credentials', async () => {
  const ok = await request(app).post('/api/auth/login').send({
    email: 'alice.citizen@civicresolve.gov',
    password: 'StrongPassword123',
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.token_type, 'bearer');
  assert.ok(ok.body.access_token);
  assert.equal(ok.body.user.email, 'alice.citizen@civicresolve.gov');
  assert.equal(ok.body.user.password_hash, undefined);

  const badPassword = await request(app).post('/api/auth/login').send({
    email: 'alice.citizen@civicresolve.gov',
    password: 'WrongPassword!',
  });
  assert.equal(badPassword.status, 401);
  assert.equal(badPassword.body.success, false);
  assert.equal(badPassword.body.detail, 'Invalid email or password');

  const unknownUser = await request(app).post('/api/auth/login').send({
    email: 'nobody@civicresolve.gov',
    password: 'StrongPassword123',
  });
  assert.equal(unknownUser.status, 401);
  assert.equal(unknownUser.body.success, false);
});

test('GET /api/auth/me handles valid, missing, invalid, and expired tokens', async () => {
  const loginRes = await request(app).post('/api/auth/login').send({
    email: 'alice.citizen@civicresolve.gov',
    password: 'StrongPassword123',
  });
  const token = loginRes.body.access_token;

  const meRes = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.email, 'alice.citizen@civicresolve.gov');
  assert.equal(meRes.body.role, 'citizen');
  assert.equal(typeof meRes.body.id, 'number');
  assert.equal(meRes.body.password_hash, undefined);

  const missingToken = await request(app).get('/api/auth/me');
  assert.equal(missingToken.status, 401);
  assert.match(missingToken.headers['www-authenticate'], /Bearer/i);

  const invalidToken = await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer not.a.valid.jwt');
  assert.equal(invalidToken.status, 401);
  assert.equal(invalidToken.body.error, 'Invalid token');

  const expiredToken = jwt.sign(
    { sub: 'alice.citizen@civicresolve.gov', role: 'citizen' },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: -10 }
  );
  const expiredRes = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${expiredToken}`);
  assert.equal(expiredRes.status, 401);
  assert.equal(expiredRes.body.error, 'Token expired');
});

test('Role-based authorization middleware blocks citizen and allows staff/admin', async () => {
  const roleProtectedApp = app.createApp({
    registerTestRoutes: (instance) => {
      instance.get('/__test/staff-only', requireAuth, requireStaffOrAdmin, (req, res) => {
        res.status(200).json({ ok: true, role: req.user.role });
      });
    },
  });

  await User.create({
    email: 'staff.rbac@civicresolve.gov',
    name: 'Staff Member',
    password_hash: 'unused-hash-in-token-test',
    role: 'staff',
    ward: 'Ward 1',
    department_id: 1,
  });

  const citizenToken = jwt.sign(
    { sub: 'alice.citizen@civicresolve.gov', role: 'citizen' },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' }
  );
  const staffToken = jwt.sign(
    { sub: 'staff.rbac@civicresolve.gov', role: 'staff' },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' }
  );

  const citizenAttempt = await request(roleProtectedApp)
    .get('/__test/staff-only')
    .set('Authorization', `Bearer ${citizenToken}`);
  assert.equal(citizenAttempt.status, 403);
  assert.equal(citizenAttempt.body.success, false);
  assert.equal(citizenAttempt.body.detail, 'Staff or Admin access required');

  const staffAttempt = await request(roleProtectedApp)
    .get('/__test/staff-only')
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(staffAttempt.status, 200);
  assert.deepEqual(staffAttempt.body, { ok: true, role: 'staff' });
});

test('Regression: auth endpoints return 503 immediately when database is disconnected', async () => {
  const validToken = jwt.sign(
    { sub: 'alice.citizen@civicresolve.gov', role: 'citizen' },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' }
  );

  const restore = stubReadyState(0);
  try {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@civicresolve.gov',
      password: 'AnyPassword123',
    });
    assert.equal(loginRes.status, 503);
    assert.equal(loginRes.body.success, false);
    assert.equal(loginRes.body.error, 'Database unavailable');
    assert.ok(loginRes.body.detail);

    const registerRes = await request(app).post('/api/auth/register').send({
      email: 'offline@civicresolve.gov',
      name: 'Offline User',
      password: 'StrongPassword123',
    });
    assert.equal(registerRes.status, 503);
    assert.equal(registerRes.body.error, 'Database unavailable');

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${validToken}`);
    assert.equal(meRes.status, 503);
    assert.equal(meRes.body.error, 'Database unavailable');
  } finally {
    restore();
  }
});

test('Regression: error handler maps MongoDB buffering timeout and server selection errors to 503 without leaking URIs', async () => {
  const testApp = app.createApp({
    registerTestRoutes: (instance) => {
      instance.get('/__test/db-buffer', () => {
        const err = new Error('Operation `users.findOne()` buffering timed out after 10000ms');
        err.name = 'MongooseError';
        throw err;
      });
      instance.get('/__test/db-select', () => {
        const err = new Error('Could not connect mongodb+srv://user:secretpw@cluster0.mongodb.net/db');
        err.name = 'MongooseServerSelectionError';
        throw err;
      });
    },
  });

  const bufferRes = await request(testApp).get('/__test/db-buffer');
  assert.equal(bufferRes.status, 503);
  assert.equal(bufferRes.body.error, 'Database unavailable');

  const selectRes = await request(testApp).get('/__test/db-select');
  assert.equal(selectRes.status, 503);
  assert.equal(selectRes.body.error, 'Database unavailable');
  assert.equal(JSON.stringify(selectRes.body).includes('secretpw'), false);
  assert.equal(JSON.stringify(selectRes.body).includes('mongodb+srv://'), false);
});

test('Regression: login returns 401 instead of 500 if user record lacks password_hash', async (t) => {
  const originalFindOne = User.findOne;
  t.after(() => {
    User.findOne = originalFindOne;
  });

  User.findOne = () => ({
    select: async () => ({
      email: 'broken@civicresolve.gov',
      role: 'citizen',
      password_hash: undefined,
    }),
  });

  const res = await request(app).post('/api/auth/login').send({
    email: 'broken@civicresolve.gov',
    password: 'StrongPassword123',
  });
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'Invalid email or password');
});

test('All four seeded accounts authenticate via login, verify /me, and respect role scoping', async () => {
  const demoPassword = 'test-seeded-demo-password-2026';
  await seedDatabase({ demoPassword });

  const roadsDept = await Department.findOne({ code: 'ROADS' });
  const wasteDept = await Department.findOne({ code: 'WASTE' });

  const expectedAccounts = [
    { email: 'admin@civicresolve.gov', role: 'admin', deptId: null },
    { email: 'staff@civicresolve.gov', role: 'staff', deptId: roadsDept.id },
    { email: 'waste.staff@civicresolve.gov', role: 'staff', deptId: wasteDept.id },
    { email: 'citizen@civicresolve.gov', role: 'citizen', deptId: null },
  ];

  const tokens = {};
  for (const acct of expectedAccounts) {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: acct.email,
      password: demoPassword,
    });
    assert.equal(loginRes.status, 200, `Login failed for ${acct.email}`);
    assert.equal(loginRes.body.user.role, acct.role);
    assert.equal(loginRes.body.user.department_id, acct.deptId);
    assert.equal(loginRes.body.user.password_hash, undefined);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.access_token}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.email, acct.email);
    assert.equal(meRes.body.role, acct.role);

    tokens[acct.email] = loginRes.body.access_token;
  }

  // Admin sees all departments
  const adminQueue = await request(app)
    .get('/api/staff/complaints')
    .set('Authorization', `Bearer ${tokens['admin@civicresolve.gov']}`);
  assert.equal(adminQueue.status, 200);
  assert.ok(adminQueue.body.length >= 8);

  // Roads staff only sees Roads
  const roadsQueue = await request(app)
    .get('/api/staff/complaints')
    .set('Authorization', `Bearer ${tokens['staff@civicresolve.gov']}`);
  assert.equal(roadsQueue.status, 200);
  assert.ok(roadsQueue.body.length >= 1);
  assert.ok(roadsQueue.body.every((c) => c.department_id === roadsDept.id));

  // Waste staff only sees Waste
  const wasteQueue = await request(app)
    .get('/api/staff/complaints')
    .set('Authorization', `Bearer ${tokens['waste.staff@civicresolve.gov']}`);
  assert.equal(wasteQueue.status, 200);
  assert.ok(wasteQueue.body.length >= 1);
  assert.ok(wasteQueue.body.every((c) => c.department_id === wasteDept.id));

  // Citizen blocked from staff queue
  const citizenQueue = await request(app)
    .get('/api/staff/complaints')
    .set('Authorization', `Bearer ${tokens['citizen@civicresolve.gov']}`);
  assert.equal(citizenQueue.status, 403);
});
