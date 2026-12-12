const ALLOWED_FINANCIAL_TOOLS = new Set(['get_monthly_summary', 'get_category_spending', 'get_goal_progress', 'get_top_expenses']);

/** Validate intent-selected tool arguments at the controller and execution boundaries. */
export function validateFinancialToolArguments(name, args = {}) {
  if (!ALLOWED_FINANCIAL_TOOLS.has(name) || args === null || typeof args !== 'object' || Array.isArray(args)) return false;
  const keys = Object.keys(args);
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
