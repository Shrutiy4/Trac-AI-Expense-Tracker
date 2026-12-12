const roundPercent = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function buildCategoryComparison(rows, year, currency) {
  const categoryTotals = new Map();
  for (const row of rows) {
    const category = row._id?.category || 'Uncategorized';
    const record = categoryTotals.get(category) || { category, amount: 0, previousAmount: 0 };
    if (Number(row._id?.year) === year) record.amount += Number(row.amount || 0);
    if (Number(row._id?.year) === year - 1) record.previousAmount += Number(row.amount || 0);
    categoryTotals.set(category, record);
  }

  const categories = [...categoryTotals.values()].map((item) => {
    const changeAmount = Math.round((item.amount - item.previousAmount + Number.EPSILON) * 100) / 100;
    return {
      category: item.category,
      amount: Math.round((item.amount + Number.EPSILON) * 100) / 100,
      previousAmount: Math.round((item.previousAmount + Number.EPSILON) * 100) / 100,
      sharePercent: null,
      changeAmount,
      changePercent: item.previousAmount > 0 ? roundPercent((changeAmount / item.previousAmount) * 100) : null,
    };
  });
  const totalExpense = Math.round((categories.reduce((sum, item) => sum + item.amount, 0) + Number.EPSILON) * 100) / 100;
  for (const item of categories) item.sharePercent = totalExpense > 0 ? roundPercent((item.amount / totalExpense) * 100) : 0;
  categories.sort((a, b) => b.amount - a.amount || b.previousAmount - a.previousAmount || a.category.localeCompare(b.category));
  return { year, previousYear: year - 1, currency, totalExpense, categories };
}
