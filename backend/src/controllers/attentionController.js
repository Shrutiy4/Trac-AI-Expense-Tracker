import Expense from '../models/Expense.js';
import Income from '../models/Income.js';
import CsvImport from '../models/CsvImport.js';
import Receipt from '../models/Receipt.js';
import User from '../models/User.js';
import { logSafeError } from '../utils/safeLogger.js';

export async function getAttentionItems(req, res) {
  const user = req.user.id;
  try {
    const [preferences, expenseReview, incomeReview, failedImports, failedImportRows, receiptStates] = await Promise.all([
      User.findById(user).select('notificationsEnabled').lean(),
      Expense.countDocuments({ user, needsReview: true }),
      Income.countDocuments({ user, needsReview: true }),
      CsvImport.countDocuments({ user, status: 'FAILED' }),
      CsvImport.find({ user, status: 'FAILED' }).select('originalName updatedAt').sort({ updatedAt: -1, _id: -1 }).limit(1).lean(),
      Receipt.aggregate([
        { $match: { user, $or: [
          { status: { $in: ['DELETING', 'DELETE_FAILED'] } },
          { confirmedExpense: null, status: { $in: ['PROCESSED', 'FAILED'] } },
        ] } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const receipts = Object.fromEntries(receiptStates.map(({ _id, count }) => [_id, count]));
    const items = [];
    if (expenseReview + incomeReview > 0) items.push({ id: 'transaction-review', type: 'TRANSACTION_REVIEW', title: 'Transactions need review', count: expenseReview + incomeReview, href: '/transactions?review=true' });
    if (failedImports > 0) items.push({ id: 'csv-failed', type: 'CSV_FAILED', title: 'CSV imports failed', count: failedImports, latestFile: failedImportRows[0]?.originalName || null, href: '/import-csv' });
    if (receipts.PROCESSED > 0) items.push({ id: 'receipt-review', type: 'RECEIPT_REVIEW', title: 'Receipts ready to review', count: receipts.PROCESSED, href: '/upload-bill' });
    if (receipts.FAILED > 0) items.push({ id: 'receipt-failed', type: 'RECEIPT_FAILED', title: 'Receipt processing failed', count: receipts.FAILED, href: '/upload-bill' });
    const receiptsNeedingDeleteRetry = (receipts.DELETE_FAILED || 0) + (receipts.DELETING || 0);
    if (receiptsNeedingDeleteRetry > 0) items.push({ id: 'receipt-delete-failed', type: 'RECEIPT_DELETE_FAILED', title: 'Receipt cleanup needs retry', count: receiptsNeedingDeleteRetry, href: '/upload-bill' });
    res.json({ enabled: Boolean(preferences?.notificationsEnabled), count: items.reduce((total, item) => total + item.count, 0), items });
  } catch (error) {
    logSafeError('dashboard_attention_failed', error, req.requestId);
    res.status(500).json({ message: 'Attention items could not be loaded.' });
  }
}
