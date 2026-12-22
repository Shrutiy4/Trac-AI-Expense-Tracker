const CURRENT_MONTH = /\b(?:this month|current month|so far this month)\b/i;
const PREVIOUS_MONTH = /\b(?:last month|previous month)\b/i;
import { validateFinancialToolArguments } from './aiToolContracts.js';
import { expenseTarget, requiresClarification, resolveAssistantPeriod } from './aiExpenseQuery.js';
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
  if (/^\s*compare (?:my )?income (?:and|vs\.?|versus) (?:my )?expenses (?:this|last) month[?.!\s]*$/i.test(text)) return 'comparison';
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
  const consumption = consumptionRequest(text);
  if (consumption) return consumption;
  if (unsupportedPersonalDataRequest(text)) return null;
  const detail = expenseDetailRequest(text);
  if (detail) return detail;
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

/** Recognize bounded consumption questions before the general monthly intent. */
export function consumptionRequest(question) {
  const text = String(question || '').trim();
  if (!/\b(?:i|my|mine|me)\b/i.test(text)) return null;
  const normalizedPeriodText = text.replace(/\b(?:last|past|over(?: the last)?)\s+(?:3|6|three|six)\s+months?\b/gi, '');
  const pattern = /\b(?:small (?:purchases?|spend(?:ing)?|expenses?|payments?)|(?:recurring|repeated) (?:expenses?|payments?|charges?)|subscriptions?|spending (?:frequency|patterns?|trends?)|(?:top|biggest) merchants?|merchant concentration|categories (?:increased|grew)|category growth)\b/i;
  if (!pattern.test(text) || hasUnsupportedPeriod(normalizedPeriodText)) return null;
  if (/\b(?:last|past|over(?: the last)?)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months?\b/i.test(normalizedPeriodText)) return null;
  const months = text.match(/\b(?:last|past|over(?: the last)?)\s+(\d+|three|six)\s+months?\b/i);
  const count = months ? ({ three: 3, six: 6 }[months[1].toLowerCase()] || Number(months[1])) : null;
  if (count && ![3, 6].includes(count)) return null;
  const thresholdMatch = text.match(/(?:₹|\bINR\s*|\bUSD\s*|\$|\b(?:below|under|threshold(?: of)?)\s*)(\d+(?:\.\d{1,2})?)(?![\d.])/i);
  const threshold = thresholdMatch ? Number(thresholdMatch[1]) : undefined;
  const args = { period: count === 3 ? 'last_3_months' : count === 6 ? 'last_6_months' : /\bthis month\b/i.test(text) ? 'month_to_date' : 'last_6_months', ...(threshold !== undefined ? { threshold } : {}) };
  return validateFinancialToolSelection('get_consumption_insights', args) ? { name: 'get_consumption_insights', args } : null;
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
  if (!/^\s*(?:how much|what(?:'s| is| was| were))\b/i.test(text)) return null;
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
  if (requiresClarification(text)) return true;
  if (resolveAssistantPeriod(text)?.error) return true;
  if (consumptionRequest(text)) return false;
  if (/\b(?:buy|bought)\b/i.test(text) && resolveAssistantPeriod(text)) return true;
  if (/\b(?:between|through|until|from)\b/i.test(text) && /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|\d)\b/i.test(text)) return true;
  if (/\b(?:list|show|search|find|export)\b.{0,40}\b(?:my|all)\b.{0,40}\btransactions?\b/i.test(text)) return true;
  if (/\b(?:last|this|past|next) (?:year|\d+ (?:days?|weeks?|months?))\b/i.test(text)) return true;
  if (/\b(?:tomorrow|yesterday|today|this week|last week|previous week|\d{4}-\d{2}-\d{2})\b/i.test(text))
    return !/\b(?:spend|spent|spending|expenses?)\b/i.test(text);
  if (/\b(?:in|for|during)\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(text)
    && resolveAssistantPeriod(text)) return !/\b(?:spend|spent|spending|expenses?)\b/i.test(text);
  if (consumptionRequest(text)) return false;
  const transactionDetailRequest = /\b(?:show|list|which|search|find|reveal|export|dump|what|where)\b.{0,40}\b(?:my|mine)\b.{0,40}\b(?:transactions?|merchants?|recurring|subscriptions?)\b/i.test(text)
    || /\b(?:my|mine)\s+(?:transactions?|merchants?|recurring|subscriptions?)\b/i.test(text)
    || /\b(?:top|largest|biggest) expenses?\b/i.test(text) && !/\b(?:what|which|show|list|where|how|tell me)\b.{0,20}\b(?:top|largest|biggest) expenses?\b/i.test(text);
  const unsupportedPeriodRequest = hasUnsupportedPeriod(text)
    && FINANCIAL_TOPIC.test(text);
  return transactionDetailRequest || unsupportedPeriodRequest;
}

export function expenseDetailRequest(question, now = new Date(), timeZone = 'UTC') {
  const text = String(question || '').trim();
  if (!/\b(?:i|my|mine)\b/i.test(text) || !/\b(?:spend|spent|spending|expenses?)\b/i.test(text)
    || requiresClarification(text) || consumptionRequest(text)) return null;
  const period = resolveAssistantPeriod(text, now, timeZone);
  if (!period || period.error) return null;
  const target = expenseTarget(text);
  // Keep the established deterministic monthly summary path for unfiltered totals.
  if (!target && ['this month', 'last month'].includes(period.label)) return null;
  return { name: 'get_expense_details', args: { period, ...(target ? { target } : {}) } };
}

function hasUnsupportedPeriod(text) {
  return /\b(?:last year|this year|year[- ]to[- ]date|past month|last week|past week|past \d+ months?|last \d+ months?|past \d+ weeks?|last \d+ weeks?|past \d+ days?|last \d+ days?)\b/i.test(text)
    || /\b(?:19|20)\d{2}\b/.test(text)
    || /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/.test(text)
    || new RegExp(`\\b(?:in|for|during|from|between|month of)\\s+(?:the\\s+)?${MONTH_NAME}\\b`, 'i').test(text)
    || new RegExp(`\\b${MONTH_NAME}\\s+(?:19|20)\\d{2}\\b`, 'i').test(text)
    || new RegExp(`\\b${MONTH_NAME}\\s+(?:spend|spent|spending|expenses?|income|earnings?|savings?)\\b`, 'i').test(text);
}
