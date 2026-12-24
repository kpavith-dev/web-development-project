import { logger } from './logger.js';
import { createStorage } from '../services/storage/index.js';

const requiredEnvVars = [
  'MONGO_URI',
  'JWT_SECRET',
  'NODE_ENV'
];

export const validateEnvironment = () => {
  const requiredForEnvironment = process.env.NODE_ENV === 'production' ? [...requiredEnvVars, 'CLIENT_URL'] : requiredEnvVars;
  const missingVars = requiredForEnvironment.filter(varName => !process.env[varName]);

  if (missingVars.length > 0) {
    logger.error('Missing required environment variables', new Error('Environment validation failed'), {
      missingVars
    });
    throw new Error(`Missing required environment variables: ${missingVars.join(', ')}`);
  }

  // Validate JWT_SECRET length
  if (process.env.JWT_SECRET.length < 32) {
    logger.warn('JWT_SECRET is shorter than 32 characters. Recommended for production: 32+ characters');
  }

  // Validate MONGO_URI format
  if (!process.env.MONGO_URI.includes('mongodb')) {
    logger.error('Invalid MONGO_URI format', new Error('Invalid MongoDB URI'));
    throw new Error('MONGO_URI must be a valid MongoDB connection string');
  }

  // Without SMTP nobody can verify a new account or reset a password.
  if (process.env.NODE_ENV === 'production' && !(process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_FROM)) {
    logger.warn('SMTP is not configured (SMTP_HOST, SMTP_PORT, SMTP_FROM): verification and password-reset emails cannot be sent, so new accounts cannot be activated.');
  }

  // Fail at startup, not on the first upload, if STORAGE_DRIVER or the S3_* settings are wrong.
  const storage = createStorage();
  logger.info(`File storage driver: ${storage.driver}`);

  // Validate NODE_ENV
  const validNodeEnvs = ['development', 'production', 'test'];
  if (!validNodeEnvs.includes(process.env.NODE_ENV)) {
    logger.warn(`NODE_ENV should be one of: ${validNodeEnvs.join(', ')}`);
  }

  logger.info('Environment variables validated successfully');
};

export default validateEnvironment;
