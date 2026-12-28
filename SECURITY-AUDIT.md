# Security Audit: ai-content-pipeline

Phase 3 (sanitize) and Phase 4 (build) audit, 2026-12-27. Every finding, its fix and its status. The gate for Phase 5 is zero open findings. **Open findings: 0.**

## Scope

| Destination | Source | Notes |
|---|---|---|
| `src/core/`, `src/config/platforms.ts` | reference pack `reference-logic/content-captions.mjs`, `shared.mjs` | Ported to TypeScript. Behavior kept (golden parity on full outputs), apart from the fixes F-02 to F-04 |
| `tests/unit/captions.test.ts`, `tests/unit/brief-pipeline.test.ts` | reference pack content tests | Ported to vitest, plus new tests for the fixes and a disclosure sweep |
| `tests/golden/reference-outputs.json` | generated once by running the reference module on the sample briefs | Full outputs used as a second golden file |
| `examples/sample-data/` (4 files), `examples/data-model/` (content calendar only) | reference pack `sample-data/`, `data-model/` | Unchanged copies. `expected-results.json` is byte-identical (SHA-256 `e241b7d2…7d93df1b`, pinned in a test). |
| `src/adapters/providers/` (mock, gemini, openai, http) | new | Written for this repo, tested against a stubbed `fetch` only |
| configs, `.githooks/`, CI, `scripts/scan-sensitive.ts`, `src/core/csv.ts`, `src/adapters/{sink,retry}` and their tests | `re-deal-intelligence` | Shared tooling, copied |

Deliberately **not** included: the June 2026 content-system code, prompts, channel names, uploaded videos, API keys, OAuth tokens or YouTube credentials, and no faceless-ad, storefront or uploader code (these are listed as a roadmap only).

## Checks run

| Check | Tool | Result |
|---|---|---|
| Canary first | random fake GitHub token planted in a scratch copy outside the repo | Caught by gitleaks, the scanner and `/usr/bin/grep`; the copy was deleted |
| Secrets, whole tree and then git history | gitleaks 8.30.1 `dir --redact`, `git --redact` | No leaks found |
| Sensitive-data rules + private denylist (13 terms) | `scripts/scan-sensitive.ts` | 0 findings |
| Key prefixes | `/usr/bin/grep -E` | 1 hit, the scanner's own rules |
| n8n cloud hosts, UUIDs, Google Drive/Docs URLs, IP addresses, home paths, hostname, username, phone numbers, real CA ZIP codes, scraping terms | grep | 0 |
| 32+ character hex | grep | 5, all public pins (action SHAs, gitleaks checksum, golden file hash), each `scan:allow` |
| 16-character mixed IDs | grep | 20, all code identifiers (`parseCaptionResponse`, `extractJsonObject`, …) |
| Emails | grep | 2, both in the scanner test, on reserved `example.*` domains |
| API-key-shaped literals in tests | review | None. The test key is built at run time from `'test-only-'` and repeated `k`s |
| Images, PDFs | `find` | None |

## Findings

| ID | Severity | Finding | Fix | Status |
|---|---|---|---|---|
| F-01 | Medium | **Keys could leak through errors.** A provider's error body can echo the request, and the underlying fetch error can carry request details. | `ProviderError` carries only the provider name and HTTP status. The fetch error isn't passed on. Config errors name the variable, never the value. Tests check that the fake key never appears in output or errors, and that the Gemini key isn't in the URL. | Fixed |
| F-02 | Medium | **A disclosure could be dropped or the limit overrun** (reference bug). `truncate(text, 0)` treated 0 as "no limit", so when disclosures and hashtags used the whole budget, the full body was kept and the caption went over the limit. | `truncate` treats 0 as "nothing fits". Hashtags are dropped before the disclosures are squeezed. A platform whose limit can't hold the disclosures is skipped with a warning. A sweep test checks every platform at nine body lengths with three disclosure sets. | Fixed |
| F-03 | Low | **Prototype keys accepted as platforms** (reference bug). `!config.platforms[p]` let `"constructor"` and similar names through validation. | `platformLimits()` checks own keys only, and the parser reads model output only for the brief's platforms, through `Object.hasOwn`. Tests for `constructor`, `__proto__`, `toString`. | Fixed |
| F-04 | Low | **Fragile JSON extraction** (reference bug). The reference took everything from the first `{` to the last `}`, so prose with a brace after the JSON broke parsing. | The first balanced object that parses is used, with strings and escapes handled. Tests for trailing braces, braces in strings, and a broken object followed by a valid one. | Fixed |
| F-05 | Low | **Untrusted model output size.** A runaway reply could be very large. | Provider requests cap `maxOutputTokens` / `max_completion_tokens` (1024 by default, 8192 at most); every output is cut to the platform limit before it's written. | Fixed |
| F-06 | Info | **Free-tier data terms.** On Google's free tier, inputs may be used to improve Google's products, including human review. | Stated in the README provider table, the Gemini adapter's header comment and `docs/INDUSTRY-GUIDE.md`. The mock provider is the default, and nothing is sent anywhere unless a cloud provider is chosen. | Documented |
| F-07 | Info | **Path disclosure in errors.** File errors could print an absolute home-folder path. | Error messages use the file name only. A CLI test checks that the temp folder path isn't in the error output. | Fixed |
| F-08 | Info | **Cloud adapters not live-tested.** | Stated in the README: they're tested against a stubbed `fetch` only. No live key was used during the build. | Documented |

## Residual risk

- Captions are checked for format, not truth. The prompt forbids invented claims, but a person must review every caption before it's published.
- Platform limits change. They're configurable and documented as conservative defaults.
