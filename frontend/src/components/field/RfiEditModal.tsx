import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { BfhlActivity, BfhlProject, RfiRecord } from '../../types/bfhl';
import { formatChainagePlus } from '../../utils/formatters';
import {
  COMPARISON_STATUS_META,
  evaluateRfiAgainstWorkEntry,
} from '../../utils/rfiComparison';
import {
  metresToCanonicalInput,
  parseChainageInputToMetres,
} from '../../utils/workEntryCalculations';
import {
  X,
  Save,
  History,
  AlertTriangle,
  AlertCircle,
  Loader2,
  FileText,
  ArrowRight,
} from 'lucide-react';

interface RfiEditModalProps {
  isOpen: boolean;
  rfi: RfiRecord | null;
  project: BfhlProject | null;
  activities: BfhlActivity[];
  onClose: () => void;
  onUpdated: (updated: RfiRecord) => void;
  onContinueToWorkEntry: (rfi: RfiRecord) => void;
}

export const RfiEditModal: React.FC<RfiEditModalProps> = ({
  isOpen,
  rfi,
  project,
  activities,
  onClose,
  onUpdated,
  onContinueToWorkEntry,
}) => {
  const { apiFetch } = useAuth();
  const [fullRfi, setFullRfi] = useState<RfiRecord | null>(null);

  const [rfiNumber, setRfiNumber] = useState('');
  const [submissionDate, setSubmissionDate] = useState('');
  const [inspectionDate, setInspectionDate] = useState('');
  const [requestForInspection, setRequestForInspection] = useState('');
  const [activityId, setActivityId] = useState('');
  const [descriptionOfWorks, setDescriptionOfWorks] = useState('');
  const [fromChainageInput, setFromChainageInput] = useState('');
  const [toChainageInput, setToChainageInput] = useState('');
  const [side, setSide] = useState<'LHS' | 'RHS' | 'BOTH' | ''>('');
  const [editReason, setEditReason] = useState('');
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [confirmMismatch, setConfirmMismatch] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !rfi) {
      setFullRfi(null);
      setErrorMsg(null);
      setEditReason('');
      setConfirmDuplicate(false);
      return;
    }

    setFullRfi(rfi);
    setRfiNumber(rfi.rfiNumber || '');
    setSubmissionDate(rfi.submissionDate || '');
    setInspectionDate(rfi.inspectionDate || '');
    setRequestForInspection(rfi.requestForInspection || '');
    setActivityId(rfi.activityId || '');
    setDescriptionOfWorks(rfi.descriptionOfWorks || '');
    setFromChainageInput(
      rfi.fromChainageM != null ? metresToCanonicalInput(rfi.fromChainageM) : ''
    );
    setToChainageInput(
      rfi.toChainageM != null ? metresToCanonicalInput(rfi.toChainageM) : ''
    );
    setSide(rfi.side || '');
    setEditReason('');
    setConfirmDuplicate(false);
    setConfirmMismatch(false);
    setErrorMsg(null);

    apiFetch(`/api/rfis/${rfi._id}`)
      .then((res) => {
        if (res?.data) setFullRfi(res.data);
      })
      .catch(() => {});
  }, [isOpen, rfi, apiFetch]);

  if (!isOpen || !rfi) return null;

  const currentRfi = fullRfi || rfi;
  const parsedFromM = fromChainageInput.trim()
    ? parseChainageInputToMetres(fromChainageInput.trim())
    : null;
  const parsedToM = toChainageInput.trim()
    ? parseChainageInputToMetres(toChainageInput.trim())
    : null;

  const corridorStart = project?.corridor.startChainageM ?? 191700;
  const corridorEnd = project?.corridor.endChainageM ?? 292300;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!rfiNumber.trim()) {
      setErrorMsg('RFI Number is required.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(submissionDate.trim())) {
      setErrorMsg('Submission Date must be in YYYY-MM-DD format.');
      return;
    }
    if (!requestForInspection.trim()) {
      setErrorMsg('Request for Inspection of Works is required.');
      return;
    }
    if (fromChainageInput.trim() && parsedFromM === null) {
      setErrorMsg('Invalid From Chainage format.');
      return;
    }
    if (toChainageInput.trim() && parsedToM === null) {
      setErrorMsg('Invalid To Chainage format.');
      return;
    }
    if (
      parsedFromM !== null &&
      (parsedFromM < corridorStart || parsedFromM > corridorEnd)
    ) {
      setErrorMsg(
        `From Chainage must stay within corridor (${formatChainagePlus(
          corridorStart
        )} – ${formatChainagePlus(corridorEnd)}).`
      );
      return;
    }
    if (
      parsedToM !== null &&
      (parsedToM < corridorStart || parsedToM > corridorEnd)
    ) {
      setErrorMsg(
        `To Chainage must stay within corridor (${formatChainagePlus(
          corridorStart
        )} – ${formatChainagePlus(corridorEnd)}).`
      );
      return;
    }
    if (editReason.trim().length < 3) {
      setErrorMsg('Please enter an edit reason (minimum 3 characters) for audit history.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await apiFetch(`/api/rfis/${currentRfi._id}`, {
        method: 'PUT',
        body: JSON.stringify({
          rfiNumber: rfiNumber.trim(),
          submissionDate: submissionDate.trim(),
          inspectionDate: inspectionDate.trim() || null,
          requestForInspection: requestForInspection.trim(),
          activityId: activityId || null,
          descriptionOfWorks: descriptionOfWorks.trim(),
          fromChainageM: parsedFromM,
          toChainageM: parsedToM,
          side: side || null,
          editReason: editReason.trim(),
          confirmDuplicate,
          confirmMismatch,
        }),
      });
      const updated: RfiRecord = res.data;
      onUpdated(updated);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update RFI.');
    } finally {
      setIsSaving(false);
    }
  };

  const mainActivities = activities.filter((a) => a.activityType === 'Main');
  const miscActivities = activities.filter((a) => a.activityType === 'Miscellaneous');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-sm">
      <div className="relative w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[92vh] bg-[#0A101D] border-0 sm:border sm:border-white/15 rounded-none sm:rounded-2xl shadow-2xl flex flex-col text-white overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#060D17] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2 truncate">
              <FileText className="w-4 h-4 text-[#00E599] shrink-0" />
              <span className="truncate">RFI Details &amp; Edit: {currentRfi.rfiNumber}</span>
            </h3>
            <p className="text-[11px] text-slate-400 truncate">
              Status: {currentRfi.status} • Linked Daily Entries:{' '}
              {currentRfi.linkedWorkEntryIds?.length || 0}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onContinueToWorkEntry(currentRfi);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#00E599]/15 hover:bg-[#00E599]/25 border border-[#00E599]/40 text-[#00E599] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Continue Work Entry</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1">{errorMsg}</div>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  RFI / WBS Reference *
                </label>
                <input
                  type="text"
                  value={rfiNumber}
                  onChange={(e) => setRfiNumber(e.target.value)}
                  required
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm font-mono text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Submission Date *
                </label>
                <input
                  type="date"
                  value={submissionDate}
                  onChange={(e) => setSubmissionDate(e.target.value)}
                  required
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Inspection Date (Optional)
                </label>
                <input
                  type="date"
                  value={inspectionDate}
                  onChange={(e) => setInspectionDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Request for Inspection of Works *
                </label>
                <input
                  type="text"
                  value={requestForInspection}
                  onChange={(e) => setRequestForInspection(e.target.value)}
                  required
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Matched BFHL BOQ Activity
                </label>
                <select
                  value={activityId}
                  onChange={(e) => setActivityId(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                >
                  <option value="">-- Not Linked --</option>
                  <optgroup label="Main Activities">
                    {mainActivities.map((a) => (
                      <option key={a._id} value={a._id}>
                        #{a.boqSNo} — {a.shortName} ({a.unit})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Miscellaneous Activities">
                    {miscActivities.map((a) => (
                      <option key={a._id} value={a._id}>
                        #{a.boqSNo} — {a.shortName} ({a.unit})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Description of Works
              </label>
              <textarea
                rows={2}
                value={descriptionOfWorks}
                onChange={(e) => setDescriptionOfWorks(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  From Chainage
                </label>
                <input
                  type="text"
                  value={fromChainageInput}
                  onChange={(e) => setFromChainageInput(e.target.value)}
                  placeholder="192+000"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm font-mono text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  To Chainage
                </label>
                <input
                  type="text"
                  value={toChainageInput}
                  onChange={(e) => setToChainageInput(e.target.value)}
                  placeholder="192+800"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm font-mono text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Side
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['LHS', 'RHS', 'BOTH'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSide(side === s ? '' : s)}
                      className={`min-h-[40px] rounded-xl text-xs font-bold border cursor-pointer ${
                        side === s
                          ? 'bg-[#00E599] text-black border-[#00E599]'
                          : 'bg-[#141C2B] text-slate-300 border-white/15'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {errorMsg?.toLowerCase().includes('already exists') && (
              <label className="flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmDuplicate}
                  onChange={(e) => setConfirmDuplicate(e.target.checked)}
                />
                <span>Confirm saving with duplicate RFI number</span>
              </label>
            )}

            {currentRfi.comparisonSummary?.comparedWorkEntrySnapshot && (() => {
              const snap = currentRfi.comparisonSummary!.comparedWorkEntrySnapshot!;
              const comp = evaluateRfiAgainstWorkEntry({
                rfiFromChainageM: parsedFromM,
                rfiToChainageM: parsedToM,
                rfiSide: side,
                rfiActivityId: activityId,
                targetWorkEntry: {
                  _id: snap.workEntryId,
                  activityId: snap.activityId,
                  activityShortName: snap.activityShortName,
                  boqSNo: snap.boqSNo,
                  fromChainageM: snap.fromChainageM,
                  toChainageM: snap.toChainageM,
                  side: snap.side,
                },
                activities,
              });
              return (
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-200">
                      Linked Submission Comparison ({snap.workDate} • Ch. {snap.fromChainageText}→{snap.toChainageText} • {snap.side})
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${COMPARISON_STATUS_META[comp.status].badgeClass}`}>
                      {comp.statusLabel}
                    </span>
                  </div>
                  {comp.requiresConfirmation && (
                    <label className="flex items-center gap-2 text-[11px] text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmMismatch}
                        onChange={(e) => setConfirmMismatch(e.target.checked)}
                      />
                      <span>Confirm keeping mismatch with linked Daily Progress Submission</span>
                    </label>
                  )}
                </div>
              );
            })()}

            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2">
              <label className="block text-xs font-bold text-amber-300">
                Reason for RFI Edit / Correction *
              </label>
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g. Corrected chainage typo from Page-1 scan"
                required
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#0A101D] text-sm text-white border border-white/15 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 rounded-xl bg-[#00E599] hover:bg-[#00F5A3] disabled:opacity-60 text-black font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save RFI Changes</span>
              </button>
            </div>
          </form>

          {/* OCR Extraction Summary + Audit Trail */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-white/10">
            <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-xs space-y-1.5">
              <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Page-1 Extraction Record</span>
              </div>
              <div className="text-slate-300 font-mono text-[11px]">
                Method: {currentRfi.ocrMetadata?.extractionMethod} • Confidence:{' '}
                {currentRfi.ocrMetadata?.overallConfidence}%
              </div>
              <div className="text-slate-400 text-[11px]">
                Original File: {currentRfi.originalDocument.originalFileName} (
                {currentRfi.originalDocument.pageCount}{' '}
                {currentRfi.originalDocument.pageCount === 1 ? 'page' : 'pages'}, Page 1 extracted)
              </div>
              {currentRfi.ocrMetadata?.extractedFieldsSnapshot && (
                <div className="text-[11px] text-slate-300">
                  OCR Snapshot RFI:{' '}
                  <span className="font-mono text-white">
                    {String((currentRfi.ocrMetadata.extractedFieldsSnapshot as any)?.rfiNumber || '—')}
                  </span>
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-xs space-y-2 max-h-56 overflow-y-auto">
              <div className="font-bold text-slate-200 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-[#00E599]" />
                <span>Audit Trail ({currentRfi.auditHistory?.length || 0})</span>
              </div>
              {(currentRfi.auditHistory || []).map((a, idx) => (
                <div key={idx} className="p-2 rounded-lg bg-black/40 border border-white/5 text-[11px] space-y-0.5">
                  <div className="flex justify-between gap-2 text-slate-200">
                    <span className="font-bold text-[#00E599]">{a.action}</span>
                    <span className="font-mono text-slate-400">
                      {new Date(a.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-slate-300">By: {a.editedByName}</div>
                  {a.changesSummary && <div className="text-slate-300">{a.changesSummary}</div>}
                  {a.reason && <div className="text-amber-300">Note: {a.reason}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
