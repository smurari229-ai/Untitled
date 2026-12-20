import { Check, CheckSquare, Loader2, ShieldAlert, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatStatusLabel } from '../lib/api';
import type { AppLanguage, TaskRow } from '../types';

interface ReviewQueueItem extends TaskRow {
  taskTitle: string;
  templateName: string;
  templateKey: string;
}

interface ReviewQueueViewProps {
  lang: AppLanguage;
  userRole: string;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const RISK_FILTERS = ['ALL', 'OUTBOUND_ACTION', 'PAYMENT_RELATED', 'LOW_CONFIDENCE', 'HIGH_VALUE_INVOICE', 'FREE_EMAIL_DOMAIN'];

export function ReviewQueueView({ lang, userRole, onChanged, onNotify }: ReviewQueueViewProps) {
  const [items, setItems] = useState<ReviewQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [bulkReason, setBulkReason] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const canReview = ['OWNER', 'ADMIN', 'REVIEWER', 'SUPER_ADMIN'].includes(userRole);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: ReviewQueueItem[] }>(
        `/api/reviews/queue?risk=${encodeURIComponent(riskFilter)}`
      );
      setItems(res.items);
      if (res.items.length > 0 && !res.items.some((i) => i.id === selectedId)) {
        setSelectedId(res.items[0].id);
      } else if (res.items.length === 0) {
        setSelectedId(null);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load review queue.');
    } finally {
      setLoading(false);
    }
  }, [riskFilter, selectedId, onNotify]);

  useEffect(() => {
    loadQueue();
  }, [riskFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeItem = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  useEffect(() => {
    if (!activeItem) {
      setEdits({});
      return;
    }
    const initial: Record<string, string> = {};
    for (const [k, v] of Object.entries(activeItem.outputJson)) {
      initial[k] = String(v ?? '');
    }
    setEdits(initial);
    setReason('');
  }, [activeItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDecision = async (decision: 'approve' | 'reject') => {
    if (!activeItem) return;
    if (!canReview) {
      onNotify('error', `Your role (${userRole}) cannot approve or reject rows.`);
      return;
    }
    if (reason.trim().length < 3) {
      onNotify('error', 'Enter a short mandatory reason (min 3 characters) for the audit log.');
      return;
    }
    setBusy(true);
    try {
      if (decision === 'approve') {
        await apiRequest(`/api/reviews/${activeItem.id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ reason: reason.trim(), edits }),
        });
        onNotify('success', `Approved row #${activeItem.rowIndex} and deducted 1 credit.`);
      } else {
        await apiRequest(`/api/reviews/${activeItem.id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason: reason.trim() }),
        });
        onNotify('success', `Rejected row #${activeItem.rowIndex} (zero credit charged).`);
      }
      setCheckedIds((prev) => prev.filter((id) => id !== activeItem.id));
      await loadQueue();
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkApprove = async () => {
    if (checkedIds.length === 0) return;
    if (bulkReason.trim().length < 3) {
      onNotify('error', 'Provide a reason for bulk approval.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ approvedCount: number }>('/api/reviews/bulk-approve', {
        method: 'POST',
        body: JSON.stringify({ rowIds: checkedIds, reason: bulkReason.trim() }),
      });
      onNotify('success', `Bulk-approved ${res.approvedCount} rows.`);
      setCheckedIds([]);
      setBulkReason('');
      await loadQueue();
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Bulk approve failed.');
    } finally {
      setBusy(false);
    }
  };

  // Keyboard shortcuts: J / K to move between queued rows
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (items.length === 0) return;
      const idx = items.findIndex((i) => i.id === activeItem?.id);
      if (e.key === 'j') {
        const next = items[(idx + 1) % items.length];
        if (next) setSelectedId(next.id);
      } else if (e.key === 'k') {
        const prev = items[(idx - 1 + items.length) % items.length];
        if (prev) setSelectedId(prev.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, activeItem?.id]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Human Review Queue</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Sorted by lowest confidence first · Use J / K keys to step through items
            {lang === 'en_hi' && ' · Outbound emails ya low-confidence rows approve karne se pehle verify karein.'}
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-[#475569]">
          {items.length} awaiting decision
        </span>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg w-fit max-w-full overflow-x-auto">
        {RISK_FILTERS.map((rf) => (
          <button
            key={rf}
            onClick={() => setRiskFilter(rf)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              riskFilter === rf ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {rf === 'ALL' ? 'All Risks' : formatStatusLabel(rf)}
          </button>
        ))}
      </div>

      {/* Bulk action bar */}
      {checkedIds.length > 0 && canReview && (
        <div className="flex flex-wrap items-center gap-3 p-3.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg">
          <span className="text-xs font-medium text-[#1E3A8A] inline-flex items-center gap-1.5">
            <CheckSquare className="w-4 h-4" />
            {checkedIds.length} selected
          </span>
          <input
            type="text"
            value={bulkReason}
            onChange={(e) => setBulkReason(e.target.value)}
            placeholder="Bulk approval reason (mandatory)"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-[#BFDBFE] rounded-md"
          />
          <button
            disabled={busy}
            onClick={handleBulkApprove}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
          >
            Approve Selected
          </button>
          <button
            onClick={() => setCheckedIds([])}
            className="text-xs text-[#475569] hover:text-[#0F172A] cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-12 bg-white border border-[#E2E8F0] rounded-xl text-center text-sm text-[#64748B]">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
          Loading review queue...
        </div>
      ) : items.length === 0 ? (
        <div className="p-12 bg-white border border-[#E2E8F0] rounded-xl text-center space-y-2">
          <p className="text-sm font-semibold text-[#0F172A]">Review queue is clear</p>
          <p className="text-xs text-[#64748B]">
            All low-confidence, outbound email, and payment rows have been resolved.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Queue list */}
          <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] overflow-hidden">
            {items.map((item) => {
              const selected = activeItem?.id === item.id;
              const isChecked = checkedIds.includes(item.id);
              const primaryLabel = String(
                item.inputJson.company_name ?? item.inputJson.customer_name ?? item.inputJson.raw_title ?? `Row #${item.rowIndex}`
              );
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`p-4 cursor-pointer transition-colors ${
                    selected ? 'bg-[#EFF6FF]/60' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        setCheckedIds((prev) =>
                          e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                        );
                      }}
                      className="mt-1"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-[#0F172A] truncate">{primaryLabel}</p>
                        <span
                          className={`text-xs font-mono tabular-nums shrink-0 ${
                            item.confidence < 0.7 ? 'text-[#B91C1C]' : 'text-[#B45309]'
                          }`}
                        >
                          {(item.confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] truncate">
                        {item.templateName} · Row #{item.rowIndex}
                      </p>
                      <p className="text-[11px] text-[#475569] truncate">
                        {item.riskFlags.map(formatStatusLabel).join(' · ') || 'Manual check'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Side-by-side Diff & Decision Panel */}
          {activeItem && (
            <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
                <div className="space-y-1">
                  <p className="text-xs text-[#64748B]">
                    {activeItem.taskTitle} · Row #{activeItem.rowIndex}
                  </p>
                  <h3 className="text-lg font-semibold text-[#0F172A]">
                    {String(
                      activeItem.inputJson.company_name ??
                        activeItem.inputJson.customer_name ??
                        activeItem.inputJson.raw_title ??
                        activeItem.id
                    )}
                  </h3>
                  <p className="text-xs text-[#B45309] inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    {activeItem.riskFlags.map(formatStatusLabel).join(' · ') || 'Policy threshold review'}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums text-xs space-y-0.5">
                  <div className="text-[#0F172A] font-semibold">
                    Confidence {(activeItem.confidence * 100).toFixed(0)}%
                  </div>
                  <div className="text-[#64748B]">
                    Rules {(activeItem.ruleScore * 100).toFixed(0)}% · Model {(activeItem.modelConfidence * 100).toFixed(0)}%
                  </div>
                </div>
              </div>

              {/* Side-by-side Input vs Editable Output */}
              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-[#475569] uppercase tracking-wider">
                    Submitted Input
                  </h4>
                  <dl className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg bg-[#F8FAFC]">
                    {Object.entries(activeItem.inputJson).map(([k, v]) => (
                      <div key={k} className="px-3.5 py-2.5 flex justify-between gap-4 text-xs">
                        <dt className="text-[#64748B] font-mono shrink-0">{k}</dt>
                        <dd className="text-[#0F172A] text-right break-all">{String(v ?? '—')}</dd>
                      </div>
                    ))}
                  </dl>
                  {activeItem.aiMeta && activeItem.aiMeta.piiRedactedFields.length > 0 && (
                    <p className="text-[11px] text-[#475569]">
                      PII redacted before AI call: {activeItem.aiMeta.piiRedactedFields.join(', ')}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-[#475569] uppercase tracking-wider">
                    Proposed Output (Editable)
                  </h4>
                  <div className="space-y-3">
                    {Object.keys(edits).map((k) => {
                      const val = edits[k] ?? '';
                      const isLong = val.length > 70 || k.includes('message') || k.includes('summary');
                      return (
                        <div key={k} className="space-y-1">
                          <label className="text-[11px] font-mono text-[#64748B]">{k}</label>
                          {isLong ? (
                            <textarea
                              rows={4}
                              value={val}
                              onChange={(e) => setEdits((prev) => ({ ...prev, [k]: e.target.value }))}
                              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                            />
                          ) : (
                            <input
                              type="text"
                              value={val}
                              onChange={(e) => setEdits((prev) => ({ ...prev, [k]: e.target.value }))}
                              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Mandatory Reason + Approve / Reject */}
              <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                <label className="block text-xs font-medium text-[#0F172A]">
                  Decision Reason (Mandatory for immutable audit trail)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Verified GSTIN on customer letterhead, approved reminder tone..."
                  className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                />
                {!canReview && (
                  <p className="text-xs text-[#B45309]">
                    Read-only for role {userRole}. Switch to Owner or Reviewer persona to submit decisions.
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-[#64748B]">
                    Approve debits 1 credit · Reject charges ₹0
                  </p>
                  <div className="flex items-center gap-2.5">
                    <button
                      disabled={busy || !canReview}
                      onClick={() => handleDecision('reject')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#B91C1C] bg-white hover:bg-[#FEF2F2] border border-[#FECACA] disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      Reject Row
                    </button>
                    <button
                      disabled={busy || !canReview}
                      onClick={() => handleDecision('approve')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      Approve &amp; Deliver
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
