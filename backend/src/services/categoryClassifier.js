const RULES = [
  ['Food', /\b(?:restaurant|cafe|coffee|food|swiggy|zomato|dining|takeaway)\b/i],
  ['Groceries', /\b(?:grocery|groceries|supermarket|hypermarket)\b/i],
  ['Transport', /\b(?:uber|ola|taxi|fuel|petrol|diesel|metro|railway|transport|parking|toll)\b/i],
  ['Healthcare', /\b(?:pharmacy|medical|hospital|clinic|healthcare|doctor)\b/i],
  ['Shopping', /\b(?:amazon|flipkart|retail|shopping|ecommerce)\b/i],
  ['Entertainment', /\b(?:movie|cinema|theatre|streaming|netflix|spotify|entertainment)\b/i],
  ['Utilities', /\b(?:electricity|water bill|internet|broadband|utility|mobile recharge)\b/i],
  ['Education', /\b(?:school|college|tuition|education|university|course fee)\b/i],
  ['Rent', /\b(?:rent|landlord|house lease)\b/i],
  ['EMI', /\b(?:emi|loan installment|loan repayment)\b/i],
];

/** Rule-based hint only: callers may preserve an explicit user/bank category. */
export function classifyTransactionCategory(...parts) {
  const description = parts.filter((part) => typeof part === 'string').join(' ').slice(0, 700);
  return RULES.find(([, pattern]) => pattern.test(description))?.[0] || 'Other';
}
