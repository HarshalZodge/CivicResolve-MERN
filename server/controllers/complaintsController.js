const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Complaint, ComplaintUpdate, Department, DuplicateLink } = require('../models');
const { geminiService, CATEGORY_DEPT_MAP } = require('../services/geminiService');
const {
  findDuplicateComplaint,
  cosineSimilarity,
  calculateDistanceMeters,
  isValidCoords,
  areEmbeddingsCompatible,
} = require('../services/duplicateService');
const { resolveUploadedFilePath, isValidUploadUrl } = require('../middleware/upload');
const { withTransaction } = require('../utils/transaction');

const OPEN_STATUSES = ['new', 'assigned', 'in_progress', 'escalated'];
const CO_REPORT_SIMILARITY_THRESHOLD = 0.5;

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function timingSafeHexEqual(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string' || hexA.length !== hexB.length) {
    return false;
  }
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
  } catch {
    return false;
  }
}

function buildReporterKey(req) {
  if (req.user) {
    return `user:${req.user.id}`;
  }
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const ua = typeof req.get === 'function' ? req.get('user-agent') || '' : '';
  const digest = crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 24);
  return `anon:${digest}`;
}

function formatDepartmentName(dept, category) {
  if (dept && dept.name) return dept.name;
  return CATEGORY_DEPT_MAP[category]?.name || 'General Civic Services';
}

async function generateUniqueTrackingId() {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 25; attempt += 1) {
    // 12 CSPRNG digits (~40 bits entropy) — unpredictable and compatible with CR-YYYY-<digits>
    const high = crypto.randomInt(100000, 1000000);
    const low = crypto.randomInt(100000, 1000000);
    const trackingId = `CR-${year}-${high}${low}`;
    const exists = await Complaint.exists({ tracking_id: trackingId });
    if (!exists) {
      return trackingId;
    }
  }
  const randHex = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `CR-${year}-${randHex}`;
}

async function attachDepartmentAndUpdates(complaint, session = null) {
  if (!complaint.department_name) {
    const deptQuery = Department.findOne({ id: complaint.department_id });
    if (session) deptQuery.session(session);
    const dept = await deptQuery;
    complaint.department_name = formatDepartmentName(dept, complaint.category);
  }
  await complaint.populate({
    path: 'updates',
    options: { sort: { timestamp: 1 } },
  });
  return complaint.toJSON();
}

function toPublicComplaintView(serialized) {
  const pub = { ...serialized };
  delete pub.user_id;
  delete pub.location_lat;
  delete pub.location_lng;
  delete pub.location_address;
  delete pub.photo_analysis;

  if (Array.isArray(pub.updates)) {
    pub.updates = pub.updates.map((entry) => {
      const safeEntry = { ...entry };
      if (safeEntry.actor_role === 'citizen') {
        safeEntry.actor_name =
          typeof safeEntry.message === 'string' &&
          safeEntry.message.startsWith('Co-reporter added!')
            ? 'Citizen (Co-Reporter)'
            : 'Citizen';
      }
      if (
        typeof safeEntry.message === 'string' &&
        safeEntry.message.startsWith('Co-reporter added!')
      ) {
        const countMatch = safeEntry.message.match(/Report count increased to \d+\./);
        safeEntry.message = countMatch
          ? `Co-reporter added! Additional citizen report recorded. ${countMatch[0]}`
          : 'Co-reporter added! Additional citizen report recorded.';
      }
      return safeEntry;
    });
  }

  return pub;
}

function canViewFullComplaint(req, complaint) {
  if (req.user) {
    if (req.user.role === 'admin') return true;
    if (
      req.user.role === 'staff' &&
      Number.isInteger(req.user.department_id) &&
      req.user.department_id === complaint.department_id
    ) {
      return true;
    }
    if (complaint.user_id !== null && req.user.id === complaint.user_id) {
      return true;
    }
  }

  const providedToken =
    (typeof req.get === 'function' && req.get('x-tracking-token')) ||
    (typeof req.query?.token === 'string' ? req.query.token : '');

  if (providedToken && complaint.tracking_token_hash) {
    return timingSafeHexEqual(hashToken(providedToken.trim()), complaint.tracking_token_hash);
  }

  return false;
}

function uploadPhoto(req, res) {
  return res.status(200).json({
    image_url: `/uploads/${req.file.filename}`,
  });
}

async function analyzeComplaint(req, res, next) {
  try {
    const { description, ward, location_lat, location_lng, location_address, image_url } = req.body;

    if (image_url && !isValidUploadUrl(image_url)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid image_url format',
        detail: 'image_url must reference a valid uploaded image',
      });
    }

    let imageBytes = null;
    let mimeType = 'image/jpeg';
    if (image_url) {
      const localPath = resolveUploadedFilePath(image_url);
      if (localPath) {
        imageBytes = fs.readFileSync(localPath);
        if (path.extname(localPath).toLowerCase() === '.png') {
          mimeType = 'image/png';
        }
      }
    }

    const classification = await geminiService.classifyComplaint(
      description,
      imageBytes,
      mimeType
    );

    const category = classification.category;
    const deptCode = classification.department_code;

    let department = await Department.findOne({ code: deptCode });
    if (!department) {
      department = await Department.findOne().sort({ id: 1 });
    }

    const deptId = department ? department.id : 1;
    const deptName = department ? department.name : classification.department_name;

    const { duplicateComplaint, similarityScore } = await findDuplicateComplaint({
      category,
      text: description,
      ward: ward || null,
      lat: typeof location_lat === 'number' ? location_lat : null,
      lng: typeof location_lng === 'number' ? location_lng : null,
      maxDistanceMeters: 500.0,
      similarityThreshold: 0.8,
    });

    const isDuplicate = duplicateComplaint !== null;

    return res.status(200).json({
      predicted_category: category,
      predicted_department_id: deptId,
      predicted_department_name: deptName,
      predicted_priority: classification.priority,
      extracted_location: classification.extracted_location || location_address || null,
      photo_analysis_summary: classification.photo_analysis_summary,
      ai_justification: classification.ai_justification,
      is_duplicate: isDuplicate,
      existing_complaint_id: isDuplicate ? duplicateComplaint.id : null,
      existing_tracking_id: isDuplicate ? duplicateComplaint.tracking_id : null,
      similarity_score: isDuplicate ? Number(similarityScore.toFixed(2)) : null,
    });
  } catch (err) {
    return next(err);
  }
}

async function submitComplaint(req, res, next) {
  try {
    const {
      description,
      category,
      department_id,
      priority,
      ward,
      location_lat,
      location_lng,
      location_address,
      image_url,
      ai_justification,
      photo_analysis,
      link_as_duplicate_id,
    } = req.body;

    if (image_url && !isValidUploadUrl(image_url)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid image_url format',
        detail: 'image_url must reference a valid uploaded image',
      });
    }

    const now = new Date();
    const reporterKey = buildReporterKey(req);

    // 1. Link as duplicate / co-reporter with server-side validation and atomic update
    if (link_as_duplicate_id !== undefined && link_as_duplicate_id !== null) {
      const primary = await Complaint.findOne({ id: Number(link_as_duplicate_id) }).select(
        '+similarity_vector +embedding_model +embedding_version +endorsed_by'
      );

      if (!primary) {
        return res.status(404).json({
          success: false,
          error: 'Primary complaint for duplicate link not found',
          detail: 'Primary complaint for duplicate link not found',
        });
      }

      if (!OPEN_STATUSES.includes(primary.status)) {
        return res.status(409).json({
          success: false,
          error: 'Cannot join a resolved complaint as a co-reporter',
          detail: 'Cannot join a resolved complaint as a co-reporter',
        });
      }

      if (primary.category !== category) {
        return res.status(400).json({
          success: false,
          error: 'Duplicate complaint category does not match the primary complaint',
          detail: 'Duplicate complaint category does not match the primary complaint',
        });
      }

      const incomingHasCoords = isValidCoords(location_lat, location_lng);
      const primaryHasCoords = isValidCoords(primary.location_lat, primary.location_lng);
      if (incomingHasCoords && primaryHasCoords) {
        const dist = calculateDistanceMeters(
          location_lat,
          location_lng,
          primary.location_lat,
          primary.location_lng
        );
        if (dist > 500.0) {
          return res.status(400).json({
            success: false,
            error: 'Report location is outside the 500m duplicate radius',
            detail: 'Report location is outside the 500m duplicate radius',
          });
        }
      } else if (
        String(primary.ward || '').trim().toLowerCase() !==
        String(ward || '').trim().toLowerCase()
      ) {
        return res.status(400).json({
          success: false,
          error: 'Duplicate complaint ward must match the primary complaint when coordinates are unavailable',
          detail: 'Duplicate complaint ward must match the primary complaint when coordinates are unavailable',
        });
      }

      if (req.user && primary.user_id !== null && req.user.id === primary.user_id) {
        return res.status(409).json({
          success: false,
          error: 'Original reporter cannot endorse their own complaint as a duplicate',
          detail: 'Original reporter cannot endorse their own complaint as a duplicate',
        });
      }

      if (Array.isArray(primary.endorsed_by) && primary.endorsed_by.includes(reporterKey)) {
        return res.status(409).json({
          success: false,
          error: 'You have already endorsed this complaint',
          detail: 'You have already endorsed this complaint',
        });
      }

      const embeddingMeta = await geminiService.generateEmbeddingWithMeta(description);
      if (!areEmbeddingsCompatible(primary, embeddingMeta)) {
        return res.status(400).json({
          success: false,
          error: 'Unable to validate similarity against primary complaint embedding version',
          detail: 'Unable to validate similarity against primary complaint embedding version',
        });
      }

      const actualSimilarity = cosineSimilarity(embeddingMeta.vector, primary.similarity_vector);
      if (actualSimilarity < CO_REPORT_SIMILARITY_THRESHOLD) {
        return res.status(400).json({
          success: false,
          error: 'Complaint description is not sufficiently similar to the primary complaint',
          detail: 'Complaint description is not sufficiently similar to the primary complaint',
        });
      }

      const roundedScore = Number(Math.max(0, Math.min(1, actualSimilarity)).toFixed(4));
      let updatedPrimary = null;

      try {
        await withTransaction(async (session) => {
          const updateOpts = { returnDocument: 'after', updatePipeline: true };
          if (session) updateOpts.session = session;

          // Atomic conditional increment, endorsement dedup guard, and priority escalation
          updatedPrimary = await Complaint.findOneAndUpdate(
            {
              _id: primary._id,
              status: { $in: OPEN_STATUSES },
              endorsed_by: { $ne: reporterKey },
            },
            [
              {
                $set: {
                  report_count: { $add: ['$report_count', 1] },
                  updated_at: now,
                  endorsed_by: {
                    $concatArrays: [{ $ifNull: ['$endorsed_by', []] }, [reporterKey]],
                  },
                  priority: {
                    $switch: {
                      branches: [
                        {
                          case: { $gte: [{ $add: ['$report_count', 1] }, 10] },
                          then: 'critical',
                        },
                        {
                          case: {
                            $and: [
                              { $gte: [{ $add: ['$report_count', 1] }, 5] },
                              { $in: ['$priority', ['low', 'medium']] },
                            ],
                          },
                          then: 'high',
                        },
                      ],
                      default: '$priority',
                    },
                  },
                },
              },
            ],
            updateOpts
          );

          if (!updatedPrimary) {
            const conflictErr = new Error('Complaint was resolved or already endorsed by this reporter');
            conflictErr.statusCode = 409;
            throw conflictErr;
          }

          const dupDoc = {
            complaint_id: updatedPrimary.id,
            linked_complaint_id: null,
            link_type: 'co_report',
            reporter_key: reporterKey,
            complaint_ref: updatedPrimary._id,
            linked_complaint_ref: null,
            similarity_score: roundedScore,
            created_at: now,
          };

          const actorName = req.user ? req.user.name : 'Citizen (Co-Reporter)';
          const updateDoc = {
            complaint_id: updatedPrimary.id,
            complaint_ref: updatedPrimary._id,
            actor_name: actorName,
            actor_role: 'citizen',
            old_status: updatedPrimary.status,
            new_status: updatedPrimary.status,
            message: `Co-reporter added! Additional citizen report: '${description}'. Report count increased to ${updatedPrimary.report_count}.`,
            timestamp: now,
          };

          let createdDup = null;
          try {
            if (session) {
              await DuplicateLink.create([dupDoc], { session });
              await ComplaintUpdate.create([updateDoc], { session });
            } else {
              createdDup = await DuplicateLink.create(dupDoc);
              await ComplaintUpdate.create(updateDoc);
            }
          } catch (childErr) {
            if (!session) {
              if (createdDup) {
                await DuplicateLink.deleteOne({ _id: createdDup._id });
              }
              await Complaint.updateOne(
                { _id: primary._id },
                {
                  $inc: { report_count: -1 },
                  $pull: { endorsed_by: reporterKey },
                  $set: { priority: primary.priority },
                }
              );
            }
            throw childErr;
          }
        });
      } catch (err) {
        if (err && err.code === 11000) {
          return res.status(409).json({
            success: false,
            error: 'You have already endorsed this complaint',
            detail: 'You have already endorsed this complaint',
          });
        }
        throw err;
      }

      const result = await attachDepartmentAndUpdates(updatedPrimary);
      return res.status(200).json(result);
    }

    // 2. Create a new complaint — never trust req.body.user_id for attribution
    let department = await Department.findOne({ id: Number(department_id) });
    if (!department) {
      department = await Department.findOne().sort({ id: 1 });
    }

    const resolvedDeptId = department ? department.id : Number(department_id) || 1;
    const resolvedDeptName = formatDepartmentName(department, category);

    let slaHours = 48;
    if (department && department.sla_hours_by_category) {
      const configured =
        typeof department.sla_hours_by_category.get === 'function'
          ? department.sla_hours_by_category.get(category)
          : department.sla_hours_by_category[category];
      if (typeof configured === 'number' && configured > 0) {
        slaHours = configured;
      }
    }

    const slaDeadline = new Date(now.getTime() + slaHours * 3600 * 1000);
    const trackingId = await generateUniqueTrackingId();
    const trackingToken = crypto.randomBytes(24).toString('hex');
    const embeddingMeta = await geminiService.generateEmbeddingWithMeta(description);

    const catLabel = category.charAt(0).toUpperCase() + category.slice(1);
    const title =
      description.length > 60
        ? `${description.slice(0, 57)}...`
        : `${catLabel} report in ${ward}`;

    let complaint = null;
    await withTransaction(async (session) => {
      const complaintDoc = {
        tracking_id: trackingId,
        tracking_token_hash: hashToken(trackingToken),
        user_id: req.user ? req.user.id : null,
        user_ref: req.user ? req.user._id : null,
        title,
        description,
        category,
        department_id: resolvedDeptId,
        department_ref: department ? department._id : null,
        department_name: resolvedDeptName,
        ward,
        location_lat: location_lat ?? null,
        location_lng: location_lng ?? null,
        location_address: location_address || null,
        image_url: image_url || null,
        resolution_image_url: null,
        status: 'new',
        priority,
        report_count: 1,
        endorsed_by: req.user ? [`user:${req.user.id}`] : [],
        similarity_vector: embeddingMeta.vector,
        embedding_model: embeddingMeta.model,
        embedding_version: embeddingMeta.version,
        sla_deadline: slaDeadline,
        ai_justification: ai_justification || null,
        photo_analysis: photo_analysis || null,
        created_at: now,
        updated_at: now,
      };

      if (session) {
        const [created] = await Complaint.create([complaintDoc], { session });
        complaint = created;
      } else {
        complaint = await Complaint.create(complaintDoc);
      }

      const actorName = req.user ? req.user.name : 'Citizen';
      const updateDoc = {
        complaint_id: complaint.id,
        complaint_ref: complaint._id,
        actor_name: actorName,
        actor_role: 'citizen',
        old_status: null,
        new_status: 'new',
        message: `Complaint lodged successfully and assigned to ${resolvedDeptName}. SLA deadline set for ${slaDeadline.toUTCString()}.`,
        timestamp: now,
      };

      try {
        if (session) {
          await ComplaintUpdate.create([updateDoc], { session });
        } else {
          await ComplaintUpdate.create(updateDoc);
        }
      } catch (auditErr) {
        if (!session) {
          await Complaint.deleteOne({ _id: complaint._id });
        }
        throw auditErr;
      }
    });

    const result = await attachDepartmentAndUpdates(complaint);
    result.tracking_token = trackingToken;
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

async function trackComplaint(req, res, next) {
  try {
    const rawId = String(req.params.trackingId || '').trim().toUpperCase();
    const complaint = await Complaint.findOne({ tracking_id: rawId }).select(
      '+tracking_token_hash'
    );

    if (!complaint) {
      return res.status(404).json({
        success: false,
        error: `Complaint with tracking ID '${req.params.trackingId}' not found.`,
        detail: `Complaint with tracking ID '${req.params.trackingId}' not found.`,
      });
    }

    const fullView = await attachDepartmentAndUpdates(complaint);
    if (canViewFullComplaint(req, complaint)) {
      return res.status(200).json(fullView);
    }

    return res.status(200).json(toPublicComplaintView(fullView));
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  uploadPhoto,
  analyzeComplaint,
  submitComplaint,
  trackComplaint,
  toPublicComplaintView,
};
