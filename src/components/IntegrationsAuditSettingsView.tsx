import { Copy, Download, KeyRound, Plus, Search, Send, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatDateTime, formatStatusLabel, statusTextColor } from '../lib/api';
import type {
  ApiKeyRecord,
  AuditLogEntry,
  IntegrationConfig,
  Invitation,
  MemberView,
  Organization,
  Role,
  WebhookDelivery,
  WebhookEndpoint,
} from '../types';

interface IntegrationsViewProps {
  userRole: string;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function IntegrationsView({ userRole, onNotify }: IntegrationsViewProps) {
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>([]);
  const [apiKeys, setApiKeys] = useState<Omit<ApiKeyRecord, 'hashedKey'>[]>([]);
  const [webhooks, setWebhooks] = useState<Omit<WebhookEndpoint, 'secret'>[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [newWebhookUrl, setNewWebhookUrl] = useState('');
  const [loading, setLoading] = useState(true);

  const canManage = ['OWNER', 'ADMIN', 'DEVELOPER', 'SUPER_ADMIN'].includes(userRole);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        integrations: IntegrationConfig[];
        apiKeys: Omit<ApiKeyRecord, 'hashedKey'>[];
        webhooks: Omit<WebhookEndpoint, 'secret'>[];
        webhookDeliveries: WebhookDelivery[];
      }>('/api/integrations');
      setIntegrations(res.integrations);
      setApiKeys(res.apiKeys);
      setWebhooks(res.webhooks);
      setDeliveries(res.webhookDeliveries);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load integrations.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ apiKey: Omit<ApiKeyRecord, 'hashedKey'>; plainKeyOnce: string }>('/api/api-keys', {
        method: 'POST',
        body: JSON.stringify({ name: newKeyName.trim(), scopes: ['tasks:write', 'tasks:read', 'outputs:read'] }),
      });
      setRevealedKey(res.plainKeyOnce);
      setNewKeyName('');
      onNotify('success', 'API key created. Copy it now — it will not be shown again.');
      await load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create API key.');
    }
  };

  const handleRevokeKey = async (id: string) => {
    try {
      await apiRequest(`/api/api-keys/${id}`, { method: 'DELETE' });
      onNotify('success', 'API key revoked.');
      await load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not revoke key.');
    }
  };

  const handleAddWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/webhooks', {
        method: 'POST',
        body: JSON.stringify({ url: newWebhookUrl.trim(), events: ['task.delivered', 'review.needed', 'task.failed'] }),
      });
      setNewWebhookUrl('');
      onNotify('success', 'Webhook endpoint registered with HMAC-SHA256 signing.');
      await load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Webhook registration failed.');
    }
  };

  const handleTestWebhook = async (id: string) => {
    try {
      await apiRequest(`/api/webhooks/${id}/test`, { method: 'POST' });
      onNotify('success', 'Signed HMAC-SHA256 test ping recorded.');
      await load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Test ping failed.');
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    try {
      await apiRequest(`/api/webhooks/${id}`, { method: 'DELETE' });
      onNotify('success', 'Webhook deleted.');
      await load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const copyText = (txt: string) => {
    navigator.clipboard?.writeText(txt);
    onNotify('success', 'Copied to clipboard.');
  };

  if (loading) return <div className="p-10 text-xs text-[#64748B]">Loading integrations...</div>;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-[#0F172A]">Integrations, API Keys &amp; Webhooks</h2>
        <p className="text-xs text-[#64748B] mt-0.5">
          Keys are hashed with SHA-256 on the server. Webhooks enforce SSRF checks and HMAC-SHA256 signatures.
        </p>
      </div>

      {/* Connected Services */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {integrations.map((intg) => (
          <div key={intg.id} className="p-4 bg-white border border-[#E2E8F0] rounded-xl space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#0F172A]">{intg.label}</span>
            </div>
            <p className={`text-xs font-medium ${statusTextColor(intg.status)}`}>
              {formatStatusLabel(intg.status)}
            </p>
            <p className="text-[11px] text-[#64748B]">{intg.accountHint}</p>
          </div>
        ))}
      </div>

      {/* API Keys */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
            <h3 className="text-base font-semibold text-[#0F172A]">REST API Keys</h3>
          </div>
          {canManage && (
            <form onSubmit={handleCreateKey} className="flex items-center gap-2">
              <input
                required
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="Key name (e.g., Zoho CRM)"
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg w-52"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Generate
              </button>
            </form>
          )}
        </div>

        {revealedKey && (
          <div className="p-3.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <p className="font-medium text-[#1E3A8A]">Copy this API key now (shown only once):</p>
              <code className="font-mono text-[#0F172A] break-all">{revealedKey}</code>
            </div>
            <button
              onClick={() => copyText(revealedKey)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#BFDBFE] rounded-md cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
          </div>
        )}

        <div className="overflow-x-auto tp-scroll">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E8F0] text-[#475569]">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Name</th>
                <th className="py-2.5 pr-4 font-medium">Prefix</th>
                <th className="py-2.5 pr-4 font-medium">Scopes</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {apiKeys.map((k) => (
                <tr key={k.id}>
                  <td className="py-3 pr-4 font-medium text-[#0F172A]">{k.name}</td>
                  <td className="py-3 pr-4 font-mono text-[#475569]">{k.prefix}••••</td>
                  <td className="py-3 pr-4 text-[#64748B] font-mono">{k.scopes.join(', ')}</td>
                  <td className={`py-3 pr-4 font-medium ${k.revokedAt ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                    {k.revokedAt ? 'Revoked' : 'Active'}
                  </td>
                  <td className="py-3 text-right">
                    {!k.revokedAt && canManage && (
                      <button
                        onClick={() => handleRevokeKey(k.id)}
                        className="text-[#B91C1C] hover:underline font-medium cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="pt-4 border-t border-[#E2E8F0]">
          <p className="text-[11px] font-semibold text-[#475569] mb-2">Example API Submission (with Idempotency-Key)</p>
          <pre className="p-3.5 rounded-lg bg-[#0F172A] text-[#E2E8F0] font-mono text-[11px] overflow-x-auto">
{`curl -X POST /api/v1/tasks \\
  -H "Authorization: Bearer tp_live_your_key" \\
  -H "Idempotency-Key: crm-sync-2026-12-20" \\
  -H "Content-Type: application/json" \\
  -d '{"templateKey":"lead_verification","title":"API Batch","rows":[{"company_name":"Kaveri Tools","contact_name":"Suresh","email":"suresh@kaveritools.in"}]}'`}
          </pre>
        </div>
      </div>

      {/* Webhooks */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[#0F172A]">Signed Outbound Webhooks</h3>
          {canManage && (
            <form onSubmit={handleAddWebhook} className="flex items-center gap-2">
              <input
                required
                type="url"
                value={newWebhookUrl}
                onChange={(e) => setNewWebhookUrl(e.target.value)}
                placeholder="https://your-app.in/webhooks/taskpilot"
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg w-72"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
              >
                Add Endpoint
              </button>
            </form>
          )}
        </div>

        <div className="divide-y divide-[#E2E8F0]">
          {webhooks.map((w) => (
            <div key={w.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                <p className="font-mono font-medium text-[#0F172A] truncate">{w.url}</p>
                <p className="text-[#64748B]">
                  Secret: <span className="font-mono">{w.secretPreview}</span> · Events: {w.events.join(', ')}
                </p>
              </div>
              {canManage && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleTestWebhook(w.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    Test Ping
                  </button>
                  <button
                    onClick={() => handleDeleteWebhook(w.id)}
                    className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                    aria-label="Delete webhook"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {deliveries.length > 0 && (
          <div className="pt-4 border-t border-[#E2E8F0] space-y-2">
            <h4 className="text-xs font-semibold text-[#475569]">Recent Delivery Log</h4>
            <div className="space-y-1.5">
              {deliveries.slice(0, 6).map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#475569]">
                  <span className="text-[#0F172A]">{d.event}</span>
                  <span className="truncate max-w-[260px] text-[#64748B]">{d.signature.slice(0, 26)}...</span>
                  <span className={statusTextColor(d.status)}>
                    HTTP {d.httpStatus} · {formatDateTime(d.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface AuditLogsViewProps {
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function AuditLogsView({ onNotify }: AuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [q, setQ] = useState('');

  useEffect(() => {
    apiRequest<{ logs: AuditLogEntry[] }>(`/api/audit-logs?q=${encodeURIComponent(q)}`)
      .then((res) => setLogs(res.logs))
      .catch((err) => onNotify('error', err instanceof Error ? err.message : 'Failed to load audit logs.'));
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Audit Log</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Append-only trail of submissions, AI redactions, approvals, billing events, and security changes.
          </p>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter action, actor, ID..."
            className="pl-8 pr-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white w-60"
          />
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto tp-scroll">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
              <tr>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Summary</th>
                <th className="px-4 py-3 font-medium text-right">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">
                    {formatDateTime(l.createdAt)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="font-medium text-[#0F172A]">{l.actorName}</span>
                    <span className="block text-[10px] text-[#64748B]">{l.actorRole}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[#1D4ED8] whitespace-nowrap">{l.action}</td>
                  <td className="px-4 py-3 text-[#334155]">{l.summary}</td>
                  <td className="px-4 py-3 text-right font-mono text-[#64748B] whitespace-nowrap">{l.entityId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface SettingsViewProps {
  userRole: string;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function SettingsView({ userRole, onChanged, onNotify }: SettingsViewProps) {
  const [org, setOrg] = useState<Organization | null>(null);
  const [members, setMembers] = useState<MemberView[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('REVIEWER');
  const [saving, setSaving] = useState(false);

  const canEdit = ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(userRole);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ org: Organization; members: MemberView[]; invitations: Invitation[] }>(
        '/api/settings'
      );
      setOrg(res.org);
      setMembers(res.members);
      setInvitations(res.invitations);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load settings.');
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!org) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ org: Organization }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name: org.name,
          state: org.state,
          gstin: org.gstin,
          dataRetentionDays: org.dataRetentionDays,
          approvalPolicy: org.approvalPolicy,
        }),
      });
      setOrg(res.org);
      onNotify('success', 'Organization settings and approval policy saved.');
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/settings/invitations', {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      setInviteEmail('');
      onNotify('success', 'Team invitation created and logged.');
      await load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Invite failed.');
    }
  };

  if (!org) return <div className="p-10 text-xs text-[#64748B]">Loading settings...</div>;

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-[#0F172A]">Organization Settings &amp; Privacy</h2>
        <p className="text-xs text-[#64748B] mt-0.5">
          DPDP consent recorded: <span className="font-mono">{formatDateTime(org.consentRecordedAt)}</span>
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
        <h3 className="text-base font-semibold text-[#0F172A]">Profile, GST &amp; Approval Policy</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#475569]">Organization Name</label>
            <input
              disabled={!canEdit}
              value={org.name}
              onChange={(e) => setOrg({ ...org, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg disabled:bg-[#F8FAFC]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#475569]">Indian State (for GST split)</label>
            <select
              disabled={!canEdit}
              value={org.state}
              onChange={(e) => setOrg({ ...org, state: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
            >
              {['Karnataka', 'Maharashtra', 'Delhi', 'Gujarat', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'West Bengal'].map(
                (st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                )
              )}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#475569]">GSTIN (optional)</label>
            <input
              disabled={!canEdit}
              value={org.gstin}
              onChange={(e) => setOrg({ ...org, gstin: e.target.value })}
              placeholder="29AABCV4821F1Z5"
              className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg uppercase"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#475569]">Data Retention Window (days)</label>
            <input
              disabled={!canEdit}
              type="number"
              min={7}
              max={730}
              value={org.dataRetentionDays}
              onChange={(e) => setOrg({ ...org, dataRetentionDays: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#0F172A]">
              Auto-approve confidence threshold:{' '}
              <span className="font-mono">{(org.approvalPolicy.autoApproveThreshold * 100).toFixed(0)}%</span>
            </span>
            <input
              disabled={!canEdit}
              type="range"
              min={0.5}
              max={0.99}
              step={0.01}
              value={org.approvalPolicy.autoApproveThreshold}
              onChange={(e) =>
                setOrg({
                  ...org,
                  approvalPolicy: { ...org.approvalPolicy, autoApproveThreshold: Number(e.target.value) },
                })
              }
              className="w-52 accent-[#1D4ED8]"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#334155]">
            <input
              disabled={!canEdit}
              type="checkbox"
              checked={org.approvalPolicy.redactPiiBeforeAi}
              onChange={(e) =>
                setOrg({
                  ...org,
                  approvalPolicy: { ...org.approvalPolicy, redactPiiBeforeAi: e.target.checked },
                })
              }
            />
            Redact emails, phones, PAN, and Aadhaar-like IDs before sending rows to AI provider
          </label>
          <label className="flex items-center gap-2 text-xs text-[#334155]">
            <input
              disabled={!canEdit}
              type="checkbox"
              checked={org.approvalPolicy.allowAutoDeliver}
              onChange={(e) =>
                setOrg({
                  ...org,
                  approvalPolicy: { ...org.approvalPolicy, allowAutoDeliver: e.target.checked },
                })
              }
            />
            Allow auto-delivery for high-confidence non-outbound tasks (outbound &amp; payment always require review)
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E2E8F0]">
          <a
            href="/api/settings/export-data"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            Export My Data (DPDP JSON)
          </a>
          {canEdit && (
            <button
              disabled={saving}
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          )}
        </div>
      </form>

      {/* Team & Invitations */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[#0F172A]">Team &amp; Roles</h3>
          {canEdit && (
            <form onSubmit={handleInvite} className="flex flex-wrap items-center gap-2">
              <input
                required
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.in"
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg w-52"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as Role)}
                className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="REVIEWER">REVIEWER</option>
                <option value="DEVELOPER">DEVELOPER</option>
                <option value="ADMIN">ADMIN</option>
                <option value="VIEWER">VIEWER</option>
              </select>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
              >
                Invite
              </button>
            </form>
          )}
        </div>

        <div className="divide-y divide-[#E2E8F0] text-xs">
          {members.map((m) => (
            <div key={m.id} className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="font-medium text-[#0F172A]">{m.name}</p>
                <p className="text-[#64748B]">{m.email}</p>
              </div>
              <span className="font-mono text-[#475569]">
                {m.role} · MFA {m.mfaEnabled ? 'Enabled' : 'Off'}
              </span>
            </div>
          ))}
          {invitations.map((inv) => (
            <div key={inv.id} className="py-3 flex items-center justify-between gap-4 text-[#64748B]">
              <div>
                <p className="font-medium">{inv.email}</p>
                <p className="text-[11px]">Invitation {inv.status}</p>
              </div>
              <span className="font-mono">{inv.role}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Compliance Disclaimer */}
      <div className="p-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#475569] leading-relaxed">
        <strong className="text-[#0F172A] block mb-1">Compliance Disclaimer (Not Legal Advice)</strong>
        TaskPilot provides technical controls aligned with India&apos;s Digital Personal Data Protection (DPDP)
        principles, GST tax invoice formatting (SAC 998314), and safe automation guardrails. It prohibits CAPTCHA
        bypass, fake accounts, survey/review fraud, ad-click automation, and ToS-violating scraping.
      </div>
    </div>
  );
}
