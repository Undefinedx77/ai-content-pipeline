// Golden parity with the reference JavaScript module, two ways:
//  1. expected-results.json (byte-identical reference-pack file, SHA-256 pinned): platforms and warnings.
//  2. reference-outputs.json: the reference module's full output (prompts, titles, captions,
//     hashtags, label flag) on the same briefs, recorded once when this repo was created.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAPTION_CONFIG } from '../../src/config/platforms.js';
import { parseCaptionResponse } from '../../src/core/captions.js';
import { buildCaptionPrompt } from '../../src/core/prompt.js';
import { brief, BRIEFS, MOCKS, readJson, ROOT } from '../helpers.js';

const EXPECTED_SHA256 = 'e241b7d222cdb9d269238ec0c04e07307984f516d92b534265db84517d93df1b'; // scan:allow (public file hash)
const golden = readJson<{ briefs: { id: string; platforms: string[]; warnings: string[] }[] }>('examples/sample-data/expected-results.json');
const reference = readJson<{ briefs: { id: string; prompt: unknown; outputs: unknown; warnings: string[] }[] }>('tests/golden/reference-outputs.json');

describe('golden parity', () => {
  it('expected-results.json is the unmodified reference copy', () => {
    const bytes = readFileSync(new URL('examples/sample-data/expected-results.json', ROOT));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(EXPECTED_SHA256);
  });
  it('covers every sample brief, in order', () => {
    expect(golden.briefs.map((b) => b.id)).toEqual(BRIEFS.map((b) => b['id']));
    expect(reference.briefs.map((b) => b.id)).toEqual(BRIEFS.map((b) => b['id']));
  });
  it.each(golden.briefs.map((g) => [g.id, g] as const))('%s: platforms and warnings match expected-results.json', (id, g) => {
    const r = parseCaptionResponse(MOCKS[id], brief(id), CAPTION_CONFIG);
    expect({ platforms: Object.keys(r.outputs), warnings: r.warnings }).toStrictEqual({ platforms: g.platforms, warnings: g.warnings });
  });
  it.each(reference.briefs.map((g) => [g.id, g] as const))('%s: prompt and every output field match the reference module', (id, g) => {
    const r = parseCaptionResponse(MOCKS[id], brief(id), CAPTION_CONFIG);
    expect(buildCaptionPrompt(brief(id), CAPTION_CONFIG)).toStrictEqual(g.prompt);
    expect({ outputs: r.outputs, warnings: r.warnings }).toStrictEqual({ outputs: g.outputs, warnings: g.warnings });
  });
});
