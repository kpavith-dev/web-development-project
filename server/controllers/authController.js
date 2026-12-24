import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import User from '../models/User.js';
import { sendPasswordResetEmail } from '../services/email.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { signSessionToken } from '../utils/authTokens.js';
import { isAccountLocked, minutesUntilUnlock, recordFailedLogin, clearFailedLogins } from '../utils/loginLockout.js';

const publicUser = (user) => ({ id: user._id, name: user.name, email: user.email, role: user.role });

export const register = async (req, res) => {
  try {
    const { name, email, password, role = 'student' } = req.body;
    if (!name?.trim() || !email?.trim() || !password || password.length < 6) {
      return sendError(res, 'Name, email, and a password of at least 6 characters are required', 400);
    }
    // Privileged accounts must be provisioned by an administrator, never by a public form.
    if (!['student', 'lecturer', 'staff'].includes(role)) {
      return sendError(res, 'You may register only as a student, lecturer, or staff member', 403);
    }
    const existing = await User.findOne({ email });
    if (existing) return sendError(res, 'User already exists', 409);

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name: name.trim(), email: email.trim(), password: hashedPassword, role });

    return sendSuccess(res, { token: signSessionToken(user), user: publicUser(user) }, 'Registration successful', 201);
  } catch (error) {
    return sendError(res, error.message, 500);
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select('+tokenVersion +failedLoginAttempts +lockUntil');
    if (!user) return sendError(res, 'Invalid credentials', 401);
    if (!user.isActive) return sendError(res, 'Account is deactivated. Please contact an administrator.', 403);
    // Checked before the password so a locked account cannot be used as a guessing oracle.
    if (isAccountLocked(user)) {
      return sendError(res, `Too many failed sign-in attempts. This account is locked for ${minutesUntilUnlock(user)} more minute(s), or reset your password to unlock it.`, 423);
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      await recordFailedLogin(user._id);
      return sendError(res, 'Invalid credentials', 401);
    }

    await clearFailedLogins(user);
    return sendSuccess(res, { token: signSessionToken(user), user: publicUser(user) }, 'Login successful');
  } catch (error) {
    return sendError(res, error.message, 500);
  }
};

export const logout = async (req, res) => {
  return sendSuccess(res, null, 'Logout successful');
};

// Revokes every session token issued to the current user (e.g. after a lost or shared device).
export const logoutAll = async (req, res) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    return sendSuccess(res, null, 'Signed out of all devices');
  } catch (error) {
    return sendError(res, 'Unable to sign out of all devices', 500);
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    // Always return the same response regardless of outcome so this endpoint
    // cannot be used to enumerate whether a particular email is registered.
    const successMessage = 'If an account exists for that email, a reset link has been sent.';
    if (!email) return sendSuccess(res, null, successMessage);
    const user = await User.findOne({ email, isActive: true });
    if (!user) return sendSuccess(res, null, successMessage);

    const token = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(token).digest('hex');
    user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();
    // Attempt delivery but always return the same generic success to avoid leaking
    // account existence through SMTP-unavailability errors.
    await sendPasswordResetEmail({ email: user.email, token });
    return sendSuccess(res, null, successMessage);
  } catch (error) {
    return sendSuccess(res, null, 'If an account exists for that email, a reset link has been sent.');
  }
};


export const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/;
    if (!token || !password || password.length < 6 || !passwordRegex.test(password)) {
      return sendError(res, 'A valid reset token and a password of at least 6 characters including uppercase, lowercase, and numbers are required', 400);
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({ resetPasswordToken: tokenHash, resetPasswordExpires: { $gt: new Date() } });
    if (!user) return sendError(res, 'This password reset link is invalid or has expired', 400);
    // A password reset also revokes existing sessions and clears any login lockout.
    await User.updateOne({ _id: user._id }, {
      $set: { password: await bcrypt.hash(password, 10), failedLoginAttempts: 0 },
      $unset: { resetPasswordToken: 1, resetPasswordExpires: 1, lockUntil: 1 },
      $inc: { tokenVersion: 1 }
    });
    return sendSuccess(res, null, 'Password reset successful. You can now sign in.');
  } catch (error) {
    return sendError(res, 'Unable to reset password', 500);
  }
};
