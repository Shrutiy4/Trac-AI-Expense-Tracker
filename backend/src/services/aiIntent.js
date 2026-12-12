const CURRENT_MONTH = /\b(?:this month|current month|so far this month)\b/i;
const PREVIOUS_MONTH = /\b(?:last month|previous month)\b/i;
import { validateFinancialToolArguments } from './aiToolContracts.js';
const MONTH_NAME = '(?:january|february|march|april|may|june|july|august|september|october|november|december)';
const FINANCIAL_TOPIC = /\b(?:spend|spent|spending|expense|expenses|income|earn(?:ed|ings?)?|savings?|financial|money|cash flow|net|transactions?|purchases?|buy|bought|paid|payments?|merchants?|budget|goal)\b/i;

export function validateFinancialToolSelection(name, args) {
  return validateFinancialToolArguments(name, args);
}

export function deterministicQuestionKind(question) {
  const text = String(question || '');
  if (!requestedMonthlyPeriod(text) || hasUnsupportedPeriod(text)) return null;
  if (/\b(?:top|largest|biggest) expenses?\b/i.test(text)) return null;
  if (/\b(?:spend|spent|spending|expenses?)\b.{0,50}\bon\s+[\p{L}\p{N}_-]+/iu.test(text)) return null;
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

export function deterministicTopExpensesRequest(question) {
  const text = String(question || '');
  if (!/\b(?:top|largest|biggest) expenses?\b/i.test(text)) return null;
  if (requestedMonthlyPeriod(text) !== 'current' || hasUnsupportedPeriod(text)) return null;
  return { period: 'current' };
}

/**
 * Maps supported personal-finance questions to a small allowlist of backend
 * facts. The model is deliberately not asked to choose tools or query data.
 */
export function selectFinancialTool(question) {
  const text = String(question || '').trim();
  if (!text || hasUnsupportedPeriod(text)) return null;
  const topExpenses = deterministicTopExpensesRequest(text);
  if (topExpenses) return { name: 'get_top_expenses', args: {} };

  const category = deterministicCategoryRequest(text);
  if (category) return { name: 'get_category_spending', args: { category: category.category } };

  if (/\b(?:overspend|overspending|by category|category spending|where (?:did|do) i spend)\b/i.test(text)) {
    return { name: 'get_category_spending', args: {} };
  }

  if (/\b(?:goal|afford|reach|save for|saving for)\b/i.test(text)) {
    const horizon = text.match(/\b(?:in|within|over)\s+(\d{1,2})\s+months?\b/i)
      || text.match(/\b(?:in|within|over)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months?\b/i);
    const monthWords = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
    const horizonMonths = horizon ? Number(horizon[1]) || monthWords[horizon[1].toLowerCase()] : undefined;
    const namedGoal = text.match(/\b(?:my|the)\s+([\p{L}\p{N} -]{1,60}?)\s+goal\b/iu)?.[1]?.trim();
    const args = {
      ...(namedGoal ? { goalTitle: namedGoal } : {}),
      ...(horizonMonths >= 1 && horizonMonths <= 60 ? { horizonMonths } : {}),
    };
    return validateFinancialToolSelection('get_goal_progress', args)
      ? { name: 'get_goal_progress', args }
      : { name: 'get_goal_progress', args: {} };
  }

  if (/\b(?:overspend|spending|spend|expenses?|income|earn|earned|savings?|saving|cash flow|net|money|finances?)\b/i.test(text)
    && /\b(?:i|me|my|mine|we|our|where|why|how|what|am)\b/i.test(text)) {
    return { name: 'get_monthly_summary', args: {} };
  }
  return null;
}

export function requestedMonthlyPeriod(question) {
  const text = String(question || '');
  const current = CURRENT_MONTH.test(text);
  const previous = PREVIOUS_MONTH.test(text);
  if (current === previous) return null;
  return previous ? 'previous' : 'current';
}

export function deterministicCategoryRequest(question) {
  const text = String(question || '').trim();
  const period = requestedMonthlyPeriod(text);
  if (!period || hasUnsupportedPeriod(text) || !/\b(?:i|my|mine)\b/i.test(text)) return null;
  if (!/^\s*(?:how much|what(?:'s| is| was))\b/i.test(text)) return null;
  const match = text.match(/\b(?:spend|spent|spending|expenses?)\b.{0,50}?\bon\s+(.+?)\s+(?:so far this|this|current|last|previous)\s+month\b/i);
  if (!match) return null;
  const category = match[1].trim().replace(/[?.!,;:]+$/, '').trim();
  if (!category || category.length > 50) return null;
  return { category, period };
}

export function isGeneralFinanceEducationQuestion(question) {
  const text = String(question || '').trim();
  const educationalOpening = /^(?:what is|what are|define|explain|how does .+ work|what(?:'s| is) the difference between)\b/i.test(text);
  const personalOrDataSpecific = /\b(?:i|me|my|mine|we|our|you|your|spend|spent|expense|income|earn(?:ed|ings?)?|goal|this month|last month|last year|this year|afford)\b/i.test(text);
  return educationalOpening && !personalOrDataSpecific;
}

export function unsupportedPersonalDataRequest(question) {
  const text = String(question || '');
  const transactionDetailRequest = /\b(?:show|list|which|search|find|reveal|export|dump|what|where)\b.{0,40}\b(?:my|mine)\b.{0,40}\b(?:transactions?|merchants?|recurring|subscriptions?)\b/i.test(text)
    || /\b(?:my|mine)\s+(?:transactions?|merchants?|recurring|subscriptions?)\b/i.test(text)
    || /\b(?:top|largest|biggest) expenses?\b/i.test(text) && !/\b(?:what|which|show|list|where|how|tell me)\b.{0,20}\b(?:top|largest|biggest) expenses?\b/i.test(text);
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
