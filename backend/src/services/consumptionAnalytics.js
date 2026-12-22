import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';
import { calendarDateParts, parseCalendarDateBound, utcMonthBounds, zonedDateTimeToUtc } from '../utils/utcDateRanges.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CUSTOM_DAYS = 366;
const roundMoney = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
const roundPercent = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

function dateOnly(value, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const fields = Object.fromEntries(parts.filter(({ type }) => type !== 'literal').map(({ type, value: part }) => [type, part]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function shiftCalendarDate(value, dayDelta, timeZone) {
  const parts = calendarDateParts(value, timeZone);
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayDelta));
  return zonedDateTimeToUtc({ year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() }, timeZone);
}

function monthStart(year, month, timeZone) {
  return utcMonthBounds(year, month, timeZone).start;
}

function shiftMonthStart(value, monthDelta, timeZone) {
  const parts = calendarDateParts(value, timeZone);
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1 + monthDelta, 1));
  return monthStart(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, timeZone);
}

function inclusiveEnd(endExclusive) {
  return new Date(endExclusive.getTime() - 1);
}

function validateIsoDate(value, timeZone, edge) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = parseCalendarDateBound(value, edge, timeZone);
  return parsed || null;
}

/** Validate and resolve the bounded calendar periods used by consumption analytics. */
export function resolveConsumptionRequest(query, { now = new Date(), timeZone = 'UTC', defaultCurrency = 'INR' } = {}) {
  const periodName = query.period === undefined ? 'last_6_months' : query.period;
  if (typeof periodName !== 'string' || !['month_to_date', 'last_3_months', 'last_6_months', 'custom'].includes(periodName)) {
    return { error: 'Choose month_to_date, last_3_months, last_6_months, or custom.' };
  }

  const currency = query.currency === undefined ? defaultCurrency : query.currency;
  if (typeof currency !== 'string' || !SUPPORTED_CURRENCIES.includes(currency.toUpperCase())) return { error: 'Choose a supported currency.' };

  let threshold = 200;
  if (query.smallSpendThreshold !== undefined) {
    if (typeof query.smallSpendThreshold !== 'string' || !/^\d{1,7}(?:\.\d{1,2})?$/.test(query.smallSpendThreshold)) return { error: 'Small-spend threshold must be a positive amount with at most two decimal places.' };
    threshold = Number(query.smallSpendThreshold);
    if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1_000_000) return { error: 'Small-spend threshold must be greater than zero and no more than 1,000,000.' };
  }

  let start;
  let endExclusive;
  let comparisonStart;
  let comparisonEndExclusive;

  if (periodName === 'month_to_date') {
    const { year, month, day } = calendarDateParts(now, timeZone);
    start = monthStart(year, month, timeZone);
    endExclusive = shiftCalendarDate(now, 1, timeZone);
    const previousMonth = new Date(Date.UTC(year, month - 2, 1));
    const previousMonthStart = monthStart(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth() + 1, timeZone);
    const previousMonthEnd = monthStart(year, month, timeZone);
    const previousMonthLastDay = new Date(Date.UTC(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth() + 1, 0)).getUTCDate();
    const matchedDay = Math.min(day, previousMonthLastDay);
    comparisonStart = previousMonthStart;
    comparisonEndExclusive = shiftCalendarDate(previousMonthStart, matchedDay, timeZone);
    if (comparisonEndExclusive > previousMonthEnd) comparisonEndExclusive = previousMonthEnd;
  } else if (periodName === 'last_3_months' || periodName === 'last_6_months') {
    const count = periodName === 'last_3_months' ? 3 : 6;
    const { year, month } = calendarDateParts(now, timeZone);
    endExclusive = monthStart(year, month, timeZone);
    start = shiftMonthStart(endExclusive, -count, timeZone);
    comparisonEndExclusive = start;
    comparisonStart = shiftMonthStart(start, -count, timeZone);
  } else {
    if (query.from === undefined || query.to === undefined) return { error: 'Custom periods require from and to dates in YYYY-MM-DD format.' };
    start = validateIsoDate(query.from, timeZone, 'start');
    const inclusiveTo = validateIsoDate(query.to, timeZone, 'end');
    if (!start || !inclusiveTo) return { error: 'Custom dates must be valid calendar dates in YYYY-MM-DD format.' };
    endExclusive = new Date(inclusiveTo.getTime() + 1);
    if (start >= endExclusive) return { error: 'Start date must be on or before end date.' };
    const startParts = calendarDateParts(start, timeZone);
    const endParts = calendarDateParts(inclusiveTo, timeZone);
    const days = (Date.UTC(endParts.year, endParts.month - 1, endParts.day) - Date.UTC(startParts.year, startParts.month - 1, startParts.day)) / DAY_MS + 1;
    if (days > MAX_CUSTOM_DAYS) return { error: 'Custom analysis is limited to 366 days.' };
    comparisonEndExclusive = start;
    comparisonStart = shiftCalendarDate(start, -days, timeZone);
  }

  return {
    period: periodName,
    currency: currency.toUpperCase(),
    threshold: roundMoney(threshold),
    timeZone,
    start,
    endExclusive,
    comparisonStart,
    comparisonEndExclusive,
    dates: {
      start: dateOnly(start, timeZone),
      end: dateOnly(inclusiveEnd(endExclusive), timeZone),
      comparisonStart: dateOnly(comparisonStart, timeZone),
      comparisonEnd: dateOnly(inclusiveEnd(comparisonEndExclusive), timeZone),
    },
  };
}

function periodFor(date, request) {
  return date >= request.start ? 'current' : 'comparison';
}

function recurringCandidates(rows, periodName) {
  if (periodName === 'month_to_date') return [];
  return rows.map((row) => ({
    merchant: row.merchant || 'Unknown merchant',
    normalizedMerchant: row.normalizedMerchant,
    interval: 'monthly',
    observedMonths: [row.previous2Month, row.previousMonth, row.month],
    transactionCount: Number(row.previous2Count || 0) + Number(row.previousCount || 0) + Number(row.transactionCount || 0),
    averageMonthlyAmount: roundMoney((Number(row.previous2Average || 0) + Number(row.previousAverage || 0) + Number(row.monthlyAverage || 0)) / 3),
    amountVariationPercent: roundPercent(Number(row.variationPercent || 0)),
    evidence: 'Exactly one expense for the same normalized merchant appeared in each of three consecutive calendar months, with amounts within 20%. This is a candidate, not a confirmed subscription.',
  }));
}

function monthKeys(start, endExclusive, timeZone) {
  const keys = [];
  const first = calendarDateParts(start, timeZone);
  let cursor = new Date(Date.UTC(first.year, first.month - 1, 1));
  while (monthStart(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, timeZone) < endExclusive) {
    keys.push(`${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`);
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }
  return keys;
}

/** Converts bounded MongoDB facet results into stable, evidence-bearing API facts. */
export function buildConsumptionAnalytics(facets, recurringRows, request) {
  const totalsByPeriod = new Map((facets.totals || []).map((row) => [row._id, { amount: roundMoney(row.amount), transactionCount: Number(row.transactionCount || 0) }]));
  const currentTotals = totalsByPeriod.get('current') || { amount: 0, transactionCount: 0 };
  const comparisonTotals = totalsByPeriod.get('comparison') || { amount: 0, transactionCount: 0 };
  const smallByPeriod = new Map((facets.small || []).map((row) => [row._id, { totalAmount: roundMoney(row.amount), transactionCount: Number(row.transactionCount || 0) }]));
  const small = smallByPeriod.get('current') || { totalAmount: 0, transactionCount: 0 };

  const categoryMap = new Map();
  for (const row of facets.categories || []) {
    const category = row._id?.category || 'Uncategorized';
    const item = categoryMap.get(category) || { category, amount: 0, transactionCount: 0, comparisonAmount: 0, comparisonTransactionCount: 0 };
    const isCurrent = row._id?.period === 'current';
    if (isCurrent) { item.amount += Number(row.amount || 0); item.transactionCount += Number(row.transactionCount || 0); }
    else { item.comparisonAmount += Number(row.amount || 0); item.comparisonTransactionCount += Number(row.transactionCount || 0); }
    categoryMap.set(category, item);
  }
  const categories = [...categoryMap.values()].map((item) => {
    const amount = roundMoney(item.amount);
    const comparisonAmount = roundMoney(item.comparisonAmount);
    const changeAmount = roundMoney(amount - comparisonAmount);
    return {
      category: item.category,
      amount,
      transactionCount: item.transactionCount,
      comparisonAmount,
      comparisonTransactionCount: item.comparisonTransactionCount,
      changeAmount,
      changePercent: comparisonAmount > 0 ? roundPercent((changeAmount / comparisonAmount) * 100) : null,
      changeMethod: 'current period total compared with the previous equal-length period',
    };
  }).sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  const merchants = (facets.merchants || []).map((row) => ({
    merchant: row._id?.merchant || 'Unknown merchant',
    normalizedMerchant: row._id?.normalizedMerchant || '',
    amount: roundMoney(row.amount),
    transactionCount: Number(row.transactionCount || 0),
    sharePercent: currentTotals.amount > 0 ? roundPercent((Number(row.amount || 0) / currentTotals.amount) * 100) : 0,
    calculation: 'recorded expense total for merchant divided by all recorded expenses in the selected period',
  }));

  const monthCounts = new Map((facets.monthCounts || []).map((row) => [`${row._id?.period}:${row._id?.month}`, Number(row.transactionCount || 0)]));
  const currentMonths = monthKeys(request.start, request.endExclusive, request.timeZone).map((month) => ({ month, transactionCount: monthCounts.get(`current:${month}`) || 0 }));
  const comparisonMonths = monthKeys(request.comparisonStart, request.comparisonEndExclusive, request.timeZone).map((month) => ({ month, transactionCount: monthCounts.get(`comparison:${month}`) || 0 }));
  const currentObserved = currentMonths.filter((item) => item.transactionCount > 0).length;
  const comparisonObserved = comparisonMonths.filter((item) => item.transactionCount > 0).length;
  const analysisEligible = currentObserved > 0 && comparisonObserved > 0;
  const smallAverage = small.transactionCount ? roundMoney(small.totalAmount / small.transactionCount) : 0;
  return {
    period: {
      name: request.period,
      start: request.dates.start,
      end: request.dates.end,
      timeZone: request.timeZone,
      currency: request.currency,
      comparison: { start: request.dates.comparisonStart, end: request.dates.comparisonEnd },
    },
    coverage: {
      requestedCalendarMonths: currentMonths.length,
      requestedMonthsWithExpenses: currentObserved,
      comparisonCalendarMonths: comparisonMonths.length,
      comparisonMonthsWithExpenses: comparisonObserved,
      observedHistoryMonthsInAnalysisWindow: [...currentMonths, ...comparisonMonths].filter((item) => item.transactionCount > 0).length,
      analysisEligible,
      eligibility: analysisEligible ? 'COMPARISON_AVAILABLE' : 'INSUFFICIENT_RECORDED_HISTORY',
      eligibilityMeaning: 'A comparison is arithmetically available only when each period contains at least one recorded expense. It does not establish complete transaction capture or a stable behavioral pattern.',
      completeness: 'unknown',
      basis: 'Recorded expense months only; transaction records cannot prove that all spending was recorded.',
    },
    totals: {
      amount: currentTotals.amount,
      transactionCount: currentTotals.transactionCount,
      comparisonAmount: comparisonTotals.amount,
      comparisonTransactionCount: comparisonTotals.transactionCount,
      changeAmount: roundMoney(currentTotals.amount - comparisonTotals.amount),
      changePercent: comparisonTotals.amount > 0 ? roundPercent(((currentTotals.amount - comparisonTotals.amount) / comparisonTotals.amount) * 100) : null,
      calculation: 'sum of recorded expenses in the selected currency and period',
    },
    smallSpending: {
      threshold: request.threshold,
      currency: request.currency,
      transactionCount: small.transactionCount,
      totalAmount: small.totalAmount,
      averageAmount: smallAverage,
      comparison: smallByPeriod.get('comparison') || { totalAmount: 0, transactionCount: 0 },
      calculation: 'expenses with amount less than or equal to the selected threshold, grouped by transaction date',
    },
    categoryChanges: categories,
    topMerchants: merchants,
    recurringCandidates: {
      eligibility: request.period === 'month_to_date' ? 'INSUFFICIENT_WINDOW' : 'RULE_BASED_CANDIDATES',
      rule: 'same normalized merchant has exactly one expense in each of three consecutive calendar months; the three amounts vary by no more than 20%',
      items: recurringCandidates(recurringRows || [], request.period),
    },
    frequency: {
      transactionCount: currentTotals.transactionCount,
      comparisonTransactionCount: comparisonTotals.transactionCount,
      changeCount: currentTotals.transactionCount - comparisonTotals.transactionCount,
      changePercent: comparisonTotals.transactionCount > 0 ? roundPercent(((currentTotals.transactionCount - comparisonTotals.transactionCount) / comparisonTotals.transactionCount) * 100) : null,
      calculation: 'count of recorded expenses; overall periods have equal calendar duration',
      monthlyCounts: currentMonths,
      comparisonMonthlyCounts: comparisonMonths,
    },
    generatedAt: new Date().toISOString(),
    calculationVersion: 1,
  };
}

export async function getConsumptionAnalytics({ ExpenseModel, userId, request }) {
  const currentStart = request.start;
  const currentEnd = request.endExclusive;
  const aggregation = [
    { $match: { user: userId, currency: request.currency, date: { $gte: request.comparisonStart, $lt: request.endExclusive } } },
    { $project: {
      amount: 1,
      period: { $cond: [{ $gte: ['$date', currentStart] }, 'current', 'comparison'] },
      category: { $ifNull: ['$category', 'Uncategorized'] },
      merchant: { $ifNull: ['$merchant', ''] },
      normalizedMerchant: { $ifNull: ['$normalizedMerchant', ''] },
      month: { $dateToString: { format: '%Y-%m', date: '$date', timezone: request.timeZone } },
    } },
    { $facet: {
      totals: [{ $group: { _id: '$period', amount: { $sum: '$amount' }, transactionCount: { $sum: 1 } } }],
      small: [{ $match: { amount: { $lte: request.threshold } } }, { $group: { _id: '$period', amount: { $sum: '$amount' }, transactionCount: { $sum: 1 } } }],
      categories: [{ $group: { _id: { period: '$period', category: '$category' }, amount: { $sum: '$amount' }, transactionCount: { $sum: 1 } } }],
      merchants: [{ $match: { period: 'current' } }, { $group: { _id: { normalizedMerchant: '$normalizedMerchant', merchant: '$merchant' }, amount: { $sum: '$amount' }, transactionCount: { $sum: 1 } } }, { $sort: { amount: -1, '_id.normalizedMerchant': 1 } }, { $limit: 10 }],
      monthCounts: [{ $group: { _id: { period: '$period', month: '$month' }, transactionCount: { $sum: 1 } } }],
    } },
  ];
  const recurringAggregation = [
    { $match: { user: userId, currency: request.currency, date: { $gte: currentStart, $lt: currentEnd }, normalizedMerchant: { $type: 'string', $ne: '' } } },
    { $project: {
      normalizedMerchant: 1, merchant: 1, amount: 1,
      month: { $dateToString: { format: '%Y-%m', date: '$date', timezone: request.timeZone } },
      monthIndex: { $add: [{ $multiply: [{ $year: { date: '$date', timezone: request.timeZone } }, 12] }, { $month: { date: '$date', timezone: request.timeZone } }] },
    } },
    { $group: { _id: { normalizedMerchant: '$normalizedMerchant', monthIndex: '$monthIndex' }, merchant: { $last: '$merchant' }, month: { $last: '$month' }, amount: { $sum: '$amount' }, transactionCount: { $sum: 1 } } },
    { $set: { monthlyAverage: { $divide: ['$amount', '$transactionCount'] } } },
    { $setWindowFields: {
      partitionBy: '$_id.normalizedMerchant',
      sortBy: { '_id.monthIndex': 1 },
      output: {
        previousMonthIndex: { $shift: { output: '$_id.monthIndex', by: -1, default: null } },
        previous2MonthIndex: { $shift: { output: '$_id.monthIndex', by: -2, default: null } },
        previousMonth: { $shift: { output: '$month', by: -1, default: null } },
        previous2Month: { $shift: { output: '$month', by: -2, default: null } },
        previousAverage: { $shift: { output: '$monthlyAverage', by: -1, default: null } },
        previous2Average: { $shift: { output: '$monthlyAverage', by: -2, default: null } },
        previousCount: { $shift: { output: '$transactionCount', by: -1, default: null } },
        previous2Count: { $shift: { output: '$transactionCount', by: -2, default: null } },
      },
    } },
    { $match: { $expr: { $and: [
      { $eq: [{ $subtract: ['$_id.monthIndex', '$previousMonthIndex'] }, 1] },
      { $eq: [{ $subtract: ['$previousMonthIndex', '$previous2MonthIndex'] }, 1] },
      { $eq: ['$transactionCount', 1] },
      { $eq: ['$previousCount', 1] },
      { $eq: ['$previous2Count', 1] },
      { $lte: [
        { $divide: [
          { $subtract: [
            { $max: ['$monthlyAverage', '$previousAverage', '$previous2Average'] },
            { $min: ['$monthlyAverage', '$previousAverage', '$previous2Average'] },
          ] },
          { $divide: [{ $add: ['$monthlyAverage', '$previousAverage', '$previous2Average'] }, 3] },
        ] },
        0.2,
      ] },
    ] } } },
    { $project: {
      _id: 0, normalizedMerchant: '$_id.normalizedMerchant', merchant: 1, month: 1,
      previousMonth: 1, previous2Month: 1, monthlyAverage: 1, previousAverage: 1, previous2Average: 1,
      transactionCount: 1, previousCount: 1, previous2Count: 1,
      variationPercent: { $multiply: [{ $divide: [{ $subtract: [{ $max: ['$monthlyAverage', '$previousAverage', '$previous2Average'] }, { $min: ['$monthlyAverage', '$previousAverage', '$previous2Average'] }] }, { $divide: [{ $add: ['$monthlyAverage', '$previousAverage', '$previous2Average'] }, 3] }] }, 100] },
    } },
    { $sort: { monthlyAverage: -1, normalizedMerchant: 1 } },
    { $limit: 10 },
  ];
  const [facetResult, recurringRows] = await Promise.all([
    ExpenseModel.aggregate(aggregation),
    ExpenseModel.aggregate(recurringAggregation),
  ]);
  return buildConsumptionAnalytics(facetResult[0] || {}, recurringRows, request);
}
