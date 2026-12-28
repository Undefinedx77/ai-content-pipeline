// Validate a content brief. Error messages match the reference module, so callers that matched
// on them keep working.

import { platformLimits, type CaptionConfig } from '../config/platforms.js';
import { cleanString } from './shared.js';

export interface Brief {
  id: string;
  title: string;
  topic: string;
  audience: string;
  tone: string;
  video_summary: string;
  cta: string;
  platforms: string[];
  ai_generated_visuals: boolean;
  contains_affiliate_links: boolean;
  affiliate_disclosure: string;
}

export type BriefResult = { ok: true; brief: Brief } | { ok: false; brief: Brief; errors: string[] };

export function normalizeBrief(raw: unknown, config: CaptionConfig): BriefResult {
  const input: Record<string, unknown> = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const platformsIn: unknown[] = Array.isArray(input['platforms']) ? input['platforms'] : cleanString(input['platforms']).split(',');
  const platforms = [...new Set(platformsIn.map((p) => cleanString(String(p)).toLowerCase()).filter(Boolean))];
  const known = (p: string) => platformLimits(config, p) !== undefined;

  const brief: Brief = {
    id: cleanString(input['id']),
    title: cleanString(input['title']),
    topic: cleanString(input['topic']),
    audience: cleanString(input['audience']) || 'general audience',
    tone: cleanString(input['tone']) || 'clear, friendly, specific',
    video_summary: cleanString(input['video_summary']),
    cta: cleanString(input['cta']),
    platforms: platforms.filter(known),
    ai_generated_visuals: input['ai_generated_visuals'] === true,
    contains_affiliate_links: input['contains_affiliate_links'] === true,
    affiliate_disclosure: cleanString(input['affiliate_disclosure']),
  };

  const errors: string[] = [];
  const unknown = platforms.filter((p) => !known(p));
  if (!brief.topic && !brief.title) errors.push('topic or title is required');
  if (!brief.video_summary) errors.push('video_summary is required');
  if (brief.platforms.length === 0) errors.push(`platforms must include at least one of: ${Object.keys(config.platforms).join(', ')}`);
  if (unknown.length) errors.push(`unsupported platforms: ${unknown.join(', ')}`);
  if (brief.affiliate_disclosure.length > 500) errors.push('affiliate_disclosure must be 500 characters or fewer');

  return errors.length === 0 ? { ok: true, brief } : { ok: false, brief, errors };
}
