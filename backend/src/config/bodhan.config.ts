import { registerAs } from '@nestjs/config';

/**
 * Normalises `BODHAN_BASE_URL` into the OpenAI-compatible chat completions URL,
 * regardless of whether the user configured:
 *   - https://api.bodhan.ai
 *   - https://api.bodhan.ai/v1
 *   - https://api.bodhan.ai/v1/chat
 *   - https://api.bodhan.ai/v1/chat/completions
 */
export function resolveBodhanCompletionsUrl(rawBaseUrl: string): string {
  const cleaned = (rawBaseUrl || 'https://api.bodhan.ai')
    .trim()
    .replace(/\/+$/, '');
  if (cleaned.endsWith('/v1/chat/completions')) return cleaned;
  if (cleaned.endsWith('/v1/chat')) return `${cleaned}/completions`;
  if (cleaned.endsWith('/v1')) return `${cleaned}/chat/completions`;
  return `${cleaned}/v1/chat/completions`;
}

export const bodhanConfig = registerAs('bodhan', () => {
  const baseUrl = (process.env.BODHAN_BASE_URL || 'https://api.bodhan.ai')
    .trim()
    .replace(/\/+$/, '');
  return {
    apiKey: (process.env.BODHAN_API_KEY || '').trim(),
    baseUrl,
    completionsUrl: resolveBodhanCompletionsUrl(baseUrl),
    model: (
      process.env.BODHAN_OCR_MODEL ||
      process.env.BODHAN_MODEL ||
      'indic-ocr'
    ).trim(),
    timeoutMs:
      parseInt((process.env.BODHAN_OCR_TIMEOUT_MS || '30000').trim(), 10) ||
      30000,
  };
});
