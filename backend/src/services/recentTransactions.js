function toRecentRecord(record, kind, fallbackCurrency) {
  const income = kind === 'income';
  return {
    id: String(record._id),
    kind,
    title: record.title,
    merchant: record.merchant || '',
    category: record.category || (income ? 'Income' : 'Uncategorized'),
    incomeSource: income ? record.source || 'Other' : undefined,
    amount: record.amount,
    currency: record.currency || fallbackCurrency,
    date: record.date,
    ingestionSource: record.ingestionSource || 'MANUAL',
  };
}

export function mergeRecentTransactions(expenses, incomes, currency, limit = 6) {
  return [
    ...expenses.map((expense) => toRecentRecord(expense, 'expense', currency)),
    ...incomes.map((income) => toRecentRecord(income, 'income', currency)),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || b.id.localeCompare(a.id))
    .slice(0, limit);
}
