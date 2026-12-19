const fs = require('node:fs');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SOI = Buffer.from([0xff, 0xd8, 0xff]);

const MAX_IMAGE_WIDTH = 4096;
const MAX_IMAGE_HEIGHT = 4096;
const MAX_IMAGE_PIXELS = 4096 * 4096;

function parsePngMetadata(buffer) {
  if (buffer.length < 33) {
    return { valid: false, reason: 'PNG file is truncated or invalid' };
  }
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { valid: false, reason: 'Invalid PNG signature' };
  }
  const ihdrLength = buffer.readUInt32BE(8);
  const ihdrType = buffer.subarray(12, 16).toString('ascii');
  if (ihdrType !== 'IHDR' || ihdrLength !== 13) {
    return { valid: false, reason: 'Missing or invalid PNG IHDR header' };
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width < 1 || height < 1) {
    return { valid: false, reason: 'Invalid PNG dimensions' };
  }

  return {
    valid: true,
    format: 'png',
    mimeType: 'image/png',
    extension: '.png',
    width,
    height,
  };
}

const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

function parseJpegMetadata(buffer) {
  if (buffer.length < 4 || !buffer.subarray(0, 3).equals(JPEG_SOI)) {
    return { valid: false, reason: 'Invalid JPEG signature' };
  }

  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    // Skip padding 0xFF bytes
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;

    const marker = buffer[offset];
    offset += 1;

    // Standalone markers without length field
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      continue;
    }

    if (offset + 2 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      return { valid: false, reason: 'Corrupt JPEG segment length' };
    }

    if (SOF_MARKERS.has(marker)) {
      if (offset + 7 > buffer.length) {
        return { valid: false, reason: 'Truncated JPEG frame header' };
      }
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      if (width < 1 || height < 1) {
        return { valid: false, reason: 'Invalid JPEG dimensions' };
      }
      return {
        valid: true,
        format: 'jpeg',
        mimeType: 'image/jpeg',
        extension: '.jpg',
        width,
        height,
      };
    }

    offset += segmentLength;
  }

  return { valid: false, reason: 'Could not read JPEG frame dimensions' };
}

function inspectImageBuffer(buffer, options = {}) {
  const {
    maxWidth = MAX_IMAGE_WIDTH,
    maxHeight = MAX_IMAGE_HEIGHT,
    maxPixels = MAX_IMAGE_PIXELS,
  } = options;

  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return { valid: false, reason: 'Uploaded file is empty or unreadable' };
  }

  let meta;
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    meta = parsePngMetadata(buffer);
  } else if (buffer.subarray(0, 3).equals(JPEG_SOI)) {
    meta = parseJpegMetadata(buffer);
  } else {
    return {
      valid: false,
      reason: 'File content does not match a valid JPG or PNG image signature',
    };
  }

  if (!meta.valid) {
    return meta;
  }

  if (
    meta.width > maxWidth ||
    meta.height > maxHeight ||
    meta.width * meta.height > maxPixels
  ) {
    return {
      valid: false,
      reason: `Image dimensions (${meta.width}x${meta.height}) exceed the maximum permitted ${maxWidth}x${maxHeight} limit`,
    };
  }

  return meta;
}

function validateImageFile(filePath, options = {}) {
  const buffer = fs.readFileSync(filePath);
  return inspectImageBuffer(buffer, options);
}

module.exports = {
  inspectImageBuffer,
  validateImageFile,
  MAX_IMAGE_WIDTH,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_PIXELS,
};
