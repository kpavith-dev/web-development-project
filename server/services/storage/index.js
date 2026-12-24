import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { logger } from '../../utils/logger.js';
import { createLocalStorage } from './localStorage.js';
import { createS3Storage, readS3Config } from './s3Storage.js';

/**
 * File storage behind one small interface, chosen by STORAGE_DRIVER:
 *   - "local" (default): server/uploads on disk, served by Express at /uploads
 *   - "s3": any S3-compatible bucket (see s3Storage.js for the S3_* variables)
 *
 * Every driver provides:
 *   save({ key, body, contentType }) -> Promise<{ key, url }>   url is what clients load
 *   remove(key)                      -> Promise<void>           missing files are not an error
 *   keyFromUrl(url)                  -> key | null              null if this driver did not store it
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const LOCAL_UPLOAD_ROOT = path.resolve(__dirname, '..', '..', 'uploads');
export const STORAGE_DRIVERS = ['local', 's3'];

export const resolveStorageDriver = (env = process.env) => {
  const driver = (env.STORAGE_DRIVER || 'local').trim().toLowerCase();
  if (!STORAGE_DRIVERS.includes(driver)) {
    throw new Error(`STORAGE_DRIVER must be one of: ${STORAGE_DRIVERS.join(', ')} (got "${env.STORAGE_DRIVER}")`);
  }
  return driver;
};

export const createStorage = (env = process.env) => (resolveStorageDriver(env) === 's3'
  ? createS3Storage(readS3Config(env))
  : createLocalStorage({ rootDir: LOCAL_UPLOAD_ROOT, publicPath: '/uploads' }));

let activeStorage;

/** The configured storage, created on first use. Throws if the configuration is invalid. */
export const getStorage = () => {
  activeStorage ??= createStorage();
  return activeStorage;
};

/** Replaces the active storage (tests); call with no argument to go back to the configured one. */
export const setStorage = (storage) => {
  activeStorage = storage;
};

/** Server-chosen object key, e.g. "vehicles/1735012345678-9f8e7d6c5b4a3921.png". */
export const buildObjectKey = (folder, extension) => `${folder}/${Date.now()}-${crypto.randomBytes(8).toString('hex')}${extension}`;

/** Raised when the storage backend cannot accept a file; reported to clients as 503. */
export class StorageUnavailableError extends Error {
  constructor(cause) {
    super('Unable to store the image right now. Please try again later.');
    this.name = 'StorageUnavailableError';
    this.status = 503;
    this.cause = cause;
  }
}

export const saveFile = async ({ folder, extension, body, contentType }) => {
  try {
    return await getStorage().save({ key: buildObjectKey(folder, extension), body, contentType });
  } catch (error) {
    logger.error('File storage write failed', error, { driver: activeStorage?.driver });
    throw new StorageUnavailableError(error);
  }
};

/**
 * Deletes a stored file by the URL saved in the database. Never throws: a leftover
 * file is better than failing the user's request. URLs from another driver are ignored.
 */
export const removeStoredFile = async (url) => {
  if (!url) return;
  try {
    const storage = getStorage();
    const key = storage.keyFromUrl(url);
    if (key) await storage.remove(key);
  } catch (error) {
    logger.warn('Unable to remove stored file', { url, error: error.message });
  }
};
