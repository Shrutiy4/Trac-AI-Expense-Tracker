export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'CNY', 'SGD', 'NZD', 'ZAR', 'SEK', 'NOK', 'BRL', 'RUB', 'MXN', 'HKD', 'KRW', 'TRY', 'THB', 'IDR', 'MYR', 'PHP', 'VND', 'PLN', 'DKK', 'HUF', 'CZK', 'AED', 'SAR', 'EGP', 'NGN', 'PKR', 'BDT', 'LKR', 'KWD', 'QAR', 'MAD'];

export function supportedCurrencyOrFallback(value, fallback = 'INR') {
  const code = String(value || '').trim().toUpperCase();
  if (SUPPORTED_CURRENCIES.includes(code)) return code;
  const fallbackCode = String(fallback || '').trim().toUpperCase();
  return SUPPORTED_CURRENCIES.includes(fallbackCode) ? fallbackCode : 'INR';
}
