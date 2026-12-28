// Google Gemini via the generateContent REST endpoint. The key goes in the x-goog-api-key header,
// never in the URL. Note: on Google's free tier, inputs may be reviewed by people and used to
// improve their products. Don't send anything you wouldn't publish.

import type { GeminiConfig } from '../../config/env.js';
import { postJson, type HttpProviderOptions } from './http.js';
import { ProviderError, type CompletionRequest, type LlmProvider } from './provider.js';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export function geminiProvider(config: GeminiConfig, options: Omit<HttpProviderOptions, 'timeoutMs'> = {}): LlmProvider {
  const url = `${GEMINI_BASE_URL}/models/${encodeURIComponent(config.ACP_GEMINI_MODEL)}:generateContent`;
  return {
    id: 'gemini',
    async complete(req: CompletionRequest, signal?: AbortSignal) {
      const body = {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
        generationConfig: { maxOutputTokens: Math.min(req.maxTokens, config.ACP_MAX_TOKENS), responseMimeType: 'application/json' },
      };
      const json = (await postJson('gemini', url, { 'x-goog-api-key': config.GEMINI_API_KEY }, body, { ...options, timeoutMs: config.ACP_TIMEOUT_MS }, signal)) as {
        candidates?: { content?: { parts?: { text?: unknown }[] }; finishReason?: string }[];
      };
      const candidate = json.candidates?.[0];
      const text = candidate?.content?.parts?.map((p) => (typeof p.text === 'string' ? p.text : '')).join('');
      if (!text) throw new ProviderError(`gemini: no text in the response${candidate?.finishReason ? ` (finishReason ${candidate.finishReason})` : ''}`);
      return text;
    },
  };
}
