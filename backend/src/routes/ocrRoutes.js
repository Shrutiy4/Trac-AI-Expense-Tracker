import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { reserveIngestionLease } from '../middleware/ingestionLease.js';
import { confirmReceipt, createReceipt, deleteReceipt, getReceipt, listReceipts, receiveReceipt, retryReceipt, streamReceiptStatus } from '../controllers/receiptController.js';

const router = express.Router();
router.use(authMiddleware);
router.get('/', listReceipts);
router.get('/:id/events', streamReceiptStatus);
router.post('/upload', rateLimit({ windowMs: 60 * 60 * 1000, max: 20, key: (req) => req.user.id, message: 'Receipt upload limit reached. Try again later.' }), reserveIngestionLease, receiveReceipt, createReceipt);
router.post('/:id/confirm', rateLimit({ windowMs: 15 * 60 * 1000, max: 20, key: (req) => req.user.id }), confirmReceipt);
router.post('/:id/retry', rateLimit({ windowMs: 15 * 60 * 1000, max: 5, key: (req) => req.user.id }), retryReceipt);
router.delete('/:id', deleteReceipt);
router.get('/:id', getReceipt);

export default router;
