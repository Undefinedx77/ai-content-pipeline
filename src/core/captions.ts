// Turn model output into platform-ready captions. Code owns everything that must be exact:
// limits, hashtags and disclosures. Disclosures are appended inside the limit, so truncation
// can never cut them off; if one can't fit at all, that platform is skipped with a warning.

import { platformLimits, type CaptionConfig } from '../config/platforms.js';
import type { Brief } from './brief.js';
import { extractJsonObject, ModelOutputError } from './parse.js';
import { cleanString } from './shared.js';
import { normalizeHashtags, truncate } from './text.js';

export interface PlatformOutput {
  title: string;
  caption: string;
  hashtags: string[];
  requires_platform_ai_label: boolean;
}

export interface CaptionResult {
  outputs: Record<string, PlatformOutput>;
  warnings: string[];
}

export function disclosuresFor(brief: Brief, config: CaptionConfig): string[] {
  const out: string[] = [];
  if (brief.ai_generated_visuals) out.push(config.aiDisclosure);
  if (brief.contains_affiliate_links) out.push(brief.affiliate_disclosure || config.defaultAffiliateDisclosure);
  return out;
}

export function parseCaptionResponse(modelText: unknown, brief: Brief, config: CaptionConfig): CaptionResult {
  const parsed = extractJsonObject(modelText);
  const disclosures = disclosuresFor(brief, config);
  const disclosureBlock = disclosures.length ? `\n\n${disclosures.join(' ')}` : '';

  const outputs: Record<string, PlatformOutput> = {};
  const warnings: string[] = [];
  for (const platform of brief.platforms) {
    const limits = platformLimits(config, platform);
    const entry = Object.hasOwn(parsed, platform) ? parsed[platform] : undefined;
    if (!limits || entry === null || typeof entry !== 'object') {
      warnings.push(`${platform}: missing from model output`);
      continue;
    }
    const fields = entry as Record<string, unknown>;
    if (disclosureBlock.trimStart().length > limits.captionMax) {
      warnings.push(`${platform}: disclosures are longer than the ${limits.captionMax}-character caption limit; platform skipped`);
      continue;
    }

    const title = limits.titleMax ? truncate(cleanString(fields['title']), limits.titleMax) : { text: '', truncated: false };
    let hashtags = normalizeHashtags(fields['hashtags'], limits.hashtagsMax);
    let hashtagLine = hashtags.length ? `\n\n${hashtags.join(' ')}` : '';
    if (hashtagLine.length + disclosureBlock.length > limits.captionMax) {
      warnings.push(`${platform}: hashtags dropped to keep the disclosures inside the limit`);
      hashtags = [];
      hashtagLine = '';
    }
    const room = limits.captionMax - disclosureBlock.length - hashtagLine.length;
    const body = truncate(cleanString(fields['caption']), room);
    if (title.truncated) warnings.push(`${platform}: title truncated to ${limits.titleMax} chars`);
    if (body.truncated) warnings.push(`${platform}: caption truncated to fit limit with disclosures`);

    // With an empty body the separators would lead the caption; drop them.
    const caption = `${body.text}${hashtagLine}${disclosureBlock}`.replace(/^\n+/, '');
    outputs[platform] = { title: title.text, caption, hashtags, requires_platform_ai_label: brief.ai_generated_visuals };
  }
  if (Object.keys(outputs).length === 0) throw new ModelOutputError('model output had none of the requested platforms');
  return { outputs, warnings };
}
