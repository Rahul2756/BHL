import React, { useState } from 'react';
import { ExecutiveWorkEntryItem, WorkPhoto } from '../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../utils/formatters';
import { AuthenticatedImage } from '../common/AuthenticatedImage';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Columns2,
  FileCheck,
  Maximize2,
  X,
} from 'lucide-react';

interface VerifiedSubmissionsProofPanelProps {
  entries: ExecutiveWorkEntryItem[];
  onOpenLightbox: (entryId: string, photos: WorkPhoto[], initialIndex: number) => void;
}

export const VerifiedSubmissionsProofPanel: React.FC<VerifiedSubmissionsProofPanelProps> = ({
  entries,
  onOpenLightbox,
}) => {
  const [compareEntry, setCompareEntry] = useState<ExecutiveWorkEntryItem | null>(null);

  const renderGpsPill = (gpsStatus: ExecutiveWorkEntryItem['gpsStatus']) => {
    if (gpsStatus === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#00E599] text-[10px] font-bold">
          <CheckCircle2 className="w-3 h-3" /> GPS Verified
        </span>
      );
    }
    if (gpsStatus === 'PENDING_ALIGNMENT') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
          <Clock className="w-3 h-3" /> Pending Alignment
        </span>
      );
    }
    if (gpsStatus === 'OUT_OF_RANGE_TESTING_ONLY') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/35 text-orange-300 text-[10px] font-bold">
          <AlertTriangle className="w-3 h-3" /> OUT_OF_RANGE – TESTING ONLY
        </span>
      );
    }
    if (gpsStatus === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[10px] font-bold">
          <AlertTriangle className="w-3 h-3" /> GPS Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-400 text-[10px] font-semibold">
        Location Unavailable
      </span>
    );
  };

  const renderChecklistPill = (entry: ExecutiveWorkEntryItem) => {
    if (entry.checklistStatus === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#00E599] text-[10px] font-bold">
          <FileCheck className="w-3 h-3" /> {entry.checklistTemplateKey || 'QA'} Checklist Verified
        </span>
      );
    }
    if (entry.checklistStatus === 'PENDING') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
          <Clock className="w-3 h-3" /> {entry.checklistTemplateKey || 'QA'} Checklist Pending
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-400 text-[10px] font-semibold">
        Checklist N/A
      </span>
    );
  };

  const renderPhotoStagePanel = (
    entry: ExecutiveWorkEntryItem,
    stage: 'BEFORE' | 'AFTER',
    stagePhotos: WorkPhoto[],
    unavailableReason: string | null | undefined,
    allUploaded: WorkPhoto[]
  ) => {
    const isBefore = stage === 'BEFORE';
    const hasProof = stagePhotos.length > 0 || Boolean(unavailableReason);

    return (
      <div className="p-3.5 rounded-xl bg-[#050A14] border border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[11px] font-mono font-bold uppercase flex items-center gap-1.5 ${
              isBefore ? 'text-amber-300' : 'text-[#00E599]'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isBefore ? 'bg-amber-400' : 'bg-[#00E599]'
              }`}
            />
            {stage} WORK PHOTO PROOF ({stagePhotos.length})
          </span>

          {stagePhotos.length > 0 ? (
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[#00E599] text-[10px] font-semibold">
              {entry.gpsStatus === 'PENDING_ALIGNMENT'
                ? 'Uploaded (GPS Pending Alignment)'
                : entry.gpsStatus === 'OUT_OF_RANGE_TESTING_ONLY'
                ? 'Uploaded (OUT_OF_RANGE – TESTING ONLY)'
                : entry.gpsStatus === 'VERIFIED'
                ? 'Proof & GPS Verified'
                : 'Photo Captured'}
            </span>
          ) : hasProof ? (
            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
              Unavailable Reason Logged
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400 text-[10px]">
              No Photo Available
            </span>
          )}
        </div>

        {stagePhotos.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {stagePhotos.map((photo) => {
              const globalIdx = allUploaded.findIndex((p) => p._id === photo._id);
              return (
                <div
                  key={photo._id}
                  onClick={() =>
                    onOpenLightbox(entry._id, allUploaded, globalIdx >= 0 ? globalIdx : 0)
                  }
                  className="relative h-36 rounded-xl overflow-hidden border border-white/15 hover:border-[#00E599]/60 bg-black cursor-pointer group"
                >
                  <AuthenticatedImage
                    src={photo.url || ''}
                    alt={photo.evidenceCategory || stage}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {photo.evidenceCategory && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 border border-white/20 text-white text-[9px] font-bold uppercase tracking-wider">
                      {photo.evidenceCategory}
                    </span>
                  )}
                  <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white text-xs font-bold">
                    <Maximize2 className="w-4 h-4 text-[#00E599]" />
                    <span>Preview</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : unavailableReason ? (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs">
            <div className="font-bold text-amber-300">Official Unavailable Reason:</div>
            <div className="italic mt-0.5 text-[11px]">{unavailableReason}</div>
          </div>
        ) : (
          <div className="h-24 rounded-xl bg-white/[0.02] border border-dashed border-white/10 flex items-center justify-center text-xs text-slate-500">
            No Photo Available
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="p-5 sm:p-6 rounded-2xl bg-[#060D17] border border-white/10 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Camera className="w-5 h-5 text-[#00E599]" />
          <h3 className="text-sm sm:text-base font-bold text-white">
            Verified Work Submissions &amp; Photographic Proof ({entries.length})
          </h3>
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          Comparing paired Before and After inspection records
        </span>
      </div>

      {entries.length === 0 ? (
        <div className="py-10 text-center rounded-xl bg-black/25 border border-white/5 text-xs text-slate-400">
          No submissions match the selected date and filters.
        </div>
      ) : (
        <div className="space-y-4">
          {entries.map((entry, idx) => {
            const allUploaded = [...entry.beforePhotos, ...entry.afterPhotos];
            const statusColor =
              entry.status === 'COMPLETED'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                : entry.status === 'PARTIALLY_COMPLETED'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                : 'bg-blue-500/15 border-blue-500/35 text-blue-300';

            return (
              <div
                key={entry._id}
                className="p-4 rounded-2xl bg-[#09121D] border border-white/10 space-y-3.5 shadow-md"
              >
                {/* Submission Card Header matching Reference Screenshot 1 */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/35 font-mono font-black text-[#00E599] text-[11px]">
                      SUBMISSION #{idx + 1}
                    </span>
                    <span className="font-bold text-white text-sm">
                      #{entry.boqSNo} {entry.activityShortName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 font-semibold text-[11px]">
                      {entry.teamLeadName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-slate-300 text-[11px]">
                      {entry.side} • {entry.lane}
                    </span>
                    <span className="font-mono text-cyan-300 font-semibold">
                      KM Ch. {formatChainagePlus(entry.fromChainageM)} → KM Ch.{' '}
                      {formatChainagePlus(entry.toChainageM)}{' '}
                      <span className="text-slate-400 font-normal">({entry.lengthM}m)</span>
                    </span>
                    <span className="px-2.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-500/30 font-mono text-[11px] font-bold text-[#00E599]">
                      Achieved: {formatQty(entry.achievedQty, entry.unit)} {entry.unit}
                    </span>
                    {entry.status === 'PLANNED' && (
                      <span className="font-mono text-[11px] text-blue-300">
                        (Planned: {formatQty(entry.plannedQty, entry.unit)} {entry.unit})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusColor}`}>
                      {entry.status === 'PARTIALLY_COMPLETED' ? 'PARTIAL' : entry.status}
                    </span>
                    {renderGpsPill(entry.gpsStatus)}
                    {renderChecklistPill(entry)}
                    <button
                      type="button"
                      onClick={() => setCompareEntry(entry)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-xs font-bold cursor-pointer"
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      <span>Compare Before &amp; After</span>
                    </button>
                  </div>
                </div>

                {/* Two Separate Before & After Photo Proof Panels */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {renderPhotoStagePanel(
                    entry,
                    'BEFORE',
                    entry.beforePhotos,
                    entry.beforeUnavailableReason,
                    allUploaded
                  )}
                  {renderPhotoStagePanel(
                    entry,
                    'AFTER',
                    entry.afterPhotos,
                    entry.afterUnavailableReason,
                    allUploaded
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Side-by-Side Before & After Comparison Modal */}
      {compareEntry && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-5xl rounded-2xl bg-[#0B111E] border border-cyan-500/30 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Columns2 className="w-4 h-4 text-cyan-400" />
                  <span>
                    Before &amp; After Site Comparison — #{compareEntry.boqSNo}{' '}
                    {compareEntry.activityShortName}
                  </span>
                </h4>
                <p className="text-xs font-mono text-slate-400 mt-0.5">
                  {compareEntry.workDate} • {compareEntry.teamLeadName} • {compareEntry.side} ({compareEntry.lane}) • Ch.{' '}
                  {formatChainagePlus(compareEntry.fromChainageM)} →{' '}
                  {formatChainagePlus(compareEntry.toChainageM)} • Achieved:{' '}
                  {formatQty(compareEntry.achievedQty, compareEntry.unit)} {compareEntry.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareEntry(null)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[75vh] overflow-y-auto">
              {renderPhotoStagePanel(
                compareEntry,
                'BEFORE',
                compareEntry.beforePhotos,
                compareEntry.beforeUnavailableReason,
                [...compareEntry.beforePhotos, ...compareEntry.afterPhotos]
              )}
              {renderPhotoStagePanel(
                compareEntry,
                'AFTER',
                compareEntry.afterPhotos,
                compareEntry.afterUnavailableReason,
                [...compareEntry.beforePhotos, ...compareEntry.afterPhotos]
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
