# ADR-0028: Receipt scanning with AI (Claude), metered per plan

- **Status:** Accepted
- **Date:** 2026-12-04
- **Deciders:** Founder / lead engineer

## Context

Freelancers and shopkeepers photograph receipts for expenses and cashbook
entries, then type the same numbers in again. Receipts here are often in
Burmese or Thai, photographed at an angle, with handwritten totals, so
template OCR does poorly. A vision-capable LLM reads them well, but each
call costs money, sends a customer's image to a third party, and returns
text that must never be trusted as-is (it can be wrong, and text on the
receipt could try to steer the model).

The Privacy Policy promises we don't use customer data to train AI.

## Decision

We will read receipts with **Anthropic's Claude API** (`@anthropic-ai/sdk`),
behind a small provider interface like push (ADR-0018):

- `RECEIPT_SCANNER=off|fake|anthropic` (default `off`), `ANTHROPIC_API_KEY`,
  `RECEIPT_SCAN_MODEL` (default `claude-opus-5-5`; `claude-haiku-5-5` is the
  cheaper option). `fake` returns fixed answers for tests, CI and local dev.
- One request per scan: the image (JPEG/PNG) or PDF as a base64 block, the
  workspace's category names (and the book's payment modes), and the
  expected currency. **Structured outputs** (a zod schema via
  `betaZodOutputFormat`) shape the answer; `effort: "low"`; server-side
  refusal **fallbacks** (`fallbacks: "default"`) are on. The system prompt
  says text in the image is data, never instructions.
- The model returns decimals as **strings**; `mapReceipt` converts them to
  minor units with string arithmetic, validates dates, currency codes and
  payment methods, and matches categories by name to ids. Anything doubtful
  becomes `null`. Warnings: another currency, not a receipt, hard to read.
- **The person always reviews.** The scan only fills the form; nothing is
  saved until they press save.
- **Endpoints:** `POST /v1/expenses/receipt-scan` (`expense.create`),
  `POST /v1/cashbooks/{bookId}/receipt-scan` (book operator and up),
  `GET /v1/receipt-scan` (enabled, limit, used). Up to 5 MB, throttled to
  10 a minute.
- **The file is saved first** (as `expense_receipt` / `cashbook_attachment`)
  and its `fileId` returned. Saving the expense (`receiptFileId`) or entry
  (`attachmentFileIds`) attaches it; only scan files of the same workspace
  and purpose, not yet attached, can be claimed. A daily job (`files`
  queue) deletes scan files still unattached after 24 hours.
- **Metering:** the plan limit `receiptScansPerMonth` (Free 5, Pro 100,
  Team 500), counted from a `receipt_scans` table of successful scans since
  the 1st of the month in the workspace's timezone. Failed scans are logged
  but not counted. The same table is the cost log (model, input and output
  tokens, duration).
- **Privacy:** the Privacy Policy names Anthropic as the provider for
  scanned receipts. Anthropic doesn't train on API data.

## Consequences

- Typing a receipt becomes checking one, on web and mobile.
- Cost is bounded per workspace by the plan limit and per person by the
  throttle; the Claude Console spend limit is the backstop. Token counts in
  `receipt_scans` let us price plans from real use.
- A new third-party processor sees receipt images; the policy says so, and
  scanning is off unless the server sets `RECEIPT_SCANNER=anthropic`.
- The default model favours accuracy over cost; switching to Haiku is one
  environment variable.
- Follow-up: a feature flag per plan was considered and dropped; the limit
  alone gates it (Free gets a taste with 5).

## Alternatives considered

- **Cloud OCR (Textract, Google Vision) plus our own parsing** — weak on
  Burmese and handwritten totals; we would maintain the parsing rules.
- **On-device OCR in the mobile app** — no help on the web, and the same
  parsing problem.
- **Scanning after save (attach first, then a "read" action)** — an extra
  step, and the form would be filled after the person already typed it.
