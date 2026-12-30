import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  DprParsedPreviewRow,
  DprUploadPreviewResult,
  ExcelImportBatchItem,
} from '../../types/bfhl';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';

interface ExcelDprImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportCompleted: () => void;
}

const formatInr = (val: number | null | undefined) => {
  if (val === null || val === undefined) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(val);
};

export const ExcelDprImportModal: React.FC<ExcelDprImportModalProps> = ({
  isOpen,
  onClose,
  onImportCompleted,
}) => {
  const { apiFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<'UPLOAD' | 'HISTORY'>('UPLOAD');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<DprUploadPreviewResult | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [approvedChangedRows, setApprovedChangedRows] = useState<number[]>([]);
  const [crossSourceAction, setCrossSourceAction] = useState<'SKIP' | 'IMPORT_AND_FLAG'>('SKIP');
  const [applySchedule, setApplySchedule] = useState(true);
  const [notes, setNotes] = useState('');
  const [rowFilter, setRowFilter] = useState<string>('ALL');

  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [history, setHistory] = useState<ExcelImportBatchItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await apiFetch('/api/admin/dpr-import/history');
      setHistory(res.data?.batches || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Excel import history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (isOpen && activeTab === 'HISTORY') {
      loadHistory();
    }
  }, [isOpen, activeTab, loadHistory]);

  if (!isOpen) return null;

  const runPreview = async (file: File, nextOverrides: Record<string, string>) => {
    setIsPreviewing(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (Object.keys(nextOverrides).length > 0) {
        fd.append('activityOverrides', JSON.stringify(nextOverrides));
      }
      const res = await apiFetch('/api/admin/dpr-import/preview', {
        method: 'POST',
        body: fd,
      });
      const data = res.data as DprUploadPreviewResult;
      setPreview(data);
      // Pre-select changed rows only if user hasn't reviewed yet? Keep default unchecked so Admin explicitly approves changes!
      setApprovedChangedRows([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse DPR workbook.');
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    setSelectedFile(file);
    setOverrides({});
    setPreview(null);
    runPreview(file, {});
  };

  const handleConfirmImport = async () => {
    if (!selectedFile || !preview) return;
    setIsImporting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      if (Object.keys(overrides).length > 0) {
        fd.append('activityOverrides', JSON.stringify(overrides));
      }
      fd.append('approvedChangedRowNumbers', JSON.stringify(approvedChangedRows));
      fd.append('crossSourceAction', crossSourceAction);
      fd.append('applyScheduleIfDetected', String(applySchedule));
      if (notes.trim()) fd.append('notes', notes.trim());

      const res = await apiFetch('/api/admin/dpr-import/confirm', {
        method: 'POST',
        body: fd,
      });
      const b = res.data?.batch as ExcelImportBatchItem;
      setSuccessMsg(
        `Batch ${b.batchCode} saved: ${b.importedCount} new entry(ies), ${b.updatedCount} updated, ${b.skippedDuplicateCount} unchanged duplicates skipped.`
      );
      onImportCompleted();
      await runPreview(selectedFile, overrides);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm DPR import.');
    } finally {
      setIsImporting(false);
    }
  };

  const downloadErrorCsv = () => {
    if (!preview?.errorCsvContent) return;
    const blob = new Blob([preview.errorCsvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BFHL_DPR_Import_Issues_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const categoryBadge = (row: DprParsedPreviewRow) => {
    switch (row.category) {
      case 'VALID_NEW':
        return (
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[#00E599] text-[10px] font-mono font-bold">
            NEW VALID
          </span>
        );
      case 'UNCHANGED_DUPLICATE':
        return (
          <span className="px-2 py-0.5 rounded bg-slate-500/15 border border-slate-500/30 text-slate-300 text-[10px] font-mono font-bold">
            DUPLICATE (SKIP)
          </span>
        );
      case 'CHANGED_ROW':
        return (
          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
            MODIFIED ROW
          </span>
        );
      case 'CROSS_SOURCE_CONFLICT':
        return (
          <span className="px-2 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-300 text-[10px] font-mono font-bold">
            TEAM LEAD OVERLAP
          </span>
        );
      case 'UNMAPPED_ACTIVITY':
        return (
          <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/40 text-purple-300 text-[10px] font-mono font-bold">
            NEEDS BOQ MAPPING
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px] font-mono font-bold">
            INVALID
          </span>
        );
    }
  };

  const visibleRows =
    preview?.rows.filter((r) => rowFilter === 'ALL' || r.category === rowFilter) || [];

  const actionableCount =
    (preview?.summary.validNewCount || 0) +
    approvedChangedRows.length +
    (crossSourceAction === 'IMPORT_AND_FLAG' ? preview?.summary.crossSourceConflictCount || 0 : 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5">
      <div className="w-full max-w-6xl h-[100dvh] sm:h-auto sm:max-h-[92vh] rounded-none sm:rounded-2xl bg-[#070E18] border-0 sm:border sm:border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-[#040912] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-[#00E599]/40 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-[#00E599]" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-white">
                DPR Excel Workbook Upload &amp; Unified Sync (BFHL-NH12)
              </h3>
              <p className="text-[11px] text-slate-400">
                Validates DPR sheet &amp; Activity List, detects duplicates/conflicts, and updates all dashboards without fake photos or overwriting billing history.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-[#070E18] border border-white/10 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab('UPLOAD')}
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'UPLOAD'
                    ? 'bg-[#00E599]/15 text-[#00E599] border border-[#00E599]/40'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Upload &amp; Preview
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('HISTORY')}
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'HISTORY'
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Import History
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Close DPR Import Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-[#00E599]/40 text-xs text-[#00E599] flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeTab === 'UPLOAD' ? (
            <>
              {/* File Drop / Pick Row */}
              <div className="p-4 rounded-2xl bg-[#040912] border border-dashed border-cyan-500/35 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-white block">
                    Select DPR Excel Workbook (.xlsx / .xls)
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Supports BFHL DPR format (S.No., Date, Activity, UOM, Chainage From/To, Side, Length, Avg Width, Thickness, Qty, Remarks) &amp; optional Activity List / BOQ Master sheets.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={handleFileChange}
                    className="block text-xs text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#00E599] file:text-[#041410] hover:file:bg-[#00d18b] file:cursor-pointer"
                  />
                  {selectedFile && preview && (
                    <button
                      type="button"
                      onClick={() => runPreview(selectedFile, overrides)}
                      disabled={isPreviewing}
                      className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isPreviewing ? 'animate-spin' : ''}`} />
                      Re-Validate
                    </button>
                  )}
                </div>
              </div>

              {isPreviewing && (
                <div className="py-10 flex items-center justify-center gap-2 text-xs font-mono text-slate-300">
                  <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
                  <span>Parsing workbook, verifying BOQ mappings &amp; checking duplicates...</span>
                </div>
              )}

              {preview && !isPreviewing && (
                <>
                  {preview.alreadyImportedIdenticalFile && preview.previousBatchWithSameHash && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Identical workbook hash already imported in batch{' '}
                        <strong>{preview.previousBatchWithSameHash.batchCode}</strong> on{' '}
                        {new Date(preview.previousBatchWithSameHash.uploadedAt).toLocaleString()} by{' '}
                        {preview.previousBatchWithSameHash.uploadedByName}. Matching rows are flagged as Unchanged Duplicates.
                      </span>
                    </div>
                  )}

                  {/* Preview Summary KPI Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#040912] border border-emerald-500/30">
                      <div className="text-[10px] font-mono text-slate-400">NEW VALID ROWS</div>
                      <div className="text-xl font-black text-[#00E599] font-mono">
                        {preview.summary.validNewCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#040912] border border-white/10">
                      <div className="text-[10px] font-mono text-slate-400">DUPLICATES (SKIP)</div>
                      <div className="text-xl font-black text-slate-300 font-mono">
                        {preview.summary.unchangedDuplicateCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#040912] border border-amber-500/30">
                      <div className="text-[10px] font-mono text-slate-400">MODIFIED ROWS</div>
                      <div className="text-xl font-black text-amber-300 font-mono">
                        {preview.summary.changedRowCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#040912] border border-orange-500/30">
                      <div className="text-[10px] font-mono text-slate-400">TEAM LEAD OVERLAP</div>
                      <div className="text-xl font-black text-orange-300 font-mono">
                        {preview.summary.crossSourceConflictCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#040912] border border-purple-500/30">
                      <div className="text-[10px] font-mono text-slate-400">UNMAPPED</div>
                      <div className="text-xl font-black text-purple-300 font-mono">
                        {preview.summary.unmappedActivityCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#040912] border border-rose-500/30">
                      <div className="text-[10px] font-mono text-slate-400">INVALID ERRORS</div>
                      <div className="text-xl font-black text-rose-300 font-mono">
                        {preview.summary.invalidRowCount}
                      </div>
                    </div>
                  </div>

                  {/* Unit-Separated Totals + Schedule Detection */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#040912] border border-white/10 space-y-2 text-xs">
                      <div className="font-bold text-white flex items-center justify-between">
                        <span>Workbook Totals (Units Kept Separate)</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {preview.summary.dateRangeStart || '—'} → {preview.summary.dateRangeEnd || '—'} •{' '}
                          {preview.summary.skippedBlankRows} blank rows skipped
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 font-mono text-[11px]">
                        <div className="p-2 rounded bg-[#070E18] border border-white/10">
                          <span className="text-slate-400 block text-[9px]">Sqmt</span>
                          <strong className="text-[#00E599]">
                            {preview.summary.unitTotalsAllValidInFile.Sqmt.toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-2 rounded bg-[#070E18] border border-white/10">
                          <span className="text-slate-400 block text-[9px]">Cum</span>
                          <strong className="text-cyan-300">
                            {preview.summary.unitTotalsAllValidInFile.Cum.toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-2 rounded bg-[#070E18] border border-white/10">
                          <span className="text-slate-400 block text-[9px]">MT</span>
                          <strong className="text-amber-300">
                            {preview.summary.unitTotalsAllValidInFile.MT.toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-2 rounded bg-[#070E18] border border-white/10">
                          <span className="text-slate-400 block text-[9px]">Est. BOQ Value</span>
                          <strong className="text-white">
                            {formatInr(preview.summary.estimatedBoqValueAllValidInFileInr)}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#040912] border border-white/10 space-y-2 text-xs">
                      <div className="font-bold text-white">Import Controls &amp; Conflict Policy</div>
                      <div className="flex flex-wrap items-center gap-4">
                        {preview.detectedSchedule.startDate && preview.detectedSchedule.targetCompletionDate && (
                          <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={applySchedule}
                              onChange={(e) => setApplySchedule(e.target.checked)}
                              className="accent-[#00E599]"
                            />
                            <span>
                              Sync Project Schedule ({preview.detectedSchedule.startDate} →{' '}
                              {preview.detectedSchedule.targetCompletionDate})
                            </span>
                          </label>
                        )}

                        {preview.summary.crossSourceConflictCount > 0 && (
                          <div className="flex items-center gap-2">
                            <span className="text-orange-300 font-semibold">Team Lead Overlap:</span>
                            <select
                              value={crossSourceAction}
                              onChange={(e) =>
                                setCrossSourceAction(e.target.value as 'SKIP' | 'IMPORT_AND_FLAG')
                              }
                              className="px-2 py-1 rounded bg-[#070E18] border border-orange-500/40 text-xs text-white"
                            >
                              <option value="SKIP">Skip Overlapping Excel Rows</option>
                              <option value="IMPORT_AND_FLAG">Import &amp; Flag For Reconciliation</option>
                            </select>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Optional batch note / DPR reference..."
                          className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-[#070E18] border border-white/15 text-xs text-white focus:border-[#00E599] focus:outline-none"
                        />
                        {preview.rows.some((r) => r.errors.length > 0 || r.warnings.length > 0) && (
                          <button
                            type="button"
                            onClick={downloadErrorCsv}
                            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-amber-300" />
                            Download Issues CSV
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row Filter Chips */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {[
                      { k: 'ALL', l: `All (${preview.rows.length})` },
                      { k: 'VALID_NEW', l: `New Valid (${preview.summary.validNewCount})` },
                      { k: 'CHANGED_ROW', l: `Modified (${preview.summary.changedRowCount})` },
                      { k: 'UNCHANGED_DUPLICATE', l: `Duplicates (${preview.summary.unchangedDuplicateCount})` },
                      { k: 'CROSS_SOURCE_CONFLICT', l: `Overlaps (${preview.summary.crossSourceConflictCount})` },
                      { k: 'UNMAPPED_ACTIVITY', l: `Unmapped (${preview.summary.unmappedActivityCount})` },
                      { k: 'INVALID_ROW', l: `Invalid (${preview.summary.invalidRowCount})` },
                    ].map((f) => (
                      <button
                        key={f.k}
                        type="button"
                        onClick={() => setRowFilter(f.k)}
                        className={`px-2.5 py-1 rounded-lg font-mono font-bold border cursor-pointer ${
                          rowFilter === f.k
                            ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                            : 'bg-[#040912] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {f.l}
                      </button>
                    ))}
                  </div>

                  {/* Preview Table */}
                  <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#040912]">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-[#070E18] border-b border-white/10 font-mono uppercase text-[10px] text-slate-400">
                          <th className="py-2 px-2.5">Row</th>
                          <th className="py-2 px-2.5">Status</th>
                          <th className="py-2 px-2.5">Date</th>
                          <th className="py-2 px-2.5 min-w-[210px]">DPR Activity → BFHL BOQ</th>
                          <th className="py-2 px-2.5">Side</th>
                          <th className="py-2 px-2.5">Chainage (m)</th>
                          <th className="py-2 px-2.5 text-right">L × W × T(mm)</th>
                          <th className="py-2 px-2.5 text-right">Qty</th>
                          <th className="py-2 px-2.5 min-w-[200px]">Validation / Diff / Mapping</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {visibleRows.map((row) => (
                          <tr key={`${row.rowNumber}-${row.businessKey}`} className="hover:bg-white/[0.02]">
                            <td className="py-2 px-2.5 font-mono text-slate-400">#{row.rowNumber}</td>
                            <td className="py-2 px-2.5 whitespace-nowrap">
                              <div className="flex flex-col gap-1">
                                {categoryBadge(row)}
                                {row.category === 'CHANGED_ROW' && (
                                  <label className="inline-flex items-center gap-1 text-[10px] text-amber-200 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={approvedChangedRows.includes(row.rowNumber)}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setApprovedChangedRows((prev) => [...prev, row.rowNumber]);
                                        } else {
                                          setApprovedChangedRows((prev) =>
                                            prev.filter((n) => n !== row.rowNumber)
                                          );
                                        }
                                      }}
                                      className="accent-amber-400"
                                    />
                                    <span>Approve Update</span>
                                  </label>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-2.5 font-mono text-white whitespace-nowrap">
                              {row.workDate || '—'}
                            </td>
                            <td className="py-2 px-2.5">
                              <div className="font-semibold text-white">{row.dprActivityLabel || '—'}</div>
                              {row.mappedActivity ? (
                                <div className="text-[10px] font-mono text-[#00E599]">
                                  BOQ {row.mappedActivity.boqSNo} • {row.mappedActivity.shortName}
                                </div>
                              ) : (
                                <select
                                  value={overrides[`row:${row.rowNumber}`] || ''}
                                  onChange={(e) => {
                                    const next = {
                                      ...overrides,
                                      [`row:${row.rowNumber}`]: e.target.value,
                                    };
                                    setOverrides(next);
                                  }}
                                  className="mt-1 w-full px-2 py-1 rounded bg-[#070E18] border border-purple-500/40 text-[10px] text-white"
                                >
                                  <option value="">-- Select BOQ Item (Re-Validate) --</option>
                                  {(row.ambiguousCandidates?.length
                                    ? row.ambiguousCandidates
                                    : preview.availableBoqActivities
                                  ).map((cand) => (
                                    <option key={cand.code} value={cand.code}>
                                      [{cand.boqSNo}] {cand.shortName} ({cand.unit})
                                    </option>
                                  ))}
                                </select>
                              )}
                            </td>
                            <td className="py-2 px-2.5 font-mono text-white">{row.side || '—'}</td>
                            <td className="py-2 px-2.5 font-mono text-cyan-200 whitespace-nowrap">
                              {row.fromChainageText} → {row.toChainageText}
                            </td>
                            <td className="py-2 px-2.5 font-mono text-right text-slate-300 whitespace-nowrap">
                              {row.lengthM ?? '—'}m × {row.avgWidthM ?? '—'}m
                              {row.thicknessMm ? ` × ${row.thicknessMm}mm` : ''}
                            </td>
                            <td className="py-2 px-2.5 font-mono text-right font-bold text-[#00E599] whitespace-nowrap">
                              {row.qty ?? '—'} {row.mappedActivity?.unit || row.uomRaw}
                            </td>
                            <td className="py-2 px-2.5 space-y-1">
                              {row.errors.map((err, i) => (
                                <div key={i} className="text-[10px] text-rose-300">
                                  ✕ {err}
                                </div>
                              ))}
                              {row.warnings.map((w, i) => (
                                <div key={i} className="text-[10px] text-amber-300">
                                  ⚠ {w}
                                </div>
                              ))}
                              {row.diffs?.map((d, i) => (
                                <div key={i} className="text-[10px] font-mono text-cyan-200">
                                  Δ {d.label}: {String(d.previousValue)} → {String(d.newValue)}
                                </div>
                              ))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          ) : (
            /* Import History Tab */
            <div className="space-y-3">
              {historyLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs font-mono text-slate-300">
                  <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
                  <span>Loading DPR Excel import batches...</span>
                </div>
              ) : history.length === 0 ? (
                <div className="p-8 text-center rounded-xl bg-[#040912] border border-white/10 text-xs font-mono text-slate-400">
                  No DPR Excel batches have been imported into BFHL yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {history.map((b) => (
                    <div
                      key={b._id}
                      className="p-4 rounded-xl bg-[#040912] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 font-mono font-bold text-cyan-200">
                            {b.batchCode}
                          </span>
                          <strong className="text-white">{b.fileName}</strong>
                          <span className="text-[10px] font-mono text-slate-400">
                            {new Date(b.uploadedAt).toLocaleString()} • by {b.uploadedByName}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-300">
                          Dates: {b.dateRangeStart || '—'} → {b.dateRangeEnd || '—'} • Imported:{' '}
                          <strong className="text-[#00E599]">{b.importedCount}</strong> • Updated:{' '}
                          <strong className="text-amber-300">{b.updatedCount}</strong> • Skipped Dup:{' '}
                          {b.skippedDuplicateCount} • Errors: {b.invalidCount + b.unmappedCount}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="px-2 py-1 rounded bg-white/5 border border-white/10 text-[#00E599]">
                          {b.unitTotals.Sqmt.toLocaleString('en-IN')} Sqmt
                        </span>
                        <span className="px-2 py-1 rounded bg-white/5 border border-white/10 text-cyan-300">
                          {b.unitTotals.Cum.toLocaleString('en-IN')} Cum
                        </span>
                        <span className="px-2 py-1 rounded bg-white/5 border border-white/10 text-amber-300">
                          {b.unitTotals.MT.toLocaleString('en-IN')} MT
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {activeTab === 'UPLOAD' && (
          <div className="px-5 py-3.5 bg-[#040912] border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              {preview ? (
                <>
                  Ready to commit <strong className="text-[#00E599]">{actionableCount}</strong> row(s)
                  into unified BFHL records.
                </>
              ) : (
                'Choose an Excel file to inspect preview before committing.'
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={!selectedFile || !preview || isImporting || actionableCount === 0}
                className="px-5 py-2 rounded-xl bg-[#00E599] hover:bg-[#00d18b] disabled:opacity-40 text-[#041410] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Importing DPR Rows...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirm &amp; Import ({actionableCount})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
