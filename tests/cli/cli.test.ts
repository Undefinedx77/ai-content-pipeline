import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { main, type CliIO } from '../../src/cli/index.js';
import type { FetchLike } from '../../src/adapters/providers/provider.js';
import { parseCsvRecords } from '../../src/core/csv.js';
import { FAKE_KEY, MOCKS, ROOT } from '../helpers.js';

const sample = (name: string) => new URL(`examples/sample-data/${name}`, ROOT).pathname;
let dir = '';
let out = '';
let err = '';
const io = (extra: Partial<CliIO> = {}): CliIO => ({ stdout: (t) => (out += t), stderr: (t) => (err += t), cwd: dir, env: {}, ...extra });
const run = (argv: string[], extra: Partial<CliIO> = {}) => main(argv, io(extra));
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'acp-cli-'));
  out = '';
  err = '';
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('acp CLI', () => {
  it('demo captions the three sample briefs with the mock provider and writes out/', async () => {
    expect(await run(['demo'])).toBe(0);
    expect(out).toContain('warning: youtube: title truncated to 100 chars');
    expect(err).toBe('3 of 3 briefs captioned with provider "mock". Wrote out/captions.json and out/content-calendar.csv (3 new, 0 updated).\n');
    const rows = parseCsvRecords(readFileSync(join(dir, 'out', 'content-calendar.csv'), 'utf8'));
    expect(rows.map((r) => r['Brief ID'])).toEqual(['brief-001', 'brief-002', 'brief-003']);
    expect(out).not.toMatch(/\/(Users|home)\//);
  });

  it('rerunning updates the same rows instead of adding duplicates', async () => {
    await run(['demo']);
    err = '';
    await run(['demo']);
    expect(err).toContain('(0 new, 3 updated)');
    expect(JSON.parse(readFileSync(join(dir, 'out', 'captions.json'), 'utf8'))).toHaveLength(3);
  });

  it('captions --format json prints every outcome', async () => {
    expect(await run(['captions', sample('content-briefs.sample.json'), '--format', 'json', '--out', 'o'])).toBe(0);
    const outcomes = JSON.parse(out) as { id: string; status: string }[];
    expect(outcomes.map((o) => [o.id, o.status])).toEqual([['brief-001', 'captioned'], ['brief-002', 'captioned'], ['brief-003', 'captioned']]);
  });

  it('an invalid brief and an unusable reply are reported, and the exit code is 1', async () => {
    writeFileSync(join(dir, 'b.json'), JSON.stringify([{ id: 'x1', topic: 't' }, { id: 'x2', topic: 't', video_summary: 'v', platforms: ['tiktok'] }]));
    writeFileSync(join(dir, 'r.json'), JSON.stringify({ x2: 'no json here' }));
    expect(await run(['captions', 'b.json', '--mock-replies', 'r.json'])).toBe(1);
    expect(out).toContain('x1  INVALID: video_summary is required');
    expect(out).toContain('x2  MODEL ERROR: model output unusable');
    expect(err).toContain('0 of 2 briefs captioned');
  });

  it('a cloud provider without its key exits 78 and names the variable', async () => {
    expect(await run(['captions', sample('content-briefs.sample.json'), '--provider', 'gemini'])).toBe(78);
    expect(err).toContain('GEMINI_API_KEY: is required');
    expect(err).toContain('ACP_GEMINI_MODEL: is required');
  });

  it('runs end to end on the openai provider with a stubbed fetch (no network)', async () => {
    const fetch: FetchLike = async (_url, init) => {
      const body = JSON.parse(init.body) as { messages: { content: string }[] };
      const id = /Working title: 3 signs/.test(body.messages[1]?.content ?? '') ? 'brief-001' : /desk setup/.test(body.messages[1]?.content ?? '') ? 'brief-002' : 'brief-003';
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: MOCKS[id] } }] }) };
    };
    const env = { OPENAI_API_KEY: FAKE_KEY, ACP_OPENAI_MODEL: 'gpt-test' };
    expect(await run(['captions', sample('content-briefs.sample.json'), '--provider', 'openai'], { env, fetch })).toBe(0);
    expect(err).toContain('3 of 3 briefs captioned with provider "openai"');
    expect(out + err).not.toContain(FAKE_KEY);
  });

  it('a provider failure exits 1 with the provider message only', async () => {
    const fetch: FetchLike = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}) });
    expect(await run(['captions', sample('content-briefs.sample.json'), '--provider', 'gemini'], { env: { GEMINI_API_KEY: FAKE_KEY, ACP_GEMINI_MODEL: 'm' }, fetch })).toBe(1);
    expect(err).toBe('gemini: HTTP 401\n');
  });

  it('prompt prints the prompts without calling a model', async () => {
    expect(await run(['prompt', sample('content-briefs.sample.json')])).toBe(0);
    expect(out.match(/--- system ---/g)).toHaveLength(3);
    out = '';
    writeFileSync(join(dir, 'bad.json'), '{"topic": "x"}');
    await run(['prompt', 'bad.json']);
    expect(out).toContain('(invalid brief: video_summary is required');
  });

  it('a --platforms file overrides the limits, and a bad one is refused with every problem', async () => {
    writeFileSync(join(dir, 'p.json'), JSON.stringify({ platforms: { linkedin: { titleMax: 0, captionMax: 120, hashtagsMax: 1 } }, aiDisclosure: 'AI.', defaultAffiliateDisclosure: 'Ad.' }));
    writeFileSync(join(dir, 'b.json'), JSON.stringify({ id: 'brief-003', topic: 't', video_summary: 'v', platforms: ['linkedin'] }));
    expect(await run(['captions', 'b.json', '--platforms', 'p.json', '--format', 'json'])).toBe(0);
    const [o] = JSON.parse(out) as { outputs: { linkedin: { caption: string; hashtags: string[] } } }[];
    expect(o?.outputs.linkedin.caption.length).toBeLessThanOrEqual(120);
    expect(o?.outputs.linkedin.hashtags).toEqual(['#automation']);
    writeFileSync(join(dir, 'bad.json'), JSON.stringify({ platforms: { YouTube: { titleMax: -1, captionMax: 0, hashtagsMax: 1 } }, aiDisclosure: '' }));
    err = '';
    expect(await run(['demo', '--platforms', 'bad.json'])).toBe(78);
    expect(err).toContain('bad.json: platforms.YouTube: platform names are lowercase ids');
    expect(err).toContain('bad.json: platforms.YouTube.titleMax');
    expect(err).toContain('bad.json: defaultAffiliateDisclosure');
    expect(err).not.toContain(dir);
  });

  it.each([
    [[], 2],
    [['help'], 0],
    [['bogus'], 2],
    [['captions'], 2],
    [['prompt'], 2],
    [['captions', 'missing.json'], 2],
    [['captions', 'x.json', '--provider', 'claude'], 2],
    [['captions', 'x.json', '--format', 'xml'], 2],
    [['captions', 'x.json', '--nope'], 2],
    [['demo', '--platforms', 'missing.json'], 78],
  ])('%j exits %d', async (argv, code) => {
    writeFileSync(join(dir, 'x.json'), '[]');
    expect(await run(argv)).toBe(code);
  });
});
