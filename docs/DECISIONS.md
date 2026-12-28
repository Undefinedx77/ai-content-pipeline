# Decisions

## ADR-001: The model writes words; code owns the contract

**Decision.** Limits, hashtags and disclosures are enforced after the model call, in code, whatever the model returns. The prompt states them too, but nothing relies on the model following it.
**Why.** In June the caption writer broke when the model wrapped its JSON in a code fence. Models also overshoot limits and add their own disclosures. Rules that must hold can't depend on a model's mood.
**Cost.** Captions can come back trimmed; the warning says so.

## ADR-002: Disclosures are budgeted first

**Decision.** The body gets what's left after disclosures and hashtags. Hashtags are dropped before a disclosure is touched, and a platform whose limit can't hold the disclosures is skipped.
**Why.** An affiliate or AI disclosure that's cut off is the same as none. FTC guidance and platform rules require them to be clear and present.
**Cost.** A very long sponsor disclosure can crowd out the caption on short-limit platforms.

## ADR-003: Providers behind one small interface, no SDKs

**Decision.** `LlmProvider.complete()` takes a system prompt, a user prompt and a token cap, and returns text. Gemini and OpenAI are about 40 lines each over `fetch`.
**Why.** The pipeline needs one call. SDKs bring their own retries, types and update cadence; a plain REST call is easy to read, to stub in tests and to swap.
**Cost.** New provider features (structured output schemas, streaming) need manual work.

## ADR-004: The mock provider is the default

**Decision.** With no flags, the pipeline uses canned replies. A cloud provider has to be asked for, and stops at startup if its variables are missing.
**Why.** The demo, the tests and CI must run with no keys and no network. A tool that silently calls a paid API when someone runs it to see what it does is a bad surprise.
**Cost.** One flag to use a real model.

## ADR-005: No default model ids

**Decision.** `ACP_GEMINI_MODEL` and `ACP_OPENAI_MODEL` are required when their provider is used.
**Why.** Model names are retired often. A baked-in default would go stale and fail in a confusing way.
**Cost.** One more variable to set.

## ADR-006: Shared helpers are copied

`csv.ts`, the file sinks, `retry.ts` and the scanner are copied from `re-deal-intelligence` with their tests, so this repo installs and runs on its own.

## ADR-007: Node 22.13 or newer, Vitest 5

Same tooling floor as the other repos. Node 20 reached end of life in April 2026. Node 22's `AbortSignal.any` and `AbortSignal.timeout` are used for cancellation.

## ADR-008: TypeScript major updates wait for typescript-eslint

Dependabot ignores TypeScript major versions (`.github/dependabot.yml`): the TypeScript 7 update failed `npm ci` because typescript-eslint 8.77 doesn't support it yet, so a major moves only by hand, once the linter does.

## ADR-009: @types/node follows the lowest supported Node

Dependabot ignores major `@types/node` updates, so the types match Node 22 (the `engines` floor) and code can't use APIs that Node 22 lacks.
