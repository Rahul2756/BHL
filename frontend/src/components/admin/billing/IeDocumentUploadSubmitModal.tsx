import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { ActivityUnit, IESubmissionDocumentItem, IESubmissionItem, BillingStatementItem } from '../../../types/bfhl';

interface IeDocumentUploadSubmitModalProps {
  statementId?: string | null;
  workEntryIds?: string[];
  billReferenceNo?: string | null;
  defaultTitle?: string;
  entryCount: number;
  dateRangeLabel?: string;
  unitTotals: { unit: ActivityUnit; quantity: number; amountInr: number; entryCount?: number }[];
  totalAmountInr: number;
  submissionMode?: 'BULK' | 'INDIVIDUAL' | 'FROM_STATEMENT';
  onClose: () => void;
  onSubmitted: (result: {
    submission: IESubmissionItem;
    document: IESubmissionDocumentItem;
    statement: BillingStatementItem;
  }) => void;
}

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png']);

const formatInr = (val: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val || 0);

const formatQty = (val: number) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(val || 0);

export const IeDocumentUploadSubmitModal: React.FC<IeDocumentUploadSubmitModalProps> = ({
  statementId,
  workEntryIds,
  billReferenceNo,
  defaultTitle,
  entryCount,
  dateRangeLabel,
  unitTotals,
  totalAmountInr,
  submissionMode,
  onClose,
  onSubmitted,
}) => {
  const { apiFetch } = useAuth();
  const [title, setTitle] = useState(
    defaultTitle ||
      (entryCount === 1
        ? 'Single Entry IE Billing Submission'
        : `Consolidated IE Billing Submission (${entryCount} entries)`)
  );
  const [submissionNotes, setSubmissionNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const chosen = e.target.files?.[0];
    if (!chosen) return;

    const ext = chosen.name.toLowerCase();
    const validExt =
      ext.endsWith('.pdf') || ext.endsWith('.jpg') || ext.endsWith('.jpeg') || ext.endsWith('.png');
    if (!validExt || (chosen.type && !ALLOWED_MIME.has(chosen.type.toLowerCase()))) {
      setError('Invalid file format. Only PDF, JPG, JPEG, or PNG files are accepted.');
      setFile(null);
      return;
    }
    if (chosen.size <= 0) {
      setError('Selected file is empty.');
      setFile(null);
      return;
    }
    if (chosen.size > MAX_BYTES) {
      setError('File exceeds maximum limit of 15 MB.');
      setFile(null);
      return;
    }
    setFile(chosen);
  };

  const handleConfirmAndSubmit = async () => {
    if (!file) {
      setError('Please upload the consolidated PDF or image document before submitting to IE.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('document', file);
      formData.append('confirmedByAdmin', 'true');
      formData.append('title', title.trim());
      formData.append('submissionNotes', submissionNotes.trim());
      formData.append(
        'submissionMode',
        submissionMode || (statementId ? 'FROM_STATEMENT' : entryCount === 1 ? 'INDIVIDUAL' : 'BULK')
      );
      if (statementId) {
        formData.append('statementId', statementId);
      } else if (workEntryIds && workEntryIds.length > 0) {
        formData.append('workEntryIds', JSON.stringify(workEntryIds));
      }

      const res = await apiFetch('/api/admin/billing/ie-submissions', {
        method: 'POST',
        body: formData,
      });

      onSubmitted(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit billing package to IE.');
    } finally {
      setSubmitting(false);
    }
  };

  const isPdf =
    file?.type === 'application/pdf' || (file?.name || '').toLowerCase().endsWith('.pdf');

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Submit Consolidated Bill to Independent Engineer"
    >
      <div className="bg-[#0B1526] border-0 sm:border sm:border-emerald-500/30 rounded-none sm:rounded-2xl w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#070E18] flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#00E599]">
              BFHL • Independent Engineer (IE) Billing Submission
            </div>
            <h3 className="text-lg font-black text-white flex items-center gap-2 mt-0.5">
              <Send className="w-4 h-4 text-[#00E599]" />
              <span>Upload Consolidated IE Evidence &amp; Submit Bill</span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300"
            aria-label="Close IE submission modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Summary strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-[#070E18] border border-white/10 p-3.5">
              <div className="text-[11px] font-mono text-slate-400 uppercase">Selected Work Entries</div>
              <div className="text-xl font-black text-white mt-0.5">{entryCount}</div>
              {billReferenceNo && (
                <div className="text-[11px] font-mono text-emerald-400 mt-0.5">{billReferenceNo}</div>
              )}
              {dateRangeLabel && (
                <div className="text-[11px] text-slate-400 mt-0.5">Period: {dateRangeLabel}</div>
              )}
            </div>

            <div className="rounded-xl bg-[#070E18] border border-white/10 p-3.5">
              <div className="text-[11px] font-mono text-slate-400 uppercase">
                Unit-Separated Quantities
              </div>
              <div className="mt-1 space-y-1">
                {unitTotals.map((u) => (
                  <div key={u.unit} className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">
                      {formatQty(u.quantity)} {u.unit}
                    </span>
                    <span className="font-mono text-emerald-300">{formatInr(u.amountInr)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-[#070E18] border border-emerald-500/25 p-3.5">
              <div className="text-[11px] font-mono text-slate-400 uppercase">
                Total Consolidated Bill Value
              </div>
              <div className="text-xl font-black text-[#00E599] mt-0.5">
                {formatInr(totalAmountInr)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Status on upload: <span className="text-cyan-300 font-semibold">SUBMITTED_TO_IE</span>
              </div>
            </div>
          </div>

          {/* Statement Metadata */}
          {!statementId && (
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Billing Package Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., IPC-01 Milling, Tack Coat & DBM Package"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#070E18] border border-white/15 text-sm text-white focus:border-[#00E599] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              Submission Covering Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={submissionNotes}
              onChange={(e) => setSubmissionNotes(e.target.value)}
              placeholder="e.g., Attached consolidated abstract, measurement sheet copies, and QC annexes."
              className="w-full px-3.5 py-2 rounded-xl bg-[#070E18] border border-white/15 text-sm text-white focus:border-[#00E599] focus:outline-none"
            />
          </div>

          {/* File Upload Dropzone */}
          <div className="rounded-xl border-2 border-dashed border-emerald-500/35 bg-[#070E18]/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-[#00E599]">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">
                    Upload Consolidated IE Submission Document *
                  </div>
                  <div className="text-xs text-slate-400">
                    Accepted formats: PDF, JPG, JPEG, PNG • Maximum 15 MB • Stored once &amp; shared
                  </div>
                </div>
              </div>

              <label className="cursor-pointer px-4 py-2 rounded-xl bg-[#00E599] hover:bg-[#00d18b] text-[#041410] font-bold text-xs inline-flex items-center gap-1.5 shadow">
                <Upload className="w-3.5 h-3.5" />
                <span>{file ? 'Change File' : 'Select PDF / Image'}</span>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {file && (
              <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  {isPdf ? <FileText className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                  <span>{file.name}</span>
                  <span className="text-slate-400 font-mono">
                    ({(file.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="text-rose-300 hover:text-rose-200 underline text-xs"
                >
                  Remove File
                </button>
              </div>
            )}
          </div>

          {/* Uploaded Document Live Preview */}
          {previewUrl && file && (
            <div className="rounded-xl border border-white/15 bg-[#060B13] overflow-hidden">
              <div className="px-4 py-2 bg-[#070E18] border-b border-white/10 flex items-center justify-between text-xs text-slate-300">
                <span className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#00E599]" />
                  <span>Uploaded Document Preview (Verify before submitting)</span>
                </span>
                <span className="font-mono text-slate-400">{file.type || file.name}</span>
              </div>
              <div className="p-3 max-h-[300px] overflow-auto flex justify-center">
                {isPdf ? (
                  <iframe
                    src={previewUrl}
                    title="IE Bill Preview"
                    className="w-full h-[270px] rounded-lg bg-white border border-white/10"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="IE Submission Evidence Preview"
                    className="max-h-[270px] rounded-lg border border-white/10 object-contain"
                  />
                )}
              </div>
            </div>
          )}

          {/* Mandatory Explicit Confirmation Prompt */}
          {file && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-amber-100 leading-relaxed">
                <p className="font-bold text-amber-200 mb-1">Confirm Common IE Evidence Attachment</p>
                <p>
                  This document will be attached to all{' '}
                  <span className="font-black text-white">{entryCount}</span> selected billing
                  {entryCount === 1 ? ' entry' : ' entries'} and will serve as their common IE
                  submission evidence. Do you want to continue?
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs text-rose-200 font-semibold">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#070E18] flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmAndSubmit}
            disabled={submitting || !file}
            className="px-5 py-2 rounded-xl bg-[#00E599] hover:bg-[#00d18b] disabled:opacity-50 disabled:cursor-not-allowed text-[#041410] text-xs font-black inline-flex items-center gap-2 shadow-lg"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Submitting to IE...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Confirm and Submit to IE</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
