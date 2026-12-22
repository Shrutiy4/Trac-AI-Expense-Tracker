import { deterministicCategoryRequest, deterministicQuestionKind, requestedMonthlyPeriod } from './aiIntent.js';

export function deterministicCategoryAnswer(request, facts) {
  if (!request || !facts?.period) return null;
  const monthKey = request.period === 'previous' ? 'previousMonth' : 'currentMonth';
  const monthLabel = facts.period[monthKey];
  if (!monthLabel) return null;
  const matched = facts.categorySpending?.find((item) => item.category.toLocaleLowerCase() === request.category.toLocaleLowerCase());
  const amount = matched?.[request.period === 'previous' ? 'previousMonth' : 'currentMonth'] ?? 0;
  return `You recorded ${Number(amount).toFixed(2)} ${facts.currency} in ${request.category} expenses for ${monthLabel}.`;
}

export function deterministicFinancialAnswer(question, facts) {
  // A direct comparison can be answered completely from the monthly summary.
  if (/^\s*compare (?:my )?income (?:and|vs\.?|versus) (?:my )?expenses (?:this|last) month[?.!\s]*$/i.test(question)) {
    const previous = /\blast month\b/i.test(question);
    const key = previous ? 'previousMonth' : 'currentMonth';
    const values = facts?.[key];
    const month = facts?.period?.[key];
    if (!values || !month || !facts.currency) return null;
    return `For ${month}, you recorded ${Number(values.income).toFixed(2)} ${facts.currency} in income and ${Number(values.expenses).toFixed(2)} ${facts.currency} in expenses. Your net savings were ${Number(values.netSavings).toFixed(2)} ${facts.currency}.`;
  }
  const categoryRequest = deterministicCategoryRequest(question);
  if (categoryRequest) return deterministicCategoryAnswer(categoryRequest, facts);
  const kind = deterministicQuestionKind(question);
  if (!kind) return null;
  const monthKey = requestedMonthlyPeriod(question) === 'previous' ? 'previousMonth' : 'currentMonth';
  const monthLabel = facts.period?.[monthKey];
  const values = facts[monthKey];
  if (!values || !monthLabel) return null;
  const savingsRatePercent = values.savingsRatePercent ?? (values.income > 0
    ? Math.round((values.netSavings / values.income) * 10000) / 100
    : null);
  if (kind === 'expenses') return `You recorded ${values.expenses.toFixed(2)} ${facts.currency} in expenses for ${monthLabel}.`;
  if (kind === 'income') return `You recorded ${values.income.toFixed(2)} ${facts.currency} in income for ${monthLabel}.`;
  if (kind === 'net-savings') return `Your recorded net savings for ${monthLabel} are ${values.netSavings.toFixed(2)} ${facts.currency}${savingsRatePercent === null ? '.' : ` (${savingsRatePercent}% of recorded income).`}`;
  return null;
}
