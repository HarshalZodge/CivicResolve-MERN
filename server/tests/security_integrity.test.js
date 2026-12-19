const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const { Complaint, ComplaintUpdate, DuplicateLink, User } = require('../models');
const { seedDatabase } = require('../utils/seed');
const { createRateLimiter, resetAllRateLimiters } = require('../middleware/rateLimit');
const { checkAndEscalateOverdueComplaints } = require('../services/slaService');
const { findDuplicateComplaint, isValidCoords } = require('../services/duplicateService');
const { inspectImageBuffer } = require('../utils/imageValidator');

let mongoServer;
let tempUploadDir;
let previousJwtSecret;
let previousGeminiKey;
let previousUploadDir;

const TEST_JWT_SECRET = 'isolated-security-regression-secret-2026';
const TEST_DEMO_PASSWORD = 'demo-password-security-123';

// Minimal valid 1x1 PNG
const MINI_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

// Crafted PNG header claiming 5000x5000 dimensions (exceeds 4096x4096 limit)
const OVERSIZED_DIM_PNG = (() => {
  const buf = Buffer.from(MINI_PNG);
  buf.writeUInt32BE(5000, 16);
  buf.writeUInt32BE(5000, 20);
  return buf;
})();

test.before(async () => {
  previousJwtSecret = process.env.JWT_SECRET;
  previousGeminiKey = process.env.GEMINI_API_KEY;
  previousUploadDir = process.env.UPLOAD_DIR;

  tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'civicresolve-sec-uploads-'));
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.GEMINI_API_KEY = '';
  process.env.UPLOAD_DIR = tempUploadDir;

  mongoServer = await MongoMemoryServer.create({
    instance: { launchTimeout: 30000 },
  });
  await mongoose.connect(mongoServer.getUri());
  await seedDatabase({ demoPassword: TEST_DEMO_PASSWORD });
});

test.after(async () => {
  resetAllRateLimiters();
  if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousJwtSecret;
  if (previousGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = previousGeminiKey;
  if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
  else process.env.UPLOAD_DIR = previousUploadDir;

  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  if (tempUploadDir && fs.existsSync(tempUploadDir)) {
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  }
});

test('Priority 1.1: Unpredictable tracking IDs, token-protected full view, and redacted public view', async () => {
  const citizenReg = await request(app).post('/api/auth/register').send({
    email: 'privacy.citizen@civicresolve.gov',
    name: 'Private Jane Doe',
    password: 'StrongPassword123',
    ward: 'Ward 1 (Central)',
  });
  assert.equal(citizenReg.status, 201);
  const token = citizenReg.body.access_token;

  const submitRes = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${token}`)
    .send({
      description: 'Collapsed sidewalk slab outside 142 Private Residence Lane',
      category: 'pothole',
      department_id: 1,
      priority: 'high',
      ward: 'Ward 1 (Central)',
      location_lat: 37.775,
      location_lng: -122.419,
      location_address: '142 Private Residence Lane Apt 4B',
      photo_analysis: 'Private image detail',
    });

  assert.equal(submitRes.status, 201);
  assert.match(submitRes.body.tracking_id, /^CR-\d{4}-\d{12}$/);
  assert.ok(submitRes.body.tracking_token && submitRes.body.tracking_token.length >= 32);
  assert.equal(submitRes.body.tracking_token_hash, undefined);

  // Unauthenticated public view hides sensitive citizen fields and personal names
  const publicRes = await request(app).get(`/api/complaints/track/${submitRes.body.tracking_id}`);
  assert.equal(publicRes.status, 200);
  assert.equal(publicRes.body.user_id, undefined);
  assert.equal(publicRes.body.location_lat, undefined);
  assert.equal(publicRes.body.location_lng, undefined);
  assert.equal(publicRes.body.location_address, undefined);
  assert.equal(publicRes.body.photo_analysis, undefined);
  assert.equal(publicRes.body.tracking_token_hash, undefined);
  assert.equal(publicRes.body.updates[0].actor_name, 'Citizen');

  // Tracking token header unlocks full view
  const tokenView = await request(app)
    .get(`/api/complaints/track/${submitRes.body.tracking_id}`)
    .set('X-Tracking-Token', submitRes.body.tracking_token);
  assert.equal(tokenView.status, 200);
  assert.equal(tokenView.body.location_address, '142 Private Residence Lane Apt 4B');
  assert.equal(tokenView.body.updates[0].actor_name, 'Private Jane Doe');

  // Legacy seeded tracking ID stays publicly readable
  const legacyRes = await request(app).get('/api/complaints/track/CR-2026-1001');
  assert.equal(legacyRes.status, 200);
  assert.equal(legacyRes.body.tracking_id, 'CR-2026-1001');
  assert.equal(legacyRes.body.location_address, undefined);
});

test('Priority 1.1: Rate limiter returns 429 with Retry-After and X-RateLimit headers', async () => {
  const limitedApp = app.createApp({
    registerTestRoutes: (instance) => {
      instance.get(
        '/__test/limited',
        createRateLimiter({ windowMs: 60000, max: 2, keyPrefix: 'test-rl' }),
        (_req, res) => res.status(200).json({ ok: true })
      );
    },
  });

  assert.equal((await request(limitedApp).get('/__test/limited')).status, 200);
  assert.equal((await request(limitedApp).get('/__test/limited')).status, 200);
  const blocked = await request(limitedApp).get('/__test/limited');
  assert.equal(blocked.status, 429);
  assert.ok(blocked.headers['retry-after']);
  assert.equal(blocked.headers['x-ratelimit-remaining'], '0');
});

test('Priority 1.2: Staff without valid department assignment is blocked from reads and writes', async () => {
  await User.create({
    email: 'nodept.staff@civicresolve.gov',
    name: 'Unassigned Staff',
    password_hash: await require('bcryptjs').hash('StrongPassword123', 10),
    role: 'staff',
    ward: 'Ward 1',
    department_id: null,
  });

  await User.create({
    email: 'baddept.staff@civicresolve.gov',
    name: 'Invalid Dept Staff',
    password_hash: await require('bcryptjs').hash('StrongPassword123', 10),
    role: 'staff',
    ward: 'Ward 1',
    department_id: 9999,
  });

  const noDeptLogin = await request(app).post('/api/auth/login').send({
    email: 'nodept.staff@civicresolve.gov',
    password: 'StrongPassword123',
  });
  const badDeptLogin = await request(app).post('/api/auth/login').send({
    email: 'baddept.staff@civicresolve.gov',
    password: 'StrongPassword123',
  });
  const roadsLogin = await request(app).post('/api/auth/login').send({
    email: 'staff@civicresolve.gov',
    password: TEST_DEMO_PASSWORD,
  });

  // Unassigned staff blocked (cannot escalate to admin view!)
  assert.equal(
    (await request(app).get('/api/staff/complaints').set('Authorization', `Bearer ${noDeptLogin.body.access_token}`)).status,
    403
  );
  assert.equal(
    (await request(app).patch('/api/staff/complaints/1/status').set('Authorization', `Bearer ${noDeptLogin.body.access_token}`).send({ status: 'in_progress', message: 'Trying write' })).status,
    403
  );

  // Non-existent department assignment blocked
  assert.equal(
    (await request(app).get('/api/staff/complaints').set('Authorization', `Bearer ${badDeptLogin.body.access_token}`)).status,
    403
  );

  // Assigned staff attempting explicit cross-department query blocked
  assert.equal(
    (await request(app).get('/api/staff/complaints?department_id=2').set('Authorization', `Bearer ${roadsLogin.body.access_token}`)).status,
    403
  );
});

test('Priority 1.3: Duplicate integrity blocks self-reference, self-endorsement, repeats, mismatches, and stores real similarity', async () => {
  const c1 = await Complaint.findOne({ tracking_id: 'CR-2026-1001' });

  // Model rejects self-referencing DuplicateLink
  await assert.rejects(
    () =>
      DuplicateLink.create({
        complaint_id: c1.id,
        linked_complaint_id: c1.id,
        link_type: 'duplicate_complaint',
        similarity_score: 0.95,
      }),
    /self-reference/i
  );

  const u1 = await request(app).post('/api/auth/register').send({
    email: 'dup.owner@civicresolve.gov',
    name: 'Dup Owner',
    password: 'StrongPassword123',
  });
  const u2 = await request(app).post('/api/auth/register').send({
    email: 'dup.second@civicresolve.gov',
    name: 'Dup Second',
    password: 'StrongPassword123',
  });
  const u3 = await request(app).post('/api/auth/register').send({
    email: 'dup.third@civicresolve.gov',
    name: 'Dup Third',
    password: 'StrongPassword123',
  });

  const primary = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${u1.body.access_token}`)
    .send({
      description: 'Large overflowing garbage pile spilling onto Elm Street sidewalk',
      category: 'garbage',
      department_id: 2,
      priority: 'medium',
      ward: 'Ward 2 (North)',
      location_lat: 37.78,
      location_lng: -122.41,
    });
  assert.equal(primary.status, 201);

  // Original reporter cannot self-endorse
  const selfEndorse = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${u1.body.access_token}`)
    .send({
      description: 'Large overflowing garbage pile spilling onto Elm Street sidewalk',
      category: 'garbage',
      department_id: 2,
      priority: 'medium',
      ward: 'Ward 2 (North)',
      location_lat: 37.78,
      location_lng: -122.41,
      link_as_duplicate_id: primary.body.id,
    });
  assert.equal(selfEndorse.status, 409);

  // Mismatched category rejected
  const wrongCat = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${u2.body.access_token}`)
    .send({
      description: 'Large overflowing garbage pile spilling onto Elm Street sidewalk',
      category: 'pothole',
      department_id: 1,
      priority: 'medium',
      ward: 'Ward 2 (North)',
      location_lat: 37.78,
      location_lng: -122.41,
      link_as_duplicate_id: primary.body.id,
    });
  assert.equal(wrongCat.status, 400);

  // Outside 500m radius rejected
  const tooFar = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${u2.body.access_token}`)
    .send({
      description: 'Large overflowing garbage pile spilling onto Elm Street sidewalk',
      category: 'garbage',
      department_id: 2,
      priority: 'medium',
      ward: 'Ward 2 (North)',
      location_lat: 37.9,
      location_lng: -122.5,
      link_as_duplicate_id: primary.body.id,
    });
  assert.equal(tooFar.status, 400);

  // Valid second reporter endorsement succeeds once and stores non-self-referencing link + real score
  const okEndorse = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${u2.body.access_token}`)
    .send({
      description: 'Overflowing garbage pile spilling onto Elm Street near corner',
      category: 'garbage',
      department_id: 2,
      priority: 'medium',
      ward: 'Ward 2 (North)',
      location_lat: 37.7801,
      location_lng: -122.4101,
      link_as_duplicate_id: primary.body.id,
    });
  assert.equal(okEndorse.status, 200);
  assert.equal(okEndorse.body.report_count, 2);

  const storedLink = await DuplicateLink.findOne({ complaint_id: primary.body.id });
  assert.ok(storedLink);
  assert.equal(storedLink.linked_complaint_id, null);
  assert.equal(storedLink.link_type, 'co_report');
  assert.ok(storedLink.similarity_score >= 0.5 && storedLink.similarity_score < 1);

  // Repeated endorsement by same user u2 rejected with 409
  const repeatEndorse = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${u2.body.access_token}`)
    .send({
      description: 'Overflowing garbage pile spilling onto Elm Street near corner',
      category: 'garbage',
      department_id: 2,
      priority: 'medium',
      ward: 'Ward 2 (North)',
      location_lat: 37.7801,
      location_lng: -122.4101,
      link_as_duplicate_id: primary.body.id,
    });
  assert.equal(repeatEndorse.status, 409);

  // Concurrent duplicate endorsements: only one succeeds per distinct user, count strictly consistent
  const [rA, rB] = await Promise.all([
    request(app)
      .post('/api/complaints/submit')
      .set('Authorization', `Bearer ${u3.body.access_token}`)
      .send({
        description: 'Large overflowing garbage pile spilling onto Elm Street sidewalk',
        category: 'garbage',
        department_id: 2,
        priority: 'medium',
        ward: 'Ward 2 (North)',
        location_lat: 37.78,
        location_lng: -122.41,
        link_as_duplicate_id: primary.body.id,
      }),
    request(app)
      .post('/api/complaints/submit')
      .set('Authorization', `Bearer ${u3.body.access_token}`)
      .send({
        description: 'Large overflowing garbage pile spilling onto Elm Street sidewalk',
        category: 'garbage',
        department_id: 2,
        priority: 'medium',
        ward: 'Ward 2 (North)',
        location_lat: 37.78,
        location_lng: -122.41,
        link_as_duplicate_id: primary.body.id,
      }),
  ]);
  const statuses = [rA.status, rB.status].sort();
  assert.deepEqual(statuses, [200, 409]);

  const refreshed = await Complaint.findOne({ id: primary.body.id });
  assert.equal(refreshed.report_count, 3);
});

test('Priority 1.4: Concurrent SLA escalations do not duplicate audits or overwrite resolved complaints', async () => {
  const futureCheck = new Date(Date.now() + 60 * 24 * 3600 * 1000);
  const resolvedBefore = await Complaint.findOne({ tracking_id: 'CR-2026-1005' });
  assert.equal(resolvedBefore.status, 'resolved');

  const [run1, run2] = await Promise.all([
    checkAndEscalateOverdueComplaints(futureCheck),
    checkAndEscalateOverdueComplaints(futureCheck),
  ]);

  assert.ok(run1.escalatedCount + run2.escalatedCount >= 1);

  // Resolved ticket must stay resolved!
  const resolvedAfter = await Complaint.findOne({ tracking_id: 'CR-2026-1005' });
  assert.equal(resolvedAfter.status, 'resolved');

  // Each escalated ticket must have at most ONE automated escalation audit record
  const target = await Complaint.findOne({ tracking_id: 'CR-2026-1006' });
  assert.equal(target.status, 'escalated');
  const escalationAudits = await ComplaintUpdate.countDocuments({
    complaint_id: target.id,
    actor_role: 'system',
    new_status: 'escalated',
  });
  assert.equal(escalationAudits, 1);
});

test('Priority 1.5: Image upload rejects spoofed bytes, extension mismatch, oversized dimensions, and sets nosniff', async () => {
  assert.equal(inspectImageBuffer(OVERSIZED_DIM_PNG).valid, false);
  assert.equal(inspectImageBuffer(Buffer.from('<html>evil</html>')).valid, false);

  const spoofedPng = await request(app)
    .post('/api/complaints/upload-photo')
    .attach('file', Buffer.from('not really a png'), { filename: 'fake.png', contentType: 'image/png' });
  assert.equal(spoofedPng.status, 400);

  const mismatchExt = await request(app)
    .post('/api/complaints/upload-photo')
    .attach('file', MINI_PNG, { filename: 'wrong.jpg', contentType: 'image/png' });
  assert.equal(mismatchExt.status, 400);

  const hugeDim = await request(app)
    .post('/api/complaints/upload-photo')
    .attach('file', OVERSIZED_DIM_PNG, { filename: 'bomb.png', contentType: 'image/png' });
  assert.equal(hugeDim.status, 400);
  assert.match(hugeDim.body.error, /dimensions/i);

  const validUpload = await request(app)
    .post('/api/complaints/upload-photo')
    .attach('file', MINI_PNG, { filename: 'real.png', contentType: 'image/png' });
  assert.equal(validUpload.status, 200);

  const served = await request(app).get(validUpload.body.image_url);
  assert.equal(served.status, 200);
  assert.equal(served.headers['x-content-type-options'], 'nosniff');
  assert.equal(served.headers['content-type'], 'image/png');
  assert.equal((await request(app).get('/uploads/../../package.json')).status, 404);
});

test('Priority 2.6-2.11: Auth attribution, embedding metadata, coord validation, status transitions, and separate photos', async () => {
  // 2.6 Spoofed user_id ignored for anonymous submission
  const anonSubmit = await request(app).post('/api/complaints/submit').send({
    description: 'Streetlight broken along Riverbank walkway',
    category: 'streetlight',
    department_id: 4,
    priority: 'medium',
    ward: 'Ward 5 (West)',
    user_id: 1,
  });
  assert.equal(anonSubmit.status, 201);
  assert.equal(anonSubmit.body.user_id, null);

  // 2.6 Explicit invalid Bearer token returns 401 on optional-auth endpoint
  const badAuthSubmit = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', 'Bearer invalid.jwt.token')
    .send({
      description: 'Another streetlight report',
      category: 'streetlight',
      department_id: 4,
      priority: 'medium',
      ward: 'Ward 5 (West)',
    });
  assert.equal(badAuthSubmit.status, 401);

  // 2.7 Embedding metadata persisted and hidden from JSON
  const stored = await Complaint.findOne({ id: anonSubmit.body.id }).select(
    '+embedding_model +embedding_version'
  );
  assert.equal(stored.embedding_model, 'deterministic-hash-64');
  assert.equal(stored.embedding_version, 'v1');
  assert.equal(anonSubmit.body.embedding_model, undefined);

  // 2.8 Coordinate validation & missing-coord ward safety
  assert.equal(isValidCoords(NaN, -122), false);
  assert.equal(isValidCoords(37, 200), false);
  const halfCoords = await request(app).post('/api/complaints/analyze').send({
    description: 'Half coords test pothole',
    location_lat: 37.77,
  });
  assert.equal(halfCoords.status, 400);

  const differentWardNoCoords = await findDuplicateComplaint({
    category: 'streetlight',
    text: 'Streetlight broken along Riverbank walkway',
    ward: 'Ward 1 (Central)',
    lat: null,
    lng: null,
  });
  assert.equal(differentWardNoCoords.duplicateComplaint, null);

  // 2.10 Invalid status transition out of terminal 'resolved' returns 409
  const adminLogin = await request(app).post('/api/auth/login').send({
    email: 'admin@civicresolve.gov',
    password: TEST_DEMO_PASSWORD,
  });
  const resolved = await Complaint.findOne({ tracking_id: 'CR-2026-1005' });
  const reopenAttempt = await request(app)
    .patch(`/api/staff/complaints/${resolved.id}/status`)
    .set('Authorization', `Bearer ${adminLogin.body.access_token}`)
    .send({ status: 'new', message: 'Reopening closed ticket' });
  assert.equal(reopenAttempt.status, 409);

  // 2.11 Preserve original evidence image_url separately from resolution_image_url
  const evPhoto = await request(app)
    .post('/api/complaints/upload-photo')
    .attach('file', MINI_PNG, { filename: 'evidence.png', contentType: 'image/png' });
  const resPhoto = await request(app)
    .post('/api/staff/upload-resolution-photo')
    .set('Authorization', `Bearer ${adminLogin.body.access_token}`)
    .attach('file', MINI_PNG, { filename: 'resolved.png', contentType: 'image/png' });

  const withEvidence = await request(app).post('/api/complaints/submit').send({
    description: 'Deep pothole near North Market gate requiring asphalt patch',
    category: 'pothole',
    department_id: 1,
    priority: 'high',
    ward: 'Ward 2 (North)',
    image_url: evPhoto.body.image_url,
  });
  assert.equal(withEvidence.status, 201);

  const patched = await request(app)
    .patch(`/api/staff/complaints/${withEvidence.body.id}/status`)
    .set('Authorization', `Bearer ${adminLogin.body.access_token}`)
    .send({
      status: 'resolved',
      message: 'Patched and verified',
      resolution_image_url: resPhoto.body.resolution_image_url,
    });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.image_url, evPhoto.body.image_url);
  assert.equal(patched.body.resolution_image_url, resPhoto.body.resolution_image_url);
});

test('Priority 2.9: Standalone DB compensation rolls back orphan Complaint if audit insert fails', async (t) => {
  const originalCreate = ComplaintUpdate.create;
  t.after(() => {
    ComplaintUpdate.create = originalCreate;
  });

  const beforeCount = await Complaint.countDocuments();
  ComplaintUpdate.create = async () => {
    throw new Error('Simulated audit write failure');
  };

  const res = await request(app).post('/api/complaints/submit').send({
    description: 'Rollback test pothole description on Elm',
    category: 'pothole',
    department_id: 1,
    priority: 'medium',
    ward: 'Ward 1 (Central)',
  });
  assert.equal(res.status, 500);
  assert.equal(await Complaint.countDocuments(), beforeCount);
});
