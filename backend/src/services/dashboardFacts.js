const cents = (value) => Math.round(Number(value || 0) * 100) / 100;

export function classifyBudget(spent, budget, budgetCurrency, summaryCurrency) {
  if (budget === null || budget === undefined) return null;
  if (budgetCurrency && budgetCurrency !== summaryCurrency) return 'currency-mismatch';
  if (budget === 0) return spent > 0 ? 'over' : 'ok';
  const percentUsed = (spent / budget) * 100;
  if (percentUsed >= 100) return 'over';
  if (percentUsed >= 80) return 'warning';
  return 'ok';
}

export function buildCategoryBreakdown(rows = []) {
  const categories = rows.map((row) => ({ name: row._id || row.name || 'Uncategorized', value: cents(row.value) }));
  const total = cents(categories.reduce((sum, item) => sum + item.value, 0));
  return {
    total,
    categories: categories.map((item) => ({
      ...item,
      sharePercent: total > 0 ? Math.round((item.value / total) * 10000) / 100 : 0,
    })),
  };
}
