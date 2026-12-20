import { ArrowLeft, ArrowRight, CheckCircle2, FileSpreadsheet, Loader2, Sparkles, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { apiRequest, parseCsvText, SAMPLE_CSV_BY_CATEGORY } from '../lib/api';
import type { AppLanguage, Task, TaskRow, TaskTemplate } from '../types';

interface NewTaskWizardProps {
  templates: TaskTemplate[];
  lang: AppLanguage;
  geminiConfigured: boolean;
  onTaskCreated: (task: Task, rows: TaskRow[]) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function NewTaskWizard({ templates, lang, geminiConfigured, onTaskCreated, onNotify }: NewTaskWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedTplId, setSelectedTplId] = useState<string>(templates[0]?.id ?? '');
  const [intakeMode, setIntakeMode] = useState<'csv' | 'form' | 'json'>('csv');
  const [title, setTitle] = useState('');
  const [csvRaw, setCsvRaw] = useState('');
  const [jsonRaw, setJsonRaw] = useState('');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [useAi, setUseAi] = useState(geminiConfigured);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const template = useMemo(
    () => templates.find((t) => t.id === selectedTplId) ?? templates[0],
    [templates, selectedTplId]
  );

  const parsedCsv = useMemo(() => parseCsvText(csvRaw), [csvRaw]);

  const applySampleCsv = () => {
    if (!template) return;
    const sample = SAMPLE_CSV_BY_CATEGORY[template.category] ?? SAMPLE_CSV_BY_CATEGORY.lead_verification;
    setCsvRaw(sample);
    const parsed = parseCsvText(sample);
    const autoMap: Record<string, string> = {};
    for (const f of template.inputSchema) {
      const exact = parsed.headers.find((h) => h.toLowerCase() === f.name.toLowerCase());
      if (exact) autoMap[f.name] = exact;
    }
    setColumnMap(autoMap);
    if (!title) setTitle(`${template.name} — Sample Batch`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('error', 'CSV file must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      setCsvRaw(text);
      const parsed = parseCsvText(text);
      const autoMap: Record<string, string> = {};
      if (template) {
        for (const f of template.inputSchema) {
          const match = parsed.headers.find(
            (h) => h.toLowerCase().replace(/[^a-z0-9]/g, '') === f.name.toLowerCase().replace(/[^a-z0-9]/g, '')
          );
          if (match) autoMap[f.name] = match;
        }
      }
      setColumnMap(autoMap);
      if (!title) setTitle(file.name.replace(/\.csv$/i, ''));
    };
    reader.readAsText(file);
  };

  const mappedRows = useMemo<Record<string, unknown>[]>(() => {
    if (!template) return [];
    if (intakeMode === 'form') {
      const hasAny = Object.values(formValues).some((v) => v.trim() !== '');
      return hasAny ? [{ ...formValues }] : [];
    }
    if (intakeMode === 'json') {
      try {
        const parsed = JSON.parse(jsonRaw);
        return Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        return [];
      }
    }
    return parsedCsv.rows.map((row) => {
      const out: Record<string, unknown> = {};
      for (const f of template.inputSchema) {
        const srcCol = columnMap[f.name] || f.name;
        out[f.name] = row[srcCol] ?? '';
      }
      return out;
    });
  }, [intakeMode, formValues, jsonRaw, parsedCsv, template, columnMap]);

  const handleSubmit = async () => {
    if (!template) return;
    if (mappedRows.length === 0) {
      onNotify('error', 'Add at least one row before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ task: Task; rows: TaskRow[]; idempotentReplay?: boolean }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          templateKey: template.key,
          title: title.trim() || `${template.name} Run`,
          source: intakeMode,
          rows: mappedRows,
          useAi,
          idempotencyKey: idempotencyKey.trim() || undefined,
        }),
      });
      onNotify(
        'success',
        res.idempotentReplay
          ? 'Returned existing task (idempotency key matched).'
          : `Processed ${res.rows.length} rows (${res.task.totals.delivered} delivered, ${res.task.totals.needsReview} in review).`
      );
      onTaskCreated(res.task, res.rows);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to submit task.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!template) {
    return (
      <div className="p-10 bg-white border border-[#E2E8F0] rounded-xl text-center">
        <p className="text-sm text-[#475569]">Create a task template first to submit rows.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header & Step Progress */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">New Task Batch</h2>
          {lang === 'en_hi' && (
            <p className="text-xs text-[#64748B] mt-0.5">
              Template chunein, CSV/Form/JSON upload karein, preview dekhein aur run karein.
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg text-xs font-medium">
          {[
            { n: 1 as const, label: '1. Template' },
            { n: 2 as const, label: '2. Data & Map' },
            { n: 3 as const, label: '3. Preview & Run' },
          ].map((s) => (
            <button
              key={s.n}
              onClick={() => setStep(s.n)}
              className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                step === s.n ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Step 1: Template Selection */}
      {step === 1 && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-3 gap-4">
            {templates.map((tpl) => {
              const active = tpl.id === template.id;
              return (
                <button
                  key={tpl.id}
                  onClick={() => {
                    setSelectedTplId(tpl.id);
                    setColumnMap({});
                    setCsvRaw('');
                  }}
                  className={`text-left p-5 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                    active ? 'border-[#1D4ED8] bg-[#EFF6FF]/50' : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-[#64748B]">{tpl.key}</span>
                      {active && <CheckCircle2 className="w-4 h-4 text-[#1D4ED8]" />}
                    </div>
                    <h3 className="text-base font-semibold text-[#0F172A]">{tpl.name}</h3>
                    <p className="text-xs text-[#475569] leading-relaxed">{tpl.description}</p>
                    {lang === 'en_hi' && tpl.helperHi && (
                      <p className="text-xs text-[#1E40AF]">{tpl.helperHi}</p>
                    )}
                  </div>
                  <div className="pt-3 border-t border-[#E2E8F0] text-xs text-[#64748B]">
                    {tpl.inputSchema.length} input fields ·{' '}
                    {tpl.isOutboundAction || tpl.isPaymentRelated
                      ? 'Mandatory review'
                      : `Auto-approve ≥ ${tpl.defaultConfidenceThreshold}`}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Continue to Data Intake
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Upload CSV / Form / JSON + Column Mapping */}
      {step === 2 && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex-1 min-w-[240px]">
              <label className="block text-xs font-medium text-[#475569] mb-1.5">Batch Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`e.g., ${template.name} — Dec Week 3`}
                className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">Intake Method</label>
              <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg text-xs font-medium">
                {(['csv', 'form', 'json'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setIntakeMode(m)}
                    className={`px-3 py-1.5 rounded-md uppercase cursor-pointer ${
                      intakeMode === m ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {intakeMode === 'csv' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F172A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload CSV File (max 2 MB)
                  <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
                </label>
                <button
                  onClick={applySampleCsv}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Load Sample CSV
                </button>
                {parsedCsv.rows.length > 0 && (
                  <span className="text-xs font-mono text-[#15803D]">
                    {parsedCsv.rows.length} rows parsed
                  </span>
                )}
              </div>

              <textarea
                rows={5}
                value={csvRaw}
                onChange={(e) => setCsvRaw(e.target.value)}
                placeholder="Paste CSV rows with header line, or click Load Sample CSV..."
                className="w-full p-3.5 font-mono text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              />

              {parsedCsv.headers.length > 0 && (
                <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                  <h3 className="text-sm font-semibold text-[#0F172A]">Column Mapping</h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {template.inputSchema.map((field) => (
                      <div key={field.name} className="space-y-1">
                        <label className="text-xs text-[#475569]">
                          {field.label} {field.required ? '*' : ''}
                        </label>
                        <select
                          value={columnMap[field.name] ?? ''}
                          onChange={(e) => setColumnMap((prev) => ({ ...prev, [field.name]: e.target.value }))}
                          className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                        >
                          <option value="">-- Unmapped --</option>
                          {parsedCsv.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {intakeMode === 'form' && (
            <div className="grid sm:grid-cols-2 gap-4">
              {template.inputSchema.map((field) => (
                <div key={field.name} className="space-y-1">
                  <label className="text-xs font-medium text-[#475569]">
                    {field.label} {field.required ? '*' : ''}
                  </label>
                  <input
                    type={field.type === 'number' ? 'number' : 'text'}
                    value={formValues[field.name] ?? ''}
                    onChange={(e) => setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                    placeholder={`Enter ${field.label.toLowerCase()}`}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                  />
                </div>
              ))}
            </div>
          )}

          {intakeMode === 'json' && (
            <div className="space-y-2">
              <textarea
                rows={7}
                value={jsonRaw}
                onChange={(e) => setJsonRaw(e.target.value)}
                placeholder={`[{"company_name":"Acme India Pvt Ltd","contact_name":"Ravi","email":"ravi@acme.in"}]`}
                className="w-full p-3.5 font-mono text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              />
              <p className="text-xs text-[#64748B]">Provide a JSON object or array of up to 50 row objects.</p>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-[#E2E8F0]">
            <button
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              onClick={() => {
                if (mappedRows.length === 0) {
                  onNotify('error', 'Please upload CSV, load sample data, or enter at least 1 row.');
                  return;
                }
                setStep(3);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Preview {mappedRows.length} Row{mappedRows.length === 1 ? '' : 's'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Preview 5 Rows + Processing Mode + Run */}
      {step === 3 && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">
                Previewing first {Math.min(5, mappedRows.length)} of {mappedRows.length} rows
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Template: {template.name} · PII masking applied prior to AI processing
              </p>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg tp-scroll">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-3 py-2.5 font-medium">#</th>
                  {template.inputSchema.map((f) => (
                    <th key={f.name} className="px-3 py-2.5 font-medium whitespace-nowrap">
                      {f.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {mappedRows.slice(0, 5).map((r, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2.5 font-mono text-[#64748B]">{i + 1}</td>
                    {template.inputSchema.map((f) => (
                      <td key={f.name} className="px-3 py-2.5 text-[#0F172A] max-w-[200px] truncate">
                        {String(r[f.name] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-[#E2E8F0]">
            <label className="flex items-start gap-3 p-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] cursor-pointer">
              <input
                type="checkbox"
                checked={useAi}
                onChange={(e) => setUseAi(e.target.checked)}
                className="mt-0.5"
              />
              <div className="space-y-1">
                <span className="text-sm font-medium text-[#0F172A] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  Enable Gemini structured AI step
                </span>
                <p className="text-xs text-[#64748B]">
                  {geminiConfigured
                    ? 'Uses server-side gemini-helium with JSON Schema enforcement & PII redaction.'
                    : 'GEMINI_API_KEY not detected on server — uncheck to run deterministic rules-only mode.'}
                </p>
              </div>
            </label>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#475569]">Optional Idempotency Key</label>
              <input
                type="text"
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
                placeholder="e.g., batch-2026-12-20-001"
                className="w-full px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg"
              />
              <p className="text-[11px] text-[#64748B]">
                Prevents duplicate batch charges if the same submission is retried.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-[#E2E8F0]">
            <button
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Edit Data
            </button>
            <button
              disabled={submitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Processing Pipeline...
                </>
              ) : (
                `Run Task (${mappedRows.length} rows)`
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
