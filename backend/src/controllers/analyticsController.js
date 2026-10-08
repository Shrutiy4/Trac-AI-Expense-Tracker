// analyticsController.js
import Expense from "../models/Expense.js";
import Income from "../models/Income.js";
import User from '../models/User.js';
import { buildAnnualCashFlow } from '../services/annualAnalytics.js';
import { utcMonthBounds, utcYearBounds } from '../utils/utcDateRanges.js';
import { logSafeError } from '../utils/safeLogger.js';

function queryPeriod(req, { month = false } = {}) {
  const current = new Date();
  const year = req.query.year === undefined ? current.getUTCFullYear() : Number(req.query.year);
  const selectedMonth = !month ? null : req.query.month === undefined ? current.getUTCMonth() + 1 : Number(req.query.month);
  if (!Number.isInteger(year) || year < 1970 || year > 2100) return null;
  if (month && (!Number.isInteger(selectedMonth) || selectedMonth < 1 || selectedMonth > 12)) return null;
  return { year, month: selectedMonth };
}

export const getAnnualCashFlow = async (req, res) => {
  try {
    const period = queryPeriod(req);
    if (!period) return res.status(400).json({ message: 'Year must be between 1970 and 2100.' });
    const userId = req.user.id;
    const currency = (await User.findById(userId).select('currency').lean())?.currency || 'INR';
    const start = new Date(Date.UTC(period.year, 0, 1));
    const end = new Date(Date.UTC(period.year + 1, 0, 1));
    const match = { user: userId, currency, date: { $gte: start, $lt: end } };
    const [expenseRows, incomeRows] = await Promise.all([
      Expense.aggregate([{ $match: match }, { $group: { _id: { $month: '$date' }, total: { $sum: '$amount' } } }]),
      Income.aggregate([{ $match: match }, { $group: { _id: { $month: '$date' }, total: { $sum: '$amount' } } }]),
    ]);
    res.json(buildAnnualCashFlow(expenseRows, incomeRows, period.year, currency));
  } catch (error) {
    logSafeError('annual_cash_flow_failed', error, req.requestId);
    res.status(500).json({ message: 'Could not load annual analytics.' });
  }
};

// PIE CHART – /category-this-year
export const getCategoryThisYear = async (req, res) => {
  try {
    const userId = req.user.id;
    const period = queryPeriod(req);
    if (!period) return res.status(400).json({ message: 'Year must be between 1970 and 2100.' });
    const { year } = period;

    const { start, endExclusive } = utcYearBounds(year);
    const currency = (await User.findById(userId).select('currency').lean())?.currency || 'INR';
    const data = await Expense.aggregate([
      { $match: { user: userId, currency, date: { $gte: start, $lt: endExclusive } } },
      { $group: { _id: '$category', amount: { $sum: '$amount' } } },
      { $project: { _id: 0, category: { $ifNull: ['$_id', 'Uncategorized'] }, amount: 1 } },
      { $sort: { amount: -1 } },
    ]);

    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch category data" });
  }
};

// LINE CHART – /daily-this-month
export const getDailyThisMonth = async (req, res) => {
  try {
    const userId = req.user.id;

    const period = queryPeriod(req, { month: true });
    if (!period) return res.status(400).json({ message: 'Choose a year from 1970 to 2100 and a month from 1 to 12.' });
    const { year, month } = period;
    const { start: startOfMonth, endExclusive } = utcMonthBounds(year, month);


    const currency = (await User.findById(userId).select('currency').lean())?.currency || 'INR';
    const dailyExpenses = await Expense.aggregate([
      {
        $match: {
          user: userId,
          currency,
          date: { $gte: startOfMonth, $lt: endExclusive },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$date", timezone: 'UTC' }
          },
          amount: { $sum: "$amount" },
        },
      },
      {
        $sort: { _id: 1 }, // Sort by date ascending
      },
      {
        $project: {
          date: "$_id",
          amount: 1,
          _id: 0,
        },
      },
    ]);

    res.json(dailyExpenses);
  } catch (error) {
    logSafeError('daily_expenses_failed', error, req.requestId);
    res.status(500).json({ message: 'Server Error' });
  }
};

// BAR CHART – /monthly-this-year
export const getMonthlyThisYear = async (req, res) => {
  try {
    const userId = req.user.id;
    const period = queryPeriod(req);
    if (!period) return res.status(400).json({ message: 'Year must be between 1970 and 2100.' });
    const { year: currentYear } = period;

    const currency = (await User.findById(userId).select('currency').lean())?.currency || 'INR';
    const { start, endExclusive } = utcYearBounds(currentYear);
    const data = await Expense.aggregate([
      { $match: { user: userId, currency, date: { $gte: start, $lt: endExclusive } } },
      { $group: { _id: { year: { $year: '$date' }, month: { $month: '$date' } }, total: { $sum: '$amount' } } },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
      { $project: { _id: 0, month: { $dateToString: { format: '%b %Y', date: { $dateFromParts: { year: '$_id.year', month: '$_id.month', day: 1 } } } }, total: 1 } },
    ]);

    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch monthly data" });
  }
};
