import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { isTokenVersionCurrent } from '../utils/authTokens.js';

export const authenticate = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const user = await User.findById(decoded.id).select('-password +tokenVersion');
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'Account is inactive or unavailable.' });
    }
    if (!isTokenVersionCurrent(decoded, user)) {
      return res.status(401).json({ success: false, message: 'Session has been revoked. Please sign in again.' });
    }
    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ success: false, message: 'Invalid token.' });
  }
};

export const authorizeRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'Forbidden.' });
  }
  next();
};
