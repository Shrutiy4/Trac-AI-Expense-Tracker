import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import SpendingNotification from '../models/SpendingNotification.js';
import { logSafeError } from '../utils/safeLogger.js';

const router = express.Router();
router.use(authMiddleware);
router.get('/', async (req, res) => {
  try {
    const items = await SpendingNotification.find({ user: req.user.id })
      .sort({ createdAt: -1, _id: -1 }).limit(50).lean();
    const unreadCount = await SpendingNotification.countDocuments({ user: req.user.id, readAt: null });
    res.json({ items, unreadCount });
  } catch (error) {
    logSafeError('spending_notifications_read_failed', error, req.requestId);
    res.status(500).json({ message: 'Notifications could not be loaded.' });
  }
});
router.patch('/:id/read', async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(400).json({ message: 'Invalid notification.' });
  try {
    const item = await SpendingNotification.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id, readAt: null }, { $set: { readAt: new Date() } }, { returnDocument: 'after' },
    );
    if (!item) return res.status(404).json({ message: 'Unread notification not found.' });
    res.json({ item });
  } catch (error) {
    logSafeError('spending_notification_read_failed', error, req.requestId);
    res.status(500).json({ message: 'Notification could not be updated.' });
  }
});
export default router;
