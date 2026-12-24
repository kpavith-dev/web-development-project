import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { test, expect } from '@playwright/test';
import bcrypt from '../../server/node_modules/bcryptjs/index.js';
import {
  validateE2EEnvironment,
  assertSafeE2EConnection,
  REQUIRED_E2E_DB_NAME,
  FORBIDDEN_DEV_PORT
} from '../../server/e2eHarness.js';
import { connectTestDatabase, assertSafeTestConnection } from '../../server/test/testDbGuard.js';
import User from '../../server/models/User.js';
import Notification from '../../server/models/Notification.js';
import mongoose from '../../server/node_modules/mongoose/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadServerTestEnv() {
  const envPath = path.resolve(__dirname, '../../server/.env.test');
  if (!fs.existsSync(envPath)) throw new Error(`[Database Safety Guard] Missing .env.test file at ${envPath}`);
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

const signIn = async (page, account) => {
  const res = await page.request.post('/api/auth/login', { data: { email: account.email, password: account.password } });
  expect(res.status()).toBe(200);
  const { token, user } = (await res.json()).data;
  await page.addInitScript(([t, u]) => {
    localStorage.setItem('parking_token', t);
    localStorage.setItem('parking_user', JSON.stringify(u));
  }, [token, user]);
};

const isInViewport = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.left >= 0 && r.right <= document.documentElement.clientWidth + 0.5;
  });

test.describe.serial('Responsive navigation', () => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const password = 'ResponsiveNavPass123!';
  // A long name is the worst case for the navbar user chip.
  const student = {
    name: `E2E Student With A Deliberately Long Display Name ${runId}`,
    email: `nav_student_${runId}@campus-test.local`,
    password,
    role: 'student'
  };
  const created = [];

  test.beforeAll(async () => {
    const env = loadServerTestEnv();
    if (env.NODE_ENV !== 'test') throw new Error(`[Database Safety Guard] NODE_ENV is "${env.NODE_ENV}". Expected "test".`);
    const validated = validateE2EEnvironment({ nodeEnv: env.NODE_ENV, testUri: env.MONGO_TEST_URI });
    if (validated.port === FORBIDDEN_DEV_PORT || validated.dbName !== REQUIRED_E2E_DB_NAME) {
      throw new Error('[Database Safety Guard] Refusing to run against a non-E2E database.');
    }
    await connectTestDatabase(env.MONGO_TEST_URI);
    if (assertSafeE2EConnection(mongoose.connection) !== REQUIRED_E2E_DB_NAME) throw new Error('[Database Safety Guard] Wrong database.');
    const dbStudent = await User.create({ ...student, password: await bcrypt.hash(password, 10), isVerified: true });
    created.push(dbStudent._id);
  });

  test.afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        assertSafeTestConnection(mongoose.connection);
        await Notification.deleteMany({ user: { $in: created } });
        await User.deleteMany({ _id: { $in: created } });
      }
    } finally {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    }
  });

  test('keeps every navbar control on screen at 360px', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const page = await context.newPage();
    await signIn(page, student);
    await page.goto('/reservations');

    for (const name of ['Open menu', 'Notifications', 'Sign out']) {
      const control = page.getByRole('button', { name, exact: true });
      await expect(control).toBeVisible();
      expect(await isInViewport(control), `${name} is outside the viewport`).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    // Booking form actions stack full-width so their labels are not truncated.
    await page.getByRole('button', { name: 'New reservation' }).click();
    for (const name of ['Cancel', 'Confirm reservation']) {
      const button = page.getByRole('button', { name, exact: true });
      await expect(button).toBeVisible();
      expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth), `${name} label is truncated`).toBe(true);
    }
    await context.close();
  });

  for (const width of [360, 768]) {
    test(`hides the closed drawer from keyboard users at ${width}px`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: 800 } });
      const page = await context.newPage();
      await signIn(page, student);
      await page.goto('/dashboard');
      const reservationsLink = page.getByRole('link', { name: 'Reservations' });
      await expect(reservationsLink).toBeHidden();

      for (let i = 0; i < 30; i += 1) {
        await page.keyboard.press('Tab');
        const focusedOffscreen = await page.evaluate(() => document.activeElement.getBoundingClientRect().right <= 0);
        expect(focusedOffscreen, `Tab ${i + 1} focused an off-screen element`).toBe(false);
      }

      await page.getByRole('button', { name: 'Open menu' }).click();
      await expect(reservationsLink).toBeVisible();
      await reservationsLink.focus();
      await expect(reservationsLink).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(reservationsLink).toBeHidden();

      await page.getByRole('button', { name: 'Open menu' }).click();
      await reservationsLink.click();
      await expect(page).toHaveURL(/\/reservations$/);
      await context.close();
    });
  }

  test('keeps the desktop sidebar and labels visible at 1440px', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await signIn(page, student);
    await page.goto('/dashboard');
    await expect(page.getByRole('link', { name: 'Reservations' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toContainText('Sign out');
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden();
    await context.close();
  });
});
