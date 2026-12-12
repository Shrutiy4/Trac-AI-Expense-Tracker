import Expense from '../models/Expense.js'
import Income from '../models/Income.js'
import User from '../models/User.js'
import Goal from '../models/Goal.js'
import { calculateGoal } from '../utils/goalCalculations.js'
import { utcDashboardPeriods } from '../utils/utcDateRanges.js'
import { logSafeError } from '../utils/safeLogger.js';
import { mergeRecentTransactions } from '../services/recentTransactions.js';
import { buildCategoryBreakdown, classifyBudget } from '../services/dashboardFacts.js';
import { resolveBudgetCurrency } from '../utils/budgetCurrency.js';

const sumIncome = async (userId, start, end, currency) => {
  const [row] = await Income.aggregate([
    { $match: { user: userId, currency, date: { $gte: start, $lte: end } } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  return Math.round(Number(row?.total || 0) * 100) / 100;
};

export const getSummary = async (req, res) => {
  try {
    const userId = req.user.id
    const now = new Date()
    const { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth } = utcDashboardPeriods(now, req.timeZone)
    const userSettings = await User.findById(userId).select('currency weeklyBudget weeklyBudgetCurrency monthlyBudget monthlyBudgetCurrency').lean()
    const currency = userSettings?.currency || 'INR'

    const [expenseTotals, recentExpenses, recentIncome, topMerchants, todayIncome, weeklyIncome, monthlyIncome, activeGoals, expensesNeedingReview, incomeNeedingReview] = await Promise.all([
      Expense.aggregate([
        { $match: { user: userId, currency, date: { $gte: new Date(Math.min(startOfWeek.getTime(), startOfMonth.getTime())), $lte: new Date(Math.max(endOfWeek.getTime(), endOfMonth.getTime())) } } },
        { $group: { _id: null,
          today: { $sum: { $cond: [{ $and: [{ $gte: ['$date', startOfDay] }, { $lte: ['$date', endOfDay] }] }, '$amount', 0] } },
          thisWeek: { $sum: { $cond: [{ $and: [{ $gte: ['$date', startOfWeek] }, { $lte: ['$date', endOfWeek] }] }, '$amount', 0] } },
          thisMonth: { $sum: { $cond: [{ $and: [{ $gte: ['$date', startOfMonth] }, { $lte: ['$date', endOfMonth] }] }, '$amount', 0] } },
        } },
      ]),
      Expense.find({ user: userId, currency }).sort({ date: -1, _id: -1 }).limit(5).lean(),
      Income.find({ user: userId, currency }).sort({ date: -1, _id: -1 }).limit(5).lean(),
      Expense.aggregate([
        { $match: { user: userId, currency, date: { $gte: startOfMonth, $lte: endOfMonth }, normalizedMerchant: { $nin: ['', null] } } },
        { $group: { _id: '$normalizedMerchant', merchant: { $first: '$merchant' }, total: { $sum: '$amount' }, transactions: { $sum: 1 } } },
        { $sort: { total: -1 } }, { $limit: 5 },
        { $project: { _id: 0, key: '$_id', merchant: { $ifNull: ['$merchant', '$_id'] }, total: 1, transactions: 1 } },
      ]),
      sumIncome(userId, startOfDay, endOfDay, currency),
      sumIncome(userId, startOfWeek, endOfWeek, currency),
      sumIncome(userId, startOfMonth, endOfMonth, currency),
      Goal.find({ user: userId, status: 'ACTIVE' }).sort({ deadline: 1 }).limit(3).lean(),
      Expense.countDocuments({ user: userId, needsReview: true }),
      Income.countDocuments({ user: userId, needsReview: true }),
    ])

    const totals = expenseTotals[0] || {};
    const todaySpent = Math.round(Number(totals.today || 0) * 100) / 100;
    const weeklySpent = Math.round(Number(totals.thisWeek || 0) * 100) / 100;
    const monthlySpent = Math.round(Number(totals.thisMonth || 0) * 100) / 100;
    const netSavings = Math.round((monthlyIncome - monthlySpent) * 100) / 100
    const weeklyBudgetCurrency = resolveBudgetCurrency(userSettings?.weeklyBudget, userSettings?.weeklyBudgetCurrency, currency);
    const monthlyBudgetCurrency = resolveBudgetCurrency(userSettings?.monthlyBudget, userSettings?.monthlyBudgetCurrency, currency);

    res.json({
      currency,
      today: todaySpent,
      thisWeek: weeklySpent,
      thisMonth: monthlySpent,
      todayIncome,
      thisWeekIncome: weeklyIncome,
      thisMonthIncome: monthlyIncome,
      netSavings,
      savingsRate: monthlyIncome > 0 ? Math.round((netSavings / monthlyIncome) * 10000) / 100 : null,
      budgetStatus: {
        weekly: classifyBudget(weeklySpent, userSettings?.weeklyBudget, weeklyBudgetCurrency, currency),
        monthly: classifyBudget(monthlySpent, userSettings?.monthlyBudget, monthlyBudgetCurrency, currency),
      },
      needsReviewCount: expensesNeedingReview + incomeNeedingReview,
      goalProgress: activeGoals.map((goal) => ({
        id: String(goal._id),
        title: goal.title,
        targetAmount: Number(goal.targetAmount),
        savedAmount: Number(goal.savedAmount),
        currency: goal.currency || currency,
        deadline: goal.deadline,
        ...calculateGoal(goal.targetAmount, goal.savedAmount, goal.deadline),
      })),
      topMerchants: topMerchants.map((entry) => ({ ...entry, total: Math.round(Number(entry.total) * 100) / 100 })),
      recentTransactions: mergeRecentTransactions(recentExpenses, recentIncome, currency),
      recent: recentExpenses.map(e => ({
        id: e._id,
        title: e.title,
        amount: e.amount,
        currency: e.currency || currency,
        date: new Intl.DateTimeFormat('en-GB', { timeZone: req.timeZone || 'UTC' }).format(e.date),
      })),
    })
  } catch (err) {
    logSafeError('dashboard_summary_failed', err, req.requestId)
    res.status(500).json({ error: 'Failed to fetch dashboard summary' })
  }
}



export const getCategoryBreakdown = async (req, res) => {
  try {
    const userId = req.user.id

    const { startOfMonth, endOfMonth } = utcDashboardPeriods(new Date(), req.timeZone)

    const rows = await Expense.aggregate([
      {
        $match: {
          user: userId,
          currency: (await User.findById(userId).select('currency').lean())?.currency || 'INR',
          date: { $gte: startOfMonth, $lte: endOfMonth },
        },
      },
      {
        $group: {
          _id: '$category',
          value: { $sum: '$amount' },
        },
      },
      {
        $project: {
          _id: 0,
          name: '$_id',
          value: 1,
        },
      },
      { $sort: { value: -1 } }
    ])

    res.json(buildCategoryBreakdown(rows))
  } catch (err) {
    logSafeError('dashboard_category_breakdown_failed', err, req.requestId)
    res.status(500).json({ message: 'Failed to fetch category breakdown' })
  }
}
