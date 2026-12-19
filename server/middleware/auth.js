const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { getEnv, getJwtSecret } = require('../config/env');
const { User, Department } = require('../models');

function extractBearerToken(req) {
  const authHeader = req.headers?.authorization;
  if (!authHeader || typeof authHeader !== 'string') {
    return null;
  }
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match && match[1] ? match[1].trim() : null;
}

async function verifyAndLoadUser(token) {
  const env = getEnv();
  const secret = getJwtSecret();
  const payload = jwt.verify(token, secret, {
    algorithms: [env.JWT_ALGORITHM],
  });

  if (!payload || !payload.sub || typeof payload.sub !== 'string') {
    const err = new Error('Invalid token payload');
    err.name = 'JsonWebTokenError';
    throw err;
  }

  if (mongoose.connection.readyState !== 1) {
    const err = new Error('Database connection is unavailable');
    err.name = 'MongooseServerSelectionError';
    throw err;
  }

  const user = await User.findOne({ email: payload.sub.toLowerCase() });
  if (!user) {
    const err = new Error('User not found for token');
    err.name = 'JsonWebTokenError';
    throw err;
  }

  return user;
}

/**
 * Optional auth middleware:
 * - No Authorization header -> anonymous (req.user = null)
 * - Explicit Authorization header present -> must be a valid Bearer JWT (401 on invalid/expired/malformed)
 * - Propagates DB unavailability (503) instead of swallowing it silently
 */
async function authenticateOptional(req, res, next) {
  const authHeader = req.headers?.authorization;
  if (authHeader === undefined || authHeader === null || String(authHeader).trim() === '') {
    req.user = null;
    return next();
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.set('WWW-Authenticate', 'Bearer');
    return res.status(401).json({
      success: false,
      error: 'Invalid Authorization header format',
      detail: 'Expected Bearer token',
    });
  }

  try {
    req.user = await verifyAndLoadUser(token);
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: 'Token expired',
        detail: 'Please log in again',
      });
    }
    if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
      return res.status(401).json({
        success: false,
        error: 'Invalid token',
        detail: 'Authentication failed',
      });
    }
    return next(err);
  }
}

async function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    res.set('WWW-Authenticate', 'Bearer');
    return res.status(401).json({
      success: false,
      error: 'Authentication credentials required',
      detail: 'Authentication credentials required',
    });
  }

  try {
    req.user = await verifyAndLoadUser(token);
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: 'Token expired',
        detail: 'Please log in again',
      });
    }
    if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
      return res.status(401).json({
        success: false,
        error: 'Invalid token',
        detail: 'Authentication failed',
      });
    }
    return next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      res.set('WWW-Authenticate', 'Bearer');
      return res.status(401).json({
        success: false,
        error: 'Authentication credentials required',
        detail: 'Authentication credentials required',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      const msg =
        allowedRoles.includes('staff') || allowedRoles.includes('admin')
          ? 'Staff or Admin access required'
          : 'Insufficient permissions';
      return res.status(403).json({
        success: false,
        error: msg,
        detail: msg,
      });
    }

    return next();
  };
}

/**
 * Ensures `staff` accounts carry a valid, existing department assignment.
 * Administrators retain unrestricted cross-department access.
 */
async function requireValidStaffDepartment(req, res, next) {
  try {
    if (!req.user) {
      res.set('WWW-Authenticate', 'Bearer');
      return res.status(401).json({
        success: false,
        error: 'Authentication credentials required',
        detail: 'Authentication credentials required',
      });
    }

    if (req.user.role === 'admin') {
      return next();
    }

    const deptId = req.user.department_id;
    if (!Number.isInteger(deptId) || deptId < 1) {
      return res.status(403).json({
        success: false,
        error: 'Valid department assignment is required for staff access',
        detail: 'Valid department assignment is required for staff access',
      });
    }

    if (mongoose.connection.readyState !== 1) {
      const err = new Error('Database connection is unavailable');
      err.name = 'MongooseServerSelectionError';
      return next(err);
    }

    const exists = await Department.exists({ id: deptId });
    if (!exists) {
      return res.status(403).json({
        success: false,
        error: 'Assigned department does not exist',
        detail: 'Assigned department does not exist',
      });
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

const requireStaffOrAdmin = requireRole('staff', 'admin');

module.exports = {
  extractBearerToken,
  authenticateOptional,
  requireAuth,
  requireRole,
  requireStaffOrAdmin,
  requireValidStaffDepartment,
};
