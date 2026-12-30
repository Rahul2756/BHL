import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { DailyWorkEntry } from '../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../utils/formatters';
import {
  AlertTriangle,
  X,
  Trash2,
  Calendar,
  Layers,
  MapPin,
  Loader2,
  AlertCircle,
  ShieldAlert,
} from 'lucide-react';

interface DeleteConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  entry: DailyWorkEntry | null;
  onDeleted: () => void;
}

export const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  isOpen,
  onClose,
  entry,
  onDeleted,
}) => {
  const { apiFetch } = useAuth();
  const [deletionReason, setDeletionReason] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !entry) return null;

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deletionReason.trim().length < 5) {
      setError('A valid reason of at least 5 characters is mandatory.');
      return;
    }

    setIsDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/work-entries/${entry._id}`, {
        method: 'DELETE',
        body: JSON.stringify({ deletionReason: deletionReason.trim() }),
      });
      setDeletionReason('');
      onDeleted();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to archive work entry.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-[#0B111E] border-0 sm:border sm:border-rose-500/30 rounded-none sm:rounded-2xl shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-rose-500/20 bg-rose-950/20">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white leading-tight">
                Archive Work Entry
              </h3>
              <p className="text-xs text-rose-300/80">Soft-delete with immutable audit trail</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleDelete} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-white/10 space-y-2 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-white/5">
              <span className="flex items-center gap-1.5 text-slate-400">
                <Calendar className="w-3.5 h-3.5" /> Work Date:
              </span>
              <span className="font-mono font-bold text-white">{entry.workDate}</span>
            </div>
            <div className="flex items-center justify-between pb-2 border-b border-white/5">
              <span className="flex items-center gap-1.5 text-slate-400">
                <Layers className="w-3.5 h-3.5 text-[#00E599]" /> Activity:
              </span>
              <span className="font-semibold text-white">{entry.activityShortName}</span>
            </div>
            <div className="flex items-center justify-between pb-2 border-b border-white/5">
              <span className="flex items-center gap-1.5 text-slate-400">
                <MapPin className="w-3.5 h-3.5 text-cyan-400" /> Chainage:
              </span>
              <span className="font-mono text-cyan-300 font-semibold">
                Ch. {formatChainagePlus(entry.fromChainageM)} → {formatChainagePlus(entry.toChainageM)} (
                {entry.lengthM}m)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Side / Lane / Planned Qty:</span>
              <span className="font-mono text-white">
                {entry.side} • {entry.lane} • {formatQty(entry.plannedQty, entry.unit)} {entry.unit}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs text-amber-200/90 leading-relaxed">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Soft-delete notice: This submission is archived from active lists while preserving photos and audit logs in MongoDB.
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Reason for Archiving *
            </label>
            <textarea
              value={deletionReason}
              onChange={(e) => setDeletionReason(e.target.value)}
              placeholder="Explain why this entry is being archived (minimum 5 characters)..."
              required
              minLength={5}
              maxLength={500}
              rows={3}
              className="w-full px-3.5 py-2.5 bg-[#141C2B] border border-white/15 focus:border-rose-500 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none"
            />
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isDeleting}
              className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isDeleting || deletionReason.trim().length < 5}
              className="min-h-[44px] sm:min-h-0 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              <span>{isDeleting ? 'Archiving...' : 'Confirm Archive'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
