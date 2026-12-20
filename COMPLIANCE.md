# Compliance & Safety Disclaimer — TaskPilot

**Not Legal Advice:** This document describes technical safeguards implemented inside TaskPilot. It does not constitute legal, tax, or regulatory advice. Consult qualified counsel for GST, DPDP Act 2023, and industry-specific obligations.

## Prohibited Automation Policy
TaskPilot strictly prohibits and automatically blocks inputs matching:
- CAPTCHA bypass or solving
- Fake account creation
- Survey fraud, ad-clicking bots, or review fraud
- Crypto faucet automation
- Terms-of-Service violating scraping of third-party platforms

## Human-in-the-Loop Safeguards
Rows flagged as `OUTBOUND_ACTION`, `PAYMENT_RELATED`, `LOW_CONFIDENCE`, `HIGH_VALUE_INVOICE`, `MISSING_FIELDS`, or `DUPLICATE_ROW` never auto-deliver. They stop in `NEEDS_REVIEW` until an authorized reviewer approves or rejects them with a mandatory audit reason.

## DPDP-Aware Privacy Controls
- Explicit consent timestamp recorded during workspace signup.
- PII redaction masks emails, phone numbers, PAN, and Aadhaar-like 12-digit patterns before AI provider requests.
- Configurable tenant retention window (`dataRetentionDays`).
- Right-to-access full tenant data export (`/api/settings/export-data`).
- Append-only audit logs covering submissions, approvals, billing, API keys, webhooks, and admin adjustments.

## GST Billing Notes
- Paid plans calculate 18% GST (`SAC 998314`) as `CGST 9% + SGST 9%` for Karnataka intra-state billing and `IGST 18%` for inter-state billing.
- Credits are deducted strictly once per delivered row (`1 credit = 1 delivered row`). Failed system rows and reviewer-rejected rows incur zero credit charge.
