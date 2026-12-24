import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import bcrypt from '../../server/node_modules/bcryptjs/index.js';
import {
  validateE2EEnvironment,
  assertSafeE2EConnection,
  REQUIRED_E2E_DB_NAME,
  FORBIDDEN_DEV_PORT
} from '../../server/e2eHarness.js';
import { connectTestDatabase, assertSafeTestConnection } from '../../server/test/testDbGuard.js';
import User from '../../server/models/User.js';
import Vehicle from '../../server/models/Vehicle.js';
import ParkingSlot from '../../server/models/ParkingSlot.js';
import Reservation from '../../server/models/Reservation.js';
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

const isDark = (page) => page.evaluate(() => document.documentElement.classList.contains('dark'));

// Signs in through the API and stores the session the way AuthContext does.
const signIn = async (page, account) => {
  const res = await page.request.post('/api/auth/login', { data: { email: account.email, password: account.password } });
  expect(res.status()).toBe(200);
  const { token, user } = (await res.json()).data;
  await page.addInitScript(([t, u]) => {
    localStorage.setItem('parking_token', t);
    localStorage.setItem('parking_user', JSON.stringify(u));
  }, [token, user]);
};

// WCAG AA colour contrast only; toasts are third-party and transient, so they are excluded.
const contrastViolations = async (page) => {
  const results = await new AxeBuilder({ page }).withRules(['color-contrast']).exclude('.Toastify').analyze();
  return results.violations.flatMap((violation) => violation.nodes.map((node) => `${node.target.join(' ')} :: ${node.any[0]?.message || node.failureSummary}`));
};

test.describe.serial('Light and dark themes', () => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const password = 'ThemeCheckPass123!';
  const admin = { name: `E2E Theme Admin ${runId}`, email: `theme_admin_${runId}@campus-test.local`, password, role: 'admin' };
  const student = { name: `E2E Theme Student ${runId}`, email: `theme_student_${runId}@campus-test.local`, password, role: 'student' };
  const created = { users: [], vehicles: [], reservations: [] };

  test.beforeAll(async () => {
    const env = loadServerTestEnv();
    if (env.NODE_ENV !== 'test') throw new Error(`[Database Safety Guard] NODE_ENV is "${env.NODE_ENV}". Expected "test".`);
    const validated = validateE2EEnvironment({ nodeEnv: env.NODE_ENV, testUri: env.MONGO_TEST_URI });
    if (validated.port === FORBIDDEN_DEV_PORT || validated.dbName !== REQUIRED_E2E_DB_NAME) {
      throw new Error('[Database Safety Guard] Refusing to run against a non-E2E database.');
    }
    await connectTestDatabase(env.MONGO_TEST_URI);
    if (assertSafeE2EConnection(mongoose.connection) !== REQUIRED_E2E_DB_NAME) throw new Error('[Database Safety Guard] Wrong database.');

    // Verified accounts plus a few records, so badges and status pills are part of the contrast scan.
    const hashed = await bcrypt.hash(password, 10);
    const [dbAdmin, dbStudent] = await User.create([admin, student].map((account) => ({ ...account, password: hashed, isVerified: true })));
    created.users.push(dbAdmin._id, dbStudent._id);
    const [verified, pending] = await Vehicle.create([
      { user: dbStudent._id, vehicleNumber: `THM-${runId.slice(-5)}`, vehicleType: 'car', vehicleBrand: 'Toyota', isPrimary: true, verificationStatus: 'verified', verifiedBy: dbAdmin._id, verifiedAt: new Date() },
      { user: dbStudent._id, vehicleNumber: `THP-${runId.slice(-5)}`, vehicleType: 'car', vehicleBrand: 'Honda', verificationStatus: 'pending' }
    ]);
    created.vehicles.push(verified._id, pending._id);
    const slot = await ParkingSlot.findOne({ isActive: { $ne: false } });
    if (slot) {
      const past = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
      const reservations = await Reservation.create([
        { user: dbStudent._id, slot: slot._id, vehicle: verified._id, reservationId: `THM-${runId}-1`, bookingDate: past, arrivalTime: '09:00', departureTime: '10:00', status: 'checked-out' },
        { user: dbStudent._id, slot: slot._id, vehicle: verified._id, reservationId: `THM-${runId}-2`, bookingDate: past, arrivalTime: '11:00', departureTime: '12:00', status: 'cancelled' }
      ]);
      created.reservations.push(...reservations.map((reservation) => reservation._id));
    }
  });

  test.afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        assertSafeTestConnection(mongoose.connection);
        await Reservation.deleteMany({ _id: { $in: created.reservations } });
        await Vehicle.deleteMany({ _id: { $in: created.vehicles } });
        await Notification.deleteMany({ user: { $in: created.users } });
        await User.deleteMany({ _id: { $in: created.users } });
      }
    } finally {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    }
  });

  test('follows the system preference before the app has rendered', async ({ browser }) => {
    for (const colorScheme of ['light', 'dark']) {
      const context = await browser.newContext({ colorScheme });
      const page = await context.newPage();
      // Hold the app bundle back: the theme must already be applied by public/theme-init.js.
      let releaseApp;
      const appHeld = new Promise((resolve) => { releaseApp = resolve; });
      await page.route('**/src/main.jsx', async (route) => { await appHeld; await route.continue(); });
      await page.goto('/login', { waitUntil: 'commit' });
      await page.waitForSelector('#root', { state: 'attached' });
      expect(await page.locator('#root').innerHTML()).toBe('');
      expect(await isDark(page)).toBe(colorScheme === 'dark');
      releaseApp();
      await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
      expect(await isDark(page)).toBe(colorScheme === 'dark');
      await context.close();
    }
  });

  test('the navbar toggle switches theme, overrides the system, and is remembered', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'light' });
    const page = await context.newPage();
    await signIn(page, student);
    await page.goto('/dashboard');
    const header = page.locator('header');
    await expect(header.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible();
    expect(await isDark(page)).toBe(false);

    await header.getByRole('button', { name: 'Switch to dark theme' }).click();
    expect(await isDark(page)).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem('parking_theme'))).toBe('dark');

    // The saved choice wins over the (light) system preference after a reload.
    await page.reload();
    await expect(header.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();
    expect(await isDark(page)).toBe(true);

    await header.getByRole('button', { name: 'Switch to light theme' }).click();
    expect(await isDark(page)).toBe(false);
    expect(await page.evaluate(() => localStorage.getItem('parking_theme'))).toBe('light');
    await context.close();
  });

  test('signed-out pages offer the toggle too', async ({ page }) => {
    await page.goto('/login');
    const toggle = page.getByRole('button', { name: /Switch to (light|dark) theme/ });
    await expect(toggle).toBeVisible();
    const before = await isDark(page);
    await toggle.click();
    expect(await isDark(page)).toBe(!before);
  });

  for (const theme of ['light', 'dark']) {
    test(`every page meets WCAG AA colour contrast in the ${theme} theme`, async ({ browser }) => {
      test.setTimeout(120_000);
      const failures = [];
      const scan = async (account, paths) => {
        const context = await browser.newContext({ colorScheme: theme });
        const page = await context.newPage();
        if (account) await signIn(page, account);
        for (const pagePath of paths) {
          await page.goto(pagePath);
          await page.waitForLoadState('networkidle');
          // Let entrance transitions finish so colours are final.
          await page.waitForTimeout(400);
          expect(await isDark(page), `${pagePath} theme`).toBe(theme === 'dark');
          for (const violation of await contrastViolations(page)) failures.push(`${account?.role || 'public'} ${pagePath}: ${violation}`);
        }
        await context.close();
      };
      await scan(null, ['/login', '/register', '/forgot-password', `/verify-email/${'f'.repeat(64)}`]);
      await scan(student, ['/dashboard', '/reservations', '/profile']);
      await scan(admin, ['/dashboard', '/reservations', '/areas', '/slots', '/security', '/reports', '/users', '/vehicles', '/profile']);
      expect(failures, failures.join('\n')).toEqual([]);
    });
  }
});
