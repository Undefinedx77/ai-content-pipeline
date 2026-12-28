import { describe, expect, it } from 'vitest';
import { CAPTION_CONFIG } from '../../src/config/platforms.js';
import { extractJsonObject } from '../../src/core/parse.js';
import { buildCaptionPrompt } from '../../src/core/prompt.js';
import { normalizeHashtags, truncate } from '../../src/core/text.js';
import { brief, MOCKS } from '../helpers.js';

describe('extractJsonObject', () => {
  it('handles a code fence and prose before the JSON (the two sample failure modes)', () => {
    expect(Object.keys(extractJsonObject(MOCKS['brief-001']))).toEqual(['youtube', 'tiktok']);
    expect(Object.keys(extractJsonObject(MOCKS['brief-003']))).toEqual(['linkedin']);
  });
  it('ignores prose after the JSON, even with braces in it (the reference took the last "}")', () => {
    expect(extractJsonObject('{"a": 1}\nHope this helps! {smile}')).toEqual({ a: 1 });
  });
  it('honors braces and escaped quotes inside strings', () => {
    expect(extractJsonObject('{"caption": "use {curly} and \\"quotes\\" }"}')).toEqual({ caption: 'use {curly} and "quotes" }' });
  });
  it('skips a broken object and takes the next one that parses', () => {
    expect(extractJsonObject('{not json} then {"ok": true}')).toEqual({ ok: true });
  });
  it.each(['Sorry, I cannot help with that.', '', null, '[1, 2]', '{"unterminated": ', '"just a string"'])('throws a clear error for %j', (text) => {
    expect(() => extractJsonObject(text)).toThrow('model response contained no JSON object');
  });
});

describe('text helpers', () => {
  it('normalizeHashtags strips #, punctuation and spaces, de-duplicates case-insensitively, caps', () => {
    expect(normalizeHashtags(['#Real Estate', 'realestate', '##tips!', '', 'café'], 10)).toEqual(['#RealEstate', '#tips', '#café']);
    expect(normalizeHashtags('one, two three', 2)).toEqual(['#one', '#two']);
    expect(normalizeHashtags(undefined, 5)).toEqual([]);
  });
  it('truncate cuts at a word boundary near the end and marks it with …', () => {
    expect(truncate('short', 10)).toEqual({ text: 'short', truncated: false });
    expect(truncate('alpha beta gamma delta', 15)).toEqual({ text: 'alpha beta…', truncated: true });
    expect(truncate('abcdefghijklmnop', 8)).toEqual({ text: 'abcdefg…', truncated: true });
    expect(truncate('abc', 1)).toEqual({ text: '', truncated: true });
    expect(truncate('', 0)).toEqual({ text: '', truncated: false });
    for (let max = 0; max < 30; max += 1) expect(truncate('the quick brown fox jumps over', max).text.length).toBeLessThanOrEqual(max);
  });
});

describe('buildCaptionPrompt', () => {
  it('states the JSON contract, the no-invention rule and every requested limit', () => {
    const { system, user } = buildCaptionPrompt(brief('brief-001'), CAPTION_CONFIG);
    expect(system).toMatch(/Return ONLY a JSON object/);
    expect(system).toMatch(/Never invent statistics/);
    expect(user).toMatch(/youtube: title ≤ 100 chars/);
    expect(user).toMatch(/tiktok: caption ≤ 2200 chars/);
    expect(user).toContain('Call to action: Follow for part two on running the numbers');
  });
  it('refuses a platform the config does not know', () => {
    expect(() => buildCaptionPrompt({ ...brief('brief-001'), platforms: ['myspace'] }, CAPTION_CONFIG)).toThrow('unknown platform myspace');
  });
});
