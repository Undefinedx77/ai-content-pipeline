# Review Report: ai-content-pipeline

## Status

| Review | Status |
|---|---|
| Self-review during the build (Claude Code) | Done, below |
| Independent review | Separate Claude session on commit `a8f1fcf`, 2026-12-27. Findings: 0. |
| Owner review (Joey Al) | Not yet recorded |
| Gemini review | Not done: the CLI's free sign-in no longer supports this client. Not claimed anywhere |

The README's "How this was built" line is: "Built with Claude Code. Independently reviewed in a separate Claude session. Details in REVIEW-REPORT.md." The owner review is added to it, and to this table, once Joey Al confirms he has read the README on GitHub.

## Phase 5 results (fresh clone, commit `ac19b82`)

| Check | Result |
|---|---|
| `npm ci`, `npm audit` | OK, 0 vulnerabilities |
| typecheck (strict), lint | OK |
| tests | 133 passed in 9 files, three runs, no flakes |
| coverage | all files 98.6% lines / 94.3% branches; `src/core` 99.4% / 98.2% (statements: 97.6% and 99.5%) |
| golden parity | 3/3 briefs on `expected-results.json` (platforms, warnings) and on the reference module's full outputs (prompts, titles, captions, hashtags, label flag) |
| `npm run demo`, also with an empty environment | OK, no keys, no network |
| built CLI (`npm run build`, `node dist/src/cli/index.js`) | OK |
| canary, gitleaks (git history), scanner with denylist, greps | CLEAN |

## Self-review findings

| ID | Finding | Fix | Status |
|---|---|---|---|
| R-01 | A bad `--platforms` file reported "Invalid key in record" without saying what was wrong with the key. | Key rule moved into a `superRefine` that names the key and the rule. Test checks the message. | Fixed |
| R-02 | File errors printed absolute paths, which would show a home folder in a screenshot or CI log. | File name only (also F-07). | Fixed |
| R-03 | The copied logger wasn't used. | Removed. | Fixed |

## Open items

- The owner review (Joey Al), not yet recorded.
- The cloud providers haven't been run against the live Gemini or OpenAI APIs (README says so).
- Demo GIF placeholder in the README.

## Fix pass (2026-12-27)

One pass of fixes before the owner's review, pushed as one push.

- Coverage label corrected: the figures reported as lines (99.5% core, 97.6% all files) were statements. Lines are 99.4% and 98.6%.
- Dependabot: the `actions/checkout` and `actions/setup-node` updates were merged after CI passed on each; the TypeScript 7 group PR was closed, and TypeScript major updates are now ignored in `.github/dependabot.yml` (see `docs/DECISIONS.md`).
- Gate re-run in a fresh clone at `7889586`: canary caught by all three tools, gitleaks on full history clean, scanner with the private denylist 0 findings, 133 tests passed, two repeat runs green, demo green with a normal and an empty environment.

## Independent review findings

None for this repository in the separate Claude session's review of commit `a8f1fcf` (2026-12-27).
