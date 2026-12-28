import { describe, expect, it } from 'vitest';
import { CAPTION_CONFIG, type CaptionConfig } from '../../src/config/platforms.js';
import type { Brief } from '../../src/core/brief.js';
import { disclosuresFor, parseCaptionResponse } from '../../src/core/captions.js';
import { ModelOutputError } from '../../src/core/parse.js';
import { brief, MOCKS } from '../helpers.js';

const C = CAPTION_CONFIG;
const parse = (text: unknown, b: Brief, config: CaptionConfig = C) => parseCaptionResponse(text, b, config);

describe('caption parsing (reference behavior)', () => {
  it('code-fenced model output is parsed (the June caption-writer bug)', () => {
    const { outputs } = parse(MOCKS['brief-001'], brief('brief-001'));
    expect(Object.keys(outputs)).toEqual(['youtube', 'tiktok']);
  });
  it('a YouTube title over 100 characters is truncated with a warning', () => {
    const { outputs, warnings } = parse(MOCKS['brief-001'], brief('brief-001'));
    expect(outputs['youtube']?.title.length).toBeLessThanOrEqual(100);
    expect(warnings).toContain('youtube: title truncated to 100 chars');
  });
  it('hashtags are cleaned, de-duplicated and capped per platform', () => {
    expect(parse(MOCKS['brief-001'], brief('brief-001')).outputs['youtube']?.hashtags).toEqual(['#realestate', '#investing', '#realestatetips']);
    expect(parse(MOCKS['brief-002'], brief('brief-002')).outputs['instagram']?.hashtags).toHaveLength(C.platforms['instagram']?.hashtagsMax ?? -1);
  });
  it('the AI-visuals disclosure is appended and the platform-label flag is set', () => {
    const tiktok = parse(MOCKS['brief-001'], brief('brief-001')).outputs['tiktok'];
    expect(tiktok?.caption.endsWith('Made with AI-generated visuals.')).toBe(true);
    expect(tiktok?.requires_platform_ai_label).toBe(true);
  });
  it("the affiliate disclosure uses the brief's exact wording on every platform", () => {
    const { outputs } = parse(MOCKS['brief-002'], brief('brief-002'));
    for (const p of ['instagram', 'youtube']) expect(outputs[p]?.caption.endsWith('As an Amazon Associate I earn from qualifying purchases.')).toBe(true);
  });
  it('no disclosure is added when none applies', () => {
    expect(parse(MOCKS['brief-003'], brief('brief-003')).outputs['linkedin']?.caption.endsWith('#sales')).toBe(true);
  });
  it('the default affiliate disclosure is used when the brief gives none', () => {
    expect(disclosuresFor({ ...brief('brief-002'), affiliate_disclosure: '' }, C)).toEqual([C.defaultAffiliateDisclosure]);
  });
  it('a platform missing from the reply is a warning; none at all is an error', () => {
    const b = { ...brief('brief-001'), platforms: ['youtube', 'linkedin'] };
    expect(parse(MOCKS['brief-001'], b).warnings).toContain('linkedin: missing from model output');
    expect(() => parse('{"instagram": {}}', b)).toThrow(ModelOutputError);
    expect(() => parse('{"youtube": "just a string"}', b)).toThrow(/none of the requested platforms/);
  });
  it('reply keys like "constructor" are never read as platform entries', () => {
    expect(() => parse('{"toString": {"caption": "x"}}', { ...brief('brief-003'), platforms: ['linkedin'] })).toThrow(ModelOutputError);
  });
});

describe('disclosure guarantee', () => {
  // Every combination below must keep the disclosures intact at the end of the caption and never
  // exceed the platform's caption limit. The reference module broke this when disclosures and
  // hashtags filled the whole limit: it treated a 0-character budget as "no limit".
  const disclosureCases = [
    { name: 'AI only', patch: { ai_generated_visuals: true, contains_affiliate_links: false } },
    { name: 'affiliate only', patch: { ai_generated_visuals: false, contains_affiliate_links: true, affiliate_disclosure: 'As an Amazon Associate I earn from qualifying purchases.' } },
    { name: 'both, long affiliate text', patch: { ai_generated_visuals: true, contains_affiliate_links: true, affiliate_disclosure: 'Paid partnership. '.repeat(25).trim() } },
  ];
  const platforms = Object.keys(C.platforms);
  const tags = Array.from({ length: 20 }, (_, i) => `tag${i}word`);
  const config: CaptionConfig = { ...C, platforms: { ...C.platforms, tiny: { titleMax: 0, captionMax: 120, hashtagsMax: 5 } } };

  it.each(disclosureCases)('$name: disclosures survive every body length on every platform', ({ patch }) => {
    let runs = 0;
    for (const platform of [...platforms, 'tiny']) {
      const limit = config.platforms[platform]?.captionMax ?? 0;
      const b: Brief = { ...brief('brief-003'), ...patch, platforms: [platform] };
      const block = disclosuresFor(b, config).join(' ');
      for (const len of [0, 1, 10, limit - block.length - 40, limit - block.length - 2, limit - 1, limit, limit + 1, limit * 2]) {
        const caption = 'word '.repeat(Math.max(0, Math.ceil(len / 5))).slice(0, Math.max(0, len));
        const reply = JSON.stringify({ [platform]: { title: '', caption, hashtags: tags } });
        let result;
        try {
          result = parseCaptionResponse(reply, b, config);
        } catch (error) {
          // only acceptable when the disclosures themselves can't fit
          expect(block.length).toBeGreaterThan(limit);
          expect(error).toBeInstanceOf(ModelOutputError);
          continue;
        }
        const out = result.outputs[platform];
        expect(out, `${platform} len ${len}`).toBeDefined();
        expect(out?.caption.length, `${platform} len ${len}`).toBeLessThanOrEqual(limit);
        expect(out?.caption.endsWith(block), `${platform} len ${len}`).toBe(true);
        runs += 1;
      }
    }
    expect(runs).toBeGreaterThan(30);
  });

  it('a 0-character body budget gives an empty body, not the whole caption (reference bug)', () => {
    const b: Brief = { ...brief('brief-003'), ai_generated_visuals: true, platforms: ['tiny'] };
    const exact: CaptionConfig = { ...C, platforms: { tiny: { titleMax: 0, captionMax: C.aiDisclosure.length + 2, hashtagsMax: 3 } } };
    const out = parseCaptionResponse(JSON.stringify({ tiny: { caption: 'a long caption that cannot fit', hashtags: [] } }), b, exact);
    expect(out.outputs['tiny']?.caption).toBe(C.aiDisclosure);
    expect(out.warnings).toContain('tiny: caption truncated to fit limit with disclosures');
  });

  it('hashtags are dropped, with a warning, before a disclosure is squeezed', () => {
    const b: Brief = { ...brief('brief-003'), ai_generated_visuals: true, platforms: ['tiny'] };
    const tight: CaptionConfig = { ...C, platforms: { tiny: { titleMax: 0, captionMax: C.aiDisclosure.length + 10, hashtagsMax: 5 } } };
    const out = parseCaptionResponse(JSON.stringify({ tiny: { caption: 'hi', hashtags: ['alpha', 'beta'] } }), b, tight);
    expect(out.outputs['tiny']?.hashtags).toEqual([]);
    expect(out.warnings).toContain('tiny: hashtags dropped to keep the disclosures inside the limit');
    expect(out.outputs['tiny']?.caption.endsWith(C.aiDisclosure)).toBe(true);
  });

  it('a platform whose limit is shorter than the disclosures is skipped, never published without them', () => {
    const b: Brief = { ...brief('brief-003'), ai_generated_visuals: true, platforms: ['tiny', 'linkedin'] };
    const cfg: CaptionConfig = { ...C, platforms: { ...C.platforms, tiny: { titleMax: 0, captionMax: 10, hashtagsMax: 1 } } };
    const out = parseCaptionResponse(JSON.stringify({ tiny: { caption: 'x' }, linkedin: { caption: 'y' } }), b, cfg);
    expect(Object.keys(out.outputs)).toEqual(['linkedin']);
    expect(out.warnings).toContain('tiny: disclosures are longer than the 10-character caption limit; platform skipped');
  });
});
