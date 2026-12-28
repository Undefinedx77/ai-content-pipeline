// Hashtag cleanup and length-safe truncation.
import { cleanString } from './shared.js';

/** Strip "#" and non-word characters, de-duplicate case-insensitively, cap at `max`. */
export function normalizeHashtags(tags: unknown, max: number): string[] {
  const list: unknown[] = Array.isArray(tags) ? tags : cleanString(String(tags ?? '')).split(/[\s,]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of list) {
    const word = String(tag).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    const key = word.toLowerCase();
    if (word && !seen.has(key)) {
      seen.add(key);
      out.push(`#${word}`);
    }
  }
  return out.slice(0, max);
}

/**
 * Cut `text` to at most `max` characters, at a word boundary when one is near, ending in "…".
 * `max` must be a real limit: 0 means "nothing fits" and returns ''. (The reference module
 * treated 0 as "no limit", which let a caption overflow when disclosures filled the space.)
 */
export function truncate(text: string, max: number): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  if (max <= 1) return { text: '', truncated: text.length > 0 };
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return { text: `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`, truncated: true };
}
