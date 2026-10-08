const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function buildAnnualCashFlow(expenseRows, incomeRows, year, currency) {
  const sumByMonth = (rows) => rows.reduce((totals, row) => {
    const month = Number(row._id);
    if (Number.isInteger(month) && month >= 1 && month <= 12) totals.set(month, money((totals.get(month) || 0) + Number(row.total || 0)));
    return totals;
  }, new Map());
  const expensesByMonth = sumByMonth(expenseRows);
  const incomeByMonth = sumByMonth(incomeRows);
  const months = MONTHS.map((label, index) => {
    const monthNumber = index + 1;
    const expenses = expensesByMonth.get(monthNumber) || 0;
    const income = incomeByMonth.get(monthNumber) || 0;
    const netSavings = money(income - expenses);
    return { month: label, monthNumber, income, expenses, netSavings, savingsRatePercent: income > 0 ? money((netSavings / income) * 100) : null };
  });
  const totals = months.reduce((summary, month) => ({
    income: money(summary.income + month.income),
    expenses: money(summary.expenses + month.expenses),
  }), { income: 0, expenses: 0 });
  totals.netSavings = money(totals.income - totals.expenses);
  totals.savingsRatePercent = totals.income > 0 ? money((totals.netSavings / totals.income) * 100) : null;
  return { year, currency, totals, months };
}
