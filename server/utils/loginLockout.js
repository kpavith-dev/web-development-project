import User from '../models/User.js';

const positiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const getMaxLoginAttempts = () => positiveInt(process.env.LOGIN_MAX_ATTEMPTS, 5);
export const getLockDurationMs = () => positiveInt(process.env.LOGIN_LOCK_MINUTES, 15) * 60 * 1000;

export const isAccountLocked = (user, now = Date.now()) => Boolean(user.lockUntil && user.lockUntil.getTime() > now);

export const minutesUntilUnlock = (user, now = Date.now()) => Math.max(1, Math.ceil((user.lockUntil.getTime() - now) / 60000));

/**
 * Records a failed password attempt atomically. When the threshold is reached the account
 * is locked for the configured duration and the counter starts again from zero.
 * Returns true when this attempt caused the account to lock.
 */
export const recordFailedLogin = async (userId) => {
  const updated = await User.findByIdAndUpdate(
    userId,
    { $inc: { failedLoginAttempts: 1 } },
    { new: true, projection: { failedLoginAttempts: 1 } }
  );
  if (!updated || updated.failedLoginAttempts < getMaxLoginAttempts()) return false;
  await User.updateOne(
    { _id: userId },
    { $set: { failedLoginAttempts: 0, lockUntil: new Date(Date.now() + getLockDurationMs()) } }
  );
  return true;
};

export const clearFailedLogins = async (user) => {
  if (!user.failedLoginAttempts && !user.lockUntil) return;
  await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0 }, $unset: { lockUntil: 1 } });
};
