const express = require('express');
const mongoose = require('mongoose');
const { getEnv } = require('../config/env');

const router = express.Router();

/**
 * GET /api/health
 * Preserves the CivicResolve API Engine health response contract.
 */
router.get('/', (req, res) => {
  const env = getEnv();
  const dbStatus = mongoose.connection.readyState;

  if (dbStatus === 1) {
    return res.status(200).json({
      status: 'online',
      service: 'CivicResolve API Engine',
      model: env.GEMINI_MODEL_NAME,
      embedding_model: env.GEMINI_EMBEDDING_MODEL,
    });
  }

  return res.status(503).json({
    status: 'unavailable',
    service: 'CivicResolve API Engine',
    model: env.GEMINI_MODEL_NAME,
    embedding_model: env.GEMINI_EMBEDDING_MODEL,
    database: 'disconnected',
  });
});

module.exports = router;
