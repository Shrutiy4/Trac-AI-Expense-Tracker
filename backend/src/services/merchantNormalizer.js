const KNOWN_MERCHANTS = [
  { canonicalName: 'Swiggy', aliases: ['SWIGGY', 'SWIGGY INSTAMART', 'SWIGGY LTD'] },
  { canonicalName: 'Zomato', aliases: ['ZOMATO', 'ZOMATO LIMITED'] },
  { canonicalName: 'Amazon', aliases: ['AMAZON', 'AMZN', 'AMAZON PAY', 'AMZN MKTP'] },
  { canonicalName: 'Uber', aliases: ['UBER', 'UBER TRIP', 'UBER INDIA'] },
  { canonicalName: 'Ola', aliases: ['OLA', 'OLACABS'] },
  { canonicalName: 'Flipkart', aliases: ['FLIPKART', 'FLIPKART INTERNET'] },
  { canonicalName: 'BigBasket', aliases: ['BIGBASKET', 'BBNOW'] },
  { canonicalName: 'Blinkit', aliases: ['BLINKIT', 'GROFERS'] },
  { canonicalName: 'Netflix', aliases: ['NETFLIX'] },
  { canonicalName: 'Spotify', aliases: ['SPOTIFY'] },
  { canonicalName: 'Myntra', aliases: ['MYNTRA'] },
  { canonicalName: 'Google', aliases: ['GOOGLE PLAY', 'GOOGLE'] },
  { canonicalName: 'Apple', aliases: ['APPLE.COM/BILL', 'APPLE'] },
];

const TRANSACTION_PREFIX = /^(?:(?:UPI|IMPS|NEFT|RTGS|POS|CARD|DEBIT CARD|CREDIT CARD|PURCHASE|PAYMENT|PAID TO|TRANSFER TO)[\s*:/_-]+)+/i;
const IDENTIFIER_PATTERNS = [
  /\b(?:ORDER|ORD|TXN|TRANSACTION|REF|REFERENCE|UPI REF|RRN|AUTH)\s*[:#_-]*\s*[A-Z0-9-]{3,}\b/gi,
  /\b\d{6,}\b/g,
];

function cleanedDescription(value) {
  let text = String(value ?? '').normalize('NFKC').toUpperCase().trim();
  for (const pattern of IDENTIFIER_PATTERNS) text = text.replace(pattern, ' ');
  text = text.replace(TRANSACTION_PREFIX, ' ');
  return text
    .replace(/\b(?:LTD|LIMITED|PRIVATE|PVT|INDIA|ONLINE|PAYMENT|PAYMENTS|COM|WWW)\b/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMerchant(rawDescription) {
  const normalizedText = cleanedDescription(rawDescription);
  if (!normalizedText) return { canonicalName: '', normalizedKey: '' };

  const merchant = KNOWN_MERCHANTS
    .flatMap((entry) => entry.aliases.map((alias) => ({ ...entry, alias: alias.toUpperCase() })))
    .sort((a, b) => b.alias.length - a.alias.length)
    .find(({ alias }) => new RegExp(`(?:^| )${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`).test(normalizedText));

  const canonicalName = merchant?.canonicalName || normalizedText
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
  const normalizedKey = canonicalName.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return { canonicalName, normalizedKey };
}
