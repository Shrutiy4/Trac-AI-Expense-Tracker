import { createHash } from 'node:crypto';
import Expense from '../models/Expense.js';
import User from '../models/User.js';
import SpendingNotification from '../models/SpendingNotification.js';
import { getConsumptionAnalytics, resolveConsumptionRequest } from './consumptionAnalytics.js';
import { resolveTimeZone } from '../utils/utcDateRanges.js';
import { classifyBudget } from './dashboardFacts.js';

export function notificationCandidates(report) {
  const { currency, start } = report.period;
  const small = report.smallSpending;
  const candidates = [];
  if (small.transactionCount >= 10 && small.totalAmount >= small.threshold * 5) {
    candidates.push({ type: 'SMALL_SPEND', subject: String(small.threshold), message: `You recorded ${small.transactionCount} purchases at or below ${currency} ${small.threshold}, totaling ${currency} ${small.totalAmount}.` });
  }
  if (report.coverage.analysisEligible) {
    for (const item of report.categoryChanges) {
      if (item.comparisonTransactionCount >= 3 && item.transactionCount >= 3 && item.changePercent >= 25 && item.changeAmount >= 100) {
        candidates.push({ type: 'CATEGORY_GROWTH', subject: item.category, message: `Recorded spending in ${item.category} increased by ${item.changePercent}% versus the comparison period.` });
      }
    }
  }
  for (const item of report.recurringCandidates.items.slice(0, 3)) {
    candidates.push({ type: 'RECURRING', subject: item.normalizedMerchant, message: `A possible monthly payment of about ${currency} ${item.averageMonthlyAmount} was observed at ${item.merchant}. Review it in Analytics.` });
  }
  return candidates.slice(0, 10).map(({ subject, ...item }) => ({
    ...item, period: start.slice(0, 7),
    key: createHash('sha256').update(JSON.stringify([item.type, subject, currency, start.slice(0, 7)])).digest('hex'),
  }));
}

export async function evaluateSpendingNotifications(user, now = new Date()) {
  if (!user.notificationsEnabled) return;
  const request = resolveConsumptionRequest({ period: 'month_to_date' }, {
    now, timeZone: resolveTimeZone(user.timeZone), defaultCurrency: user.currency || 'INR',
  });
  const report = await getConsumptionAnalytics({ ExpenseModel: Expense, userId: user._id, request });
  const budgetStatus = classifyBudget(report.totals.amount, user.monthlyBudget, user.monthlyBudgetCurrency, request.currency);
  const recurringRequest = resolveConsumptionRequest({ period: 'last_3_months' }, {
    now, timeZone: resolveTimeZone(user.timeZone), defaultCurrency: user.currency || 'INR',
  });
  const historical = await getConsumptionAnalytics({ ExpenseModel: Expense, userId: user._id, request: recurringRequest });
  report.recurringCandidates = historical.recurringCandidates;
  const candidates = notificationCandidates(report);
  if (budgetStatus === 'warning' || budgetStatus === 'over') {
    const period = report.period.start.slice(0, 7);
    const level = budgetStatus === 'over' ? '100' : '80';
    candidates.push({
      type: 'BUDGET', period,
      key: createHash('sha256').update(JSON.stringify(['BUDGET', period, request.currency, level])).digest('hex'),
      message: `Recorded spending has reached the ${level}% monthly budget threshold.`,
    });
  }
  if (!candidates.length) return;
  await SpendingNotification.bulkWrite(candidates.map((item) => ({
    updateOne: { filter: { user: user._id, key: item.key }, update: { $setOnInsert: { ...item, user: user._id } }, upsert: true },
  })), { ordered: false });
}
