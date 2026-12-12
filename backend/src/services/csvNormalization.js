function validGroupedInteger(value, separator) {
  const escaped = separator === '.' ? '\\.' : ',';
  return new RegExp(`^(?:\\d+|\\d{1,3}(?:${escaped}\\d{3})+|\\d{1,2}(?:${escaped}\\d{2})+${escaped}\\d{3})$`).test(value);
}

export function parseCsvAmount(value, format = 'AUTO') {
  let text = String(value ?? '').trim();
  if (!text) return null;
  const parenthesized = /^\(.*\)$/.test(text);
  const hasCreditDebitMarker = /\b(?:CR|DR)\b/i.test(text);
  text = text.replace(/\b(?:INR|USD|EUR|GBP|CR|DR)\b/gi, '').replace(/[₹$€£\s()]/g, '');
  let negative = parenthesized;
  if (text.endsWith('-')) { negative = true; text = text.slice(0, -1); }
  if (text.startsWith('-') || text.startsWith('+')) {
    if (text.startsWith('-')) negative = true;
    text = text.slice(1);
  }
  if (/^[.,]\d/.test(text)) text = `0${text}`;
  if (!/^\d+(?:[.,]\d+)*$/.test(text) || !['AUTO', 'DECIMAL_DOT', 'DECIMAL_COMMA'].includes(format)) return null;

  const comma = text.lastIndexOf(',');
  const dot = text.lastIndexOf('.');
  let normalized = text;
  if (comma >= 0 && dot >= 0) {
    const decimalSeparator = comma > dot ? ',' : '.';
    const groupingSeparator = decimalSeparator === ',' ? '.' : ',';
    if (format === 'DECIMAL_DOT' && decimalSeparator !== '.') return null;
    if (format === 'DECIMAL_COMMA' && decimalSeparator !== ',') return null;
    const pieces = text.split(decimalSeparator);
    if (pieces.length !== 2 || !/^\d{1,3}$/.test(pieces[1])) return null;
    if (!validGroupedInteger(pieces[0], groupingSeparator)) return null;
    normalized = `${pieces[0].replaceAll(groupingSeparator, '')}.${pieces[1]}`;
  } else if (comma >= 0 || dot >= 0) {
    const separator = comma >= 0 ? ',' : '.';
    const count = [...text].filter((character) => character === separator).length;
    const decimalSelected = format === 'AUTO' || (format === 'DECIMAL_DOT' && separator === '.') || (format === 'DECIMAL_COMMA' && separator === ',');
    if (count > 1) {
      if (!validGroupedInteger(text, separator) || (decimalSelected && format !== 'AUTO')) return null;
      normalized = text.replaceAll(separator, '');
    } else {
      const [integer, fraction] = text.split(separator);
      const validDecimal = decimalSelected && /^\d{1,3}$/.test(fraction) && /^\d+$/.test(integer);
      const validGrouping = !decimalSelected && validGroupedInteger(text, separator);
      if (format === 'AUTO' && hasCreditDebitMarker && validGroupedInteger(text, separator) && fraction?.length === 3) normalized = text.replace(separator, '');
      else if (format === 'AUTO' && validGroupedInteger(text, separator) && fraction?.length === 3) return null;
      else if (validDecimal) normalized = `${integer}.${fraction}`;
      else if (validGrouping) normalized = text.replace(separator, '');
      else return null;
    }
  }
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const unsignedAmount = Number(normalized);
  const amount = negative ? -unsignedAmount : unsignedAmount;
  if (!Number.isFinite(amount)) return null;
  return amount;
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
