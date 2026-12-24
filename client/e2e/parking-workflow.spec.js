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
import Vehicle from '../../server/models/Vehicle.js';
import ParkingArea from '../../server/models/ParkingArea.js';
import ParkingSlot from '../../server/models/ParkingSlot.js';
import Reservation from '../../server/models/Reservation.js';
import SecurityLog from '../../server/models/SecurityLog.js';
import Notification from '../../server/models/Notification.js';
import mongoose from '../../server/node_modules/mongoose/index.js';
import { campusDateKey, campusTime } from '../../server/utils/campusTime.js';

/*
 * The whole parking workflow in the browser, with three people at once: a student books a
 * slot and gets a QR pass, a security officer checks them in and out, and an admin watches the
 * Slots page, which must update live (Socket.IO) without reloading.
 *
 * The API server runs on real time, so the booking's arrival is the next whole minute and the
 * test waits for it (about a minute) before checking in.
 */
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

const minutesOf = (time) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
const timeOf = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// Signs in through the API and stores the session the way AuthContext does.
const openSignedIn = async (browser, account) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const res = await page.request.post('/api/auth/login', { data: { email: account.email, password: account.password } });
  expect(res.status()).toBe(200);
  const { token, user } = (await res.json()).data;
  await page.addInitScript(([t, u]) => {
    localStorage.setItem('parking_token', t);
    localStorage.setItem('parking_user', JSON.stringify(u));
  }, [token, user]);
  return { context, page };
};

test.describe.serial('Complete parking workflow across three signed-in users', () => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tag = runId.slice(-5).toUpperCase();
  const password = 'WorkflowCheckPass123!';
  const student = { name: `E2E Workflow Student ${runId}`, email: `wf_student_${runId}@campus-test.local`, password, role: 'student' };
  const officer = { name: `E2E Workflow Security ${runId}`, email: `wf_security_${runId}@campus-test.local`, password, role: 'security' };
  const admin = { name: `E2E Workflow Admin ${runId}`, email: `wf_admin_${runId}@campus-test.local`, password, role: 'admin' };
  const slotNumber = `WF-${tag}`;
  const vehicleNumber = `WFV-${tag}`;
  const created = { users: [], vehicleId: null, areaId: null, slotId: null };

  test.beforeAll(async () => {
    const env = loadServerTestEnv();
    if (env.NODE_ENV !== 'test') throw new Error(`[Database Safety Guard] NODE_ENV is "${env.NODE_ENV}". Expected "test".`);
    const validated = validateE2EEnvironment({ nodeEnv: env.NODE_ENV, testUri: env.MONGO_TEST_URI });
    if (validated.port === FORBIDDEN_DEV_PORT || validated.dbName !== REQUIRED_E2E_DB_NAME) {
      throw new Error('[Database Safety Guard] Refusing to run against a non-E2E database.');
    }
    await connectTestDatabase(env.MONGO_TEST_URI);
    if (assertSafeE2EConnection(mongoose.connection) !== REQUIRED_E2E_DB_NAME) throw new Error('[Database Safety Guard] Wrong database.');

    const hashed = await bcrypt.hash(password, 10);
    const users = await User.create([student, officer, admin].map((account) => ({ ...account, password: hashed, isVerified: true })));
    created.users.push(...users.map((user) => user._id));
    const area = await ParkingArea.create({ name: `E2E Workflow Zone ${tag}`, totalSlots: 2, openingTime: '00:00', closingTime: '23:59' });
    created.areaId = area._id;
    const slot = await ParkingSlot.create({ slotNumber, parkingArea: area._id, vehicleTypeAllowed: 'car' });
    created.slotId = slot._id;
    const vehicle = await Vehicle.create({ user: users[0]._id, vehicleNumber, vehicleType: 'car', vehicleBrand: 'Toyota', isPrimary: true, verificationStatus: 'verified', verifiedBy: users[2]._id, verifiedAt: new Date() });
    created.vehicleId = vehicle._id;
  });

  test.afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        assertSafeTestConnection(mongoose.connection);
        const reservations = await Reservation.find({ slot: created.slotId }).select('reservationId');
        await SecurityLog.deleteMany({ reservationId: { $in: reservations.map((item) => item.reservationId) } });
        await Reservation.deleteMany({ slot: created.slotId });
        await Notification.deleteMany({ user: { $in: created.users } });
        await Vehicle.deleteMany({ _id: created.vehicleId });
        await ParkingSlot.deleteMany({ _id: created.slotId });
        await ParkingArea.deleteMany({ _id: created.areaId });
        await User.deleteMany({ _id: { $in: created.users } });
      }
    } finally {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    }
  });

  test('book, get a QR pass, check in and out at the gate, and watch the slot update live', async ({ browser }) => {
    test.setTimeout(240_000);
    const now = new Date();
    // Next whole minute, or the one after if this one is nearly over, so booking happens before arrival.
    const arrivalMinutes = minutesOf(campusTime(now)) + (now.getSeconds() >= 40 ? 2 : 1);
    test.skip(arrivalMinutes + 60 > minutesOf('23:59'), 'Needs at least an hour before campus midnight (Asia/Colombo).');
    const today = campusDateKey(now);
    const arrival = timeOf(arrivalMinutes);
    const departure = timeOf(arrivalMinutes + 60);

    const watcher = await openSignedIn(browser, admin);
    const studentSession = await openSignedIn(browser, student);
    const gate = await openSignedIn(browser, officer);
    try {
      // The admin keeps the Slots page open for the whole test and never reloads it.
      const slotsPage = watcher.page;
      await slotsPage.goto('/slots');
      const slotCard = slotsPage.locator('.group', { has: slotsPage.getByRole('heading', { name: slotNumber, exact: true }) });
      await expect(slotCard.getByText('Available', { exact: true })).toBeVisible();

      // 1. The student books the slot through the form.
      const booking = studentSession.page;
      await booking.goto('/reservations');
      await booking.getByRole('button', { name: 'New reservation' }).click();
      await booking.getByLabel('Booking date').fill(today);
      await booking.getByLabel('Arrival time').fill(arrival);
      await booking.getByLabel('Departure time').fill(departure);
      await Promise.all([
        booking.waitForResponse((res) => res.url().includes('/api/slots') && res.status() === 200),
        booking.getByLabel('Vehicle').selectOption(String(created.vehicleId))
      ]);
      await booking.getByLabel('Available slot').selectOption(String(created.slotId));
      const [createRes] = await Promise.all([
        booking.waitForResponse((res) => res.url().endsWith('/api/reservations') && res.request().method() === 'POST'),
        booking.getByRole('button', { name: 'Confirm reservation' }).click()
      ]);
      expect(createRes.status()).toBe(201);
      const reservationCode = (await createRes.json()).data.reservationId;
      await expect(booking.locator('.Toastify__toast', { hasText: 'Reservation created successfully.' })).toBeVisible();
      const card = booking.locator('article', { hasText: reservationCode });
      await expect(card.locator('img[alt="Reservation QR"]')).toBeVisible();
      await expect(card.getByText(`${arrival} - ${departure}`)).toBeVisible();

      // A booking that has not started does not make the slot unavailable now.
      await expect(slotCard.getByText('Available', { exact: true })).toBeVisible();
      expect((await ParkingSlot.findById(created.slotId)).status).toBe('available');

      // 2. Wait for the arrival minute (server time), then the officer checks the car in.
      await expect.poll(() => campusTime() >= arrival, { timeout: 150_000, intervals: [2_000] }).toBe(true);
      const security = gate.page;
      await security.goto('/security');
      await security.getByPlaceholder('e.g. RES-... or scan QR pass').fill(reservationCode);
      await Promise.all([
        security.waitForResponse((res) => res.url().includes('/api/security/verify') && res.status() === 200),
        security.getByRole('button', { name: 'Verify pass' }).click()
      ]);
      const [checkInRes] = await Promise.all([
        security.waitForResponse((res) => res.url().includes('/api/security/check-in')),
        security.getByRole('button', { name: 'Approve entry' }).click()
      ]);
      expect(checkInRes.status()).toBe(200);
      await expect(security.getByText('Current status: checked-in')).toBeVisible();

      // The admin's open page shows the change without a reload.
      await expect(slotCard.getByText('Occupied', { exact: true })).toBeVisible({ timeout: 15_000 });

      // 3. Check-out frees the slot, again live on the admin's page.
      const [checkOutRes] = await Promise.all([
        security.waitForResponse((res) => res.url().includes('/api/security/check-out')),
        security.getByRole('button', { name: 'Approve exit' }).click()
      ]);
      expect(checkOutRes.status()).toBe(200);
      await expect(security.getByText('Current status: checked-out')).toBeVisible();
      await expect(slotCard.getByText('Available', { exact: true })).toBeVisible({ timeout: 15_000 });

      // 4. After a refresh the student sees the finished visit, and the database agrees.
      await booking.reload();
      const finished = booking.locator('article', { hasText: reservationCode });
      await expect(finished.getByText('checked-out', { exact: true })).toBeVisible();

      const stored = await Reservation.findOne({ reservationId: reservationCode });
      expect(stored.status).toBe('checked-out');
      expect(stored.checkedInAt).toBeTruthy();
      expect(stored.checkedOutAt.getTime()).toBeGreaterThanOrEqual(stored.checkedInAt.getTime());
      expect((await ParkingSlot.findById(created.slotId)).status).toBe('available');
      expect(await SecurityLog.countDocuments({ reservationId: reservationCode })).toBe(2);

      // A used pass cannot get the car in again.
      const reuse = await security.request.post('/api/security/check-in', {
        headers: { Authorization: `Bearer ${await security.evaluate(() => localStorage.getItem('parking_token'))}` },
        data: { reservationId: reservationCode }
      });
      expect(reuse.status()).toBe(400);
    } finally {
      await Promise.all([watcher.context.close(), studentSession.context.close(), gate.context.close()]);
    }
  });
});
