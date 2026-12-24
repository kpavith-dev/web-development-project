import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { test, expect } from '@playwright/test';
import {
  validateE2EEnvironment,
  assertSafeE2EConnection,
  REQUIRED_E2E_DB_NAME,
  FORBIDDEN_DEV_PORT
} from '../../server/e2eHarness.js';
import { connectTestDatabase, assertSafeTestConnection } from '../../server/test/testDbGuard.js';
import User from '../../server/models/User.js';
import mongoose from '../../server/node_modules/mongoose/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadServerTestEnv() {
  const envPath = path.resolve(__dirname, '../../server/.env.test');
  if (!fs.existsSync(envPath)) {
    throw new Error(`[Database Safety Guard] Missing .env.test file at ${envPath}`);
  }
  const parsed = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
      const idx = trimmed.indexOf('=');
      parsed[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
    }
  }
  return parsed;
}

const isPost = (fragment) => (res) => res.url().includes(fragment) && res.request().method() === 'POST';

test.describe.serial('Email verification flow (isolated test database)', () => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const student = {
    name: `E2E Verify ${runId}`,
    email: `verify_${runId}@campus-test.local`,
    password: 'ValidStudentPass123!'
  };

  test.beforeAll(async () => {
    const env = loadServerTestEnv();
    if (env.NODE_ENV !== 'test') {
      throw new Error(`[Database Safety Guard] Refusing to run stateful tests: NODE_ENV is "${env.NODE_ENV}". Expected "test".`);
    }
    const validated = validateE2EEnvironment({ nodeEnv: env.NODE_ENV, testUri: env.MONGO_TEST_URI });
    if (validated.port === FORBIDDEN_DEV_PORT || validated.dbName !== REQUIRED_E2E_DB_NAME) {
      throw new Error('[Database Safety Guard] Refusing to run against a non-E2E database.');
    }
    const health = await fetch('http://127.0.0.1:5000/api/health').then((res) => res.json());
    if (health.service !== 'smart-campus-parking-server' || health.database !== 'connected') {
      throw new Error('[Database Safety Guard] The dedicated E2E backend on http://127.0.0.1:5000 is not ready.');
    }
    await connectTestDatabase(env.MONGO_TEST_URI);
    if (assertSafeE2EConnection(mongoose.connection) !== REQUIRED_E2E_DB_NAME) {
      await mongoose.disconnect();
      throw new Error('[Database Safety Guard] Connected to the wrong database.');
    }
  });

  test.afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        assertSafeTestConnection(mongoose.connection);
        await User.deleteMany({ email: student.email });
      }
    } finally {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    }
  });

  test('register, get blocked at sign-in, resend, open the link, then sign in', async ({ page }) => {
    await test.step('register and see the "check your email" screen', async () => {
      await page.goto('/register');
      await page.getByPlaceholder('Full Name').fill(student.name);
      await page.getByPlaceholder('Email').fill(student.email);
      await page.getByPlaceholder('Password (minimum 6 characters)').fill(student.password);
      const [res] = await Promise.all([
        page.waitForResponse(isPost('/api/auth/register')),
        page.getByRole('button', { name: 'Register' }).click()
      ]);
      expect(res.status()).toBe(201);

      await expect(page.getByRole('heading', { name: 'Check your email', level: 1 })).toBeVisible();
      await expect(page.getByRole('status').getByText(student.email)).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('parking_token'))).toBeNull();

      const dbUser = await User.findOne({ email: student.email }).select('+emailVerificationToken +emailVerificationExpires');
      expect(dbUser.isVerified).toBe(false);
      expect(dbUser.emailVerificationToken).toMatch(/^[a-f0-9]{64}$/);
      expect(dbUser.emailVerificationExpires.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    });

    await test.step('resend from the check-email screen', async () => {
      const [res] = await Promise.all([
        page.waitForResponse(isPost('/api/auth/resend-verification')),
        page.getByRole('button', { name: 'Resend verification email' }).click()
      ]);
      expect(res.status()).toBe(200);
      await expect(page.locator('.Toastify__toast', { hasText: 'a new link has been sent' })).toBeVisible();
      // The button cools down so the user is not tempted to click repeatedly.
      await expect(page.getByRole('button', { name: /Email sent — resend in \d+s/ })).toBeDisabled();
    });

    await test.step('sign-in is blocked with a clear message and a resend option', async () => {
      await page.goto('/login');
      await page.getByPlaceholder('Email').fill(student.email);
      await page.getByPlaceholder('Password').fill(student.password);
      const [res] = await Promise.all([
        page.waitForResponse(isPost('/api/auth/login')),
        page.getByRole('button', { name: 'Sign In' }).click()
      ]);
      expect(res.status()).toBe(403);
      expect((await res.json()).code).toBe('EMAIL_NOT_VERIFIED');

      const notice = page.getByRole('alert').filter({ hasText: 'Verify your email to sign in' });
      await expect(notice).toBeVisible();
      await expect(notice).toContainText('verify your email address before signing in');
      await expect(notice.getByRole('button', { name: 'Resend verification email' })).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);
      expect(await page.evaluate(() => localStorage.getItem('parking_token'))).toBeNull();
    });

    await test.step('an unknown link shows an error with a way to get a new one', async () => {
      await page.goto(`/verify-email/${'f'.repeat(64)}`);
      await expect(page.getByRole('heading', { name: 'Link not valid', level: 1 })).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: 'invalid or has expired' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Resend verification email' })).toBeVisible();
    });

    // The real token only exists in the email, so plant a known one exactly as the server stores it.
    const token = crypto.randomBytes(32).toString('hex');
    await User.updateOne(
      { email: student.email },
      { $set: { emailVerificationToken: crypto.createHash('sha256').update(token).digest('hex'), emailVerificationExpires: new Date(Date.now() + 60 * 60 * 1000) } }
    );

    await test.step('opening the emailed link verifies the account', async () => {
      const [res] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/auth/verify-email/')),
        page.goto(`/verify-email/${token}`)
      ]);
      expect(res.status()).toBe(200);
      await expect(page.getByRole('heading', { name: 'Email verified', level: 1 })).toBeVisible();
      await expect(page.getByRole('status')).toContainText('Email verified. You can now sign in.');
      expect((await User.findOne({ email: student.email })).isVerified).toBe(true);
    });

    await test.step('sign in now succeeds, with the email already filled in', async () => {
      await page.getByRole('link', { name: 'Continue to sign in' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByPlaceholder('Email')).toHaveValue(student.email);
      await page.getByPlaceholder('Password').fill(student.password);
      const [res] = await Promise.all([
        page.waitForResponse(isPost('/api/auth/login')),
        page.getByRole('button', { name: 'Sign In' }).click()
      ]);
      expect(res.status()).toBe(200);
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByText('Signed in as')).toBeVisible();
    });

    await test.step('the same link cannot be used twice', async () => {
      await page.goto(`/verify-email/${token}`);
      await expect(page.getByRole('heading', { name: 'Link not valid', level: 1 })).toBeVisible();
    });
  });
});
