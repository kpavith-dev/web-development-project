import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './models/User.js';
import ParkingArea from './models/ParkingArea.js';
import ParkingSlot from './models/ParkingSlot.js';
import Vehicle from './models/Vehicle.js';
import Reservation from './models/Reservation.js';
import Notification from './models/Notification.js';
import SecurityLog from './models/SecurityLog.js';
import Feedback from './models/Feedback.js';
import Report from './models/Report.js';
import bcrypt from 'bcryptjs';
import { assertEmptyOrResetConfirmed, assertSafeToSeed, resolveSeedPassword } from './utils/seedGuard.js';

dotenv.config();

const seed = async () => {
  // Throws before connecting if this could be a production or shared database.
  assertSafeToSeed();
  const { password: seedPassword, generated } = resolveSeedPassword();
  await mongoose.connect(process.env.MONGO_URI);
  const [users, areas, reservations] = await Promise.all([User.countDocuments(), ParkingArea.countDocuments(), Reservation.countDocuments()]);
  assertEmptyOrResetConfirmed({ existing: { users, 'parking areas': areas, reservations }, reset: process.argv.includes('--reset') });
  // Everything that refers to users, slots, or reservations goes too, so no orphans remain.
  await Promise.all([Notification, SecurityLog, Feedback, Report, Reservation, Vehicle, User, ParkingArea, ParkingSlot].map((Model) => Model.deleteMany({})));

  const adminPassword = await bcrypt.hash(seedPassword, 10);
  // Demo accounts are pre-verified so they can sign in without an email round-trip.
  const admin = await User.create({ name: 'Admin User', email: 'admin@campus.com', password: adminPassword, role: 'admin', isVerified: true });
  await User.create({ name: 'Security Officer', email: 'security@campus.com', password: adminPassword, role: 'security', isVerified: true });
  const student = await User.create({ name: 'Student User', email: 'student@campus.com', password: adminPassword, role: 'student', registrationNumber: 'STU-001', isVerified: true });

  const areaA = await ParkingArea.create({ name: 'Zone A', description: 'Student parking', totalSlots: 40, openingTime: '08:00', closingTime: '18:00', availableSlots: 6, reservedSlots: 0, occupiedSlots: 0, isActive: true });
  const areaB = await ParkingArea.create({ name: 'Zone B', description: 'Staff parking', totalSlots: 25, openingTime: '08:00', closingTime: '18:00', availableSlots: 4, reservedSlots: 0, occupiedSlots: 0, isActive: true });

  for (let i = 1; i <= 6; i += 1) {
    // Slots start available: a slot is only reserved or occupied by an actual reservation.
    await ParkingSlot.create({ slotNumber: `A${String(i).padStart(2, '0')}`, parkingArea: areaA._id, status: 'available', vehicleTypeAllowed: 'car' });
  }

  for (let i = 1; i <= 4; i += 1) {
    await ParkingSlot.create({ slotNumber: `B${String(i).padStart(2, '0')}`, parkingArea: areaB._id, status: 'available', vehicleTypeAllowed: 'ev' });
  }

  await Vehicle.create({
    user: student._id,
    vehicleNumber: 'CAA-1234',
    vehicleType: 'car',
    vehicleBrand: 'Toyota',
    model: 'Corolla',
    color: 'Silver',
    registrationNumber: 'STU-001',
    isPrimary: true,
    isActive: true,
    verificationStatus: 'verified',
    verifiedBy: admin._id,
    verifiedAt: new Date()
  });

  console.log('Seed data created');
  console.log('Demo accounts: admin@campus.com, security@campus.com, student@campus.com');
  console.log(generated
    ? `Generated demo password (shown once, store it now): ${seedPassword}`
    : 'Demo password: the value of SEED_PASSWORD');
  await mongoose.disconnect();
  process.exit(0);
};

seed().catch(async (error) => {
  console.error(error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
