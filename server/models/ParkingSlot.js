import mongoose from 'mongoose';

const parkingSlotSchema = new mongoose.Schema({
  slotNumber: { type: String, required: true, unique: true },
  parkingArea: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingArea', required: true },
  status: { type: String, enum: ['available', 'reserved', 'occupied', 'maintenance'], default: 'available' },
  vehicleTypeAllowed: { type: String, enum: ['car', 'motorcycle', 'bicycle', 'ev'], default: 'car' },
  isActive: { type: Boolean, default: true },
  // Incremented inside every booking transaction for this slot so concurrent bookings conflict
  // and MongoDB retries one of them (see lockSlot in reservationController). Not a business field.
  reservationLock: { type: Number, select: false }
}, { timestamps: true });

export default mongoose.model('ParkingSlot', parkingSlotSchema);
