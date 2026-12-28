// Platform limits and disclosure text. Conservative defaults: platforms change their limits, so
// check each one before relying on these numbers. Override with a JSON file (acp --platforms FILE),
// validated here.

import { z } from 'zod';

export const PlatformLimitsSchema = z.strictObject({
  titleMax: z.number().int().min(0).max(1000),
  captionMax: z.number().int().min(1).max(100_000),
  hashtagsMax: z.number().int().min(0).max(100),
});

export const CaptionConfigSchema = z.strictObject({
  platforms: z.record(z.string(), PlatformLimitsSchema).superRefine((p, ctx) => {
    const names = Object.keys(p);
    if (names.length === 0) ctx.addIssue({ code: 'custom', message: 'at least one platform is required' });
    for (const name of names) {
      if (!/^[a-z][a-z0-9_-]{0,31}$/.test(name)) ctx.addIssue({ code: 'custom', path: [name], message: 'platform names are lowercase ids (a-z, 0-9, _ or -)' });
    }
  }),
  aiDisclosure: z.string().min(1).max(500),
  defaultAffiliateDisclosure: z.string().min(1).max(500),
});

export type PlatformLimits = z.infer<typeof PlatformLimitsSchema>;
export type CaptionConfig = z.infer<typeof CaptionConfigSchema>;

export const CAPTION_CONFIG: CaptionConfig = {
  platforms: {
    youtube: { titleMax: 100, captionMax: 5000, hashtagsMax: 15 },
    tiktok: { titleMax: 0, captionMax: 2200, hashtagsMax: 8 },
    instagram: { titleMax: 0, captionMax: 2200, hashtagsMax: 5 },
    linkedin: { titleMax: 0, captionMax: 3000, hashtagsMax: 5 },
  },
  aiDisclosure: 'Made with AI-generated visuals.',
  defaultAffiliateDisclosure: 'This post contains affiliate links. I may earn a commission from qualifying purchases at no extra cost to you.',
};

/** Own keys only, so "constructor" or "__proto__" is never mistaken for a platform. */
export function platformLimits(config: CaptionConfig, platform: string): PlatformLimits | undefined {
  return Object.hasOwn(config.platforms, platform) ? config.platforms[platform] : undefined;
}
