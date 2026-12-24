import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Vehicle from '../models/Vehicle.js';
import { LOCAL_UPLOAD_ROOT, setStorage } from '../services/storage/index.js';
import { connectTestDatabase, assertSafeTestConnection } from './testDbGuard.js';

const testUri = process.env.MONGO_TEST_URI?.trim();
const runtime = testUri ? describe : describe.skip;

const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32)
]);

runtime('Auth hardening: token lifetime, revocation, lockout, and upload validation', () => {
  const app = createApp();
  const password = 'Password1';
  let student;

  const login = (pw = password) => request(app).post('/api/auth/login').send({ email: student.email, password: pw });
  const bearer = (token) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET ||= 'test-secret-that-is-at-least-thirty-two-characters';
    await connectTestDatabase(testUri);
  });
  beforeEach(async () => {
    assertSafeTestConnection(mongoose.connection);
    await Promise.all([User.deleteMany({}), Vehicle.deleteMany({})]);
    student = await User.create({ name: 'Locked Out', email: 'lockout@test.local', password: await bcrypt.hash(password, 10), role: 'student', isVerified: true });
  });
  afterEach(() => {
    delete process.env.JWT_EXPIRES_IN;
    delete process.env.LOGIN_MAX_ATTEMPTS;
  });
  afterAll(async () => { await mongoose.disconnect(); });

  test('issues session tokens that expire after one day by default, configurable via JWT_EXPIRES_IN', async () => {
    const res = await login();
    expect(res.status).toBe(200);
    const decoded = jwt.decode(res.body.data.token);
    expect(decoded.exp - decoded.iat).toBe(24 * 60 * 60);
    expect(decoded.tv).toBe(0);

    process.env.JWT_EXPIRES_IN = '2h';
    const shorter = jwt.decode((await login()).body.data.token);
    expect(shorter.exp - shorter.iat).toBe(2 * 60 * 60);
  });

  test('never exposes token/lockout internals in profile responses', async () => {
    const { token } = (await login()).body.data;
    const profile = await request(app).get('/api/users/profile').set(bearer(token));
    expect(profile.status).toBe(200);
    const serialized = JSON.stringify(profile.body);
    expect(serialized).not.toContain('tokenVersion');
    expect(serialized).not.toContain('failedLoginAttempts');
    expect(serialized).not.toContain('lockUntil');
  });

  test('logout-all revokes every existing token but allows signing in again', async () => {
    const first = (await login()).body.data.token;
    const second = (await login()).body.data.token;
    expect((await request(app).get('/api/vehicles').set(bearer(first))).status).toBe(200);

    expect((await request(app).post('/api/auth/logout-all')).status).toBe(401);
    expect((await request(app).post('/api/auth/logout-all').set(bearer(first))).status).toBe(200);

    for (const token of [first, second]) {
      const res = await request(app).get('/api/vehicles').set(bearer(token));
      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/revoked/i);
    }
    const fresh = (await login()).body.data.token;
    expect((await request(app).get('/api/vehicles').set(bearer(fresh))).status).toBe(200);
  });

  test('password reset revokes existing sessions and clears a lockout', async () => {
    const oldToken = (await login()).body.data.token;
    const resetToken = crypto.randomBytes(32).toString('hex');
    await User.updateOne({ _id: student._id }, {
      resetPasswordToken: crypto.createHash('sha256').update(resetToken).digest('hex'),
      resetPasswordExpires: new Date(Date.now() + 60 * 60 * 1000),
      lockUntil: new Date(Date.now() + 10 * 60 * 1000)
    });

    const reset = await request(app).post('/api/auth/reset-password').send({ token: resetToken, password: 'NewPassword2' });
    expect(reset.status).toBe(200);
    expect((await request(app).get('/api/vehicles').set(bearer(oldToken))).status).toBe(401);
    expect((await login('NewPassword2')).status).toBe(200);
  });

  test('locks the account after repeated failed passwords, even with the correct password', async () => {
    for (let i = 0; i < 4; i += 1) expect((await login('WrongPassword1')).status).toBe(401);
    // A successful login before the threshold resets the counter.
    expect((await login()).status).toBe(200);
    for (let i = 0; i < 4; i += 1) expect((await login('WrongPassword1')).status).toBe(401);
    expect((await login('WrongPassword1')).status).toBe(401); // 5th consecutive failure locks

    const locked = await login();
    expect(locked.status).toBe(423);
    expect(locked.body.message).toMatch(/locked/i);

    // Once the lock window passes, the correct password works and the lock is cleared.
    await User.updateOne({ _id: student._id }, { lockUntil: new Date(Date.now() - 1000) });
    expect((await login()).status).toBe(200);
    const stored = await User.findById(student._id).select('+failedLoginAttempts +lockUntil');
    expect(stored.failedLoginAttempts).toBe(0);
    expect(stored.lockUntil).toBeUndefined();
  });

  test('respects LOGIN_MAX_ATTEMPTS', async () => {
    process.env.LOGIN_MAX_ATTEMPTS = '2';
    expect((await login('WrongPassword1')).status).toBe(401);
    expect((await login('WrongPassword1')).status).toBe(401);
    expect((await login()).status).toBe(423);
  });

  describe('vehicle image uploads', () => {
    const vehicleFields = { vehicleNumber: 'UPL-1001', vehicleType: 'car', vehicleBrand: 'Toyota', model: 'Aqua', color: 'Blue' };
    // Tests use the default local driver (STORAGE_DRIVER unset).
    const vehicleUploadDir = path.join(LOCAL_UPLOAD_ROOT, 'vehicles');
    const filesBefore = () => new Set(fs.existsSync(vehicleUploadDir) ? fs.readdirSync(vehicleUploadDir) : []);
    const newFiles = (before) => [...filesBefore()].filter((name) => !before.has(name));
    const fileForUrl = (url) => path.join(LOCAL_UPLOAD_ROOT, url.replace(/^\/uploads\//, ''));
    const post = async (buffer, filename, contentType, fields = vehicleFields) => {
      const { token } = (await login()).body.data;
      let req = request(app).post('/api/vehicles').set(bearer(token));
      for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
      return req.attach('image', buffer, { filename, contentType });
    };
    afterEach(() => setStorage(undefined));

    test('rejects a script disguised as a PNG and deletes it from disk', async () => {
      const before = filesBefore();
      const res = await post(Buffer.from('<script>alert(1)</script>'.padEnd(64, ' ')), 'evil.png', 'image/png');
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/not a valid/i);
      expect(newFiles(before)).toEqual([]);
      expect(await Vehicle.countDocuments()).toBe(0);
    });

    test('rejects disallowed declared types and oversize files with 400', async () => {
      expect((await post(Buffer.from('GIF89a........'), 'a.gif', 'image/gif')).status).toBe(400);
      const huge = Buffer.concat([PNG_BYTES, Buffer.alloc(5 * 1024 * 1024)]);
      const res = await post(huge, 'big.png', 'image/png');
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/5 MB/);
    });

    test('accepts a real PNG and stores it under a server-generated name', async () => {
      const before = filesBefore();
      const res = await post(PNG_BYTES, '../../weird name.png', 'image/png');
      expect(res.status).toBe(201);
      const [saved] = newFiles(before);
      expect(saved).toMatch(/^\d+-[0-9a-f]{16}\.png$/);
      expect(res.body.data.imageUrl).toBe(`/uploads/vehicles/${saved}`);
      expect(fs.readFileSync(fileForUrl(res.body.data.imageUrl)).equals(PNG_BYTES)).toBe(true);
      // Served by the existing static mount.
      const served = await request(app).get(res.body.data.imageUrl);
      expect(served.status).toBe(200);
      expect(served.headers['content-type']).toBe('image/png');
      fs.rmSync(`${vehicleUploadDir}/${saved}`, { force: true });
    });

    test('stores nothing when the rest of the request is invalid', async () => {
      const before = filesBefore();
      const res = await post(PNG_BYTES, 'car.png', 'image/png', { ...vehicleFields, vehicleNumber: '!!' });
      expect(res.status).toBe(400);
      expect(newFiles(before)).toEqual([]);
    });

    test('deletes the old photo when it is replaced and the photo when the vehicle is deleted', async () => {
      const created = await post(PNG_BYTES, 'first.png', 'image/png');
      const firstFile = fileForUrl(created.body.data.imageUrl);
      expect(fs.existsSync(firstFile)).toBe(true);

      const { token } = (await login()).body.data;
      const replaced = await request(app).put(`/api/vehicles/${created.body.data._id}`).set(bearer(token)).attach('image', PNG_BYTES, { filename: 'second.png', contentType: 'image/png' });
      expect(replaced.status).toBe(200);
      const secondFile = fileForUrl(replaced.body.data.imageUrl);
      expect(secondFile).not.toBe(firstFile);
      expect(fs.existsSync(firstFile)).toBe(false);
      expect(fs.existsSync(secondFile)).toBe(true);

      expect((await request(app).delete(`/api/vehicles/${created.body.data._id}`).set(bearer(token))).status).toBe(200);
      expect(fs.existsSync(secondFile)).toBe(false);
    });

    test('answers 503 and creates no vehicle when the storage backend is down', async () => {
      setStorage({ driver: 'broken', save: async () => { throw new Error('bucket unreachable'); }, remove: async () => {}, keyFromUrl: () => null });
      const res = await post(PNG_BYTES, 'car.png', 'image/png');
      expect(res.status).toBe(503);
      expect(res.body.message).toBe('Unable to store the image right now. Please try again later.');
      expect(await Vehicle.countDocuments()).toBe(0);
    });
  });
});
