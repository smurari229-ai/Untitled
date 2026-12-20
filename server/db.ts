import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AuditLogEntry,
  CreditLedgerEntry,
  DatabaseSchema,
  PlanDefinition,
  PlanId,
  PublicUser,
  Role,
} from '../src/types';

export const SUPPLIER_STATE = 'Karnataka';
export const SUPPLIER_GSTIN = '29AABCT8421P1Z8';
export const SUPPLIER_LEGAL_NAME = 'TaskPilot Automation Technologies Pvt. Ltd.';
export const SUPPLIER_ADDRESS = 'Indiranagar 100 Feet Road, Bengaluru, Karnataka 560038';

export const PLANS: PlanDefinition[] = [
  {
    id: 'free_trial',
    name: 'Free Trial',
    audience: 'For evaluating workflows',
    priceInr: 0,
    credits: 50,
    seats: 1,
    templatesLimit: 1,
    exports: 'Dashboard viewer only',
    support: 'Email documentation',
    features: [
      '50 task-row credits included',
      '1 team seat and 1 active template',
      'Mandatory human-in-the-loop review queue',
      'Basic audit trail (30-day retention)',
    ],
  },
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For early-stage ops teams',
    priceInr: 999,
    credits: 500,
    seats: 3,
    templatesLimit: null,
    exports: 'CSV export + signed JSON',
    support: 'Standard email support',
    features: [
      '500 task-row credits per month',
      '3 team seats with RBAC roles',
      'All 3 default workflow templates',
      'CSV export with formula-injection guard',
      'GST tax invoice generated automatically',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    audience: 'For scaling Indian SMEs',
    priceInr: 4999,
    credits: 3000,
    seats: 10,
    templatesLimit: null,
    exports: 'CSV, Google Sheets & HMAC webhooks',
    support: 'Priority email & Slack support',
    features: [
      '3,000 task-row credits per month',
      '10 team seats and custom templates',
      'REST API keys with idempotency support',
      'HMAC-SHA256 signed webhooks & DLQ replay',
      'DPDP retention & automated purge controls',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    audience: 'For high-volume operations',
    priceInr: 14999,
    credits: 12000,
    seats: 50,
    templatesLimit: null,
    exports: 'All delivery channels + S3 signed URLs',
    support: 'Dedicated onboarding engineer',
    features: [
      '12,000 task-row credits per month',
      '50 team seats & SSO readiness',
      'Custom confidence thresholds & cost ceilings',
      'Dedicated data retention policy & DPDP export',
      'Quarterly security & rule-eval review',
    ],
  },
];

export function getPlan(planId: PlanId): PlanDefinition {
  return PLANS.find((p) => p.id === planId) ?? PLANS[0];
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function nowIso(minutesAgo = 0): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

function buildSeedData(): DatabaseSchema {
  const org1Id = 'org_vardaan';
  const org2Id = 'org_sahyadri';

  const ownerId = 'usr_ananya';
  const reviewerId = 'usr_rohan';
  const devId = 'usr_vikram';
  const adminId = 'usr_super';

  const defaultHash = hashPassword('TaskPilot@2026');

  const tplLeadId = 'tpl_lead_verify';
  const tplInvoiceId = 'tpl_invoice_followup';
  const tplCatalogId = 'tpl_catalog_cleanup';

  return {
    organizations: [
      {
        id: org1Id,
        name: 'Vardaan Traders Pvt. Ltd.',
        slug: 'vardaan-traders',
        plan: 'growth',
        state: 'Karnataka',
        gstin: '29AABCV4821F1Z5',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        aiProvider: 'gemini',
        dataRetentionDays: 90,
        consentRecordedAt: nowIso(43200),
        status: 'active',
        approvalPolicy: {
          autoApproveThreshold: 0.85,
          mandatoryReviewActions: ['send_email', 'send_payment', 'external_webhook'],
          maxCostPerRowPaise: 50,
          retryMaxAttempts: 3,
          redactPiiBeforeAi: true,
          allowAutoDeliver: true,
        },
        createdAt: nowIso(43200),
        updatedAt: nowIso(120),
      },
      {
        id: org2Id,
        name: 'Sahyadri Apparel LLP',
        slug: 'sahyadri-apparel',
        plan: 'starter',
        state: 'Maharashtra',
        gstin: '27AADCS8891K1Z2',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        aiProvider: 'gemini',
        dataRetentionDays: 60,
        consentRecordedAt: nowIso(28800),
        status: 'active',
        approvalPolicy: {
          autoApproveThreshold: 0.9,
          mandatoryReviewActions: ['send_email', 'send_payment'],
          maxCostPerRowPaise: 40,
          retryMaxAttempts: 3,
          redactPiiBeforeAi: true,
          allowAutoDeliver: true,
        },
        createdAt: nowIso(28800),
        updatedAt: nowIso(420),
      },
    ],
    users: [
      {
        id: ownerId,
        email: 'ananya@vardaantraders.in',
        name: 'Ananya Deshmukh',
        passwordHash: defaultHash,
        mfaEnabled: true,
        status: 'active',
        createdAt: nowIso(43200),
      },
      {
        id: reviewerId,
        email: 'rohan@vardaantraders.in',
        name: 'Rohan Kulkarni',
        passwordHash: defaultHash,
        mfaEnabled: false,
        status: 'active',
        createdAt: nowIso(39000),
      },
      {
        id: devId,
        email: 'vikram@vardaantraders.in',
        name: 'Vikram Nair',
        passwordHash: defaultHash,
        mfaEnabled: true,
        status: 'active',
        createdAt: nowIso(35000),
      },
      {
        id: adminId,
        email: 'ops@taskpilot.in',
        name: 'Meera Iyer',
        passwordHash: defaultHash,
        mfaEnabled: true,
        status: 'active',
        createdAt: nowIso(60000),
      },
    ],
    memberships: [
      { id: 'mem_1', userId: ownerId, orgId: org1Id, role: 'OWNER', createdAt: nowIso(43200) },
      { id: 'mem_2', userId: reviewerId, orgId: org1Id, role: 'REVIEWER', createdAt: nowIso(39000) },
      { id: 'mem_3', userId: devId, orgId: org1Id, role: 'DEVELOPER', createdAt: nowIso(35000) },
      { id: 'mem_4', userId: adminId, orgId: org1Id, role: 'SUPER_ADMIN', createdAt: nowIso(60000) },
      { id: 'mem_5', userId: adminId, orgId: org2Id, role: 'SUPER_ADMIN', createdAt: nowIso(28800) },
    ],
    invitations: [
      {
        id: 'inv_1',
        orgId: org1Id,
        email: 'priya.finance@vardaantraders.in',
        role: 'REVIEWER',
        status: 'pending',
        token: 'tp_inv_7f9a2d11',
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        createdAt: nowIso(720),
      },
    ],
    taskTemplates: [
      {
        id: tplLeadId,
        orgId: org1Id,
        key: 'lead_verification',
        name: 'B2B Lead Verification',
        category: 'lead_verification',
        description:
          'Checks company email domains, Indian phone & GSTIN format, deduplicates entries, and assigns B2B qualification with risk notes.',
        helperHi: 'Company email, phone aur GSTIN verify karke qualified B2B leads alag karta hai.',
        inputSchema: [
          { name: 'company_name', label: 'Company Name', type: 'string', required: true },
          { name: 'contact_name', label: 'Contact Name', type: 'string', required: true },
          { name: 'email', label: 'Work Email', type: 'email', required: true },
          { name: 'phone', label: 'Phone (+91)', type: 'phone', required: false },
          { name: 'gstin', label: 'GSTIN', type: 'gstin', required: false },
          { name: 'city', label: 'City', type: 'string', required: false },
        ],
        outputSchema: [
          { name: 'qualification', label: 'Qualification', type: 'string', required: true },
          { name: 'segment', label: 'Segment', type: 'string', required: true },
          { name: 'normalized_phone', label: 'Normalized Phone', type: 'string', required: false },
          { name: 'summary', label: 'Review Note', type: 'string', required: true },
        ],
        rulesConfig: {
          checkDuplicates: true,
          requireBusinessEmail: true,
          validateIndianPhone: true,
          validateGstin: true,
          blockForbiddenKeywords: true,
        },
        aiPrompt:
          'Assess the B2B lead quality for an Indian supplier. Classify qualification as Qualified, Needs Manual Check, or Disqualified. Identify segment (Enterprise, Mid-Market, SME, Distributor) and provide one concise factual review note. Never invent facts not present in the row.',
        isOutboundAction: false,
        isPaymentRelated: false,
        defaultConfidenceThreshold: 0.85,
        version: 2,
        createdAt: nowIso(30000),
        updatedAt: nowIso(1440),
      },
      {
        id: tplInvoiceId,
        orgId: org1Id,
        key: 'invoice_followup',
        name: 'Invoice & Payment Follow-Up',
        category: 'invoice_followup',
        description:
          'Drafts polite, GST-aware overdue payment reminder messages. Always routes to human review before any outbound email or payment action.',
        helperHi: 'Pending invoice ke liye polite reminder draft banata hai. Bhejne se pehle human approval zaroori hai.',
        inputSchema: [
          { name: 'customer_name', label: 'Customer Name', type: 'string', required: true },
          { name: 'invoice_number', label: 'Invoice Number', type: 'string', required: true },
          { name: 'amount_inr', label: 'Amount (INR)', type: 'number', required: true },
          { name: 'due_date', label: 'Due Date', type: 'string', required: true },
          { name: 'days_overdue', label: 'Days Overdue', type: 'number', required: true },
          { name: 'contact_email', label: 'Billing Email', type: 'email', required: true },
        ],
        outputSchema: [
          { name: 'urgency', label: 'Urgency', type: 'string', required: true },
          { name: 'subject_line', label: 'Email Subject', type: 'string', required: true },
          { name: 'draft_message', label: 'Draft Reminder', type: 'string', required: true },
          { name: 'next_step', label: 'Suggested Next Step', type: 'string', required: true },
        ],
        rulesConfig: {
          checkDuplicates: true,
          requireBusinessEmail: false,
          validateIndianPhone: false,
          validateGstin: false,
          blockForbiddenKeywords: true,
        },
        aiPrompt:
          'Draft a courteous, professional Indian B2B payment reminder email referencing the invoice number, INR amount, and days overdue. Keep tone calm and respectful. Escalate urgency appropriately (>30 days = High, 8-30 days = Medium, <=7 days = Low).',
        isOutboundAction: true,
        isPaymentRelated: true,
        defaultConfidenceThreshold: 0.92,
        version: 1,
        createdAt: nowIso(25000),
        updatedAt: nowIso(2880),
      },
      {
        id: tplCatalogId,
        orgId: org1Id,
        key: 'catalog_cleanup',
        name: 'E-Commerce Catalog Cleanup',
        category: 'catalog_cleanup',
        description:
          'Standardizes messy SKU titles, extracts category and unit attributes, suggests HSN group, and flags missing or inconsistent specs.',
        helperHi: 'Product title, category, unit aur HSN suggestion clean karke standardized catalog banata hai.',
        inputSchema: [
          { name: 'sku', label: 'SKU', type: 'string', required: true },
          { name: 'raw_title', label: 'Raw Product Title', type: 'string', required: true },
          { name: 'brand', label: 'Brand', type: 'string', required: false },
          { name: 'price_inr', label: 'Price (INR)', type: 'number', required: true },
          { name: 'raw_specs', label: 'Specs / Notes', type: 'string', required: false },
        ],
        outputSchema: [
          { name: 'clean_title', label: 'Cleaned Title', type: 'string', required: true },
          { name: 'category', label: 'Category', type: 'string', required: true },
          { name: 'unit_pack', label: 'Unit / Pack', type: 'string', required: true },
          { name: 'hsn_hint', label: 'HSN Hint', type: 'string', required: false },
        ],
        rulesConfig: {
          checkDuplicates: true,
          requireBusinessEmail: false,
          validateIndianPhone: false,
          validateGstin: false,
          blockForbiddenKeywords: true,
        },
        aiPrompt:
          'Clean the product title to concise title case without promotional spam words. Extract a clean category, unit/pack size, and probable 4-digit HSN hint (mark as hint for accountant verification).',
        isOutboundAction: false,
        isPaymentRelated: false,
        defaultConfidenceThreshold: 0.85,
        version: 1,
        createdAt: nowIso(20000),
        updatedAt: nowIso(3600),
      },
      {
        id: 'tpl_sahyadri_catalog',
        orgId: org2Id,
        key: 'catalog_cleanup',
        name: 'Apparel SKU Cleanup',
        category: 'catalog_cleanup',
        description: 'Cleans garment titles, fabric specs, and size packs for marketplace feeds.',
        helperHi: 'Garment SKU aur size info standardize karta hai.',
        inputSchema: [
          { name: 'sku', label: 'SKU', type: 'string', required: true },
          { name: 'raw_title', label: 'Raw Title', type: 'string', required: true },
        ],
        outputSchema: [
          { name: 'clean_title', label: 'Clean Title', type: 'string', required: true },
          { name: 'category', label: 'Category', type: 'string', required: true },
        ],
        rulesConfig: {
          checkDuplicates: true,
          requireBusinessEmail: false,
          validateIndianPhone: false,
          validateGstin: false,
          blockForbiddenKeywords: true,
        },
        aiPrompt: 'Normalize garment SKU title and extract category.',
        isOutboundAction: false,
        isPaymentRelated: false,
        defaultConfidenceThreshold: 0.88,
        version: 1,
        createdAt: nowIso(15000),
        updatedAt: nowIso(15000),
      },
    ],
    tasks: [
      {
        id: 'tsk_leads_q4',
        orgId: org1Id,
        templateId: tplLeadId,
        templateKey: 'lead_verification',
        templateName: 'B2B Lead Verification',
        title: 'Bengaluru Trade Expo — Incoming Leads',
        source: 'csv',
        status: 'PARTIAL',
        idempotencyKey: 'expo-bengaluru-2026-12',
        createdBy: ownerId,
        createdByName: 'Ananya Deshmukh',
        useAi: true,
        totals: { totalRows: 5, queued: 0, needsReview: 2, approved: 0, delivered: 3, rejected: 0, failed: 0 },
        costPaise: 32,
        creditsCharged: 3,
        createdAt: nowIso(180),
        updatedAt: nowIso(160),
      },
      {
        id: 'tsk_inv_dec',
        orgId: org1Id,
        templateId: tplInvoiceId,
        templateKey: 'invoice_followup',
        templateName: 'Invoice & Payment Follow-Up',
        title: 'December Overdue Receivables Batch',
        source: 'csv',
        status: 'NEEDS_REVIEW',
        idempotencyKey: 'inv-followup-dec-w3',
        createdBy: ownerId,
        createdByName: 'Ananya Deshmukh',
        useAi: true,
        totals: { totalRows: 3, queued: 0, needsReview: 3, approved: 0, delivered: 0, rejected: 0, failed: 0 },
        costPaise: 24,
        creditsCharged: 0,
        createdAt: nowIso(95),
        updatedAt: nowIso(88),
      },
      {
        id: 'tsk_cat_skus',
        orgId: org1Id,
        templateId: tplCatalogId,
        templateKey: 'catalog_cleanup',
        templateName: 'E-Commerce Catalog Cleanup',
        title: 'Warehouse Brass & Electrical SKUs',
        source: 'csv',
        status: 'DELIVERED',
        idempotencyKey: 'sku-batch-042',
        createdBy: devId,
        createdByName: 'Vikram Nair',
        useAi: true,
        totals: { totalRows: 2, queued: 0, needsReview: 0, approved: 0, delivered: 2, rejected: 0, failed: 0 },
        costPaise: 14,
        creditsCharged: 2,
        createdAt: nowIso(1440),
        updatedAt: nowIso(1400),
      },
    ],
    taskRows: [
      {
        id: 'row_l1',
        orgId: org1Id,
        taskId: 'tsk_leads_q4',
        rowIndex: 1,
        inputJson: {
          company_name: 'Kaveri Precision Tools Pvt. Ltd.',
          contact_name: 'Suresh Gowda',
          email: 'suresh.gowda@kaveriprecision.in',
          phone: '+91 98450 22190',
          gstin: '29AABCK9012M1Z4',
          city: 'Bengaluru',
        },
        status: 'DELIVERED',
        ruleScore: 0.96,
        modelConfidence: 0.93,
        confidence: 0.94,
        riskFlags: ['PII_DETECTED'],
        outputJson: {
          qualification: 'Qualified',
          segment: 'Mid-Market',
          normalized_phone: '+919845022190',
          summary: 'Corporate domain, valid Karnataka GSTIN format, and Indian mobile verified.',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'VALIDATION', status: 'ok', durationMs: 4, summary: 'Schema fields validated', createdAt: nowIso(179) },
          { stepType: 'RULES', status: 'ok', durationMs: 9, summary: 'Corporate domain + valid GSTIN format', createdAt: nowIso(179) },
          { stepType: 'PII_REDACTION', status: 'ok', durationMs: 3, summary: 'Masked email, phone before AI call', createdAt: nowIso(179) },
          { stepType: 'AI_CALL', status: 'ok', durationMs: 612, summary: 'Structured JSON output validated', createdAt: nowIso(178) },
          { stepType: 'ROUTING', status: 'ok', durationMs: 2, summary: 'Auto-delivered (confidence 0.94 >= 0.85)', createdAt: nowIso(178) },
          { stepType: 'BILLING', status: 'ok', durationMs: 3, summary: 'Debited 1 credit from ledger', createdAt: nowIso(178) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 192,
          completionTokens: 76,
          costPaise: 6,
          piiRedactedFields: ['email', 'phone'],
          rawRedactedInput: { company_name: 'Kaveri Precision Tools Pvt. Ltd.', email: '[EMAIL_1]', phone: '[PHONE_1]', gstin: '29AABCK9012M1Z4' },
        },
        review: null,
        creditCharged: true,
        updatedAt: nowIso(178),
      },
      {
        id: 'row_l2',
        orgId: org1Id,
        taskId: 'tsk_leads_q4',
        rowIndex: 2,
        inputJson: {
          company_name: 'Narmada Agro Packaging',
          contact_name: 'Deepak Patel',
          email: 'deepak.patel@narmadapack.co.in',
          phone: '9825044312',
          gstin: '24AAACN4482D1Z9',
          city: 'Ahmedabad',
        },
        status: 'DELIVERED',
        ruleScore: 0.95,
        modelConfidence: 0.91,
        confidence: 0.92,
        riskFlags: ['PII_DETECTED'],
        outputJson: {
          qualification: 'Qualified',
          segment: 'Distributor',
          normalized_phone: '+919825044312',
          summary: 'Verified Gujarat GSTIN format and active corporate email domain.',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'VALIDATION', status: 'ok', durationMs: 3, summary: 'Schema fields validated', createdAt: nowIso(178) },
          { stepType: 'RULES', status: 'ok', durationMs: 7, summary: 'Phone normalized to +91 format', createdAt: nowIso(178) },
          { stepType: 'ROUTING', status: 'ok', durationMs: 2, summary: 'Auto-delivered (confidence 0.92 >= 0.85)', createdAt: nowIso(177) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 188,
          completionTokens: 70,
          costPaise: 6,
          piiRedactedFields: ['email', 'phone'],
          rawRedactedInput: { company_name: 'Narmada Agro Packaging', email: '[EMAIL_1]', phone: '[PHONE_1]' },
        },
        review: null,
        creditCharged: true,
        updatedAt: nowIso(177),
      },
      {
        id: 'row_l3',
        orgId: org1Id,
        taskId: 'tsk_leads_q4',
        rowIndex: 3,
        inputJson: {
          company_name: 'Malabar Spices Co.',
          contact_name: 'Farhan Siddiqui',
          email: 'farhan.spices99@gmail.com',
          phone: '9447100231',
          gstin: '',
          city: 'Kochi',
        },
        status: 'NEEDS_REVIEW',
        ruleScore: 0.62,
        modelConfidence: 0.68,
        confidence: 0.66,
        riskFlags: ['LOW_CONFIDENCE', 'FREE_EMAIL_DOMAIN', 'PII_DETECTED'],
        outputJson: {
          qualification: 'Needs Manual Check',
          segment: 'SME',
          normalized_phone: '+919447100231',
          summary: 'Uses personal Gmail domain and GSTIN is blank; confirm business registration manually.',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'RULES', status: 'warn', durationMs: 6, summary: 'Flagged free email domain and missing GSTIN', createdAt: nowIso(176) },
          { stepType: 'ROUTING', status: 'warn', durationMs: 2, summary: 'Queued for review (confidence 0.66 < 0.85)', createdAt: nowIso(175) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 184,
          completionTokens: 74,
          costPaise: 7,
          piiRedactedFields: ['email', 'phone'],
          rawRedactedInput: { company_name: 'Malabar Spices Co.', email: '[EMAIL_1]', phone: '[PHONE_1]' },
        },
        review: null,
        creditCharged: false,
        updatedAt: nowIso(175),
      },
      {
        id: 'row_l4',
        orgId: org1Id,
        taskId: 'tsk_leads_q4',
        rowIndex: 4,
        inputJson: {
          company_name: 'Deccan Solar Systems',
          contact_name: 'Kavita Rao',
          email: 'procurement@deccansolar.in',
          phone: '+91 90001 88764',
          gstin: '36AAACD7721E1Z2',
          city: 'Hyderabad',
        },
        status: 'DELIVERED',
        ruleScore: 0.94,
        modelConfidence: 0.95,
        confidence: 0.94,
        riskFlags: ['PII_DETECTED'],
        outputJson: {
          qualification: 'Qualified',
          segment: 'Enterprise',
          normalized_phone: '+919000188764',
          summary: 'Procurement mailbox with valid Telangana GSTIN format.',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'RULES', status: 'ok', durationMs: 7, summary: 'Valid GSTIN & corporate domain', createdAt: nowIso(174) },
          { stepType: 'ROUTING', status: 'ok', durationMs: 2, summary: 'Auto-delivered', createdAt: nowIso(173) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 186,
          completionTokens: 69,
          costPaise: 6,
          piiRedactedFields: ['email', 'phone'],
          rawRedactedInput: { company_name: 'Deccan Solar Systems', email: '[EMAIL_1]', phone: '[PHONE_1]' },
        },
        review: null,
        creditCharged: true,
        updatedAt: nowIso(173),
      },
      {
        id: 'row_l5',
        orgId: org1Id,
        taskId: 'tsk_leads_q4',
        rowIndex: 5,
        inputJson: {
          company_name: 'Shree Balaji Hardware',
          contact_name: 'Manish Verma',
          email: 'balaji.hw@yahoo.in',
          phone: '9811',
          gstin: '07INVALID123',
          city: 'Delhi',
        },
        status: 'NEEDS_REVIEW',
        ruleScore: 0.35,
        modelConfidence: 0.58,
        confidence: 0.49,
        riskFlags: ['LOW_CONFIDENCE', 'FREE_EMAIL_DOMAIN', 'MISSING_FIELDS', 'PII_DETECTED'],
        outputJson: {
          qualification: 'Needs Manual Check',
          segment: 'SME',
          normalized_phone: '9811',
          summary: 'Incomplete phone number and malformed GSTIN format; verify before CRM import.',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'RULES', status: 'warn', durationMs: 5, summary: 'Invalid GSTIN syntax and short phone number', createdAt: nowIso(172) },
          { stepType: 'ROUTING', status: 'warn', durationMs: 2, summary: 'Queued for review (confidence 0.49 < 0.85)', createdAt: nowIso(171) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 181,
          completionTokens: 71,
          costPaise: 7,
          piiRedactedFields: ['email', 'phone'],
          rawRedactedInput: { company_name: 'Shree Balaji Hardware', email: '[EMAIL_1]', phone: '[PHONE_1]' },
        },
        review: null,
        creditCharged: false,
        updatedAt: nowIso(171),
      },
      // Invoice Follow-Up Rows (All MANDATORY HUMAN REVIEW because outbound + payment)
      {
        id: 'row_i1',
        orgId: org1Id,
        taskId: 'tsk_inv_dec',
        rowIndex: 1,
        inputJson: {
          customer_name: 'Arjun Industrial Supplies',
          invoice_number: 'VT/26-27/0418',
          amount_inr: 148500,
          due_date: '2026-11-18',
          days_overdue: 32,
          contact_email: 'accounts@arjunindustrial.in',
        },
        status: 'NEEDS_REVIEW',
        ruleScore: 0.92,
        modelConfidence: 0.9,
        confidence: 0.91,
        riskFlags: ['OUTBOUND_ACTION', 'PAYMENT_RELATED', 'HIGH_VALUE_INVOICE', 'PII_DETECTED'],
        outputJson: {
          urgency: 'High',
          subject_line: 'Gentle reminder: Invoice VT/26-27/0418 overdue by 32 days',
          draft_message:
            'Dear Arjun Industrial Supplies team,\n\nWe hope you are doing well. Invoice VT/26-27/0418 for ₹1,48,500 (due 18 Nov 2026) is currently overdue by 32 days. Please share the payment UTR or expected settlement date so we can keep your ledger updated.\n\nWarm regards,\nAccounts Team, Vardaan Traders Pvt. Ltd.',
          next_step: 'Approve to queue reminder email and log follow-up in receivables ledger.',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'RULES', status: 'warn', durationMs: 5, summary: 'High-value invoice (> ₹50,000) + outbound email policy', createdAt: nowIso(92) },
          { stepType: 'ROUTING', status: 'warn', durationMs: 2, summary: 'Mandatory human approval required for outbound/payment', createdAt: nowIso(90) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 215,
          completionTokens: 112,
          costPaise: 9,
          piiRedactedFields: ['contact_email'],
          rawRedactedInput: { customer_name: 'Arjun Industrial Supplies', invoice_number: 'VT/26-27/0418', contact_email: '[EMAIL_1]' },
        },
        review: null,
        creditCharged: false,
        updatedAt: nowIso(90),
      },
      {
        id: 'row_i2',
        orgId: org1Id,
        taskId: 'tsk_inv_dec',
        rowIndex: 2,
        inputJson: {
          customer_name: 'Mehta Electrical Works',
          invoice_number: 'VT/26-27/0442',
          amount_inr: 34200,
          due_date: '2026-12-06',
          days_overdue: 14,
          contact_email: 'billing@mehtaelectrical.in',
        },
        status: 'NEEDS_REVIEW',
        ruleScore: 0.9,
        modelConfidence: 0.89,
        confidence: 0.89,
        riskFlags: ['OUTBOUND_ACTION', 'PAYMENT_RELATED', 'PII_DETECTED'],
        outputJson: {
          urgency: 'Medium',
          subject_line: 'Friendly follow-up on Invoice VT/26-27/0442 (₹34,200)',
          draft_message:
            'Hello Mehta Electrical Works team,\n\nThis is a polite reminder regarding Invoice VT/26-27/0442 amounting to ₹34,200, which fell due on 06 Dec 2026. Kindly confirm once processed or let us know if you need a duplicate copy of the GST invoice.\n\nRegards,\nAccounts Team, Vardaan Traders Pvt. Ltd.',
          next_step: 'Verify invoice attachment and approve email send.',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'ROUTING', status: 'warn', durationMs: 2, summary: 'Mandatory human approval required for outbound/payment', createdAt: nowIso(89) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 204,
          completionTokens: 98,
          costPaise: 8,
          piiRedactedFields: ['contact_email'],
          rawRedactedInput: { customer_name: 'Mehta Electrical Works', contact_email: '[EMAIL_1]' },
        },
        review: null,
        creditCharged: false,
        updatedAt: nowIso(89),
      },
      {
        id: 'row_i3',
        orgId: org1Id,
        taskId: 'tsk_inv_dec',
        rowIndex: 3,
        inputJson: {
          customer_name: 'Coastal Builders & Co',
          invoice_number: 'VT/26-27/0469',
          amount_inr: 19800,
          due_date: '2026-12-15',
          days_overdue: 5,
          contact_email: 'ap@coastalbuilders.in',
        },
        status: 'NEEDS_REVIEW',
        ruleScore: 0.91,
        modelConfidence: 0.92,
        confidence: 0.91,
        riskFlags: ['OUTBOUND_ACTION', 'PAYMENT_RELATED', 'PII_DETECTED'],
        outputJson: {
          urgency: 'Low',
          subject_line: 'Reminder: Invoice VT/26-27/0469 due on 15 Dec 2026',
          draft_message:
            'Hi Coastal Builders team,\n\nA quick note that Invoice VT/26-27/0469 for ₹19,800 is 5 days past due. Please ignore this reminder if payment has already been initiated.\n\nThank you,\nAccounts Team, Vardaan Traders Pvt. Ltd.',
          next_step: 'Approve soft reminder email.',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'ROUTING', status: 'warn', durationMs: 2, summary: 'Mandatory human approval required for outbound/payment', createdAt: nowIso(88) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 198,
          completionTokens: 90,
          costPaise: 7,
          piiRedactedFields: ['contact_email'],
          rawRedactedInput: { customer_name: 'Coastal Builders & Co', contact_email: '[EMAIL_1]' },
        },
        review: null,
        creditCharged: false,
        updatedAt: nowIso(88),
      },
      // Catalog Cleanup Rows
      {
        id: 'row_c1',
        orgId: org1Id,
        taskId: 'tsk_cat_skus',
        rowIndex: 1,
        inputJson: {
          sku: 'VRD-BR-101',
          raw_title: 'BEST OFFER!! heavy brass door handle 6 inchantique finish pack of 2 pcs',
          brand: 'Vardaan Craft',
          price_inr: 640,
          raw_specs: 'solid brass, 150mm, screws included',
        },
        status: 'DELIVERED',
        ruleScore: 0.94,
        modelConfidence: 0.95,
        confidence: 0.94,
        riskFlags: [],
        outputJson: {
          clean_title: 'Vardaan Craft Brass Door Handle, Antique Finish (6 in)',
          category: 'Hardware & Fittings',
          unit_pack: 'Pack of 2 pcs',
          hsn_hint: '8302',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'RULES', status: 'ok', durationMs: 4, summary: 'Removed promotional spam text', createdAt: nowIso(1430) },
          { stepType: 'ROUTING', status: 'ok', durationMs: 2, summary: 'Auto-delivered (confidence 0.94 >= 0.85)', createdAt: nowIso(1428) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 165,
          completionTokens: 64,
          costPaise: 7,
          piiRedactedFields: [],
          rawRedactedInput: { sku: 'VRD-BR-101', raw_title: 'BEST OFFER!! heavy brass door handle...' },
        },
        review: null,
        creditCharged: true,
        updatedAt: nowIso(1428),
      },
      {
        id: 'row_c2',
        orgId: org1Id,
        taskId: 'tsk_cat_skus',
        rowIndex: 2,
        inputJson: {
          sku: 'VRD-EL-209',
          raw_title: 'copper wire 1.5 sq mm FR PVC roll 90mtr RED',
          brand: 'AnchorTech',
          price_inr: 1580,
          raw_specs: 'ISI marked, flame retardant',
        },
        status: 'DELIVERED',
        ruleScore: 0.96,
        modelConfidence: 0.93,
        confidence: 0.94,
        riskFlags: [],
        outputJson: {
          clean_title: 'AnchorTech Flame-Retardant PVC Copper Wire, Red (1.5 sq mm)',
          category: 'Electrical Cables',
          unit_pack: '90 m Roll',
          hsn_hint: '8544',
        },
        error: null,
        attempts: 1,
        runSteps: [
          { stepType: 'ROUTING', status: 'ok', durationMs: 2, summary: 'Auto-delivered (confidence 0.94 >= 0.85)', createdAt: nowIso(1400) },
        ],
        aiMeta: {
          provider: 'gemini',
          model: 'gemini-helium',
          promptTokens: 168,
          completionTokens: 61,
          costPaise: 7,
          piiRedactedFields: [],
          rawRedactedInput: { sku: 'VRD-EL-209' },
        },
        review: null,
        creditCharged: true,
        updatedAt: nowIso(1400),
      },
    ],
    creditLedger: [
      {
        id: 'led_1',
        orgId: org1Id,
        delta: 50,
        reason: 'CREDIT',
        referenceType: 'trial_grant',
        referenceId: org1Id,
        note: 'Initial trial credit grant on workspace creation',
        balanceAfter: 50,
        createdBy: 'system',
        createdAt: nowIso(43200),
      },
      {
        id: 'led_2',
        orgId: org1Id,
        delta: 3000,
        reason: 'CREDIT',
        referenceType: 'plan_purchase',
        referenceId: 'TP-INV-2026-0142',
        note: 'Growth Plan subscription (Razorpay test payment)',
        balanceAfter: 3050,
        createdBy: ownerId,
        createdAt: nowIso(14400),
      },
      {
        id: 'led_3',
        orgId: org1Id,
        delta: -2,
        reason: 'DEBIT',
        referenceType: 'task_row',
        referenceId: 'tsk_cat_skus',
        note: '2 delivered catalog cleanup rows',
        balanceAfter: 3048,
        createdBy: 'system',
        createdAt: nowIso(1400),
      },
      {
        id: 'led_4',
        orgId: org1Id,
        delta: -3,
        reason: 'DEBIT',
        referenceType: 'task_row',
        referenceId: 'tsk_leads_q4',
        note: '3 auto-delivered B2B lead verification rows',
        balanceAfter: 3045,
        createdBy: 'system',
        createdAt: nowIso(173),
      },
      {
        id: 'led_s1',
        orgId: org2Id,
        delta: 500,
        reason: 'CREDIT',
        referenceType: 'plan_purchase',
        referenceId: 'TP-INV-2026-0119',
        note: 'Starter Plan subscription',
        balanceAfter: 500,
        createdBy: 'system',
        createdAt: nowIso(28800),
      },
    ],
    invoices: [
      {
        id: 'inv_doc_1',
        orgId: org1Id,
        number: 'TP-INV-2026-0142',
        planId: 'growth',
        planName: 'Growth Plan (Monthly · 3,000 credits)',
        sacCode: '998314',
        subtotalInr: 4999,
        cgstInr: 449.91,
        sgstInr: 449.91,
        igstInr: 0,
        taxTotalInr: 899.82,
        totalInr: 5898.82,
        customerGstin: '29AABCV4821F1Z5',
        customerName: 'Vardaan Traders Pvt. Ltd.',
        customerState: 'Karnataka',
        supplierState: SUPPLIER_STATE,
        status: 'paid',
        paymentRef: 'pay_RzpTest9K2mP7qX',
        paidAt: nowIso(14400),
        createdAt: nowIso(14400),
      },
      {
        id: 'inv_doc_2',
        orgId: org2Id,
        number: 'TP-INV-2026-0119',
        planId: 'starter',
        planName: 'Starter Plan (Monthly · 500 credits)',
        sacCode: '998314',
        subtotalInr: 999,
        cgstInr: 0,
        sgstInr: 0,
        igstInr: 179.82,
        taxTotalInr: 179.82,
        totalInr: 1178.82,
        customerGstin: '27AADCS8891K1Z2',
        customerName: 'Sahyadri Apparel LLP',
        customerState: 'Maharashtra',
        supplierState: SUPPLIER_STATE,
        status: 'paid',
        paymentRef: 'pay_RzpTest4L1nQ8vZ',
        paidAt: nowIso(28800),
        createdAt: nowIso(28800),
      },
    ],
    apiKeys: [
      {
        id: 'key_1',
        orgId: org1Id,
        name: 'CRM Lead Intake (Prod)',
        prefix: 'tp_live_8f2a',
        hashedKey: hashApiKey('tp_live_8f2a_seed_readonly_placeholder'),
        scopes: ['tasks:write', 'tasks:read', 'outputs:read'],
        lastUsedAt: nowIso(310),
        revokedAt: null,
        createdAt: nowIso(12000),
      },
    ],
    webhooks: [
      {
        id: 'wh_1',
        orgId: org1Id,
        url: 'https://hooks.vardaantraders.in/taskpilot/results',
        secretPreview: 'whsec_••••a92e',
        secret: 'whsec_vardaan_demo_secret_a92e',
        events: ['task.delivered', 'review.needed', 'task.failed'],
        status: 'active',
        createdAt: nowIso(10000),
      },
    ],
    webhookDeliveries: [
      {
        id: 'whd_1',
        orgId: org1Id,
        webhookId: 'wh_1',
        url: 'https://hooks.vardaantraders.in/taskpilot/results',
        event: 'task.delivered',
        payloadPreview: '{"taskId":"tsk_cat_skus","delivered":2,"creditsCharged":2}',
        signature: 'sha256=9c84ef2a1170d4b0f3e21b8a4d2c71a9',
        timestamp: nowIso(1400),
        status: 'delivered',
        httpStatus: 200,
        attempts: 1,
        createdAt: nowIso(1400),
      },
    ],
    integrations: [
      { id: 'int_1', orgId: org1Id, type: 'razorpay', label: 'Razorpay Billing (India INR)', accountHint: 'Test mode ready · GST invoicing enabled', status: 'connected', updatedAt: nowIso(14400) },
      { id: 'int_2', orgId: org1Id, type: 'resend_email', label: 'Email Digests & Reminders', accountHint: 'Approve-only outbound queue active', status: 'connected', updatedAt: nowIso(12000) },
      { id: 'int_3', orgId: org1Id, type: 'google_sheets', label: 'Google Sheets Push', accountHint: 'OAuth configuration pending', status: 'not_configured', updatedAt: nowIso(12000) },
      { id: 'int_4', orgId: org1Id, type: 'slack_notify', label: 'Slack Review Alerts', accountHint: 'Optional notification channel', status: 'not_configured', updatedAt: nowIso(12000) },
    ],
    auditLogs: [
      {
        id: 'aud_1',
        orgId: org1Id,
        actorId: ownerId,
        actorName: 'Ananya Deshmukh',
        actorRole: 'OWNER',
        action: 'task.submitted',
        entityType: 'task',
        entityId: 'tsk_inv_dec',
        summary: 'Submitted 3 overdue invoices via CSV using template invoice_followup',
        ip: '103.21.124.18',
        createdAt: nowIso(95),
      },
      {
        id: 'aud_2',
        orgId: org1Id,
        actorId: 'system',
        actorName: 'TaskPilot Pipeline',
        actorRole: 'SYSTEM',
        action: 'review.routed',
        entityType: 'task_row',
        entityId: 'row_i1',
        summary: 'Routed Invoice VT/26-27/0418 to NEEDS_REVIEW (outbound + payment policy)',
        ip: '127.0.0.1',
        createdAt: nowIso(90),
      },
      {
        id: 'aud_3',
        orgId: org1Id,
        actorId: 'system',
        actorName: 'Billing Ledger',
        actorRole: 'SYSTEM',
        action: 'credits.debited',
        entityType: 'credit_ledger',
        entityId: 'led_4',
        summary: 'Debited 3 credits for auto-delivered rows in tsk_leads_q4 (balance: 3,045)',
        ip: '127.0.0.1',
        createdAt: nowIso(173),
      },
      {
        id: 'aud_4',
        orgId: org1Id,
        actorId: ownerId,
        actorName: 'Ananya Deshmukh',
        actorRole: 'OWNER',
        action: 'billing.invoice_paid',
        entityType: 'invoice',
        entityId: 'TP-INV-2026-0142',
        summary: 'Growth Plan renewed (₹4,999 + ₹899.82 GST); 3,000 credits credited',
        ip: '103.21.124.18',
        createdAt: nowIso(14400),
      },
    ],
    notifications: [
      {
        id: 'ntf_1',
        orgId: org1Id,
        type: 'review_needed',
        title: '5 rows awaiting human approval',
        message: '3 payment follow-up drafts and 2 low-confidence B2B leads require review before delivery.',
        readAt: null,
        createdAt: nowIso(88),
      },
      {
        id: 'ntf_2',
        orgId: org1Id,
        type: 'task_completed',
        title: 'Catalog cleanup delivered',
        message: 'Warehouse Brass & Electrical SKUs finished with 2 rows delivered (2 credits used).',
        readAt: null,
        createdAt: nowIso(1400),
      },
      {
        id: 'ntf_3',
        orgId: org1Id,
        type: 'payment',
        title: 'GST Invoice TP-INV-2026-0142 paid',
        message: 'Growth Plan credit grant of 3,000 credits recorded in the immutable ledger.',
        readAt: nowIso(10000),
        createdAt: nowIso(14400),
      },
    ],
    dlqEntries: [
      {
        id: 'dlq_1',
        orgId: org1Id,
        taskId: 'tsk_leads_q4',
        rowId: 'row_l5',
        queue: 'task-row-ai',
        reason: 'Schema timeout after 3 retries',
        error: 'Upstream JSON validation timed out on malformed GSTIN payload during initial batch.',
        attempts: 3,
        status: 'pending',
        replayedAt: null,
        createdAt: nowIso(165),
      },
      {
        id: 'dlq_2',
        orgId: org2Id,
        taskId: 'tsk_sahyadri_ext',
        rowId: 'row_s_ext_1',
        queue: 'webhook-delivery',
        reason: 'Endpoint returned HTTP 503',
        error: 'Remote webhook server temporarily unavailable after exponential backoff.',
        attempts: 4,
        status: 'pending',
        replayedAt: null,
        createdAt: nowIso(410),
      },
    ],
    abuseSignals: [
      {
        id: 'ab_1',
        orgId: org2Id,
        orgName: 'Sahyadri Apparel LLP',
        severity: 'low',
        signalType: 'High Duplicate Ratio',
        detail: '18% duplicate SKUs detected in latest batch upload; deduplication rule handled safely.',
        status: 'open',
        createdAt: nowIso(320),
      },
    ],
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'taskpilot-store.json');

let cache: DatabaseSchema | null = null;

export function loadDb(): DatabaseSchema {
  if (cache) return cache;
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      cache = JSON.parse(raw) as DatabaseSchema;
      return cache;
    }
  } catch (err) {
    console.warn('Could not read taskpilot-store.json, regenerating seed data:', err);
  }
  cache = buildSeedData();
  saveDb(cache);
  return cache;
}

export function saveDb(db: DatabaseSchema): void {
  cache = db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function getOrgBalance(db: DatabaseSchema, orgId: string): number {
  return db.creditLedger
    .filter((entry) => entry.orgId === orgId)
    .reduce((sum, entry) => sum + entry.delta, 0);
}

export function appendLedger(
  db: DatabaseSchema,
  params: {
    orgId: string;
    delta: number;
    reason: CreditLedgerEntry['reason'];
    referenceType: CreditLedgerEntry['referenceType'];
    referenceId: string;
    note: string;
    createdBy: string;
  }
): CreditLedgerEntry {
  const prevBalance = getOrgBalance(db, params.orgId);
  const entry: CreditLedgerEntry = {
    id: makeId('led'),
    orgId: params.orgId,
    delta: params.delta,
    reason: params.reason,
    referenceType: params.referenceType,
    referenceId: params.referenceId,
    note: params.note,
    balanceAfter: prevBalance + params.delta,
    createdBy: params.createdBy,
    createdAt: new Date().toISOString(),
  };
  db.creditLedger.unshift(entry);
  return entry;
}

export function appendAudit(
  db: DatabaseSchema,
  params: {
    orgId: string;
    actor: PublicUser | { id: string; name: string; role: string };
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    ip?: string;
  }
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: makeId('aud'),
    orgId: params.orgId,
    actorId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary,
    ip: params.ip ?? '127.0.0.1',
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
  return entry;
}

export function recomputeTaskTotals(db: DatabaseSchema, taskId: string): void {
  const task = db.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const rows = db.taskRows.filter((r) => r.taskId === taskId);
  const totals = {
    totalRows: rows.length,
    queued: rows.filter((r) => r.status === 'QUEUED' || r.status === 'RUNNING').length,
    needsReview: rows.filter((r) => r.status === 'NEEDS_REVIEW').length,
    approved: rows.filter((r) => r.status === 'APPROVED').length,
    delivered: rows.filter((r) => r.status === 'DELIVERED').length,
    rejected: rows.filter((r) => r.status === 'REJECTED').length,
    failed: rows.filter((r) => r.status === 'FAILED').length,
  };
  task.totals = totals;
  task.costPaise = rows.reduce((s, r) => s + (r.aiMeta?.costPaise ?? 0), 0);
  task.creditsCharged = rows.filter((r) => r.creditCharged).length;
  task.updatedAt = new Date().toISOString();

  if (task.status === 'CANCELLED') return;
  if (totals.queued > 0) task.status = 'RUNNING';
  else if (totals.failed === totals.totalRows && totals.totalRows > 0) task.status = 'FAILED';
  else if (totals.needsReview > 0 && totals.delivered === 0) task.status = 'NEEDS_REVIEW';
  else if (totals.needsReview > 0 || totals.failed > 0) task.status = 'PARTIAL';
  else if (totals.delivered > 0 || totals.rejected === totals.totalRows) task.status = 'DELIVERED';
}

export function toPublicUser(db: DatabaseSchema, userId: string, preferredOrgId?: string): PublicUser | null {
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  const memberships = db.memberships.filter((m) => m.userId === user.id);
  const isSuperAdmin = memberships.some((m) => m.role === 'SUPER_ADMIN');
  const activeMembership =
    (preferredOrgId ? memberships.find((m) => m.orgId === preferredOrgId) : undefined) ?? memberships[0];
  if (!activeMembership) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    mfaEnabled: user.mfaEnabled,
    status: user.status,
    role: activeMembership.role as Role,
    orgId: activeMembership.orgId,
    isSuperAdmin,
  };
}
