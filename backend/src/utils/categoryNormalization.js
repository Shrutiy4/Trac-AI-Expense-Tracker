import { normalizedNameKey } from './nameNormalization.js';

export const DEFAULT_CATEGORIES = ['Food', 'Rent', 'Transport', 'Shopping', 'Entertainment', 'Utilities', 'Education', 'Healthcare', 'EMI', 'Other', 'Bills', 'Groceries', 'Medical', 'Subscriptions'];

export function categoryKey(value) {
  return normalizedNameKey(value);
}
