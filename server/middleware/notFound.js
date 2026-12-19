const { sanitizeText } = require('../utils/sanitize');

const notFound = (req, res, next) => {
  const safePath = sanitizeText(req.path || '/');
  const error = new Error(`Route ${safePath} not found`);
  error.statusCode = 404;
  next(error);
};

module.exports = notFound;
