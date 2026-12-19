const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const { Complaint, DuplicateLink } = require('../models');
const { seedDatabase } = require('../utils/seed');
const { GeminiService } = require('../services/geminiService');
const { checkAndEscalateOverdueComplaints } = require('../services/slaService');

let mongoServer;
let tempUploadDir;
let previousJwtSecret;
let previousGeminiKey;
let previousUploadDir;

const TEST_JWT_SECRET = 'isolated-phase4-jwt-secret-key-2026';
const TEST_DEMO_PASSWORD = 'demo-password-phase4';

// Minimal valid 1x1 PNG bytes
const MINI_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

test.before(async () => {
  previousJwtSecret = process.env.JWT_SECRET;
  previousGeminiKey = process.env.GEMINI_API_KEY;
  previousUploadDir = process.env.UPLOAD_DIR;

  tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'civicresolve-uploads-'));
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.GEMINI_API_KEY = '';
  process.env.UPLOAD_DIR = tempUploadDir;

  mongoServer = await MongoMemoryServer.create({
    instance: { launchTimeout: 30000 },
  });
  await mongoose.connect(mongoServer.getUri());
});

test.after(async () => {
  if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousJwtSecret;

  if (previousGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = previousGeminiKey;

  if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
  else process.env.UPLOAD_DIR = previousUploadDir;

  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
  if (tempUploadDir && fs.existsSync(tempUploadDir)) {
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  }
});

test('GET /api/analytics/summary returns zeroed summary on empty database', async () => {
  const res = await request(app).get('/api/analytics/summary');
  assert.equal(res.status, 200);
  assert.equal(res.body.total_complaints, 0);
  assert.equal(res.body.resolved_count, 0);
  assert.equal(res.body.sla_breach_rate, 0);
  assert.equal(res.body.avg_resolution_hours, 0);
  assert.deepEqual(res.body.by_category, {});
});

test('AI deterministic heuristic fallback classifies categories, priorities, and photo notice', async () => {
  const svc = new GeminiService();

  const photoFallback = await svc.classifyComplaint('Pothole on Main Street', Buffer.from('img'));
  assert.equal(photoFallback.category, 'pothole');
  assert.equal(photoFallback.department_code, 'ROADS');
  assert.match(photoFallback.photo_analysis_summary, /unavailable/i);

  const streetlight = await svc.classifyComplaint('Broken streetlight on park lane');
  assert.equal(streetlight.category, 'streetlight');
  assert.equal(streetlight.department_code, 'ELEC');
  assert.equal(streetlight.photo_analysis_summary, null);

  const liveWire = await svc.classifyComplaint('Hanging live wire sparking near school');
  assert.equal(liveWire.category, 'electricity');
  assert.equal(liveWire.priority, 'critical');
  assert.equal(liveWire.department_code, 'ELEC');
});

test('Photo upload validates file type/size and serves uploaded image statically', async () => {
  const badType = await request(app)
    .post('/api/complaints/upload-photo')
    .attach('file', Buffer.from('not an image'), { filename: 'notes.txt', contentType: 'text/plain' });
  assert.equal(badType.status, 400);
  assert.equal(badType.body.success, false);

  const missingFile = await request(app).post('/api/complaints/upload-photo');
  assert.equal(missingFile.status, 400);

  const ok = await request(app)
    .post('/api/complaints/upload-photo')
    .attach('file', MINI_PNG, { filename: 'evidence.png', contentType: 'image/png' });
  assert.equal(ok.status, 200);
  assert.match(ok.body.image_url, /^\/uploads\/[a-f0-9]+\.png$/);

  const served = await request(app).get(ok.body.image_url);
  assert.equal(served.status, 200);
  assert.equal(served.headers['cross-origin-resource-policy'], 'cross-origin');
});

test('Full complaint lifecycle: seed, analyze, submit, duplicate detection, and track', async () => {
  await seedDatabase({ demoPassword: TEST_DEMO_PASSWORD });

  const citizenLogin = await request(app).post('/api/auth/login').send({
    email: 'citizen@civicresolve.gov',
    password: TEST_DEMO_PASSWORD,
  });
  assert.equal(citizenLogin.status, 200);
  const citizenToken = citizenLogin.body.access_token;

  // 1. Analyze novel issue
  const analyzeRes = await request(app).post('/api/complaints/analyze').send({
    description: 'Deep dangerous pothole blocking two lanes near downtown station',
    ward: 'Ward 1 (Central)',
    location_lat: 37.7749,
    location_lng: -122.4194,
    location_address: 'Downtown Station',
  });
  assert.equal(analyzeRes.status, 200);
  assert.equal(analyzeRes.body.predicted_category, 'pothole');
  assert.equal(analyzeRes.body.predicted_priority, 'high');
  assert.equal(typeof analyzeRes.body.predicted_department_id, 'number');

  // 2. Submit new complaint as authenticated citizen
  const uniqueDesc = 'Burst water main gushing clean drinking water near Maple Plaza';
  const submitRes = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      description: uniqueDesc,
      category: 'water',
      department_id: 3,
      priority: 'critical',
      ward: 'Ward 3 (East)',
      location_lat: 37.771,
      location_lng: -122.441,
      location_address: 'Maple Plaza',
      ai_justification: 'Water burst detected.',
    });
  assert.equal(submitRes.status, 201);
  assert.match(submitRes.body.tracking_id, /^CR-\d{4}-\d{4,}$/);
  assert.equal(submitRes.body.status, 'new');
  assert.equal(submitRes.body.report_count, 1);
  assert.equal(submitRes.body.user_id, citizenLogin.body.user.id);
  assert.equal(submitRes.body.updates.length, 1);

  // 3. Track complaint (case-insensitive)
  const trackRes = await request(app).get(
    `/api/complaints/track/${submitRes.body.tracking_id.toLowerCase()}`
  );
  assert.equal(trackRes.status, 200);
  assert.equal(trackRes.body.tracking_id, submitRes.body.tracking_id);
  assert.equal(trackRes.body.updates.length, 1);

  const missingTrack = await request(app).get('/api/complaints/track/CR-2026-0000');
  assert.equal(missingTrack.status, 404);

  // 4. Analyze near-identical complaint within 500m -> detects duplicate
  const dupAnalyze = await request(app).post('/api/complaints/analyze').send({
    description: uniqueDesc,
    ward: 'Ward 3 (East)',
    location_lat: 37.7712,
    location_lng: -122.4412,
  });
  assert.equal(dupAnalyze.status, 200);
  assert.equal(dupAnalyze.body.is_duplicate, true);
  assert.equal(dupAnalyze.body.existing_complaint_id, submitRes.body.id);
  assert.equal(dupAnalyze.body.existing_tracking_id, submitRes.body.tracking_id);
  assert.ok(dupAnalyze.body.similarity_score >= 0.8);

  // 5. Link as co-reporter using a second distinct citizen account
  const coCitizenReg = await request(app).post('/api/auth/register').send({
    email: 'second.citizen@civicresolve.gov',
    name: 'Second Citizen',
    password: 'StrongPassword123',
    ward: 'Ward 3 (East)',
  });
  assert.equal(coCitizenReg.status, 201);
  const secondCitizenToken = coCitizenReg.body.access_token;

  const coReportRes = await request(app)
    .post('/api/complaints/submit')
    .set('Authorization', `Bearer ${secondCitizenToken}`)
    .send({
      description: 'Second report for Maple Plaza water main burst',
      category: 'water',
      department_id: 3,
      priority: 'critical',
      ward: 'Ward 3 (East)',
      link_as_duplicate_id: submitRes.body.id,
    });
  assert.equal(coReportRes.status, 200);
  assert.equal(coReportRes.body.report_count, 2);
  assert.equal(coReportRes.body.updates.length, 2);
  assert.equal(await DuplicateLink.countDocuments({ complaint_id: submitRes.body.id }), 1);
});

test('Staff dashboard enforces RBAC, department isolation, status updates, and resolution photo uploads', async () => {
  const citizenLogin = await request(app).post('/api/auth/login').send({
    email: 'citizen@civicresolve.gov',
    password: TEST_DEMO_PASSWORD,
  });
  const roadsStaffLogin = await request(app).post('/api/auth/login').send({
    email: 'staff@civicresolve.gov',
    password: TEST_DEMO_PASSWORD,
  });
  const adminLogin = await request(app).post('/api/auth/login').send({
    email: 'admin@civicresolve.gov',
    password: TEST_DEMO_PASSWORD,
  });

  // Unauthenticated & citizen blocked
  assert.equal((await request(app).get('/api/staff/complaints')).status, 401);
  assert.equal(
    (
      await request(app)
        .get('/api/staff/complaints')
        .set('Authorization', `Bearer ${citizenLogin.body.access_token}`)
    ).status,
    403
  );

  // Roads staff only sees Roads department complaints
  const roadsList = await request(app)
    .get('/api/staff/complaints')
    .set('Authorization', `Bearer ${roadsStaffLogin.body.access_token}`);
  assert.equal(roadsList.status, 200);
  assert.ok(roadsList.body.length >= 2);
  assert.ok(
    roadsList.body.every((c) => c.department_id === roadsStaffLogin.body.user.department_id)
  );

  // Admin sees complaints across all departments
  const adminList = await request(app)
    .get('/api/staff/complaints?sort_by=sla_deadline')
    .set('Authorization', `Bearer ${adminLogin.body.access_token}`);
  assert.equal(adminList.status, 200);
  assert.ok(adminList.body.length >= 9);

  // Roads staff cannot update Waste complaint (cross-department 403)
  const wasteComplaint = await Complaint.findOne({ tracking_id: 'CR-2026-1002' });
  const crossDeptPatch = await request(app)
    .patch(`/api/staff/complaints/${wasteComplaint.id}/status`)
    .set('Authorization', `Bearer ${roadsStaffLogin.body.access_token}`)
    .send({ status: 'in_progress', message: 'Trying another dept' });
  assert.equal(crossDeptPatch.status, 403);

  // Staff upload resolution photo
  const resPhoto = await request(app)
    .post('/api/staff/upload-resolution-photo')
    .set('Authorization', `Bearer ${roadsStaffLogin.body.access_token}`)
    .attach('file', MINI_PNG, { filename: 'fixed.png', contentType: 'image/png' });
  assert.equal(resPhoto.status, 200);
  assert.match(resPhoto.body.resolution_image_url, /^\/uploads\/[a-f0-9]+\.png$/);

  // Roads staff updates Roads complaint (short note triggers auto-drafted citizen update)
  const roadsComplaint = await Complaint.findOne({ tracking_id: 'CR-2026-1001' });
  const originalImageUrl = roadsComplaint.image_url;
  const patchRes = await request(app)
    .patch(`/api/staff/complaints/${roadsComplaint.id}/status`)
    .set('Authorization', `Bearer ${roadsStaffLogin.body.access_token}`)
    .send({
      status: 'resolved',
      message: 'ok',
      resolution_image_url: resPhoto.body.resolution_image_url,
    });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.body.status, 'resolved');
  assert.equal(patchRes.body.image_url, originalImageUrl);
  assert.equal(patchRes.body.resolution_image_url, resPhoto.body.resolution_image_url);
  const latestUpdate = patchRes.body.updates[patchRes.body.updates.length - 1];
  assert.equal(latestUpdate.new_status, 'resolved');
  assert.match(latestUpdate.message, /CR-2026-1001/);
});

test('Analytics summary aggregates populated MongoDB complaints accurately', async () => {
  const res = await request(app).get('/api/analytics/summary');
  assert.equal(res.status, 200);
  assert.ok(res.body.total_complaints >= 9);
  assert.ok(res.body.resolved_count >= 3);
  assert.ok(res.body.escalated_count >= 1);
  assert.equal(typeof res.body.sla_breach_rate, 'number');
  assert.equal(typeof res.body.avg_resolution_hours, 'number');
  assert.ok(res.body.by_category.pothole >= 2);
  assert.ok(res.body.by_department['Roads & Infrastructure Department'] >= 2);
});

test('SLA monitoring escalates overdue open complaints and records audit entries', async () => {
  const futureCheck = new Date(Date.now() + 30 * 24 * 3600 * 1000);
  const result = await checkAndEscalateOverdueComplaints(futureCheck);
  assert.ok(result.escalatedCount >= 1);

  const openLeft = await Complaint.countDocuments({
    status: { $in: ['new', 'assigned', 'in_progress'] },
    sla_deadline: { $lt: futureCheck },
  });
  assert.equal(openLeft, 0);

  const tracked = await request(app).get('/api/complaints/track/CR-2026-1006');
  assert.equal(tracked.status, 200);
  assert.equal(tracked.body.status, 'escalated');
  const lastMsg = tracked.body.updates[tracked.body.updates.length - 1].message;
  assert.match(lastMsg, /\[AUTOMATED ESCALATION\]/);
});
