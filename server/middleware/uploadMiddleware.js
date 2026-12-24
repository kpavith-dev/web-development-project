import crypto from 'crypto';
import fs from 'fs/promises';
import multer from 'multer';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const allowedImageTypes = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp']
]);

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

const readHeader = async (filePath) => {
  const handle = await fs.open(filePath, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(12), 0, 12, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
};

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

/**
 * Builds a single-image upload middleware that:
 *  1. rejects files whose declared MIME type is not JPEG/PNG/WebP,
 *  2. caps size and file count,
 *  3. stores files under a random server-chosen name (never the client's filename),
 *  4. re-checks the saved file's actual bytes and deletes it if the content is not a real image.
 */
export const createImageUpload = ({ destination, fieldName = 'image' }) => {
  const storage = multer.diskStorage({
    destination,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${allowedImageTypes.get(file.mimetype)}`)
  });

  const upload = multer({
    storage,
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 20 },
    fileFilter: (_req, file, cb) => {
      if (allowedImageTypes.has(file.mimetype)) cb(null, true);
      else cb(badRequest('Only JPEG, PNG, and WebP images are allowed'));
    }
  }).single(fieldName);

  const verifyContent = async (req) => {
    if (!req.file) return;
    let detected = null;
    try {
      detected = detectImageType(await readHeader(req.file.path));
    } catch {
      detected = null;
    }
    if (detected && detected === req.file.mimetype) return;
    await fs.rm(req.file.path, { force: true });
    req.file = undefined;
    throw badRequest('The uploaded file is not a valid JPEG, PNG, or WebP image');
  };

  return (req, res, next) => {
    upload(req, res, async (error) => {
      if (error instanceof multer.MulterError) {
        const message = error.code === 'LIMIT_FILE_SIZE' ? 'Image must be 5 MB or smaller' : `Upload rejected: ${error.message}`;
        return res.status(400).json({ success: false, message });
      }
      if (error) return res.status(error.status || 500).json({ success: false, message: error.message });
      try {
        await verifyContent(req);
        return next();
      } catch (verifyError) {
        return res.status(verifyError.status || 500).json({ success: false, message: verifyError.message });
      }
    });
  };
};
