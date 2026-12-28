# Industry guide: captions, disclosures and AI labels

Practical notes, not legal advice. Rules change; check the current ones.

## Disclosures

- **Affiliate links and sponsorships (US):** the FTC expects a clear, conspicuous disclosure close to the claim, in words people understand. "As an Amazon Associate I earn from qualifying purchases" is the exact statement Amazon's program requires. Put it in the caption, not only in a link-in-bio page.
- **AI-generated or altered visuals:** YouTube, TikTok and Meta ask creators to label realistic synthetic media with their own built-in labels. This pipeline adds a text disclosure and sets `requires_platform_ai_label`, so whoever uploads remembers to set the platform label too. The text line doesn't replace the label.

## Limits

The defaults in `CAPTION_CONFIG` are conservative: YouTube title 100 characters, caption limits between 2,200 and 5,000, hashtag caps from 5 to 15. Platforms change these. Override them with `--platforms` rather than editing code.

## Claims

The system prompt tells the model never to invent statistics, results, testimonials or product claims. Review every caption anyway: the pipeline enforces format, not truth.

## Sending briefs to a model provider

A brief is sent to whichever provider you pick. On free tiers, some providers' terms allow them to use inputs to improve their products, including human review. Keep unreleased product details and personal data out of briefs, or use a paid tier whose terms say otherwise.
