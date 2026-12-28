# Architecture

```
src/config/
  platforms.ts      CAPTION_CONFIG (limits, disclosure text) + its zod schema; platformLimits() own-key lookup
  env.ts            provider settings from the environment (zod; names variables, never values)
src/core/           pure; the model call is a function passed in
  brief.ts          normalizeBrief
  prompt.ts         buildCaptionPrompt
  parse.ts          extractJsonObject (first balanced object that parses)
  text.ts           normalizeHashtags, truncate
  captions.ts       parseCaptionResponse (limits, hashtags, disclosures inside the limit)
  pipeline.ts       captionBrief, briefId, toCalendarRow
  csv.ts            RFC 4180 writer/parser with formula neutralizing
src/adapters/
  providers/        provider.ts (interface), mock.ts, http.ts (timeout, retries), gemini.ts, openai.ts
  platforms-file.ts load and validate a --platforms override
  sink/             idempotent JSON and CSV sinks (upsert by id, atomic write, one write at a time)
  retry.ts          full-jitter backoff
src/cli/            acp captions | prompt | demo
```

## One brief

```mermaid
sequenceDiagram
  participant CLI
  participant Core as captionBrief
  participant P as LlmProvider
  CLI->>Core: raw brief, complete(), config
  Core->>Core: normalizeBrief → invalid? return { status: invalid }
  Core->>Core: buildCaptionPrompt
  Core->>P: complete({ id, system, prompt, maxTokens })
  P-->>Core: text (or ProviderError → propagates)
  Core->>Core: extractJsonObject → none? return { status: model_error }
  Core->>Core: per platform: title, hashtags, body budget, disclosures
  Core-->>CLI: { status: captioned, outputs, warnings }
  CLI->>CLI: upsert captions.json and content-calendar.csv by brief id
```

## The caption budget

For each platform:

```text
disclosureBlock = "\n\n" + disclosures joined by " "        (empty when none apply)
hashtagLine     = "\n\n" + hashtags joined by " "           (dropped if it and the disclosures don't fit)
body budget     = captionMax − disclosureBlock − hashtagLine
caption         = truncate(body, budget) + hashtagLine + disclosureBlock
```

If `disclosureBlock` alone is longer than `captionMax`, the platform is skipped with a warning. The reference module treated a budget of 0 as "no limit", so a caption could overflow; `truncate` here treats 0 as "nothing fits".

## Error handling

| Where | What happens |
|---|---|
| Invalid brief | `{ status: invalid, errors }`; the model is never called |
| Model reply with no usable JSON, or none of the requested platforms | `{ status: model_error }`; the run continues with the next brief; exit code 1 at the end |
| Provider failure after retries | `ProviderError` with the provider name and HTTP status only; exit code 1 |
| Missing provider variables, bad `--platforms` file | `ConfigError` naming every problem; exit code 78 |
| Bad arguments | usage message; exit code 2 |
