import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Vehicle from '../models/Vehicle.js';
import ParkingArea from '../models/ParkingArea.js';
import ParkingSlot from '../models/ParkingSlot.js';
import Reservation from '../models/Reservation.js';
import Notification from '../models/Notification.js';
import { campusDateBounds } from '../utils/campusTime.js';
import { connectTestDatabase, assertSafeTestConnection } from './testDbGuard.js';

const testUri = process.env.MONGO_TEST_URI?.trim();
const runtime = testUri ? describe : describe.skip;
const tokenFor = (user) => jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

runtime('Admin resources: areas, slots, dashboard, users, and reservation cancellation', () => {
  const app = createApp();
  let student; let otherStudent; let admin; let area; let slot; let vehicle;
  const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });
  const today = () => campusDateBounds(new Date()).date;

  const reservationFor = (user, overrides = {}) => Reservation.create({
    user: user._id,
    slot: slot._id,
    vehicle: vehicle._id,
    reservationId: `RES-${new mongoose.Types.ObjectId().toString()}`,
    bookingDate: today(),
    arrivalTime: '09:00',
    departureTime: '11:00',
    status: 'confirmed',
    ...overrides
  });

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET ||= 'test-secret-that-is-at-least-thirty-two-characters';
    await connectTestDatabase(testUri);
  });
  beforeEach(async () => {
    assertSafeTestConnection(mongoose.connection);
    await Promise.all([User.deleteMany({}), Vehicle.deleteMany({}), ParkingArea.deleteMany({}), ParkingSlot.deleteMany({}), Reservation.deleteMany({}), Notification.deleteMany({})]);
    [student, otherStudent, admin] = await User.create([
      { name: 'Student One', email: 'one@test.local', password: 'x', role: 'student', registrationNumber: 'REG-001' },
      { name: 'Student Two', email: 'two@test.local', password: 'x', role: 'student', isActive: false },
      { name: 'Admin', email: 'admin@test.local', password: 'x', role: 'admin' }
    ]);
    area = await ParkingArea.create({ name: 'Zone A', totalSlots: 2, openingTime: '06:00', closingTime: '22:00' });
    slot = await ParkingSlot.create({ slotNumber: 'A-01', parkingArea: area._id, vehicleTypeAllowed: 'car' });
    vehicle = await Vehicle.create({ user: student._id, vehicleNumber: 'ABC-1234', vehicleType: 'car', vehicleBrand: 'Toyota', model: 'Aqua', color: 'Blue', verificationStatus: 'verified', isActive: true });
  });
  afterAll(async () => { await mongoose.disconnect(); });

  describe('areas', () => {
    test('lists areas with live per-status slot counts (public)', async () => {
      await ParkingSlot.create({ slotNumber: 'A-02', parkingArea: area._id, status: 'maintenance' });
      const res = await request(app).get('/api/areas');
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({ name: 'Zone A', availableSlots: 1, maintenanceSlots: 1 });
    });

    test('only admins can create areas, and only allow-listed fields are stored', async () => {
      const payload = { name: 'Zone B', totalSlots: 5, openingTime: '07:00', closingTime: '19:00', availableSlots: 999 };
      expect((await request(app).post('/api/areas').set(auth(student)).send(payload)).status).toBe(403);
      const res = await request(app).post('/api/areas').set(auth(admin)).send(payload);
      expect(res.status).toBe(201);
      expect(res.body.data.availableSlots).not.toBe(999);
      expect((await request(app).post('/api/areas').set(auth(admin)).send({ name: 'Z', totalSlots: 0 })).status).toBe(400);
    });

    test('update rejects shrinking below existing slots and inverted opening hours', async () => {
      await ParkingSlot.create({ slotNumber: 'A-02', parkingArea: area._id });
      const url = `/api/areas/${area._id}`;
      expect((await request(app).put(url).set(auth(admin)).send({ totalSlots: 1 })).status).toBe(400);
      expect((await request(app).put(url).set(auth(admin)).send({ openingTime: '23:00' })).status).toBe(400);
      const ok = await request(app).put(url).set(auth(admin)).send({ name: 'Zone A North', totalSlots: 4 });
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ name: 'Zone A North', totalSlots: 4 });
      expect((await request(app).put(`/api/areas/${new mongoose.Types.ObjectId()}`).set(auth(admin)).send({ name: 'Nope' })).status).toBe(404);
    });

    test('delete is blocked by active reservations or remaining slots', async () => {
      const url = `/api/areas/${area._id}`;
      const reservation = await reservationFor(student);
      expect((await request(app).delete(url).set(auth(admin))).status).toBe(409);
      await reservation.deleteOne();
      const blocked = await request(app).delete(url).set(auth(admin));
      expect(blocked.status).toBe(409);
      expect(blocked.body.message).toMatch(/slots/);
      await ParkingSlot.deleteMany({});
      expect((await request(app).delete(url).set(auth(admin))).status).toBe(200);
      expect(await ParkingArea.countDocuments()).toBe(0);
    });
  });

  describe('slots', () => {
    test('availability filter hides slots with overlapping reservations only', async () => {
      await reservationFor(student, { arrivalTime: '09:00', departureTime: '11:00' });
      const date = today().toISOString().slice(0, 10);
      const overlapping = await request(app).get('/api/slots').query({ date, arrivalTime: '10:00', departureTime: '12:00' });
      expect(overlapping.status).toBe(200);
      expect(overlapping.body.data).toHaveLength(0);
      const after = await request(app).get('/api/slots').query({ date, arrivalTime: '11:00', departureTime: '12:00' });
      expect(after.body.data.map((s) => s.slotNumber)).toEqual(['A-01']);
      expect((await request(app).get('/api/slots').query({ date, arrivalTime: '12:00', departureTime: '11:00' })).status).toBe(400);
    });

    test('filters by vehicle type and excludes maintenance slots and inactive areas', async () => {
      await ParkingSlot.create({ slotNumber: 'A-02', parkingArea: area._id, vehicleTypeAllowed: 'ev' });
      expect((await request(app).get('/api/slots').query({ vehicleType: 'ev' })).body.data.map((s) => s.slotNumber)).toEqual(['A-02']);
      await ParkingSlot.updateOne({ _id: slot._id }, { status: 'maintenance' });
      expect((await request(app).get('/api/slots').query({ vehicleType: 'car' })).body.data).toHaveLength(0);
      await ParkingArea.updateOne({ _id: area._id }, { isActive: false });
      expect((await request(app).get('/api/slots')).body.data).toHaveLength(0);
    });

    test('create enforces the area capacity', async () => {
      const make = (slotNumber) => request(app).post('/api/slots').set(auth(admin)).send({ slotNumber, parkingArea: area._id.toString(), vehicleTypeAllowed: 'car' });
      expect((await make('A-02')).status).toBe(201);
      const full = await make('A-03');
      expect(full.status).toBe(409);
      expect((await request(app).post('/api/slots').set(auth(admin)).send({ slotNumber: 'X-1', parkingArea: new mongoose.Types.ObjectId().toString(), vehicleTypeAllowed: 'car' })).status).toBe(404);
    });

    test('get by id, update, and moving to a full area', async () => {
      expect((await request(app).get(`/api/slots/${slot._id}`)).body.data.slotNumber).toBe('A-01');
      expect((await request(app).get(`/api/slots/${new mongoose.Types.ObjectId()}`)).status).toBe(404);
      const full = await ParkingArea.create({ name: 'Tiny', totalSlots: 1, openingTime: '06:00', closingTime: '22:00' });
      await ParkingSlot.create({ slotNumber: 'T-01', parkingArea: full._id });
      const move = await request(app).put(`/api/slots/${slot._id}`).set(auth(admin)).send({ slotNumber: 'A-01', parkingArea: full._id.toString(), vehicleTypeAllowed: 'car' });
      expect(move.status).toBe(409);
      const update = await request(app).put(`/api/slots/${slot._id}`).set(auth(admin)).send({ slotNumber: 'A-01', parkingArea: area._id.toString(), vehicleTypeAllowed: 'ev', status: 'maintenance' });
      expect(update.status).toBe(200);
      expect(update.body.data).toMatchObject({ vehicleTypeAllowed: 'ev', status: 'maintenance' });
    });

    test('delete is blocked while the slot has an active reservation', async () => {
      const reservation = await reservationFor(student);
      expect((await request(app).delete(`/api/slots/${slot._id}`).set(auth(admin))).status).toBe(409);
      reservation.status = 'checked-out';
      await reservation.save();
      expect((await request(app).delete(`/api/slots/${slot._id}`).set(auth(admin))).status).toBe(200);
      expect((await request(app).delete(`/api/slots/${slot._id}`).set(auth(admin))).status).toBe(404);
    });
  });

  test('dashboard reports counts for today and peak arrival hours', async () => {
    await reservationFor(student, { arrivalTime: '08:00', departureTime: '09:00' });
    await reservationFor(student, { arrivalTime: '08:00', departureTime: '10:00' });
    await reservationFor(student, { arrivalTime: '13:00', departureTime: '14:00', status: 'cancelled' });
    const res = await request(app).get('/api/dashboard').set(auth(student));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ totalUsers: 3, totalAreas: 1, totalSlots: 1, availableSlots: 1, todaysReservations: 3, monthlyReservations: 3 });
    expect(res.body.data.peakParkingHours[0]).toBe('08:00');
    expect(res.body.data.peakParkingHours).not.toContain('13:00');
    expect((await request(app).get('/api/dashboard')).status).toBe(401);
  });

  describe('users', () => {
    test('profile update only changes allow-listed fields', async () => {
      const res = await request(app).put('/api/users/profile').set(auth(student)).send({ name: 'Renamed', role: 'admin', isActive: false, phoneNumber: '+94 71 234 5678' });
      expect(res.status).toBe(200);
      const stored = await User.findById(student._id);
      expect(stored).toMatchObject({ name: 'Renamed', role: 'student', isActive: true, phoneNumber: '+94 71 234 5678' });
      expect(res.body.data.password).toBeUndefined();
    });

    test('admin list supports role, active, and search filters with pagination, without secrets', async () => {
      const list = await request(app).get('/api/users').set(auth(admin)).query({ role: 'student', limit: 1 });
      expect(list.status).toBe(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.pagination).toMatchObject({ page: 1, limit: 1, total: 2, totalPages: 2 });
      expect(JSON.stringify(list.body)).not.toMatch(/password|resetPassword/);
      expect((await request(app).get('/api/users').set(auth(admin)).query({ active: 'false' })).body.data.map((u) => u.email)).toEqual(['two@test.local']);
      expect((await request(app).get('/api/users').set(auth(admin)).query({ search: 'reg-001' })).body.data.map((u) => u.email)).toEqual(['one@test.local']);
      // Regex metacharacters are escaped rather than interpreted.
      expect((await request(app).get('/api/users').set(auth(admin)).query({ search: '.*' })).body.data).toHaveLength(0);
      expect((await request(app).get('/api/users').set(auth(student))).status).toBe(403);
    });

    test('admin detail includes vehicles and reservations', async () => {
      await reservationFor(student);
      const res = await request(app).get(`/api/users/${student._id}`).set(auth(admin));
      expect(res.status).toBe(200);
      expect(res.body.data.vehicles).toHaveLength(1);
      expect(res.body.data.reservations[0].slot.slotNumber).toBe('A-01');
      expect((await request(app).get(`/api/users/${new mongoose.Types.ObjectId()}`).set(auth(admin))).status).toBe(404);
    });

    test('admin can change roles and activation but not remove their own admin access', async () => {
      const promote = await request(app).patch(`/api/users/${student._id}`).set(auth(admin)).send({ role: 'security', isActive: false });
      expect(promote.status).toBe(200);
      expect(promote.body.data).toMatchObject({ role: 'security', isActive: false });
      expect(promote.body.data.password).toBeUndefined();
      expect((await request(app).patch(`/api/users/${student._id}`).set(auth(admin)).send({ role: 'superuser' })).status).toBe(400);
      expect((await request(app).patch(`/api/users/${admin._id}`).set(auth(admin)).send({ role: 'student' })).status).toBe(400);
      expect((await request(app).patch(`/api/users/${admin._id}`).set(auth(admin)).send({ isActive: false })).status).toBe(400);
    });

    test('deactivating a user immediately invalidates their existing token', async () => {
      const token = tokenFor(student);
      expect((await request(app).get('/api/users/profile').set({ Authorization: `Bearer ${token}` })).status).toBe(200);
      await request(app).patch(`/api/users/${student._id}`).set(auth(admin)).send({ isActive: false });
      expect((await request(app).get('/api/users/profile').set({ Authorization: `Bearer ${token}` })).status).toBe(401);
    });
  });

  describe('reservation cancellation', () => {
    test('owner can cancel; other students cannot; admins can', async () => {
      const mine = await reservationFor(student);
      await User.updateOne({ _id: otherStudent._id }, { isActive: true });
      expect((await request(app).delete(`/api/reservations/${mine._id}`).set(auth(otherStudent))).status).toBe(403);
      const cancelled = await request(app).delete(`/api/reservations/${mine._id}`).set(auth(student));
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.data.status).toBe('cancelled');
      expect(await Notification.countDocuments({ user: student._id, type: 'reservation-cancelled' })).toBe(1);

      const another = await reservationFor(student, { arrivalTime: '12:00', departureTime: '13:00' });
      expect((await request(app).delete(`/api/reservations/${another._id}`).set(auth(admin))).status).toBe(200);
    });

    test('only pending or confirmed reservations can be cancelled', async () => {
      const done = await reservationFor(student, { status: 'checked-in' });
      expect((await request(app).delete(`/api/reservations/${done._id}`).set(auth(student))).status).toBe(400);
      expect((await request(app).delete(`/api/reservations/${new mongoose.Types.ObjectId()}`).set(auth(student))).status).toBe(404);
    });
  });
});
