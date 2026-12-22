import Expense from '../models/Expense.js';
import User from '../models/User.js';
import { calendarDateParts, zonedDateTimeToUtc } from '../utils/utcDateRanges.js';
import { DEFAULT_CATEGORIES } from '../utils/categoryNormalization.js';

const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const dateParts = (year, month, day) => {
  const d = new Date(Date.UTC(year, month - 1, day));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};
const shift = (p, days) => dateParts(p.year, p.month, p.day + days);
const iso = (p) => `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exact = (s) => ({ $regex: `^${escape(s)}$`, $options: 'i' });

/** Resolve supported calendar expressions in the account's time zone. Weeks start Sunday. */
export function resolveAssistantPeriod(text, now = new Date(), timeZone = 'UTC') {
  const p = calendarDateParts(now, timeZone);
  const matches = [];
  const add = (label, start, end) => matches.push({ label, start, end });
  if (/\btoday\b/i.test(text)) add('today', p, shift(p, 1));
  if (/\byesterday\b/i.test(text)) add('yesterday', shift(p, -1), p);
  if (/\b(?:this|current) week\b/i.test(text)) {
    const start = shift(p, -new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay());
    add('this week', start, shift(start, 7));
  }
  if (/\b(?:last|previous) week\b/i.test(text)) {
    const start = shift(p, -new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay());
    add('last week', shift(start, -7), start);
  }
  if (/\b(?:this|current) month\b/i.test(text)) add('this month', dateParts(p.year, p.month, 1), dateParts(p.year, p.month + 1, 1));
  if (/\b(?:last|previous) month\b/i.test(text)) add('last month', dateParts(p.year, p.month - 1, 1), dateParts(p.year, p.month, 1));
  for (const match of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    const [year, month, day] = match.slice(1).map(Number);
    const start = dateParts(year, month, day);
    if (start.year !== year || start.month !== month || start.day !== day) return { error: 'That calendar date is invalid.' };
    add(iso(start), start, shift(start, 1));
  }
  const named = text.match(new RegExp(`\\b(?:in|for|during|of)\\s+(${months.join('|')})(?:\\s+(\\d{4}))?\\b`, 'i'));
  if (named) {
    const month = months.indexOf(named[1].toLowerCase()) + 1;
    const year = named[2] ? Number(named[2]) : month > p.month ? p.year - 1 : p.year;
    add(`${year}-${String(month).padStart(2, '0')}`, dateParts(year, month, 1), dateParts(year, month + 1, 1));
  }
  if (matches.length > 1) return { error: 'Please ask about one date range at a time.' };
  if (!matches.length) return null;
  const { label, start, end } = matches[0];
  return { label, start: zonedDateTimeToUtc(start, timeZone).toISOString(),
    endExclusive: zonedDateTimeToUtc(end, timeZone).toISOString(), localStart: iso(start), localEndExclusive: iso(end), timeZone };
}

/** Extract explicit expense targets before the legacy category matcher can run. */
export function expenseTarget(text) {
  if (!/\b(?:spend|spent|spending|expenses?)\b/i.test(text)) return null;
  text = text.replace(/\b(?:on\s+\d{4}-\d{2}-\d{2}|in (?:january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+\d{4})?)\b/gi, '');
  const period = '(?:this|current|last|previous)\\s+(?:month|week)|today|yesterday|\\d{4}-\\d{2}-\\d{2}|(?:in|for|during)\\s+(?:' + months.join('|') + ')(?:\\s+\\d{4})?';
  const match = text.match(new RegExp(`\\b(on|at)\\s+(.+?)(?=\\s+(?:in (?:the )?category|category|${period})\\b|[?.!]*$)`, 'i'));
  if (!match) return null;
  const name = match[2].trim().replace(/[?.!]+$/, '');
  if (!name || name.length > 80) return null;
  const category = text.match(/\b(?:in (?:the )?category|category)\s+([\p{L}\p{N} _-]{1,50}?)(?=\s+(?:this|last|today|yesterday|current|previous|in|for)\b|[?.!]*$)/iu)?.[1]?.trim();
  return { name, explicitMerchant: match[1].toLowerCase() === 'at', ...(category ? { category } : {}) };
}

export async function getAssistantExpenseFacts(userId, period, target = null) {
  const user = await User.findById(userId).select('currency').lean();
  if (!user) throw new Error('Account unavailable.');
  const currency = user.currency || 'INR';
  const match = { user: userId, currency, date: { $gte: new Date(period.start), $lt: new Date(period.endExclusive) } };
  if (target) {
    // Resolve against recorded names in this period. Unknown names never imply zero.
    const [merchant, category] = await Promise.all([
      Expense.findOne({ ...match, merchant: exact(target.name) }).select('merchant').lean(),
      Expense.findOne({ ...match, category: exact(target.name) }).select('category').lean(),
    ]);
    const knownCategory = DEFAULT_CATEGORIES.find((name) => name.toLowerCase() === target.name.toLowerCase());
    if (target.explicitMerchant ? !merchant : (!merchant && !category && !knownCategory)) return { error: 'No matching recorded merchant or category was found for that period.' };
    if (!target.explicitMerchant && merchant && category) return { error: 'That name matches both a merchant and a category. Please specify which.' };
    if (target.explicitMerchant || merchant) match.merchant = exact(merchant.merchant);
    else match.category = exact(category?.category || knownCategory);
    if (target.category) match.category = exact(target.category);
  }
  const [totals = {}] = await Expense.aggregate([
    { $match: match }, { $group: { _id: null, amount: { $sum: '$amount' }, transactionCount: { $sum: 1 } } },
  ]);
  return { currency, period, ...(match.merchant ? { merchant: target.name } : {}),
    ...(match.category ? { category: target.category || target.name } : {}),
    amount: Math.round((totals.amount || 0) * 100) / 100, transactionCount: totals.transactionCount || 0 };
}

export function requiresClarification(text) {
  return /\b(?:tomorrow|next (?:week|month|year)|future|forecast|predict|safely spend|safe to spend|should (?:i|we) (?:spend|buy|save)|recommend|afford)\b/i.test(text)
    && !/\b(?:goal|goals)\b/i.test(text);
}
