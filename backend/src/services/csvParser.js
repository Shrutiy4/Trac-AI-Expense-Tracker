import { createReadStream } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

const MAX_COLUMNS = 200;
const MAX_FIELD_CHARACTERS = 16_384;

export class CsvParseError extends Error {
  constructor(message, rowNumber) {
    super(message);
    this.name = 'CsvParseError';
    this.rowNumber = rowNumber;
  }
}

export async function* parseCsvRows(filePath, { maxColumns = MAX_COLUMNS, maxFieldCharacters = MAX_FIELD_CHARACTERS } = {}) {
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
        if (character === ' ' || character === '\t') continue;
        if (character !== ',' && character !== '\r' && character !== '\n') {
          throw new CsvParseError('Unexpected character after a quoted field.', rowNumber);
        }
        afterQuote = false;
      }

      if (character === '"') {
        if (field.length !== 0) throw new CsvParseError('Quote inside an unquoted field.', rowNumber);
        inQuotes = true;
      } else if (character === ',') {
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

export async function previewCsv(filePath, sampleLimit = 6) {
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
    if (sample.length < sampleLimit) sample.push(row);
  }
  if (!headers) throw new CsvParseError('The uploaded file is empty.', 1);
  return { headers, rowCount, sample };
}
