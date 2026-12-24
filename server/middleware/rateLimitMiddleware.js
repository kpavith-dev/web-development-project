import rateLimit from 'express-rate-limit';

// Same shape as every other API error, so the client can show the reason.
const errorBody = (message) => ({ success: false, message });

/**
 * Requests per IP per 15 minutes for the general API limiter.
 *
 * Each page load makes several API calls, and in local development every browser window
 * (admin, security, student) reaches the API through the Vite proxy from the same address,
 * so 100 runs out within a few minutes of a demo. NODE_ENV=development therefore allows
 * 1000. Production and an unset NODE_ENV keep 100. API_RATE_LIMIT_MAX (a positive integer)
 * overrides both.
 */
export const resolveApiRateLimit = (env = process.env) => {
  const configured = Number(env.API_RATE_LIMIT_MAX);
  if (Number.isInteger(configured) && configured > 0) return configured;
  return env.NODE_ENV === 'development' ? 1000 : 100;
};

// General API rate limiter
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: () => resolveApiRateLimit(), // read per request, like skip below
  message: errorBody('Too many requests from this IP, please try again later.'),
  standardHeaders: true, // Return rate limit info in `RateLimit-*` headers
  legacyHeaders: false, // Disable `X-RateLimit-*` headers
  validate: { xForwardedForHeader: false },
  skip: () => process.env.NODE_ENV === 'test',
});

// Stricter limiter for auth endpoints (brute-force protection)
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 failed attempts per windowMs
  message: errorBody('Too many login attempts, please try again later.'),
  skipSuccessfulRequests: true, // Don't count successful requests
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  // Rate limits remain active by default (including production and unset NODE_ENV);
  // bypasses are only permitted in the explicitly configured test environment.
  skip: () => process.env.NODE_ENV === 'test',
});

// Every request may send an email, so unlike authLimiter all requests count, not just failures.
export const verificationEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: errorBody('Too many verification email requests. Please try again later.'),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  skip: () => process.env.NODE_ENV === 'test',
});

// Limiter for reservation creation
export const reservationLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // Limit each IP to 10 requests per minute
  message: errorBody('Too many reservation attempts, please try again later.'),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  skip: () => process.env.NODE_ENV === 'test',
});

export default apiLimiter;
