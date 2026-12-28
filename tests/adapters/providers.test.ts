import { describe, expect, it } from 'vitest';
import { ConfigError, GeminiConfigSchema, loadEnv, OpenAiConfigSchema } from '../../src/config/env.js';
import { GEMINI_BASE_URL, geminiProvider } from '../../src/adapters/providers/gemini.js';
import { mockProvider } from '../../src/adapters/providers/mock.js';
import { OPENAI_URL, openAiProvider } from '../../src/adapters/providers/openai.js';
import { ProviderError, type FetchLike } from '../../src/adapters/providers/provider.js';
import { FAKE_KEY } from '../helpers.js';

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | Error;
interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}
/** A fetch stub that plays back `replies` in order and records every call. No network. */
function stubFetch(replies: Reply[]) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) as Record<string, unknown> });
    const r = replies.shift();
    if (!r) throw new Error('no more stubbed replies');
    if (r instanceof Error) throw r;
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: (n: string) => r.headers?.[n.toLowerCase()] ?? null },
      json: async () => {
        if (r.body === undefined) throw new SyntaxError('not json');
        return r.body;
      },
    };
  };
  return { fetch, calls };
}
const sleeps: number[] = [];
const retry = { sleep: async (ms: number) => void sleeps.push(ms), random: () => 0.5 };
const req = { id: 'b1', system: 'SYS', prompt: 'USER', maxTokens: 900 };
const geminiCfg = loadEnv(GeminiConfigSchema, { GEMINI_API_KEY: FAKE_KEY, ACP_GEMINI_MODEL: 'gemini-test-model' });
const openaiCfg = loadEnv(OpenAiConfigSchema, { OPENAI_API_KEY: FAKE_KEY, ACP_OPENAI_MODEL: 'gpt-test-model' });
const geminiOk = (text: string) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] } });
const openaiOk = (text: string) => ({ status: 200, body: { choices: [{ message: { content: text }, finish_reason: 'stop' }] } });

describe('config', () => {
  it('names a missing or malformed variable, never its value', () => {
    expect(() => loadEnv(GeminiConfigSchema, {})).toThrow(ConfigError);
    try {
      loadEnv(OpenAiConfigSchema, { OPENAI_API_KEY: 'short secret', ACP_OPENAI_MODEL: 'bad model!' });
    } catch (error) {
      const msg = (error as ConfigError).message;
      expect(msg).toContain('OPENAI_API_KEY');
      expect(msg).toContain('ACP_OPENAI_MODEL');
      expect(msg).not.toContain('short secret');
    }
  });
  it('fills timeout and token defaults, and treats empty strings as unset', () => {
    expect(loadEnv(GeminiConfigSchema, { GEMINI_API_KEY: FAKE_KEY, ACP_GEMINI_MODEL: 'm', ACP_TIMEOUT_MS: '' })).toMatchObject({ ACP_TIMEOUT_MS: 30_000, ACP_MAX_TOKENS: 1024 });
  });
});

describe('mock provider', () => {
  it('returns the canned reply by brief id, and refuses unknown ids', async () => {
    const p = mockProvider({ b1: 'hello', constructor: 5 });
    expect(await p.complete(req)).toBe('hello');
    await expect(p.complete({ ...req, id: 'nope' })).rejects.toThrow(ProviderError);
    await expect(p.complete({ ...req, id: 'toString' })).rejects.toThrow('no reply');
  });
});

describe('gemini provider', () => {
  it('sends the key in a header (never the URL), the system prompt, JSON mode and capped tokens', async () => {
    const { fetch, calls } = stubFetch([geminiOk('{"a":1}')]);
    expect(await geminiProvider(geminiCfg, { fetch }).complete(req)).toBe('{"a":1}');
    const [call] = calls;
    expect(call?.url).toBe(`${GEMINI_BASE_URL}/models/gemini-test-model:generateContent`);
    expect(call?.url).not.toContain(FAKE_KEY);
    expect(call?.headers['x-goog-api-key']).toBe(FAKE_KEY);
    expect(call?.body).toEqual({
      systemInstruction: { parts: [{ text: 'SYS' }] },
      contents: [{ role: 'user', parts: [{ text: 'USER' }] }],
      generationConfig: { maxOutputTokens: 900, responseMimeType: 'application/json' },
    });
  });
  it('retries 429 using Retry-After, then succeeds', async () => {
    sleeps.length = 0;
    const { fetch, calls } = stubFetch([{ status: 429, headers: { 'retry-after': '2' } }, geminiOk('ok')]);
    expect(await geminiProvider(geminiCfg, { fetch, retry }).complete(req)).toBe('ok');
    expect([calls.length, sleeps]).toEqual([2, [2000]]);
  });
  it('gives up after 3 attempts on 5xx, with jittered backoff', async () => {
    sleeps.length = 0;
    const { fetch, calls } = stubFetch([{ status: 503 }, { status: 500 }, { status: 502 }]);
    await expect(geminiProvider(geminiCfg, { fetch, retry }).complete(req)).rejects.toThrow('gemini: HTTP 502');
    expect([calls.length, sleeps]).toEqual([3, [250, 500]]);
  });
  it('does not retry a 400 or 401, and the error carries no key or body', async () => {
    const { fetch, calls } = stubFetch([{ status: 401, body: { error: { message: `bad key ${FAKE_KEY}` } } }]);
    const error = await geminiProvider(geminiCfg, { fetch, retry }).complete(req).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(String((error as Error).message)).toBe('gemini: HTTP 401');
    expect(calls).toHaveLength(1);
  });
  it('reports a response with no text, with the finish reason', async () => {
    const { fetch } = stubFetch([{ status: 200, body: { candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] } }]);
    await expect(geminiProvider(geminiCfg, { fetch }).complete(req)).rejects.toThrow('gemini: no text in the response (finishReason SAFETY)');
  });
  it('retries a network error, and reports a non-JSON body without retrying', async () => {
    const a = stubFetch([new TypeError('fetch failed'), geminiOk('ok')]);
    expect(await geminiProvider(geminiCfg, { fetch: a.fetch, retry }).complete(req)).toBe('ok');
    const b = stubFetch([{ status: 200 }]);
    await expect(geminiProvider(geminiCfg, { fetch: b.fetch, retry }).complete(req)).rejects.toThrow('gemini: response was not JSON');
    expect(b.calls).toHaveLength(1);
  });
  it('stops at once when the caller cancels', async () => {
    const ctl = new AbortController();
    ctl.abort();
    const { fetch, calls } = stubFetch([new Error('aborted')]);
    await expect(geminiProvider(geminiCfg, { fetch, retry }).complete(req, ctl.signal)).rejects.toThrow('gemini: request cancelled');
    expect(calls).toHaveLength(1);
  });
  it('times out a slow response', async () => {
    const cfg = { ...geminiCfg, ACP_TIMEOUT_MS: 1000 };
    const slow: FetchLike = (_url, init) =>
      new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    await expect(geminiProvider(cfg, { fetch: slow, retry: { ...retry, attempts: 1 } }).complete(req)).rejects.toThrow('gemini: no response within 1000 ms');
  });
});

describe('openai provider', () => {
  it('sends a bearer token, system + user messages, JSON mode and capped tokens', async () => {
    const { fetch, calls } = stubFetch([openaiOk('{"a":1}')]);
    expect(await openAiProvider({ ...openaiCfg, ACP_MAX_TOKENS: 500 }, { fetch }).complete(req)).toBe('{"a":1}');
    expect(calls[0]?.url).toBe(OPENAI_URL);
    expect(calls[0]?.headers['authorization']).toBe(`Bearer ${FAKE_KEY}`);
    expect(calls[0]?.body).toEqual({
      model: 'gpt-test-model',
      messages: [
        { role: 'system', content: 'SYS' },
        { role: 'user', content: 'USER' },
      ],
      max_completion_tokens: 500,
      response_format: { type: 'json_object' },
    });
  });
  it.each([
    [{ choices: [{ message: { content: null, refusal: 'no' } }] }, 'the model refused'],
    [{ choices: [{ message: { content: '' }, finish_reason: 'length' }] }, 'finish_reason length'],
    [{}, 'empty response'],
  ])('explains a reply with no text: %j', async (body, why) => {
    const { fetch } = stubFetch([{ status: 200, body }]);
    await expect(openAiProvider(openaiCfg, { fetch }).complete(req)).rejects.toThrow(`openai: no text in the response (${why})`);
  });
});
