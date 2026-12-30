import React, { useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { BfhlActivity, RfiRecord } from '../../../types/bfhl';
import { metresToCanonicalInput, parseChainageInputToMetres } from '../../../utils/workEntryCalculations';
import { formatChainagePlus } from '../../../utils/formatters';
import {
  AlertCircle,
  AlertTriangle,
  FileText,
  Loader2,
  Save,
  X,
} from 'lucide-react';

interface AdminRfiEditModalProps {
  isOpen: boolean;
  rfi: RfiRecord | null;
  activities: BfhlActivity[];
  onClose: () => void;
  onUpdated: (updated: RfiRecord) => void;
}

export const AdminRfiEditModal: React.FC<AdminRfiEditModalProps> = ({
  isOpen,
  rfi,
  activities,
  onClose,
  onUpdated,
}) => {
  const { apiFetch } = useAuth();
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
  const [confirmMismatch, setConfirmMismatch] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dupWarning, setDupWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !rfi) {
      setErrorMsg(null);
      setDupWarning(null);
      setEditReason('');
      setConfirmMismatch(false);
      return;
    }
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
    setConfirmMismatch(false);
    setErrorMsg(null);
    setDupWarning(null);
  }, [isOpen, rfi]);

  useEffect(() => {
    if (!isOpen || !rfi) return;
    const trimmed = rfiNumber.trim();
    if (!trimmed || trimmed.toUpperCase() === (rfi.rfiNumber || '').trim().toUpperCase()) {
      setDupWarning(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(
          `/api/rfis/check-duplicate?rfiNumber=${encodeURIComponent(trimmed)}&excludeRfiId=${encodeURIComponent(rfi._id)}`
        );
        if (res?.data?.isDuplicate) {
          setDupWarning(
            `RFI / WBS Reference "${res.data.existingRfi?.rfiNumber}" already exists in BFHL-NH12.`
          );
        } else {
          setDupWarning(null);
        }
      } catch {
        setDupWarning(null);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [isOpen, rfi, rfiNumber, apiFetch]);

  if (!isOpen || !rfi) return null;

  const parsedFromM = fromChainageInput.trim()
    ? parseChainageInputToMetres(fromChainageInput)
    : null;
  const parsedToM = toChainageInput.trim() ? parseChainageInputToMetres(toChainageInput) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!rfiNumber.trim() || rfiNumber.trim().length < 2) {
      setErrorMsg('RFI / WBS Reference is required.');
      return;
    }
    if (!submissionDate) {
      setErrorMsg('Submission Date is required.');
      return;
    }
    if (!requestForInspection.trim()) {
      setErrorMsg('Request for Inspection is required.');
      return;
    }
    if (fromChainageInput.trim() && parsedFromM === null) {
      setErrorMsg('Invalid From Chainage. Enter e.g. 192+000 or 192000.');
      return;
    }
    if (toChainageInput.trim() && parsedToM === null) {
      setErrorMsg('Invalid To Chainage. Enter e.g. 193+000 or 193000.');
      return;
    }
    if (parsedFromM !== null && parsedToM !== null && parsedToM <= parsedFromM) {
      setErrorMsg('To Chainage must be greater than From Chainage.');
      return;
    }
    if (editReason.trim().length < 5) {
      setErrorMsg('Audit reason is mandatory (minimum 5 characters).');
      return;
    }

    setIsSaving(true);
    try {
      const res = await apiFetch(`/api/admin/rfis/${rfi._id}`, {
        method: 'PUT',
        body: JSON.stringify({
          rfiNumber: rfiNumber.trim(),
          submissionDate,
          inspectionDate: inspectionDate || null,
          requestForInspection: requestForInspection.trim(),
          activityId: activityId || '',
          descriptionOfWorks: descriptionOfWorks.trim(),
          fromChainageM: parsedFromM,
          toChainageM: parsedToM,
          side,
          editReason: editReason.trim(),
          confirmMismatch,
        }),
      });
      onUpdated(res.data);
      onClose();
    } catch (err: any) {
      if (err?.data?.code === 'RFI_COMPARISON_CONFIRMATION_REQUIRED') {
        setConfirmMismatch(true);
      }
      setErrorMsg(err?.message || 'Failed to update RFI metadata.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-sm">
      <div className="w-full max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[92vh] bg-[#0A101D] border-0 sm:border sm:border-white/15 rounded-none sm:rounded-2xl shadow-2xl flex flex-col text-white overflow-hidden">
        <div className="px-5 py-3.5 bg-[#060D17] border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-300 shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white truncate">
                Edit RFI Metadata — {rfi.rfiNumber}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Original RFI Number preserved: {rfi.originalRfiNumber || rfi.rfiNumber} • Audit tracked
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {dupWarning && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{dupWarning}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                RFI / WBS Reference *
              </label>
              <input
                type="text"
                value={rfiNumber}
                onChange={(e) => setRfiNumber(e.target.value)}
                required
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-sm font-mono text-white focus:border-[#00E599] focus:outline-none"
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
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-sm font-mono text-white focus:border-[#00E599] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Inspection Date
              </label>
              <input
                type="date"
                value={inspectionDate}
                onChange={(e) => setInspectionDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-sm font-mono text-white focus:border-[#00E599] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Carriageway Side
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['LHS', 'RHS', 'BOTH'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSide(s)}
                    className={`min-h-[42px] rounded-xl text-xs font-bold border cursor-pointer transition ${
                      side === s
                        ? 'bg-[#00E599]/20 border-[#00E599] text-[#00E599]'
                        : 'bg-[#141C2B] border-white/15 text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Request for Inspection of Works *
            </label>
            <input
              type="text"
              value={requestForInspection}
              onChange={(e) => setRequestForInspection(e.target.value)}
              required
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-sm text-white focus:border-[#00E599] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              BFHL BOQ Activity
            </label>
            <select
              value={activityId}
              onChange={(e) => setActivityId(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-xs text-white focus:border-[#00E599] focus:outline-none"
            >
              <option value="">-- Select BOQ Activity --</option>
              {activities.map((a) => (
                <option key={a._id} value={a._id}>
                  #{a.boqSNo} • {a.shortName} ({a.activityType} • {a.unit})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Description of Works
            </label>
            <textarea
              rows={2}
              value={descriptionOfWorks}
              onChange={(e) => setDescriptionOfWorks(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-xs text-white focus:border-[#00E599] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                From Chainage {parsedFromM !== null && <span className="text-cyan-300 font-mono">({formatChainagePlus(parsedFromM)})</span>}
              </label>
              <input
                type="text"
                value={fromChainageInput}
                onChange={(e) => setFromChainageInput(e.target.value)}
                placeholder="e.g. 192000 or 192+000"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-sm font-mono text-white focus:border-[#00E599] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                To Chainage {parsedToM !== null && <span className="text-cyan-300 font-mono">({formatChainagePlus(parsedToM)})</span>}
              </label>
              <input
                type="text"
                value={toChainageInput}
                onChange={(e) => setToChainageInput(e.target.value)}
                placeholder="e.g. 193000 or 193+000"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-sm font-mono text-white focus:border-[#00E599] focus:outline-none"
              />
            </div>
          </div>

          {confirmMismatch && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmMismatch}
                onChange={(e) => setConfirmMismatch(e.target.checked)}
                className="mt-0.5 accent-amber-400"
              />
              <span>
                Confirm saving RFI metadata despite mismatch with linked Daily Work Entry.
              </span>
            </label>
          )}

          <div>
            <label className="block text-xs font-semibold text-amber-300 mb-1">
              Reason for Modification * (Required for Audit Log)
            </label>
            <input
              type="text"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="e.g. Verified chainage & BOQ activity against signed Page-1 RFI"
              required
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] border border-amber-500/35 text-xs text-white focus:border-[#00E599] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || Boolean(dupWarning)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] text-black font-extrabold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-40"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isSaving ? 'Saving...' : 'Save Metadata'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
