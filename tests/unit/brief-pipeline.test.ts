import { describe, expect, it } from 'vitest';
import { CAPTION_CONFIG } from '../../src/config/platforms.js';
import { normalizeBrief } from '../../src/core/brief.js';
import { briefId, captionBrief, CALENDAR_COLUMNS, toCalendarRow } from '../../src/core/pipeline.js';
import { BRIEFS, MOCKS, readJson } from '../helpers.js';

interface Invalid {
  briefs: { case: string; payload: unknown; expect_error: string }[];
}
const invalid = readJson<Invalid>('examples/sample-data/invalid-payloads.json');
const C = CAPTION_CONFIG;

describe('normalizeBrief', () => {
  it.each(invalid.briefs)('rejects: $case', ({ payload, expect_error }) => {
    const r = normalizeBrief(payload, C);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes(expect_error))).toBe(true);
  });
  it('fills defaults, de-duplicates and lowercases platforms, accepts a comma string', () => {
    const r = normalizeBrief({ topic: 't', video_summary: 'v', platforms: 'YouTube, youtube,TikTok' }, C);
    expect(r.ok && [r.brief.platforms, r.brief.audience, r.brief.tone]).toEqual([['youtube', 'tiktok'], 'general audience', 'clear, friendly, specific']);
  });
  it('needs a topic or title and a video summary', () => {
    const r = normalizeBrief({ platforms: ['youtube'] }, C);
    expect(r.ok ? [] : r.errors).toEqual(['topic or title is required', 'video_summary is required']);
  });
  it.each(['constructor', '__proto__', 'hasownproperty'])('"%s" is not a platform', (p) => {
    const r = normalizeBrief({ topic: 't', video_summary: 'v', platforms: [p, 'youtube'] }, C);
    expect(r.ok ? [] : r.errors).toEqual([`unsupported platforms: ${p}`]);
  });
  it('flags must be real booleans; strings like "true" do not count', () => {
    const r = normalizeBrief({ topic: 't', video_summary: 'v', platforms: ['youtube'], ai_generated_visuals: 'true' }, C);
    expect(r.brief.ai_generated_visuals).toBe(false);
  });
  it('caps the affiliate disclosure length', () => {
    const r = normalizeBrief({ topic: 't', video_summary: 'v', platforms: ['youtube'], affiliate_disclosure: 'x'.repeat(501) }, C);
    expect(r.ok ? [] : r.errors).toEqual(['affiliate_disclosure must be 500 characters or fewer']);
  });
  it.each([null, 'x', 5, []])('a non-object (%j) is rejected, not thrown', (raw) => expect(normalizeBrief(raw, C).ok).toBe(false));
});

describe('captionBrief', () => {
  const mock = (id: string) => Promise.resolve(MOCKS[id] ?? '');
  it('captions a valid brief and sends the model the built prompt', async () => {
    const seen: string[] = [];
    const o = await captionBrief(BRIEFS[0], async (req) => {
      seen.push(req.id, String(req.maxTokens), req.system.split('\n')[0] ?? '');
      return mock(req.id);
    }, C);
    expect(o.status).toBe('captioned');
    expect(seen).toEqual(['brief-001', '1024', 'You write short-form video titles and captions.']);
  });
  it('never calls the model for an invalid brief', async () => {
    let called = false;
    const o = await captionBrief({ topic: 'x' }, async () => ((called = true), ''), C);
    expect([o.status, called]).toEqual(['invalid', false]);
  });
  it('an unusable reply is a model_error outcome, not a crash', async () => {
    const o = await captionBrief(BRIEFS[0], async () => 'I cannot do that.', C);
    expect(o).toMatchObject({ status: 'model_error', id: 'brief-001', errors: ['model output unusable: model response contained no JSON object'] });
  });
  it('a provider failure propagates to the caller', async () => {
    await expect(captionBrief(BRIEFS[0], async () => Promise.reject(new Error('boom')), C)).rejects.toThrow('boom');
  });
  it('a brief without an id gets a stable one from its title and topic', () => {
    expect(briefId({ id: '', title: 'A', topic: 'B' })).toBe(briefId({ id: '', title: 'A', topic: 'B' }));
    expect(briefId({ id: '', title: 'A', topic: 'B' })).toMatch(/^brief-[0-9a-f]{12}$/);
    expect(briefId({ id: 'given', title: 'A', topic: 'B' })).toBe('given');
  });
  it('the content-calendar row matches the data-model columns', async () => {
    const o = await captionBrief(BRIEFS[0], (req) => mock(req.id), C);
    if (o.status !== 'captioned') throw new Error('expected captioned');
    const row = toCalendarRow(o);
    expect(Object.keys(row)).toEqual([...CALENDAR_COLUMNS]);
    expect(row).toMatchObject({ Platforms: 'youtube, tiktok', Status: 'Captioned', 'AI Visuals': 'Yes', 'Affiliate Links': 'No', 'Caption Warnings': 'youtube: title truncated to 100 chars' });
  });
});
