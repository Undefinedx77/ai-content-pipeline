// Load a platform-limits override file. Validated by zod; a bad file stops the run with every
// problem listed.
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { CaptionConfigSchema, type CaptionConfig } from '../config/platforms.js';
import { ConfigError } from '../config/env.js';

export async function loadCaptionConfig(path: string): Promise<CaptionConfig> {
  const name = basename(path); // the file name only, so no home-folder path reaches the output
  const info = await stat(path).catch(() => undefined);
  if (!info?.isFile()) throw new ConfigError([`${name}: no such file`]);
  if (info.size > 64 * 1024) throw new ConfigError([`${name}: larger than 64 KB`]);
  let json: unknown;
  try {
    json = JSON.parse(await readFile(path, 'utf8'));
  } catch {
    throw new ConfigError([`${name}: not valid JSON`]);
  }
  const parsed = CaptionConfigSchema.safeParse(json);
  if (!parsed.success) throw new ConfigError(parsed.error.issues.map((i) => `${name}: ${i.path.join('.') || '(root)'}: ${i.message}`));
  return parsed.data;
}
