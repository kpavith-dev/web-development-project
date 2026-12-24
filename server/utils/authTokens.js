import jwt from 'jsonwebtoken';

// Session tokens are short-lived by default. Override with JWT_EXPIRES_IN (e.g. "8h", "2d").
export const DEFAULT_JWT_EXPIRES_IN = '1d';

export const getJwtExpiresIn = () => process.env.JWT_EXPIRES_IN?.trim() || DEFAULT_JWT_EXPIRES_IN;

/**
 * Signs a session token. The `tv` (token version) claim lets the server revoke every
 * outstanding token for a user by incrementing User.tokenVersion.
 */
export const signSessionToken = (user) => jwt.sign(
  { id: user._id.toString(), tv: user.tokenVersion ?? 0 },
  process.env.JWT_SECRET,
  { expiresIn: getJwtExpiresIn(), algorithm: 'HS256' }
);

// Tokens issued before token versioning existed carry no `tv`; treat them as version 0.
export const isTokenVersionCurrent = (decoded, user) => (decoded.tv ?? 0) === (user.tokenVersion ?? 0);
