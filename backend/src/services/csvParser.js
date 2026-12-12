import { createReadStream } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

const MAX_COLUMNS = 200;
const MAX_FIELD_CHARACTERS = 16_384;
export const MAX_CSV_DATA_ROWS = 50_000;
const DELIMITER_CANDIDATES = [',', ';', '\t'];

async function detectCsvDelimiter(filePath) {
  const input = createReadStream(filePath, { highWaterMark: 64 * 1024 });
  const decoder = new StringDecoder('utf8');
  let sample = '';
  try {
    for await (const chunk of input) {
      sample += decoder.write(chunk);
      if (sample.length >= 64 * 1024) break;
    }
    sample += decoder.end();
  } finally {
    input.destroy();
  }

  if (sample.charCodeAt(0) === 0xFEFF) sample = sample.slice(1);
  const counts = new Map(DELIMITER_CANDIDATES.map((delimiter) => [delimiter, 0]));
  let inQuotes = false;
  for (let index = 0; index < sample.length; index += 1) {
    const character = sample[index];
    if (character === '"') {
      if (inQuotes && sample[index + 1] === '"') index += 1;
      else inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (character === '\r' || character === '\n')) break;
    if (!inQuotes && counts.has(character)) counts.set(character, counts.get(character) + 1);
  }

  return DELIMITER_CANDIDATES.reduce((selected, candidate) => counts.get(candidate) > counts.get(selected) ? candidate : selected, ',');
}

export class CsvParseError extends Error {
  constructor(message, rowNumber, code = 'INVALID_CSV') {
    super(message);
    this.name = 'CsvParseError';
    this.rowNumber = rowNumber;
    this.code = code;
  }
}

export async function* parseCsvRows(filePath, { maxColumns = MAX_COLUMNS, maxFieldCharacters = MAX_FIELD_CHARACTERS, delimiter } = {}) {
  const activeDelimiter = DELIMITER_CANDIDATES.includes(delimiter) ? delimiter : await detectCsvDelimiter(filePath);
  const input = createReadStream(filePath, { highWaterMark: 64 * 1024 });
  const decoder = new StringDecoder('utf8');
  let fields = [];
  let field = '';
  let inQuotes = false;
  let quotePending = false;
  let afterQuote = false;
  let skipLf = false;
  let firstCharacter = true;
  let rowNumber = 1;

  const append = (value) => {
    if (field.length + value.length > maxFieldCharacters) throw new CsvParseError(`A CSV field exceeds the ${maxFieldCharacters.toLocaleString()} character limit.`, rowNumber);
    field += value;
  };
  const finishField = () => {
    if (fields.length >= maxColumns) throw new CsvParseError(`A CSV row exceeds the ${maxColumns} column limit.`, rowNumber);
    fields.push(field);
    field = '';
  };

  const consume = (text) => {
    const completed = [];
    for (const character of text) {
      if (character === '\0') throw new CsvParseError('File contains binary data, not CSV text.', rowNumber);
      if (firstCharacter) {
        firstCharacter = false;
        if (character === '\uFEFF') continue;
      }
      if (skipLf) {
        skipLf = false;
        if (character === '\n') continue;
      }

      if (inQuotes) {
        if (quotePending) {
          quotePending = false;
          if (character === '"') {
            append('"');
            continue;
          }
          inQuotes = false;
          afterQuote = true;
        } else if (character === '"') {
          quotePending = true;
          continue;
        } else {
          append(character);
          continue;
        }
      }

      if (afterQuote) {
        if (character === ' ' || (character === '\t' && activeDelimiter !== '\t')) continue;
        if (character !== activeDelimiter && character !== '\r' && character !== '\n') {
          throw new CsvParseError('Unexpected character after a quoted field.', rowNumber);
        }
        afterQuote = false;
      }

      if (character === '"') {
        if (field.length !== 0) throw new CsvParseError('Quote inside an unquoted field.', rowNumber);
        inQuotes = true;
      } else if (character === activeDelimiter) {
        finishField();
      } else if (character === '\r' || character === '\n') {
        finishField();
        if (character === '\r') skipLf = true;
        if (fields.some((value) => value !== '')) completed.push(fields);
        fields = [];
        rowNumber += 1;
      } else {
        append(character);
      }
    }
    return completed;
  };

  try {
    for await (const chunk of input) {
      for (const row of consume(decoder.write(chunk))) yield row;
    }
    for (const row of consume(decoder.end())) yield row;
    if (quotePending) {
      quotePending = false;
      inQuotes = false;
      afterQuote = true;
    }
    if (inQuotes) throw new CsvParseError('File ended before a quoted field was closed.', rowNumber);
    if (field.length > 0 || fields.length > 0) {
      finishField();
      if (fields.some((value) => value !== '')) yield fields;
    }
  } finally {
    input.destroy();
  }
}

export async function previewCsv(filePath, sampleLimit = 6, maxRows = MAX_CSV_DATA_ROWS) {
  let headers = null;
  let rowCount = 0;
  const sample = [];
  for await (const row of parseCsvRows(filePath)) {
    if (!headers) {
      headers = row.map((value) => value.trim());
      if (headers.length < 2 || headers.every((value) => !value)) throw new CsvParseError('CSV needs a header row with at least two named columns.', 1);
      continue;
    }
    rowCount += 1;
    if (rowCount > maxRows) {
      throw new CsvParseError(`CSV has more than ${maxRows.toLocaleString()} data rows. Split it into smaller files.`, rowCount + 1, 'ROW_LIMIT');
    }
    if (sample.length < sampleLimit) sample.push(row);
  }
  if (!headers) throw new CsvParseError('The uploaded file is empty.', 1);
  return { headers, rowCount, sample };
}
