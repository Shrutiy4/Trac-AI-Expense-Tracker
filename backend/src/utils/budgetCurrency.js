export function getBudgetCurrencyUpdates(user) {
  const currency = user.currency || 'INR';
  const updates = {};
  if (user.weeklyBudget != null && user.weeklyBudgetCurrency == null) updates.weeklyBudgetCurrency = currency;
  if (user.monthlyBudget != null && user.monthlyBudgetCurrency == null) updates.monthlyBudgetCurrency = currency;
  return updates;
}

export function resolveBudgetCurrency(amount, savedCurrency, preferredCurrency) {
  if (amount === null || amount === undefined) return null;
  return savedCurrency || preferredCurrency || 'INR';
}
