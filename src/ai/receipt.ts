/*
  Reading a receipt photo with AI (optional). The photo is sent to your AI provider
  only when you choose "Read with AI" for that receipt. The answer is checked by
  domain/receiptText.ts cleanGuess(), and you review it before saving.
*/
const CATEGORIES = ['fuel', 'parking', 'tolls', 'parts', 'repair', 'service', 'tyres', 'oil', 'brakes', 'mot', 'insurance', 'tax', 'other'];

export const RECEIPT_SYSTEM =
  'You read UK receipts for a vehicle expenses app. Copy what the receipt shows; never guess or invent a value. ' +
  'Use an empty string, or 0 for the total, when something is not visible. Never include card numbers or personal details.';

export const RECEIPT_PROMPT =
  'Read this receipt. merchant: the shop, garage or car park name. date: the purchase date as YYYY-MM-DD (UK receipts are day first). ' +
  'total: the final amount paid in pounds, including VAT (not the subtotal or VAT line). category: the best fit for what was bought. ' +
  'description: a few words on what was bought, e.g. "40.1 L diesel" or "Front brake pads".';

export const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    merchant: { type: 'string' },
    date: { type: 'string' },
    total: { type: 'number' },
    category: { type: 'string', enum: CATEGORIES },
    description: { type: 'string' },
  },
  required: ['merchant', 'date', 'total', 'category', 'description'],
  additionalProperties: false,
} as const;

/** What a provider needs to read one image and answer in JSON. */
export interface ImageRequest {
  model: string;
  system: string;
  prompt: string;
  /** JPEG, base64 without the data: prefix. */
  imageBase64: string;
  schema: Record<string, unknown>;
  signal?: AbortSignal;
}
