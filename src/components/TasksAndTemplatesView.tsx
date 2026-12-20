import { ArrowLeft, Download, Plus, RotateCcw, Search, XCircle } from 'lucide-react';
import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  apiRequest,
  formatDateTime,
  formatPaise,
  formatStatusLabel,
  statusTextColor,
} from '../lib/api';
import type { Task, TaskRow, TaskTemplate } from '../types';

interface TasksViewProps {
  initialTaskId: string | null;
  onClearInitial: () => void;
  onGoNewTask: () => void;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function TasksView({ initialTaskId, onClearInitial, onGoNewTask, onChanged, onNotify }: TasksViewProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [rows, setRows] = useState<TaskRow[]>([]);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ tasks: Task[] }>(
        `/api/tasks?status=${encodeURIComponent(statusFilter)}&q=${encodeURIComponent(search)}`
      );
      setTasks(res.tasks);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load tasks.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, onNotify]);

  const openTaskDetail = useCallback(
    async (taskId: string) => {
      try {
        const res = await apiRequest<{ task: Task; rows: TaskRow[] }>(`/api/tasks/${taskId}`);
        setSelectedTask(res.task);
        setRows(res.rows);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Could not open task.');
      }
    },
    [onNotify]
  );

  useEffect(() => {
    loadTasks();
  }, [statusFilter, search]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (initialTaskId) {
      openTaskDetail(initialTaskId);
      onClearInitial();
    }
  }, [initialTaskId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRetryFailed = async (useAi: boolean) => {
    if (!selectedTask) return;
    try {
      const res = await apiRequest<{ task: Task; rows: TaskRow[] }>(`/api/tasks/${selectedTask.id}/retry-failed`, {
        method: 'POST',
        body: JSON.stringify({ useAi }),
      });
      setSelectedTask(res.task);
      setRows(res.rows);
      onNotify('success', 'Retried failed rows.');
      onChanged();
      loadTasks();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  const handleCancel = async () => {
    if (!selectedTask) return;
    try {
      const res = await apiRequest<{ task: Task }>(`/api/tasks/${selectedTask.id}/cancel`, { method: 'POST' });
      setSelectedTask(res.task);
      onNotify('success', 'Task cancelled.');
      loadTasks();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not cancel task.');
    }
  };

  if (selectedTask) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              onClick={() => setSelectedTask(null)}
              className="inline-flex items-center gap-1.5 text-xs text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All Tasks
            </button>
            <h2 className="text-xl font-bold text-[#0F172A]">{selectedTask.title}</h2>
            <p className="text-xs text-[#64748B]">
              {selectedTask.templateName} · Source: {selectedTask.source.toUpperCase()} ·{' '}
              <span className={`font-medium ${statusTextColor(selectedTask.status)}`}>
                {formatStatusLabel(selectedTask.status)}
              </span>{' '}
              · {selectedTask.creditsCharged} credits charged · AI cost {formatPaise(selectedTask.costPaise)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedTask.totals.failed > 0 && (
              <button
                onClick={() => handleRetryFailed(false)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry Failed (Rules)
              </button>
            )}
            <a
              href={`/api/tasks/${selectedTask.id}/export`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </a>
            {selectedTask.status !== 'CANCELLED' && selectedTask.status !== 'DELIVERED' && (
              <button
                onClick={handleCancel}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] border border-[#FECACA] bg-white hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 bg-white border border-[#E2E8F0] rounded-xl p-5">
          {[
            { label: 'Total Rows', val: selectedTask.totals.totalRows, cls: 'text-[#0F172A]' },
            { label: 'Delivered', val: selectedTask.totals.delivered, cls: 'text-[#15803D]' },
            { label: 'Needs Review', val: selectedTask.totals.needsReview, cls: 'text-[#B45309]' },
            { label: 'Rejected', val: selectedTask.totals.rejected, cls: 'text-[#475569]' },
            { label: 'Failed', val: selectedTask.totals.failed, cls: 'text-[#B91C1C]' },
          ].map((m) => (
            <div key={m.label}>
              <p className="text-xs text-[#64748B]">{m.label}</p>
              <p className={`text-2xl font-bold font-mono tabular-nums mt-0.5 ${m.cls}`}>{m.val}</p>
            </div>
          ))}
        </div>

        {/* Row table */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto tp-scroll">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-3 font-medium">#</th>
                  <th className="px-4 py-3 font-medium">Primary Record</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Confidence</th>
                  <th className="px-4 py-3 font-medium">Risk Flags</th>
                  <th className="px-4 py-3 font-medium text-right">Credit</th>
                  <th className="px-4 py-3 font-medium text-right">Trace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {rows.map((r) => {
                  const primary = String(
                    r.inputJson.company_name ?? r.inputJson.customer_name ?? r.inputJson.raw_title ?? r.id
                  );
                  const expanded = expandedRowId === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-mono text-[#64748B]">{r.rowIndex}</td>
                        <td className="px-4 py-3 font-medium text-[#0F172A] max-w-[260px] truncate">{primary}</td>
                        <td className={`px-4 py-3 font-medium whitespace-nowrap ${statusTextColor(r.status)}`}>
                          {formatStatusLabel(r.status)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F172A]">
                          {(r.confidence * 100).toFixed(0)}%
                        </td>
                        <td className="px-4 py-3 text-[#64748B] max-w-[240px] truncate">
                          {r.riskFlags.length > 0 ? r.riskFlags.map(formatStatusLabel).join(' · ') : 'None'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {r.creditCharged ? '1' : '0'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setExpandedRowId(expanded ? null : r.id)}
                            className="text-[#1D4ED8] hover:underline font-medium cursor-pointer whitespace-nowrap"
                          >
                            {expanded ? 'Hide' : 'Inspect'}
                          </button>
                        </td>
                      </tr>
                      {expanded && (
                        <tr key={`${r.id}-detail`} className="bg-[#F8FAFC]">
                          <td colSpan={7} className="px-6 py-4 space-y-4">
                            {r.error && (
                              <p className="text-xs text-[#B91C1C] font-medium">Error: {r.error}</p>
                            )}
                            <div className="grid md:grid-cols-2 gap-4">
                              <div>
                                <p className="text-[11px] font-semibold text-[#475569] uppercase mb-1.5">Output JSON</p>
                                <pre className="p-3 rounded-lg bg-white border border-[#E2E8F0] font-mono text-[11px] overflow-x-auto">
                                  {JSON.stringify(r.outputJson, null, 2)}
                                </pre>
                              </div>
                              <div>
                                <p className="text-[11px] font-semibold text-[#475569] uppercase mb-1.5">
                                  Execution Run Steps
                                </p>
                                <div className="space-y-1.5 bg-white border border-[#E2E8F0] rounded-lg p-3">
                                  {r.runSteps.map((s, idx) => (
                                    <div key={idx} className="flex items-start justify-between gap-3 text-[11px]">
                                      <span className="font-mono text-[#475569] shrink-0">{s.stepType}</span>
                                      <span className="text-[#0F172A] flex-1">{s.summary}</span>
                                      <span className="font-mono text-[#64748B] shrink-0">{s.durationMs}ms</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-[#0F172A]">Tasks &amp; Outputs</h2>
        <button
          onClick={onGoNewTask}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg text-xs font-medium">
          {['ALL', 'DELIVERED', 'PARTIAL', 'NEEDS_REVIEW', 'FAILED', 'CANCELLED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-md whitespace-nowrap cursor-pointer ${
                statusFilter === st ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569]'
              }`}
            >
              {st === 'ALL' ? 'All' : formatStatusLabel(st)}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks..."
            className="pl-8 pr-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white w-56"
          />
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#64748B]">Loading tasks...</div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F172A]">No matching tasks</p>
            <button onClick={onGoNewTask} className="text-xs text-[#1D4ED8] hover:underline cursor-pointer">
              Submit your first CSV batch
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto tp-scroll">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-3 font-medium">Task</th>
                  <th className="px-4 py-3 font-medium">Template</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Rows</th>
                  <th className="px-4 py-3 font-medium text-right">Delivered</th>
                  <th className="px-4 py-3 font-medium text-right">Review</th>
                  <th className="px-4 py-3 font-medium text-right">Credits</th>
                  <th className="px-4 py-3 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {tasks.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => openTaskDetail(t.id)}
                    className="hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <td className="px-4 py-3 font-medium text-[#0F172A]">{t.title}</td>
                    <td className="px-4 py-3 text-[#475569]">{t.templateName}</td>
                    <td className={`px-4 py-3 font-medium whitespace-nowrap ${statusTextColor(t.status)}`}>
                      {formatStatusLabel(t.status)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{t.totals.totalRows}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D]">{t.totals.delivered}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B45309]">
                      {t.totals.needsReview}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{t.creditsCharged}</td>
                    <td className="px-4 py-3 text-right font-mono text-[#64748B] whitespace-nowrap">
                      {formatDateTime(t.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

interface TemplatesViewProps {
  templates: TaskTemplate[];
  userRole: string;
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function TemplatesView({ templates, userRole, onRefresh, onNotify }: TemplatesViewProps) {
  const [creating, setCreating] = useState(false);
  const [key, setKey] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [threshold, setThreshold] = useState(0.85);
  const [isOutbound, setIsOutbound] = useState(false);
  const [isPayment, setIsPayment] = useState(false);
  const canEdit = ['OWNER', 'ADMIN', 'DEVELOPER', 'SUPER_ADMIN'].includes(userRole);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/task-templates', {
        method: 'POST',
        body: JSON.stringify({
          key: key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
          name: name.trim(),
          description: description.trim(),
          aiPrompt: aiPrompt.trim(),
          defaultConfidenceThreshold: threshold,
          isOutboundAction: isOutbound,
          isPaymentRelated: isPayment,
          inputSchema: [
            { name: 'record_id', label: 'Record ID', type: 'string', required: true },
            { name: 'content', label: 'Content Text', type: 'string', required: true },
          ],
          outputSchema: [
            { name: 'classification', label: 'Classification', type: 'string', required: true },
            { name: 'summary', label: 'Summary', type: 'string', required: true },
          ],
        }),
      });
      onNotify('success', 'Created new task template.');
      setCreating(false);
      setKey('');
      setName('');
      setDescription('');
      setAiPrompt('');
      onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create template.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Task Templates</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Schema-driven JSON contracts, deterministic rules, prompt versions, and mandatory review flags.
          </p>
        </div>
        {canEdit && (
          <button
            onClick={() => setCreating(!creating)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {creating ? 'Close Builder' : 'New Template'}
          </button>
        )}
      </div>

      {creating && (
        <form onSubmit={handleCreate} className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#475569]">Template Key (snake_case)</label>
              <input
                required
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="vendor_kyc_check"
                className="w-full px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#475569]">Display Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Vendor KYC Document Check"
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#475569]">Description</label>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Validates vendor intake records and classifies risk."
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#475569]">Versioned AI Prompt Instruction</label>
            <textarea
              required
              rows={3}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Classify each row strictly using the supplied fields and return a concise factual summary."
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={isOutbound} onChange={(e) => setIsOutbound(e.target.checked)} />
              Outbound action (forces human review)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={isPayment} onChange={(e) => setIsPayment(e.target.checked)} />
              Payment-related (forces human review)
            </label>
            <label className="flex items-center gap-2">
              Threshold:
              <input
                type="number"
                step="0.01"
                min="0.5"
                max="0.99"
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-20 px-2 py-1 border border-[#CBD5E1] rounded font-mono"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Save Template
            </button>
          </div>
        </form>
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        {templates.map((tpl) => (
          <div key={tpl.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-[#64748B]">{tpl.key}</span>
                <span className="font-mono text-[#475569]">v{tpl.version}</span>
              </div>
              <h3 className="text-base font-semibold text-[#0F172A]">{tpl.name}</h3>
              <p className="text-xs text-[#475569] leading-relaxed">{tpl.description}</p>
              <div className="pt-2 border-t border-[#E2E8F0] space-y-1 text-[11px] text-[#475569]">
                <p>Inputs: {tpl.inputSchema.map((f) => f.name).join(', ')}</p>
                <p>Outputs: {tpl.outputSchema.map((f) => f.name).join(', ')}</p>
              </div>
            </div>
            <div className="pt-3 border-t border-[#E2E8F0] text-xs flex items-center justify-between text-[#64748B]">
              <span>
                {tpl.isOutboundAction || tpl.isPaymentRelated
                  ? 'Mandatory human review'
                  : `Auto ≥ ${(tpl.defaultConfidenceThreshold * 100).toFixed(0)}%`}
              </span>
              <span className="font-mono">PII redacted</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
