import React, { useState } from 'react';
import { CheckCircle2, Loader2, Upload, X } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { IEBillStatus, IEResponseHistoryItem, IESubmissionItem } from '../../../types/bfhl';

interface IeResponseUpdateModalProps {
  submission: IESubmissionItem;
  onClose: () => void;
  onUpdated: (submission: IESubmissionItem, history: IEResponseHistoryItem[]) => void;
}

const STATUS_OPTIONS: { value: IEBillStatus; label: string }[] = [
  { value: 'SUBMITTED_TO_IE', label: 'Submitted to IE' },
  { value: 'ACKNOWLEDGED_BY_IE', label: 'Acknowledged by IE' },
  { value: 'QUERIED', label: 'Queried (Observations Raised)' },
  { value: 'RESUBMITTED', label: 'Resubmitted to IE' },
  { value: 'APPROVED', label: 'Approved / Certified by IE' },
  { value: 'REJECTED', label: 'Rejected by IE' },
];

export const IeResponseUpdateModal: React.FC<IeResponseUpdateModalProps> = ({
  submission,
  onClose,
  onUpdated,
}) => {
  const { apiFetch } = useAuth();
  const [nextStatus, setNextStatus] = useState<IEBillStatus>(
    submission.ieStatus === 'SUBMITTED_TO_IE' ? 'ACKNOWLEDGED_BY_IE' : submission.ieStatus
  );
  const [ieResponseDate, setIeResponseDate] = useState(
    submission.ieResponseDate || new Date().toISOString().slice(0, 10)
  );
  const [ieReferenceNo, setIeReferenceNo] = useState(submission.ieReferenceNo || '');
  const [remarks, setRemarks] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requiresRemarks =
    nextStatus === 'QUERIED' || nextStatus === 'REJECTED' || nextStatus === 'RESUBMITTED';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (requiresRemarks && remarks.trim().length < 3) {
      setError(`Remarks of at least 3 characters are mandatory when updating status to ${nextStatus}.`);
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('nextStatus', nextStatus);
      formData.append('ieResponseDate', ieResponseDate);
      formData.append('ieReferenceNo', ieReferenceNo.trim());
      formData.append('remarks', remarks.trim());
      if (file) {
        formData.append('document', file);
      }

      const res = await apiFetch(`/api/admin/billing/ie-submissions/${submission._id}/response`, {
        method: 'PATCH',
        body: formData,
      });

      onUpdated(res.data.submission, res.data.history);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update IE response status.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Update IE Response Status"
    >
      <form
        onSubmit={handleSave}
        className="bg-[#0B1526] border border-emerald-500/30 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-4 bg-[#070E18] border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-[#00E599] uppercase">
              {submission.submissionReferenceNo} • {submission.billReferenceNo}
            </div>
            <h3 className="text-base font-black text-white mt-0.5">
              Update IE Review &amp; Response Status
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                New IE Status *
              </label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as IEBillStatus)}
                className="w-full px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs sm:text-sm text-white focus:border-[#00E599] focus:outline-none"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                IE Response / Letter Date
              </label>
              <input
                type="date"
                value={ieResponseDate}
                onChange={(e) => setIeResponseDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs sm:text-sm text-white focus:border-[#00E599] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              IE Official Letter / IPC Reference No.
            </label>
            <input
              type="text"
              value={ieReferenceNo}
              onChange={(e) => setIeReferenceNo(e.target.value)}
              placeholder="e.g., IE/NH12/BFHL/IPC-01/CERT-2026"
              className="w-full px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs sm:text-sm text-white focus:border-[#00E599] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Remarks / IE Observations {requiresRemarks ? '*' : '(Optional)'}
            </label>
            <textarea
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={
                requiresRemarks
                  ? 'Mandatory remarks explaining IE query, rejection reason, or resubmission compliance...'
                  : 'Notes recorded on acknowledgment / certification...'
              }
              className="w-full px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs sm:text-sm text-white focus:border-[#00E599] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Attach IE Response Letter / Revised Resubmission Package (Optional, preserves prior docs)
            </label>
            <label className="cursor-pointer flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#070E18] border border-dashed border-white/20 hover:border-[#00E599]/50 text-xs text-slate-300">
              <span className="truncate">
                {file ? `${file.name} (${(file.size / 1024).toFixed(1)} KB)` : 'Choose PDF, JPG, JPEG or PNG (max 15 MB)...'}
              </span>
              <Upload className="w-4 h-4 text-[#00E599] shrink-0" />
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 font-semibold">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-[#070E18] border-t border-white/10 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-[#00E599] hover:bg-[#00d18b] disabled:opacity-50 text-[#041410] text-xs font-black inline-flex items-center gap-1.5"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            <span>Save IE Status</span>
          </button>
        </div>
      </form>
    </div>
  );
};
