import axios from 'axios';
import FormData from 'form-data';
import { createReadStream } from 'node:fs';
import { supportedCurrencyOrFallback } from '../utils/currencies.js';
import { classifyTransactionCategory } from './categoryClassifier.js';

export class OcrProviderError extends Error {
  constructor(message, { retryable = false } = {}) { super(message); this.name = 'OcrProviderError'; this.retryable = retryable; }
}

export async function requestMindeePrediction(filePath, { client = axios, apiKey = process.env.MINDEE_API_KEY } = {}) {
  if (!apiKey) throw new OcrProviderError('OCR provider is not configured.');
  const form = new FormData();
  form.append('document', createReadStream(filePath));
  try {
    const response = await client.post('https://api.mindee.net/v1/products/mindee/expense_receipts/v5/predict', form, {
      headers: { Authorization: `Token ${apiKey}`, ...form.getHeaders() },
      timeout: 20000,
      maxBodyLength: 5 * 1024 * 1024,
      maxContentLength: 2 * 1024 * 1024,
    });
    return response.data?.document?.inference?.prediction;
  } catch (error) {
    const status = error.response?.status;
    const retryable = !status || status === 408 || status === 429 || status >= 500;
    throw new OcrProviderError('Receipt OCR provider request failed.', { retryable });
  }
}

export function normalizeReceiptPrediction(prediction, fallbackCurrency) {
  if (!prediction || typeof prediction !== 'object') throw new OcrProviderError('OCR provider returned no receipt fields.');
  const merchant = prediction.supplier_name?.value || '';
  const firstLineItem = Array.isArray(prediction.line_items) ? prediction.line_items.find((item) => item?.description?.trim())?.description : '';
  const title = String(firstLineItem || merchant || 'Receipt purchase').trim().slice(0, 120);
  const amount = Number(prediction.total_amount?.value);
  const parsedDate = prediction.date?.value ? new Date(prediction.date.value) : null;
  const date = parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate : null;
  const detectedCurrency = prediction.locale?.currency || fallbackCurrency;
  const currency = supportedCurrencyOrFallback(detectedCurrency, fallbackCurrency);
  return {
    title,
    amount: Number.isFinite(amount) && amount > 0 && amount <= 100_000_000 ? Math.round(amount * 100) / 100 : null,
    date,
    merchant: String(merchant).trim().slice(0, 120),
    category: classifyTransactionCategory(merchant, firstLineItem, prediction.document_type?.value || ''),
    currency,
  };
}
