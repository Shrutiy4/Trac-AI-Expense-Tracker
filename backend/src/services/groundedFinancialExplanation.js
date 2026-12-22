// Only sentences constructed from the retrieved summary can be used in a
// personal explanation. Other tool types retain their deterministic fallback.
export function financialExplanationOptions(facts) {
  if (facts?.name !== 'get_monthly_summary') return [];
  const { currency, period, currentMonth, previousMonth } = facts.result || {};
  if (!currency || !period?.currentMonth || !period?.previousMonth || !currentMonth || !previousMonth) return [];
  const valid = (row) => ['income', 'expenses', 'netSavings'].every((key) => Number.isFinite(row[key]));
  if (!valid(currentMonth) || !valid(previousMonth)) return [];
  const direction = (a, b) => a > b ? 'higher' : a < b ? 'lower' : 'unchanged';
  const sentence = (label, a, b) => {
    const verb = label === 'expenses' ? 'were' : 'was';
    return a === b
      ? `Recorded ${label} ${verb} unchanged between ${period.previousMonth} and ${period.currentMonth}.`
      : `Recorded ${label} ${verb} ${direction(a, b)} in ${period.currentMonth} than in ${period.previousMonth}.`;
  };
  const options = [
    sentence('income', currentMonth.income, previousMonth.income),
    sentence('expenses', currentMonth.expenses, previousMonth.expenses),
    sentence('net savings', currentMonth.netSavings, previousMonth.netSavings),
  ];
  if (currentMonth.income > 0 && previousMonth.income > 0) {
    const rate = (row) => Math.round(row.netSavings / row.income * 10000) / 100;
    options.push(sentence('savings rate', rate(currentMonth), rate(previousMonth)));
  }
  return options;
}

export function matchesFinancialExplanation(answer, options) {
  if (typeof answer !== 'string' || !options.length) return false;
  let remaining = answer.trim();
  const used = new Set();
  while (remaining) {
    const match = options.find((sentence) => !used.has(sentence) && remaining.startsWith(sentence));
    if (!match) return false;
    used.add(match);
    remaining = remaining.slice(match.length).trimStart();
  }
  return used.size > 0;
}
