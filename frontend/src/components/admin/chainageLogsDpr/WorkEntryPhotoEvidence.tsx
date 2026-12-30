import React from 'react';
import { ChainageLogDetailResponse, WorkPhoto } from '../../../types/bfhl';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { AlertTriangle, Camera, CheckCircle2, Clock } from 'lucide-react';

interface WorkEntryPhotoEvidenceProps {
  entryId: string;
  photos: ChainageLogDetailResponse['photos'];
  onOpenLightbox: (photos: WorkPhoto[], initialIndex: number) => void;
}

export const WorkEntryPhotoEvidence: React.FC<WorkEntryPhotoEvidenceProps> = ({
  entryId,
  photos,
  onOpenLightbox,
}) => {
  const combinedPhotos = [...photos.before.uploaded, ...photos.after.uploaded];

  const renderGpsPill = (photo: WorkPhoto) => {
    const res = photo.gpsVerification?.verificationResult;
    if (res === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[9px] font-mono font-bold text-[#00E599]">
          <CheckCircle2 className="w-2.5 h-2.5" />
          VERIFIED
        </span>
      );
    }
    if (res === 'OUT_OF_RANGE_TESTING_ONLY') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-500/15 border border-orange-500/35 text-[9px] font-mono font-bold text-orange-300">
          <AlertTriangle className="w-2.5 h-2.5" />
          OUT_OF_RANGE – TESTING ONLY
        </span>
      );
    }
    if (res === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[9px] font-mono font-bold text-rose-300">
          <AlertTriangle className="w-2.5 h-2.5" />
          REJECTED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[9px] font-mono font-bold text-amber-300">
        <Clock className="w-2.5 h-2.5" />
        PENDING ALIGNMENT
      </span>
    );
  };

  const renderPanel = (
    title: string,
    stageData: ChainageLogDetailResponse['photos']['before'],
    offsetIdx: number
  ) => (
    <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-black uppercase text-white flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 text-cyan-300" />
          {title}
        </span>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
            stageData.status === 'UPLOADED'
              ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
              : stageData.status === 'NOT_AVAILABLE'
              ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
          }`}
        >
          {stageData.status === 'UPLOADED'
            ? `${stageData.uploaded.length} Uploaded`
            : stageData.status === 'NOT_AVAILABLE'
            ? 'Not Available'
            : 'Missing'}
        </span>
      </div>

      {stageData.uploaded.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {stageData.uploaded.map((p, idx) => (
            <div
              key={p._id}
              className="rounded-xl bg-[#040912] border border-white/10 overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => onOpenLightbox(combinedPhotos, offsetIdx + idx)}
                className="aspect-video w-full overflow-hidden bg-slate-900 cursor-pointer group"
              >
                <AuthenticatedImage
                  src={
                    p.url ||
                    `/api/work-entries/${entryId}/photos/file/${encodeURIComponent(
                      p.storageKey || ''
                    )}`
                  }
                  alt={`${title} photo ${idx + 1}`}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              </button>
              <div className="p-2.5 space-y-1 text-[10px] font-mono">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-cyan-300 font-bold">{p.photoType}</span>
                  {renderGpsPill(p)}
                </div>
                <div className="text-slate-400">
                  Captured: {p.capturedAt ? new Date(p.capturedAt).toLocaleString() : 'Not Captured'}
                </div>
                {p.gpsLocation ? (
                  <div className="text-slate-300">
                    GPS: {p.gpsLocation.latitude.toFixed(6)}, {p.gpsLocation.longitude.toFixed(6)}
                    {p.gpsLocation.accuracyM !== null && p.gpsLocation.accuracyM !== undefined
                      ? ` (±${Math.round(p.gpsLocation.accuracyM)}m)`
                      : ''}
                  </div>
                ) : (
                  <div className="text-slate-500">GPS: Not Captured</div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : stageData.status === 'NOT_AVAILABLE' ? (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 space-y-1">
          <div className="font-bold">Unavailable Reason: {stageData.unavailableReason}</div>
          {stageData.unavailableNotes && (
            <div className="text-amber-300/80">Notes: {stageData.unavailableNotes}</div>
          )}
        </div>
      ) : (
        <div className="py-6 rounded-xl bg-[#040912] border border-dashed border-white/10 text-center text-xs font-mono text-slate-400">
          Missing — No {title.toLowerCase()} uploaded.
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-2">
      <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
        D. Before and After Photo Evidence
      </h4>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {renderPanel('Before Work Photos', photos.before, 0)}
        {renderPanel('After Work Photos', photos.after, photos.before.uploaded.length)}
      </div>
    </div>
  );
};
