const { validationResult } = require('express-validator');

function handleValidationErrors(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const messages = result.array().map((item) => item.msg);
    return res.status(400).json({
      success: false,
      error: 'Validation Error',
      detail: messages[0],
      details: messages,
    });
  }
  return next();
}

module.exports = { handleValidationErrors };
