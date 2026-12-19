const express = require('express');
const { body, param } = require('express-validator');
const {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
} = require('../models/Complaint');
const {
  uploadPhoto,
  analyzeComplaint,
  submitComplaint,
  trackComplaint,
} = require('../controllers/complaintsController');
const { authenticateOptional } = require('../middleware/auth');
const { uploadSingleImage } = require('../middleware/upload');
const { handleValidationErrors } = require('../middleware/validate');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const uploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_UPLOAD_MAX) || 30,
  keyPrefix: 'complaints-upload',
  message: 'Upload rate limit exceeded. Please try again later.',
});

const analyzeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_ANALYZE_MAX) || 40,
  keyPrefix: 'complaints-analyze',
  message: 'Analysis rate limit exceeded. Please try again later.',
});

const submitLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_SUBMIT_MAX) || 30,
  keyPrefix: 'complaints-submit',
  message: 'Submission rate limit exceeded. Please try again later.',
});

const trackLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_TRACK_MAX) || 60,
  keyPrefix: 'complaints-track',
  message: 'Too many tracking requests. Please try again later.',
});

function validateCoordinatePair(req, res, next) {
  const hasLat = req.body.location_lat !== undefined && req.body.location_lat !== null;
  const hasLng = req.body.location_lng !== undefined && req.body.location_lng !== null;
  if (hasLat !== hasLng) {
    return res.status(400).json({
      success: false,
      error: 'Both location_lat and location_lng must be provided together',
      detail: 'Both location_lat and location_lng must be provided together',
    });
  }
  return next();
}

const analyzeValidation = [
  body('description')
    .isString()
    .withMessage('Description is required')
    .trim()
    .notEmpty()
    .withMessage('Description cannot be empty'),
  body('ward').optional({ values: 'null' }).isString().trim(),
  body('location_lat').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }).toFloat(),
  body('location_lng').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }).toFloat(),
  body('location_address').optional({ values: 'null' }).isString().trim(),
  body('image_url').optional({ values: 'null' }).isString().trim(),
];

const submitValidation = [
  body('description')
    .isString()
    .withMessage('Description is required')
    .trim()
    .notEmpty()
    .withMessage('Description cannot be empty'),
  body('category')
    .isIn(COMPLAINT_CATEGORIES)
    .withMessage(`Category must be one of: ${COMPLAINT_CATEGORIES.join(', ')}`),
  body('department_id')
    .isInt({ min: 1 })
    .withMessage('Valid department_id is required')
    .toInt(),
  body('priority')
    .isIn(COMPLAINT_PRIORITIES)
    .withMessage(`Priority must be one of: ${COMPLAINT_PRIORITIES.join(', ')}`),
  body('ward')
    .isString()
    .withMessage('Ward is required')
    .trim()
    .notEmpty()
    .withMessage('Ward cannot be empty'),
  body('location_lat').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }).toFloat(),
  body('location_lng').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }).toFloat(),
  body('location_address').optional({ values: 'null' }).isString().trim(),
  body('image_url').optional({ values: 'null' }).isString().trim(),
  body('ai_justification').optional({ values: 'null' }).isString(),
  body('photo_analysis').optional({ values: 'null' }).isString(),
  body('link_as_duplicate_id').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
];

const trackValidation = [
  param('trackingId')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Tracking ID is required'),
];

router.post('/upload-photo', uploadLimiter, uploadSingleImage, uploadPhoto);
router.post(
  '/analyze',
  analyzeLimiter,
  analyzeValidation,
  handleValidationErrors,
  validateCoordinatePair,
  analyzeComplaint
);
router.post(
  '/submit',
  submitLimiter,
  authenticateOptional,
  submitValidation,
  handleValidationErrors,
  validateCoordinatePair,
  submitComplaint
);
router.get(
  '/track/:trackingId',
  trackLimiter,
  authenticateOptional,
  trackValidation,
  handleValidationErrors,
  trackComplaint
);

module.exports = router;
