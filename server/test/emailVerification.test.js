import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import User from '../models/User.js';
import { EMAIL_NOT_VERIFIED, EMAIL_VERIFICATION_TTL_MS, VERIFICATION_RESEND_COOLDOWN_MS } from '../utils/emailVerification.js';
import { markExistingUsersVerified } from '../scripts/verifyExistingUsers.js';
import { connectTestDatabase, assertSafeTestConnection } from './testDbGuard.js';

// Capture outgoing mail instead of talking to an SMTP server.
const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }));

const testUri = process.env.MONGO_TEST_URI?.trim();
const runtime = testUri ? describe : describe.skip;

const SMTP_ENV = { SMTP_HOST: 'smtp.test.local', SMTP_PORT: '2525', SMTP_FROM: 'parking@test.local', CLIENT_URL: 'http://client.test' };
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

runtime('Email verification', () => {
  const app = createApp();
  const password = 'Password1';
  const registration = { name: 'Verify Me', email: 'verify-me@test.local', password, role: 'student' };
  const savedEnv = {};

  const register = (body = registration) => request(app).post('/api/auth/register').send(body);
  const login = (email = registration.email, pw = password) => request(app).post('/api/auth/login').send({ email, password: pw });
  const verify = (token) => request(app).get(`/api/auth/verify-email/${token}`);
  const resend = (email = registration.email) => request(app).post('/api/auth/resend-verification').send({ email });
  // Pulls the raw token out of the most recent email's link.
  const lastEmailedToken = () => {
    const { text } = sendMail.mock.calls.at(-1)[0];
    return /http:\/\/client\.test\/verify-email\/([a-f0-9]{64})/.exec(text)?.[1];
  };
  const storedUser = (email = registration.email) => User.findOne({ email })
    .select('+emailVerificationToken +emailVerificationExpires +emailVerificationSentAt');

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET ||= 'test-secret-that-is-at-least-thirty-two-characters';
    for (const [key, value] of Object.entries(SMTP_ENV)) {
      savedEnv[key] = process.env[key];
      process.env[key] = value;
    }
    await connectTestDatabase(testUri);
  });
  beforeEach(async () => {
    assertSafeTestConnection(mongoose.connection);
    await User.deleteMany({});
    sendMail.mockReset();
    sendMail.mockResolvedValue({ messageId: 'test' });
  });

  afterAll(async () => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await mongoose.disconnect();
  });

  test('registration emails a 24-hour link, stores only its hash, and starts no session', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ verificationRequired: true, verificationEmailSent: true, user: { email: registration.email, role: 'student' } });
    expect(res.body.data.token).toBeUndefined();

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: registration.email, from: SMTP_ENV.SMTP_FROM, subject: expect.stringMatching(/verify/i) });
    const token = lastEmailedToken();
    expect(token).toMatch(/^[a-f0-9]{64}$/);

    const user = await storedUser();
    expect(user.isVerified).toBe(false);
    expect(user.emailVerificationToken).toBe(sha256(token));
    expect(user.emailVerificationToken).not.toBe(token);
    const ttl = user.emailVerificationExpires.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(EMAIL_VERIFICATION_TTL_MS - 60_000);
    expect(ttl).toBeLessThanOrEqual(EMAIL_VERIFICATION_TTL_MS);
    // Verification internals never leave the server, even when explicitly selected.
    expect(user.toJSON()).not.toHaveProperty('emailVerificationToken');
    expect(user.toJSON()).not.toHaveProperty('emailVerificationExpires');
  });

  test('blocks sign-in until verified, without revealing that to someone with the wrong password', async () => {
    await register();

    const blocked = await login();
    expect(blocked.status).toBe(403);
    expect(blocked.body).toMatchObject({ success: false, code: EMAIL_NOT_VERIFIED });
    expect(blocked.body.message).toMatch(/verify your email/i);
    expect(blocked.body.data).toBeUndefined();

    const wrongPassword = await login(registration.email, 'WrongPassword1');
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.code).toBeUndefined();
  });

  test('the emailed link verifies the account once, after which sign-in works', async () => {
    await register();
    const token = lastEmailedToken();

    const res = await verify(token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, message: 'Email verified. You can now sign in.', data: { email: registration.email } });

    const user = await storedUser();
    expect(user.isVerified).toBe(true);
    expect(user.emailVerificationToken).toBeUndefined();
    expect(user.emailVerificationExpires).toBeUndefined();

    const signedIn = await login();
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.data.token).toBeTruthy();

    // A used link cannot be replayed.
    expect((await verify(token)).status).toBe(400);
  });

  test('rejects malformed, unknown, and expired links', async () => {
    await register();
    const token = lastEmailedToken();

    for (const bad of ['not-a-token', 'A'.repeat(64), crypto.randomBytes(32).toString('hex')]) {
      const res = await verify(bad);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/invalid or has expired/);
    }

    await User.updateOne({ email: registration.email }, { $set: { emailVerificationExpires: new Date(Date.now() - 1000) } });
    expect((await verify(token)).status).toBe(400);
    expect((await storedUser()).isVerified).toBe(false);
  });

  test('resend replaces the link, honours a per-account cooldown, and answers identically for every address', async () => {
    await register();
    const firstToken = lastEmailedToken();
    const genericMessage = 'If that account still needs verification, a new link has been sent. Check your inbox.';

    // Within the cooldown nothing new is sent, but the reply is the same.
    const tooSoon = await resend();
    expect(tooSoon.status).toBe(200);
    expect(tooSoon.body.message).toBe(genericMessage);
    expect(sendMail).toHaveBeenCalledTimes(1);

    // After the cooldown a fresh link is issued and the old one stops working.
    await User.updateOne({ email: registration.email }, { $set: { emailVerificationSentAt: new Date(Date.now() - VERIFICATION_RESEND_COOLDOWN_MS - 1000) } });
    const resent = await resend();
    expect(resent.status).toBe(200);
    expect(resent.body.message).toBe(genericMessage);
    expect(sendMail).toHaveBeenCalledTimes(2);
    const secondToken = lastEmailedToken();
    expect(secondToken).not.toBe(firstToken);
    expect((await verify(firstToken)).status).toBe(400);
    expect((await verify(secondToken)).status).toBe(200);

    // Verified, unknown, and inactive accounts get the same reply and no email.
    await User.create({ name: 'Inactive', email: 'inactive@test.local', password: await bcrypt.hash(password, 10), isActive: false });
    for (const email of [registration.email, 'nobody@test.local', 'inactive@test.local']) {
      const res = await resend(email);
      expect(res.status).toBe(200);
      expect(res.body.message).toBe(genericMessage);
    }
    expect(sendMail).toHaveBeenCalledTimes(2);

    const invalid = await resend('not-an-email');
    expect(invalid.status).toBe(400);
  });

  test('registration still succeeds when the email cannot be sent, and the user can resend later', async () => {
    sendMail.mockRejectedValueOnce(new Error('SMTP down'));
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.data.verificationEmailSent).toBe(false);
    expect((await storedUser()).isVerified).toBe(false);

    delete process.env.SMTP_HOST;
    try {
      const noSmtp = await register({ ...registration, email: 'no-smtp@test.local' });
      expect(noSmtp.status).toBe(201);
      expect(noSmtp.body.data.verificationEmailSent).toBe(false);
    } finally {
      process.env.SMTP_HOST = SMTP_ENV.SMTP_HOST;
    }
  });

  test('the upgrade script verifies pre-existing accounts but leaves pending registrations alone', async () => {
    const hashed = await bcrypt.hash(password, 10);
    await User.create({ name: 'Legacy', email: 'legacy@test.local', password: hashed });
    await register();

    expect(await markExistingUsersVerified({ dryRun: true })).toEqual({ matched: 1, modified: 0 });
    expect((await User.findOne({ email: 'legacy@test.local' })).isVerified).toBe(false);

    expect(await markExistingUsersVerified()).toEqual({ matched: 1, modified: 1 });
    expect((await User.findOne({ email: 'legacy@test.local' })).isVerified).toBe(true);
    expect((await User.findOne({ email: registration.email })).isVerified).toBe(false);
    expect((await login('legacy@test.local')).status).toBe(200);
  });
});

describe('Verification email without SMTP', () => {
  const keys = ['SMTP_HOST', 'NODE_ENV', 'CLIENT_URL'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const restore = () => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  };

  test('prints the link to the console in development only, never in production', async () => {
    const { sendVerificationEmail } = await import('../services/email.js');
    sendMail.mockClear();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      delete process.env.SMTP_HOST;
      process.env.CLIENT_URL = 'http://localhost:5173/';
      const token = 'c'.repeat(64);

      process.env.NODE_ENV = 'development';
      expect(await sendVerificationEmail({ email: 'dev@test.local', name: 'Dev', token })).toBe(false);
      expect(info).toHaveBeenCalledWith(expect.stringContaining(`http://localhost:5173/verify-email/${token}`));

      info.mockClear();
      process.env.NODE_ENV = 'production';
      expect(await sendVerificationEmail({ email: 'prod@test.local', name: 'Prod', token })).toBe(false);
      expect(info).not.toHaveBeenCalled();
      expect(sendMail).not.toHaveBeenCalled();
    } finally {
      info.mockRestore();
      restore();
    }
  });
});
