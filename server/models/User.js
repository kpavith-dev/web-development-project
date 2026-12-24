import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['student', 'lecturer', 'staff', 'security', 'admin'], default: 'student' },
  registrationNumber: { type: String, trim: true },
  faculty: { type: String, trim: true },
  department: { type: String, trim: true },
  phoneNumber: { type: String, trim: true },
  vehicleNumber: { type: String, trim: true },
  vehicleType: { type: String, trim: true },
  vehicleBrand: { type: String, trim: true },
  profilePicture: { type: String },
  isActive: { type: Boolean, default: true },
  isVerified: { type: Boolean, default: false },
  resetPasswordToken: { type: String, select: false },
  resetPasswordExpires: { type: Date, select: false },
  // Incremented to revoke every JWT issued to this user (password reset, "sign out everywhere").
  tokenVersion: { type: Number, default: 0, select: false },
  // Per-account lockout so slow, distributed brute-force attempts are still stopped.
  failedLoginAttempts: { type: Number, default: 0, select: false },
  lockUntil: { type: Date, select: false }
}, {
  timestamps: true,
  // Never expose session/lockout internals in API responses, even when explicitly selected.
  toJSON: {
    transform: (_doc, value) => {
      delete value.tokenVersion;
      delete value.failedLoginAttempts;
      delete value.lockUntil;
      return value;
    }
  }
});

export default mongoose.model('User', userSchema);
