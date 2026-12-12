// backend/src/middleware/authMiddleware.js
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import dotenv from 'dotenv';
import { resolveTimeZone } from '../utils/utcDateRanges.js';

dotenv.config();

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token provided' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  if (!process.env.JWT_SECRET) return res.status(503).json({ message: 'Authentication is not configured.' });
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    return res.status(401).json({ message: err.name === 'TokenExpiredError' ? 'Session expired. Please sign in again.' : 'Invalid token.' });
  }

  try {
    const user = await User.findById(decoded.id).select('-password +deletionRequestedAt');
    if (!user) return res.status(401).json({ message: 'User not found' });
    const isAccountDeletionRetry = req.method === 'DELETE' && req.baseUrl === '/api/user' && req.path === '/delete';
    if (user.deletionRequestedAt && !isAccountDeletionRetry) return res.status(410).json({ message: 'This account is being deleted.' });
    req.user = { id: user._id };
    req.timeZone = resolveTimeZone(user.timeZone || req.get('X-Timezone'));
    next();
  } catch {
    return res.status(503).json({ message: 'Authentication service is temporarily unavailable.' });
  }
};

export default authMiddleware;
