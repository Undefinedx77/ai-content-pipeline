# Contributing

1. `npm install` (also points git at `.githooks/`, so the pre-commit hook runs gitleaks and the sensitive-data scanner).
   Install [gitleaks](https://github.com/gitleaks/gitleaks) 8.x, or set `GITLEAKS_BIN` to its path.
2. Make the change with a test. No test may call the network: stub `fetch` as in `tests/adapters/providers.test.ts`.
3. `npm run verify` runs typecheck, lint, tests with the coverage gate, and the scan.
4. Use conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).

**Adding a provider:** implement `LlmProvider` in `src/adapters/providers/`, read its settings through a zod schema in `src/config/env.ts`, reuse `postJson` for timeouts and retries, and add stubbed-fetch tests for the request shape, retries and every "no text" case.

**Changing caption rules:** the golden tests will fail if the output for the sample briefs changes. If the change is intended, explain it in `docs/DECISIONS.md`.

**Sample data must stay synthetic.** Private terms for the scanner go in `SCAN_DENYLIST` or a gitignored `.scan-denylist` file.
