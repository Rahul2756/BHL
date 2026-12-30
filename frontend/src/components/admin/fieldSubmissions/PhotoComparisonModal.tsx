import React, { useEffect, useState } from 'react';
import {
  FieldSubmissionCardItem,
  FieldSubmissionStagePayload,
} from '../../../types/bfhl';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  FileWarning,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface PhotoComparisonModalProps {
  submission: FieldSubmissionCardItem | null;
  onClose: () => void;
}

export const PhotoComparisonModal: React.FC<PhotoComparisonModalProps> = ({
  submission,
  onClose,
}) => {
  const [beforeIdx, setBeforeIdx] = useState(0);
  const [afterIdx, setAfterIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    setBeforeIdx(0);
    setAfterIdx(0);
    setZoom(1);
    setIsFullscreen(false);
  }, [submission?._id]);

  useEffect(() => {
    if (!submission) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submission, onClose]);

  if (!submission) return null;

  const renderGpsBadge = (res?: string | null) => {
    if (res === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-bold text-[#00E599]">
          <CheckCircle2 className="w-3 h-3" /> VERIFIED
        </span>
      );
    }
    if (res === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[10px] font-mono font-bold text-rose-300">
          <AlertTriangle className="w-3 h-3" /> REJECTED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono font-bold text-amber-300">
        <Clock className="w-3 h-3" /> PENDING_ALIGNMENT
      </span>
    );
  };

  const renderStageColumn = (
    title: string,
    stageData: FieldSubmissionStagePayload,
    idx: number,
    setIdx: React.Dispatch<React.SetStateAction<number>>,
    accentClass: string
  ) => {
    const list = stageData.photos;
    const safeIdx = list.length > 0 ? Math.min(idx, list.length - 1) : 0;
    const activePhoto = list[safeIdx] || null;

    return (
      <div className="p-4 rounded-2xl bg-[#040912] border border-white/10 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`text-xs font-black uppercase tracking-wider ${accentClass}`}>
            {title} ({stageData.uploadedCount})
          </span>
          <span className="text-[10px] font-mono text-slate-300 px-2 py-0.5 rounded bg-white/5 border border-white/10">
            {stageData.stageStatus}
          </span>
        </div>

        {activePhoto ? (
          <>
            <div className="relative h-64 sm:h-80 rounded-xl bg-black border border-white/10 overflow-auto flex items-center justify-center">
              <div
                style={{
                  transform: `scale(${zoom})`,
                  transition: 'transform 0.15s ease-out',
                }}
                className="w-full h-full flex items-center justify-center"
              >
                <AuthenticatedImage
                  src={activePhoto.url || ''}
                  alt={activePhoto.originalFileName || title}
                  className="max-h-full max-w-full object-contain"
                />
              </div>

              {list.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label={`Previous ${title} photo`}
                    onClick={() =>
                      setIdx((prev) => (prev > 0 ? prev - 1 : list.length - 1))
                    }
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/75 border border-white/20 text-white hover:bg-black cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Next ${title} photo`}
                    onClick={() =>
                      setIdx((prev) => (prev < list.length - 1 ? prev + 1 : 0))
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/75 border border-white/20 text-white hover:bg-black cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 text-[10px] font-mono text-slate-200 border border-white/15">
                    {safeIdx + 1} / {list.length}
                  </span>
                </>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#070E18] border border-white/10 space-y-1.5 text-[11px] font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 font-bold">
                  {activePhoto.evidenceCategory || 'Site Evidence'}
                </span>
                {renderGpsBadge(activePhoto.gpsVerification?.verificationResult)}
              </div>
              {activePhoto.evidenceDescription && (
                <div className="text-slate-300 font-sans">
                  Description: {activePhoto.evidenceDescription}
                </div>
              )}
              <div className="text-slate-400">
                Captured:{' '}
                <span className="text-slate-200">
                  {activePhoto.capturedAt
                    ? new Date(activePhoto.capturedAt).toLocaleString()
                    : 'N/A'}
                </span>
              </div>
              <div className="text-slate-400">
                GPS:{' '}
                <span className="text-slate-200">
                  {activePhoto.gpsLocation
                    ? `${activePhoto.gpsLocation.latitude.toFixed(6)}, ${activePhoto.gpsLocation.longitude.toFixed(6)} (±${
                        activePhoto.gpsLocation.accuracyM != null
                          ? Math.round(activePhoto.gpsLocation.accuracyM)
                          : '?'
                      } m)`
                    : 'Not Captured'}
                </span>
              </div>
              <div className="text-slate-400">
                Matched Ch.:{' '}
                <span className="text-cyan-200">
                  {activePhoto.gpsVerification?.matchedChainageText || 'Pending Alignment'}
                </span>{' '}
                • Offset:{' '}
                <span className="text-slate-200">
                  {activePhoto.gpsVerification?.distanceFromAlignmentM != null
                    ? `${activePhoto.gpsVerification.distanceFromAlignmentM} m`
                    : 'N/A'}
                </span>
              </div>
            </div>
          </>
        ) : stageData.unavailableReason ? (
          <div className="h-64 sm:h-80 rounded-xl bg-amber-500/10 border border-amber-500/30 p-5 flex flex-col items-center justify-center text-center gap-2">
            <FileWarning className="w-8 h-8 text-amber-300" />
            <div className="text-xs font-bold uppercase text-amber-200">
              Official Photo Unavailable Reason Recorded
            </div>
            <p className="text-sm font-semibold text-white max-w-sm">
              “{stageData.unavailableReason}”
            </p>
            {stageData.unavailableNotes && (
              <p className="text-xs text-slate-300">{stageData.unavailableNotes}</p>
            )}
          </div>
        ) : (
          <div className="h-64 sm:h-80 rounded-xl bg-[#070E18] border border-dashed border-rose-500/30 p-5 flex flex-col items-center justify-center text-center gap-2 text-slate-400">
            <Camera className="w-8 h-8 text-rose-300/70" />
            <div className="text-xs font-mono font-bold text-rose-300">
              No {title.toLowerCase()} photo captured yet
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-2 sm:p-5 bg-black/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Before and After Photo Comparison"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-[#070F1C] border border-cyan-500/35 shadow-2xl flex flex-col overflow-hidden ${
          isFullscreen
            ? 'w-screen h-screen rounded-none max-w-none max-h-none'
            : 'w-full max-w-6xl max-h-[92vh] rounded-2xl'
        }`}
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-[#040912] border-b border-white/10">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200">
                <Columns2 className="w-3.5 h-3.5" />
                BEFORE vs AFTER COMPARISON
              </span>
              <span className="text-xs font-mono text-slate-400">
                {submission.workDate} • {submission.side} ({submission.lane}) • Ch.{' '}
                {formatChainagePlus(submission.fromChainageM)} →{' '}
                {formatChainagePlus(submission.toChainageM)}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-white mt-1">
              {submission.activityShortName} — Achieved{' '}
              {formatQty(submission.actualAchievedQty)} / {formatQty(submission.plannedQty)}{' '}
              {submission.unit}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-white/5 border border-white/10 rounded-lg p-0.5">
              <button
                type="button"
                aria-label="Zoom out comparison"
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                disabled={zoom <= 0.75}
                className="p-1.5 rounded hover:bg-white/10 text-slate-300 disabled:opacity-30 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="px-2 py-1 text-xs font-mono text-slate-300 cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Zoom in comparison"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                disabled={zoom >= 3}
                className="p-1.5 rounded hover:bg-white/10 text-slate-300 disabled:opacity-30 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Reset comparison zoom"
                onClick={() => setZoom(1)}
                className="p-1.5 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-slate-200 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Comparison Modal"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        {/* Two Side-by-Side Comparison Panels */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderStageColumn(
            'BEFORE WORK',
            submission.before,
            beforeIdx,
            setBeforeIdx,
            'text-amber-300'
          )}
          {renderStageColumn(
            'AFTER WORK',
            submission.after,
            afterIdx,
            setAfterIdx,
            'text-[#00E599]'
          )}
        </div>
      </div>
    </div>
  );
};
