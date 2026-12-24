import helmet from 'helmet';
import { readS3Config } from '../services/storage/s3Storage.js';

const splitList = (value) => (value || '').split(/[\s,]+/).map((entry) => entry.trim()).filter(Boolean);

// With STORAGE_DRIVER=s3, vehicle photos load from the bucket/CDN origin.
const storageImageOrigins = (env) => {
  if (env.STORAGE_DRIVER?.trim().toLowerCase() !== 's3') return [];
  try {
    return [new URL(readS3Config(env).publicUrl).origin];
  } catch {
    return []; // Invalid S3 settings are reported by validateEnvironment at startup.
  }
};

/**
 * Content Security Policy for the combined deployment, where Express serves the built
 * React app, the API, /uploads, and Socket.IO from one origin.
 *
 * - CSP_CONNECT_SRC: extra API/WebSocket origins (space or comma separated), only needed
 *   when VITE_API_URL or VITE_SOCKET_URL points at a different origin.
 * - CSP_IMG_SRC: extra image origins. The S3 storage origin is added automatically.
 */
export const buildCspDirectives = (env = process.env) => {
  const servesHttps = /^https:\/\//i.test(env.CLIENT_URL || '');
  return {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    scriptSrc: ["'self'"],
    scriptSrcAttr: ["'none'"],
    // React inline style attributes and Tailwind/Toastify CSS require inline styles.
    styleSrc: ["'self'", "'unsafe-inline'"],
    // blob: is needed for the local vehicle-photo preview (URL.createObjectURL); data: for QR codes.
    imgSrc: ["'self'", 'data:', 'blob:', ...storageImageOrigins(env), ...splitList(env.CSP_IMG_SRC)],
    fontSrc: ["'self'", 'data:'],
    connectSrc: ["'self'", ...splitList(env.CSP_CONNECT_SRC)],
    objectSrc: ["'none'"],
    frameSrc: ["'none'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
    // Only force HTTPS sub-resources when the site is actually served over HTTPS;
    // otherwise a plain-HTTP deployment (e.g. local Docker) would break.
    upgradeInsecureRequests: servesHttps ? [] : null
  };
};

export const securityHeaders = () => helmet({
  contentSecurityPolicy: { useDefaults: false, directives: buildCspDirectives() }
});
