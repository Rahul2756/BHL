import React, { useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { ChainageLogDetailResponse, WorkPhoto } from '../../../types/bfhl';
import { PhotoLightboxModal } from '../../field/PhotoLightboxModal';
import { WorkEntryMeasurements } from './WorkEntryMeasurements';
import { WorkEntryPhotoEvidence } from './WorkEntryPhotoEvidence';
import { WorkEntryGpsDetails } from './WorkEntryGpsDetails';
import { WorkEntryChecklistDetails } from './WorkEntryChecklistDetails';
import { WorkEntryAuditHistory } from './WorkEntryAuditHistory';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { formatQty } from '../../../utils/formatters';

interface WorkEntryDetailModalProps {
  entryId: string | null;
  onClose: () => void;
}

export const WorkEntryDetailModal: React.FC<WorkEntryDetailModalProps> = ({
  entryId,
  onClose,
}) => {
  const { apiFetch } = useAuth();
  const [detail, setDetail] = useState<ChainageLogDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxPhotos, setLightboxPhotos] = useState<WorkPhoto[]>([]);
  const [lightboxInitialIdx, setLightboxInitialIdx] = useState(0);

  useEffect(() => {
    if (!entryId) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    apiFetch(`/api/admin/chainage-logs/${entryId}/detail`)
      .then((res: { success: boolean; data: ChainageLogDetailResponse }) => {
        if (!cancelled) {
          setDetail(res.data);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setError(err?.message || 'Failed to load work entry detail.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [entryId, apiFetch]);

  useEffect(() => {
    if (!entryId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightboxOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entryId, lightboxOpen, onClose]);

  if (!entryId) return null;

  const formatTs = (ts: string | null) =>
    ts ? new Date(ts).toLocaleString() : 'Not Available';

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-5 bg-black/80 backdrop-blur-sm bfhl-no-print"
        role="dialog"
        aria-modal="true"
        aria-label="Work Entry Detail Inspector"
      >
        <div className="relative w-full max-w-6xl h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col rounded-none sm:rounded-2xl bg-[#040B14] border-0 sm:border sm:border-cyan-500/35 shadow-2xl overflow-hidden">
          {/* Top Modal Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-[#07111E] border-b border-white/10">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200">
                  WORK ENTRY RECORD DETAIL
                </span>
                {detail && (
                  <>
                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300">
                      BOQ {detail.basicInfo.boqSNo}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${
                        detail.basicInfo.activityType === 'Main'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                          : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                      }`}
                    >
                      {detail.basicInfo.activityType}
                    </span>
                    {detail.basicInfo.isDeleted && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[10px] font-mono font-bold text-rose-300">
                        <Trash2 className="w-3 h-3" />
                        ARCHIVED / DELETED
                      </span>
                    )}
                  </>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-black text-white">
                {detail
                  ? `${detail.basicInfo.activityName} (${detail.basicInfo.side} • ${detail.basicInfo.lane})`
                  : 'Loading Work Entry Detail...'}
              </h3>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Detail Modal"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 transition"
            >
              <X className="w-4 h-4" />
              <span>Close (Esc)</span>
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
            {loading && (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-300">
                <Loader2 className="w-7 h-7 animate-spin text-[#00E599]" />
                <p className="text-xs font-mono">
                  Loading complete work entry details, photos, GPS, checklist &amp; audit trail...
                </p>
              </div>
            )}

            {error && !loading && (
              <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {detail && !loading && (
              <>
                {/* Section A: Basic Work Information */}
                <section className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                      <FileText className="w-4 h-4" />
                      A. Basic Work Information
                    </h4>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold ${
                        detail.basicInfo.status === 'COMPLETED'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                          : detail.basicInfo.status === 'PARTIALLY_COMPLETED'
                          ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                          : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                      }`}
                    >
                      {detail.basicInfo.status === 'COMPLETED' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      {detail.basicInfo.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                      <span className="text-[9px] uppercase text-slate-400 block">
                        Work Date
                      </span>
                      <strong className="font-mono text-white">
                        {detail.basicInfo.workDate}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                      <span className="text-[9px] uppercase text-slate-400 block">
                        BOQ S.No.
                      </span>
                      <strong className="font-mono text-white">
                        {detail.basicInfo.boqSNo}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                      <span className="text-[9px] uppercase text-slate-400 block">
                        Activity Type
                      </span>
                      <strong className="text-white">
                        {detail.basicInfo.activityType}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                      <span className="text-[9px] uppercase text-slate-400 block">
                        Side / Lane
                      </span>
                      <strong className="font-mono text-white">
                        {detail.basicInfo.side} • {detail.basicInfo.lane}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                      <span className="text-[9px] uppercase text-slate-400 block">
                        Team Lead
                      </span>
                      <strong className="text-white inline-flex items-center gap-1">
                        <User className="w-3 h-3 text-cyan-300" />
                        {detail.basicInfo.teamLead.fullName}
                      </strong>
                      <span className="block text-[10px] font-mono text-slate-400">
                        @{detail.basicInfo.teamLead.username || 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                    <div className="md:col-span-2 p-2.5 rounded-xl bg-[#040912] border border-white/10">
                      <span className="text-[9px] uppercase text-slate-400 block">
                        BOQ Description ({detail.basicInfo.unit} • Target:{' '}
                        {detail.basicInfo.boqTargetQty != null
                          ? `${formatQty(detail.basicInfo.boqTargetQty)} ${detail.basicInfo.unit}`
                          : 'Not Configured'}
                        )
                      </span>
                      <p className="text-slate-200 mt-0.5 leading-relaxed">
                        {detail.basicInfo.boqDescription}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10 font-mono text-[11px] space-y-1">
                      <div>
                        <span className="text-slate-400">Created: </span>
                        <span className="text-slate-200">
                          {formatTs(detail.basicInfo.createdAt)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Updated: </span>
                        <span className="text-slate-200">
                          {formatTs(detail.basicInfo.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Sections B & C: Morning Planned vs Evening Actual */}
                <WorkEntryMeasurements
                  morningPlanned={detail.morningPlanned}
                  eveningActual={detail.eveningActual}
                />

                {/* Section D: Before and After Photo Evidence */}
                <WorkEntryPhotoEvidence
                  entryId={detail.basicInfo._id}
                  photos={detail.photos}
                  onOpenLightbox={(photos, idx) => {
                    setLightboxPhotos(photos);
                    setLightboxInitialIdx(idx);
                    setLightboxOpen(true);
                  }}
                />

                {/* Section E: GPS Verification Details */}
                <WorkEntryGpsDetails
                  gpsDetails={detail.gpsDetails}
                  fromChainageM={detail.summary.fromChainageM}
                  toChainageM={detail.summary.toChainageM}
                />

                {/* Section F: Quality Inspection Checklist */}
                <WorkEntryChecklistDetails checklistDetails={detail.checklistDetails} />

                {/* Section G: Audit History */}
                <WorkEntryAuditHistory
                  auditHistory={detail.auditHistory}
                  basicInfo={detail.basicInfo}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {detail && (
        <PhotoLightboxModal
          isOpen={lightboxOpen}
          onClose={() => setLightboxOpen(false)}
          entryId={detail.basicInfo._id}
          photos={lightboxPhotos}
          initialIndex={lightboxInitialIdx}
        />
      )}
    </>
  );
};
