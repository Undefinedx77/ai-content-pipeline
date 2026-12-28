// Provider settings from the environment, validated once at startup. Only the provider you
// pick is checked, so the mock provider and the demo need no environment at all. Error messages
// name the variable and the rule, never the value.

import { z } from 'zod';

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
  constructor(readonly problems: readonly string[]) {
    super(`invalid configuration:\n  - ${problems.join('\n  - ')}`);
  }
}

const key = z.string().min(20, 'looks too short to be an API key').regex(/^\S+$/, 'must not contain spaces');
const model = z.string().min(1).max(100).regex(/^[A-Za-z0-9._:/-]+$/, 'must be a model id such as the one in the provider docs');
const ms = z.coerce.number().int().min(1000).max(300_000);
const tokens = z.coerce.number().int().min(64).max(8192);

export const GeminiConfigSchema = z.object({
  GEMINI_API_KEY: key,
  ACP_GEMINI_MODEL: model,
  ACP_TIMEOUT_MS: ms.default(30_000),
  ACP_MAX_TOKENS: tokens.default(1024),
});
export const OpenAiConfigSchema = z.object({
  OPENAI_API_KEY: key,
  ACP_OPENAI_MODEL: model,
  ACP_TIMEOUT_MS: ms.default(30_000),
  ACP_MAX_TOKENS: tokens.default(1024),
});
export type GeminiConfig = z.infer<typeof GeminiConfigSchema>;
export type OpenAiConfig = z.infer<typeof OpenAiConfigSchema>;

type Env = Readonly<Record<string, string | undefined>>;

export function loadEnv<S extends z.ZodType>(schema: S, env: Env): z.infer<S> {
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = schema.safeParse(cleaned);
  if (parsed.success) return parsed.data;
  throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join('.') || '(env)'}: ${i.code === 'invalid_type' ? 'is required' : i.message}`));
}
