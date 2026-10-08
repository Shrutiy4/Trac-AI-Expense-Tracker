import { deterministicQuestionKind, requestedMonthlyPeriod } from './aiIntent.js';

export function deterministicFinancialAnswer(question, facts) {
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
