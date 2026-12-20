import { Check, FileText, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatDateTime, formatInr, formatShortDate } from '../lib/api';
import type { CreditLedgerEntry, Invoice, Organization, PlanDefinition } from '../types';

interface BillingSummaryResponse {
  org: Organization;
  plan: PlanDefinition;
  balance: number;
  ledger: CreditLedgerEntry[];
  invoices: Invoice[];
  plans: PlanDefinition[];
}

interface BillingViewProps {
  userRole: string;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function BillingView({ userRole, onChanged, onNotify }: BillingViewProps) {
  const [data, setData] = useState<BillingSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingOut, setCheckingOut] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const canBill = ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(userRole);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<BillingSummaryResponse>('/api/billing/summary');
      setData(res);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not load billing summary.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCheckout = async (planId: 'starter' | 'growth' | 'enterprise') => {
    if (!canBill) {
      onNotify('error', `Role ${userRole} cannot modify billing plans.`);
      return;
    }
    setCheckingOut(planId);
    try {
      const res = await apiRequest<{ invoice: Invoice; balance: number }>('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ planId }),
      });
      onNotify(
        'success',
        `Test checkout succeeded! Invoice ${res.invoice.number} generated. New balance: ${res.balance.toLocaleString('en-IN')} credits.`
      );
      await load();
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setCheckingOut(null);
    }
  };

  if (loading || !data) {
    return <div className="p-10 text-xs text-[#64748B]">Loading billing ledger and GST invoices...</div>;
  }

  const isIntraState = data.org.state.toLowerCase() === 'karnataka';

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Billing, Credits &amp; GST Invoices</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Active plan: <strong className="text-[#0F172A]">{data.plan.name}</strong> · GSTIN:{' '}
            <span className="font-mono">{data.org.gstin || 'Not provided'}</span> · Tax mode:{' '}
            {isIntraState ? 'CGST 9% + SGST 9% (Karnataka)' : `IGST 18% (${data.org.state})`}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-[#64748B]">Immutable Ledger Balance</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#0F172A]">
            {data.balance.toLocaleString('en-IN')} <span className="text-sm font-normal text-[#64748B]">credits</span>
          </p>
        </div>
      </div>

      {/* Plans grid */}
      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
        {data.plans.map((p) => {
          const isCurrent = p.id === data.org.plan;
          const totalWithGst = Number((p.priceInr * 1.18).toFixed(2));
          return (
            <div
              key={p.id}
              className={`p-5 rounded-xl border bg-white flex flex-col justify-between gap-5 ${
                isCurrent ? 'border-[#1D4ED8]' : 'border-[#E2E8F0]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-[#0F172A]">{p.name}</h3>
                  {isCurrent && <span className="text-[11px] font-medium text-[#1D4ED8]">Current</span>}
                </div>
                <div>
                  <span className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">
                    {p.priceInr === 0 ? '₹0' : formatInr(p.priceInr)}
                  </span>
                  {p.priceInr > 0 && (
                    <span className="text-[11px] text-[#64748B] block">
                      + 18% GST = {formatInr(totalWithGst, 2)} / mo
                    </span>
                  )}
                </div>
                <p className="text-xs font-mono text-[#475569] tabular-nums">
                  {p.credits.toLocaleString('en-IN')} credits · {p.seats} seats
                </p>
                <ul className="space-y-1.5 text-xs text-[#475569]">
                  {p.features.slice(0, 3).map((f) => (
                    <li key={f} className="flex items-start gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#15803D] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {p.id === 'free_trial' ? (
                <div className="text-xs text-[#64748B] text-center py-2">Trial allocation</div>
              ) : (
                <button
                  disabled={checkingOut !== null || !canBill}
                  onClick={() => handleCheckout(p.id as 'starter' | 'growth' | 'enterprise')}
                  className="w-full py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {checkingOut === p.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isCurrent ? 'Add Credit Pack (Test)' : `Upgrade via Razorpay (Test)`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* GST Invoices */}
      <div className="space-y-3">
        <h3 className="text-base font-semibold text-[#0F172A]">GST Tax Invoices</h3>
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto tp-scroll">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-3 font-medium">Invoice #</th>
                  <th className="px-4 py-3 font-medium">Description</th>
                  <th className="px-4 py-3 font-medium text-right">Subtotal</th>
                  <th className="px-4 py-3 font-medium text-right">Tax (18% GST)</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                  <th className="px-4 py-3 font-medium text-right">Date</th>
                  <th className="px-4 py-3 font-medium text-right">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono font-medium text-[#0F172A]">{inv.number}</td>
                    <td className="px-4 py-3 text-[#475569]">{inv.planName}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatInr(inv.subtotalInr, 2)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatInr(inv.taxTotalInr, 2)}
                      <span className="block text-[10px] text-[#64748B]">
                        {inv.igstInr > 0 ? 'IGST' : 'CGST+SGST'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                      {formatInr(inv.totalInr, 2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#64748B] whitespace-nowrap">
                      {formatShortDate(inv.paidAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setPreviewInvoice(inv)}
                        className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Invoice PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Immutable Credit Ledger */}
      <div className="space-y-3">
        <h3 className="text-base font-semibold text-[#0F172A]">Immutable Credit Ledger</h3>
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto tp-scroll">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Note</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium text-right">Delta</th>
                  <th className="px-4 py-3 font-medium text-right">Balance After</th>
                  <th className="px-4 py-3 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.ledger.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-mono text-[#475569]">{l.reason}</td>
                    <td className="px-4 py-3 text-[#0F172A]">{l.note}</td>
                    <td className="px-4 py-3 font-mono text-[#64748B]">{l.referenceId}</td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${
                        l.delta > 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {l.delta > 0 ? `+${l.delta}` : l.delta}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F172A]">
                      {l.balanceAfter.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#64748B] whitespace-nowrap">
                      {formatDateTime(l.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {previewInvoice && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/45 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-white rounded-xl border border-[#E2E8F0] shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">GST Tax Invoice · {previewInvoice.number}</p>
                <p className="text-xs text-[#64748B]">SAC 998314 · Use the Print / Save as PDF button inside</p>
              </div>
              <button
                onClick={() => setPreviewInvoice(null)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-md cursor-pointer"
                aria-label="Close invoice preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              src={`/api/billing/invoices/${previewInvoice.id}/html`}
              title={`GST Invoice ${previewInvoice.number}`}
              className="w-full h-[640px] bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
