import { getMonthlyFinancialFacts } from './financialFacts.js';
import { calculateGoalAffordability } from '../utils/goalAffordability.js';

export const FINANCIAL_TOOLS = [
  { type: 'function', function: { name: 'get_monthly_summary', description: 'Get backend-calculated current and previous calendar-month income, expense, net savings, and savings rate in the authenticated user currency.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'get_category_spending', description: 'Get the five largest current-month categories and their comparison to the previous month, in the authenticated user currency.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'get_goal_progress', description: 'Get the authenticated user active goal targets, saved amounts, remaining amounts, deadlines, required monthly savings and same-currency recent-month comparison. If the user asks whether a goal can be reached within a stated number of months, pass that horizonMonths value; the backend returns a cautious scenario based on the last three complete months.', parameters: { type: 'object', properties: { horizonMonths: { type: 'integer', minimum: 1, maximum: 60, description: 'Only when the user asks about a specific future number of months.' } }, additionalProperties: false } } },
];

const SAFE_TOOLS = new Set(FINANCIAL_TOOLS.map((tool) => tool.function.name));

/** Model arguments never choose an owner or provide a database query. */
export async function executeFinancialTool(name, args, authenticatedUserId) {
  if (!SAFE_TOOLS.has(name)) throw new TypeError('Financial tool is not allowed.');
  if (args && (typeof args !== 'object' || Array.isArray(args))) throw new TypeError('Financial tool arguments are not supported.');
  if (name !== 'get_goal_progress' && args && Object.keys(args).length > 0) throw new TypeError('Financial tool arguments are not supported.');
  if (name === 'get_goal_progress' && args && (Object.keys(args).some((key) => key !== 'horizonMonths') || (args.horizonMonths !== undefined && (!Number.isInteger(args.horizonMonths) || args.horizonMonths < 1 || args.horizonMonths > 60)))) throw new TypeError('Goal horizon must be an integer from 1 to 60 months.');
  if (name === 'get_monthly_summary') {
    const facts = await getMonthlyFinancialFacts(authenticatedUserId, new Date(), { include: ['summary'] });
    return { currency: facts.currency, period: facts.period, currentMonth: facts.currentMonth, previousMonth: facts.previousMonth };
  }
  if (name === 'get_category_spending') {
    const facts = await getMonthlyFinancialFacts(authenticatedUserId, new Date(), { include: ['categories'] });
    return { currency: facts.currency, period: facts.period, categories: facts.categorySpending };
  }
  const facts = await getMonthlyFinancialFacts(authenticatedUserId, new Date(), { include: ['summary', 'goals', ...(args?.horizonMonths ? ['history'] : [])] });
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
