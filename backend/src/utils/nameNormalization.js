export function normalizedNameKey(value) {
  return String(value || '').normalize('NFKC').trim().toLocaleLowerCase('en');
}
