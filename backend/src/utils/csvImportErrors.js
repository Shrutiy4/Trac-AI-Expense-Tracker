import { CsvParseError } from '../services/csvParser.js';

export class CsvImportInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CsvImportInputError';
  }
}

export function csvImportFailureMessage(error, retryScheduled = false) {
  if (retryScheduled) return 'A temporary database issue interrupted this import; another attempt is scheduled.';
  if (error instanceof CsvImportInputError || error instanceof CsvParseError) return error.message.slice(0, 300);
  return 'Import could not be completed because a required data dependency failed.';
}
