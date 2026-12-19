const bcrypt = require('bcryptjs');
const { validateEnv } = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { Department, User, Complaint, ComplaintUpdate } = require('../models');
const {
  generateDeterministicEmbedding,
  EMBEDDING_FALLBACK_MODEL,
  EMBEDDING_FALLBACK_VERSION,
} = require('../services/geminiService');

const DEPARTMENTS_DATA = [
  {
    name: 'Roads & Infrastructure Department',
    code: 'ROADS',
    contact_email: 'roads@civicresolve.gov',
    sla_hours_by_category: { pothole: 168, other: 120 },
  },
  {
    name: 'Waste Management Department',
    code: 'WASTE',
    contact_email: 'waste@civicresolve.gov',
    sla_hours_by_category: { garbage: 48, other: 72 },
  },
  {
    name: 'Water & Sanitation Department',
    code: 'WATER',
    contact_email: 'water@civicresolve.gov',
    sla_hours_by_category: { water: 24, sanitation: 48, other: 72 },
  },
  {
    name: 'Electrical & Power Department',
    code: 'ELEC',
    contact_email: 'elec@civicresolve.gov',
    sla_hours_by_category: { electricity: 24, streetlight: 72, other: 72 },
  },
  {
    name: 'Health & Public Hygiene Department',
    code: 'HEALTH',
    contact_email: 'health@civicresolve.gov',
    sla_hours_by_category: { sanitation: 48, other: 72 },
  },
];

const USERS_DATA = [
  {
    email: 'admin@civicresolve.gov',
    name: 'Chief Administrator',
    role: 'admin',
    ward: 'City Headquarters',
    dept_code: null,
  },
  {
    email: 'staff@civicresolve.gov',
    name: 'Officer Marcus Vance',
    role: 'staff',
    ward: 'Ward 1 (Central)',
    dept_code: 'ROADS',
  },
  {
    email: 'waste.staff@civicresolve.gov',
    name: 'Supervisor Elena Rostova',
    role: 'staff',
    ward: 'Ward 2 (North)',
    dept_code: 'WASTE',
  },
  {
    email: 'citizen@civicresolve.gov',
    name: 'Jane Citizen',
    role: 'citizen',
    ward: 'Ward 1 (Central)',
    dept_code: null,
  },
];

const SAMPLE_COMPLAINTS = [
  {
    tracking_id: 'CR-2026-1001',
    title: 'Severe Pothole blocking traffic on Main Street',
    description:
      'A huge, 8-inch deep pothole near the central metro station entrance is damaging vehicle tires and forcing cars to swerve into oncoming traffic.',
    category: 'pothole',
    dept_code: 'ROADS',
    ward: 'Ward 1 (Central)',
    lat: 37.7749,
    lng: -122.4194,
    address: '742 Main Street near Metro Gate 3',
    status: 'in_progress',
    priority: 'high',
    report_count: 3,
    days_ago: 3,
    sla_hours: 168,
  },
  {
    tracking_id: 'CR-2026-1002',
    title: 'Overflowing Commercial Trash Bins on 4th Avenue',
    description:
      'Garbage has not been collected for 4 days. Waste is spilling onto the sidewalk causing a severe foul odor and attracting stray animals.',
    category: 'garbage',
    dept_code: 'WASTE',
    ward: 'Ward 2 (North)',
    lat: 37.7833,
    lng: -122.4167,
    address: '402 4th Ave Commercial Strip',
    status: 'escalated',
    priority: 'critical',
    report_count: 6,
    days_ago: 5,
    sla_hours: 48,
  },
  {
    tracking_id: 'CR-2026-1003',
    title: 'Clean Water Pipeline Leak on Oak Street',
    description:
      'Clean drinking water leaking continuously from an underground main pipe connection. Water flooding neighbor driveways.',
    category: 'water',
    dept_code: 'WATER',
    ward: 'Ward 3 (East)',
    lat: 37.7695,
    lng: -122.4467,
    address: '128 Oak Street',
    status: 'assigned',
    priority: 'high',
    report_count: 2,
    days_ago: 1,
    sla_hours: 24,
  },
  {
    tracking_id: 'CR-2026-1004',
    title: 'Hanging Exposed Wire on Power Pole',
    description:
      'Loose electrical wire hanging dangerously low near the elementary school walkway. Risk of electrical shock to pedestrians.',
    category: 'electricity',
    dept_code: 'ELEC',
    ward: 'Ward 4 (South)',
    lat: 37.751,
    lng: -122.418,
    address: '880 South School Road',
    status: 'in_progress',
    priority: 'critical',
    report_count: 4,
    days_ago: 1,
    sla_hours: 24,
  },
  {
    tracking_id: 'CR-2026-1005',
    title: 'Streetlight Blackout in Park Alleyway',
    description:
      'Three consecutive streetlights are out along the public pedestrian park path. The alley is completely dark at night.',
    category: 'streetlight',
    dept_code: 'ELEC',
    ward: 'Ward 1 (Central)',
    lat: 37.776,
    lng: -122.422,
    address: 'Lincoln Park Alley Pathway',
    status: 'resolved',
    priority: 'medium',
    report_count: 1,
    days_ago: 4,
    sla_hours: 72,
  },
  {
    tracking_id: 'CR-2026-1006',
    title: 'Unsanitary Sewage Backup in Residential Drain',
    description:
      'Open public storm drain clogged with debris causing sewage backup and stagnant water pools.',
    category: 'sanitation',
    dept_code: 'HEALTH',
    ward: 'Ward 5 (West)',
    lat: 37.76,
    lng: -122.435,
    address: '310 Sunset Boulevard Drain #4',
    status: 'new',
    priority: 'high',
    report_count: 1,
    days_ago: 0,
    sla_hours: 48,
  },
  {
    tracking_id: 'CR-2026-1007',
    title: 'Cracked Sidewalk Concrete Hazard',
    description:
      'Raised tree root has cracked concrete slab by 4 inches. Elderly citizen tripped yesterday.',
    category: 'pothole',
    dept_code: 'ROADS',
    ward: 'Ward 2 (North)',
    lat: 37.789,
    lng: -122.408,
    address: '520 Pine Street',
    status: 'assigned',
    priority: 'medium',
    report_count: 1,
    days_ago: 2,
    sla_hours: 168,
  },
  {
    tracking_id: 'CR-2026-1008',
    title: 'Uncollected Illegal Dump Site',
    description:
      'Old mattresses, construction drywall debris dumped illegally in vacant lot behind shopping center.',
    category: 'garbage',
    dept_code: 'WASTE',
    ward: 'Ward 3 (East)',
    lat: 37.765,
    lng: -122.4,
    address: 'Behind 104 East Mall',
    status: 'resolved',
    priority: 'medium',
    report_count: 2,
    days_ago: 6,
    sla_hours: 48,
  },
];

function addHours(date, hours) {
  return new Date(date.getTime() + hours * 3600 * 1000);
}

function subtractDays(date, days) {
  return new Date(date.getTime() - days * 24 * 3600 * 1000);
}

/**
 * Idempotently seeds departments, demo users, sample complaints, and audit updates.
 * Never deletes or overwrites existing records.
 */
async function seedDatabase(options = {}) {
  const demoPassword = options.demoPassword ?? process.env.SEED_DEMO_PASSWORD;
  if (!demoPassword || typeof demoPassword !== 'string' || demoPassword.trim().length < 6) {
    throw new Error(
      'SEED_DEMO_PASSWORD environment variable (min 6 characters) is required to run database seeding'
    );
  }

  const summary = {
    departmentsCreated: 0,
    usersCreated: 0,
    complaintsCreated: 0,
    updatesCreated: 0,
  };

  // 1. Departments
  const deptMap = {};
  for (const d of DEPARTMENTS_DATA) {
    let dept = await Department.findOne({ code: d.code });
    if (!dept) {
      dept = await Department.create(d);
      summary.departmentsCreated += 1;
    }
    deptMap[d.code] = dept;
  }

  // 2. Demo Users
  const passwordHash = await bcrypt.hash(demoPassword, 10);
  const userMap = {};
  for (const u of USERS_DATA) {
    let user = await User.findOne({ email: u.email.toLowerCase() });
    if (!user) {
      const dept = u.dept_code ? deptMap[u.dept_code] : null;
      user = await User.create({
        email: u.email,
        name: u.name,
        password_hash: passwordHash,
        role: u.role,
        ward: u.ward,
        department_id: dept ? dept.id : null,
        department_ref: dept ? dept._id : null,
      });
      summary.usersCreated += 1;
    }
    userMap[u.email] = user;
  }

  // 3. Sample Complaints + Audit Updates
  const now = new Date();
  const citizenUser = userMap['citizen@civicresolve.gov'];

  for (const item of SAMPLE_COMPLAINTS) {
    const existing = await Complaint.findOne({ tracking_id: item.tracking_id });
    if (existing) {
      continue;
    }

    const dept = deptMap[item.dept_code];
    const created = subtractDays(now, item.days_ago);
    const slaDeadline = addHours(created, item.sla_hours);
    const updated =
      item.status === 'resolved'
        ? addHours(created, 24)
        : item.status === 'escalated'
          ? addHours(slaDeadline, 1)
          : item.status === 'in_progress'
            ? addHours(created, 12)
            : item.status === 'assigned'
              ? addHours(created, 4)
              : created;

    const complaint = await Complaint.create({
      tracking_id: item.tracking_id,
      user_id: citizenUser ? citizenUser.id : null,
      user_ref: citizenUser ? citizenUser._id : null,
      title: item.title,
      description: item.description,
      category: item.category,
      department_id: dept.id,
      department_ref: dept._id,
      department_name: dept.name,
      ward: item.ward,
      location_lat: item.lat,
      location_lng: item.lng,
      location_address: item.address,
      image_url: null,
      resolution_image_url: null,
      status: item.status,
      priority: item.priority,
      report_count: item.report_count,
      endorsed_by: citizenUser ? [`user:${citizenUser.id}`] : [],
      similarity_vector: generateDeterministicEmbedding(item.description),
      embedding_model: EMBEDDING_FALLBACK_MODEL,
      embedding_version: EMBEDDING_FALLBACK_VERSION,
      sla_deadline: slaDeadline,
      ai_justification: `Categorized as ${item.category.toUpperCase()} and routed to ${dept.name} by CivicResolve baseline seed.`,
      photo_analysis: null,
      created_at: created,
      updated_at: updated,
    });
    // Preserve historical seed timestamps (bypass Mongoose automatic updatedAt overwrite)
    await Complaint.collection.updateOne(
      { _id: complaint._id },
      { $set: { created_at: created, updated_at: updated } }
    );
    summary.complaintsCreated += 1;

    const updatesToCreate = [
      {
        complaint_id: complaint.id,
        complaint_ref: complaint._id,
        actor_name: 'Jane Citizen',
        actor_role: 'citizen',
        old_status: null,
        new_status: 'new',
        message: `Complaint lodged via CivicResolve portal and auto-routed to ${dept.name}.`,
        timestamp: created,
      },
    ];

    if (['assigned', 'in_progress', 'resolved', 'escalated'].includes(item.status)) {
      updatesToCreate.push({
        complaint_id: complaint.id,
        complaint_ref: complaint._id,
        actor_name: 'Officer Marcus Vance (Staff)',
        actor_role: 'staff',
        old_status: 'new',
        new_status: 'assigned',
        message: 'Complaint acknowledged and assigned to field response unit.',
        timestamp: addHours(created, 4),
      });
    }

    if (['in_progress', 'resolved', 'escalated'].includes(item.status)) {
      updatesToCreate.push({
        complaint_id: complaint.id,
        complaint_ref: complaint._id,
        actor_name: 'Field Crew Alpha',
        actor_role: 'staff',
        old_status: 'assigned',
        new_status: 'in_progress',
        message: 'Maintenance crew dispatched to location. Work underway.',
        timestamp: addHours(created, 12),
      });
    }

    if (item.status === 'resolved') {
      updatesToCreate.push({
        complaint_id: complaint.id,
        complaint_ref: complaint._id,
        actor_name: 'Supervisor Elena Rostova',
        actor_role: 'staff',
        old_status: 'in_progress',
        new_status: 'resolved',
        message: 'Resolution complete. Site inspected, cleaned, and verified by supervisor.',
        timestamp: addHours(created, 24),
      });
    }

    if (item.status === 'escalated') {
      updatesToCreate.push({
        complaint_id: complaint.id,
        complaint_ref: complaint._id,
        actor_name: 'SLA Escalation Engine',
        actor_role: 'system',
        old_status: 'in_progress',
        new_status: 'escalated',
        message: `[AUTOMATED ESCALATION]: SLA Deadline breached by 3 days. Priority crew dispatch required for ${item.ward}.`,
        timestamp: addHours(slaDeadline, 1),
      });
    }

    for (const u of updatesToCreate) {
      await ComplaintUpdate.create(u);
      summary.updatesCreated += 1;
    }
  }

  return summary;
}

async function runCli() {
  const env = validateEnv(process.env, { requireDb: true, requireJwt: false });
  await connectDB(env.MONGODB_URI);
  try {
    const summary = await seedDatabase();
    console.log('CivicResolve seed completed:', summary);
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error(`Database seeding failed: ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  seedDatabase,
  DEPARTMENTS_DATA,
  USERS_DATA,
  SAMPLE_COMPLAINTS,
};
