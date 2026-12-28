// Brief → prompt → model → parsed captions. The model call is passed in, so the core never
// imports a provider and tests run without a network.

import { createHash } from 'node:crypto';
import type { CaptionConfig } from '../config/platforms.js';
import { normalizeBrief, type Brief } from './brief.js';
import { parseCaptionResponse, type PlatformOutput } from './captions.js';
import { ModelOutputError } from './parse.js';
import { buildCaptionPrompt } from './prompt.js';

export type Complete = (req: { id: string; system: string; prompt: string; maxTokens: number }) => Promise<string>;

export type BriefOutcome =
  | { status: 'captioned'; id: string; brief: Brief; outputs: Record<string, PlatformOutput>; warnings: string[] }
  | { status: 'invalid'; id: string; errors: string[] }
  | { status: 'model_error'; id: string; brief: Brief; errors: string[] };

/** The brief's own id, or a stable one from its title and topic, so reruns update the same row. */
export function briefId(brief: Pick<Brief, 'id' | 'title' | 'topic'>): string {
  if (brief.id) return brief.id;
  return `brief-${createHash('sha256').update(`${brief.title}|${brief.topic}`).digest('hex').slice(0, 12)}`;
}

export const MAX_TOKENS = 1024;

export async function captionBrief(raw: unknown, complete: Complete, config: CaptionConfig): Promise<BriefOutcome> {
  const n = normalizeBrief(raw, config);
  const id = briefId(n.brief);
  if (!n.ok) return { status: 'invalid', id, errors: n.errors };
  const prompt = buildCaptionPrompt(n.brief, config);
  const text = await complete({ id, system: prompt.system, prompt: prompt.user, maxTokens: MAX_TOKENS });
  try {
    const { outputs, warnings } = parseCaptionResponse(text, n.brief, config);
    return { status: 'captioned', id, brief: n.brief, outputs, warnings };
  } catch (error) {
    if (error instanceof ModelOutputError) return { status: 'model_error', id, brief: n.brief, errors: [`model output unusable: ${error.message}`] };
    throw error;
  }
}

export const CALENDAR_COLUMNS = ['Brief ID', 'Title', 'Topic', 'Platforms', 'Status', 'AI Visuals', 'Affiliate Links', 'Publish Date', 'Caption Warnings'] as const;
export type CalendarRow = Record<(typeof CALENDAR_COLUMNS)[number], string>;

/** A row for the content calendar (examples/data-model/schemas.json, content_calendar). */
export function toCalendarRow(o: Extract<BriefOutcome, { status: 'captioned' }>): CalendarRow {
  return {
    'Brief ID': o.id,
    Title: o.brief.title,
    Topic: o.brief.topic,
    Platforms: Object.keys(o.outputs).join(', '),
    Status: 'Captioned',
    'AI Visuals': o.brief.ai_generated_visuals ? 'Yes' : 'No',
    'Affiliate Links': o.brief.contains_affiliate_links ? 'Yes' : 'No',
    'Publish Date': '',
    'Caption Warnings': o.warnings.join('; '),
  };
}
