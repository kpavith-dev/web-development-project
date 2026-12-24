import crypto from 'crypto';

export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
// Minimum gap between two verification emails to one account (on top of the per-IP limiter).
export const VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000;
// Returned as `code` on the 403 from POST /auth/login so clients can offer "resend".
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

// Only the SHA-256 hash is stored, so a database leak does not expose usable links.
export const hashVerificationToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const createVerificationToken = (now = Date.now()) => {
  const token = crypto.randomBytes(32).toString('hex');
  return {
    token,
    fields: {
      emailVerificationToken: hashVerificationToken(token),
      emailVerificationExpires: new Date(now + EMAIL_VERIFICATION_TTL_MS),
      emailVerificationSentAt: new Date(now)
    }
  };
};

export const isWellFormedVerificationToken = (token) => typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
