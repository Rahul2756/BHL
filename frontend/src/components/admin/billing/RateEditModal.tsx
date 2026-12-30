import React, { useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { BillingRateItem } from '../../../types/bfhl';
import { formatInr, getTodayIstDate } from '../../../utils/formatters';
import { AlertTriangle, IndianRupee, Loader2, Save, X } from 'lucide-react';

interface RateEditModalProps {
  item: BillingRateItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export const RateEditModal: React.FC<RateEditModalProps> = ({
  item,
  onClose,
  onSaved,
}) => {
  const { apiFetch } = useAuth();
  const [rateStr, setRateStr] = useState('');
  const [effectiveFromDate, setEffectiveFromDate] = useState(getTodayIstDate());
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setRateStr(item.activeRate ? String(item.activeRate.rateInr) : '');
    setEffectiveFromDate(getTodayIstDate());
    setReason('');
    setError(null);
  }, [item]);

  if (!item) return null;

  const hasPreviousHistory = Boolean(
    item.hasRateHistory || item.versionsCount > 0 || item.activeRate || item.previousRate
  );
  const trimmedReason = reason.trim();
  const isSubsequentReasonInvalid = hasPreviousHistory && trimmedReason.length < 3;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const num = Number(rateStr);
    if (!Number.isFinite(num) || num < 0 || rateStr.trim() === '') {
      setError('Enter a valid non-negative Billing Rate (₹).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFromDate)) {
      setError('Select a valid Effective From Date.');
      return;
    }
    if (isSubsequentReasonInvalid) {
      setError(
        trimmedReason.length === 0
          ? 'Provide a reason (minimum 3 characters) when changing a previously configured rate.'
          : 'Reason for rate change must be at least 3 characters.'
      );
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/api/admin/billing/rates', {
        method: 'POST',
        body: JSON.stringify({
          activityId: item.activityId,
          unit: item.unit,
          rateInr: num,
          effectiveFromDate,
          reason: trimmedReason.length > 0 ? trimmedReason : null,
        }),
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save billing rate.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Configure Billing Rate"
    >
      <div className="w-full max-w-lg rounded-none sm:rounded-2xl bg-[#070E18] border-0 sm:border sm:border-cyan-500/35 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 bg-[#040912] border-b border-white/10">
          <div>
            <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200">
              BOQ {item.boqSNo} • {item.unit}
            </span>
            <h3 className="text-base font-black text-white mt-1">
              {item.isRateConfigured ? 'Update Billing Rate' : 'Configure Billing Rate'}:{' '}
              {item.shortName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Rate Modal"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {item.activeRate && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1">
              <div>
                Current Active Rate: <strong>{formatInr(item.activeRate.rateInr)} / {item.unit}</strong>{' '}
                (effective {item.activeRate.effectiveFromDate})
              </div>
              <div className="text-[11px] text-amber-300/80">
                Historical snapshots before the new effective date retain their previous rate and audit history.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Billing Rate (₹) *
              </label>
              <div className="relative">
                <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={rateStr}
                  onChange={(e) => setRateStr(e.target.value)}
                  placeholder="e.g. 80.00"
                  aria-label="Billing Rate INR"
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-sm font-mono text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Rate Unit (Locked to BOQ)
              </label>
              <input
                type="text"
                readOnly
                value={item.unit}
                aria-label="Locked BOQ Rate Unit"
                className="w-full px-3 py-2 rounded-xl bg-[#040912]/60 border border-white/10 text-sm font-mono text-cyan-200"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-[10px] font-mono uppercase text-slate-400">
                Effective From Date *
              </label>
              <button
                type="button"
                onClick={() => setEffectiveFromDate('2026-11-16')}
                className="text-[10px] font-mono text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
              >
                Use Contract Start (2026-11-16)
              </button>
            </div>
            <input
              type="date"
              value={effectiveFromDate}
              onChange={(e) => setEffectiveFromDate(e.target.value)}
              aria-label="Effective From Date"
              className="w-full px-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-sm font-mono text-white"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Applies to Unbilled &amp; Draft work from this date forward (and earlier unbilled/draft work if no prior effective rate exists); Finalized bills stay immutable.
            </p>
          </div>

          <div>
            <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
              {hasPreviousHistory
                ? 'Reason for Rate Change *'
                : 'Reason for Configuration (Optional)'}
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                hasPreviousHistory
                  ? 'Enter reason for rate update (minimum 3 characters)...'
                  : 'Optional notes (e.g. Approved BOQ contract unit rate per NH-12 schedule)'
              }
              aria-label={
                hasPreviousHistory
                  ? 'Reason for Rate Change'
                  : 'Reason for Configuration (Optional)'
              }
              className={`w-full px-3 py-2 rounded-xl bg-[#040912] border text-xs text-white ${
                isSubsequentReasonInvalid ? 'border-amber-500/60' : 'border-white/15'
              }`}
            />
            {hasPreviousHistory ? (
              <p
                className={`text-[11px] mt-1 ${
                  isSubsequentReasonInvalid ? 'text-amber-300 font-medium' : 'text-slate-400'
                }`}
              >
                {trimmedReason.length === 0
                  ? 'Mandatory (min 3 characters): this BOQ item already has previous rate history.'
                  : trimmedReason.length < 3
                    ? `Reason is too short (${trimmedReason.length}/3 characters minimum).`
                    : 'Valid audit reason entered. Previous and new rates will be preserved in Rate Change History.'}
              </p>
            ) : (
              <p className="text-[11px] text-slate-400 mt-1">
                Optional for first-time configuration. A reason (min 3 characters) is required for any subsequent rate changes.
              </p>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || isSubsequentReasonInvalid}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#00E599] hover:bg-[#00F5A3] text-black text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Rate Version</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
