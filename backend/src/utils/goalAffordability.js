import { roundMoney } from './goalCalculations.js';

export function calculateHistoricalSavings(months) {
  const completeMonths = Array.isArray(months) ? months : [];
  const totalIncome = roundMoney(completeMonths.reduce((total, month) => total + Number(month.income || 0), 0));
  const totalExpenses = roundMoney(completeMonths.reduce((total, month) => total + Number(month.expenses || 0), 0));
  const recordedMonths = completeMonths.filter((month) => Number(month.incomeCount || 0) + Number(month.expenseCount || 0) > 0).length;
  const netSavings = roundMoney(totalIncome - totalExpenses);
  return {
    months: completeMonths,
    completeMonthCount: completeMonths.length,
    recordedMonthCount: recordedMonths,
    totalIncome,
    totalExpenses,
    averageMonthlyNetSavings: recordedMonths === 3 ? roundMoney(netSavings / 3) : null,
    historicalSavingsRatePercent: totalIncome > 0 ? roundMoney((netSavings / totalIncome) * 100) : null,
    hasRecordedHistory: recordedMonths > 0,
    hasSufficientHistory: completeMonths.length === 3 && recordedMonths === 3,
  };
}

export function calculateGoalAffordability(goal, historical, horizonMonths, preferredCurrency) {
  const currency = goal.currency || preferredCurrency || 'INR';
  const base = { horizonMonths, currency, historyMonths: historical.completeMonthCount };
  if (currency !== (preferredCurrency || 'INR')) {
    return { ...base, assessment: 'CURRENCY_MISMATCH', projectionAvailable: false, reason: 'Goal and historical cash flow use different currencies.' };
  }
  if (!historical.hasSufficientHistory || historical.averageMonthlyNetSavings === null) {
    return { ...base, assessment: 'INSUFFICIENT_HISTORY', projectionAvailable: false, reason: 'A transaction-free month may reflect incomplete tracking; three complete months with recorded transactions are required for a projection.' };
  }
  const monthlyContributionAssumption = roundMoney(Math.max(0, historical.averageMonthlyNetSavings));
  const projectedContributions = roundMoney(monthlyContributionAssumption * horizonMonths);
  const projectedBalance = roundMoney(Number(goal.savedAmount || 0) + projectedContributions);
  const targetAmount = Number(goal.targetAmount);
  const projectedShortfall = roundMoney(Math.max(targetAmount - projectedBalance, 0));
  return {
    ...base,
    projectionAvailable: true,
    assessment: projectedShortfall === 0 ? 'WITHIN_HISTORICAL_PACE' : 'BELOW_HISTORICAL_PACE',
    historicalAverageMonthlyNetSavings: historical.averageMonthlyNetSavings,
    historicalSavingsRatePercent: historical.historicalSavingsRatePercent,
    monthlyContributionAssumption,
    projectedContributions,
    projectedBalance,
    projectedShortfall,
    targetAmount,
    currentSavedAmount: Number(goal.savedAmount || 0),
    assumption: 'Uses average net savings from the last three complete months as a contribution assumption. It is a scenario, not a guarantee or verified cash balance.',
  };
}
