export function parseCsvAmount(value) {
  let text = String(value ?? '').trim();
  if (!text) return null;
  const parenthesized = /^\(.*\)$/.test(text);
  text = text.replace(/\b(?:INR|USD|EUR|GBP|CR|DR)\b/gi, '').replace(/[₹$€£,\s]/g, '').replace(/[()]/g, '');
  if (text.endsWith('-')) text = `-${text.slice(0, -1)}`;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const amount = Number(text);
  if (!Number.isFinite(amount)) return null;
  return parenthesized ? -Math.abs(amount) : amount;
}

export function parseCsvDate(value, format = 'DMY') {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const timestamp = new Date(text);
    return Number.isNaN(timestamp.getTime()) ? null : timestamp;
  }
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (iso) {
    const [, year, month, day, hour = '0', minute = '0', second = '0'] = iso;
    return makeUtcDate(Number(year), Number(month), Number(day), Number(hour), Number(minute), Number(second));
  }
  const localized = text.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!localized) {
    const namedMonth = text.match(/^(\d{1,2})[-\s]([A-Za-z]{3,9})[-,\s]+(\d{2,4})$/);
    const monthFirst = text.match(/^([A-Za-z]{3,9})[-\s]+(\d{1,2})[,]?[-\s]+(\d{2,4})$/);
    const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const match = namedMonth || monthFirst;
    if (!match) return null;
    const monthName = namedMonth ? match[2] : match[1];
    const month = monthNames.findIndex((name) => name === monthName.slice(0, 3).toLowerCase()) + 1;
    const day = Number(namedMonth ? match[1] : match[2]);
    let year = Number(namedMonth ? match[3] : match[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    return month ? makeUtcDate(year, month, day, 0, 0, 0) : null;
  }
  let [, first, second, third, hour = '0', minute = '0', secs = '0'] = localized;
  let year;
  let day;
  let month;
  if (format === 'YMD' || first.length === 4) {
    year = first;
    month = second;
    day = third;
  } else {
    day = Number(first);
    month = Number(second);
    year = third;
    if (format === 'MDY' || (format === 'AUTO' && day <= 12 && month > 12)) {
      day = Number(second);
      month = Number(first);
    }
  }
  let numericYear = Number(year);
  if (numericYear < 100) numericYear += numericYear >= 70 ? 1900 : 2000;
  return makeUtcDate(numericYear, Number(month), Number(day), Number(hour), Number(minute), Number(secs));
}

function makeUtcDate(year, month, day, hour, minute, second) {
  if (hour > 23 || minute > 59 || second > 59) return null;
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}
