import Expense from '../models/Expense.js';
import Income from '../models/Income.js';
import Goal from '../models/Goal.js';
import User from '../models/User.js';
import { calculateGoal } from '../utils/goalCalculations.js';
import { calendarDateParts, utcMonthBounds } from '../utils/utcDateRanges.js';
import { calculateHistoricalSavings } from '../utils/goalAffordability.js';

const cents = (value) => Math.round(Number(value || 0) * 100) / 100;
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function buildCategoryMatch(category) {
  if (typeof category !== 'string' || !category.trim()) return {};
  const escaped = category.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { category: { $regex: `^${escaped}$`, $options: 'i' } };
}

export function buildGoalMatch(userId, goalTitle) {
  const titlePhrase = typeof goalTitle === 'string' ? goalTitle.trim() : '';
  return {
    user: userId,
    status: 'ACTIVE',
    ...(titlePhrase
      ? { title: { $regex: `(?:^|[^A-Za-z0-9])${escapeRegex(titlePhrase)}(?:$|[^A-Za-z0-9])`, $options: 'i' } }
      : {}),
  };
}

export async function getMonthlyFinancialFacts(userId, now = new Date(), { include = ['summary', 'categories', 'goals'], category = null, goalTitle = null, timeZone = 'UTC' } = {}) {
  const current = calendarDateParts(now, timeZone);
  const previousMonthDate = new Date(Date.UTC(current.year, current.month - 2, 1));
  const { start: currentStart, endExclusive: nextStart } = utcMonthBounds(current.year, current.month, timeZone);
  const { start: previousStart } = utcMonthBounds(previousMonthDate.getUTCFullYear(), previousMonthDate.getUTCMonth() + 1, timeZone);
  const user = await User.findById(userId).select('currency').lean();
  const currency = user?.currency || 'INR';
  const needsSummary = include.includes('summary');
  const needsCategories = include.includes('categories');
  const needsGoals = include.includes('goals');
  const needsHistory = include.includes('history');
  const historyStartDate = new Date(Date.UTC(current.year, current.month - 4, 1));
  const historyStart = utcMonthBounds(historyStartDate.getUTCFullYear(), historyStartDate.getUTCMonth() + 1, timeZone).start;
  const monthKeys = Array.from({ length: 3 }, (_, index) => {
    const date = new Date(Date.UTC(current.year, current.month - 4 + index, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const [expensePeriods, incomePeriods, categoryRows, goals, historicalExpenseRows, historicalIncomeRows] = await Promise.all([
    needsSummary ? Expense.aggregate([
      { $match: { user: userId, currency, date: { $gte: previousStart, $lt: nextStart } } },
      { $group: { _id: { $cond: [{ $gte: ['$date', currentStart] }, 'current', 'previous'] }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]) : Promise.resolve([]),
    needsSummary ? Income.aggregate([
      { $match: { user: userId, currency, date: { $gte: previousStart, $lt: nextStart } } },
      { $group: { _id: { $cond: [{ $gte: ['$date', currentStart] }, 'current', 'previous'] }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]) : Promise.resolve([]),
    needsCategories ? Expense.aggregate([
      { $match: { user: userId, currency, date: { $gte: previousStart, $lt: nextStart }, ...buildCategoryMatch(category) } },
      { $group: {
        _id: { $ifNull: ['$category', 'Uncategorized'] },
        currentMonth: { $sum: { $cond: [{ $gte: ['$date', currentStart] }, '$amount', 0] } },
        previousMonth: { $sum: { $cond: [{ $lt: ['$date', currentStart] }, '$amount', 0] } },
      } },
      { $sort: { currentMonth: -1 } }, { $limit: 5 },
    ]) : Promise.resolve([]),
    needsGoals ? Goal.find(buildGoalMatch(userId, goalTitle)).sort({ deadline: 1 }).limit(10).lean() : Promise.resolve([]),
    needsHistory ? Expense.aggregate([
      { $match: { user: userId, currency, date: { $gte: historyStart, $lt: currentStart } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date', timezone: timeZone } }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]) : Promise.resolve([]),
    needsHistory ? Income.aggregate([
      { $match: { user: userId, currency, date: { $gte: historyStart, $lt: currentStart } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date', timezone: timeZone } }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]) : Promise.resolve([]),
  ]);
  const find = (rows, key) => rows.find((row) => row._id === key)?.total || 0;
  const currentExpense = cents(find(expensePeriods, 'current'));
  const previousExpense = cents(find(expensePeriods, 'previous'));
  const currentIncome = cents(find(incomePeriods, 'current'));
  const previousIncome = cents(find(incomePeriods, 'previous'));
  const incomeByMonth = new Map(historicalIncomeRows.map((row) => [row._id, row]));
  const expenseByMonth = new Map(historicalExpenseRows.map((row) => [row._id, row]));
  const historicalMonths = monthKeys.map((month) => ({
    month,
    income: cents(incomeByMonth.get(month)?.total || 0), incomeCount: incomeByMonth.get(month)?.count || 0,
    expenses: cents(expenseByMonth.get(month)?.total || 0), expenseCount: expenseByMonth.get(month)?.count || 0,
  }));
  const historicalSavings = calculateHistoricalSavings(historicalMonths);
  const netSavings = cents(currentIncome - currentExpense);
  return {
    currency: user?.currency || 'INR',
    period: { currentMonth: `${current.year}-${String(current.month).padStart(2, '0')}`, previousMonth: `${previousMonthDate.getUTCFullYear()}-${String(previousMonthDate.getUTCMonth() + 1).padStart(2, '0')}`, asOfDate: `${current.year}-${String(current.month).padStart(2, '0')}-${String(current.day).padStart(2, '0')}`, currentMonthIsComplete: now >= nextStart, previousMonthIsComplete: true },
    currentMonth: { income: currentIncome, expenses: currentExpense, netSavings, savingsRatePercent: currentIncome > 0 ? cents((netSavings / currentIncome) * 100) : null },
    previousMonth: { income: previousIncome, expenses: previousExpense, netSavings: cents(previousIncome - previousExpense) },
    categorySpending: categoryRows.map((row) => ({
      category: row._id,
      currentMonth: cents(row.currentMonth),
      previousMonth: cents(row.previousMonth),
      change: cents(row.currentMonth - row.previousMonth),
    })),
    activeGoals: goals.map((goal) => {
      const goalCurrency = goal.currency || currency;
      const requiredSavings = calculateGoal(goal.targetAmount, goal.savedAmount, goal.deadline);
      const goalDeadline = calendarDateParts(goal.deadline, goal.deadlineTimeZone || 'UTC');
      return {
        title: goal.title,
        currency: goalCurrency,
        target: goal.targetAmount,
        saved: goal.savedAmount,
        // Preserve the calendar date the user chose; the UTC instant is an
        // implementation detail and can display as the prior day elsewhere.
        deadlineDate: `${goalDeadline.year}-${String(goalDeadline.month).padStart(2, '0')}-${String(goalDeadline.day).padStart(2, '0')}`,
        ...requiredSavings,
        paceComparison: goalCurrency === currency ? {
          currentMonthNetSavings: netSavings,
          previousMonthNetSavings: cents(previousIncome - previousExpense),
          currency,
          comparisonAvailable: !requiredSavings.isOverdue && requiredSavings.remainingAmount > 0,
        } : { comparisonAvailable: false, reason: 'Goal and monthly financial facts use different currencies.' },
      };
    }),
    historicalSavings,
  };
}
