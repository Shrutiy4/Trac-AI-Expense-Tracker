const NUMBER_WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
  'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth',
  'twentieth', 'thirtieth', 'fortieth', 'fiftieth', 'sixtieth', 'seventieth', 'eightieth', 'ninetieth',
  'couple', 'pair', 'few', 'several', 'dozen', 'hundred', 'thousand', 'million', 'billion',
  'hundredth', 'thousandth', 'millionth', 'billionth', 'twice', 'double', 'triple', 'half', 'quarter',
].join('|');

const NUMERIC_CLAIM = new RegExp(`(?:\\p{N}[\\p{N},.]*\\s*%?|\\b(?:${NUMBER_WORDS})s?\\b)`, 'iu');

export function hasNumericClaim(text) {
  return NUMERIC_CLAIM.test(String(text || ''));
}

export function verifiedFactsFallback() {
  return 'I could not verify the figures in the AI explanation. Use the backend-calculated figures below; the AI did not change them.';
}
