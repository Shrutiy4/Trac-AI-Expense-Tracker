import Expense from '../models/Expense.js';
import User from '../models/User.js';
import { getConsumptionAnalytics, resolveConsumptionRequest } from '../services/consumptionAnalytics.js';
import { logSafeError } from '../utils/safeLogger.js';

export async function getConsumptionInsights(req, res) {
  try {
    const user = await User.findById(req.user.id).select('currency').lean();
    if (!user) return res.status(401).json({ message: 'Account is not available.' });
    const request = resolveConsumptionRequest(req.query, {
      timeZone: req.timeZone,
      defaultCurrency: user.currency || 'INR',
    });
    if (request.error) return res.status(400).json({ message: request.error });
    const insights = await getConsumptionAnalytics({ ExpenseModel: Expense, userId: req.user.id, request });
    return res.json(insights);
  } catch (error) {
    logSafeError('consumption_analytics_failed', error, req.requestId);
    return res.status(500).json({ message: 'Consumption insights could not be loaded.' });
  }
}
