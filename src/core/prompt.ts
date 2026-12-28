// The system and user prompts. The model is told the exact JSON shape and every limit, and that
// disclosures are added by code, so it doesn't try to write its own.

import { platformLimits, type CaptionConfig } from '../config/platforms.js';
import type { Brief } from './brief.js';

export interface CaptionPrompt {
  system: string;
  user: string;
}

export function buildCaptionPrompt(brief: Brief, config: CaptionConfig): CaptionPrompt {
  const limits = brief.platforms
    .map((p) => {
      const l = platformLimits(config, p);
      if (!l) throw new Error(`unknown platform ${p}`);
      return `- ${p}: ${l.titleMax ? `title ≤ ${l.titleMax} chars, ` : ''}caption ≤ ${l.captionMax} chars, ≤ ${l.hashtagsMax} hashtags`;
    })
    .join('\n');

  const system = [
    'You write short-form video titles and captions.',
    'Return ONLY a JSON object. No markdown, no code fences, no commentary.',
    'Shape: {"<platform>": {"title": string, "caption": string, "hashtags": string[]}} with one key per requested platform.',
    'Use "" for title on platforms without titles. Hashtags are single words without spaces.',
    'Never invent statistics, results, testimonials or claims about products you were not given.',
    'Do not add disclosures; they are appended automatically.',
  ].join('\n');

  const user = [
    `Topic: ${brief.topic || brief.title}`,
    brief.title ? `Working title: ${brief.title}` : '',
    `Audience: ${brief.audience}`,
    `Tone: ${brief.tone}`,
    `What happens in the video: ${brief.video_summary}`,
    brief.cta ? `Call to action: ${brief.cta}` : '',
    `Platforms and limits:\n${limits}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { system, user };
}
