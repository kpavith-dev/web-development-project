import { createServer } from 'http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

import { createApp } from '../app.js';
import { signParkingPass } from '../controllers/reservationController.js';
import { processReservationLifecycle } from '../services/reservationLifecycle.js';
import { initializeSocket } from '../socket.js';
import User from '../models/User.js';
import Vehicle from '../models/Vehicle.js';
import ParkingArea from '../models/ParkingArea.js';
import ParkingSlot from '../models/ParkingSlot.js';
import Reservation from '../models/Reservation.js';
import Notification from '../models/Notification.js';
import SecurityLog from '../models/SecurityLog.js';
import Report from '../models/Report.js';
import { connectTestDatabase, assertSafeTestConnection } from './testDbGuard.js';

/*
 * End-to-end parking rules at the API level, on the disposable test database, with a
 * controlled campus clock. Only Date is faked: MongoDB, timers, and HTTP keep real time.
 * Campus time is Asia/Colombo (UTC+05:30, no daylight saving).
 */
const testUri = process.env.MONGO_TEST_URI?.trim();
const suite = testUri ? describe : describe.skip;

const TODAY = '2027-03-10';
const TOMORROW = '2027-03-11';
const LATER_THIS_MONTH = '2027-03-20';
const NEXT_MONTH = '2027-04-02';
const campusInstant = (time, date = TODAY) => new Date(`${date}T${time}+05:30`);
const setCampusClock = (time, date = TODAY) => vi.setSystemTime(campusInstant(time.length === 5 ? `${time}:00` : time, date));

suite('parking workflow on an isolated replica-set database with a controlled campus clock', () => {
  const app = createApp();
  let student; let other; let third; let security; let admin;
  let area; let slotA; let slotB; let slotC; let maintenanceSlot; let inactiveSlot;
  let studentCar; let studentSecondCar; let otherCar; let thirdCar;

  const auth = (user) => ({ Authorization: `Bearer ${jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' })}` });
  const book = (user, vehicle, slot, bookingDate, arrivalTime, departureTime) => request(app)
    .post('/api/reservations')
    .set(auth(user))
    .send({ slot: slot._id.toString(), vehicle: vehicle._id.toString(), bookingDate, arrivalTime, departureTime });
  const checkIn = (body) => request(app).post('/api/security/check-in').set(auth(security)).send(body);
  const checkOut = (body) => request(app).post('/api/security/check-out').set(auth(security)).send(body);
  const qrFor = (reservation) => signParkingPass({ reservationId: reservation.reservationId, userId: reservation.user, slotId: reservation.slot, vehicleId: reservation.vehicle });
  const slotStatus = async (slot) => (await ParkingSlot.findById(slot._id)).status;
  const dashboard = async (user = admin) => (await request(app).get('/api/dashboard').set(auth(user))).body.data;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET ||= 'workflow-test-secret-that-is-at-least-thirty-two-characters';
    await connectTestDatabase(testUri);
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    setCampusClock('09:00');
    assertSafeTestConnection(mongoose.connection);
    await Promise.all([SecurityLog, Notification, Report, Reservation, Vehicle, ParkingSlot, ParkingArea, User].map((Model) => Model.deleteMany({})));
    [student, other, third, security, admin] = await User.create([
      { name: 'Workflow Student', email: 'wf-student@test.local', password: 'Password1', role: 'student', isVerified: true },
      { name: 'Workflow Other', email: 'wf-other@test.local', password: 'Password1', role: 'student', isVerified: true },
      { name: 'Workflow Third', email: 'wf-third@test.local', password: 'Password1', role: 'lecturer', isVerified: true },
      { name: 'Workflow Security', email: 'wf-security@test.local', password: 'Password1', role: 'security', isVerified: true },
      { name: 'Workflow Admin', email: 'wf-admin@test.local', password: 'Password1', role: 'admin', isVerified: true }
    ]);
    area = await ParkingArea.create({ name: 'Workflow Area', totalSlots: 10, openingTime: '07:00', closingTime: '21:00' });
    [slotA, slotB, slotC, maintenanceSlot, inactiveSlot] = await ParkingSlot.create([
      { slotNumber: 'WF-A', parkingArea: area._id, vehicleTypeAllowed: 'car' },
      { slotNumber: 'WF-B', parkingArea: area._id, vehicleTypeAllowed: 'car' },
      { slotNumber: 'WF-C', parkingArea: area._id, vehicleTypeAllowed: 'car' },
      { slotNumber: 'WF-MAINT', parkingArea: area._id, vehicleTypeAllowed: 'car', status: 'maintenance' },
      { slotNumber: 'WF-INACTIVE', parkingArea: area._id, vehicleTypeAllowed: 'car', isActive: false }
    ]);
    const verified = { vehicleType: 'car', verificationStatus: 'verified', verifiedBy: admin._id, verifiedAt: new Date() };
    [studentCar, studentSecondCar, otherCar, thirdCar] = await Vehicle.create([
      { user: student._id, vehicleNumber: 'WF-1001', ...verified },
      { user: student._id, vehicleNumber: 'WF-1002', ...verified },
      { user: other._id, vehicleNumber: 'WF-2001', ...verified },
      { user: third._id, vehicleNumber: 'WF-3001', ...verified }
    ]);
  });

  afterEach(() => { vi.useRealTimers(); });
  afterAll(async () => { await mongoose.disconnect(); });

  test('books a slot, issues a QR pass, checks in and out through security, and frees the slot', async () => {
    const created = await book(student, studentCar, slotA, TODAY, '10:00', '12:00');
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('pending');
    expect(created.body.data.qrCode).toMatch(/^data:image\/png;base64,/);
    const reservation = await Reservation.findById(created.body.data._id);
    const qrData = qrFor(reservation);

    // A booking that has not started yet does not change the slot's live state.
    expect(await slotStatus(slotA)).toBe('available');
    expect((await request(app).post('/api/security/verify').set(auth(security)).send({ qrData })).status).toBe(200);

    setCampusClock('09:59');
    const early = await checkIn({ qrData });
    expect(early.status).toBe(400);
    expect(early.body.message).toBe('Check-in is only available during the reservation arrival window.');

    setCampusClock('10:00');
    const entered = await checkIn({ qrData });
    expect(entered.status).toBe(200);
    expect(entered.body.data.status).toBe('checked-in');
    expect(await slotStatus(slotA)).toBe('occupied');
    const blockedSlots = await request(app).get('/api/slots').query({ date: TODAY, arrivalTime: '10:00', departureTime: '12:00' }).set(auth(other));
    expect(blockedSlots.body.data.map((slot) => slot.slotNumber)).not.toContain('WF-A');

    const repeated = await checkIn({ qrData });
    expect(repeated.status).toBe(400);
    expect(repeated.body.message).toBe('Reservation is not eligible for check-in.');

    setCampusClock('11:30');
    const exited = await checkOut({ reservationId: reservation.reservationId });
    expect(exited.status).toBe(200);
    expect(exited.body.data.status).toBe('checked-out');
    expect(await slotStatus(slotA)).toBe('available');

    const stored = await Reservation.findById(reservation._id);
    expect(stored.status).toBe('checked-out');
    expect(stored.checkedInAt.toISOString()).toBe(campusInstant('10:00:00').toISOString());
    expect(stored.checkedOutAt.toISOString()).toBe(campusInstant('11:30:00').toISOString());
    const ownList = await request(app).get('/api/reservations').set(auth(student));
    expect(ownList.body.data.find((item) => item._id === reservation._id.toString()).status).toBe('checked-out');
    const freedSlots = await request(app).get('/api/slots').query({ date: TODAY, arrivalTime: '10:00', departureTime: '12:00' }).set(auth(other));
    expect(freedSlots.body.data.map((slot) => slot.slotNumber)).toContain('WF-A');

    expect((await checkOut({ qrData })).status).toBe(400);
    expect((await checkIn({ qrData })).status).toBe(400);
    expect(await SecurityLog.countDocuments({ reservationId: reservation.reservationId })).toBe(2);
  });

  test('broadcasts live slot changes after committed writes and never for rejected ones', async () => {
    // Record what connected clients would receive, using the same Socket.IO server the controllers emit on.
    const io = initializeSocket(createServer());
    const broadcasts = [];
    const toSpy = vi.spyOn(io, 'to').mockImplementation((room) => ({
      emit: (event, slot) => { broadcasts.push({ room, event, slot: slot?.slotNumber, status: slot?.status }); return true; }
    }));
    try {
      const created = await book(student, studentCar, slotA, TODAY, '10:00', '11:00');
      expect(created.status).toBe(201);
      // The booking starts at 10:00, so other clients still see the slot as available at 09:00.
      expect(broadcasts).toEqual([{ room: 'parking-live', event: 'slot:updated', slot: 'WF-A', status: 'available' }]);
      const pass = { reservationId: created.body.data.reservationId };
      const otherBooking = await book(other, otherCar, slotB, TODAY, '10:30', '11:30');
      expect(otherBooking.status).toBe(201);
      expect(broadcasts).toHaveLength(2);

      expect((await book(third, thirdCar, slotA, TODAY, '10:30', '11:30')).status).toBe(409);
      expect((await checkIn(pass)).status).toBe(400);
      expect((await request(app).delete(`/api/reservations/${otherBooking.body.data._id}`).set(auth(student))).status).toBe(403);
      expect(broadcasts).toHaveLength(2);

      setCampusClock('10:00');
      expect((await checkIn(pass)).status).toBe(200);
      expect(broadcasts.at(-1)).toMatchObject({ slot: 'WF-A', status: 'occupied' });
      expect(await slotStatus(slotA)).toBe('occupied');
      expect((await checkIn(pass)).status).toBe(400);
      expect(broadcasts).toHaveLength(3);

      setCampusClock('10:45');
      expect((await checkOut(pass)).status).toBe(200);
      expect(broadcasts.at(-1)).toMatchObject({ slot: 'WF-A', status: 'available' });
      expect((await request(app).delete(`/api/reservations/${otherBooking.body.data._id}`).set(auth(other))).status).toBe(200);
      expect(broadcasts.at(-1)).toMatchObject({ slot: 'WF-B', status: 'available' });
      expect(broadcasts).toHaveLength(5);
    } finally {
      toSpy.mockRestore();
      io.close();
    }
  });

  test('applies the arrival window boundaries and the departure cutoff', async () => {
    const late = (await book(student, studentCar, slotA, TODAY, '10:00', '12:00')).body.data;
    const onTime = (await book(other, otherCar, slotB, TODAY, '10:00', '12:00')).body.data;
    const shortStay = (await book(third, thirdCar, slotC, TODAY, '10:00', '10:10')).body.data;
    expect([late, onTime, shortStay].every((item) => item?.reservationId)).toBe(true);

    setCampusClock('09:59:59');
    expect((await checkIn({ reservationId: onTime.reservationId })).status).toBe(400);

    // The window closes 15 minutes (the grace period) after arrival.
    setCampusClock('10:14:59');
    expect((await checkIn({ reservationId: onTime.reservationId })).status).toBe(200);

    setCampusClock('10:15:01');
    const tooLate = await checkIn({ reservationId: late.reservationId });
    expect(tooLate.status).toBe(400);
    expect((await Reservation.findById(late._id)).status).toBe('pending');

    // A stay shorter than the grace period cannot be entered after its departure time.
    setCampusClock('10:11');
    const afterDeparture = await checkIn({ reservationId: shortStay.reservationId });
    expect(afterDeparture.status).toBe(400);
    expect(afterDeparture.body.message).toBe('Check-in is only available during the reservation arrival window.');
  });

  test('rejects invalid times, past bookings, closed hours, maintenance and inactive slots', async () => {
    const cases = [
      ['departure before arrival', studentCar, slotA, TOMORROW, '11:00', '10:00', /departure time must be after arrival time/i],
      ['zero-length stay', studentCar, slotA, TOMORROW, '10:00', '10:00', /departure time must be after arrival time/i],
      ['impossible clock time', studentCar, slotA, TOMORROW, '25:00', '26:00', /time format/i],
      ['impossible calendar date', studentCar, slotA, '2027-02-30', '10:00', '11:00', /valid booking date/i],
      ['a past date', studentCar, slotA, '2027-03-09', '10:00', '11:00', /in the past/i],
      ['an arrival earlier today', studentCar, slotA, TODAY, '08:30', '10:00', /must be in the future/i],
      ['before opening time', studentCar, slotA, TOMORROW, '06:30', '08:00', /closed at the selected time/i],
      ['after closing time', studentCar, slotA, TOMORROW, '20:00', '21:30', /closed at the selected time/i],
      ['a maintenance slot', studentCar, maintenanceSlot, TOMORROW, '10:00', '11:00', /under maintenance/i],
      ['an inactive slot', studentCar, inactiveSlot, TOMORROW, '10:00', '11:00', /inactive/i],
      ['another user’s vehicle', otherCar, slotA, TOMORROW, '10:00', '11:00', /not found for your account/i]
    ];
    for (const [label, vehicle, slot, date, arrival, departure, message] of cases) {
      const response = await book(student, vehicle, slot, date, arrival, departure);
      expect(response.status, label).toBe(400);
      expect(JSON.stringify(response.body), label).toMatch(message);
    }
    expect(await Reservation.countDocuments()).toBe(0);

    const listed = await request(app).get('/api/slots').set(auth(student));
    expect(listed.body.data.map((slot) => slot.slotNumber).sort()).toEqual(['WF-A', 'WF-B', 'WF-C']);
  });

  test('a cancelled pass cannot be used and its time becomes bookable again', async () => {
    const created = (await book(student, studentCar, slotA, TODAY, '10:00', '11:00')).body.data;
    const reservation = await Reservation.findById(created._id);
    expect((await request(app).delete(`/api/reservations/${created._id}`).set(auth(student))).status).toBe(200);
    expect((await request(app).delete(`/api/reservations/${created._id}`).set(auth(student))).status).toBe(400);

    setCampusClock('10:01');
    const byReference = await checkIn({ reservationId: created.reservationId });
    expect(byReference.status).toBe(400);
    expect(byReference.body.message).toBe('Invalid or expired parking pass.');
    expect((await checkIn({ qrData: qrFor(reservation) })).status).toBe(400);
    expect((await Reservation.findById(created._id)).status).toBe('cancelled');

    setCampusClock('09:00');
    expect((await book(other, otherCar, slotA, TODAY, '10:00', '11:00')).status).toBe(201);
  });

  test('allows bookings that touch but do not overlap, and rejects a one-minute overlap', async () => {
    expect((await book(student, studentCar, slotA, TOMORROW, '10:00', '11:00')).status).toBe(201);
    expect((await book(other, otherCar, slotA, TOMORROW, '11:00', '12:00')).status).toBe(201);
    expect((await book(student, studentCar, slotB, TOMORROW, '11:00', '12:00')).status).toBe(201);
    expect((await book(other, otherCar, slotA, TOMORROW, '09:00', '10:00')).status).toBe(201);

    const overlap = await book(third, thirdCar, slotA, TOMORROW, '10:59', '11:30');
    expect(overlap.status).toBe(409);
    expect(overlap.body.message).toBe('Another reservation overlaps this time');
    expect(await Reservation.countDocuments({ slot: slotA._id, status: 'pending' })).toBe(3);
  });

  test('two users racing for the same slot within the same millisecond get one booking and one conflict', async () => {
    // The frozen clock makes both requests read the same time, which exposed that the slot
    // lock used to write an unchanged value and so did not make the transactions conflict.
    for (const hour of ['10', '12', '14']) {
      const [first, second] = await Promise.all([
        book(student, studentCar, slotA, TOMORROW, `${hour}:00`, `${hour}:45`),
        book(other, otherCar, slotA, TOMORROW, `${hour}:30`, `${hour}:59`)
      ]);
      expect([first.status, second.status].sort(), `round ${hour}:00`).toEqual([201, 409]);
      expect([first, second].find((response) => response.status === 409).body.message).toBe('Another reservation overlaps this time');
    }
    expect(await Reservation.countDocuments({ slot: slotA._id, status: 'pending' })).toBe(3);
  });

  test('one user cannot hold overlapping bookings on different slots, even when the requests race', async () => {
    expect((await book(student, studentCar, slotA, TOMORROW, '09:00', '10:00')).status).toBe(201);
    const sequential = await book(student, studentSecondCar, slotB, TOMORROW, '09:30', '10:30');
    expect(sequential.status).toBe(409);
    expect(sequential.body.message).toBe('You already have an active reservation during that time');

    for (const hour of ['11', '13', '15', '17', '19']) {
      const [first, second] = await Promise.all([
        book(student, studentCar, slotA, TOMORROW, `${hour}:00`, `${hour}:45`),
        book(student, studentSecondCar, slotB, TOMORROW, `${hour}:15`, `${hour}:59`)
      ]);
      expect([first.status, second.status].sort(), `round ${hour}:00`).toEqual([201, 409]);
    }
    expect(await Reservation.countDocuments({ user: student._id, status: 'pending' })).toBe(6);
  });

  test('enforces role and ownership rules with ordinary accounts', async () => {
    const created = (await book(student, studentCar, slotA, TOMORROW, '10:00', '11:00')).body.data;
    const path = `/api/reservations/${created._id}`;

    const othersList = await request(app).get('/api/reservations').set(auth(other));
    expect(othersList.body.data.map((item) => item._id)).not.toContain(created._id);
    expect((await request(app).put(path).set(auth(other)).send({ arrivalTime: '10:30' })).status).toBe(403);
    expect((await request(app).delete(path).set(auth(other))).status).toBe(403);

    expect((await request(app).post('/api/security/check-in').set(auth(student)).send({ reservationId: created.reservationId })).status).toBe(403);
    expect((await request(app).post(`${path}/check-in`).set(auth(student))).status).toBe(403);
    expect((await request(app).post('/api/security/verify').set(auth(student)).send({ reservationId: created.reservationId })).status).toBe(403);
    expect((await request(app).post('/api/reports').set(auth(student)).send({ type: 'daily' })).status).toBe(403);
    expect((await request(app).post('/api/reports').set(auth(security)).send({ type: 'daily' })).status).toBe(403);

    const securityList = await request(app).get('/api/reservations').set(auth(security));
    expect(securityList.body.data.map((item) => item._id)).toContain(created._id);
    expect((await request(app).delete(path).set(auth(security))).status).toBe(403);
    expect((await Reservation.findById(created._id)).status).toBe('pending');

    expect((await request(app).delete(path).set(auth(admin))).status).toBe(200);
    expect((await Reservation.findById(created._id)).status).toBe('cancelled');
  });

  test('answers 503 with setup instructions, and writes nothing, when MongoDB cannot run transactions', async () => {
    const created = (await book(student, studentCar, slotA, TODAY, '10:00', '11:00')).body.data;
    // Simulates a standalone mongod: the driver error a booking actually received from one.
    const standaloneError = new Error('This MongoDB deployment does not support retryable writes. Please add retryWrites=false to your connection string.');
    const startSession = vi.spyOn(mongoose, 'startSession').mockResolvedValue({ withTransaction: async () => { throw standaloneError; }, endSession: async () => {} });
    try {
      const booking = await book(other, otherCar, slotB, TOMORROW, '10:00', '11:00');
      expect(booking.status).toBe(503);
      expect(booking.body.message).toMatch(/replica set/);
      setCampusClock('10:00');
      const entry = await checkIn({ reservationId: created.reservationId });
      expect(entry.status).toBe(503);
      expect(entry.body.message).toMatch(/replica set/);
    } finally {
      startSession.mockRestore();
    }
    expect(await Reservation.countDocuments({ user: other._id })).toBe(0);
    expect((await Reservation.findById(created._id)).status).toBe('pending');
  });

  test('dashboard, areas, and reports agree, and future bookings do not count as occupied', async () => {
    const inUse = (await book(other, otherCar, slotB, TODAY, '09:30', '10:30')).body.data;
    const laterToday = (await book(student, studentCar, slotA, TODAY, '10:00', '11:00')).body.data;
    const cancelled = (await book(third, thirdCar, slotC, TODAY, '12:00', '13:00')).body.data;
    for (const date of [TOMORROW, LATER_THIS_MONTH, NEXT_MONTH]) expect((await book(student, studentCar, slotA, date, '10:00', '11:00')).status).toBe(201);
    expect((await request(app).delete(`/api/reservations/${cancelled._id}`).set(auth(third))).status).toBe(200);
    setCampusClock('09:35');
    expect((await checkIn({ reservationId: inUse.reservationId })).status).toBe(200);

    setCampusClock('09:40');
    const stats = await dashboard();
    expect(stats).toMatchObject({ totalSlots: 5, activeSlots: 4, availableSlots: 2, occupiedSlots: 1, reservedSlots: 0, maintenanceSlots: 1, todaysReservations: 3 });

    const daily = (await request(app).post('/api/reports').set(auth(admin)).send({ type: 'daily' })).body.data.summary;
    expect(daily).toMatchObject({ totalReservations: stats.todaysReservations, cancelled: 1, checkIns: 1, availableSlots: stats.availableSlots, occupiedSlots: stats.occupiedSlots, reservedSlots: stats.reservedSlots });
    expect(daily.utilization).toBe(Math.round(((stats.occupiedSlots + stats.reservedSlots) / stats.activeSlots) * 100));

    // "This month" means the same campus date range in both places: the 1st up to today.
    const monthly = (await request(app).post('/api/reports').set(auth(admin)).send({ type: 'monthly' })).body.data.summary;
    expect(monthly.totalReservations).toBe(3);
    expect(stats.monthlyReservations).toBe(monthly.totalReservations);

    const areaRow = (await request(app).get('/api/areas').set(auth(admin))).body.data.find((item) => item.name === 'Workflow Area');
    expect(areaRow).toMatchObject({ availableSlots: stats.availableSlots, occupiedSlots: stats.occupiedSlots, reservedSlots: stats.reservedSlots, maintenanceSlots: stats.maintenanceSlots });

    // Once the later booking's arrival time is reached, the minute job marks its slot reserved.
    setCampusClock('10:05');
    await processReservationLifecycle();
    expect(await slotStatus(slotA)).toBe('reserved');
    expect(await dashboard(student)).toMatchObject({ reservedSlots: 1, occupiedSlots: 1, availableSlots: 1 });
    expect((await Reservation.findById(laterToday._id)).status).toBe('pending');
  });
});
