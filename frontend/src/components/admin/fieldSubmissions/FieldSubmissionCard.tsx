import React, { useState } from 'react';
import {
  FieldSubmissionCardItem,
  FieldSubmissionStagePayload,
  WorkPhoto,
} from '../../../types/bfhl';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Columns2,
  FileWarning,
  LocateFixed,
  Maximize2,
  Ruler,
  User,
} from 'lucide-react';

interface FieldSubmissionCardProps {
  submission: FieldSubmissionCardItem;
  onOpenLightbox: (entryId: string, photos: WorkPhoto[], initialIndex: number) => void;
  onCompare: (submission: FieldSubmissionCardItem) => void;
}

export const FieldSubmissionCard: React.FC<FieldSubmissionCardProps> = ({
  submission: s,
  onOpenLightbox,
  onCompare,
}) => {
  const [expanded, setExpanded] = useState(false);

  const combinedUploaded = [...s.before.photos, ...s.after.photos];

  const renderWorkStatusBadge = () => {
    if (s.status === 'COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[#00E599] text-[10px] font-mono font-bold">
          <CheckCircle2 className="w-3 h-3" />
          COMPLETED
        </span>
      );
    }
    if (s.status === 'PARTIALLY_COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
          <Clock className="w-3 h-3" />
          PARTIALLY COMPLETED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/40 text-blue-300 text-[10px] font-mono font-bold">
        <Clock className="w-3 h-3" />
        PLANNED
      </span>
    );
  };

  const renderPhotoComplianceBadge = () => {
    if (s.photoComplianceStatus === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[#00E599] text-[10px] font-mono font-bold">
          <CheckCircle2 className="w-3 h-3" />
          VERIFIED
        </span>
      );
    }
    const isPartial = s.photoSummaryStatus === 'PARTIAL';
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold ${
          isPartial
            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
        }`}
      >
        <AlertTriangle className="w-3 h-3" />
        PHOTO PENDING
      </span>
    );
  };

  const renderChecklistBadge = () => {
    if (!s.checklist.required) return null;
    if (s.checklistStatus === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[#00E599] text-[10px] font-mono font-bold">
          <ClipboardCheck className="w-3 h-3" />
          {s.checklistTemplateKey} VERIFIED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
        <ClipboardCheck className="w-3 h-3" />
        {s.checklistTemplateKey} PENDING
      </span>
    );
  };

  const renderPhotoStagePanel = (
    title: 'BEFORE WORK' | 'AFTER WORK',
    stageData: FieldSubmissionStagePayload
  ) => {
    const isBefore = title === 'BEFORE WORK';

    return (
      <div className="p-3.5 rounded-xl bg-[#040912] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
              isBefore ? 'text-amber-300' : 'text-[#00E599]'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            {title} ({stageData.uploadedCount})
          </span>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
              stageData.stageStatus === 'Photos Uploaded'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                : stageData.stageStatus === 'Photos Unavailable – Reason Recorded'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
            }`}
          >
            {stageData.stageStatus}
          </span>
        </div>

        {stageData.photos.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {stageData.photos.map((photo) => {
              const gpsRes = photo.gpsVerification?.verificationResult;
              const idxInCombined = combinedUploaded.findIndex((p) => p._id === photo._id);
              return (
                <div
                  key={photo._id}
                  className="rounded-xl bg-[#070E18] border border-white/10 overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLightbox(s._id, combinedUploaded, idxInCombined >= 0 ? idxInCombined : 0)
                    }
                    className="relative h-36 w-full bg-black group cursor-pointer overflow-hidden"
                  >
                    <AuthenticatedImage
                      src={photo.url || ''}
                      alt={photo.originalFileName || title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-xs font-bold text-white">
                      <Maximize2 className="w-4 h-4 text-[#00E599]" />
                      <span>Open Viewer</span>
                    </div>
                  </button>

                  <div className="p-2.5 space-y-1 text-[10px] font-mono">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 font-bold">
                        {photo.evidenceCategory || 'Site Evidence'}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold border ${
                          gpsRes === 'VERIFIED'
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                            : gpsRes === 'OUT_OF_RANGE_TESTING_ONLY'
                            ? 'bg-orange-500/15 border-orange-500/35 text-orange-300'
                            : gpsRes === 'REJECTED'
                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                            : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        }`}
                      >
                        {gpsRes === 'OUT_OF_RANGE_TESTING_ONLY'
                          ? 'OUT_OF_RANGE – TESTING ONLY'
                          : gpsRes || 'PENDING_ALIGNMENT'}
                      </span>
                    </div>

                    {photo.evidenceDescription && (
                      <div className="text-slate-300 font-sans">
                        Note: {photo.evidenceDescription}
                      </div>
                    )}

                    <div className="text-slate-400">
                      Captured:{' '}
                      <span className="text-slate-200">
                        {photo.capturedAt
                          ? new Date(photo.capturedAt).toLocaleString()
                          : 'N/A'}
                      </span>
                    </div>

                    <div className="text-slate-400">
                      GPS:{' '}
                      <span className="text-slate-200">
                        {photo.gpsLocation
                          ? `${photo.gpsLocation.latitude.toFixed(5)}, ${photo.gpsLocation.longitude.toFixed(5)} (±${
                              photo.gpsLocation.accuracyM != null
                                ? Math.round(photo.gpsLocation.accuracyM)
                                : '?'
                            } m)`
                          : 'Unavailable'}
                      </span>
                    </div>

                    <div className="text-slate-400">
                      Verified Ch.:{' '}
                      <span className="text-cyan-200">
                        {photo.gpsVerification?.matchedChainageText || 'Pending Alignment'}
                      </span>{' '}
                      • Offset:{' '}
                      <span className="text-slate-200">
                        {photo.gpsVerification?.distanceFromAlignmentM != null
                          ? `${photo.gpsVerification.distanceFromAlignmentM} m`
                          : 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : stageData.unavailableReason ? (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
            <div className="font-bold text-amber-200 flex items-center gap-1.5">
              <FileWarning className="w-3.5 h-3.5" />
              Official Photo Unavailable Reason:
            </div>
            <div className="text-white font-semibold">“{stageData.unavailableReason}”</div>
            {stageData.unavailableNotes && (
              <div className="text-slate-300 text-[11px]">{stageData.unavailableNotes}</div>
            )}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-[#070E18] border border-dashed border-rose-500/25 text-center text-xs font-mono text-slate-400">
            No {title.toLowerCase()} photo captured yet.
          </div>
        )}
      </div>
    );
  };

  return (
    <article className="rounded-2xl bg-[#070E18] border border-white/10 hover:border-cyan-500/30 transition overflow-hidden">
      {/* Collapsed Summary Row */}
      <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#040912] border border-white/15 font-mono text-xs font-bold text-white">
              {s.workDate}
            </span>
            <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 font-mono text-[10px] font-bold text-cyan-200">
              BOQ {s.boqSNo}
            </span>
            <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300">
              {s.side} • {s.lane}
            </span>
            <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[11px] text-cyan-200">
              Ch. {formatChainagePlus(s.fromChainageM)} – {formatChainagePlus(s.toChainageM)} ({formatQty(s.lengthM)} m)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-sm sm:text-base font-black text-white truncate">
              {s.activityShortName}
            </h3>
            {s.source === 'EXCEL_IMPORT' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200">
                Excel DPR Import
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                <User className="w-3.5 h-3.5 text-cyan-300" />
                <strong>{s.teamLeadName}</strong>
                <span className="font-mono text-[11px] text-slate-400">@{s.teamLeadUsername}</span>
              </span>
            )}
            {s.thicknessMm != null && (
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300">
                Thickness: {s.thicknessMm} mm
              </span>
            )}
          </div>

          {/* Status Indicators */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {renderWorkStatusBadge()}
            {renderPhotoComplianceBadge()}
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold ${
                s.gpsStatus === 'VERIFIED'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                  : s.gpsStatus === 'OUT_OF_RANGE_TESTING_ONLY'
                  ? 'bg-orange-500/15 border-orange-500/35 text-orange-300'
                  : s.gpsStatus === 'REJECTED'
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  : s.gpsStatus === 'PENDING_ALIGNMENT'
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
            >
              <LocateFixed className="w-3 h-3" />
              GPS:{' '}
              {s.gpsStatus === 'OUT_OF_RANGE_TESTING_ONLY'
                ? 'OUT_OF_RANGE – TESTING ONLY'
                : s.gpsStatus}
            </span>
            {renderChecklistBadge()}
          </div>
        </div>

        {/* Quantities & Actions */}
        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          <div className="grid grid-cols-4 gap-2 px-3 py-2 rounded-xl bg-[#040912] border border-white/10 text-center font-mono text-xs">
            <div>
              <span className="text-[9px] font-sans uppercase text-slate-400 block">Planned</span>
              <strong className="text-white">{formatQty(s.plannedQty)}</strong>
            </div>
            <div>
              <span className="text-[9px] font-sans uppercase text-slate-400 block">Achieved</span>
              <strong className="text-[#00E599]">{formatQty(s.actualAchievedQty)}</strong>
            </div>
            <div>
              <span className="text-[9px] font-sans uppercase text-slate-400 block">Pending</span>
              <strong className="text-amber-300">{formatQty(s.pendingQty)}</strong>
            </div>
            <div>
              <span className="text-[9px] font-sans uppercase text-slate-400 block">
                {s.unit}
              </span>
              <strong className="text-cyan-200">{s.achievementPercent.toFixed(1)}%</strong>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onCompare(s)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer transition"
            >
              <Columns2 className="w-3.5 h-3.5 text-cyan-300" />
              <span>Compare Before &amp; After</span>
            </button>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-bold text-cyan-200 cursor-pointer transition"
            >
              <span>{expanded ? 'Hide Details' : 'Expand Details'}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Section */}
      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-white/10 bg-[#050A14] space-y-4">
          {/* Engineering Details */}
          <div className="p-3.5 rounded-xl bg-[#040912] border border-white/10 space-y-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5" />
              Engineering Details ({s.measurementFormula} • {s.unit})
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs font-mono">
              <div className="p-2 rounded-lg bg-[#070E18] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Planned Chainage
                </span>
                <strong className="text-white">
                  {formatChainagePlus(s.plannedFromChainageM)} →{' '}
                  {formatChainagePlus(s.plannedToChainageM)}
                </strong>
              </div>
              <div className="p-2 rounded-lg bg-[#070E18] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Actual Chainage
                </span>
                <strong className="text-[#00E599]">
                  {s.actualFromChainageM != null && s.actualToChainageM != null
                    ? `${formatChainagePlus(s.actualFromChainageM)} → ${formatChainagePlus(
                        s.actualToChainageM
                      )}`
                    : 'Pending Actual'}
                </strong>
              </div>
              <div className="p-2 rounded-lg bg-[#070E18] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Length / Width / Depth
                </span>
                <strong className="text-slate-200">
                  {formatQty(s.actualLengthM ?? s.plannedLengthM)}m /{' '}
                  {s.actualWidthM ?? s.plannedWidthM ?? 'N/A'}m /{' '}
                  {s.actualDepthM ?? s.plannedDepthM ?? 'N/A'}m
                </strong>
              </div>
              <div className="p-2 rounded-lg bg-[#070E18] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Calculated / Planned
                </span>
                <strong className="text-slate-200">
                  {s.calculatedQty != null ? formatQty(s.calculatedQty) : '—'} /{' '}
                  {formatQty(s.plannedQty)}
                </strong>
              </div>
              <div className="p-2 rounded-lg bg-[#070E18] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Achieved / Pending
                </span>
                <strong className="text-[#00E599]">
                  {formatQty(s.actualAchievedQty)} /{' '}
                  <span className="text-amber-300">{formatQty(s.pendingQty)}</span>
                </strong>
              </div>
              <div className="p-2 rounded-lg bg-[#070E18] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Achievement %
                </span>
                <strong className="text-cyan-200">{s.achievementPercent.toFixed(2)}%</strong>
              </div>
            </div>

            {(s.plannedRemarks || s.actualRemarks || s.remarks) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2 rounded-lg bg-[#070E18] border border-white/10">
                  <span className="text-[9px] uppercase text-slate-400 block">
                    Morning Planned Remarks
                  </span>
                  <span className="text-slate-200">
                    {s.plannedRemarks || 'No morning remarks.'}
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-[#070E18] border border-white/10">
                  <span className="text-[9px] uppercase text-slate-400 block">
                    Evening Actual Remarks
                  </span>
                  <span className="text-slate-200">
                    {s.actualRemarks || s.remarks || 'No evening remarks.'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Photo Evidence BEFORE vs AFTER */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {renderPhotoStagePanel('BEFORE WORK', s.before)}
            {renderPhotoStagePanel('AFTER WORK', s.after)}
          </div>

          {/* Read-only BC / DBM Quality Inspection Checklist */}
          {s.checklist.required && (
            <div className="p-3.5 rounded-xl bg-[#040912] border border-white/10 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Read-Only {s.checklistTemplateKey} Quality Inspection Checklist
                </h4>
                {s.checklist.submittedChecklist?.headerData?.layerNumber && (
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200">
                    Layer No: {s.checklist.submittedChecklist.headerData.layerNumber}
                  </span>
                )}
              </div>

              {s.checklist.submittedChecklist ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-slate-400">
                    Submitted by{' '}
                    <strong className="text-white">
                      {s.checklist.submittedChecklist.submittedByName}
                    </strong>{' '}
                    {s.checklist.submittedChecklist.submittedAt
                      ? `on ${new Date(s.checklist.submittedChecklist.submittedAt).toLocaleString()}`
                      : ''}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {s.checklist.submittedChecklist.items.map((it) => (
                      <div
                        key={it.itemCode}
                        className="p-2.5 rounded-lg bg-[#070E18] border border-white/10 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono text-cyan-300">
                            [{it.section}] {it.itemCode}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                              it.status === 'YES'
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                                : it.status === 'NO'
                                ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                                : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                            }`}
                          >
                            {it.status}
                          </span>
                        </div>
                        <p className="text-slate-200">{it.questionText}</p>
                        {it.remarks && (
                          <p className="text-[11px] text-amber-200">Remark: {it.remarks}</p>
                        )}
                      </div>
                    ))}
                  </div>

                  {s.checklist.submittedChecklist.auditTrail.length > 0 && (
                    <div className="pt-2 border-t border-white/10 space-y-1 text-[11px] font-mono text-slate-300">
                      <div className="text-[10px] uppercase text-slate-400">
                        Checklist Audit Revisions (
                        {s.checklist.submittedChecklist.auditTrail.length})
                      </div>
                      {s.checklist.submittedChecklist.auditTrail.map((rev) => (
                        <div key={rev.revisionNumber}>
                          Rev #{rev.revisionNumber}: {rev.editedByName} ({rev.editedByRole}) —{' '}
                          {rev.editReason}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-[#070E18] border border-amber-500/25 text-xs font-mono text-amber-300">
                  {s.checklistTemplateKey} Quality Inspection Checklist is still pending Team Lead submission.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
};
