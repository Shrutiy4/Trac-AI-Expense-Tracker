const CURRENT_MONTH = /\b(?:this month|current month|so far this month)\b/i;
const PREVIOUS_MONTH = /\b(?:last month|previous month)\b/i;
const ALLOWED_FINANCIAL_TOOLS = new Set(['get_monthly_summary', 'get_category_spending', 'get_goal_progress']);
const MONTH_NAME = '(?:january|february|march|april|may|june|july|august|september|october|november|december)';
const FINANCIAL_TOPIC = /\b(?:spend|spent|spending|expense|expenses|income|earn(?:ed|ings?)?|savings?|financial|money|cash flow|net|transactions?|purchases?|buy|bought|paid|payments?|merchants?|budget|goal)\b/i;

export function validateFinancialToolSelection(name, args) {
  if (!ALLOWED_FINANCIAL_TOOLS.has(name)) return false;
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return false;
  if (name !== 'get_goal_progress') return Object.keys(args).length === 0;
  return Object.keys(args).every((key) => key === 'horizonMonths')
    && (args.horizonMonths === undefined || (Number.isInteger(args.horizonMonths) && args.horizonMonths >= 1 && args.horizonMonths <= 60));
}

export function deterministicQuestionKind(question) {
  const text = String(question || '');
  if (!requestedMonthlyPeriod(text) || hasUnsupportedPeriod(text)) return null;
  if (/\b(?:should|could|would|recommend|forecast|expect|plan to)\b/i.test(text)) return null;
  if (!/\b(?:i|my|mine)\b/i.test(text)) return null;
  const asksAmountOrStatus = /^\s*(?:how much|what(?:'s| is| was| are| were)|am i)\b/i.test(text);
  if (!asksAmountOrStatus) return null;
  if (/\bam i saving well\b/i.test(text)) return 'net-savings';
  const kinds = [];
  if (/\b(?:net savings|savings? rate|(?:how much|what(?:'s| is| was))\b.{0,35}\b(?:save|saved|saving|savings))\b/i.test(text)) kinds.push('net-savings');
  if (/\b(?:income|earn(?:ed|ings?)?|make|made)\b/i.test(text)) kinds.push('income');
  if (/\b(?:spend|spent|spending|expenses?)\b/i.test(text)) kinds.push('expenses');
  return kinds.length === 1 ? kinds[0] : null;
}

export function requestedMonthlyPeriod(question) {
  const text = String(question || '');
  const current = CURRENT_MONTH.test(text);
  const previous = PREVIOUS_MONTH.test(text);
  if (current === previous) return null;
  return previous ? 'previous' : 'current';
}

export function isGeneralFinanceEducationQuestion(question) {
  const text = String(question || '').trim();
  const educationalOpening = /^(?:what is|what are|define|explain|how does .+ work|what(?:'s| is) the difference between)\b/i.test(text);
  const personalOrDataSpecific = /\b(?:i|me|my|mine|we|our|you|your|spend|spent|expense|income|earn(?:ed|ings?)?|goal|this month|last month|last year|this year|afford)\b/i.test(text);
  return educationalOpening && !personalOrDataSpecific;
}

export function unsupportedPersonalDataRequest(question) {
  const text = String(question || '');
  const transactionDetailRequest = /\b(?:transactions?|merchants?|recurring|subscriptions?)\b/i.test(text)
    && /\b(?:my|mine|i|me|show|list|which|search|find)\b/i.test(text)
    || /\b(?:top|largest) expenses?\b/i.test(text);
  const unsupportedPeriodRequest = hasUnsupportedPeriod(text)
    && FINANCIAL_TOPIC.test(text);
  return transactionDetailRequest || unsupportedPeriodRequest;
}

function hasUnsupportedPeriod(text) {
  return /\b(?:last year|this year|year[- ]to[- ]date|past month|last week|past week|past \d+ months?|last \d+ months?|past \d+ weeks?|last \d+ weeks?|past \d+ days?|last \d+ days?)\b/i.test(text)
    || /\b(?:19|20)\d{2}\b/.test(text)
    || /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/.test(text)
    || new RegExp(`\\b(?:in|for|during|from|between|month of)\\s+(?:the\\s+)?${MONTH_NAME}\\b`, 'i').test(text)
    || new RegExp(`\\b${MONTH_NAME}\\s+(?:19|20)\\d{2}\\b`, 'i').test(text)
    || new RegExp(`\\b${MONTH_NAME}\\s+(?:spend|spent|spending|expenses?|income|earnings?|savings?)\\b`, 'i').test(text);
}
