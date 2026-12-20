import crypto from 'crypto';
import net from 'net';
import { GoogleGenAI } from '@google/genai';
import type {
  AiOutputMeta,
  DatabaseSchema,
  Organization,
  RiskFlag,
  RunStep,
  TaskRow,
  TaskTemplate,
} from '../src/types';
import { appendAudit, appendLedger, makeId, recomputeTaskTotals } from './db';

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'yahoo.in',
  'hotmail.com',
  'outlook.com',
  'rediffmail.com',
  'proton.me',
  'icloud.com',
]);

const FORBIDDEN_PATTERNS = [
  /captcha\s*bypass/i,
  /solve\s*captcha/i,
  /fake\s*account/i,
  /ad[\s-]*click/i,
  /review\s*fraud/i,
  /survey\s*fraud/i,
  /crypto\s*faucet/i,
  /mass\s*scrap/i,
  /bypass\s*tos/i,
];

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAN_REGEX = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g;
const AADHAAR_REGEX = /\b\d{4}\s?\d{4}\s?\d{4}\b/g;

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

export function normalizeIndianPhone(raw: unknown): string | null {
  const s = String(raw ?? '').replace(/[^\d]/g, '');
  if (!s) return null;
  if (s.length === 10 && /^[6-9]/.test(s)) return `+91${s}`;
  if (s.length === 12 && s.startsWith('91') && /^[6-9]/.test(s[2])) return `+${s}`;
  return null;
}

export function redactPii(
  input: Record<string, unknown>,
  enabled: boolean
): { redacted: Record<string, unknown>; fields: string[] } {
  if (!enabled) return { redacted: { ...input }, fields: [] };
  const redacted: Record<string, unknown> = {};
  const fields: string[] = [];
  let emailIdx = 1;
  let phoneIdx = 1;

  for (const [key, value] of Object.entries(input)) {
    const str = String(value ?? '');
    if (!str) {
      redacted[key] = value;
      continue;
    }
    const lowerKey = key.toLowerCase();
    if (lowerKey.includes('email') && EMAIL_REGEX.test(str)) {
      const domain = str.split('@')[1] ?? '';
      redacted[key] = `[EMAIL_${emailIdx++}@${domain}]`;
      fields.push(key);
      continue;
    }
    if ((lowerKey.includes('phone') || lowerKey.includes('mobile')) && str.replace(/\D/g, '').length >= 8) {
      redacted[key] = `[PHONE_${phoneIdx++}]`;
      fields.push(key);
      continue;
    }
    let masked = str;
    if (PAN_REGEX.test(masked)) {
      masked = masked.replace(PAN_REGEX, '[PAN_REDACTED]');
      fields.push(key);
    }
    if (AADHAAR_REGEX.test(masked)) {
      masked = masked.replace(AADHAAR_REGEX, '[ID_REDACTED]');
      fields.push(key);
    }
    redacted[key] = masked;
  }

  return { redacted, fields: Array.from(new Set(fields)) };
}

function buildJsonSchemaFromTemplate(template: TaskTemplate): Record<string, unknown> {
  const properties: Record<string, unknown> = {
    confidence: {
      type: 'number',
      description: 'Confidence score between 0.0 and 1.0 based strictly on input quality.',
    },
  };
  const required = ['confidence'];

  for (const field of template.outputSchema) {
    properties[field.name] = {
      type: field.type === 'number' ? 'number' : 'string',
      description: field.label,
    };
    if (field.required) {
      required.push(field.name);
    }
  }

  return {
    type: 'object',
    properties,
    required,
  };
}

function buildDeterministicOutput(
  template: TaskTemplate,
  input: Record<string, unknown>,
  normalizedPhone: string | null,
  notes: string[]
): Record<string, unknown> {
  if (template.category === 'lead_verification') {
    const email = String(input.email ?? '').toLowerCase();
    const domain = email.split('@')[1] ?? '';
    const isFree = FREE_EMAIL_DOMAINS.has(domain);
    const gstin = String(input.gstin ?? '').trim().toUpperCase();
    const validGstin = !gstin || GSTIN_REGEX.test(gstin);
    const qualified = !isFree && validGstin && !!normalizedPhone;
    return {
      qualification: qualified ? 'Qualified' : 'Needs Manual Check',
      segment: gstin ? 'SME / Registered' : 'Unverified SME',
      normalized_phone: normalizedPhone ?? String(input.phone ?? ''),
      summary: notes.length > 0 ? notes.join('; ') : 'Deterministic domain, phone, and GSTIN checks passed.',
    };
  }
  if (template.category === 'invoice_followup') {
    const amount = Number(input.amount_inr ?? 0);
    const days = Number(input.days_overdue ?? 0);
    const urgency = days > 30 ? 'High' : days >= 8 ? 'Medium' : 'Low';
    const inv = String(input.invoice_number ?? 'Invoice');
    const cust = String(input.customer_name ?? 'Customer');
    return {
      urgency,
      subject_line: `Reminder: Invoice ${inv} (${amount ? `₹${amount.toLocaleString('en-IN')}` : 'Pending'})`,
      draft_message: `Dear ${cust} team,\n\nThis is a polite reminder regarding Invoice ${inv} (${days} days overdue). Please share the payment confirmation when convenient.\n\nWarm regards,\nAccounts Team`,
      next_step: 'Human reviewer approval required before outbound send.',
    };
  }
  if (template.category === 'catalog_cleanup') {
    const rawTitle = String(input.raw_title ?? '').replace(/!+|best offer|hot deal|limited time/gi, '').trim();
    const brand = String(input.brand ?? '').trim();
    const cleanTitle = `${brand ? `${brand} ` : ''}${rawTitle}`
      .replace(/\s+/g, ' ')
      .split(' ')
      .map((w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
      .join(' ');
    return {
      clean_title: cleanTitle || 'Untitled Product',
      category: 'General Merchandise',
      unit_pack: '1 Unit',
      hsn_hint: 'Verify',
    };
  }
  const generic: Record<string, unknown> = {};
  for (const field of template.outputSchema) {
    generic[field.name] = String(input[field.name] ?? 'Processed via deterministic rules');
  }
  return generic;
}

export async function processTaskRow(params: {
  db: DatabaseSchema;
  org: Organization;
  template: TaskTemplate;
  row: TaskRow;
  useAi: boolean;
  seenKeys: Set<string>;
  actorName?: string;
}): Promise<TaskRow> {
  const { db, org, template, row, useAi, seenKeys } = params;
  const runSteps: RunStep[] = [];
  const riskFlags = new Set<RiskFlag>();
  let ruleScore = 1.0;
  const ruleNotes: string[] = [];
  const now = () => new Date().toISOString();

  row.status = 'RUNNING';
  row.attempts += 1;
  row.error = null;

  // 1. Input schema validation
  const tVal = Date.now();
  const missingFields: string[] = [];
  for (const field of template.inputSchema) {
    const val = row.inputJson[field.name];
    if (field.required && (val === undefined || val === null || String(val).trim() === '')) {
      missingFields.push(field.name);
    }
  }
  if (missingFields.length > 0) {
    ruleScore -= Math.min(0.5, missingFields.length * 0.2);
    riskFlags.add('MISSING_FIELDS');
    ruleNotes.push(`Missing required fields: ${missingFields.join(', ')}`);
    runSteps.push({
      stepType: 'VALIDATION',
      status: 'warn',
      durationMs: Math.max(1, Date.now() - tVal),
      summary: `Missing required fields: ${missingFields.join(', ')}`,
      createdAt: now(),
    });
  } else {
    runSteps.push({
      stepType: 'VALIDATION',
      status: 'ok',
      durationMs: Math.max(1, Date.now() - tVal),
      summary: 'All required schema fields present',
      createdAt: now(),
    });
  }

  // 2. Deterministic Rules + Safety Policy Guard
  const tRules = Date.now();
  const serialized = JSON.stringify(row.inputJson);
  const policyHit = template.rulesConfig.blockForbiddenKeywords && FORBIDDEN_PATTERNS.some((rx) => rx.test(serialized));
  if (policyHit) {
    riskFlags.add('POLICY_VIOLATION');
    row.status = 'REJECTED';
    row.riskFlags = Array.from(riskFlags);
    row.confidence = 0;
    row.ruleScore = 0;
    row.modelConfidence = 0;
    row.error = 'Blocked by TaskPilot safety policy: prohibited automation keyword detected (no CAPTCHA bypass, scraping, or fraud).';
    runSteps.push({
      stepType: 'RULES',
      status: 'error',
      durationMs: Math.max(1, Date.now() - tRules),
      summary: 'Blocked by safety policy guardrail',
      createdAt: now(),
    });
    row.runSteps = runSteps;
    row.updatedAt = now();
    appendAudit(db, {
      orgId: org.id,
      actor: { id: 'system', name: 'Safety Policy Guard', role: 'SYSTEM' },
      action: 'row.policy_rejected',
      entityType: 'task_row',
      entityId: row.id,
      summary: `Rejected row #${row.rowIndex} in ${row.taskId} due to prohibited automation pattern`,
    });
    return row;
  }

  // Duplicate check
  if (template.rulesConfig.checkDuplicates) {
    const dedupeKey = String(
      row.inputJson.email ?? row.inputJson.invoice_number ?? row.inputJson.sku ?? JSON.stringify(row.inputJson)
    )
      .trim()
      .toLowerCase();
    if (dedupeKey && seenKeys.has(dedupeKey)) {
      riskFlags.add('DUPLICATE_ROW');
      ruleScore -= 0.25;
      ruleNotes.push('Duplicate key detected in batch');
    } else if (dedupeKey) {
      seenKeys.add(dedupeKey);
    }
  }

  // Email rules
  const rawEmail = String(row.inputJson.email ?? row.inputJson.contact_email ?? '').trim().toLowerCase();
  if (rawEmail) {
    if (!EMAIL_REGEX.test(rawEmail)) {
      ruleScore -= 0.3;
      ruleNotes.push('Invalid email syntax');
    } else {
      const domain = rawEmail.split('@')[1] ?? '';
      if (template.rulesConfig.requireBusinessEmail && FREE_EMAIL_DOMAINS.has(domain)) {
        riskFlags.add('FREE_EMAIL_DOMAIN');
        ruleScore -= 0.25;
        ruleNotes.push(`Personal email domain (${domain})`);
      }
    }
  }

  // Indian phone normalization
  const normalizedPhone = normalizeIndianPhone(row.inputJson.phone);
  if (template.rulesConfig.validateIndianPhone && row.inputJson.phone) {
    if (!normalizedPhone) {
      ruleScore -= 0.22;
      ruleNotes.push('Invalid Indian phone format');
    }
  }

  // GSTIN format check
  const rawGstin = String(row.inputJson.gstin ?? '').trim().toUpperCase();
  if (template.rulesConfig.validateGstin && rawGstin) {
    if (!GSTIN_REGEX.test(rawGstin)) {
      ruleScore -= 0.28;
      ruleNotes.push('Malformed GSTIN format');
    }
  }

  // Invoice risk checks
  if (template.isOutboundAction) {
    riskFlags.add('OUTBOUND_ACTION');
  }
  if (template.isPaymentRelated) {
    riskFlags.add('PAYMENT_RELATED');
    const amount = Number(row.inputJson.amount_inr ?? 0);
    if (amount >= 50000) {
      riskFlags.add('HIGH_VALUE_INVOICE');
      ruleNotes.push(`High-value invoice (₹${amount.toLocaleString('en-IN')})`);
    }
  }

  ruleScore = Math.max(0.1, Math.min(1, Number(ruleScore.toFixed(2))));
  runSteps.push({
    stepType: 'RULES',
    status: ruleScore < 0.75 || riskFlags.size > 0 ? 'warn' : 'ok',
    durationMs: Math.max(1, Date.now() - tRules),
    summary: ruleNotes.length > 0 ? ruleNotes.join(' · ') : 'All deterministic checks passed',
    createdAt: now(),
  });

  // 3. PII Redaction before AI call
  const tPii = Date.now();
  const { redacted, fields: piiFields } = redactPii(row.inputJson, org.approvalPolicy.redactPiiBeforeAi);
  if (piiFields.length > 0) {
    riskFlags.add('PII_DETECTED');
  }
  runSteps.push({
    stepType: 'PII_REDACTION',
    status: 'ok',
    durationMs: Math.max(1, Date.now() - tPii),
    summary: piiFields.length > 0 ? `Masked ${piiFields.join(', ')} prior to AI call` : 'No PII fields detected',
    createdAt: now(),
  });

  // 4. AI Call (server-side Gemini Interactions API) or Deterministic-Only
  let outputJson: Record<string, unknown> = buildDeterministicOutput(template, row.inputJson, normalizedPhone, ruleNotes);
  let modelConfidence = ruleScore;
  let aiMeta: AiOutputMeta | null = null;

  if (useAi) {
    const client = getGeminiClient();
    if (!client) {
      row.status = 'FAILED';
      row.ruleScore = ruleScore;
      row.modelConfidence = 0;
      row.confidence = Number((ruleScore * 0.4).toFixed(2));
      row.riskFlags = Array.from(riskFlags);
      row.error = 'Server GEMINI_API_KEY is not configured. Configure it in Settings > Secrets or rerun in rules-only mode.';
      runSteps.push({
        stepType: 'AI_CALL',
        status: 'error',
        durationMs: 1,
        summary: 'GEMINI_API_KEY missing on server',
        createdAt: now(),
      });
      row.runSteps = runSteps;
      row.updatedAt = now();
      return row;
    }

    const tAi = Date.now();
    try {
      const schema = buildJsonSchemaFromTemplate(template);
      const interaction = await client.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: `${template.aiPrompt}\nReturn strictly valid JSON matching the schema. Do not fabricate missing personal data or claim guaranteed outcomes. Keep redacted placeholders intact if referenced.`,
        input: `Task template: ${template.name}\nRule observations: ${ruleNotes.join('; ') || 'None'}\nNormalized phone: ${normalizedPhone ?? 'N/A'}\nInput row (PII redacted):\n${JSON.stringify(redacted, null, 2)}`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('Empty JSON output returned by Gemini API');
      }
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const confVal = Number(parsed.confidence);
      modelConfidence = Number.isFinite(confVal) ? Math.max(0.05, Math.min(0.99, confVal)) : ruleScore;
      delete parsed.confidence;
      outputJson = parsed;

      const promptTokens = Math.max(80, Math.round(JSON.stringify(redacted).length / 3 + template.aiPrompt.length / 4));
      const completionTokens = Math.max(40, Math.round(rawText.length / 4));
      const costPaise = Math.max(3, Math.round((promptTokens + completionTokens) * 0.025));

      aiMeta = {
        provider: 'gemini',
        model: 'gemini-helium',
        promptTokens,
        completionTokens,
        costPaise,
        piiRedactedFields: piiFields,
        rawRedactedInput: redacted,
      };

      runSteps.push({
        stepType: 'AI_CALL',
        status: 'ok',
        durationMs: Math.max(1, Date.now() - tAi),
        summary: `Structured output validated (gemini-helium · ~${costPaise}p)`,
        createdAt: now(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI provider call failed';
      runSteps.push({
        stepType: 'AI_CALL',
        status: 'error',
        durationMs: Math.max(1, Date.now() - tAi),
        summary: msg.slice(0, 140),
        createdAt: now(),
      });
      row.status = 'FAILED';
      row.ruleScore = ruleScore;
      row.modelConfidence = 0;
      row.confidence = Number((ruleScore * 0.4).toFixed(2));
      row.riskFlags = Array.from(riskFlags);
      row.error = msg;
      row.runSteps = runSteps;
      row.updatedAt = now();

      if (row.attempts >= org.approvalPolicy.retryMaxAttempts) {
        db.dlqEntries.unshift({
          id: makeId('dlq'),
          orgId: org.id,
          taskId: row.taskId,
          rowId: row.id,
          queue: 'task-row-ai',
          reason: `Exceeded ${org.approvalPolicy.retryMaxAttempts} attempts`,
          error: msg,
          attempts: row.attempts,
          status: 'pending',
          replayedAt: null,
          createdAt: now(),
        });
      }
      return row;
    }
  } else {
    runSteps.push({
      stepType: 'AI_CALL',
      status: 'skipped',
      durationMs: 1,
      summary: 'Rules-only mode selected (zero AI token cost)',
      createdAt: now(),
    });
  }

  // 5. Weighted Confidence Scoring
  const completeness = missingFields.length === 0 ? 1 : Math.max(0.2, 1 - missingFields.length * 0.25);
  const confidence = Number((ruleScore * 0.4 + modelConfidence * 0.45 + completeness * 0.15).toFixed(2));
  const threshold = Math.max(org.approvalPolicy.autoApproveThreshold, template.defaultConfidenceThreshold);

  if (confidence < threshold) {
    riskFlags.add('LOW_CONFIDENCE');
  }

  row.ruleScore = ruleScore;
  row.modelConfidence = Number(modelConfidence.toFixed(2));
  row.confidence = confidence;
  row.outputJson = outputJson;
  row.aiMeta = aiMeta;

  // 6. Routing Decision (Non-negotiable: outbound/payment NEVER auto-deliver)
  const mandatoryReview =
    !org.approvalPolicy.allowAutoDeliver ||
    riskFlags.has('OUTBOUND_ACTION') ||
    riskFlags.has('PAYMENT_RELATED') ||
    riskFlags.has('LOW_CONFIDENCE') ||
    riskFlags.has('MISSING_FIELDS') ||
    riskFlags.has('DUPLICATE_ROW') ||
    confidence < threshold;

  if (mandatoryReview) {
    row.status = 'NEEDS_REVIEW';
    row.creditCharged = false;
    runSteps.push({
      stepType: 'ROUTING',
      status: 'warn',
      durationMs: 2,
      summary: `Routed to NEEDS_REVIEW (${Array.from(riskFlags).join(', ') || 'policy threshold'})`,
      createdAt: now(),
    });
  } else {
    row.status = 'DELIVERED';
    if (!row.creditCharged) {
      row.creditCharged = true;
      appendLedger(db, {
        orgId: org.id,
        delta: -1,
        reason: 'DEBIT',
        referenceType: 'task_row',
        referenceId: row.id,
        note: `Auto-delivered row #${row.rowIndex} (${template.key})`,
        createdBy: 'system',
      });
    }
    runSteps.push({
      stepType: 'ROUTING',
      status: 'ok',
      durationMs: 2,
      summary: `Auto-delivered (confidence ${confidence.toFixed(2)} >= ${threshold.toFixed(2)})`,
      createdAt: now(),
    });
    runSteps.push({
      stepType: 'BILLING',
      status: 'ok',
      durationMs: 2,
      summary: 'Debited 1 credit from immutable ledger',
      createdAt: now(),
    });
  }

  row.riskFlags = Array.from(riskFlags);
  row.runSteps = runSteps;
  row.updatedAt = now();
  recomputeTaskTotals(db, row.taskId);
  return row;
}

/**
 * SSRF protection for customer webhook URLs.
 * Blocks non-http(s) schemes, localhost, and private/link-local IP ranges.
 */
export function validateWebhookUrl(rawUrl: string): { ok: boolean; error?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Only http:// and https:// webhook URLs are allowed.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '::1' || host.endsWith('.local') || host.endsWith('.internal')) {
      return { ok: false, error: 'Webhook URL cannot target internal or localhost hosts.' };
    }
    if (net.isIPv4(host)) {
      const parts = host.split('.').map(Number);
      if (
        parts[0] === 127 ||
        parts[0] === 10 ||
        parts[0] === 0 ||
        (parts[0] === 169 && parts[1] === 254) ||
        (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
        (parts[0] === 192 && parts[1] === 168)
      ) {
        return { ok: false, error: 'Webhook URL cannot target private IPv4 ranges.' };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Enter a valid webhook URL (e.g., https://example.com/webhooks/taskpilot).' };
  }
}

export function signWebhookPayload(secret: string, timestamp: string, payload: string): string {
  const hmac = crypto.createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `sha256=${hmac}`;
}

/**
 * Escapes CSV cell values to prevent spreadsheet formula injection (=, +, -, @).
 */
export function csvEscape(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
