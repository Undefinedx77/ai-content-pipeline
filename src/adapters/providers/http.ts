// Shared plumbing for the cloud providers: a timeout, retries on 429 and 5xx with full-jitter
// backoff (honoring Retry-After), and errors that never include the key or the response body.

import { withRetry, type RetryOptions } from '../retry.js';
import { ProviderError, type FetchLike } from './provider.js';

export interface HttpProviderOptions {
  readonly fetch?: FetchLike;
  readonly timeoutMs: number;
  readonly retry?: Partial<Pick<RetryOptions, 'attempts' | 'baseMs' | 'maxMs' | 'sleep' | 'random'>>;
}

const RETRYABLE = (status: number) => status === 429 || status >= 500;

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined;
}

export async function postJson(
  name: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  options: HttpProviderOptions,
  signal?: AbortSignal,
): Promise<unknown> {
  const doFetch: FetchLike = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
  return withRetry(
    async () => {
      const timeout = AbortSignal.timeout(options.timeoutMs);
      const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
      let res: Awaited<ReturnType<FetchLike>>;
      try {
        res = await doFetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: combined });
      } catch {
        // The underlying error can carry request details, so it is not passed on.
        if (signal?.aborted) throw new ProviderError(`${name}: request cancelled`);
        throw new ProviderError(`${name}: ${timeout.aborted ? `no response within ${options.timeoutMs} ms` : 'network error'}`);
      }
      if (!res.ok) throw new ProviderError(`${name}: HTTP ${res.status}`, res.status, retryAfterMs(res.headers.get('retry-after')));
      try {
        return await res.json();
      } catch {
        throw new ProviderError(`${name}: response was not JSON`);
      }
    },
    {
      attempts: options.retry?.attempts ?? 3,
      baseMs: options.retry?.baseMs ?? 500,
      maxMs: options.retry?.maxMs ?? 8000,
      ...(options.retry?.sleep ? { sleep: options.retry.sleep } : {}),
      ...(options.retry?.random ? { random: options.retry.random } : {}),
      shouldRetry: (error) => {
        if (!(error instanceof ProviderError) || signal?.aborted) return false;
        if (error.status === undefined) return !error.message.endsWith('cancelled') && !error.message.endsWith('not JSON');
        if (!RETRYABLE(error.status)) return false;
        return error.retryAfterMs ?? true;
      },
    },
  );
}
