/** Combine bounded, currency-grouped Mongo totals without mixing currencies. */
export function buildTransactionTotals(expenseRows = [], incomeRows = [], type = 'all') {
  const totals = new Map();
  const ensure = (currency) => {
    const code = typeof currency === 'string' && currency ? currency : 'INR';
    if (!totals.has(code)) totals.set(code, { currency: code, income: 0, expenses: 0, net: 0 });
    return totals.get(code);
  };
  if (type !== 'income') {
    for (const row of expenseRows) ensure(row._id).expenses += Number(row.total) || 0;
  }
  if (type !== 'expense') {
    for (const row of incomeRows) ensure(row._id).income += Number(row.total) || 0;
  }
  return [...totals.values()].map((row) => ({
    ...row,
    income: Math.round(row.income * 100) / 100,
    expenses: Math.round(row.expenses * 100) / 100,
    net: Math.round((row.income - row.expenses) * 100) / 100,
  })).sort((a, b) => a.currency.localeCompare(b.currency));
}
