/**
 * Redacts credentials, connection string passwords, bearer tokens,
 * and key-value secrets before logging or returning safe diagnostics.
 */
function sanitizeText(input) {
  if (typeof input !== 'string') {
    return '';
  }

  return input
    // Redact user:password@ in MongoDB and HTTP(S) URIs
    .replace(/((?:mongodb(?:\+srv)?|https?):\/\/)([^:@\s]+):([^@\s]+)@/gi, '$1***:***@')
    // Redact Bearer tokens
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    // Redact common secret key=value / key: value pairs
    .replace(
      /((?:password|passwd|pwd|secret|token|api[_-]?key|jwt[_-]?secret|gemini[_-]?api[_-]?key|authorization)\s*[:=]\s*)([^\s,;'"&]+)/gi,
      '$1[REDACTED]'
    );
}

module.exports = { sanitizeText };
