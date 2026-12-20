import { ArrowRight, Check, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { formatInr } from '../lib/api';
import type { PlanDefinition } from '../types';

interface LandingPageProps {
  plans: PlanDefinition[];
  onEnterWorkspace: (view?: string) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

const HERO_IMG = '/src/assets/images/taskpilot_hero_ops_1797802636396.jpg';
const WORKFLOW_IMG = '/src/assets/images/taskpilot_review_workflow_1797802633074.jpg';

export function LandingPage({ plans, onEnterWorkspace, onOpenAuth }: LandingPageProps) {
  const [heroImgOk, setHeroImgOk] = useState(true);
  const [workflowImgOk, setWorkflowImgOk] = useState(true);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E2E8F0]">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-[#0F172A] font-[var(--font-display)] whitespace-nowrap shrink-0"
          >
            TaskPilot
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]">
            <a href="#workflows" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Workflows
            </a>
            <a href="#how-it-works" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#pricing" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#compliance" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Compliance
            </a>
          </nav>

          <button
            onClick={() => onEnterWorkspace('dashboard')}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Workspace
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-[1200px] mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-8">
              <div className="space-y-5">
                <p className="text-xs font-medium text-[#475569] tracking-wide">
                  Built for Indian B2B Operations · INR &amp; GST Ready · DPDP-Aware Controls
                </p>
                <h1 className="text-[clamp(2.25rem,4vw,3.4rem)] leading-[1.08] font-bold tracking-tight text-[#0F172A]">
                  Automate repetitive business tasks with mandatory human review.
                </h1>
                <p className="text-base leading-relaxed text-[#475569] max-w-[58ch]">
                  Submit B2B leads, overdue invoices, or messy product catalogs via CSV, form, or REST API.
                  TaskPilot runs deterministic rules, redacts PII before calling AI, and holds low-confidence or
                  outbound actions for your team to approve.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => onEnterWorkspace('dashboard')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Try Live Workspace
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onOpenAuth('signup')}
                    className="px-5 py-2.5 text-sm font-medium text-[#0F172A] bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Create Free Trial Org
                  </button>
                </div>
                <p className="text-xs text-[#64748B]">
                  50 trial row credits · Pay only per delivered row · Zero charge on rejected or failed rows
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#E2E8F0]">
                {heroImgOk ? (
                  <img
                    src={HERO_IMG}
                    alt="Operations specialist reviewing structured business invoices at a desk in Bengaluru"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgOk(false)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#EFF6FF] to-[#E2E8F0] flex items-center justify-center p-10 text-center">
                    <div className="space-y-2">
                      <ShieldCheck className="w-10 h-10 text-[#1D4ED8] mx-auto" />
                      <p className="text-sm font-semibold text-[#0F172A]">TaskPilot Operations Workspace</p>
                      <p className="text-xs text-[#475569]">Rules + Structured AI + Human Approval</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-column quantitative operational row below hero split */}
          <div className="mt-12 pt-8 border-t border-[#E2E8F0] grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">1 Credit</p>
              <p className="text-xs text-[#475569] mt-1">Charged strictly per delivered task row</p>
            </div>
            <div>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">100%</p>
              <p className="text-xs text-[#475569] mt-1">Outbound &amp; payment drafts held for review</p>
            </div>
            <div>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">18% GST</p>
              <p className="text-xs text-[#475569] mt-1">CGST/SGST or IGST tax invoice generation</p>
            </div>
            <div>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">SHA-256</p>
              <p className="text-xs text-[#475569] mt-1">Hashed API keys &amp; HMAC-signed webhooks</p>
            </div>
          </div>
        </section>

        {/* Core Workflows — Asymmetric Editorial Layout */}
        <section id="workflows" className="bg-white border-y border-[#E2E8F0] py-20">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="text-3xl font-bold tracking-tight text-[#0F172A]">
                Three ready-to-run automation templates
              </h2>
              <p className="text-sm text-[#475569] mt-3 leading-relaxed">
                Each workflow combines deterministic validation checks with schema-enforced AI outputs and
                configurable confidence thresholds. Custom JSON templates are available on Growth and Enterprise.
              </p>
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 p-7 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <p className="text-xs font-medium text-[#1D4ED8]">01. Revenue Operations</p>
                  <h3 className="text-xl font-semibold text-[#0F172A]">B2B Lead Verification</h3>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    Validates corporate vs. personal email domains, normalizes Indian +91 mobile numbers, checks
                    GSTIN format syntax, removes batch duplicates, and classifies lead segment before CRM import.
                  </p>
                </div>
                <div className="pt-4 border-t border-[#E2E8F0] flex items-center justify-between gap-4 text-xs text-[#475569]">
                  <span>Input: Company, email, phone, GSTIN</span>
                  <button
                    onClick={() => onEnterWorkspace('new-task')}
                    className="font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Run with sample CSV
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 p-7 rounded-xl border border-[#E2E8F0] bg-white flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <p className="text-xs font-medium text-[#B45309]">02. Finance &amp; Receivables</p>
                  <h3 className="text-xl font-semibold text-[#0F172A]">Invoice &amp; Payment Follow-Up</h3>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    Drafts courteous, GST-referenced payment reminders sorted by overdue aging. Every row is
                    forced into the human review queue before sending or triggering payment workflows.
                  </p>
                </div>
                <p className="pt-4 border-t border-[#E2E8F0] text-xs text-[#475569]">
                  Mandatory human approval · High-value invoice flag (&gt; ₹50,000)
                </p>
              </div>

              <div className="lg:col-span-5 rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#E2E8F0] min-h-[220px]">
                {workflowImgOk ? (
                  <img
                    src={WORKFLOW_IMG}
                    alt="Structured business ledger sheets and tablet representing review approval workflows"
                    referrerPolicy="no-referrer"
                    onError={() => setWorkflowImgOk(false)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-[#EFF6FF] flex items-center justify-center p-6 text-sm text-[#1E3A8A]">
                    Structured Approval Ledger
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 p-7 rounded-xl border border-[#E2E8F0] bg-white flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <p className="text-xs font-medium text-[#1D4ED8]">03. Marketplace Ops</p>
                  <h3 className="text-xl font-semibold text-[#0F172A]">E-Commerce Catalog Cleanup</h3>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    Removes promotional spam phrases from raw SKU titles, normalizes unit/pack sizes, maps
                    product categories, and suggests 4-digit HSN hints flagged for accountant confirmation.
                  </p>
                </div>
                <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center gap-4 text-xs text-[#475569]">
                  <span>CSV export with formula-injection protection</span>
                  <span aria-hidden="true">·</span>
                  <span>Signed JSON webhook delivery</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="max-w-2xl mb-12">
            <h2 className="text-3xl font-bold tracking-tight text-[#0F172A]">
              How a row moves safely from intake to ledger
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01',
                title: 'Validate & Redact',
                body: 'Checks required fields, blocks prohibited keywords, detects duplicates, and masks emails, phones, PAN, and Aadhaar-like patterns before calling AI.',
              },
              {
                num: '02',
                title: 'Structured AI Step',
                body: 'Invokes the server-side model with JSON Schema enforcement, tracks token cost in paise, and retries failures before moving to the DLQ.',
              },
              {
                num: '03',
                title: 'Route by Risk',
                body: 'Combines rule score, model confidence, and completeness. Low-confidence, outbound email, and payment rows always stop at Needs Review.',
              },
              {
                num: '04',
                title: 'Deliver & Bill',
                body: 'Outputs export to CSV or signed webhooks. The immutable credit ledger debits 1 credit only after final delivery; rejected rows cost ₹0.',
              },
            ].map((step) => (
              <div key={step.num} className="pt-5 border-t border-[#CBD5E1] space-y-2.5">
                <span className="font-mono text-xs font-semibold text-[#1D4ED8]">{step.num}</span>
                <h3 className="text-base font-semibold text-[#0F172A]">{step.title}</h3>
                <p className="text-sm text-[#475569] leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="bg-white border-y border-[#E2E8F0] py-20">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="text-3xl font-bold tracking-tight text-[#0F172A]">
                Transparent INR pricing per delivered row
              </h2>
              <p className="text-sm text-[#475569] mt-3">
                All paid plans are billed in INR plus 18% GST (CGST 9% + SGST 9% within Karnataka, or IGST 18%
                inter-state). Failed system rows are auto-refunded.
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
              {plans.map((plan) => {
                const isHighlight = plan.id === 'growth';
                return (
                  <div
                    key={plan.id}
                    className={`p-6 rounded-xl border flex flex-col justify-between gap-6 ${
                      isHighlight ? 'border-[#1D4ED8] bg-[#EFF6FF]/40' : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <div className="space-y-4">
                      <div>
                        <h3 className="text-lg font-semibold text-[#0F172A]">{plan.name}</h3>
                        <p className="text-xs text-[#64748B] mt-0.5">{plan.audience}</p>
                      </div>
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-bold font-mono tabular-nums text-[#0F172A]">
                          {plan.priceInr === 0 ? '₹0' : formatInr(plan.priceInr)}
                        </span>
                        <span className="text-xs text-[#64748B]">/ month</span>
                      </div>
                      <div className="text-xs text-[#475569] pt-3 border-t border-[#E2E8F0] space-y-1">
                        <p className="font-mono tabular-nums">{plan.credits.toLocaleString('en-IN')} credits included</p>
                        <p>{plan.seats} team seats · {plan.exports}</p>
                      </div>
                      <ul className="space-y-2 text-xs text-[#334155]">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-[#15803D] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      onClick={() => onEnterWorkspace('billing')}
                      className={`w-full py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                        isHighlight
                          ? 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                          : 'bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      {plan.priceInr === 0 ? 'Start Free Trial' : `Select ${plan.name}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Compliance & Safety Notice */}
        <section id="compliance" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="grid lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-3">
              <h2 className="text-2xl font-bold tracking-tight text-[#0F172A]">
                Safety rules &amp; DPDP-aware compliance
              </h2>
              <p className="text-sm text-[#475569] leading-relaxed">
                TaskPilot is designed strictly for legitimate internal business operations using customer-owned
                data and official APIs. It is not legal advice; consult qualified counsel for statutory GST and
                DPDP compliance obligations.
              </p>
            </div>
            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-6 text-sm">
              <div className="p-5 rounded-xl border border-[#E2E8F0] bg-white space-y-2">
                <h3 className="font-semibold text-[#0F172A]">Prohibited Automation</h3>
                <p className="text-xs text-[#475569] leading-relaxed">
                  Inputs referencing CAPTCHA bypass, fake account creation, survey/review fraud, ad clicking,
                  crypto faucets, or ToS-violating third-party scraping are automatically rejected by the rules
                  engine and logged to the audit trail.
                </p>
              </div>
              <div className="p-5 rounded-xl border border-[#E2E8F0] bg-white space-y-2">
                <h3 className="font-semibold text-[#0F172A]">Privacy &amp; Data Controls</h3>
                <p className="text-xs text-[#475569] leading-relaxed">
                  Includes explicit consent timestamps on signup, PII masking before AI requests, configurable
                  retention windows, right-to-export JSON archives, and tenant-scoped access controls across
                  every API endpoint.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white py-8">
        <div className="max-w-[1200px] mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#64748B]">
          <span>TaskPilot Automation Technologies Pvt. Ltd. · Bengaluru, Karnataka</span>
          <div className="flex items-center gap-6">
            <button onClick={() => onOpenAuth('login')} className="hover:text-[#0F172A] cursor-pointer">
              Sign In
            </button>
            <button onClick={() => onEnterWorkspace('dashboard')} className="hover:text-[#0F172A] cursor-pointer">
              Workspace
            </button>
            <a href="#compliance" className="hover:text-[#0F172A]">
              Compliance Disclaimer
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
