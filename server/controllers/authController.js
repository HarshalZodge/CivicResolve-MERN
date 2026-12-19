const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { getEnv, getJwtSecret } = require('../config/env');
const { User } = require('../models');

function ensureDatabaseConnected(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      error: 'Database unavailable',
      detail:
        'Database connection is temporarily unavailable. Please verify MongoDB connectivity and try again.',
    });
    return false;
  }
  return true;
}

function signAccessToken(user) {
  const env = getEnv();
  const secret = getJwtSecret();
  return jwt.sign(
    {
      sub: user.email,
      role: user.role,
    },
    secret,
    {
      algorithm: env.JWT_ALGORITHM,
      expiresIn: `${env.ACCESS_TOKEN_EXPIRE_MINUTES}m`,
    }
  );
}

async function register(req, res, next) {
  try {
    if (!ensureDatabaseConnected(res)) return undefined;

    const { email, name, password, ward, role } = req.body;

    // Prevent privilege escalation via public registration
    if (role !== undefined && role !== null && String(role).trim().toLowerCase() !== 'citizen') {
      return res.status(403).json({
        success: false,
        error: 'Self-registration as staff or admin is not permitted',
        detail: 'Self-registration as staff or admin is not permitted',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(400).json({
        success: false,
        error: 'User with this email already exists',
        detail: 'User with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      email: normalizedEmail,
      name: String(name).trim(),
      password_hash: passwordHash,
      role: 'citizen',
      ward: ward && String(ward).trim() ? String(ward).trim() : 'Ward 1',
      department_id: null,
      department_ref: null,
    });

    const accessToken = signAccessToken(user);

    return res.status(201).json({
      access_token: accessToken,
      token_type: 'bearer',
      user: user.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    if (!ensureDatabaseConnected(res)) return undefined;

    const { email, password } = req.body;
    const normalizedEmail = String(email).trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+password_hash');
    if (!user || typeof user.password_hash !== 'string' || !user.password_hash) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password',
        detail: 'Invalid email or password',
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password',
        detail: 'Invalid email or password',
      });
    }

    const accessToken = signAccessToken(user);

    return res.status(200).json({
      access_token: tokenOrThrow(accessToken),
      token_type: 'bearer',
      user: user.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

function tokenOrThrow(token) {
  if (!token) {
    throw new Error('Failed to generate access token');
  }
  return token;
}

function getMe(req, res) {
  return res.status(200).json(req.user.toJSON());
}

module.exports = {
  register,
  login,
  getMe,
  signAccessToken,
};
