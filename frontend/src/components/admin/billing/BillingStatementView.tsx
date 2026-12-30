import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  BillingRegisterRow,
  BillingStatementDetailResponse,
  BillingStatementItem,
  SelectionPreviewResponse,
} from '../../../types/bfhl';
import { formatChainagePlus, formatInr, formatQty } from '../../../utils/formatters';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  MinusCircle,
  Printer,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { DetailedBoqBillingTable } from './DetailedBoqBillingTable';
import { IeDocumentPreviewModal } from './IeDocumentPreviewModal';
import { IeDocumentUploadSubmitModal } from './IeDocumentUploadSubmitModal';
import { exportBillingStatementPdf } from './pdfStatementExporter';
import { getIeStatusBadge } from './SubmittedBillsRegister';

interface PreviewPeriodResponse {
  periodStartDate: string;
  periodEndDate: string;
  eligibleCount: number;
  eligibleAmountInr: number;
  eligible: BillingRegisterRow[];
  excludedCount: number;
  excluded: {
    workEntryId: string;
    workDate: string;
    boqSNo: string;
    activityShortName: string;
    teamLeadName: string;
    actualAchievedQty: number;
    unit: string;
    exclusionReason: string;
  }[];
}

interface BillingStatementViewProps {
  mode: 'VIEW' | 'CREATE';
  statementId: string | null;
  initialSelectedWorkEntryIds?: string[];
  defaultStartDate?: string;
  defaultEndDate?: string;
  onClose: () => void;
  onChanged: () => void;
  onOpenStatement: (id: string) => void;
}

export const BillingStatementView: React.FC<BillingStatementViewProps> = ({
  mode,
  statementId,
  initialSelectedWorkEntryIds,
  defaultStartDate,
  defaultEndDate,
  onClose,
  onChanged,
  onOpenStatement,
}) => {
  const { apiFetch } = useAuth();

  // View mode state
  const [detail, setDetail] = useState<BillingStatementDetailResponse | null>(null);
  const [statement, setStatement] = useState<BillingStatementItem | null>(null);
  const [projectInfo, setProjectInfo] = useState<{
    projectCode?: string;
    name?: string;
    section?: string;
    state?: string;
  } | null>(null);
  const [loading, setLoading] = useState(mode === 'VIEW');
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewSheetTab, setViewSheetTab] = useState<'BOQ' | 'ENTRIES'>('BOQ');

  // IE Modals inside Statement View
  const [showIeSubmitModal, setShowIeSubmitModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    documentId: string;
    fileName?: string;
    mimeType?: string;
  } | null>(null);

  // Create/Preview mode state
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthStartStr = `${todayStr.slice(0, 7)}-01`;
  const [periodStartDate, setPeriodStartDate] = useState(defaultStartDate || monthStartStr);
  const [periodEndDate, setPeriodEndDate] = useState(defaultEndDate || todayStr);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [preview, setPreview] = useState<PreviewPeriodResponse | null>(null);
  const [selectionPreview, setSelectionPreview] = useState<SelectionPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialSelectedWorkEntryIds || [])
  );

  const loadStatementDetail = useCallback(async () => {
    if (mode !== 'VIEW' || !statementId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/admin/billing/statements/${statementId}`);
      const payload = res.data as BillingStatementDetailResponse;
      setDetail(payload);
      setProjectInfo(payload?.project || null);
      setStatement(payload?.statement || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load billing statement.');
    } finally {
      setLoading(false);
    }
  }, [mode, statementId, apiFetch]);

  useEffect(() => {
    loadStatementDetail();
  }, [loadStatementDetail]);

  // If opened directly from Billing Register selection, run selection preview automatically
  useEffect(() => {
    if (mode !== 'CREATE' || !initialSelectedWorkEntryIds || initialSelectedWorkEntryIds.length === 0) {
      return;
    }
    let cancelled = false;
    const loadSelection = async () => {
      setPreviewLoading(true);
      setError(null);
      try {
        const res = await apiFetch('/api/admin/billing/statements/preview-selection', {
          method: 'POST',
          body: JSON.stringify({ workEntryIds: initialSelectedWorkEntryIds }),
        });
        if (cancelled) return;
        const payload = res.data as SelectionPreviewResponse;
        setSelectionPreview(payload);
        setSelectedIds(new Set(payload.eligible.map((e) => e.workEntryId)));
        if (payload.dateRange.startDate) setPeriodStartDate(payload.dateRange.startDate);
        if (payload.dateRange.endDate) setPeriodEndDate(payload.dateRange.endDate);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to validate selected entries.');
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };
    loadSelection();
    return () => {
      cancelled = true;
    };
  }, [mode, initialSelectedWorkEntryIds, apiFetch]);

  const handlePreview = async () => {
    setError(null);
    if (!periodStartDate || !periodEndDate) {
      setError('Select both Period Start Date and Period End Date.');
      return;
    }
    if (periodStartDate > periodEndDate) {
      setError('Period Start Date cannot be after Period End Date.');
      return;
    }
    setPreviewLoading(true);
    setSelectionPreview(null);
    try {
      const res = await apiFetch('/api/admin/billing/statements/preview-period', {
        method: 'POST',
        body: JSON.stringify({ periodStartDate, periodEndDate }),
      });
      const data = res.data as PreviewPeriodResponse;
      setPreview(data);
      setSelectedIds(new Set(data.eligible.map((item) => item.workEntryId)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview billing period.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleRevalidateSelection = async (nextIds: Set<string>) => {
    setSelectedIds(nextIds);
    if (!selectionPreview) return;
    if (nextIds.size === 0) {
      setSelectionPreview({
        ...selectionPreview,
        selectedCount: 0,
        eligible: [],
        unitTotals: [],
        totalAmountInr: 0,
      });
      return;
    }
    setPreviewLoading(true);
    try {
      const res = await apiFetch('/api/admin/billing/statements/preview-selection', {
        method: 'POST',
        body: JSON.stringify({ workEntryIds: Array.from(nextIds) }),
      });
      const payload = res.data as SelectionPreviewResponse;
      setSelectionPreview(payload);
      if (payload.dateRange.startDate) setPeriodStartDate(payload.dateRange.startDate);
      if (payload.dateRange.endDate) setPeriodEndDate(payload.dateRange.endDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update selection preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCreateDraft = async () => {
    if (selectedIds.size === 0) {
      setError('Select at least one eligible billable work entry to create a draft statement.');
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/billing/statements/draft', {
        method: 'POST',
        body: JSON.stringify({
          periodStartDate: periodStartDate || undefined,
          periodEndDate: periodEndDate || undefined,
          title: title.trim() || undefined,
          notes: notes.trim() || undefined,
          workEntryIds: Array.from(selectedIds),
        }),
      });
      const created = res.data as BillingStatementItem;
      onChanged();
      onOpenStatement(created._id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create draft statement.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleFinalize = async () => {
    if (!statement) return;
    setActionBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/billing/statements/${statement._id}/finalize`, {
        method: 'POST',
      });
      await loadStatementDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to finalize statement.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRemoveEntryFromDraft = async (workEntryId: string) => {
    if (!statement || statement.status !== 'DRAFT') return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/admin/billing/statements/${statement._id}/remove-entry`, {
        method: 'PATCH',
        body: JSON.stringify({ workEntryId }),
      });
      const payload = res.data as BillingStatementDetailResponse;
      setDetail(payload);
      setStatement(payload.statement);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove line item from draft.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveBoqRemarks = async (boqRemarksByActivity: Record<string, string>) => {
    if (!statement) return;
    const res = await apiFetch(`/api/admin/billing/statements/${statement._id}/boq-remarks`, {
      method: 'PATCH',
      body: JSON.stringify({ boqRemarksByActivity }),
    });
    const payload = res.data as BillingStatementDetailResponse;
    setDetail(payload);
    setStatement(payload.statement);
  };

  const handleCancelDraft = async () => {
    if (!statement) return;
    setActionBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/billing/statements/${statement._id}/draft`, {
        method: 'DELETE',
      });
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel draft statement.');
    } finally {
      setActionBusy(false);
    }
  };

  const toggleEntry = (workEntryId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(workEntryId)) next.delete(workEntryId);
      else next.add(workEntryId);
      return next;
    });
  };

  const activeCreateRows = selectionPreview ? selectionPreview.eligible : preview?.eligible || [];
  const activeExceptions = selectionPreview
    ? selectionPreview.exceptions.map((ex) => ({ ...ex, exclusionReason: ex.reason }))
    : preview?.excluded || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-5 overflow-y-auto print:static print:bg-white print:p-0">
      <div className="w-full max-w-6xl min-h-[100dvh] sm:min-h-0 rounded-none sm:rounded-2xl bg-[#07101C] border-0 sm:border sm:border-white/15 shadow-2xl overflow-hidden my-auto print:border-0 print:shadow-none print:bg-white print:text-black">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-[#0B1726] border-b border-white/10 print:hidden">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#00E599]" />
              <span>
                {mode === 'CREATE'
                  ? selectionPreview
                    ? `Selection Billing Statement Preparation (${selectedIds.size} entries)`
                    : 'Billing Period Preview & Draft Statement'
                  : statement?.billReferenceNo || 'Billing Statement Details'}
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              {mode === 'CREATE'
                ? 'Review verified actual work entries, rates & Excel-style BOQ comparison before drafting or submitting to IE'
                : 'Excel-style BOQ Billing Abstract & locked line-item valuation snapshot'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'VIEW' && detail && statement && (
              <>
                <button
                  type="button"
                  onClick={() => exportBillingStatementPdf(detail)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00E599]/15 hover:bg-[#00E599]/25 border border-[#00E599]/40 text-xs font-bold text-[#00E599] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 max-h-[84vh] overflow-y-auto space-y-5 print:max-h-none print:overflow-visible print:p-6">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2 print:hidden">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'CREATE' ? (
            <div className="space-y-4">
              {!initialSelectedWorkEntryIds?.length && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-[#0B1726] border border-white/10">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                      Period Start Date
                    </label>
                    <input
                      type="date"
                      value={periodStartDate}
                      onChange={(e) => setPeriodStartDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#050B14] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                      Period End Date
                    </label>
                    <input
                      type="date"
                      value={periodEndDate}
                      onChange={(e) => setPeriodEndDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#050B14] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                      Statement Title (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. IPC-01 Dec Fortnight"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#050B14] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={handlePreview}
                      disabled={previewLoading}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#00E599] hover:bg-[#00c986] text-[#050B14] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      {previewLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Calendar className="w-4 h-4" />
                      )}
                      <span>Preview Period</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                    Bill / Statement Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. IPC-01 Baharampore-Farakka Billing Statement"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B1726] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                    Statement Notes / Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Optional reference notes for internal audit trail..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B1726] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              {previewLoading && !selectionPreview && !preview ? (
                <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-xs">
                  <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
                  <span>Validating selected billing records &amp; computing BOQ statement...</span>
                </div>
              ) : (
                (preview || selectionPreview) && (
                  <div className="space-y-4">
                    {/* Summary KPI Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                        <div className="text-[10px] font-mono uppercase text-emerald-300">
                          Eligible Selected Entries
                        </div>
                        <div className="text-xl font-black text-white mt-1">
                          {selectedIds.size} entries
                        </div>
                        <div className="text-xs font-mono text-emerald-300 mt-0.5">
                          {formatInr(
                            activeCreateRows
                              .filter((e) => selectedIds.has(e.workEntryId))
                              .reduce((s, e) => s + e.amountInr, 0)
                          )}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#0B1726] border border-white/10">
                        <div className="text-[10px] font-mono uppercase text-slate-400">
                          Unit-Separated Totals
                        </div>
                        <div className="mt-1 space-y-0.5 text-xs font-mono">
                          {(['Sqmt', 'Cum', 'MT'] as const).map((u) => {
                            const matching = activeCreateRows.filter(
                              (e) => selectedIds.has(e.workEntryId) && e.unit === u
                            );
                            if (matching.length === 0) return null;
                            const qty = matching.reduce((s, e) => s + e.actualAchievedQty, 0);
                            return (
                              <div key={u} className="text-slate-200">
                                <span className="font-bold text-[#00E599]">{formatQty(qty)}</span> {u} ({matching.length})
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                        <div className="text-[10px] font-mono uppercase text-amber-300">
                          Validation Exceptions
                        </div>
                        <div className="text-xl font-black text-white mt-1">
                          {activeExceptions.length} excluded
                        </div>
                        <div className="text-[11px] text-amber-200/80 mt-0.5">
                          Missing rates, deleted, draft, finalized or uncompleted entries
                        </div>
                      </div>
                    </div>

                    {activeCreateRows.length > 0 && (
                      <div className="border border-white/10 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-[#0B1726] border-b border-white/10 text-xs font-bold text-slate-200">
                          Selected Work Entries ({activeCreateRows.length}) — Remove individual rows before draft if needed
                        </div>
                        <div className="overflow-x-auto max-h-60">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#0B1726] text-[10px] font-mono uppercase text-slate-400">
                              <tr>
                                <th className="px-3 py-2">Include</th>
                                <th className="px-3 py-2">Date</th>
                                <th className="px-3 py-2">BOQ / Activity</th>
                                <th className="px-3 py-2">Team Lead</th>
                                <th className="px-3 py-2">Chainage</th>
                                <th className="px-3 py-2 text-right">Qty</th>
                                <th className="px-3 py-2 text-right">Rate</th>
                                <th className="px-3 py-2 text-right">Amount</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {activeCreateRows.map((row) => (
                                <tr key={row.workEntryId} className="hover:bg-white/[0.02]">
                                  <td className="px-3 py-2">
                                    <input
                                      type="checkbox"
                                      checked={selectedIds.has(row.workEntryId)}
                                      onChange={() => {
                                        if (selectionPreview) {
                                          const next = new Set(selectedIds);
                                          if (next.has(row.workEntryId)) next.delete(row.workEntryId);
                                          else next.add(row.workEntryId);
                                          handleRevalidateSelection(next);
                                        } else {
                                          toggleEntry(row.workEntryId);
                                        }
                                      }}
                                    />
                                  </td>
                                  <td className="px-3 py-2 font-mono text-slate-200">{row.workDate}</td>
                                  <td className="px-3 py-2">
                                    <span className="font-mono text-cyan-300 mr-1.5">#{row.boqSNo}</span>
                                    <span className="font-semibold text-white">{row.activityShortName}</span>
                                  </td>
                                  <td className="px-3 py-2 text-slate-300">{row.teamLeadName}</td>
                                  <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                                    {row.side} • {row.lane} ({formatChainagePlus(row.fromChainageM)} – {formatChainagePlus(row.toChainageM)})
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono text-white">
                                    {formatQty(row.actualAchievedQty)} {row.unit}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono text-emerald-300">
                                    {row.appliedRateInr !== null ? formatInr(row.appliedRateInr) : '—'}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono font-bold text-[#00E599]">
                                    {formatInr(row.amountInr)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Preview Detailed BOQ Statement (when opened via selection) */}
                    {selectionPreview?.detailedBoq && selectedIds.size > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-bold uppercase tracking-wider text-[#00E599]">
                          Preview Excel-Style BOQ Billing Statement
                        </div>
                        <DetailedBoqBillingTable detailedBoq={selectionPreview.detailedBoq} compact />
                      </div>
                    )}

                    {activeExceptions.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                          <AlertTriangle className="w-4 h-4" />
                          <span>Excluded / Exception Entries ({activeExceptions.length})</span>
                        </div>
                        <div className="max-h-40 overflow-y-auto divide-y divide-amber-500/20 text-[11px]">
                          {activeExceptions.map((ex) => (
                            <div
                              key={ex.workEntryId}
                              className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-slate-200"
                            >
                              <span>
                                <span className="font-mono">{ex.workDate}</span> • #{ex.boqSNo}{' '}
                                {ex.activityShortName} ({ex.teamLeadName}) —{' '}
                                {formatQty(ex.actualAchievedQty)} {ex.unit}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 font-mono text-[10px]">
                                {ex.exclusionReason}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeCreateRows.length > 0 && (
                      <div className="flex flex-wrap justify-end gap-3 pt-2">
                        <button
                          type="button"
                          onClick={handleCreateDraft}
                          disabled={actionBusy || selectedIds.size === 0}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          {actionBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-[#00E599]" />
                          )}
                          <span>Save as Draft Statement ({selectedIds.size} entries)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowIeSubmitModal(true)}
                          disabled={actionBusy || selectedIds.size === 0}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00E599] hover:bg-[#00c986] text-[#050B14] text-xs font-black cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-4 h-4" />
                          <span>Upload Consolidated Document &amp; Submit to IE</span>
                        </button>
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          ) : loading ? (
            <div className="py-16 flex items-center justify-center text-slate-400 gap-2 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
              <span>Loading billing statement &amp; BOQ comparison...</span>
            </div>
          ) : statement && detail ? (
            <div className="space-y-5">
              {/* Lifecycle Actions + IE Submission Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0B1726] border border-white/10 print:hidden">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold ${
                      statement.status === 'FINALIZED'
                        ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-500/15 border border-amber-500/40 text-amber-300'
                    }`}
                  >
                    {statement.status}
                  </span>
                  {statement.ieStatus && (
                    <span
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${getIeStatusBadge(
                        statement.ieStatus
                      )}`}
                    >
                      IE: {statement.ieStatus.replace(/_/g, ' ')}
                    </span>
                  )}
                  {detail.ieSubmission && (
                    <span className="text-xs font-mono text-cyan-300">
                      {detail.ieSubmission.submissionReferenceNo}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {detail.ieSubmission && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          documentId: detail.ieSubmission!.documentId,
                          fileName: detail.ieSubmission!.documentFileName,
                          mimeType: detail.ieSubmission!.documentMimeType,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-200 text-xs font-bold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>View IE Doc ({detail.ieSubmission.documentFileName})</span>
                    </button>
                  )}

                  {!detail.ieSubmission && statement.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => setShowIeSubmitModal(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#00E599] hover:bg-[#00c986] text-[#050B14] text-xs font-black cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Submit to IE with Document</span>
                    </button>
                  )}

                  {statement.status === 'DRAFT' && (
                    <>
                      <button
                        type="button"
                        onClick={handleCancelDraft}
                        disabled={actionBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Cancel Draft</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleFinalize}
                        disabled={actionBusy}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        {actionBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Finalize Without IE Doc</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* View Sub-Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewSheetTab('BOQ')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border ${
                      viewSheetTab === 'BOQ'
                        ? 'bg-[#00E599]/15 border-[#00E599]/40 text-[#00E599]'
                        : 'bg-white/5 border-white/10 text-slate-300'
                    }`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel-Style Detailed BOQ Statement (24 Items)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewSheetTab('ENTRIES')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border ${
                      viewSheetTab === 'ENTRIES'
                        ? 'bg-[#00E599]/15 border-[#00E599]/40 text-[#00E599]'
                        : 'bg-white/5 border-white/10 text-slate-300'
                    }`}
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>Work Entry Line Items ({statement.totalEntries})</span>
                  </button>
                </div>

                {detail.detailedBoq.previousBillsComparison.length > 0 && (
                  <div className="text-[11px] font-mono text-slate-400">
                    Prior Finalized Bills Included in Upto Previous:{' '}
                    <span className="text-cyan-300 font-bold">
                      {detail.detailedBoq.previousBillsComparison.map((p) => p.billReferenceNo).join(', ')}
                    </span>
                  </div>
                )}
              </div>

              {viewSheetTab === 'BOQ' ? (
                <div className="space-y-4">
                  <div className="rounded-xl bg-[#0B1726] border border-white/10 p-4 flex flex-wrap justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-mono text-[#00E599] uppercase">
                        {projectInfo?.projectCode || 'BFHL-NH12'} • {projectInfo?.section || 'Baharampore–Farakka Section – NH-12'}
                      </div>
                      <h4 className="text-base font-black text-white mt-0.5">{statement.title}</h4>
                      <div className="text-xs text-slate-400">
                        Bill Ref: {statement.billReferenceNo} • Period: {statement.periodStartDate} to {statement.periodEndDate}
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs">
                      <div className="text-slate-400">This Bill Total</div>
                      <div className="text-lg font-black text-[#00E599]">
                        {formatInr(detail.detailedBoq.financialTotals.thisBillAmountInr)}
                      </div>
                    </div>
                  </div>

                  <DetailedBoqBillingTable
                    detailedBoq={detail.detailedBoq}
                    canEditRemarks={statement.status === 'DRAFT' || !detail.ieSubmission}
                    initialRemarks={statement.boqRemarksByActivity}
                    onSaveRemarks={handleSaveBoqRemarks}
                  />
                </div>
              ) : (
                /* Printable Work Entries Schedule */
                <div className="rounded-2xl bg-white text-slate-900 p-6 sm:p-8 shadow-xl space-y-6 print:shadow-none print:p-0">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-emerald-700 pb-4">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">
                        BFHL Highway Maintenance Billing Statement
                      </div>
                      <h2 className="text-xl font-black text-slate-900 mt-0.5">
                        {statement.title}
                      </h2>
                      <div className="text-xs text-slate-600 mt-1">
                        {projectInfo?.name || 'BFHL Highway Maintenance Project'} •{' '}
                        {projectInfo?.section || 'Baharampore–Farakka Section – NH-12'} •{' '}
                        {projectInfo?.state || 'West Bengal'} (Ch. 191+700 to Ch. 292+300)
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs space-y-1">
                      <div className="text-sm font-black text-slate-900">
                        {statement.billReferenceNo}
                      </div>
                      <div className="text-slate-600">
                        Period: {statement.periodStartDate} to {statement.periodEndDate}
                      </div>
                      <div className="font-bold text-emerald-700">Status: {statement.status}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {statement.unitTotals.map((ut) => (
                      <div
                        key={ut.unit}
                        className="p-3 rounded-lg bg-emerald-50 border border-emerald-200"
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                          <span>{ut.unit}</span>
                          <span>{ut.entryCount} entries</span>
                        </div>
                        <div className="text-sm font-mono font-bold text-slate-800 mt-1">
                          Qty: {formatQty(ut.quantity)} {ut.unit}
                        </div>
                        <div className="text-base font-mono font-black text-emerald-800 mt-0.5">
                          {formatInr(ut.amountInr)}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-emerald-900 text-white text-[10px] uppercase">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">BOQ</th>
                          <th className="px-3 py-2">Activity</th>
                          <th className="px-3 py-2">Team Lead</th>
                          <th className="px-3 py-2">Location</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-right">Rate</th>
                          <th className="px-3 py-2 text-right">Amount (₹)</th>
                          {statement.status === 'DRAFT' && (
                            <th className="px-3 py-2 text-right print:hidden">Action</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {statement.lineItems.map((li, idx) => (
                          <tr key={li.workBillingRecordId} className="even:bg-slate-50">
                            <td className="px-3 py-2 font-mono text-slate-500">{idx + 1}</td>
                            <td className="px-3 py-2 font-mono">{li.workDate}</td>
                            <td className="px-3 py-2 font-mono font-semibold">#{li.boqSNo}</td>
                            <td className="px-3 py-2 font-semibold text-slate-900">
                              {li.activityShortName}
                            </td>
                            <td className="px-3 py-2 text-slate-700">{li.teamLeadName}</td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                              {li.side} • {li.lane} ({formatChainagePlus(li.fromChainageM)} –{' '}
                              {formatChainagePlus(li.toChainageM)})
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {formatQty(li.quantity)} {li.unit}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{formatInr(li.rateInr)}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                              {formatInr(li.amountInr)}
                            </td>
                            {statement.status === 'DRAFT' && (
                              <td className="px-3 py-2 text-right print:hidden">
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => handleRemoveEntryFromDraft(li.workEntryId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-[10px]"
                                  title="Remove this entry from Draft Statement"
                                >
                                  <MinusCircle className="w-3 h-3" />
                                  <span>Remove</span>
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-emerald-50 border-t-2 border-emerald-700 font-bold">
                        <tr>
                          <td
                            colSpan={statement.status === 'DRAFT' ? 9 : 8}
                            className="px-3 py-2.5 text-right text-slate-800"
                          >
                            Total Statement Work Value (INR):
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-base font-black text-emerald-900">
                            {formatInr(statement.totalAmountInr)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {showIeSubmitModal && (
        <IeDocumentUploadSubmitModal
          statementId={mode === 'VIEW' && statement ? statement._id : null}
          workEntryIds={mode === 'CREATE' ? Array.from(selectedIds) : undefined}
          billReferenceNo={mode === 'VIEW' ? statement?.billReferenceNo : undefined}
          defaultTitle={
            mode === 'VIEW' && statement ? statement.title : title.trim() || undefined
          }
          entryCount={mode === 'VIEW' && statement ? statement.totalEntries : selectedIds.size}
          dateRangeLabel={
            mode === 'VIEW' && statement
              ? `${statement.periodStartDate} to ${statement.periodEndDate}`
              : `${periodStartDate} to ${periodEndDate}`
          }
          unitTotals={
            mode === 'VIEW' && statement
              ? statement.unitTotals
              : (['Sqmt', 'Cum', 'MT'] as const)
                  .map((u) => {
                    const matching = activeCreateRows.filter(
                      (e) => selectedIds.has(e.workEntryId) && e.unit === u
                    );
                    return {
                      unit: u,
                      quantity: matching.reduce((s, e) => s + e.actualAchievedQty, 0),
                      amountInr: matching.reduce((s, e) => s + e.amountInr, 0),
                      entryCount: matching.length,
                    };
                  })
                  .filter((u) => u.entryCount > 0)
          }
          totalAmountInr={
            mode === 'VIEW' && statement
              ? statement.totalAmountInr
              : activeCreateRows
                  .filter((e) => selectedIds.has(e.workEntryId))
                  .reduce((s, e) => s + e.amountInr, 0)
          }
          submissionMode={mode === 'VIEW' ? 'FROM_STATEMENT' : selectedIds.size === 1 ? 'INDIVIDUAL' : 'BULK'}
          onClose={() => setShowIeSubmitModal(false)}
          onSubmitted={(result) => {
            setShowIeSubmitModal(false);
            onChanged();
            onOpenStatement(result.statement._id);
          }}
        />
      )}

      {previewDoc && (
        <IeDocumentPreviewModal
          documentId={previewDoc.documentId}
          fileName={previewDoc.fileName}
          mimeType={previewDoc.mimeType}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
};
