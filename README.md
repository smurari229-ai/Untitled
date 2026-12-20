# TaskPilot — AI Task Automation SaaS

Production-grade multi-tenant SaaS for automating repetitive Indian B2B tasks safely using deterministic rules, PII redaction, schema-enforced AI processing, and mandatory human-in-the-loop review.

## Included Workflows
1. **B2B Lead Verification** — Email domain checks, Indian `+91` phone normalization, GSTIN format check, batch deduplication, and qualification.
2. **Invoice & Payment Follow-Up** — GST-referenced overdue payment reminder drafts. Mandatory human review enforced before any outbound email or payment action.
3. **E-Commerce Catalog Cleanup** — Title cleanup, category mapping, unit/pack standardization, and HSN hints.

## Key Modules
- **Public Landing & INR Pricing** — Factual positioning (no guaranteed earnings claims), GST pricing breakdown, and compliance notice.
- **Role-Based Workspace** — Switchable personas (`OWNER`, `REVIEWER`, `DEVELOPER`, `SUPER_ADMIN`) with server-enforced RBAC and strict `org_id` tenant isolation.
- **Task Engine & CSV Intake Wizard** — CSV upload with column mapping, JSON/Form intake, 5-row preview, idempotency keys, rule engine, PII redaction, Gemini structured JSON output (`@google/genai`), retry handling, and DLQ routing.
- **Human Review Queue** — Risk filtering, keyboard navigation (`J`/`K`), side-by-side diff, inline output editor, mandatory audit reason, and bulk approval.
- **Billing & GST Invoices** — Immutable append-only credit ledger (`CREDIT`, `DEBIT`, `REFUND`, `ADJUSTMENT`), Razorpay test-mode checkout flow, CGST/SGST vs IGST calculation, and printable GST Tax Invoices (SAC `998314`).
- **Integrations, API Keys & Webhooks** — SHA-256 hashed API keys (`/api/v1/tasks`), SSRF-validated webhook URLs, and HMAC-SHA256 signed test pings.
- **DPDP Controls & Super Admin Ops** — Consent timestamps, retention window config, JSON archive export, append-only audit logs, tenant suspension, manual credit adjustments with mandatory reason, and DLQ replay.

## Environment Variables
See `.env.example` for `GEMINI_API_KEY`, `SESSION_SECRET`, and optional provider keys (`RAZORPAY_*`, `RESEND_API_KEY`, `DATABASE_URL`).

## Local Development
```bash
npm install
npm run dev
```

## Build & Start
```bash
npm run build
npm start
```

> **Note:** TaskPilot stores workspace state in `data/taskpilot-store.json` using atomic writes in this environment. Replace `server/db.ts` with PostgreSQL (with RLS enabled on `org_id`) when deploying behind a managed cluster.
