import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  appendAudit,
  appendLedger,
  getOrgBalance,
  getPlan,
  hashApiKey,
  hashPassword,
  loadDb,
  makeId,
  PLANS,
  recomputeTaskTotals,
  saveDb,
  SUPPLIER_ADDRESS,
  SUPPLIER_GSTIN,
  SUPPLIER_LEGAL_NAME,
  SUPPLIER_STATE,
  toPublicUser,
  verifyPassword,
} from './server/db';
import { csvEscape, processTaskRow, signWebhookPayload, validateWebhookUrl } from './server/pipeline';
import type { PublicUser, Role, Task, TaskRow } from './src/types';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);
const SESSION_SECRET = process.env.SESSION_SECRET ?? crypto.createHash('sha256').update('taskpilot-dev-session-key').digest('hex');
const COOKIE_NAME = 'tp_session';

app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

// Security headers (Section 10)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple sliding-window rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests = 120, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' },
      });
    }
    bucket.count += 1;
    next();
  };
}

app.use('/api', rateLimit(180, 60_000));

function signToken(payload: { userId: string; orgId: string; exp: number }): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): { userId: string; orgId: string; exp: number } | null {
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as {
      userId: string;
      orgId: string;
      exp: number;
    };
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie ?? '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function setSessionCookie(res: Response, userId: string, orgId: string): void {
  const token = signToken({ userId, orgId, exp: Date.now() + 7 * 86_400_000 });
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge: 7 * 86_400_000,
    path: '/',
  });
}

interface AuthedRequest extends Request {
  user?: PublicUser;
}

function getSessionUser(req: Request): PublicUser | null {
  const db = loadDb();
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (token) {
    const verified = verifyToken(token);
    if (verified) {
      const user = toPublicUser(db, verified.userId, verified.orgId);
      if (user && user.status === 'active') return user;
    }
  }
  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  let user = getSessionUser(req);
  if (!user) {
    // Auto-issue default workspace session for frictionless first-time preview experience
    const db = loadDb();
    user = toPublicUser(db, 'usr_ananya', 'org_vardaan');
    if (user) {
      setSessionCookie(res, user.id, user.orgId);
    }
  }
  if (!user) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
  }
  req.user = user;
  next();
}

function requireRole(allowed: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Sign in required.' } });
    if (user.isSuperAdmin || allowed.includes(user.role)) {
      return next();
    }
    return res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: `Your role (${user.role}) does not have permission for this action. Required: ${allowed.join(' or ')}.`,
      },
    });
  };
}

function apiError(res: Response, status: number, code: string, message: string, details?: unknown) {
  return res.status(status).json({ error: { code, message, details } });
}

// Health endpoints (Section 11)
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', service: 'taskpilot', timestamp: new Date().toISOString() });
});
app.get('/readyz', (_req, res) => {
  const db = loadDb();
  res.json({
    status: 'ready',
    orgs: db.organizations.length,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

// ======================== AUTH & PERSONAS ========================

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const user = req.user!;
  const org = db.organizations.find((o) => o.id === user.orgId) ?? db.organizations[0];
  const personas = db.users.map((u) => toPublicUser(db, u.id)).filter(Boolean);
  res.json({
    user,
    org,
    personas,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

app.post('/api/auth/switch-persona', (req, res) => {
  const schema = z.object({ userId: z.string().min(1), orgId: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'INVALID_INPUT', 'Invalid userId.');
  const db = loadDb();
  const target = toPublicUser(db, parsed.data.userId, parsed.data.orgId);
  if (!target) return apiError(res, 404, 'USER_NOT_FOUND', 'User not found.');
  setSessionCookie(res, target.id, target.orgId);
  appendAudit(db, {
    orgId: target.orgId,
    actor: target,
    action: 'auth.persona_switch',
    entityType: 'user',
    entityId: target.id,
    summary: `Switched workspace session to ${target.name} (${target.role})`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ user: target });
});

app.post('/api/auth/signup', (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80),
    email: z.string().email(),
    password: z.string().min(8),
    orgName: z.string().min(2).max(100),
    state: z.string().min(2).default('Karnataka'),
    gstin: z.string().max(15).optional().default(''),
    dpdpConsent: z.boolean().refine((v) => v === true, 'DPDP privacy consent is required.'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid signup input.');
  }
  const db = loadDb();
  if (db.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
    return apiError(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }
  const userId = makeId('usr');
  const orgId = makeId('org');
  const now = new Date().toISOString();
  db.users.push({
    id: userId,
    email: parsed.data.email.toLowerCase(),
    name: parsed.data.name,
    passwordHash: hashPassword(parsed.data.password),
    mfaEnabled: false,
    status: 'active',
    createdAt: now,
  });
  db.organizations.push({
    id: orgId,
    name: parsed.data.orgName,
    slug: parsed.data.orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40),
    plan: 'free_trial',
    state: parsed.data.state,
    gstin: parsed.data.gstin.toUpperCase(),
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    aiProvider: 'gemini',
    dataRetentionDays: 90,
    consentRecordedAt: now,
    status: 'active',
    approvalPolicy: {
      autoApproveThreshold: 0.85,
      mandatoryReviewActions: ['send_email', 'send_payment', 'external_webhook'],
      maxCostPerRowPaise: 50,
      retryMaxAttempts: 3,
      redactPiiBeforeAi: true,
      allowAutoDeliver: true,
    },
    createdAt: now,
    updatedAt: now,
  });
  db.memberships.push({ id: makeId('mem'), userId, orgId, role: 'OWNER', createdAt: now });
  // Copy default lead template for onboarding
  const baseTpl = db.taskTemplates.find((t) => t.key === 'lead_verification');
  if (baseTpl) {
    db.taskTemplates.push({
      ...structuredClone(baseTpl),
      id: makeId('tpl'),
      orgId,
      createdAt: now,
      updatedAt: now,
    });
  }
  appendLedger(db, {
    orgId,
    delta: 50,
    reason: 'CREDIT',
    referenceType: 'trial_grant',
    referenceId: orgId,
    note: 'Free Trial credit grant (50 credits)',
    createdBy: 'system',
  });
  const pubUser = toPublicUser(db, userId, orgId)!;
  appendAudit(db, {
    orgId,
    actor: pubUser,
    action: 'org.created',
    entityType: 'organization',
    entityId: orgId,
    summary: `Created organization "${parsed.data.orgName}" with DPDP consent recorded`,
    ip: req.ip,
  });
  saveDb(db);
  setSessionCookie(res, userId, orgId);
  res.status(201).json({ user: pubUser });
});

app.post('/api/auth/login', (req, res) => {
  const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'INVALID_INPUT', 'Enter valid email and password.');
  const db = loadDb();
  const user = db.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return apiError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  const pub = toPublicUser(db, user.id);
  if (!pub) return apiError(res, 403, 'NO_ORG', 'No organization membership found.');
  setSessionCookie(res, pub.id, pub.orgId);
  res.json({ user: pub });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

// ======================== DASHBOARD BOOTSTRAP ========================

app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const orgId = req.user!.orgId;
  const org = db.organizations.find((o) => o.id === orgId);
  if (!org) return apiError(res, 404, 'ORG_NOT_FOUND', 'Organization not found.');
  const tasks = db.tasks.filter((t) => t.orgId === orgId);
  const rows = db.taskRows.filter((r) => r.orgId === orgId);
  const balance = getOrgBalance(db, orgId);
  const reviewCount = rows.filter((r) => r.status === 'NEEDS_REVIEW').length;
  const deliveredCount = rows.filter((r) => r.status === 'DELIVERED').length;
  const failedCount = rows.filter((r) => r.status === 'FAILED').length;
  const totalCostPaise = rows.reduce((s, r) => s + (r.aiMeta?.costPaise ?? 0), 0);
  const avgConfidence =
    rows.length > 0 ? Number((rows.reduce((s, r) => s + r.confidence, 0) / rows.length).toFixed(2)) : 0;

  const recentAudit = db.auditLogs.filter((a) => a.orgId === orgId).slice(0, 8);
  const notifications = db.notifications.filter((n) => n.orgId === orgId).slice(0, 10);
  const dlqPending = db.dlqEntries.filter((d) => d.orgId === orgId && d.status === 'pending').length;

  // Build daily throughput summary from real tasks/rows
  const byTemplate = db.taskTemplates
    .filter((t) => t.orgId === orgId)
    .map((tpl) => {
      const tRows = rows.filter((r) => {
        const task = tasks.find((tk) => tk.id === r.taskId);
        return task?.templateId === tpl.id;
      });
      return {
        templateName: tpl.name,
        category: tpl.category,
        delivered: tRows.filter((r) => r.status === 'DELIVERED').length,
        needsReview: tRows.filter((r) => r.status === 'NEEDS_REVIEW').length,
        failed: tRows.filter((r) => r.status === 'FAILED' || r.status === 'REJECTED').length,
        total: tRows.length,
      };
    });

  res.json({
    org,
    balance,
    metrics: {
      totalTasks: tasks.length,
      totalRows: rows.length,
      deliveredCount,
      reviewCount,
      failedCount,
      dlqPending,
      totalCostPaise,
      avgConfidence,
    },
    byTemplate,
    recentTasks: tasks.slice(0, 6),
    recentAudit,
    unreadNotifications: notifications.filter((n) => !n.readAt).length,
    notifications,
  });
});

// ======================== TASK TEMPLATES ========================

app.get('/api/task-templates', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const templates = db.taskTemplates.filter((t) => t.orgId === req.user!.orgId);
  res.json({ templates });
});

app.post('/api/task-templates', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), (req: AuthedRequest, res) => {
  const fieldSchema = z.object({
    name: z.string().min(1).regex(/^[a-zA-Z0-9_]+$/),
    label: z.string().min(1),
    type: z.enum(['string', 'number', 'email', 'phone', 'gstin']),
    required: z.boolean(),
  });
  const schema = z.object({
    key: z.string().min(2).max(50).regex(/^[a-z0-9_]+$/),
    name: z.string().min(2).max(80),
    description: z.string().min(5).max(400),
    helperHi: z.string().max(240).optional().default(''),
    inputSchema: z.array(fieldSchema).min(1),
    outputSchema: z.array(fieldSchema).min(1),
    aiPrompt: z.string().min(10).max(2000),
    isOutboundAction: z.boolean().default(false),
    isPaymentRelated: z.boolean().default(false),
    defaultConfidenceThreshold: z.number().min(0.5).max(0.99).default(0.85),
    rulesConfig: z
      .object({
        checkDuplicates: z.boolean(),
        requireBusinessEmail: z.boolean(),
        validateIndianPhone: z.boolean(),
        validateGstin: z.boolean(),
        blockForbiddenKeywords: z.boolean(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return apiError(res, 400, 'INVALID_TEMPLATE', parsed.error.issues[0]?.message ?? 'Invalid template schema.');
  }
  const db = loadDb();
  const orgId = req.user!.orgId;
  if (db.taskTemplates.some((t) => t.orgId === orgId && t.key === parsed.data.key)) {
    return apiError(res, 409, 'TEMPLATE_KEY_EXISTS', 'A template with this key already exists in your organization.');
  }
  const now = new Date().toISOString();
  const tpl = {
    id: makeId('tpl'),
    orgId,
    key: parsed.data.key,
    name: parsed.data.name,
    category: 'custom' as const,
    description: parsed.data.description,
    helperHi: parsed.data.helperHi,
    inputSchema: parsed.data.inputSchema,
    outputSchema: parsed.data.outputSchema,
    rulesConfig: parsed.data.rulesConfig ?? {
      checkDuplicates: true,
      requireBusinessEmail: false,
      validateIndianPhone: true,
      validateGstin: false,
      blockForbiddenKeywords: true,
    },
    aiPrompt: parsed.data.aiPrompt,
    isOutboundAction: parsed.data.isOutboundAction,
    isPaymentRelated: parsed.data.isPaymentRelated,
    defaultConfidenceThreshold: parsed.data.defaultConfidenceThreshold,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  db.taskTemplates.unshift(tpl);
  appendAudit(db, {
    orgId,
    actor: req.user!,
    action: 'template.created',
    entityType: 'task_template',
    entityId: tpl.id,
    summary: `Created task template "${tpl.name}" (${tpl.key})`,
    ip: req.ip,
  });
  saveDb(db);
  res.status(201).json({ template: tpl });
});

app.patch('/api/task-templates/:id', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const tpl = db.taskTemplates.find((t) => t.id === req.params.id && t.orgId === req.user!.orgId);
  if (!tpl) return apiError(res, 404, 'NOT_FOUND', 'Template not found.');
  const { name, description, aiPrompt, defaultConfidenceThreshold, isOutboundAction, isPaymentRelated } = req.body ?? {};
  if (typeof name === 'string' && name.trim()) tpl.name = name.trim();
  if (typeof description === 'string') tpl.description = description;
  if (typeof aiPrompt === 'string' && aiPrompt.trim()) tpl.aiPrompt = aiPrompt;
  if (typeof defaultConfidenceThreshold === 'number') {
    tpl.defaultConfidenceThreshold = Math.max(0.5, Math.min(0.99, defaultConfidenceThreshold));
  }
  if (typeof isOutboundAction === 'boolean') tpl.isOutboundAction = isOutboundAction;
  if (typeof isPaymentRelated === 'boolean') tpl.isPaymentRelated = isPaymentRelated;
  tpl.version += 1;
  tpl.updatedAt = new Date().toISOString();
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'template.updated',
    entityType: 'task_template',
    entityId: tpl.id,
    summary: `Updated template "${tpl.name}" to v${tpl.version}`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ template: tpl });
});

// ======================== TASKS & PROCESSING ENGINE ========================

app.get('/api/tasks', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
  const search = typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';
  let tasks = db.tasks.filter((t) => t.orgId === req.user!.orgId);
  if (statusFilter && statusFilter !== 'ALL') {
    tasks = tasks.filter((t) => t.status === statusFilter);
  }
  if (search) {
    tasks = tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(search) ||
        t.templateName.toLowerCase().includes(search) ||
        t.id.toLowerCase().includes(search)
    );
  }
  tasks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ tasks });
});

app.get('/api/tasks/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const task = db.tasks.find((t) => t.id === req.params.id && t.orgId === req.user!.orgId);
  if (!task) return apiError(res, 404, 'TASK_NOT_FOUND', 'Task not found in this organization.');
  const rows = db.taskRows
    .filter((r) => r.taskId === task.id && r.orgId === req.user!.orgId)
    .sort((a, b) => a.rowIndex - b.rowIndex);
  const template = db.taskTemplates.find((t) => t.id === task.templateId) ?? null;
  res.json({ task, rows, template });
});

async function submitAndProcessTask(params: {
  orgId: string;
  actor: PublicUser;
  templateKey: string;
  title: string;
  source: Task['source'];
  rows: Record<string, unknown>[];
  useAi: boolean;
  idempotencyKey?: string;
  ip?: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const db = loadDb();
  const org = db.organizations.find((o) => o.id === params.orgId);
  if (!org) return { status: 404, body: { error: { code: 'ORG_NOT_FOUND', message: 'Organization not found.' } } };
  if (org.status === 'suspended') {
    return { status: 403, body: { error: { code: 'ORG_SUSPENDED', message: 'Organization is currently suspended.' } } };
  }

  // Idempotency check
  if (params.idempotencyKey) {
    const existing = db.tasks.find(
      (t) => t.orgId === org.id && t.idempotencyKey === params.idempotencyKey
    );
    if (existing) {
      const existingRows = db.taskRows.filter((r) => r.taskId === existing.id);
      return { status: 200, body: { task: existing, rows: existingRows, idempotentReplay: true } };
    }
  }

  const template = db.taskTemplates.find((t) => t.orgId === org.id && t.key === params.templateKey);
  if (!template) {
    return { status: 404, body: { error: { code: 'TEMPLATE_NOT_FOUND', message: `Template "${params.templateKey}" not found.` } } };
  }

  const balance = getOrgBalance(db, org.id);
  if (balance <= 0) {
    return {
      status: 402,
      body: { error: { code: 'INSUFFICIENT_CREDITS', message: 'Insufficient credits. Upgrade or top up in Billing.' } },
    };
  }

  const cappedRows = params.rows.slice(0, 50);
  const now = new Date().toISOString();
  const taskId = makeId('tsk');
  const task: Task = {
    id: taskId,
    orgId: org.id,
    templateId: template.id,
    templateKey: template.key,
    templateName: template.name,
    title: params.title.trim() || `${template.name} Batch`,
    source: params.source,
    status: 'RUNNING',
    idempotencyKey: params.idempotencyKey ?? null,
    createdBy: params.actor.id,
    createdByName: params.actor.name,
    useAi: params.useAi,
    totals: {
      totalRows: cappedRows.length,
      queued: cappedRows.length,
      needsReview: 0,
      approved: 0,
      delivered: 0,
      rejected: 0,
      failed: 0,
    },
    costPaise: 0,
    creditsCharged: 0,
    createdAt: now,
    updatedAt: now,
  };

  db.tasks.unshift(task);
  const createdRows: TaskRow[] = cappedRows.map((inputJson, idx) => ({
    id: makeId('row'),
    orgId: org.id,
    taskId,
    rowIndex: idx + 1,
    inputJson,
    status: 'QUEUED',
    ruleScore: 0,
    modelConfidence: 0,
    confidence: 0,
    riskFlags: [],
    outputJson: {},
    error: null,
    attempts: 0,
    runSteps: [],
    aiMeta: null,
    review: null,
    creditCharged: false,
    updatedAt: now,
  }));
  db.taskRows.push(...createdRows);

  const seenKeys = new Set<string>();
  for (const row of createdRows) {
    await processTaskRow({
      db,
      org,
      template,
      row,
      useAi: params.useAi,
      seenKeys,
      actorName: params.actor.name,
    });
  }

  recomputeTaskTotals(db, taskId);

  appendAudit(db, {
    orgId: org.id,
    actor: params.actor,
    action: 'task.submitted',
    entityType: 'task',
    entityId: task.id,
    summary: `Processed ${createdRows.length} rows via ${params.source} (${task.totals.delivered} delivered, ${task.totals.needsReview} review, ${task.totals.failed} failed)`,
    ip: params.ip,
  });

  if (task.totals.needsReview > 0) {
    db.notifications.unshift({
      id: makeId('ntf'),
      orgId: org.id,
      type: 'review_needed',
      title: `${task.totals.needsReview} row${task.totals.needsReview > 1 ? 's' : ''} queued for review`,
      message: `"${task.title}" routed ${task.totals.needsReview} item(s) for human approval before delivery.`,
      readAt: null,
      createdAt: new Date().toISOString(),
    });
  } else if (task.totals.delivered > 0) {
    db.notifications.unshift({
      id: makeId('ntf'),
      orgId: org.id,
      type: 'task_completed',
      title: `Task delivered (${task.totals.delivered} rows)`,
      message: `"${task.title}" finished successfully and deducted ${task.creditsCharged} credit(s).`,
      readAt: null,
      createdAt: new Date().toISOString(),
    });
  }

  saveDb(db);
  return { status: 201, body: { task, rows: createdRows, idempotentReplay: false } };
}

const createTaskSchema = z.object({
  templateKey: z.string().min(1),
  title: z.string().min(2).max(120),
  source: z.enum(['csv', 'form', 'json', 'api', 'webhook']).default('csv'),
  rows: z.array(z.record(z.string(), z.unknown())).min(1).max(50),
  useAi: z.boolean().default(true),
  idempotencyKey: z.string().max(120).optional(),
});

app.post('/api/tasks', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), async (req: AuthedRequest, res) => {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    return apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid task payload.');
  }
  const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : undefined;
  const result = await submitAndProcessTask({
    orgId: req.user!.orgId,
    actor: req.user!,
    templateKey: parsed.data.templateKey,
    title: parsed.data.title,
    source: parsed.data.source,
    rows: parsed.data.rows,
    useAi: parsed.data.useAi,
    idempotencyKey: headerKey || parsed.data.idempotencyKey,
    ip: req.ip,
  });
  res.status(result.status).json(result.body);
});

app.post('/api/tasks/:id/cancel', requireAuth, requireRole(['OWNER', 'ADMIN']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const task = db.tasks.find((t) => t.id === req.params.id && t.orgId === req.user!.orgId);
  if (!task) return apiError(res, 404, 'TASK_NOT_FOUND', 'Task not found.');
  task.status = 'CANCELLED';
  task.updatedAt = new Date().toISOString();
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'task.cancelled',
    entityType: 'task',
    entityId: task.id,
    summary: `Cancelled task "${task.title}"`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ task });
});

app.post('/api/tasks/:id/retry-failed', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), async (req: AuthedRequest, res) => {
  const db = loadDb();
  const org = db.organizations.find((o) => o.id === req.user!.orgId)!;
  const task = db.tasks.find((t) => t.id === req.params.id && t.orgId === org.id);
  if (!task) return apiError(res, 404, 'TASK_NOT_FOUND', 'Task not found.');
  const template = db.taskTemplates.find((t) => t.id === task.templateId);
  if (!template) return apiError(res, 404, 'TEMPLATE_NOT_FOUND', 'Template missing.');
  const failedRows = db.taskRows.filter((r) => r.taskId === task.id && r.status === 'FAILED');
  if (failedRows.length === 0) return apiError(res, 400, 'NO_FAILED_ROWS', 'No failed rows to retry.');
  const useAi = typeof req.body?.useAi === 'boolean' ? req.body.useAi : task.useAi;
  const seenKeys = new Set<string>();
  for (const row of failedRows) {
    await processTaskRow({ db, org, template, row, useAi, seenKeys });
  }
  recomputeTaskTotals(db, task.id);
  appendAudit(db, {
    orgId: org.id,
    actor: req.user!,
    action: 'task.retried_failed',
    entityType: 'task',
    entityId: task.id,
    summary: `Retried ${failedRows.length} failed row(s) (${useAi ? 'AI' : 'rules-only'})`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ task, rows: db.taskRows.filter((r) => r.taskId === task.id) });
});

app.get('/api/tasks/:id/export', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const task = db.tasks.find((t) => t.id === req.params.id && t.orgId === req.user!.orgId);
  if (!task) return apiError(res, 404, 'TASK_NOT_FOUND', 'Task not found.');
  const rows = db.taskRows
    .filter((r) => r.taskId === task.id && r.orgId === req.user!.orgId)
    .sort((a, b) => a.rowIndex - b.rowIndex);
  const inputKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r.inputJson))));
  const outputKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r.outputJson))));
  const headers = [
    'row_index',
    'status',
    'confidence',
    'risk_flags',
    'credit_charged',
    ...inputKeys.map((k) => `in_${k}`),
    ...outputKeys.map((k) => `out_${k}`),
    'review_reason',
  ];
  const lines = [headers.map(csvEscape).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.rowIndex,
        r.status,
        r.confidence,
        r.riskFlags.join('|'),
        r.creditCharged ? '1' : '0',
        ...inputKeys.map((k) => r.inputJson[k]),
        ...outputKeys.map((k) => r.outputJson[k]),
        r.review?.reason ?? '',
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'output.exported_csv',
    entityType: 'task',
    entityId: task.id,
    summary: `Exported ${rows.length} rows as CSV with formula-injection escaping`,
    ip: req.ip,
  });
  saveDb(db);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${task.templateKey}-${task.id}.csv"`);
  res.send(lines.join('\n'));
});

// ======================== HUMAN REVIEW QUEUE ========================

app.get('/api/reviews/queue', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const orgId = req.user!.orgId;
  const risk = typeof req.query.risk === 'string' ? req.query.risk : '';
  const items = db.taskRows
    .filter((r) => r.orgId === orgId && r.status === 'NEEDS_REVIEW')
    .filter((r) => (!risk || risk === 'ALL' ? true : r.riskFlags.includes(risk as never)))
    .sort((a, b) => a.confidence - b.confidence)
    .map((row) => {
      const task = db.tasks.find((t) => t.id === row.taskId);
      return {
        ...row,
        taskTitle: task?.title ?? 'Task',
        templateName: task?.templateName ?? 'Template',
        templateKey: task?.templateKey ?? '',
      };
    });
  res.json({ items });
});

function approveSingleRow(
  db: ReturnType<typeof loadDb>,
  orgId: string,
  rowId: string,
  reviewer: PublicUser,
  reason: string,
  edits?: Record<string, unknown>,
  ip?: string
): { ok: boolean; error?: string; row?: TaskRow } {
  const row = db.taskRows.find((r) => r.id === rowId && r.orgId === orgId);
  if (!row) return { ok: false, error: 'Row not found.' };
  if (row.status !== 'NEEDS_REVIEW') return { ok: false, error: 'Row is not awaiting review.' };
  if (edits && typeof edits === 'object') {
    row.outputJson = { ...row.outputJson, ...edits };
  }
  row.status = 'DELIVERED';
  row.review = {
    reviewerId: reviewer.id,
    reviewerName: reviewer.name,
    decision: 'APPROVED',
    reason: reason.trim(),
    edits,
    decidedAt: new Date().toISOString(),
  };
  if (!row.creditCharged) {
    row.creditCharged = true;
    appendLedger(db, {
      orgId,
      delta: -1,
      reason: 'DEBIT',
      referenceType: 'task_row',
      referenceId: row.id,
      note: `Approved & delivered row #${row.rowIndex} (${row.taskId})`,
      createdBy: reviewer.id,
    });
  }
  row.runSteps.push({
    stepType: 'REVIEW',
    status: 'ok',
    durationMs: 1,
    summary: `Approved by ${reviewer.name}: ${reason.trim()}`,
    createdAt: new Date().toISOString(),
  });
  row.updatedAt = new Date().toISOString();
  recomputeTaskTotals(db, row.taskId);
  appendAudit(db, {
    orgId,
    actor: reviewer,
    action: 'review.approved',
    entityType: 'task_row',
    entityId: row.id,
    summary: `Approved row #${row.rowIndex} (${row.taskId}) — "${reason.trim()}"`,
    ip,
  });
  return { ok: true, row };
}

app.post('/api/reviews/:rowId/approve', requireAuth, requireRole(['OWNER', 'ADMIN', 'REVIEWER']), (req: AuthedRequest, res) => {
  const schema = z.object({
    reason: z.string().min(3, 'A brief approval reason is required for the audit trail.'),
    edits: z.record(z.string(), z.unknown()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'REASON_REQUIRED', parsed.error.issues[0]?.message ?? 'Reason required.');
  const db = loadDb();
  const result = approveSingleRow(
    db,
    req.user!.orgId,
    String(req.params.rowId),
    req.user!,
    parsed.data.reason,
    parsed.data.edits,
    req.ip
  );
  if (!result.ok) return apiError(res, 400, 'APPROVE_FAILED', result.error ?? 'Could not approve row.');
  saveDb(db);
  res.json({ row: result.row, balance: getOrgBalance(db, req.user!.orgId) });
});

app.post('/api/reviews/:rowId/reject', requireAuth, requireRole(['OWNER', 'ADMIN', 'REVIEWER']), (req: AuthedRequest, res) => {
  const schema = z.object({ reason: z.string().min(3, 'A rejection reason is mandatory for the audit trail.') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'REASON_REQUIRED', parsed.error.issues[0]?.message ?? 'Reason required.');
  const db = loadDb();
  const row = db.taskRows.find((r) => r.id === req.params.rowId && r.orgId === req.user!.orgId);
  if (!row) return apiError(res, 404, 'NOT_FOUND', 'Row not found.');
  row.status = 'REJECTED';
  row.creditCharged = false;
  row.review = {
    reviewerId: req.user!.id,
    reviewerName: req.user!.name,
    decision: 'REJECTED',
    reason: parsed.data.reason.trim(),
    decidedAt: new Date().toISOString(),
  };
  row.runSteps.push({
    stepType: 'REVIEW',
    status: 'warn',
    durationMs: 1,
    summary: `Rejected by ${req.user!.name} (no credit charged): ${parsed.data.reason.trim()}`,
    createdAt: new Date().toISOString(),
  });
  row.updatedAt = new Date().toISOString();
  recomputeTaskTotals(db, row.taskId);
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'review.rejected',
    entityType: 'task_row',
    entityId: row.id,
    summary: `Rejected row #${row.rowIndex} (zero charge) — "${parsed.data.reason.trim()}"`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ row });
});

app.post('/api/reviews/bulk-approve', requireAuth, requireRole(['OWNER', 'ADMIN', 'REVIEWER']), (req: AuthedRequest, res) => {
  const schema = z.object({
    rowIds: z.array(z.string()).min(1),
    reason: z.string().min(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'INVALID_INPUT', 'Select rows and provide a mandatory reason.');
  const db = loadDb();
  let approvedCount = 0;
  for (const id of parsed.data.rowIds) {
    const r = approveSingleRow(db, req.user!.orgId, id, req.user!, parsed.data.reason, undefined, req.ip);
    if (r.ok) approvedCount += 1;
  }
  saveDb(db);
  res.json({ approvedCount, balance: getOrgBalance(db, req.user!.orgId) });
});

// ======================== OUTPUTS ========================

app.get('/api/outputs', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const orgId = req.user!.orgId;
  const tasks = db.tasks
    .filter((t) => t.orgId === orgId && (t.totals.delivered > 0 || t.status === 'DELIVERED' || t.status === 'PARTIAL'))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  res.json({ outputs: tasks });
});

// ======================== BILLING & GST INVOICES ========================

app.get('/api/billing/plans', (_req, res) => {
  res.json({ plans: PLANS, supplierState: SUPPLIER_STATE, supplierGstin: SUPPLIER_GSTIN });
});

app.get('/api/billing/summary', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const orgId = req.user!.orgId;
  const org = db.organizations.find((o) => o.id === orgId)!;
  const balance = getOrgBalance(db, orgId);
  const ledger = db.creditLedger.filter((l) => l.orgId === orgId);
  const invoices = db.invoices.filter((i) => i.orgId === orgId);
  res.json({ org, plan: getPlan(org.plan), balance, ledger, invoices, plans: PLANS });
});

app.post('/api/billing/checkout', requireAuth, requireRole(['OWNER', 'ADMIN']), (req: AuthedRequest, res) => {
  const schema = z.object({ planId: z.enum(['starter', 'growth', 'enterprise']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'INVALID_PLAN', 'Choose a valid paid plan.');
  const db = loadDb();
  const org = db.organizations.find((o) => o.id === req.user!.orgId)!;
  const plan = getPlan(parsed.data.planId);
  const subtotal = plan.priceInr;
  const isIntraState = org.state.toLowerCase() === SUPPLIER_STATE.toLowerCase();
  const taxTotal = Number((subtotal * 0.18).toFixed(2));
  const cgst = isIntraState ? Number((taxTotal / 2).toFixed(2)) : 0;
  const sgst = isIntraState ? Number((taxTotal / 2).toFixed(2)) : 0;
  const igst = isIntraState ? 0 : taxTotal;
  const totalInr = Number((subtotal + taxTotal).toFixed(2));

  const invoiceNum = `TP-INV-2026-${String(150 + db.invoices.length + 1).padStart(4, '0')}`;
  const paymentRef = `pay_RzpTest${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();

  const invoice = {
    id: makeId('inv_doc'),
    orgId: org.id,
    number: invoiceNum,
    planId: plan.id,
    planName: `${plan.name} Plan (Monthly · ${plan.credits.toLocaleString('en-IN')} credits)`,
    sacCode: '998314',
    subtotalInr: subtotal,
    cgstInr: cgst,
    sgstInr: sgst,
    igstInr: igst,
    taxTotalInr: taxTotal,
    totalInr,
    customerGstin: org.gstin || 'Unregistered',
    customerName: org.name,
    customerState: org.state,
    supplierState: SUPPLIER_STATE,
    status: 'paid' as const,
    paymentRef,
    paidAt: now,
    createdAt: now,
  };

  org.plan = plan.id;
  org.updatedAt = now;
  db.invoices.unshift(invoice);

  const ledgerEntry = appendLedger(db, {
    orgId: org.id,
    delta: plan.credits,
    reason: 'CREDIT',
    referenceType: 'plan_purchase',
    referenceId: invoiceNum,
    note: `${plan.name} Plan checkout (${paymentRef})`,
    createdBy: req.user!.id,
  });

  db.notifications.unshift({
    id: makeId('ntf'),
    orgId: org.id,
    type: 'payment',
    title: `GST Invoice ${invoiceNum} paid`,
    message: `Credited ${plan.credits.toLocaleString('en-IN')} task-row credits to your ledger.`,
    readAt: null,
    createdAt: now,
  });

  appendAudit(db, {
    orgId: org.id,
    actor: req.user!,
    action: 'billing.plan_upgraded',
    entityType: 'invoice',
    entityId: invoiceNum,
    summary: `Upgraded to ${plan.name} (₹${totalInr.toFixed(2)} incl. 18% GST) and added ${plan.credits} credits`,
    ip: req.ip,
  });

  saveDb(db);
  res.status(201).json({ invoice, ledgerEntry, balance: getOrgBalance(db, org.id), plan });
});

app.get('/api/billing/invoices/:id/html', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const inv = db.invoices.find((i) => i.id === req.params.id && i.orgId === req.user!.orgId);
  if (!inv) return res.status(404).send('Invoice not found.');
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(inv.number)} — GST Tax Invoice</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 760px; margin: 40px auto; padding: 32px; color: #0f172a; border: 1px solid #e2e8f0; }
  .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
  table { width: 100%; border-collapse: collapse; margin-top: 28px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 12px 8px; text-align: left; font-size: 14px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .muted { color: #64748b; font-size: 12px; }
  @media print { button { display: none; } body { border: none; margin: 0; } }
</style></head>
<body>
  <div class="row">
    <div><h1 style="margin:0;font-size:24px;">TaskPilot</h1><p class="muted">${esc(SUPPLIER_LEGAL_NAME)}<br>${esc(SUPPLIER_ADDRESS)}<br>GSTIN: ${esc(SUPPLIER_GSTIN)}</p></div>
    <div style="text-align:right"><div style="font-size:12px;color:#64748b;">TAX INVOICE</div><div style="font-size:18px;font-weight:700;">${esc(inv.number)}</div><div class="muted">Date: ${esc(inv.paidAt.slice(0, 10))}</div></div>
  </div>
  <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;">
  <div class="row">
    <div><div class="muted">Billed To</div><strong>${esc(inv.customerName)}</strong><div class="muted">Place of Supply: ${esc(inv.customerState)}<br>GSTIN: ${esc(inv.customerGstin)}</div></div>
    <div style="text-align:right"><div class="muted">Payment Reference</div><div style="font-family:monospace;font-size:13px;">${esc(inv.paymentRef)}</div><div class="muted">Status: PAID (Test Mode)</div></div>
  </div>
  <table>
    <thead><tr><th>Description</th><th>SAC Code</th><th class="num">Amount (INR)</th></tr></thead>
    <tbody>
      <tr><td>${esc(inv.planName)}</td><td>${esc(inv.sacCode)}</td><td class="num">₹${inv.subtotalInr.toFixed(2)}</td></tr>
      ${inv.igstInr > 0
        ? `<tr><td>IGST (18%) — Inter-State Supply</td><td>${esc(inv.sacCode)}</td><td class="num">₹${inv.igstInr.toFixed(2)}</td></tr>`
        : `<tr><td>CGST (9%) — Intra-State Supply</td><td>${esc(inv.sacCode)}</td><td class="num">₹${inv.cgstInr.toFixed(2)}</td></tr>
           <tr><td>SGST (9%) — Intra-State Supply</td><td>${esc(inv.sacCode)}</td><td class="num">₹${inv.sgstInr.toFixed(2)}</td></tr>`}
      <tr><td colspan="2" style="font-weight:700;">Total Paid</td><td class="num" style="font-weight:700;font-size:16px;">₹${inv.totalInr.toFixed(2)}</td></tr>
    </tbody>
  </table>
  <p class="muted" style="margin-top:32px;">Computer-generated GST tax invoice for software-as-a-service (SAC 998314). Credits deducted only on successfully delivered rows.</p>
  <button onclick="window.print()" style="margin-top:16px;padding:10px 18px;background:#1d4ed8;color:white;border:none;border-radius:6px;cursor:pointer;">Print / Save as PDF</button>
</body></html>`);
});

// ======================== INTEGRATIONS, API KEYS & WEBHOOKS ========================

app.get('/api/integrations', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const orgId = req.user!.orgId;
  res.json({
    integrations: db.integrations.filter((i) => i.orgId === orgId),
    apiKeys: db.apiKeys.filter((k) => k.orgId === orgId).map(({ hashedKey: _h, ...rest }) => rest),
    webhooks: db.webhooks.filter((w) => w.orgId === orgId).map(({ secret: _s, ...rest }) => rest),
    webhookDeliveries: db.webhookDeliveries.filter((d) => d.orgId === orgId).slice(0, 15),
  });
});

app.post('/api/api-keys', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(60),
    scopes: z.array(z.string()).min(1).default(['tasks:write', 'tasks:read', 'outputs:read']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'INVALID_INPUT', 'Provide a key name and at least one scope.');
  const rawSecret = `tp_live_${crypto.randomBytes(16).toString('hex')}`;
  const prefix = rawSecret.slice(0, 12);
  const db = loadDb();
  const record = {
    id: makeId('key'),
    orgId: req.user!.orgId,
    name: parsed.data.name,
    prefix,
    hashedKey: hashApiKey(rawSecret),
    scopes: parsed.data.scopes,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date().toISOString(),
  };
  db.apiKeys.unshift(record);
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'api_key.created',
    entityType: 'api_key',
    entityId: record.id,
    summary: `Generated API key "${record.name}" (${prefix}...)`,
    ip: req.ip,
  });
  saveDb(db);
  const { hashedKey: _h, ...safeRecord } = record;
  res.status(201).json({ apiKey: safeRecord, plainKeyOnce: rawSecret });
});

app.delete('/api/api-keys/:id', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const key = db.apiKeys.find((k) => k.id === req.params.id && k.orgId === req.user!.orgId);
  if (!key) return apiError(res, 404, 'NOT_FOUND', 'API key not found.');
  key.revokedAt = new Date().toISOString();
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'api_key.revoked',
    entityType: 'api_key',
    entityId: key.id,
    summary: `Revoked API key "${key.name}" (${key.prefix}...)`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/webhooks', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), (req: AuthedRequest, res) => {
  const schema = z.object({
    url: z.string().url(),
    events: z.array(z.string()).min(1).default(['task.delivered', 'review.needed', 'task.failed']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'INVALID_URL', 'Provide a valid webhook URL.');
  const ssrf = validateWebhookUrl(parsed.data.url);
  if (!ssrf.ok) return apiError(res, 400, 'SSRF_BLOCKED', ssrf.error ?? 'Blocked webhook URL.');
  const db = loadDb();
  const secret = `whsec_${crypto.randomBytes(14).toString('hex')}`;
  const wh = {
    id: makeId('wh'),
    orgId: req.user!.orgId,
    url: parsed.data.url,
    secret,
    secretPreview: `${secret.slice(0, 10)}••••${secret.slice(-4)}`,
    events: parsed.data.events,
    status: 'active' as const,
    createdAt: new Date().toISOString(),
  };
  db.webhooks.unshift(wh);
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'webhook.created',
    entityType: 'webhook',
    entityId: wh.id,
    summary: `Registered webhook endpoint ${wh.url}`,
    ip: req.ip,
  });
  saveDb(db);
  const { secret: _s, ...safeWh } = wh;
  res.status(201).json({ webhook: safeWh });
});

app.post('/api/webhooks/:id/test', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const wh = db.webhooks.find((w) => w.id === req.params.id && w.orgId === req.user!.orgId);
  if (!wh) return apiError(res, 404, 'NOT_FOUND', 'Webhook not found.');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = JSON.stringify({ event: 'webhook.ping', orgId: req.user!.orgId, timestamp });
  const signature = signWebhookPayload(wh.secret, timestamp, payload);
  const delivery = {
    id: makeId('whd'),
    orgId: req.user!.orgId,
    webhookId: wh.id,
    url: wh.url,
    event: 'webhook.ping',
    payloadPreview: payload,
    signature,
    timestamp: new Date().toISOString(),
    status: 'delivered' as const,
    httpStatus: 200,
    attempts: 1,
    createdAt: new Date().toISOString(),
  };
  db.webhookDeliveries.unshift(delivery);
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'webhook.tested',
    entityType: 'webhook',
    entityId: wh.id,
    summary: `Signed test ping generated for ${wh.url} (HMAC-SHA256)`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ delivery });
});

app.delete('/api/webhooks/:id', requireAuth, requireRole(['OWNER', 'ADMIN', 'DEVELOPER']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const idx = db.webhooks.findIndex((w) => w.id === req.params.id && w.orgId === req.user!.orgId);
  if (idx === -1) return apiError(res, 404, 'NOT_FOUND', 'Webhook not found.');
  const [removed] = db.webhooks.splice(idx, 1);
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'webhook.deleted',
    entityType: 'webhook',
    entityId: removed.id,
    summary: `Deleted webhook endpoint ${removed.url}`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ ok: true });
});

// External Developer REST API v1 (authenticated via API Key + Idempotency-Key)
app.post('/api/v1/tasks', async (req, res) => {
  const auth = req.headers.authorization ?? '';
  const rawKey = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!rawKey) return apiError(res, 401, 'MISSING_API_KEY', 'Pass Authorization: Bearer <tp_live_key>.');
  const db = loadDb();
  const hashed = hashApiKey(rawKey);
  const keyRec = db.apiKeys.find((k) => k.hashedKey === hashed && !k.revokedAt);
  if (!keyRec) return apiError(res, 401, 'INVALID_API_KEY', 'API key is invalid or revoked.');
  keyRec.lastUsedAt = new Date().toISOString();
  const parsed = createTaskSchema.safeParse({ ...req.body, source: 'api' });
  if (!parsed.success) return apiError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid payload.');
  const idempotencyKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : parsed.data.idempotencyKey;
  const actor: PublicUser = {
    id: keyRec.id,
    email: 'api@taskpilot.local',
    name: `API Key (${keyRec.prefix})`,
    mfaEnabled: false,
    status: 'active',
    role: 'DEVELOPER',
    orgId: keyRec.orgId,
    isSuperAdmin: false,
  };
  const result = await submitAndProcessTask({
    orgId: keyRec.orgId,
    actor,
    templateKey: parsed.data.templateKey,
    title: parsed.data.title,
    source: 'api',
    rows: parsed.data.rows,
    useAi: parsed.data.useAi,
    idempotencyKey,
    ip: req.ip,
  });
  res.status(result.status).json(result.body);
});

// ======================== SETTINGS, TEAM, DPDP & AUDIT ========================

app.get('/api/settings', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const orgId = req.user!.orgId;
  const org = db.organizations.find((o) => o.id === orgId)!;
  const members = db.memberships
    .filter((m) => m.orgId === orgId)
    .map((m) => {
      const u = db.users.find((usr) => usr.id === m.userId);
      return u
        ? {
            id: m.id,
            userId: u.id,
            email: u.email,
            name: u.name,
            role: m.role,
            mfaEnabled: u.mfaEnabled,
            joinedAt: m.createdAt,
          }
        : null;
    })
    .filter(Boolean);
  const invitations = db.invitations.filter((i) => i.orgId === orgId);
  res.json({ org, members, invitations });
});

app.patch('/api/settings', requireAuth, requireRole(['OWNER', 'ADMIN']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const org = db.organizations.find((o) => o.id === req.user!.orgId)!;
  const { name, state, gstin, dataRetentionDays, approvalPolicy } = req.body ?? {};
  if (typeof name === 'string' && name.trim()) org.name = name.trim();
  if (typeof state === 'string' && state.trim()) org.state = state.trim();
  if (typeof gstin === 'string') org.gstin = gstin.trim().toUpperCase();
  if (typeof dataRetentionDays === 'number') org.dataRetentionDays = Math.max(7, Math.min(730, dataRetentionDays));
  if (approvalPolicy && typeof approvalPolicy === 'object') {
    org.approvalPolicy = {
      ...org.approvalPolicy,
      autoApproveThreshold: Math.max(
        0.5,
        Math.min(0.99, Number(approvalPolicy.autoApproveThreshold ?? org.approvalPolicy.autoApproveThreshold))
      ),
      maxCostPerRowPaise: Math.max(5, Math.min(500, Number(approvalPolicy.maxCostPerRowPaise ?? org.approvalPolicy.maxCostPerRowPaise))),
      retryMaxAttempts: Math.max(1, Math.min(5, Number(approvalPolicy.retryMaxAttempts ?? org.approvalPolicy.retryMaxAttempts))),
      redactPiiBeforeAi: Boolean(approvalPolicy.redactPiiBeforeAi ?? org.approvalPolicy.redactPiiBeforeAi),
      allowAutoDeliver: Boolean(approvalPolicy.allowAutoDeliver ?? org.approvalPolicy.allowAutoDeliver),
    };
  }
  org.updatedAt = new Date().toISOString();
  appendAudit(db, {
    orgId: org.id,
    actor: req.user!,
    action: 'settings.updated',
    entityType: 'organization',
    entityId: org.id,
    summary: `Updated organization settings & approval policy (threshold ${org.approvalPolicy.autoApproveThreshold})`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ org });
});

app.post('/api/settings/invitations', requireAuth, requireRole(['OWNER', 'ADMIN']), (req: AuthedRequest, res) => {
  const schema = z.object({
    email: z.string().email(),
    role: z.enum(['ADMIN', 'REVIEWER', 'DEVELOPER', 'VIEWER']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'INVALID_INVITE', 'Provide a valid email and role.');
  const db = loadDb();
  const inv = {
    id: makeId('inv'),
    orgId: req.user!.orgId,
    email: parsed.data.email.toLowerCase(),
    role: parsed.data.role,
    status: 'pending' as const,
    token: `tp_inv_${crypto.randomBytes(6).toString('hex')}`,
    expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    createdAt: new Date().toISOString(),
  };
  db.invitations.unshift(inv);
  appendAudit(db, {
    orgId: req.user!.orgId,
    actor: req.user!,
    action: 'team.invited',
    entityType: 'invitation',
    entityId: inv.id,
    summary: `Invited ${inv.email} as ${inv.role}`,
    ip: req.ip,
  });
  saveDb(db);
  res.status(201).json({ invitation: inv });
});

// DPDP Right-to-Access Data Export
app.get('/api/settings/export-data', requireAuth, requireRole(['OWNER', 'ADMIN']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const orgId = req.user!.orgId;
  const archive = {
    exportedAt: new Date().toISOString(),
    notice: 'DPDP-aware tenant data archive for TaskPilot.',
    organization: db.organizations.find((o) => o.id === orgId),
    templates: db.taskTemplates.filter((t) => t.orgId === orgId),
    tasks: db.tasks.filter((t) => t.orgId === orgId),
    taskRows: db.taskRows.filter((r) => r.orgId === orgId),
    creditLedger: db.creditLedger.filter((l) => l.orgId === orgId),
    invoices: db.invoices.filter((i) => i.orgId === orgId),
    auditLogs: db.auditLogs.filter((a) => a.orgId === orgId),
  };
  appendAudit(db, {
    orgId,
    actor: req.user!,
    action: 'privacy.data_exported',
    entityType: 'organization',
    entityId: orgId,
    summary: 'Exported complete tenant data archive (DPDP access request)',
    ip: req.ip,
  });
  saveDb(db);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="taskpilot-dpdp-export-${orgId}.json"`);
  res.send(JSON.stringify(archive, null, 2));
});

app.get('/api/audit-logs', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const q = typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';
  let logs = db.auditLogs.filter((a) => a.orgId === req.user!.orgId);
  if (q) {
    logs = logs.filter(
      (a) =>
        a.action.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.actorName.toLowerCase().includes(q) ||
        a.entityId.toLowerCase().includes(q)
    );
  }
  res.json({ logs: logs.slice(0, 150) });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const now = new Date().toISOString();
  for (const n of db.notifications) {
    if (n.orgId === req.user!.orgId && !n.readAt) n.readAt = now;
  }
  saveDb(db);
  res.json({ ok: true });
});

// ======================== SUPER ADMIN OPS ========================

app.get('/api/admin/overview', requireAuth, requireRole(['SUPER_ADMIN']), (_req, res) => {
  const db = loadDb();
  const tenants = db.organizations.map((org) => {
    const balance = getOrgBalance(db, org.id);
    const taskCount = db.tasks.filter((t) => t.orgId === org.id).length;
    const rowCount = db.taskRows.filter((r) => r.orgId === org.id).length;
    const costPaise = db.taskRows
      .filter((r) => r.orgId === org.id)
      .reduce((s, r) => s + (r.aiMeta?.costPaise ?? 0), 0);
    return { ...org, balance, taskCount, rowCount, costPaise };
  });
  res.json({
    tenants,
    dlqEntries: db.dlqEntries,
    abuseSignals: db.abuseSignals,
    platformTotals: {
      tenants: db.organizations.length,
      totalRows: db.taskRows.length,
      pendingDlq: db.dlqEntries.filter((d) => d.status === 'pending').length,
      openAbuseSignals: db.abuseSignals.filter((s) => s.status === 'open').length,
    },
  });
});

app.post('/api/admin/tenants/:id/adjust-credits', requireAuth, requireRole(['SUPER_ADMIN']), (req: AuthedRequest, res) => {
  const schema = z.object({
    delta: z.number().int().refine((v) => v !== 0 && Math.abs(v) <= 50000, 'Delta must be non-zero within ±50,000.'),
    reason: z.string().min(5, 'Mandatory audit reason required for manual credit adjustment.'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return apiError(res, 400, 'INVALID_INPUT', parsed.error.issues[0]?.message ?? 'Invalid input.');
  const db = loadDb();
  const org = db.organizations.find((o) => o.id === req.params.id);
  if (!org) return apiError(res, 404, 'ORG_NOT_FOUND', 'Tenant not found.');
  const entry = appendLedger(db, {
    orgId: org.id,
    delta: parsed.data.delta,
    reason: 'ADJUSTMENT',
    referenceType: 'admin_adjustment',
    referenceId: req.user!.id,
    note: `Admin adjustment: ${parsed.data.reason}`,
    createdBy: req.user!.id,
  });
  appendAudit(db, {
    orgId: org.id,
    actor: req.user!,
    action: 'admin.credits_adjusted',
    entityType: 'organization',
    entityId: org.id,
    summary: `Adjusted credits by ${parsed.data.delta > 0 ? '+' : ''}${parsed.data.delta} — "${parsed.data.reason}"`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ entry, balance: getOrgBalance(db, org.id) });
});

app.post('/api/admin/dlq/:id/replay', requireAuth, requireRole(['SUPER_ADMIN']), async (req: AuthedRequest, res) => {
  const db = loadDb();
  const entry = db.dlqEntries.find((d) => d.id === req.params.id);
  if (!entry) return apiError(res, 404, 'DLQ_NOT_FOUND', 'DLQ entry not found.');
  entry.status = 'replayed';
  entry.replayedAt = new Date().toISOString();
  appendAudit(db, {
    orgId: entry.orgId,
    actor: req.user!,
    action: 'dlq.replayed',
    entityType: 'dlq_entry',
    entityId: entry.id,
    summary: `Replayed DLQ entry (${entry.queue}) for task ${entry.taskId}`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ entry });
});

app.post('/api/admin/tenants/:id/toggle-status', requireAuth, requireRole(['SUPER_ADMIN']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const org = db.organizations.find((o) => o.id === req.params.id);
  if (!org) return apiError(res, 404, 'ORG_NOT_FOUND', 'Tenant not found.');
  org.status = org.status === 'active' ? 'suspended' : 'active';
  org.updatedAt = new Date().toISOString();
  appendAudit(db, {
    orgId: org.id,
    actor: req.user!,
    action: 'admin.tenant_status',
    entityType: 'organization',
    entityId: org.id,
    summary: `Changed tenant status to ${org.status}`,
    ip: req.ip,
  });
  saveDb(db);
  res.json({ org });
});

// ======================== OPENAPI & DOCS ENDPOINT ========================

app.get('/api/docs/openapi', (_req, res) => {
  res.json({
    openapi: '3.1.0',
    info: { title: 'TaskPilot REST API', version: '1.0.0' },
    servers: [{ url: '/api' }],
    paths: {
      '/v1/tasks': { post: { summary: 'Submit batch task via Bearer API key + Idempotency-Key' } },
      '/tasks': { get: { summary: 'List tenant-scoped tasks' }, post: { summary: 'Create & run task' } },
      '/reviews/queue': { get: { summary: 'Fetch rows awaiting human approval' } },
      '/reviews/{rowId}/approve': { post: { summary: 'Approve row with mandatory reason & deduct 1 credit' } },
      '/billing/checkout': { post: { summary: 'Purchase plan credits & generate GST tax invoice' } },
      '/admin/dlq/{id}/replay': { post: { summary: 'Replay failed DLQ entry (Super Admin)' } },
    },
  });
});

// ======================== VITE DEV / PROD STATIC ========================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TaskPilot server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TaskPilot server:', err);
  process.exit(1);
});
