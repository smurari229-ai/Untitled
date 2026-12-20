import {
  Bell,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileCode2,
  History,
  LayoutDashboard,
  ListTodo,
  Menu,
  PlusCircle,
  Settings,
  Shield,
  Webhook,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { BillingView } from './components/BillingView';
import { AuditLogsView, IntegrationsView, SettingsView } from './components/IntegrationsAuditSettingsView';
import { LandingPage } from './components/LandingPage';
import { NewTaskWizard } from './components/NewTaskWizard';
import { ReviewQueueView } from './components/ReviewQueueView';
import { SuperAdminView } from './components/SuperAdminView';
import { TasksView, TemplatesView } from './components/TasksAndTemplatesView';
import { apiRequest, formatDateTime, formatPaise, formatStatusLabel, statusTextColor } from './lib/api';
import type {
  AppLanguage,
  AuditLogEntry,
  NotificationItem,
  Organization,
  PlanDefinition,
  PublicUser,
  Task,
  TaskTemplate,
} from './types';

type ViewId =
  | 'dashboard'
  | 'new-task'
  | 'tasks'
  | 'review'
  | 'templates'
  | 'billing'
  | 'integrations'
  | 'audit'
  | 'settings'
  | 'admin';

interface DashboardData {
  org: Organization;
  balance: number;
  metrics: {
    totalTasks: number;
    totalRows: number;
    deliveredCount: number;
    reviewCount: number;
    failedCount: number;
    dlqPending: number;
    totalCostPaise: number;
    avgConfidence: number;
  };
  byTemplate: {
    templateName: string;
    category: string;
    delivered: number;
    needsReview: number;
    failed: number;
    total: number;
  }[];
  recentTasks: Task[];
  recentAudit: AuditLogEntry[];
  unreadNotifications: number;
  notifications: NotificationItem[];
}

export default function App() {
  const [surface, setSurface] = useState<'landing' | 'app'>('landing');
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [lang, setLang] = useState<AppLanguage>('en');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [plans, setPlans] = useState<PlanDefinition[]>([]);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [personas, setPersonas] = useState<PublicUser[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [initialTaskId, setInitialTaskId] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Auth modal for Landing Page signup / login
  const [authModal, setAuthModal] = useState<'login' | 'signup' | null>(null);
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authOrg, setAuthOrg] = useState('');
  const [authState, setAuthState] = useState('Karnataka');
  const [authGstin, setAuthGstin] = useState('');
  const [authConsent, setAuthConsent] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    apiRequest<{ plans: PlanDefinition[] }>('/api/billing/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => {});
  }, []);

  const bootstrapApp = useCallback(async () => {
    try {
      const me = await apiRequest<{
        user: PublicUser;
        org: Organization;
        personas: PublicUser[];
        geminiConfigured: boolean;
      }>('/api/auth/me');
      setUser(me.user);
      setPersonas(me.personas);
      setGeminiConfigured(me.geminiConfigured);

      const [dash, tpls] = await Promise.all([
        apiRequest<DashboardData>('/api/dashboard'),
        apiRequest<{ templates: TaskTemplate[] }>('/api/task-templates'),
      ]);
      setDashboard(dash);
      setTemplates(tpls.templates);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load workspace.');
    }
  }, [notify]);

  useEffect(() => {
    if (surface === 'app') {
      bootstrapApp();
    }
  }, [surface]); // eslint-disable-line react-hooks/exhaustive-deps

  const enterWorkspace = (view?: string) => {
    if (view) setActiveView(view as ViewId);
    setSurface('app');
    window.scrollTo({ top: 0 });
  };

  const handleSwitchPersona = async (targetUserId: string) => {
    try {
      await apiRequest('/api/auth/switch-persona', {
        method: 'POST',
        body: JSON.stringify({ userId: targetUserId }),
      });
      await bootstrapApp();
      notify('success', 'Switched active workspace role.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not switch role.');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    try {
      if (authModal === 'signup') {
        await apiRequest('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            name: authName,
            email: authEmail,
            password: authPassword,
            orgName: authOrg,
            state: authState,
            gstin: authGstin,
            dpdpConsent: authConsent,
          }),
        });
        notify('success', 'Organization created with 50 trial credits.');
      } else {
        await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: authEmail, password: authPassword }),
        });
        notify('success', 'Signed in to TaskPilot.');
      }
      setAuthModal(null);
      setSurface('app');
      setActiveView('dashboard');
      await bootstrapApp();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleReadAllNotifs = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    bootstrapApp();
  };

  const navItems: { id: ViewId; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'new-task', label: 'New Task', icon: PlusCircle },
    { id: 'tasks', label: 'Tasks & Outputs', icon: ListTodo },
    { id: 'review', label: 'Review Queue', icon: ClipboardCheck, count: dashboard?.metrics.reviewCount },
    { id: 'templates', label: 'Templates', icon: FileCode2 },
    { id: 'billing', label: 'Billing & GST', icon: CreditCard },
    { id: 'integrations', label: 'API & Webhooks', icon: Webhook },
    { id: 'audit', label: 'Audit Logs', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'admin', label: 'Super Admin', icon: Shield },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeView)?.label ?? 'Dashboard';

  if (surface === 'landing') {
    return (
      <>
        <LandingPage
          plans={plans}
          onEnterWorkspace={enterWorkspace}
          onOpenAuth={(mode) => setAuthModal(mode)}
        />

        {/* Auth Modal */}
        {authModal && (
          <div className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-[1px] flex items-center justify-center p-4">
            <form
              onSubmit={handleAuthSubmit}
              className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4 shadow-lg"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#0F172A]">
                  {authModal === 'signup' ? 'Create Free Trial Organization' : 'Sign in to TaskPilot'}
                </h2>
                <button
                  type="button"
                  onClick={() => setAuthModal(null)}
                  className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {authModal === 'signup' && (
                <>
                  <input
                    required
                    placeholder="Full name"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                  <input
                    required
                    placeholder="Organization / company name"
                    value={authOrg}
                    onChange={(e) => setAuthOrg(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={authState}
                      onChange={(e) => setAuthState(e.target.value)}
                      className="px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      {['Karnataka', 'Maharashtra', 'Delhi', 'Gujarat', 'Tamil Nadu', 'Telangana'].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="GSTIN (optional)"
                      value={authGstin}
                      onChange={(e) => setAuthGstin(e.target.value)}
                      className="px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg uppercase"
                    />
                  </div>
                </>
              )}

              <input
                required
                type="email"
                placeholder="Work email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
              <input
                required
                type="password"
                minLength={8}
                placeholder="Password (min 8 chars)"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />

              {authModal === 'signup' && (
                <label className="flex items-start gap-2 text-xs text-[#475569]">
                  <input
                    required
                    type="checkbox"
                    checked={authConsent}
                    onChange={(e) => setAuthConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I consent to TaskPilot processing submitted business task data with PII redaction and
                    audit logging in line with DPDP-aware controls.
                  </span>
                </label>
              )}

              <button
                disabled={authBusy}
                type="submit"
                className="w-full py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
              >
                {authBusy ? 'Please wait...' : authModal === 'signup' ? 'Create Org & Claim 50 Credits' : 'Sign In'}
              </button>

              <p className="text-xs text-center text-[#64748B]">
                {authModal === 'signup' ? 'Already have an account?' : 'New to TaskPilot?'}{' '}
                <button
                  type="button"
                  onClick={() => setAuthModal(authModal === 'signup' ? 'login' : 'signup')}
                  className="text-[#1D4ED8] font-medium hover:underline cursor-pointer"
                >
                  {authModal === 'signup' ? 'Sign in' : 'Create free trial'}
                </button>
              </p>
            </form>
          </div>
        )}

        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-xs font-medium shadow-md max-w-sm ${
              toast.type === 'success'
                ? 'bg-white border-[#86EFAC] text-[#14532D]'
                : 'bg-white border-[#FCA5A5] text-[#7F1D1D]'
            }`}
          >
            {toast.message}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[248px] bg-white border-r border-[#E2E8F0] flex flex-col transition-transform ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-[#E2E8F0] flex items-center justify-between">
          <button
            onClick={() => setSurface('landing')}
            className="text-lg font-bold tracking-tight text-[#0F172A] font-[var(--font-display)] cursor-pointer"
          >
            TaskPilot
          </button>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-[#64748B]"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5 tp-scroll">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveView(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EFF6FF] text-[#1D4ED8] font-medium'
                    : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="text-xs font-mono tabular-nums text-[#B45309]">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        {dashboard && (
          <div className="p-4 border-t border-[#E2E8F0] space-y-1 text-xs">
            <p className="font-medium text-[#0F172A] truncate">{dashboard.org.name}</p>
            <p className="text-[#64748B] font-mono tabular-nums">
              {dashboard.balance.toLocaleString('en-IN')} credits · {formatStatusLabel(dashboard.org.plan)}
            </p>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Workspace Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0] px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 text-[#475569] hover:text-[#0F172A]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm truncate">
              <span className="text-[#64748B]">{dashboard?.org.name ?? 'Workspace'}</span>
              <span className="mx-2 text-[#CBD5E1]">/</span>
              <span className="font-semibold text-[#0F172A]">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setLang(lang === 'en' ? 'en_hi' : 'en')}
              className="hidden sm:inline-flex px-2.5 py-1.5 text-xs font-medium border border-[#E2E8F0] rounded-md text-[#475569] hover:text-[#0F172A] whitespace-nowrap cursor-pointer"
              title="Toggle Hindi helper hints"
            >
              {lang === 'en' ? 'EN' : 'EN + HI'}
            </button>

            {personas.length > 0 && user && (
              <select
                value={user.id}
                onChange={(e) => handleSwitchPersona(e.target.value)}
                aria-label="Switch demo role persona"
                className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md bg-[#F8FAFC] text-[#0F172A] max-w-[190px] truncate"
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role})
                  </option>
                ))}
              </select>
            )}

            <div className="relative">
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                className="p-2 text-[#475569] hover:text-[#0F172A] rounded-lg hover:bg-[#F1F5F9] cursor-pointer relative"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {(dashboard?.unreadNotifications ?? 0) > 0 && (
                  <span className="sr-only">{dashboard?.unreadNotifications} unread notifications</span>
                )}
              </button>
              {notifOpen && dashboard && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E2E8F0] rounded-xl shadow-lg p-3 space-y-2 z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
                    <span className="text-xs font-semibold text-[#0F172A]">Notifications</span>
                    <button
                      onClick={handleReadAllNotifs}
                      className="text-[11px] text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-[#E2E8F0]">
                    {dashboard.notifications.map((n) => (
                      <div key={n.id} className="py-2.5 text-xs space-y-0.5">
                        <p className={`font-medium ${n.readAt ? 'text-[#475569]' : 'text-[#0F172A]'}`}>{n.title}</p>
                        <p className="text-[#64748B] text-[11px]">{n.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
          {activeView === 'dashboard' && dashboard && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Operations Overview</h1>
                  <p className="text-xs text-[#64748B] mt-1">
                    Active role: {user?.role} · {dashboard.org.state} GST profile · AI provider:{' '}
                    {geminiConfigured ? 'Gemini (gemini-helium)' : 'Rules-only fallback (no server key)'}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => setActiveView('review')}
                    className="px-4 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Open Review Queue ({dashboard.metrics.reviewCount})
                  </button>
                  <button
                    onClick={() => setActiveView('new-task')}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    New Task Batch
                  </button>
                </div>
              </div>

              {/* 4 KPI Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 bg-white border border-[#E2E8F0] rounded-xl">
                  <p className="text-xs text-[#64748B]">Credit Balance</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#0F172A]">
                    {dashboard.balance.toLocaleString('en-IN')}
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-1">Immutable ledger total</p>
                </div>
                <div className="p-5 bg-white border border-[#E2E8F0] rounded-xl">
                  <p className="text-xs text-[#64748B]">Awaiting Review</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#B45309]">
                    {dashboard.metrics.reviewCount}
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-1">Low-conf / outbound rows</p>
                </div>
                <div className="p-5 bg-white border border-[#E2E8F0] rounded-xl">
                  <p className="text-xs text-[#64748B]">Delivered Rows</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#15803D]">
                    {dashboard.metrics.deliveredCount}
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-1">
                    Avg confidence {(dashboard.metrics.avgConfidence * 100).toFixed(0)}%
                  </p>
                </div>
                <div className="p-5 bg-white border border-[#E2E8F0] rounded-xl">
                  <p className="text-xs text-[#64748B]">AI Processing Cost</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#0F172A]">
                    {formatPaise(dashboard.metrics.totalCostPaise)}
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-1">
                    {dashboard.metrics.totalRows} total rows · {dashboard.metrics.dlqPending} DLQ
                  </p>
                </div>
              </div>

              {/* Throughput by Template + Recent Activity */}
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
                  <h2 className="text-sm font-semibold text-[#0F172A]">Row Outcomes by Workflow Template</h2>
                  <div className="space-y-4">
                    {dashboard.byTemplate.map((item) => {
                      const denom = Math.max(1, item.total);
                      return (
                        <div key={item.templateName} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#0F172A]">{item.templateName}</span>
                            <span className="font-mono tabular-nums text-[#64748B]">
                              {item.delivered} delivered · {item.needsReview} review · {item.failed} failed
                            </span>
                          </div>
                          <div className="h-2.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden flex">
                            <div
                              style={{ width: `${(item.delivered / denom) * 100}%` }}
                              className="bg-[#15803D] h-full"
                            />
                            <div
                              style={{ width: `${(item.needsReview / denom) * 100}%` }}
                              className="bg-[#D97706] h-full"
                            />
                            <div
                              style={{ width: `${(item.failed / denom) * 100}%` }}
                              className="bg-[#DC2626] h-full"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Recent Tasks */}
                  <div className="pt-4 border-t border-[#E2E8F0] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-[#475569]">Recent Tasks</h3>
                      <button
                        onClick={() => setActiveView('tasks')}
                        className="text-xs text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        View all
                      </button>
                    </div>
                    <div className="divide-y divide-[#E2E8F0]">
                      {dashboard.recentTasks.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => {
                            setInitialTaskId(t.id);
                            setActiveView('tasks');
                          }}
                          className="w-full py-2.5 flex items-center justify-between gap-4 text-xs hover:bg-[#F8FAFC] text-left cursor-pointer"
                        >
                          <span className="font-medium text-[#0F172A] truncate">{t.title}</span>
                          <span className={`font-medium shrink-0 ${statusTextColor(t.status)}`}>
                            {formatStatusLabel(t.status)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Recent Audit Activity */}
                <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#0F172A]">Recent Audit Activity</h2>
                    <button
                      onClick={() => setActiveView('audit')}
                      className="text-xs text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Search logs
                    </button>
                  </div>
                  <div className="divide-y divide-[#E2E8F0]">
                    {dashboard.recentAudit.map((a) => (
                      <div key={a.id} className="py-3 space-y-0.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[#1D4ED8] text-[11px]">{a.action}</span>
                          <span className="font-mono text-[#64748B] text-[11px]">
                            {formatDateTime(a.createdAt)}
                          </span>
                        </div>
                        <p className="text-[#334155] leading-relaxed">{a.summary}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {a.actorName} · {a.actorRole}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeView === 'new-task' && (
            <NewTaskWizard
              templates={templates}
              lang={lang}
              geminiConfigured={geminiConfigured}
              onNotify={notify}
              onTaskCreated={(task) => {
                setInitialTaskId(task.id);
                setActiveView('tasks');
                bootstrapApp();
              }}
            />
          )}

          {activeView === 'tasks' && (
            <TasksView
              initialTaskId={initialTaskId}
              onClearInitial={() => setInitialTaskId(null)}
              onGoNewTask={() => setActiveView('new-task')}
              onChanged={bootstrapApp}
              onNotify={notify}
            />
          )}

          {activeView === 'review' && (
            <ReviewQueueView
              lang={lang}
              userRole={user?.role ?? 'VIEWER'}
              onChanged={bootstrapApp}
              onNotify={notify}
            />
          )}

          {activeView === 'templates' && (
            <TemplatesView
              templates={templates}
              userRole={user?.role ?? 'VIEWER'}
              onRefresh={bootstrapApp}
              onNotify={notify}
            />
          )}

          {activeView === 'billing' && (
            <BillingView
              userRole={user?.role ?? 'VIEWER'}
              onChanged={bootstrapApp}
              onNotify={notify}
            />
          )}

          {activeView === 'integrations' && (
            <IntegrationsView userRole={user?.role ?? 'VIEWER'} onNotify={notify} />
          )}

          {activeView === 'audit' && <AuditLogsView onNotify={notify} />}

          {activeView === 'settings' && (
            <SettingsView
              userRole={user?.role ?? 'VIEWER'}
              onChanged={bootstrapApp}
              onNotify={notify}
            />
          )}

          {activeView === 'admin' && (
            <SuperAdminView onNotify={notify} onChanged={bootstrapApp} />
          )}
        </main>
      </div>

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-xs font-medium shadow-md max-w-sm flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-white border-[#86EFAC] text-[#14532D]'
              : 'bg-white border-[#FCA5A5] text-[#7F1D1D]'
          }`}
        >
          {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0 text-[#15803D]" />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
