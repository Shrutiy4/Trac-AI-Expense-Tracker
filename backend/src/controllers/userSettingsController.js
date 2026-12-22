import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Expense from '../models/Expense.js';
import Group from '../models/Group.js';
import Income from '../models/Income.js';
import Goal from '../models/Goal.js';
import Category from '../models/Category.js';
import RefreshSession from '../models/RefreshSession.js';
import Receipt from '../models/Receipt.js';
import CsvImport from '../models/CsvImport.js';
import SpendingNotification from '../models/SpendingNotification.js';
import { unlink } from 'node:fs/promises';
import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';
import { getBudgetCurrencyUpdates, resolveBudgetCurrency } from '../utils/budgetCurrency.js';
import { logSafeError } from '../utils/safeLogger.js';
import { isValidTimeZone, resolveTimeZone } from '../utils/utcDateRanges.js';

// Theme
export const updateTheme = async (req, res) => {
  const allowed = ['trac', 'autumn', 'halloween', 'light', 'dark', 'cupcake', 'corporate', 'business'];
  if (!allowed.includes(req.body?.theme)) return res.status(400).json({ message: 'Choose a supported theme.' });
  try {
    const user = await User.findByIdAndUpdate(req.user.id, { $set: { theme: req.body.theme } }, { returnDocument: 'after' });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json({ message: 'Theme updated', theme: user.theme });
  } catch { res.status(500).json({ message: 'Theme could not be updated.' }); }
};

// Notifications
export const updateNotification = async (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ message: 'enabled must be a boolean.' });
  try {
    const user = await User.findByIdAndUpdate(req.user.id, { $set: { notificationsEnabled: req.body.enabled } }, { returnDocument: 'after' });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json({ message: 'Notifications setting updated', enabled: user.notificationsEnabled });
  } catch { res.status(500).json({ message: 'Notification setting could not be updated.' }); }
};

export const updateTimeZone = async (req, res) => {
  const timeZone = req.body?.timeZone;
  if (!isValidTimeZone(timeZone)) return res.status(400).json({ message: 'Choose a valid IANA time zone.' });
  try {
    const user = await User.findByIdAndUpdate(req.user.id, { $set: { timeZone } }, { returnDocument: 'after', runValidators: true }).select('timeZone');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json({ message: 'Reporting time zone updated.', timeZone: resolveTimeZone(user.timeZone) });
  } catch (error) {
    logSafeError('timezone_update_failed', error, req.requestId);
    res.status(500).json({ message: 'Time zone preference could not be updated.' });
  }
};

// Get user's currency
export const getCurrency = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('currency');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ currency: user.currency || 'INR' }); // default fallback if null
  } catch (err) {
    logSafeError('currency_fetch_failed', err, req.requestId);
    res.status(500).json({ message: 'Failed to fetch currency' });
  }
};


// Update Currency
export const updateCurrency = async (req, res) => {
  const currency = typeof req.body?.currency === 'string' ? req.body.currency.toUpperCase() : '';
  if (!SUPPORTED_CURRENCIES.includes(currency)) return res.status(400).json({ message: 'Choose a supported currency code.' });
  try {
    const current = await User.findById(req.user.id).select('currency weeklyBudget weeklyBudgetCurrency monthlyBudget monthlyBudgetCurrency');
    if (!current) return res.status(404).json({ message: 'User not found.' });
    const updates = { currency, ...getBudgetCurrencyUpdates(current) };
    const user = await User.findByIdAndUpdate(req.user.id, { $set: updates }, { returnDocument: 'after', runValidators: true }).select('currency');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json({ message: 'Preferred currency updated. Existing records and budgets keep their original currencies.', currency: user.currency });
  } catch (error) {
    logSafeError('currency_update_failed', error, req.requestId);
    res.status(500).json({ message: 'Currency preference could not be updated.' });
  }
};

// Change password route handler
export const changePassword = async (req, res) => {
  const userId = req.user.id;
  const { oldPassword, newPassword } = req.body && typeof req.body === 'object' ? req.body : {};
  if (typeof oldPassword !== 'string' || !oldPassword || typeof newPassword !== 'string' || newPassword.length < 12 || Buffer.byteLength(newPassword, 'utf8') > 72) return res.status(400).json({ message: 'Enter your current password and a new password of at least 12 characters and at most 72 UTF-8 bytes.' });

  try {
    const user = await User.findById(userId).select('+password');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(oldPassword, user.password);

    if (!isMatch) {
      return res.status(400).json({ message: 'Old password is incorrect' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);

    await user.save();
    await RefreshSession.updateMany({ user: userId, revokedAt: null }, { $set: { revokedAt: new Date() } });

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    logSafeError('password_change_failed', error, req.requestId);
    res.status(500).json({ message: 'Server error' });
  }
};


// Verify password
export const verifyOldPassword = async (req, res) => {
  const userId = req.user.id;
  const { oldPassword } = req.body && typeof req.body === 'object' ? req.body : {};

  // ✅ Add this guard clause
  if (typeof oldPassword !== 'string' || !oldPassword || Buffer.byteLength(oldPassword, 'utf8') > 72) {
    return res.status(400).json({ message: 'Old password is required' });
  }

  try {
    const user = await User.findById(userId).select('+password');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(oldPassword, user.password);

    if (!isMatch) {
      return res.status(400).json({ message: 'Old password is incorrect' });
    }

    res.json({ message: 'Password verified' });
  } catch (error) {
    logSafeError('password_verify_failed', error, req.requestId);
    res.status(500).json({ message: 'Server error' });
  }
};


export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('username email theme notificationsEnabled currency timeZone');
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ ...user.toObject(), timeZone: user.timeZone || req.timeZone });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id; // Extracted by authMiddleware
    const { username, email } = req.body && typeof req.body === 'object' ? req.body : {};

    if (username !== undefined && (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,40}$/.test(username.trim()))) return res.status(400).json({ message: 'Username must be 3 to 40 letters, numbers, or underscores.' });
    if (email !== undefined && (typeof email !== 'string' || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) return res.status(400).json({ message: 'Enter a valid email address.' });
    if (username === undefined && email === undefined) {
      return res.status(400).json({ message: 'Nothing to update' });
    }

    const user = await User.findById(userId);

    if (!user) return res.status(404).json({ message: 'User not found' });

    // Update fields if provided
    if (username) user.username = username;

    if (email !== undefined) user.email = email.trim().toLowerCase();

    await user.save();

    res.json({
      _id: user._id,
      username: user.username,
      email: user.email,
    });
  } catch (err) {
    logSafeError('profile_update_failed', err, req.requestId);
    if (err.code === 11000) return res.status(409).json({ message: 'That username or email is already in use.' });
    if (err.name === 'ValidationError') return res.status(400).json({ message: 'Profile details are invalid.' });
    res.status(500).json({ message: 'Server error' });
  }
};



export const getUserBudget = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('currency weeklyBudget weeklyBudgetCurrency monthlyBudget monthlyBudgetCurrency')
    if (!user) return res.status(404).json({ message: 'User not found' })

    res.json({
      weeklyBudget: user.weeklyBudget,
      weeklyBudgetCurrency: resolveBudgetCurrency(user.weeklyBudget, user.weeklyBudgetCurrency, user.currency),
      monthlyBudget: user.monthlyBudget,
      monthlyBudgetCurrency: resolveBudgetCurrency(user.monthlyBudget, user.monthlyBudgetCurrency, user.currency),
      preferredCurrency: user.currency || 'INR',
    })
  } catch (err) {
    logSafeError('budget_read_failed', err, req.requestId)
    res.status(500).json({ message: 'Server error' })
  }
}


export const updateUserBudget = async (req, res) => {
  try {
    const { weeklyBudget, monthlyBudget } = req.body && typeof req.body === 'object' ? req.body : {}
    for (const [name, value] of Object.entries({ weeklyBudget, monthlyBudget })) {
      if (value !== undefined && value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1000000000000)) return res.status(400).json({ message: `${name} must be a non-negative finite number.` });
    }
    if (weeklyBudget === undefined && monthlyBudget === undefined) return res.status(400).json({ message: 'Provide at least one budget to update.' });

    const user = await User.findById(req.user.id)
    if (!user) return res.status(404).json({ message: 'User not found' })

    if (weeklyBudget !== undefined) user.weeklyBudget = weeklyBudget
    if (weeklyBudget !== undefined) user.weeklyBudgetCurrency = weeklyBudget === null ? null : user.currency || 'INR'
    if (monthlyBudget !== undefined) user.monthlyBudget = monthlyBudget
    if (monthlyBudget !== undefined) user.monthlyBudgetCurrency = monthlyBudget === null ? null : user.currency || 'INR'

    await user.save()

    res.json({
      message: 'Budgets updated successfully',
      weeklyBudget: user.weeklyBudget,
      weeklyBudgetCurrency: user.weeklyBudgetCurrency,
      monthlyBudget: user.monthlyBudget,
      monthlyBudgetCurrency: user.monthlyBudgetCurrency
    })
  } catch (err) {
    logSafeError('budget_update_failed', err, req.requestId)
    res.status(500).json({ message: 'Server error' })
  }
}


export const deleteAccount = async (req, res) => {
  try {
    const userId = req.user.id;
    const owner = await User.findById(userId).select('+deletionRequestedAt');
    if (!owner) return res.status(404).json({ message: 'Account is unavailable.' });
    if (!owner.deletionRequestedAt) {
      await User.updateOne({ _id: userId, deletionRequestedAt: null }, { $set: { deletionRequestedAt: new Date() } });
    }
    await CsvImport.updateMany({ user: userId, status: 'QUEUED' }, { $set: { status: 'CANCELLED', lastError: 'Cancelled because the account is being deleted.' } });
    await Receipt.updateMany({ user: userId, status: 'UPLOADED' }, { $set: { status: 'FAILED', lastError: 'Processing stopped because the account is being deleted.' } });
    await User.updateOne({ _id: userId }, { $pull: { ingestionLeases: { expiresAt: { $lte: new Date() } } } });
    const activeUpload = await User.exists({ _id: userId, 'ingestionLeases.0': { $exists: true } });
    if (activeUpload) return res.status(409).json({ message: 'An upload is still being received. Wait for it to finish, then retry account deletion.' });
    const [processingCsv, processingReceipts] = await Promise.all([
      CsvImport.exists({ user: userId, status: 'PROCESSING' }),
      Receipt.exists({ user: userId, status: 'PROCESSING' }),
    ]);
    if (processingCsv || processingReceipts) return res.status(409).json({ message: 'A CSV or receipt is still processing. Wait for it to finish, then retry account deletion.' });

    const [receiptFiles, csvFiles] = await Promise.all([
      Receipt.find({ user: userId }).select('+filePath').lean(),
      CsvImport.find({ user: userId }).select('+filePath').lean(),
    ]);
    const fileResults = await Promise.allSettled([...receiptFiles, ...csvFiles].map((record) => unlink(record.filePath)));
    const failures = fileResults.filter((result) => result.status === 'rejected' && result.reason?.code !== 'ENOENT');
    if (failures.length) {
      console.error(JSON.stringify({ level: 'error', event: 'account_upload_cleanup_failed', requestId: req.requestId, failedFiles: failures.length }));
      return res.status(503).json({ message: 'Uploaded files could not all be removed. Retry account deletion after storage is available.' });
    }

    await Promise.all([
      Expense.deleteMany({ user: userId }), Income.deleteMany({ user: userId }),
      Goal.deleteMany({ user: userId }), Category.deleteMany({ createdBy: userId }),
      Group.deleteMany({ $or: [{ user: userId }, { createdBy: userId }] }),
      RefreshSession.deleteMany({ user: userId }),
      Receipt.deleteMany({ user: userId }),
      CsvImport.deleteMany({ user: userId }),
      SpendingNotification.deleteMany({ user: userId }),
    ]);
    await User.findByIdAndDelete(userId);

    res.status(200).json({ message: 'Account deleted successfully' });
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', event: 'account_delete_failed', errorType: err.name }));
    res.status(500).json({ message: 'Failed to delete account' });
  }
};
