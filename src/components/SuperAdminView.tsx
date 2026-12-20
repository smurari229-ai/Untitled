import { RefreshCw, Shield } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatDateTime, formatPaise, formatStatusLabel, statusTextColor } from '../lib/api';
import type { AbuseSignal, DlqEntry, Organization } from '../types';

interface TenantAdminRow extends Organization {
  balance: number;
  taskCount: number;
  rowCount: number;
  costPaise: number;
}

interface AdminOverview {
  tenants: TenantAdminRow[];
  dlqEntries: DlqEntry[];
  abuseSignals: AbuseSignal[];
  platformTotals: {
    tenants: number;
    totalRows: number;
    pendingDlq: number;
    openAbuseSignals: number;
  };
}

interface SuperAdminViewProps {
  onNotify: (type: 'success' | 'error', message: string) => void;
  onChanged: () => void;
}

export function SuperAdminView({ onNotify, onChanged }: SuperAdminViewProps) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adjustOrgId, setAdjustOrgId] = useState<string>('');
  const [delta, setDelta] = useState<number>(100);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiRequest<AdminOverview>('/api/admin/overview');
      setData(res);
      if (!adjustOrgId && res.tenants.length > 0) setAdjustOrgId(res.tenants[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Super Admin access required.');
    }
  }, [adjustOrgId]);

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/admin/tenants/${adjustOrgId}/adjust-credits`, {
        method: 'POST',
        body: JSON.stringify({ delta: Number(delta), reason: reason.trim() }),
      });
      onNotify('success', `Credit ledger adjusted by ${delta > 0 ? `+${delta}` : delta}.`);
      setReason('');
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Adjustment failed.');
    }
  };

  const handleReplay = async (id: string) => {
    try {
      await apiRequest(`/api/admin/dlq/${id}/replay`, { method: 'POST' });
      onNotify('success', 'DLQ entry marked replayed and logged to audit trail.');
      await load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Replay failed.');
    }
  };

  const handleToggleStatus = async (id: string) => {
    try {
      await apiRequest(`/api/admin/tenants/${id}/toggle-status`, { method: 'POST' });
      onNotify('success', 'Updated tenant status.');
      await load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update tenant status.');
    }
  };

  if (error) {
    return (
      <div className="p-8 bg-white border border-[#E2E8F0] rounded-xl space-y-2 max-w-xl">
        <div className="flex items-center gap-2 text-[#B45309]">
          <Shield className="w-5 h-5" />
          <h2 className="text-base font-semibold">Super Admin Role Required</h2>
        </div>
        <p className="text-xs text-[#475569]">{error}</p>
        <p className="text-xs text-[#64748B]">
          Use the persona switcher in the top bar to switch to <strong>Meera Iyer (SUPER_ADMIN)</strong> to inspect
          multi-tenant ops, adjust credits, and replay DLQ entries.
        </p>
      </div>
    );
  }

  if (!data) return <div className="p-10 text-xs text-[#64748B]">Loading platform operations...</div>;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-[#0F172A]">Super Admin Operations</h2>
        <p className="text-xs text-[#64748B] mt-0.5">
          Manage tenants, review abuse signals, replay dead-letter queue entries, and perform audited credit adjustments.
        </p>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 bg-white border border-[#E2E8F0] rounded-xl p-5">
        <div>
          <p className="text-xs text-[#64748B]">Active Tenants</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-0.5">{data.platformTotals.tenants}</p>
        </div>
        <div>
          <p className="text-xs text-[#64748B]">Total Rows Processed</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-0.5">{data.platformTotals.totalRows}</p>
        </div>
        <div>
          <p className="text-xs text-[#64748B]">Pending DLQ</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-0.5 text-[#B45309]">
            {data.platformTotals.pendingDlq}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#64748B]">Open Abuse Signals</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-0.5">{data.platformTotals.openAbuseSignals}</p>
        </div>
      </div>

      {/* Tenants Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
          <h3 className="text-sm font-semibold text-[#0F172A]">All Tenants</h3>
        </div>
        <div className="overflow-x-auto tp-scroll">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
              <tr>
                <th className="px-4 py-3 font-medium">Organization</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Credits</th>
                <th className="px-4 py-3 font-medium text-right">Rows</th>
                <th className="px-4 py-3 font-medium text-right">AI Cost</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {data.tenants.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#0F172A]">{t.name}</p>
                    <p className="text-[11px] font-mono text-[#64748B]">{t.gstin || t.state}</p>
                  </td>
                  <td className="px-4 py-3 text-[#475569]">{formatStatusLabel(t.plan)}</td>
                  <td className={`px-4 py-3 font-medium ${statusTextColor(t.status)}`}>
                    {formatStatusLabel(t.status)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{t.balance.toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{t.rowCount}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPaise(t.costPaise)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleToggleStatus(t.id)}
                      className="text-[#1D4ED8] hover:underline font-medium cursor-pointer"
                    >
                      {t.status === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audited Credit Adjustment */}
      <form onSubmit={handleAdjust} className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-[#0F172A]">Manual Credit Adjustment (Mandatory Audit Reason)</h3>
        <div className="grid sm:grid-cols-12 gap-3">
          <select
            value={adjustOrgId}
            onChange={(e) => setAdjustOrgId(e.target.value)}
            className="sm:col-span-4 px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
          >
            {data.tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            required
            value={delta}
            onChange={(e) => setDelta(Number(e.target.value))}
            className="sm:col-span-2 px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg"
          />
          <input
            type="text"
            required
            minLength={5}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mandatory reason (e.g., SLA goodwill credit)"
            className="sm:col-span-4 px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
          />
          <button
            type="submit"
            className="sm:col-span-2 px-3 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
          >
            Apply
          </button>
        </div>
      </form>

      {/* DLQ & Abuse Signals */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
            <h3 className="text-sm font-semibold text-[#0F172A]">Dead-Letter Queue (DLQ)</h3>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {data.dlqEntries.map((d) => (
              <div key={d.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <p className="font-mono text-[#0F172A] font-medium">
                    {d.queue} · {d.attempts} attempts
                  </p>
                  <p className="text-[#475569]">{d.error}</p>
                  <p className={`text-[11px] font-medium ${statusTextColor(d.status)}`}>
                    {formatStatusLabel(d.status)} · {formatDateTime(d.createdAt)}
                  </p>
                </div>
                {d.status === 'pending' && (
                  <button
                    onClick={() => handleReplay(d.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Replay
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
            <h3 className="text-sm font-semibold text-[#0F172A]">Abuse &amp; Anomaly Signals</h3>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {data.abuseSignals.map((s) => (
              <div key={s.id} className="p-4 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#0F172A]">{s.signalType}</span>
                  <span className={`font-mono ${statusTextColor(s.severity)}`}>{s.severity}</span>
                </div>
                <p className="text-[#475569]">{s.orgName}</p>
                <p className="text-[#64748B]">{s.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
