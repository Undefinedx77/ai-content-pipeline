// Public API. The core is pure apart from the model call you pass in.
export { normalizeBrief, type Brief, type BriefResult } from './core/brief.js';
export { buildCaptionPrompt, type CaptionPrompt } from './core/prompt.js';
export { extractJsonObject, ModelOutputError } from './core/parse.js';
export { parseCaptionResponse, disclosuresFor, type CaptionResult, type PlatformOutput } from './core/captions.js';
export { normalizeHashtags, truncate } from './core/text.js';
export { captionBrief, briefId, toCalendarRow, CALENDAR_COLUMNS, type BriefOutcome, type Complete, type CalendarRow } from './core/pipeline.js';
export { CAPTION_CONFIG, CaptionConfigSchema, platformLimits, type CaptionConfig, type PlatformLimits } from './config/platforms.js';
export type { LlmProvider, CompletionRequest } from './adapters/providers/provider.js';
