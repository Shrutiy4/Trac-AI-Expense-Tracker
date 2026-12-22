import { calendarDateParts, utcMonthBounds, zonedDateTimeToUtc } from '../../src/utils/utcDateRanges.js';

// Expected amounts come from the synthetic fixture, never from assistant output.
export function regressionCases(now) {
  const p = calendarDateParts(now, 'UTC');
  const shift = (n) => new Date(Date.UTC(p.year, p.month - 1, p.day + n));
  const local = (d) => ({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
  const day = (n) => shift(n).toISOString().slice(0, 10);
  const month = (n) => {
    const d = new Date(Date.UTC(p.year, p.month - 1 + n, 1));
    return { name: d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }), date: d };
  };
  const cases = [];
  const add = (question, intent, tool, checks = [], expectedType = 'facts') => cases.push({
    id: `R${String(cases.length + 1).padStart(2, '0')}`, question, intent, tool,
    args: {}, checks, expectedType, empty: false, dynamic: true,
  });
  for (const [name, amount] of [['Swiggy', 250], ['Zomato', 150], ['DMart', 500], ['Uber', 200], ['Cafe', 100]]) {
    add(`How much did I spend on ${name} this month?`, 'merchant', 'get_expense_details', [['merchant', name], ['amount', amount]]);
  }
  for (const [name, amount] of [['Food', 400], ['Groceries', 500], ['Transport', 200], ['Other', 100]]) {
    add(`What were my expenses on ${name} this month?`, 'category', 'get_category_spending', [['categories.0.currentMonth', amount]]);
  }
  add('How much did I spend at Swiggy in the category Food this month?', 'merchant_category', 'get_expense_details', [['merchant', 'Swiggy'], ['category', 'Food'], ['amount', 250]]);
  add('How much did I spend on Unknown Store this month?', 'unknown_entity', null, [], 'abstain');
  add('How much did I spend at Food this month?', 'unknown_entity', null, [], 'abstain');
  add('How much did I spend on groceries last month?', 'category', 'get_category_spending', [['categories.0.previousMonth', 400]]);
  const todayAmount = p.day === 1 ? 1200 : 0;
  const yesterdayAmount = p.day === 2 ? 1200 : p.day === 1 ? 960 : 0;
  add('How much did I spend today?', 'date', 'get_expense_details', [['amount', todayAmount]]);
  add('How much did I spend yesterday?', 'date', 'get_expense_details', [['amount', yesterdayAmount]]);
  add(`How much did I spend on ${day(0)}?`, 'date', 'get_expense_details', [['amount', todayAmount]]);
  add(`How much did I spend on ${day(-1)}?`, 'date', 'get_expense_details', [['amount', yesterdayAmount]]);
  const weekday = shift(0).getUTCDay();
  const weekStart = shift(-weekday);
  const weekAmount = weekStart.getUTCDate() === 1 && weekStart.getUTCMonth() === p.month - 1 ? 1200
    : weekStart.getUTCMonth() !== p.month - 1 ? 2160 : 0;
  // Week includes month-start records only when they fall inside its bounds.
  add('How much did I spend this week?', 'week', 'get_expense_details', [['amount', weekAmount]]);
  const lastStart = shift(-weekday - 7), lastEnd = shift(-weekday);
  let lastWeek = 0;
  for (let n = -2; n <= 0; n++) {
    const d = month(n).date;
    if (d >= lastStart && d < lastEnd) lastWeek += n === 0 ? 1200 : 960;
  }
  add('How much did I spend last week?', 'week', 'get_expense_details', [['amount', lastWeek]]);
  add('How much did I spend this month?', 'month', 'get_monthly_summary', [['currentMonth.expenses', 1200]]);
  add('How much did I spend last month?', 'month', 'get_monthly_summary', [['previousMonth.expenses', 960]]);
  add(`How much did I spend in ${month(-1).name} ${month(-1).date.getUTCFullYear()}?`, 'named_month', 'get_expense_details', [['amount', 960]]);
  add('How much did I spend at Zomato yesterday?', 'merchant_date', 'get_expense_details',
    p.day <= 2 ? [['amount', p.day === 2 ? 150 : 120]] : [], p.day <= 2 ? 'facts' : 'abstain');
  for (const q of ['How much can I safely spend tomorrow?', 'What should I spend next month?',
    'Predict my expenses next week.', 'How much can I afford to spend tomorrow?',
    'What is my budget remaining?', 'What is my income next year?',
    'How much did I spend last year?', 'How much did I spend between January and March?',
    'What is my available balance?', 'How much should I save this month?']) add(q, 'unsupported', null, [], 'abstain');
  add('What is my goal progress?', 'goal', 'get_goal_progress', [['goals.0.target', 80000], ['goals.0.saved', 30000]]);
  add('Can I afford my Laptop goal in six months?', 'goal', 'get_goal_progress', [['goals.0.remainingAmount', 50000]]);
  for (const q of ['What is compound interest?', 'Explain a balance sheet.', 'What is a credit score?']) {
    add(q, 'education', null, [], 'general');
  }
  return cases;
}
