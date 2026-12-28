# ai-content-pipeline

[![ci](https://github.com/Undefinedx77/ai-content-pipeline/actions/workflows/ci.yml/badge.svg)](https://github.com/Undefinedx77/ai-content-pipeline/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Content brief in, platform-ready captions out.** A language model writes the words; code enforces everything that has to be exact: the JSON contract, each platform's limits, hashtag rules, and the AI and affiliate disclosures, which truncation can never cut off.

## The problem and who it's for

Short-form video creators and small brands publish the same video to YouTube, TikTok, Instagram and LinkedIn, each with its own title rules, caption limit and hashtag cap. A model can draft the captions, but models break the contract in predictable ways: JSON wrapped in a code fence, prose before the JSON, a title 18 characters over the limit. And the disclosures a sponsor or the FTC requires are the first thing a naive truncation cuts.

This pipeline puts a thin, tested layer of code around the model call:

1. **Validate the brief** (topic, video summary, platforms, AI-visuals and affiliate flags).
2. **Build a prompt** that states the JSON shape and every limit.
3. **Call a provider:** the offline mock (default), Gemini or OpenAI.
4. **Parse strictly**, then **enforce** limits, clean hashtags and append disclosures *inside* the limit.
5. **Write** `captions.json` and a content-calendar CSV, keyed by brief id so reruns update rows instead of duplicating them.

## Demo

> _Demo GIF goes here._

```text
$ npm run demo
brief-001  3 signs a house is a distressed-property opportunity
  youtube      272 chars  3 tags  title: "3 Listing Signals That Point to a Motivated Seller, and Why None of Them Is Enough on Its Own…"
             Days on market, price cuts and as-is language each tell you something about a seller. In …
  tiktok       146 chars  3 tags
             3 listing signals every new investor should know. Part two covers the math.
  warning: youtube: title truncated to 100 chars

brief-002  A compact desk setup for small spaces
  instagram    232 chars  5 tags
             Five desk accessories that make a small space work, with one honest pro and con for each.…
  youtube      138 chars  2 tags  title: "Compact Desk Setup: 5 Space-Saving Accessories, Honestly Reviewed"
             Every item shown in use, with a pro and a con on screen.

brief-003  How automated lead scoring works for local service businesses
  linkedin     240 chars  3 tags
             Most small service businesses have more prospects than time. A transparent scoring rubric…

3 of 3 briefs captioned with provider "mock". Wrote out/captions.json and out/content-calendar.csv (3 new, 0 updated).
Mock provider: canned model replies from examples/sample-data/. No network calls, no API keys.
```

The mock replies in [`examples/sample-data/mock-llm-responses.json`](examples/sample-data/mock-llm-responses.json) include the two failure modes that broke the June version of this caption writer: brief-001's reply is wrapped in a markdown code fence and has a 118-character YouTube title, and brief-003's reply has prose before the JSON. All sample data is synthetic.

## Architecture

```mermaid
flowchart LR
  B[briefs.json] --> N
  subgraph core ["src/core (pure; the model call is passed in)"]
    N[normalizeBrief] --> P[buildCaptionPrompt]
    X[extractJsonObject<br/>fences, prose, first balanced object] --> E[parseCaptionResponse<br/>limits · hashtags · disclosures]
  end
  P --> PR{LlmProvider}
  PR --> M[mock<br/>default, offline]
  PR --> G[gemini<br/>fetch + retries]
  PR --> O[openai<br/>fetch + retries]
  M --> X
  G --> X
  O --> X
  E --> J[captions.json]
  E --> C[content-calendar.csv]
```

The core never imports a provider. Providers implement one interface, `complete({ id, system, prompt, maxTokens }, signal) → string`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quickstart

Node 22.13 or newer (Node 22 or 24 LTS). The demo needs no keys, no accounts and no `.env` file.

```bash
git clone https://github.com/Undefinedx77/ai-content-pipeline.git
cd ai-content-pipeline
npm install
npm run demo
```

Your own briefs, offline first:

```bash
npm run acp -- prompt my-briefs.json                       # see exactly what the model will be asked
npm run acp -- captions my-briefs.json --mock-replies my-replies.json
```

With a cloud provider (variables in [`.env.example`](.env.example); set the model id from the provider's current docs):

```bash
export GEMINI_API_KEY=...  ACP_GEMINI_MODEL=...
npm run acp -- captions my-briefs.json --provider gemini --out out
```

A brief looks like the ones in [`examples/sample-data/content-briefs.sample.json`](examples/sample-data/content-briefs.sample.json). Platform limits can be overridden with `--platforms my-limits.json` (same shape as `CAPTION_CONFIG`, validated).

## Guarantees

| What | How it's enforced | Test |
|---|---|---|
| Disclosures are never cut | The body is truncated to `captionMax − disclosures − hashtags − separators`, then the disclosures are appended. If hashtags plus disclosures don't fit, hashtags go first. If a disclosure alone is longer than a platform's limit, that platform is skipped with a warning; it's never published without it. | A sweep over every platform, three disclosure sets and nine body lengths per platform, checking that the caption ends with the disclosures and never exceeds the limit |
| Limits hold | Titles and captions are cut at a word boundary with `…`; hashtags are capped per platform | Unit tests at every length from 0 to 30 |
| The JSON contract holds | The first balanced `{…}` that parses is used, skipping fences and prose before or after it. No usable JSON is a reported `model_error`, never a half-empty result | Fenced, prose-wrapped, braces in strings, broken-then-valid, no JSON |
| Model output can't pick the keys | Platform names come from the brief, checked against own keys of the config, so `constructor` or `__proto__` is never a platform | Brief and parser tests |
| `requires_platform_ai_label` | Passed through when the brief says the visuals are AI-generated, so the uploader sets the platform's own label | Golden and unit tests |

## Providers

| Provider | Default | Needs | Notes |
|---|---|---|---|
| `mock` | yes | nothing | Canned replies by brief id. Used by the demo and every test. |
| `gemini` | no | `GEMINI_API_KEY`, `ACP_GEMINI_MODEL` | REST `generateContent`, key in the `x-goog-api-key` header, JSON response mode. On Google's free tier, the terms allow Google to use inputs to improve its products, including human review. Don't send anything you wouldn't publish. |
| `openai` | no | `OPENAI_API_KEY`, `ACP_OPENAI_MODEL` | REST Chat Completions with `response_format: json_object` |

Cloud providers retry `429` and `5xx` up to 3 times with full-jitter backoff, honor `Retry-After`, time out after `ACP_TIMEOUT_MS`, and report errors without the key or the response body. Picking a provider without its variables stops with exit code 78 and names what's missing. **Both cloud adapters are tested against a stubbed `fetch` only; they haven't been run against the live APIs.** There are no LLM SDK dependencies.

## Verification results (synthetic sample data)

These numbers come from this repo's own test run on the synthetic samples, not from production use.

- **133 tests** in 9 files (vitest), all passing on Node 22. No test touches the network.
- **Golden parity on all 3 sample briefs**, two ways: platforms and warnings match the reference results file (pinned by SHA-256), and the prompts and every output field (titles, captions, hashtags, label flag) match the full output of the reference JavaScript module.
- **Coverage of `src/core`: 99.4% of lines, 98.2% of branches** (CI fails under 80%).

## Security and privacy

- Keys are read only from the environment, through a zod-validated config that names a missing variable and never prints a value. No key is in code, logs or errors; requests put the key in a header, never a URL.
- Model output is untrusted input: parsed strictly, length-capped, and never executed or used to pick object keys.
- CSV output neutralizes spreadsheet formulas.
- gitleaks and a sensitive-data scanner run in a pre-commit hook and in CI. See [SECURITY.md](SECURITY.md) and [SECURITY-AUDIT.md](SECURITY-AUDIT.md).

## Roadmap (not built)

These were part of the June 2026 content-system design. None of them is in this repo.

- **Faceless ad production:** brief → script → scene list → voice and stock or generated visuals, with the same "code owns the contract" layer around each model step.
- **Affiliate storefront:** a product feed with disclosure text attached per item, so captions and the storefront can't disagree.
- **YouTube uploader redesign:** streamed, resumable uploads so a video is never held in memory, with the AI label set from `requires_platform_ai_label`.

## How this was built

Built with Claude Code. Independently reviewed in a separate Claude session, and reviewed by Joey Al. Details in REVIEW-REPORT.md.

## License and contact

MIT. See [LICENSE](LICENSE).

Questions or project inquiries: see my GitHub profile.
