export class ApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code = 'ERROR', status = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const errObj = data?.error;
    throw new ApiError(
      errObj?.message ?? `Request failed (${res.status})`,
      errObj?.code ?? 'REQUEST_FAILED',
      res.status
    );
  }
  return data as T;
}

export function formatInr(amount: number, decimals = 0): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatPaise(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function statusTextColor(status: string): string {
  switch (status) {
    case 'DELIVERED':
    case 'APPROVED':
    case 'connected':
    case 'paid':
    case 'active':
    case 'replayed':
      return 'text-[#15803D]';
    case 'NEEDS_REVIEW':
    case 'PARTIAL':
    case 'pending':
    case 'medium':
      return 'text-[#B45309]';
    case 'FAILED':
    case 'REJECTED':
    case 'CANCELLED':
    case 'suspended':
    case 'high':
      return 'text-[#B91C1C]';
    default:
      return 'text-[#475569]';
  }
}

export function formatStatusLabel(status: string): string {
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Lightweight RFC-4180 aware CSV parser for client-side preview and column mapping.
 */
export function parseCsvText(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (ch === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(current.trim());
      if (row.some((c) => c !== '')) lines.push(row);
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  row.push(current.trim());
  if (row.some((c) => c !== '')) lines.push(row);

  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = lines[0].map((h, i) => h || `column_${i + 1}`);
  const rows = lines.slice(1).map((vals) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? '';
    });
    return obj;
  });
  return { headers, rows };
}

export const SAMPLE_CSV_BY_CATEGORY: Record<string, string> = {
  lead_verification: `company_name,contact_name,email,phone,gstin,city
Surya Packaging Pvt Ltd,Ritu Sharma,ritu@suryapackaging.in,+91 98101 44520,07AABCS4412P1Z1,New Delhi
Bharat Cold Chain,Karan Mehta,karan.coldchain@gmail.com,9820199311,,Mumbai
Vindhya Components LLP,Neha Joshi,procurement@vindhyacomp.co.in,9845521009,29AABCV8821K1Z9,Bengaluru
QuickScrape Bot Demo,Test User,test@example.com,9999988888,,Noida`,
  invoice_followup: `customer_name,invoice_number,amount_inr,due_date,days_overdue,contact_email
Om Sai Hardware,VT/26-27/0501,72400,2026-11-28,22,accounts@omsaihw.in
Ganesh Traders Pune,VT/26-27/0514,18500,2026-12-12,8,billing@ganeshtraders.co.in`,
  catalog_cleanup: `sku,raw_title,brand,price_inr,raw_specs
TP-LED-44,SUPER SALE!! 20W LED batten tube light COOL WHITE 4ft pack of 4,LuminaPro,890,6500K aluminum body
TP-ST-19,stainless steel hex bolt m8 x 40mm grade 304 box 100 pcs,ApexFast,460,corrosion resistant`,
};
