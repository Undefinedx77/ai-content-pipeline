# Security policy

## Reporting a vulnerability

Please report it privately through GitHub: on this repository's **Security** tab, choose **Report a vulnerability**. Don't open a public issue for a security problem.

I aim to acknowledge reports within 7 days.

## Supported versions

Only the latest release on `main` receives fixes.

## What's in scope

- Handling of API keys (config loading, request headers, error messages)
- Parsing of model output, which is untrusted input
- The disclosure guarantee (a caption published without its required disclosure is a bug)
- CSV output, the sensitive-data scanner and its CI and pre-commit use

## Design notes

- Keys come only from the environment: `GEMINI_API_KEY`, `OPENAI_API_KEY`. They're validated at startup, sent in request headers, and never logged or included in errors. `.env.example` lists names only.
- Provider errors carry the provider name and HTTP status, not the response body, which can echo the prompt.
- Model output is never executed and never used to choose object keys.
- All data in `examples/` is synthetic.
