const ALLOWED_FINANCIAL_TOOLS = new Set(['get_monthly_summary', 'get_category_spending', 'get_goal_progress', 'get_top_expenses', 'get_consumption_insights', 'get_expense_details']);

/** Validate intent-selected tool arguments at the controller and execution boundaries. */
export function validateFinancialToolArguments(name, args = {}) {
  if (!ALLOWED_FINANCIAL_TOOLS.has(name) || args === null || typeof args !== 'object' || Array.isArray(args)) return false;
  const keys = Object.keys(args);
  if (name === 'get_expense_details') {
    const p = args.period;
    return keys.every((key) => ['period', 'target'].includes(key))
      && p && typeof p.start === 'string' && typeof p.endExclusive === 'string'
      && Number.isFinite(Date.parse(p.start)) && Date.parse(p.start) < Date.parse(p.endExclusive)
      && Date.parse(p.endExclusive) - Date.parse(p.start) <= 32 * 86400000
      && (!args.target || (typeof args.target.name === 'string' && args.target.name.length <= 80
        && (args.target.category === undefined || typeof args.target.category === 'string' && args.target.category.length <= 50)));
  }
  if (name === 'get_consumption_insights') {
    return keys.every((key) => key === 'period' || key === 'threshold')
      && ['month_to_date', 'last_3_months', 'last_6_months'].includes(args.period)
      && (args.threshold === undefined || (Number.isFinite(args.threshold) && args.threshold > 0 && args.threshold <= 1000000 && Math.round(args.threshold * 100) === args.threshold * 100));
  }
  if (name === 'get_category_spending') {
    return keys.every((key) => key === 'category')
      && (args.category === undefined || (typeof args.category === 'string' && args.category.trim().length > 0 && args.category.trim().length <= 50));
  }
  if (name === 'get_goal_progress') {
    return keys.every((key) => key === 'horizonMonths' || key === 'goalTitle')
      && (args.goalTitle === undefined || (typeof args.goalTitle === 'string' && args.goalTitle.trim().length > 0 && args.goalTitle.trim().length <= 80))
      && (args.horizonMonths === undefined || (Number.isInteger(args.horizonMonths) && args.horizonMonths >= 1 && args.horizonMonths <= 60));
  }
  return keys.length === 0;
}
