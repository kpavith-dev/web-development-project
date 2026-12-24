import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import User from '../models/User.js';
import { sendPasswordResetEmail, sendVerificationEmail } from '../services/email.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { logger } from '../utils/logger.js';
import {
  EMAIL_NOT_VERIFIED,
  VERIFICATION_RESEND_COOLDOWN_MS,
  createVerificationToken,
  hashVerificationToken,
  isWellFormedVerificationToken
} from '../utils/emailVerification.js';
import { signSessionToken } from '../utils/authTokens.js';
import { isAccountLocked, minutesUntilUnlock, recordFailedLogin, clearFailedLogins } from '../utils/loginLockout.js';

const publicUser = (user) => ({ id: user._id, name: user.name, email: user.email, role: user.role });

const RESEND_VERIFICATION_MESSAGE = 'If that account still needs verification, a new link has been sent. Check your inbox.';
const INVALID_VERIFICATION_LINK = 'This verification link is invalid or has expired. Please request a new one.';

// Delivery failures never fail the request: the user can ask for another link.
const deliverVerificationEmail = async (user, token) => {
  try {
    return await sendVerificationEmail({ email: user.email, name: user.name, token });
  } catch (error) {
    logger.error('Unable to send verification email', error, { userId: String(user._id) });
    return false;
  }
};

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
    const { token, fields } = createVerificationToken();
    const user = await User.create({ name: name.trim(), email: email.trim(), password: hashedPassword, role, ...fields });
    const verificationEmailSent = await deliverVerificationEmail(user, token);

    // No session yet: the account cannot sign in until the emailed link is opened.
    return sendSuccess(
      res,
      { user: publicUser(user), verificationRequired: true, verificationEmailSent },
      'Registration successful. Check your email for a link to verify your account.',
      201
    );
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
    // Checked after the password so only the account owner learns the account is unverified.
    if (!user.isVerified) {
      return sendError(res, 'Please verify your email address before signing in. Use the link we emailed you, or request a new one.', 403, { code: EMAIL_NOT_VERIFIED });
    }
    return sendSuccess(res, { token: signSessionToken(user), user: publicUser(user) }, 'Login successful');
  } catch (error) {
    return sendError(res, error.message, 500);
  }
};

export const verifyEmail = async (req, res) => {
  try {
    const { token } = req.params;
    if (!isWellFormedVerificationToken(token)) return sendError(res, INVALID_VERIFICATION_LINK, 400);
    // One atomic update, so a link can only ever be redeemed once.
    const user = await User.findOneAndUpdate(
      { emailVerificationToken: hashVerificationToken(token), emailVerificationExpires: { $gt: new Date() } },
      {
        $set: { isVerified: true },
        $unset: { emailVerificationToken: 1, emailVerificationExpires: 1, emailVerificationSentAt: 1 }
      },
      { new: true }
    );
    if (!user) return sendError(res, INVALID_VERIFICATION_LINK, 400);
    return sendSuccess(res, { email: user.email }, 'Email verified. You can now sign in.');
  } catch (error) {
    return sendError(res, 'Unable to verify email', 500);
  }
};

export const resendVerification = async (req, res) => {
  try {
    const { email } = req.body;
    const { token, fields } = createVerificationToken();
    // Replaces any earlier link, but only for an active, unverified account that has not been
    // sent one within the cooldown. Done atomically so parallel requests cannot all send.
    const user = await User.findOneAndUpdate(
      {
        email,
        isActive: true,
        isVerified: { $ne: true },
        $or: [
          { emailVerificationSentAt: { $exists: false } },
          { emailVerificationSentAt: { $lte: new Date(Date.now() - VERIFICATION_RESEND_COOLDOWN_MS) } }
        ]
      },
      { $set: fields },
      { new: true }
    );
    // Not awaited, and the reply is identical either way, so neither the body nor the
    // response time reveals whether the address belongs to an unverified account.
    if (user) void deliverVerificationEmail(user, token);
    return sendSuccess(res, null, RESEND_VERIFICATION_MESSAGE);
  } catch (error) {
    return sendSuccess(res, null, RESEND_VERIFICATION_MESSAGE);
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
