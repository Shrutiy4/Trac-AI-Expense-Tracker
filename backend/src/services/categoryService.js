import Category from '../models/Category.js';
import Expense from '../models/Expense.js';
import Income from '../models/Income.js';
import { DEFAULT_CATEGORIES, categoryKey } from '../utils/categoryNormalization.js';

export { DEFAULT_CATEGORIES, categoryKey };

export async function listCategoryNames(userId) {
  const [custom, expenseUsed, incomeUsed] = await Promise.all([
    Category.find({ createdBy: userId }).select('name').lean(),
    Expense.distinct('category', { user: userId, category: { $type: 'string', $ne: '' } }),
    Income.distinct('category', { user: userId, category: { $type: 'string', $ne: '' } }),
  ]);
  const byKey = new Map();
  for (const value of [...DEFAULT_CATEGORIES, ...custom.map((item) => item.name), ...expenseUsed, ...incomeUsed]) {
    const key = categoryKey(value);
    if (key && !byKey.has(key)) byKey.set(key, String(value).trim());
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

export async function isCategoryAvailable(userId, name) {
  if (!String(name || '').trim()) return true;
  const key = categoryKey(name);
  if (DEFAULT_CATEGORIES.some((item) => categoryKey(item) === key)) return true;
  const [custom, expenseUsed, incomeUsed] = await Promise.all([
    Category.exists({ createdBy: userId, nameKey: key }),
    Expense.distinct('category', { user: userId, category: { $type: 'string', $ne: '' } }),
    Income.distinct('category', { user: userId, category: { $type: 'string', $ne: '' } }),
  ]);
  return Boolean(custom || [...expenseUsed, ...incomeUsed].some((item) => categoryKey(item) === key));
}

export async function canonicalCategoryName(userId, name) {
  if (!String(name || '').trim()) return '';
  const key = categoryKey(name);
  return (await listCategoryNames(userId)).find((candidate) => categoryKey(candidate) === key) || null;
}

export async function validateCategorySet(userId, names) {
  const requested = [...new Set(names.map(categoryKey).filter(Boolean))];
  const available = new Set((await listCategoryNames(userId)).map(categoryKey));
  return requested.filter((key) => !available.has(key));
}
