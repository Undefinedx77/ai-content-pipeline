# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-28

### Added

- Brief validation, prompt building, strict model-output parsing, and enforcement of limits, hashtags and disclosures.
- Providers: `mock` (default, offline), `gemini` and `openai` over `fetch`, with timeouts and retries on 429 and 5xx (honoring `Retry-After`).
- CLI: `captions`, `prompt`, `demo`. Output to `captions.json` and a content-calendar CSV, upserted by brief id.
- `--platforms` override file, validated by zod.
- Golden parity with the reference module on the sample briefs (full outputs), and a disclosure sweep test.

### Fixed (relative to the reference module)

- A caption could exceed its limit when the disclosures and hashtags filled it: a 0-character body budget was treated as "no limit".
- JSON extraction took everything up to the *last* `}`, so prose with a brace after the JSON broke parsing. It now uses the first balanced object that parses.
- `"constructor"` or `"__proto__"` was accepted as a platform.

### Requirements

- Node 22.13 or newer. CI tests Node 22 and 24.
