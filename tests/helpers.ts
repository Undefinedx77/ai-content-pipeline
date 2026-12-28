import { readFileSync } from 'node:fs';
import { normalizeBrief, type Brief } from '../src/core/brief.js';
import { CAPTION_CONFIG } from '../src/config/platforms.js';

export const ROOT = new URL('../', import.meta.url);
export const readJson = <T = unknown>(rel: string): T => JSON.parse(readFileSync(new URL(rel, ROOT), 'utf8')) as T;
export const BRIEFS = readJson<Record<string, unknown>[]>('examples/sample-data/content-briefs.sample.json');
export const MOCKS = readJson<Record<string, string>>('examples/sample-data/mock-llm-responses.json');
export function brief(id: string): Brief {
  const r = normalizeBrief(BRIEFS.find((b) => b['id'] === id), CAPTION_CONFIG);
  if (!r.ok) throw new Error(`bad sample ${id}`);
  return r.brief;
}
/** A fake API key built at run time, so no key-shaped literal is committed. */
export const FAKE_KEY = `test-only-${'k'.repeat(30)}`;
