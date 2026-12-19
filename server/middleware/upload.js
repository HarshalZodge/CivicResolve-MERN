const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');
const { getEnv } = require('../config/env');
const { validateImageFile } = require('../utils/imageValidator');

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);
const EXT_TO_FORMAT = {
  '.jpg': 'jpeg',
  '.jpeg': 'jpeg',
  '.png': 'png',
};
const MIME_TO_FORMAT = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/png': 'png',
};
const SAFE_UPLOAD_URL_REGEX = /^\/uploads\/[a-f0-9]{16,64}\.(jpg|jpeg|png)$/i;

function getUploadDirPath() {
  const env = getEnv();
  return path.resolve(__dirname, '..', env.UPLOAD_DIR);
}

function ensureUploadDir() {
  const dir = getUploadDirPath();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      const dir = ensureUploadDir();
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (_req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    const ext = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : '.bin';
    const filename = `${crypto.randomUUID().replace(/-/g, '')}${ext}`;
    cb(null, filename);
  },
});

function fileFilter(_req, file, cb) {
  const env = getEnv();
  const mimetype = (file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();

  // Require BOTH an allowed MIME type AND an allowed matching extension
  const mimeAllowed = env.ALLOWED_IMAGE_TYPES.includes(mimetype);
  const extAllowed = ALLOWED_EXTENSIONS.has(ext);
  const formatMatch = MIME_TO_FORMAT[mimetype] && MIME_TO_FORMAT[mimetype] === EXT_TO_FORMAT[ext];

  if (mimeAllowed && extAllowed && formatMatch) {
    return cb(null, true);
  }

  const err = new Error(
    `Invalid file type '${mimetype || ext}'. Only JPG and PNG image uploads with matching extensions are permitted.`
  );
  err.statusCode = 400;
  return cb(err);
}

function createImageUploadMiddleware() {
  const env = getEnv();
  return multer({
    storage,
    limits: {
      fileSize: env.MAX_FILE_SIZE_BYTES,
      files: 1,
    },
    fileFilter,
  }).single('file');
}

function safeUnlink(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Best-effort cleanup
  }
}

function uploadSingleImage(req, res, next) {
  const uploader = createImageUploadMiddleware();
  uploader(req, res, (err) => {
    if (err) {
      return next(err);
    }
    if (!req.file) {
      const missingErr = new Error('No file provided');
      missingErr.statusCode = 400;
      return next(missingErr);
    }

    try {
      const inspection = validateImageFile(req.file.path);
      if (!inspection.valid) {
        safeUnlink(req.file.path);
        const invalidErr = new Error(inspection.reason || 'Invalid image file content');
        invalidErr.statusCode = 400;
        return next(invalidErr);
      }

      const declaredFormat = EXT_TO_FORMAT[path.extname(req.file.filename).toLowerCase()];
      if (declaredFormat !== inspection.format) {
        safeUnlink(req.file.path);
        const mismatchErr = new Error(
          `Image content format (${inspection.format}) does not match file extension`
        );
        mismatchErr.statusCode = 400;
        return next(mismatchErr);
      }

      // Normalize extension to canonical format (.jpg / .png)
      if (path.extname(req.file.filename).toLowerCase() !== inspection.extension) {
        const dir = path.dirname(req.file.path);
        const newName = `${path.basename(req.file.filename, path.extname(req.file.filename))}${inspection.extension}`;
        const newPath = path.join(dir, newName);
        fs.renameSync(req.file.path, newPath);
        req.file.filename = newName;
        req.file.path = newPath;
      }

      req.file.imageMetadata = {
        format: inspection.format,
        width: inspection.width,
        height: inspection.height,
        mimeType: inspection.mimeType,
      };
      return next();
    } catch (validationErr) {
      safeUnlink(req.file.path);
      validationErr.statusCode = validationErr.statusCode || 400;
      return next(validationErr);
    }
  });
}

function isValidUploadUrl(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return false;
  return SAFE_UPLOAD_URL_REGEX.test(imageUrl.trim());
}

function resolveUploadedFilePath(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') {
    return null;
  }
  if (!imageUrl.startsWith('/uploads/')) {
    return null;
  }

  const filename = imageUrl.slice('/uploads/'.length);
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    return null;
  }
  if (!ALLOWED_EXTENSIONS.has(path.extname(filename).toLowerCase())) {
    return null;
  }

  const uploadDir = getUploadDirPath();
  const resolved = path.resolve(uploadDir, filename);
  if (!resolved.startsWith(uploadDir + path.sep)) {
    return null;
  }

  return fs.existsSync(resolved) ? resolved : null;
}

function serveUploadedImage(req, res) {
  const relPath = req.path || '';
  const candidate = `/uploads${relPath.startsWith('/') ? relPath : `/${relPath}`}`;
  const filePath = resolveUploadedFilePath(candidate);

  if (!filePath) {
    return res.status(404).json({
      success: false,
      error: 'File not found',
      detail: 'File not found',
    });
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = ext === '.png' ? 'image/png' : 'image/jpeg';

  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Disposition', 'inline');
  res.set('Cache-Control', 'public, max-age=86400');
  res.set('Content-Type', contentType);
  return res.sendFile(filePath);
}

module.exports = {
  getUploadDirPath,
  ensureUploadDir,
  uploadSingleImage,
  resolveUploadedFilePath,
  isValidUploadUrl,
  serveUploadedImage,
  SAFE_UPLOAD_URL_REGEX,
};
