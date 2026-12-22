import { getMonthlyFinancialFacts } from './financialFacts.js';
import { calculateGoalAffordability } from '../utils/goalAffordability.js';
import Expense from '../models/Expense.js';
import User from '../models/User.js';
import { calendarDateParts, utcMonthBounds } from '../utils/utcDateRanges.js';
import { validateFinancialToolArguments } from './aiToolContracts.js';
import { getConsumptionAnalytics, resolveConsumptionRequest } from './consumptionAnalytics.js';
import { getAssistantExpenseFacts } from './aiExpenseQuery.js';

const SAFE_TOOLS = new Set(['get_monthly_summary', 'get_category_spending', 'get_goal_progress', 'get_top_expenses', 'get_consumption_insights', 'get_expense_details']);

export { validateFinancialToolArguments } from './aiToolContracts.js';

export function buildTopExpensesPipeline(userId, currency, start, endExclusive) {
  return [
    { $match: { user: userId, currency, date: { $gte: start, $lt: endExclusive } } },
    { $sort: { amount: -1, date: -1, _id: 1 } },
    { $limit: 5 },
    { $project: { _id: 1, title: 1, merchant: 1, category: 1, amount: 1, date: 1, currency: 1 } },
  ];
}

/** Intent arguments never choose an owner or provide a database query. */
export async function executeFinancialTool(name, args, authenticatedUserId, timeZone = 'UTC', { getMonthlyFacts = getMonthlyFinancialFacts } = {}) {
  if (!SAFE_TOOLS.has(name)) throw new TypeError('Financial tool is not allowed.');
  if (!validateFinancialToolArguments(name, args)) throw new TypeError('Financial tool arguments are not supported.');
  if (name === 'get_expense_details') return getAssistantExpenseFacts(authenticatedUserId, args.period, args.target);
  if (name === 'get_consumption_insights') {
    const user = await User.findById(authenticatedUserId).select('currency').lean();
    if (!user) throw new Error('Account unavailable.');
    const request = resolveConsumptionRequest({
      period: args.period,
      ...(args.threshold !== undefined ? { smallSpendThreshold: String(args.threshold) } : {}),
    }, { timeZone, defaultCurrency: user.currency || 'INR' });
    if (request.error) throw new TypeError('Invalid consumption request.');
    return getConsumptionAnalytics({ ExpenseModel: Expense, userId: authenticatedUserId, request });
  }
  if (name === 'get_monthly_summary') {
    const facts = await getMonthlyFacts(authenticatedUserId, new Date(), { include: ['summary'], timeZone });
    return { currency: facts.currency, period: facts.period, currentMonth: facts.currentMonth, previousMonth: facts.previousMonth };
  }
  if (name === 'get_category_spending') {
    const facts = await getMonthlyFacts(authenticatedUserId, new Date(), { include: ['categories'], category: args?.category?.trim(), timeZone });
    return { currency: facts.currency, period: facts.period, categories: facts.categorySpending };
  }
  if (name === 'get_top_expenses') {
    const now = new Date();
    const current = calendarDateParts(now, timeZone);
    const { start, endExclusive } = utcMonthBounds(current.year, current.month, timeZone);
    const user = await User.findById(authenticatedUserId).select('currency').lean();
    const currency = user?.currency || 'INR';
    const expenses = await Expense.aggregate(buildTopExpensesPipeline(authenticatedUserId, currency, start, endExclusive));
    return { currency, period: `${current.year}-${String(current.month).padStart(2, '0')}`, expenses };
  }
  const facts = await getMonthlyFacts(authenticatedUserId, new Date(), { include: ['summary', 'goals', ...(args?.horizonMonths ? ['history'] : [])], goalTitle: args?.goalTitle?.trim(), timeZone });
  return {
    period: facts.period,
    historicalSavings: args?.horizonMonths ? facts.historicalSavings : undefined,
    horizonMonths: args?.horizonMonths,
    goals: facts.activeGoals.map((goal) => ({
      ...goal,
      affordabilityScenario: args?.horizonMonths
        ? calculateGoalAffordability(goal, facts.historicalSavings, args.horizonMonths, facts.currency)
        : undefined,
    })),
  };
}
