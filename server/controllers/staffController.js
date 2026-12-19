const { Complaint, ComplaintUpdate, Department } = require('../models');
const { isValidStatusTransition, ALLOWED_STATUS_TRANSITIONS } = require('../models/Complaint');
const { isValidUploadUrl } = require('../middleware/upload');
const { geminiService } = require('../services/geminiService');
const { withTransaction } = require('../utils/transaction');

const PRIORITY_WEIGHT = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function sortComplaintsByPriority(complaints) {
  return [...complaints].sort((a, b) => {
    const aEsc = a.status === 'escalated' ? 0 : 1;
    const bEsc = b.status === 'escalated' ? 0 : 1;
    if (aEsc !== bEsc) return aEsc - bEsc;

    const aPri = PRIORITY_WEIGHT[a.priority] ?? 4;
    const bPri = PRIORITY_WEIGHT[b.priority] ?? 4;
    if (aPri !== bPri) return aPri - bPri;

    return new Date(a.sla_deadline).getTime() - new Date(b.sla_deadline).getTime();
  });
}

async function getStaffComplaints(req, res, next) {
  try {
    const { department_id, ward, status, priority, sort_by = 'priority' } = req.query;
    const filter = {};

    if (req.user.role === 'staff') {
      // Staff department assignment already verified by requireValidStaffDepartment
      if (
        department_id !== undefined &&
        department_id !== '' &&
        Number(department_id) !== req.user.department_id
      ) {
        return res.status(403).json({
          success: false,
          error: 'Cannot view complaints outside your assigned department',
          detail: 'Cannot view complaints outside your assigned department',
        });
      }
      filter.department_id = req.user.department_id;
    } else if (department_id !== undefined && department_id !== '') {
      filter.department_id = Number(department_id);
    }

    if (ward && ward !== 'All Wards') {
      filter.ward = ward;
    }

    if (status && status !== 'all') {
      filter.status = status;
    }

    if (priority && priority !== 'all') {
      filter.priority = priority;
    }

    let query = Complaint.find(filter).populate({
      path: 'updates',
      options: { sort: { timestamp: 1 } },
    });

    if (sort_by === 'sla_deadline') {
      query = query.sort({ sla_deadline: 1 });
    } else if (sort_by === 'created_at') {
      query = query.sort({ created_at: -1 });
    }

    const complaints = await query;
    const departments = await Department.find({});
    const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));

    const ordered =
      sort_by === 'priority' ? sortComplaintsByPriority(complaints) : complaints;

    const serialized = ordered.map((c) => {
      if (!c.department_name) {
        c.department_name = deptNameMap.get(c.department_id) || null;
      }
      return c.toJSON();
    });

    return res.status(200).json(serialized);
  } catch (err) {
    return next(err);
  }
}

async function updateComplaintStatus(req, res, next) {
  try {
    const complaintId = Number(req.params.id);
    const complaint = await Complaint.findOne({ id: complaintId });

    if (!complaint) {
      return res.status(404).json({
        success: false,
        error: 'Complaint not found',
        detail: 'Complaint not found',
      });
    }

    if (req.user.role === 'staff' && complaint.department_id !== req.user.department_id) {
      return res.status(403).json({
        success: false,
        error: 'Cannot modify complaints outside your assigned department',
        detail: 'Cannot modify complaints outside your assigned department',
      });
    }

    const oldStatus = complaint.status;
    const newStatus = String(req.body.status).toLowerCase();
    const { message, resolution_image_url } = req.body;

    if (resolution_image_url && !isValidUploadUrl(resolution_image_url)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid resolution_image_url format',
        detail: 'resolution_image_url must reference a valid uploaded image',
      });
    }

    if (oldStatus !== newStatus && !isValidStatusTransition(oldStatus, newStatus)) {
      const allowed = ALLOWED_STATUS_TRANSITIONS[oldStatus] || [];
      const detail =
        allowed.length === 0
          ? `Cannot transition complaint out of terminal status '${oldStatus}'`
          : `Invalid status transition from '${oldStatus}' to '${newStatus}'. Allowed: ${allowed.join(', ')}`;
      return res.status(409).json({
        success: false,
        error: detail,
        detail,
      });
    }

    let updateNote = typeof message === 'string' ? message.trim() : '';
    if (updateNote.length < 5) {
      updateNote = await geminiService.draftCitizenUpdate(
        complaint.tracking_id,
        newStatus,
        `Updated by staff member ${req.user.name} (${req.user.role.toUpperCase()}).`
      );
    }

    const now = new Date();
    const previousResolutionImage = complaint.resolution_image_url;
    const updateFields = {
      status: newStatus,
      updated_at: now,
    };

    // Preserve original complaint.image_url; store resolution photo separately
    if (resolution_image_url) {
      updateFields.resolution_image_url = resolution_image_url;
    }

    const conditionalFilter = {
      _id: complaint._id,
      status: oldStatus,
    };
    if (req.user.role === 'staff') {
      conditionalFilter.department_id = req.user.department_id;
    }

    let updated = null;
    await withTransaction(async (session) => {
      const opts = { returnDocument: 'after' };
      if (session) opts.session = session;

      updated = await Complaint.findOneAndUpdate(
        conditionalFilter,
        { $set: updateFields },
        opts
      );

      if (!updated) {
        const conflictErr = new Error(
          'Complaint status changed concurrently. Please refresh and retry.'
        );
        conflictErr.statusCode = 409;
        throw conflictErr;
      }

      const roleLabel = req.user.role.charAt(0).toUpperCase() + req.user.role.slice(1);
      const auditDoc = {
        complaint_id: updated.id,
        complaint_ref: updated._id,
        actor_name: `${req.user.name} (${roleLabel})`,
        actor_role: req.user.role,
        old_status: oldStatus,
        new_status: newStatus,
        message: updateNote,
        image_url: resolution_image_url || null,
        timestamp: now,
      };

      try {
        if (session) {
          await ComplaintUpdate.create([auditDoc], { session });
        } else {
          await ComplaintUpdate.create(auditDoc);
        }
      } catch (auditErr) {
        if (!session) {
          await Complaint.updateOne(
            { _id: complaint._id, status: newStatus },
            {
              $set: {
                status: oldStatus,
                resolution_image_url: previousResolutionImage,
              },
            }
          );
        }
        throw auditErr;
      }
    });

    if (!updated.department_name) {
      const dept = await Department.findOne({ id: updated.department_id });
      updated.department_name = dept ? dept.name : null;
    }

    await updated.populate({
      path: 'updates',
      options: { sort: { timestamp: 1 } },
    });

    return res.status(200).json(updated.toJSON());
  } catch (err) {
    return next(err);
  }
}

function uploadResolutionPhoto(req, res) {
  return res.status(200).json({
    resolution_image_url: `/uploads/${req.file.filename}`,
  });
}

module.exports = {
  getStaffComplaints,
  updateComplaintStatus,
  uploadResolutionPhoto,
};
