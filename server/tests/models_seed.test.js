const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const {
  Department,
  User,
  Complaint,
  ComplaintUpdate,
  DuplicateLink,
} = require('../models');
const { seedDatabase } = require('../utils/seed');

let mongoServer;
const TEST_JWT_SECRET = 'isolated-test-jwt-secret-key-2026-phase3';
const TEST_DEMO_PASSWORD = 'demo-seed-password-123';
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

test('Numeric IDs increment atomically and preserve snake_case JSON contracts', async () => {
  const dept = await Department.create({
    name: 'Test Parks Department',
    code: 'PARKS',
    contact_email: 'parks@civicresolve.gov',
    sla_hours_by_category: { other: 96 },
  });
  assert.equal(typeof dept.id, 'number');
  assert.equal(dept.id, 1);

  const deptJson = dept.toJSON();
  assert.equal(deptJson._id, undefined);
  assert.deepEqual(deptJson.sla_hours_by_category, { other: 96 });
  assert.equal(deptJson.contact_email, 'parks@civicresolve.gov');

  const user = await User.create({
    email: 'numeric-check@civicresolve.gov',
    name: 'Numeric Check',
    password_hash: 'hashed-value-placeholder',
    role: 'citizen',
    ward: 'Ward 1',
    department_id: null,
  });
  assert.equal(typeof user.id, 'number');
  assert.equal(user.id, 1);

  const userJson = user.toJSON();
  assert.equal(userJson._id, undefined);
  assert.equal(userJson.password_hash, undefined);
  assert.ok('created_at' in userJson);

  const complaint = await Complaint.create({
    tracking_id: 'CR-2026-9001',
    user_id: user.id,
    user_ref: user._id,
    title: 'Fallen branch in park',
    description: 'Large tree branch blocking walkway',
    category: 'other',
    department_id: dept.id,
    department_ref: dept._id,
    department_name: dept.name,
    ward: 'Ward 1',
    sla_deadline: new Date(Date.now() + 3600 * 1000),
    similarity_vector: [0.5, 0.5],
  });
  assert.equal(typeof complaint.id, 'number');
  assert.equal(complaint.id, 1);

  const update = await ComplaintUpdate.create({
    complaint_id: complaint.id,
    complaint_ref: complaint._id,
    actor_name: 'Numeric Check',
    actor_role: 'citizen',
    old_status: null,
    new_status: 'new',
    message: 'Initial report created',
  });
  assert.equal(typeof update.id, 'number');

  const complaint2 = await Complaint.create({
    tracking_id: 'CR-2026-9002',
    user_id: user.id,
    user_ref: user._id,
    title: 'Second fallen branch in park',
    description: 'Another large tree branch blocking walkway',
    category: 'other',
    department_id: dept.id,
    department_ref: dept._id,
    department_name: dept.name,
    ward: 'Ward 1',
    sla_deadline: new Date(Date.now() + 3600 * 1000),
    similarity_vector: [0.5, 0.5],
  });

  const dup = await DuplicateLink.create({
    complaint_id: complaint.id,
    linked_complaint_id: complaint2.id,
    complaint_ref: complaint._id,
    linked_complaint_ref: complaint2._id,
    link_type: 'duplicate_complaint',
    similarity_score: 0.91,
  });
  assert.equal(typeof dup.id, 'number');

  const populated = await Complaint.findOne({ id: complaint.id }).populate('updates');
  const complaintJson = populated.toJSON();
  assert.equal(complaintJson._id, undefined);
  assert.equal(complaintJson.similarity_vector, undefined);
  assert.equal(complaintJson.department_id, dept.id);
  assert.equal(complaintJson.user_id, user.id);
  assert.equal(Array.isArray(complaintJson.updates), true);
  assert.equal(complaintJson.updates.length, 1);
  assert.equal(complaintJson.updates[0].new_status, 'new');
});

test('Repeatable database seeding creates baseline data once and never duplicates or deletes', async () => {
  await assert.rejects(
    () => seedDatabase({ demoPassword: '' }),
    /SEED_DEMO_PASSWORD/
  );

  const firstRun = await seedDatabase({ demoPassword: TEST_DEMO_PASSWORD });
  assert.equal(firstRun.departmentsCreated, 5);
  assert.equal(firstRun.usersCreated, 4);
  assert.equal(firstRun.complaintsCreated, 8);
  assert.ok(firstRun.updatesCreated >= 8);

  const deptCountAfterFirst = await Department.countDocuments();
  const userCountAfterFirst = await User.countDocuments();
  const complaintCountAfterFirst = await Complaint.countDocuments();
  const updateCountAfterFirst = await ComplaintUpdate.countDocuments();

  const secondRun = await seedDatabase({ demoPassword: TEST_DEMO_PASSWORD });
  assert.deepEqual(secondRun, {
    departmentsCreated: 0,
    usersCreated: 0,
    complaintsCreated: 0,
    updatesCreated: 0,
  });

  // Pre-existing custom records remain untouched
  assert.equal(await Department.countDocuments(), deptCountAfterFirst);
  assert.equal(await User.countDocuments(), userCountAfterFirst);
  assert.equal(await Complaint.countDocuments(), complaintCountAfterFirst);
  assert.equal(await ComplaintUpdate.countDocuments(), updateCountAfterFirst);
  assert.ok(await Department.findOne({ code: 'PARKS' }));
  assert.ok(await Complaint.findOne({ tracking_id: 'CR-2026-9001' }));

  // Seeded staff account can log in with configured demo password and carries numeric department_id
  const loginRes = await request(app).post('/api/auth/login').send({
    email: 'staff@civicresolve.gov',
    password: TEST_DEMO_PASSWORD,
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.body.user.role, 'staff');
  assert.equal(typeof loginRes.body.user.department_id, 'number');
  assert.equal(loginRes.body.user.password_hash, undefined);

  // Freshly seeded resolved complaints preserve 24-hour resolution timestamps for analytics
  const analyticsRes = await request(app).get('/api/analytics/summary');
  assert.equal(analyticsRes.status, 200);
  assert.equal(analyticsRes.body.avg_resolution_hours, 24);
});
