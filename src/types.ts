export type Role = 'OWNER' | 'ADMIN' | 'REVIEWER' | 'DEVELOPER' | 'VIEWER' | 'SUPER_ADMIN';

export type PlanId = 'free_trial' | 'starter' | 'growth' | 'enterprise';

export type TaskStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'PARTIAL'
  | 'NEEDS_REVIEW'
  | 'APPROVED'
  | 'DELIVERED'
  | 'FAILED'
  | 'CANCELLED';

export type RowStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'NEEDS_REVIEW'
  | 'APPROVED'
  | 'DELIVERED'
  | 'REJECTED'
  | 'FAILED';

export type RiskFlag =
  | 'LOW_CONFIDENCE'
  | 'OUTBOUND_ACTION'
  | 'PAYMENT_RELATED'
  | 'PII_DETECTED'
  | 'POLICY_VIOLATION'
  | 'HIGH_VALUE_INVOICE'
  | 'MISSING_FIELDS'
  | 'DUPLICATE_ROW'
  | 'FREE_EMAIL_DOMAIN';

export type LedgerReason = 'CREDIT' | 'DEBIT' | 'REFUND' | 'ADJUSTMENT';

export type AppLanguage = 'en' | 'en_hi';

export interface ApprovalPolicy {
  autoApproveThreshold: number; // 0..1
  mandatoryReviewActions: string[];
  maxCostPerRowPaise: number;
  retryMaxAttempts: number;
  redactPiiBeforeAi: boolean;
  allowAutoDeliver: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  state: string; // Indian state for CGST/SGST vs IGST calculation
  gstin: string;
  timezone: string;
  currency: 'INR';
  aiProvider: 'gemini' | 'openai' | 'anthropic';
  dataRetentionDays: number;
  consentRecordedAt: string;
  status: 'active' | 'suspended';
  approvalPolicy: ApprovalPolicy;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  mfaEnabled: boolean;
  status: 'active' | 'disabled';
  createdAt: string;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  mfaEnabled: boolean;
  status: 'active' | 'disabled';
  role: Role;
  orgId: string;
  isSuperAdmin: boolean;
}

export interface Membership {
  id: string;
  userId: string;
  orgId: string;
  role: Role;
  createdAt: string;
}

export interface Invitation {
  id: string;
  orgId: string;
  email: string;
  role: Role;
  status: 'pending' | 'accepted' | 'revoked';
  token: string;
  expiresAt: string;
  createdAt: string;
}

export interface TemplateField {
  name: string;
  label: string;
  type: 'string' | 'number' | 'email' | 'phone' | 'gstin';
  required: boolean;
  description?: string;
}

export interface TaskTemplate {
  id: string;
  orgId: string;
  key: string;
  name: string;
  category: 'lead_verification' | 'invoice_followup' | 'catalog_cleanup' | 'custom';
  description: string;
  helperHi: string;
  inputSchema: TemplateField[];
  outputSchema: TemplateField[];
  rulesConfig: {
    checkDuplicates: boolean;
    requireBusinessEmail: boolean;
    validateIndianPhone: boolean;
    validateGstin: boolean;
    blockForbiddenKeywords: boolean;
  };
  aiPrompt: string;
  isOutboundAction: boolean;
  isPaymentRelated: boolean;
  defaultConfidenceThreshold: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface RunStep {
  stepType: 'VALIDATION' | 'RULES' | 'PII_REDACTION' | 'AI_CALL' | 'CONFIDENCE' | 'ROUTING' | 'DELIVERY' | 'REVIEW' | 'BILLING';
  status: 'ok' | 'warn' | 'error' | 'skipped';
  durationMs: number;
  summary: string;
  createdAt: string;
}

export interface AiOutputMeta {
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costPaise: number;
  piiRedactedFields: string[];
  rawRedactedInput: Record<string, unknown>;
}

export interface ReviewDecision {
  reviewerId: string;
  reviewerName: string;
  decision: 'APPROVED' | 'REJECTED' | 'EDITED';
  reason: string;
  edits?: Record<string, unknown>;
  decidedAt: string;
}

export interface TaskRow {
  id: string;
  orgId: string;
  taskId: string;
  rowIndex: number;
  inputJson: Record<string, unknown>;
  status: RowStatus;
  ruleScore: number;
  modelConfidence: number;
  confidence: number;
  riskFlags: RiskFlag[];
  outputJson: Record<string, unknown>;
  error: string | null;
  attempts: number;
  runSteps: RunStep[];
  aiMeta: AiOutputMeta | null;
  review: ReviewDecision | null;
  creditCharged: boolean;
  updatedAt: string;
}

export interface Task {
  id: string;
  orgId: string;
  templateId: string;
  templateKey: string;
  templateName: string;
  title: string;
  source: 'csv' | 'form' | 'json' | 'api' | 'webhook';
  status: TaskStatus;
  idempotencyKey: string | null;
  createdBy: string;
  createdByName: string;
  useAi: boolean;
  totals: {
    totalRows: number;
    queued: number;
    needsReview: number;
    approved: number;
    delivered: number;
    rejected: number;
    failed: number;
  };
  costPaise: number;
  creditsCharged: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreditLedgerEntry {
  id: string;
  orgId: string;
  delta: number;
  reason: LedgerReason;
  referenceType: 'task_row' | 'plan_purchase' | 'admin_adjustment' | 'trial_grant' | 'refund';
  referenceId: string;
  note: string;
  balanceAfter: number;
  createdBy: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  orgId: string;
  number: string;
  planId: PlanId;
  planName: string;
  sacCode: string;
  subtotalInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  taxTotalInr: number;
  totalInr: number;
  customerGstin: string;
  customerName: string;
  customerState: string;
  supplierState: string;
  status: 'paid' | 'pending' | 'failed';
  paymentRef: string;
  paidAt: string;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  orgId: string;
  name: string;
  prefix: string;
  hashedKey: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface WebhookEndpoint {
  id: string;
  orgId: string;
  url: string;
  secretPreview: string;
  secret: string;
  events: string[];
  status: 'active' | 'paused';
  createdAt: string;
}

export interface WebhookDelivery {
  id: string;
  orgId: string;
  webhookId: string;
  url: string;
  event: string;
  payloadPreview: string;
  signature: string;
  timestamp: string;
  status: 'delivered' | 'failed';
  httpStatus: number;
  attempts: number;
  createdAt: string;
}

export interface IntegrationConfig {
  id: string;
  orgId: string;
  type: 'resend_email' | 'google_sheets' | 'slack_notify' | 'razorpay';
  label: string;
  accountHint: string;
  status: 'connected' | 'not_configured';
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  orgId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  ip: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  orgId: string;
  type: 'task_completed' | 'review_needed' | 'payment' | 'dlq_alert' | 'security';
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export interface DlqEntry {
  id: string;
  orgId: string;
  taskId: string;
  rowId: string;
  queue: string;
  reason: string;
  error: string;
  attempts: number;
  status: 'pending' | 'replayed';
  replayedAt: string | null;
  createdAt: string;
}

export interface AbuseSignal {
  id: string;
  orgId: string;
  orgName: string;
  severity: 'low' | 'medium' | 'high';
  signalType: string;
  detail: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  audience: string;
  priceInr: number;
  credits: number;
  seats: number;
  templatesLimit: number | null;
  exports: string;
  support: string;
  features: string[];
}

export interface MemberView {
  id: string;
  userId: string;
  email: string;
  name: string;
  role: Role;
  mfaEnabled: boolean;
  joinedAt: string;
}

export interface DatabaseSchema {
  organizations: Organization[];
  users: User[];
  memberships: Membership[];
  invitations: Invitation[];
  taskTemplates: TaskTemplate[];
  tasks: Task[];
  taskRows: TaskRow[];
  creditLedger: CreditLedgerEntry[];
  invoices: Invoice[];
  apiKeys: ApiKeyRecord[];
  webhooks: WebhookEndpoint[];
  webhookDeliveries: WebhookDelivery[];
  integrations: IntegrationConfig[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  dlqEntries: DlqEntry[];
  abuseSignals: AbuseSignal[];
}
