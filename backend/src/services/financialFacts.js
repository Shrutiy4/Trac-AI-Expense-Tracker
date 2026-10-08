import Expense from '../models/Expense.js';
import Income from '../models/Income.js';
import Goal from '../models/Goal.js';
import User from '../models/User.js';
import { calculateGoal } from '../utils/goalCalculations.js';
import { utcMonthBounds } from '../utils/utcDateRanges.js';
import { calculateHistoricalSavings } from '../utils/goalAffordability.js';

const cents = (value) => Math.round(Number(value || 0) * 100) / 100;

export async function getMonthlyFinancialFacts(userId, now = new Date(), { include = ['summary', 'categories', 'goals'] } = {}) {
  const { start: currentStart, endExclusive: nextStart } = utcMonthBounds(now.getUTCFullYear(), now.getUTCMonth() + 1);
  const { start: previousStart } = utcMonthBounds(now.getUTCFullYear(), now.getUTCMonth());
  const user = await User.findById(userId).select('currency').lean();
  const currency = user?.currency || 'INR';
  const needsSummary = include.includes('summary');
  const needsCategories = include.includes('categories');
  const needsGoals = include.includes('goals');
  const needsHistory = include.includes('history');
  const historyStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
  const monthKeys = Array.from({ length: 3 }, (_, index) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3 + index, 1)).toISOString().slice(0, 7));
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
      { $match: { user: userId, currency, date: { $gte: previousStart, $lt: nextStart } } },
      { $group: {
        _id: { $ifNull: ['$category', 'Uncategorized'] },
        currentMonth: { $sum: { $cond: [{ $gte: ['$date', currentStart] }, '$amount', 0] } },
        previousMonth: { $sum: { $cond: [{ $lt: ['$date', currentStart] }, '$amount', 0] } },
      } },
      { $sort: { currentMonth: -1 } }, { $limit: 5 },
    ]) : Promise.resolve([]),
    needsGoals ? Goal.find({ user: userId, status: 'ACTIVE' }).sort({ deadline: 1 }).limit(10).lean() : Promise.resolve([]),
    needsHistory ? Expense.aggregate([
      { $match: { user: userId, currency, date: { $gte: historyStart, $lt: currentStart } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date', timezone: 'UTC' } }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]) : Promise.resolve([]),
    needsHistory ? Income.aggregate([
      { $match: { user: userId, currency, date: { $gte: historyStart, $lt: currentStart } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date', timezone: 'UTC' } }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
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
    period: { currentMonth: currentStart.toISOString().slice(0, 7), previousMonth: previousStart.toISOString().slice(0, 7), asOfDate: now.toISOString().slice(0, 10), currentMonthIsComplete: now >= nextStart, previousMonthIsComplete: true },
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
      return {
        title: goal.title,
        currency: goalCurrency,
        target: goal.targetAmount,
        saved: goal.savedAmount,
        deadline: goal.deadline,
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
