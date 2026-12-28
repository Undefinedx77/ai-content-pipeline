#!/usr/bin/env node
// acp: captions, prompt, demo. `main` takes its IO and environment as arguments so tests run it in-process.

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CAPTION_CONFIG, type CaptionConfig } from '../config/platforms.js';
import { ConfigError, GeminiConfigSchema, loadEnv, OpenAiConfigSchema } from '../config/env.js';
import { normalizeBrief } from '../core/brief.js';
import { buildCaptionPrompt } from '../core/prompt.js';
import { CALENDAR_COLUMNS, captionBrief, toCalendarRow, type BriefOutcome, type CalendarRow } from '../core/pipeline.js';
import { loadCaptionConfig } from '../adapters/platforms-file.js';
import { geminiProvider } from '../adapters/providers/gemini.js';
import { mockProvider } from '../adapters/providers/mock.js';
import { openAiProvider } from '../adapters/providers/openai.js';
import { ProviderError, type FetchLike, type LlmProvider } from '../adapters/providers/provider.js';
import { csvFileSink, jsonFileSink } from '../adapters/sink/files.js';

export interface CliIO {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Injected in tests; the real global fetch otherwise. */
  readonly fetch?: FetchLike;
}

// From src/cli (tsx) the samples are two levels up; from dist/src/cli (built) they are three.
const SAMPLE_DIR =
  ['../../examples/sample-data/', '../../../examples/sample-data/']
    .map((rel) => fileURLToPath(new URL(rel, import.meta.url)))
    .find((dir) => existsSync(join(dir, 'content-briefs.sample.json'))) ?? fileURLToPath(new URL('../../examples/sample-data/', import.meta.url));

const HELP = `acp: AI content pipeline

Usage:
  acp captions <briefs.json> [--provider mock|gemini|openai] [--mock-replies FILE] [--platforms FILE] [--out DIR] [--format text|json]
  acp prompt <briefs.json> [--platforms FILE]
  acp demo [--out DIR]

The default provider is mock: canned replies, no network, no keys.
gemini needs GEMINI_API_KEY and ACP_GEMINI_MODEL; openai needs OPENAI_API_KEY and ACP_OPENAI_MODEL.
All data in examples/ is synthetic.
`;

class UsageError extends Error {
  override readonly name = 'UsageError';
}

async function readJsonFile(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new UsageError(`${basename(path)}: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : 'not valid JSON'}`);
  }
}

async function makeProvider(name: string, io: CliIO, repliesPath: string): Promise<LlmProvider> {
  const opts = io.fetch ? { fetch: io.fetch } : {};
  if (name === 'mock') {
    const replies = await readJsonFile(repliesPath);
    if (replies === null || typeof replies !== 'object') throw new UsageError('mock replies file must be a JSON object keyed by brief id');
    return mockProvider(replies as Record<string, unknown>);
  }
  if (name === 'gemini') return geminiProvider(loadEnv(GeminiConfigSchema, io.env), opts);
  if (name === 'openai') return openAiProvider(loadEnv(OpenAiConfigSchema, io.env), opts);
  throw new UsageError('--provider must be mock, gemini or openai');
}

function summarize(o: BriefOutcome): string {
  if (o.status !== 'captioned') return `${o.id}  ${o.status === 'invalid' ? 'INVALID' : 'MODEL ERROR'}: ${o.errors.join('; ')}`;
  const lines = [`${o.id}  ${o.brief.title || o.brief.topic}`];
  for (const [platform, out] of Object.entries(o.outputs)) {
    const first = out.caption.split('\n')[0] ?? '';
    lines.push(`  ${platform.padEnd(10)} ${String(out.caption.length).padStart(5)} chars  ${out.hashtags.length} tags${out.title ? `  title: "${out.title}"` : ''}`);
    lines.push(`  ${''.padEnd(10)} ${first.length > 90 ? `${first.slice(0, 89)}…` : first}`);
  }
  for (const w of o.warnings) lines.push(`  warning: ${w}`);
  return lines.join('\n');
}

async function run(io: CliIO, briefsPath: string, provider: LlmProvider, config: CaptionConfig, outDir: string, format: string): Promise<number> {
  const input = await readJsonFile(briefsPath);
  const briefs = Array.isArray(input) ? input : [input];
  const outcomes: BriefOutcome[] = [];
  for (const raw of briefs) {
    outcomes.push(await captionBrief(raw, (req) => provider.complete(req), config));
  }
  const captioned = outcomes.filter((o): o is Extract<BriefOutcome, { status: 'captioned' }> => o.status === 'captioned');
  const json = await jsonFileSink<BriefOutcome>(join(outDir, 'captions.json'), (o) => o.id).write(outcomes);
  await csvFileSink<CalendarRow>(join(outDir, 'content-calendar.csv'), CALENDAR_COLUMNS, 'Brief ID').write(captioned.map(toCalendarRow));
  if (format === 'json') io.stdout(`${JSON.stringify(outcomes, null, 2)}\n`);
  else io.stdout(`${outcomes.map(summarize).join('\n\n')}\n\n`);
  const shown = relative(io.cwd, outDir) || '.';
  io.stderr(
    `${captioned.length} of ${outcomes.length} briefs captioned with provider "${provider.id}". Wrote ${join(shown, 'captions.json')} and ${join(shown, 'content-calendar.csv')} (${json.inserted} new, ${json.updated} updated).\n`,
  );
  return captioned.length === outcomes.length ? 0 : 1;
}

export async function main(argv: readonly string[], io: CliIO): Promise<number> {
  const [command, ...rest] = argv;
  try {
    const { values, positionals } = parseArgs({
      args: [...rest],
      allowPositionals: true,
      strict: true,
      options: {
        provider: { type: 'string', default: 'mock' },
        'mock-replies': { type: 'string' },
        platforms: { type: 'string' },
        out: { type: 'string', default: 'out' },
        format: { type: 'string', default: 'text' },
      },
    });
    if (!['text', 'json'].includes(values.format)) throw new UsageError('--format must be text or json');
    const config = values.platforms ? await loadCaptionConfig(resolve(io.cwd, values.platforms)) : CAPTION_CONFIG;
    const replies = values['mock-replies'] ? resolve(io.cwd, values['mock-replies']) : join(SAMPLE_DIR, 'mock-llm-responses.json');

    switch (command) {
      case 'captions': {
        const file = positionals[0];
        if (!file) throw new UsageError(`missing briefs file\n\n${HELP}`);
        const provider = await makeProvider(values.provider, io, replies);
        return await run(io, resolve(io.cwd, file), provider, config, resolve(io.cwd, values.out), values.format);
      }
      case 'prompt': {
        const file = positionals[0];
        if (!file) throw new UsageError(`missing briefs file\n\n${HELP}`);
        const input = await readJsonFile(resolve(io.cwd, file));
        for (const raw of Array.isArray(input) ? input : [input]) {
          const n = normalizeBrief(raw, config);
          if (!n.ok) io.stdout(`(invalid brief: ${n.errors.join('; ')})\n\n`);
          else {
            const p = buildCaptionPrompt(n.brief, config);
            io.stdout(`--- system ---\n${p.system}\n--- user ---\n${p.user}\n\n`);
          }
        }
        return 0;
      }
      case 'demo': {
        const provider = await makeProvider('mock', io, join(SAMPLE_DIR, 'mock-llm-responses.json'));
        const code = await run(io, join(SAMPLE_DIR, 'content-briefs.sample.json'), provider, config, resolve(io.cwd, values.out), 'text');
        io.stdout('Mock provider: canned model replies from examples/sample-data/. No network calls, no API keys.\n');
        return code;
      }
      case undefined:
      case 'help':
      case '--help':
        io.stdout(HELP);
        return command === undefined ? 2 : 0;
      default:
        throw new UsageError(`unknown command "${command}"\n\n${HELP}`);
    }
  } catch (error) {
    if (error instanceof UsageError || (error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS'))) {
      io.stderr(`${error.message}\n`);
      return 2;
    }
    if (error instanceof ConfigError) {
      io.stderr(`${error.message}\n`);
      return 78;
    }
    if (error instanceof ProviderError) {
      io.stderr(`${error.message}\n`);
      return 1;
    }
    io.stderr('unexpected error\n');
    return 1;
  }
}

/* c8 ignore start */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), {
    stdout: (t) => process.stdout.write(t),
    stderr: (t) => process.stderr.write(t),
    cwd: process.cwd(),
    env: process.env,
  }).then((code) => {
    process.exitCode = code;
  });
}
/* c8 ignore stop */
