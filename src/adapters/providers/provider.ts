// The one interface every model provider implements. The core never imports a provider.

export interface CompletionRequest {
  /** The brief id. Used by the mock provider to pick a canned reply; cloud providers ignore it. */
  readonly id: string;
  readonly system: string;
  readonly prompt: string;
  readonly maxTokens: number;
}

export interface LlmProvider {
  readonly id: string;
  complete(req: CompletionRequest, signal?: AbortSignal): Promise<string>;
}

/** A provider call that failed. `status` is the HTTP status when there was one. Never carries the key or the response body. */
export class ProviderError extends Error {
  override readonly name = 'ProviderError';
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;
