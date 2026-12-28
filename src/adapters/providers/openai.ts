// OpenAI via the Chat Completions REST endpoint, asking for a JSON object response.
import type { OpenAiConfig } from '../../config/env.js';
import { postJson, type HttpProviderOptions } from './http.js';
import { ProviderError, type CompletionRequest, type LlmProvider } from './provider.js';

export const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';

export function openAiProvider(config: OpenAiConfig, options: Omit<HttpProviderOptions, 'timeoutMs'> = {}): LlmProvider {
  return {
    id: 'openai',
    async complete(req: CompletionRequest, signal?: AbortSignal) {
      const body = {
        model: config.ACP_OPENAI_MODEL,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.prompt },
        ],
        max_completion_tokens: Math.min(req.maxTokens, config.ACP_MAX_TOKENS),
        response_format: { type: 'json_object' },
      };
      const json = (await postJson('openai', OPENAI_URL, { authorization: `Bearer ${config.OPENAI_API_KEY}` }, body, { ...options, timeoutMs: config.ACP_TIMEOUT_MS }, signal)) as {
        choices?: { message?: { content?: unknown; refusal?: unknown }; finish_reason?: string }[];
      };
      const choice = json.choices?.[0];
      const text = choice?.message?.content;
      if (typeof text !== 'string' || !text) {
        const why = typeof choice?.message?.refusal === 'string' ? 'the model refused' : choice?.finish_reason ? `finish_reason ${choice.finish_reason}` : 'empty response';
        throw new ProviderError(`openai: no text in the response (${why})`);
      }
      return text;
    },
  };
}
