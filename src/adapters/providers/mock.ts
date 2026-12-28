// Offline provider: returns canned replies by brief id. The samples include the two failure
// modes that broke the June caption writer: a reply wrapped in a code fence, and one with prose
// before the JSON.
import type { CompletionRequest, LlmProvider } from './provider.js';
import { ProviderError } from './provider.js';

export function mockProvider(replies: Readonly<Record<string, unknown>>): LlmProvider {
  return {
    id: 'mock',
    async complete(req: CompletionRequest) {
      const reply = Object.hasOwn(replies, req.id) ? replies[req.id] : undefined;
      if (typeof reply !== 'string') throw new ProviderError(`mock provider has no reply for brief "${req.id}"`);
      return reply;
    },
  };
}
