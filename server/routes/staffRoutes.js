const express = require('express');
const { body, param, query } = require('express-validator');
const { COMPLAINT_STATUSES, COMPLAINT_PRIORITIES } = require('../models/Complaint');
const {
  getStaffComplaints,
  updateComplaintStatus,
  uploadResolutionPhoto,
} = require('../controllers/staffController');
const {
  requireAuth,
  requireStaffOrAdmin,
  requireValidStaffDepartment,
} = require('../middleware/auth');
const { uploadSingleImage } = require('../middleware/upload');
const { handleValidationErrors } = require('../middleware/validate');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const resolutionUploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_UPLOAD_MAX) || 40,
  keyPrefix: 'staff-upload',
  message: 'Upload rate limit exceeded. Please try again later.',
});

const listComplaintsValidation = [
  query('department_id').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
  query('ward').optional({ values: 'falsy' }).isString().trim(),
  query('status')
    .optional({ values: 'falsy' })
    .isIn([...COMPLAINT_STATUSES, 'all'])
    .withMessage('Invalid status filter'),
  query('priority')
    .optional({ values: 'falsy' })
    .isIn([...COMPLAINT_PRIORITIES, 'all'])
    .withMessage('Invalid priority filter'),
  query('sort_by')
    .optional({ values: 'falsy' })
    .isIn(['priority', 'sla_deadline', 'created_at'])
    .withMessage('Invalid sort_by value'),
];

const updateStatusValidation = [
  param('id').isInt({ min: 1 }).withMessage('Valid numeric complaint ID is required').toInt(),
  body('status')
    .isString()
    .trim()
    .toLowerCase()
    .isIn(COMPLAINT_STATUSES)
    .withMessage(`Status must be one of: ${COMPLAINT_STATUSES.join(', ')}`),
  body('message').optional({ values: 'null' }).isString(),
  body('resolution_image_url').optional({ values: 'null' }).isString().trim(),
];

router.use(requireAuth, requireStaffOrAdmin, requireValidStaffDepartment);

router.get(
  '/complaints',
  listComplaintsValidation,
  handleValidationErrors,
  getStaffComplaints
);

router.patch(
  '/complaints/:id/status',
  updateStatusValidation,
  handleValidationErrors,
  updateComplaintStatus
);

router.post(
  '/upload-resolution-photo',
  resolutionUploadLimiter,
  uploadSingleImage,
  uploadResolutionPhoto
);

module.exports = router;
