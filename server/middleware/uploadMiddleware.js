import multer from 'multer';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const allowedImageTypes = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp']
]);

/** File extension used when storing an image of an allowed MIME type. */
export const imageExtension = (mimetype) => allowedImageTypes.get(mimetype);

/**
 * Detects the real image type from the file's leading "magic" bytes.
 * Returns a MIME type, or null when the content is not an allowed image.
 */
export const detectImageType = (buffer) => {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
};

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

/**
 * Builds a single-image upload middleware that:
 *  1. rejects files whose declared MIME type is not JPEG/PNG/WebP,
 *  2. caps size and file count,
 *  3. keeps the upload in memory (nothing touches disk or a bucket yet),
 *  4. checks the actual bytes and rejects content that is not a real image of the declared type.
 *
 * The validated file is left on `req.file` (`buffer`, `mimetype`); the controller stores it
 * through services/storage only once the rest of the request is valid, under a server-chosen key.
 */
export const createImageUpload = ({ fieldName = 'image' } = {}) => {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 20 },
    fileFilter: (_req, file, cb) => {
      if (allowedImageTypes.has(file.mimetype)) cb(null, true);
      else cb(badRequest('Only JPEG, PNG, and WebP images are allowed'));
    }
  }).single(fieldName);

  const verifyContent = (req) => {
    if (!req.file) return;
    if (detectImageType(req.file.buffer) === req.file.mimetype) return;
    req.file = undefined;
    throw badRequest('The uploaded file is not a valid JPEG, PNG, or WebP image');
  };

  return (req, res, next) => {
    upload(req, res, (error) => {
      if (error instanceof multer.MulterError) {
        const message = error.code === 'LIMIT_FILE_SIZE' ? 'Image must be 5 MB or smaller' : `Upload rejected: ${error.message}`;
        return res.status(400).json({ success: false, message });
      }
      if (error) return res.status(error.status || 500).json({ success: false, message: error.message });
      try {
        verifyContent(req);
        return next();
      } catch (verifyError) {
        return res.status(verifyError.status || 500).json({ success: false, message: verifyError.message });
      }
    });
  };
};
