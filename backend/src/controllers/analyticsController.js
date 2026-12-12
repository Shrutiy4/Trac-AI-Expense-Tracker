// analyticsController.js
import Expense from "../models/Expense.js";
import Income from "../models/Income.js";
import User from '../models/User.js';
import { buildAnnualCashFlow } from '../services/annualAnalytics.js';
import { buildCategoryComparison } from '../services/categoryComparison.js';
import { buildTransactionTotals } from '../services/transactionTotals.js';
import { calendarDateParts, parseCalendarDateBound, utcMonthBounds, utcYearBounds } from '../utils/utcDateRanges.js';
import { INGESTION_SOURCE_SET } from '../constants/ingestionSources.js';
import { INCOME_SOURCES } from '../utils/incomeValidation.js';
import { logSafeError } from '../utils/safeLogger.js';

function queryPeriod(req, { month = false } = {}) {
  const current = calendarDateParts(new Date(), req.timeZone);
  const year = req.query.year === undefined ? current.year : Number(req.query.year);
  const selectedMonth = !month ? null : req.query.month === undefined ? current.month : Number(req.query.month);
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
    const { start, endExclusive: end } = utcYearBounds(period.year, req.timeZone);
    const match = { user: userId, currency, date: { $gte: start, $lt: end } };
    const [expenseRows, incomeRows] = await Promise.all([
      Expense.aggregate([{ $match: match }, { $group: { _id: { $month: { date: '$date', timezone: req.timeZone } }, total: { $sum: '$amount' } } }]),
      Income.aggregate([{ $match: match }, { $group: { _id: { $month: { date: '$date', timezone: req.timeZone } }, total: { $sum: '$amount' } } }]),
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

    const { start, endExclusive } = utcYearBounds(year, req.timeZone);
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

export const getCategoryComparison = async (req, res) => {
  try {
    const period = queryPeriod(req);
    if (!period) return res.status(400).json({ message: 'Year must be between 1970 and 2100.' });
    const userId = req.user.id;
    const currency = (await User.findById(userId).select('currency').lean())?.currency || 'INR';
    const { start } = utcYearBounds(period.year - 1, req.timeZone);
    const { endExclusive } = utcYearBounds(period.year, req.timeZone);
    const rows = await Expense.aggregate([
      { $match: { user: userId, currency, date: { $gte: start, $lt: endExclusive } } },
      { $group: { _id: { year: { $year: { date: '$date', timezone: req.timeZone } }, category: { $ifNull: ['$category', 'Uncategorized'] } }, amount: { $sum: '$amount' } } },
    ]);
    res.json(buildCategoryComparison(rows, period.year, currency));
  } catch (error) {
    logSafeError('category_comparison_failed', error, req.requestId);
    res.status(500).json({ message: 'Could not load category comparison.' });
  }
};

export const getTransactionTotals = async (req, res) => {
  const type = req.query.type === undefined ? 'all' : String(req.query.type);
  if (!['all', 'expense', 'income'].includes(type)) return res.status(400).json({ message: 'Choose all, expense, or income transaction types.' });
  if (req.query.ingestionSource !== undefined && (typeof req.query.ingestionSource !== 'string' || !INGESTION_SOURCE_SET.has(req.query.ingestionSource))) return res.status(400).json({ message: 'Invalid transaction source filter.' });
  if (req.query.incomeSource !== undefined && (typeof req.query.incomeSource !== 'string' || !INCOME_SOURCES.includes(req.query.incomeSource))) return res.status(400).json({ message: 'Invalid income source filter.' });
  if (req.query.incomeSource !== undefined && type !== 'income') return res.status(400).json({ message: 'Income source can only be used with income totals.' });
  if (req.query.review !== undefined && !['true', 'false'].includes(String(req.query.review))) return res.status(400).json({ message: 'Invalid review status filter.' });
  if (req.query.category !== undefined && (typeof req.query.category !== 'string' || req.query.category.length > 80)) return res.status(400).json({ message: 'Invalid category filter.' });
  if (req.query.search !== undefined && (typeof req.query.search !== 'string' || req.query.search.length > 100)) return res.status(400).json({ message: 'Search must be 100 characters or fewer.' });

  const date = {};
  if (req.query.from !== undefined) {
    const from = parseCalendarDateBound(String(req.query.from), 'start', req.timeZone);
    if (!from) return res.status(400).json({ message: 'Invalid start date.' });
    date.$gte = from;
  }
  if (req.query.to !== undefined) {
    const to = parseCalendarDateBound(String(req.query.to), 'end', req.timeZone);
    if (!to) return res.status(400).json({ message: 'Invalid end date.' });
    date.$lte = to;
  }
  if (date.$gte && date.$lte && date.$gte > date.$lte) return res.status(400).json({ message: 'Start date must be on or before end date.' });

  const match = { user: req.user.id };
  if (req.query.category) match.category = req.query.category;
  if (req.query.ingestionSource) match.ingestionSource = req.query.ingestionSource;
  if (req.query.review !== undefined) match.needsReview = req.query.review === 'true';
  if (Object.keys(date).length) match.date = date;
  const incomeMatch = req.query.incomeSource ? { ...match, source: req.query.incomeSource } : match;
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const pattern = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    match.$or = ['title', 'merchant', 'normalizedMerchant', 'category', 'notes'].map((field) => ({ [field]: pattern }));
  }

  try {
    const [expenseRows, incomeRows] = await Promise.all([
      type === 'income' ? Promise.resolve([]) : Expense.aggregate([{ $match: match }, { $group: { _id: '$currency', total: { $sum: '$amount' } } }]),
      type === 'expense' ? Promise.resolve([]) : Income.aggregate([{ $match: incomeMatch }, { $group: { _id: '$currency', total: { $sum: '$amount' } } }]),
    ]);
    res.json({ totalsByCurrency: buildTransactionTotals(expenseRows, incomeRows, type) });
  } catch (error) {
    logSafeError('transaction_totals_failed', error, req.requestId);
    res.status(500).json({ message: 'Could not load transaction totals.' });
  }
};

// LINE CHART – /daily-this-month
export const getDailyThisMonth = async (req, res) => {
  try {
    const userId = req.user.id;

    const period = queryPeriod(req, { month: true });
    if (!period) return res.status(400).json({ message: 'Choose a year from 1970 to 2100 and a month from 1 to 12.' });
    const { year, month } = period;
    const { start: startOfMonth, endExclusive } = utcMonthBounds(year, month, req.timeZone);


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
            $dateToString: { format: "%Y-%m-%d", date: "$date", timezone: req.timeZone }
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
    const { start, endExclusive } = utcYearBounds(currentYear, req.timeZone);
    const data = await Expense.aggregate([
      { $match: { user: userId, currency, date: { $gte: start, $lt: endExclusive } } },
      { $group: { _id: { year: { $year: { date: '$date', timezone: req.timeZone } }, month: { $month: { date: '$date', timezone: req.timeZone } } }, total: { $sum: '$amount' } } },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
      { $project: { _id: 0, month: { $dateToString: { format: '%b %Y', date: { $dateFromParts: { year: '$_id.year', month: '$_id.month', day: 1 } } } }, total: 1 } },
    ]);

    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch monthly data" });
  }
};
