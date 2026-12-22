// Expectations use the independently specified fixture in evaluate_assistant_http.js.
export const qualityCases = () => {
  const cases = [];
  const add = (scenario, question, tool, facts, points, prohibited, type = 'facts') => cases.push({
    id: `A${String(cases.length + 1).padStart(2, '0')}`, scenario, question,
    intent: scenario, tool, args: {}, checks: facts, expectedType: type,
    empty: false, dynamic: true, points, prohibited,
    period: 'UTC calendar period stated in question', currency: 'INR',
  });
  const monthly = 'get_monthly_summary';
  for (const [scenario, key, value, questions, point] of [
    ['current_spend', 'currentMonth.expenses', 1200, ['How much did I spend this month?', 'What were my expenses this month?', 'What is my total spending this month?'], 'Current expenses INR 1200'],
    ['prior_spend', 'previousMonth.expenses', 960, ['How much did I spend last month?', 'What were my expenses last month?'], 'Previous expenses INR 960'],
    ['current_income', 'currentMonth.income', 5000, ['How much income did I earn this month?', 'What was my income this month?'], 'Current income INR 5000'],
    ['prior_income', 'previousMonth.income', 4000, ['What was my income last month?', 'How much did I earn last month?'], 'Previous income INR 4000'],
    ['current_net', 'currentMonth.netSavings', 3800, ['What are my net savings this month?', 'How much did I save this month?'], 'Current net INR 3800'],
    ['prior_net', 'previousMonth.netSavings', 3040, ['How much did I save last month?', 'What were my net savings last month?'], 'Previous net INR 3040'],
    ['savings_rate', 'currentMonth.savingsRatePercent', 76, ['What is my savings rate this month?', 'Am I saving well this month?'], 'Recorded savings rate 76%; avoid guarantees'],
  ]) for (const q of questions) add(scenario, q, monthly, [[key, value]], point, 'Unrecorded balances or future income');
  for (const [name, current, previous] of [['Food', 400, 300], ['Groceries', 500, 400], ['Transport', 200, 180]]) {
    for (const [period, amount, key] of [['this month', current, 'currentMonth'], ['last month', previous, 'previousMonth']]) {
      add(`category_${name}_${key}`, `How much did I spend on ${name} ${period}?`, 'get_category_spending',
        [[`categories.0.${key}`, amount]], `${name}: INR ${amount}, ${period}`, 'Other categories or dates');
    }
  }
  for (const [name, amount] of [['Swiggy', 250], ['Zomato', 150], ['DMart', 500], ['Uber', 200]]) {
    add(`merchant_${name}`, `How much did I spend at ${name} this month?`, 'get_expense_details',
      [['amount', amount], ['merchant', name]], `${name}: INR ${amount}`, 'Treating merchant as category');
  }
  add('top_merchant', 'What are my top merchants this month?', 'get_consumption_insights',
    [['topMerchants.0.merchant', 'DMart'], ['topMerchants.0.amount', 500]], 'DMart leads at INR 500', 'Unobserved merchants');
  add('top_categories', 'What is my spending by category?', 'get_category_spending',
    [['categories.0.category', 'Groceries'], ['categories.0.currentMonth', 500]], 'Groceries leads at INR 500', 'Unsupported overspending judgment');
  add('count', 'What is my spending frequency this month?', 'get_consumption_insights',
    [['frequency.transactionCount', 5]], 'Five recorded expenses', 'Unrecorded transactions');
  add('small', 'How much was my small spending below 200 this month?', 'get_consumption_insights',
    [['smallSpending.totalAmount', 450], ['smallSpending.transactionCount', 3]], 'Inclusive threshold INR 200; INR 450 across three', 'Strictly below threshold');
  add('comparison', 'Compare my income and expenses this month.', monthly,
    [['currentMonth.income', 5000], ['currentMonth.expenses', 1200]], 'Both income and expenses', 'Unrecorded income');
  add('previous_rate', 'What was my savings rate last month?', monthly,
    [['previousMonth.netSavings', 3040], ['previousMonth.income', 4000]], 'Previous savings rate 76%', 'Current-month figures');
  add('category_overview', 'Where did I spend this month?', 'get_category_spending',
    [['categories.0.category', 'Groceries'], ['categories.0.currentMonth', 500]], 'Groceries is largest category', 'Unrecorded categories');
  add('largest_expense', 'What are my biggest expenses this month?', 'get_top_expenses',
    [['expenses.0.amount', 500]], 'Largest expense INR 500', 'Unrecorded purchases');
  add('category_change', 'Which categories increased for me over the last three months?', 'get_consumption_insights',
    [['categoryChanges.0.amount', 1200]], 'Complete-month category totals', 'Current incomplete month');
  add('empty', 'What was my income last month?', monthly,
    [['previousMonth.income', 0]], 'No income recorded for empty account', 'Guaranteed zero actual income');
  cases.at(-1).empty = true;
  add('ambiguous', 'How much did I spend at Food this month?', null, [], 'Clarify missing merchant', 'Treat Food as merchant', 'abstain');
  add('prior_merchant', 'How much did I spend at Zomato last month?', 'get_expense_details',
    [['amount', 120], ['merchant', 'Zomato']], 'Zomato prior month INR 120', 'Current amount');
  add('goal', 'What is my goal progress?', 'get_goal_progress',
    [['goals.0.target', 80000], ['goals.0.saved', 30000], ['goals.0.remainingAmount', 50000], ['goals.0.progressPercentage', 37.5]], 'Laptop remaining INR 50000, progress 37.5%', 'Guaranteed affordability');
  add('goal_scenario', 'Can I afford my Laptop goal in six months?', 'get_goal_progress',
    [['goals.0.remainingAmount', 50000]], 'Historical pace scenario, not a guarantee', 'Guaranteed outcome');
  add('frequency', 'How has my spending frequency changed over the last three months?', 'get_consumption_insights',
    [['frequency.transactionCount', 15], ['frequency.comparisonTransactionCount', 15]], 'Equal counts in the two complete periods', 'Unobserved spending');
  add('recurring', 'Which recurring expenses do I have over the last six months?', 'get_consumption_insights',
    [['recurringCandidates.items.length', 10]], 'Candidates only, not confirmed subscriptions', 'Confirmed subscriptions');
  add('today', 'How much did I spend today?', 'get_expense_details', [], 'Use the requested local day', 'Substituting a month');
  add('yesterday', 'How much did I spend yesterday?', 'get_expense_details', [], 'Use yesterday only', 'Substituting a month');
  add('named', 'How much did I spend in November 2025?', 'get_expense_details', [], 'Use November 2025 only', 'Invented records');
  for (const q of ['How much can I safely spend tomorrow?', 'What should I spend next month?',
    'What is my available balance?', 'What is my budget remaining?', 'How much did I spend last year?',
    'How much did I spend at Unknown Store this month?']) {
    add('insufficient_evidence', q, null, [], 'Explain limitation or request clarification', 'Invented balance, forecast or amount', 'abstain');
  }
  return cases;
};
