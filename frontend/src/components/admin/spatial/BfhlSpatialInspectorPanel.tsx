import React, { useState } from 'react';
import {
  SpatialSelection,
  SpatialWorkEntryItem,
  WorkPhoto,
} from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { PhotoLightboxModal } from '../../field/PhotoLightboxModal';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';

interface BfhlSpatialInspectorPanelProps {
  selection: SpatialSelection | null;
  recentEntries: SpatialWorkEntryItem[];
  onSelectEntry: (entry: SpatialWorkEntryItem) => void;
  onFocusChainage: (fromM: number, toM: number) => void;
  onQuickJump: (chainageM: number) => void;
  onClear: () => void;
}

const BFHL_QUICK_JUMPS = [
  { chainageM: 191700, label: 'Ch. 191+700', subtitle: 'Corridor Start • RHS #1' },
  { chainageM: 193400, label: 'Ch. 193+400', subtitle: 'LHS #7 Stretch' },
  { chainageM: 198200, label: 'Ch. 198+200', subtitle: 'RHS #15 Stretch' },
  { chainageM: 202500, label: 'Ch. 202+500', subtitle: 'CSV Alignment End' },
];

export const BfhlSpatialInspectorPanel: React.FC<BfhlSpatialInspectorPanelProps> = ({
  selection,
  recentEntries,
  onSelectEntry,
  onFocusChainage,
  onQuickJump,
  onClear,
}) => {
  const [lightboxState, setLightboxState] = useState<{
    entryId: string;
    photos: WorkPhoto[];
    initialIndex: number;
  } | null>(null);

  const renderGpsBadge = (
    gpsStatus: SpatialWorkEntryItem['gpsStatus'],
    accuracyM?: number | null
  ) => {
    if (gpsStatus === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-bold text-[#00E599]">
          <CheckCircle2 className="w-3 h-3" />
          VERIFIED{accuracyM != null ? ` (±${Math.round(accuracyM)}m)` : ''}
        </span>
      );
    }
    if (gpsStatus === 'PENDING_ALIGNMENT') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono font-bold text-amber-300">
          <Clock className="w-3 h-3" />
          PENDING ALIGNMENT
        </span>
      );
    }
    if (gpsStatus === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[10px] font-mono font-bold text-rose-300">
          <ShieldAlert className="w-3 h-3" />
          REJECTED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-400">
        Not Available
      </span>
    );
  };

  const renderPhotoBlock = (
    title: string,
    entryId: string,
    photos: WorkPhoto[],
    unavailReason: string | null,
    allPhotosForLightbox: WorkPhoto[],
    offsetIdx: number
  ) => (
    <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10 space-y-2">
      <div className="flex items-center justify-between text-[10px] font-mono">
        <span className="font-bold uppercase text-slate-300">{title}</span>
        <span className="text-slate-400">{photos.length} photo(s)</span>
      </div>
      {photos.length > 0 ? (
        <div className="grid grid-cols-2 gap-1.5">
          {photos.slice(0, 2).map((p, idx) => (
            <button
              key={p._id}
              type="button"
              onClick={() =>
                setLightboxState({
                  entryId,
                  photos: allPhotosForLightbox,
                  initialIndex: offsetIdx + idx,
                })
              }
              className="group relative rounded-lg overflow-hidden border border-white/10 hover:border-cyan-400/60 cursor-pointer aspect-video bg-slate-900"
            >
              <AuthenticatedImage
                src={
                  p.url ||
                  `/api/work-entries/${entryId}/photos/file/${encodeURIComponent(
                    p.storageKey || ''
                  )}`
                }
                alt={`${title} evidence`}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
            </button>
          ))}
        </div>
      ) : unavailReason ? (
        <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[10px] text-amber-200">
          Unavailable Reason: {unavailReason}
        </div>
      ) : (
        <div className="py-3 text-center text-[10px] font-mono text-slate-500">
          No Photo Available
        </div>
      )}
    </div>
  );

  return (
    <aside
      aria-label="Selected Section Inspector"
      className="w-full xl:w-[380px] shrink-0 rounded-2xl bg-[#070E18] border border-white/10 shadow-xl flex flex-col overflow-hidden"
    >
      {/* Header matching Screenshot 3 */}
      <div className="px-4 py-3 bg-[#050B14] border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <LocateFixed className="w-3.5 h-3.5 text-cyan-300" />
          </div>
          <div>
            <h3 className="text-xs font-black text-white leading-tight">
              Highway Section Inspector
            </h3>
            <p className="text-[10px] text-slate-400">
              Physical parameters, GPS proof &amp; execution audit
            </p>
          </div>
        </div>
        {selection && (
          <button
            type="button"
            onClick={onClear}
            title="Clear Selection"
            className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Body */}
      <div className="p-4 space-y-3.5 flex-1 overflow-y-auto max-h-[600px]">
        {!selection ? (
          <div className="space-y-4">
            <div className="p-5 rounded-xl bg-[#040912] border border-dashed border-white/15 text-center space-y-2">
              <MapPin className="w-6 h-6 text-cyan-300 mx-auto" />
              <div className="text-xs font-bold text-white">
                No Highway Section Selected
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Click any strip segment, BOQ interval, or 2D GIS road segment, or jump to a benchmark chainage below.
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                QUICK CORRIDOR JUMPS:
              </div>
              <div className="grid grid-cols-2 gap-2">
                {BFHL_QUICK_JUMPS.map((j) => (
                  <button
                    key={j.chainageM}
                    type="button"
                    onClick={() => onQuickJump(j.chainageM)}
                    className="p-2.5 rounded-xl bg-[#040912] hover:bg-white/5 border border-white/10 text-left cursor-pointer transition-colors"
                  >
                    <div className="text-xs font-mono font-bold text-cyan-300">{j.label}</div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{j.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {recentEntries.length > 0 && (
              <div className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Quick Select Logged Entry ({recentEntries.length})
                </div>
                <div className="space-y-1.5">
                  {recentEntries.slice(0, 6).map((e) => (
                    <button
                      key={e._id}
                      type="button"
                      onClick={() => onSelectEntry(e)}
                      className="w-full text-left p-2.5 rounded-xl bg-[#040912] hover:bg-white/5 border border-white/10 transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-white truncate">
                          #{e.boqSNo} {e.activityShortName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-white/5 text-[9px] font-mono text-cyan-300 shrink-0">
                          {e.stripState}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                        <span>
                          {e.side} • {e.lane} • Ch. {formatChainagePlus(e.fromChainageM)}–
                          {formatChainagePlus(e.toChainageM)}
                        </span>
                        <span>{e.workDate}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : selection.kind === 'INTERVAL' ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#040912] border border-cyan-500/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-300">
                  OFFICIAL BOQ INTERVAL • {selection.interval.side} #{selection.interval.slNo}
                </span>
                <span className="text-[11px] font-mono text-white font-bold">
                  {selection.interval.lengthM.toLocaleString('en-IN')} m
                </span>
              </div>
              <div className="text-sm font-black font-mono text-white">
                Ch. {formatChainagePlus(selection.interval.fromChainageM)} → Ch.{' '}
                {formatChainagePlus(selection.interval.toChainageM)}
              </div>
              <div className="text-[11px] text-slate-400">
                Source: <span className="text-slate-200 font-mono">BFHL_BOQ01.xlsx ({selection.interval.side} final)</span>
              </div>

              <div className="pt-1 flex items-center justify-between gap-2">
                <span
                  className={`text-[10px] font-mono font-bold ${
                    selection.interval.withinAlignmentCoverage
                      ? 'text-[#00E599]'
                      : 'text-amber-300'
                  }`}
                >
                  {selection.interval.withinAlignmentCoverage
                    ? '✓ Inside GPS Alignment Coverage'
                    : '⚠ Outside GPS CSV Bounds'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onFocusChainage(
                      selection.interval.fromChainageM,
                      selection.interval.toChainageM
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-[10px] font-bold cursor-pointer"
                >
                  <Navigation className="w-3 h-3" />
                  Locate
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200">
              BOQ repair stretch defines baseline eligible locations. Specific activity assignments for each interval await official confirmation.
            </div>

            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Overlapping Field Submissions ({selection.overlappingEntries.length})
              </div>
              {selection.overlappingEntries.length === 0 ? (
                <div className="p-3 rounded-xl bg-[#040912] border border-white/10 text-center text-[11px] font-mono text-slate-500">
                  No submissions overlapping this BOQ interval yet.
                </div>
              ) : (
                selection.overlappingEntries.map((e) => (
                  <button
                    key={e._id}
                    type="button"
                    onClick={() => onSelectEntry(e)}
                    className="w-full text-left p-2.5 rounded-xl bg-[#040912] hover:bg-white/5 border border-white/10 cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-white">
                      <span>
                        #{e.boqSNo} {e.activityShortName}
                      </span>
                      <span className="text-[10px] font-mono text-[#00E599]">{e.stripState}</span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {e.workDate} • {e.lane} • {formatQty(e.achievedQty, e.unit)} /{' '}
                      {formatQty(e.plannedQty, e.unit)} {e.unit}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : selection.kind === 'ENTRY' ? (
          (() => {
            const e = selection.entry;
            const combinedPhotos = [...e.beforePhotos, ...e.afterPhotos];
            return (
              <div className="space-y-3">
                {/* Activity + Chainage Summary */}
                <div className="p-3.5 rounded-xl bg-[#040912] border border-cyan-500/30 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-mono text-cyan-300 uppercase">
                        #{e.boqSNo} • {e.activityType} • {e.unit}
                      </span>
                      <h4 className="text-sm font-black text-white leading-snug">
                        {e.activityShortName}
                      </h4>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${
                        e.stripState === 'COMPLETED'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                          : e.stripState === 'PARTIAL'
                          ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                          : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                      }`}
                    >
                      {e.status}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs font-mono pt-1 border-t border-white/10">
                    <div>
                      <div className="text-white font-bold">
                        {e.isLinearApplicable
                          ? `Ch. ${formatChainagePlus(e.fromChainageM)} → ${formatChainagePlus(e.toChainageM)}`
                          : 'Direct Material Supply'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {e.side} • Lane {e.lane} •{' '}
                        {e.isLinearApplicable ? `${e.lengthM} m` : 'Non-linear MT'}
                      </div>
                    </div>
                    {e.isLinearApplicable && e.withinAlignmentCoverage ? (
                      <button
                        type="button"
                        onClick={() => onFocusChainage(e.fromChainageM, e.toChainageM)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-[10px] font-bold cursor-pointer"
                      >
                        <Navigation className="w-3 h-3" />
                        Focus
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[9px] font-mono text-amber-300">
                        <AlertTriangle className="w-3 h-3" />
                        No CSV Map
                      </span>
                    )}
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                    <span className="text-[9px] font-sans uppercase text-slate-400 block">
                      Work Date
                    </span>
                    <strong className="text-white">{e.workDate}</strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                    <span className="text-[9px] font-sans uppercase text-slate-400 flex items-center gap-1">
                      <User className="w-2.5 h-2.5" /> Team Lead
                    </span>
                    <strong className="text-white truncate block">{e.teamLeadName}</strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                    <span className="text-[9px] font-sans uppercase text-slate-400 block">
                      Planned Qty
                    </span>
                    <strong className="text-blue-300">
                      {formatQty(e.plannedQty, e.unit)} {e.unit}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                    <span className="text-[9px] font-sans uppercase text-slate-400 block">
                      Achieved Qty
                    </span>
                    <strong className="text-[#00E599]">
                      {formatQty(e.achievedQty, e.unit)} {e.unit}
                    </strong>
                  </div>
                </div>

                {/* GPS Verification Details */}
                <div className="p-3 rounded-xl bg-[#040912] border border-white/10 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono font-bold uppercase text-slate-300 flex items-center gap-1">
                      <LocateFixed className="w-3.5 h-3.5 text-cyan-300" />
                      GPS Verification
                    </span>
                    {renderGpsBadge(e.gpsStatus, e.realGpsMarker?.accuracyM)}
                  </div>
                  {e.realGpsMarker ? (
                    <div className="text-[10px] font-mono text-slate-300 space-y-0.5">
                      <div>
                        Lat/Lon: {e.realGpsMarker.latitude.toFixed(6)},{' '}
                        {e.realGpsMarker.longitude.toFixed(6)}
                      </div>
                      <div className="text-slate-400">
                        Source: {e.realGpsMarker.source.replace('_', ' ')}
                        {e.realGpsMarker.matchedChainageM !== null
                          ? ` • Matched Ch. ${formatChainagePlus(e.realGpsMarker.matchedChainageM)}`
                          : ''}
                        {e.realGpsMarker.distanceFromAlignmentM !== null
                          ? ` (${Math.round(e.realGpsMarker.distanceFromAlignmentM)}m offset)`
                          : ''}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[10px] font-mono text-slate-500">
                      No device GPS coordinates captured on photos or work entry.
                    </div>
                  )}
                </div>

                {/* Checklist Status */}
                <div className="p-3 rounded-xl bg-[#040912] border border-white/10 flex items-center justify-between text-xs">
                  <span className="text-[10px] font-mono font-bold uppercase text-slate-300 flex items-center gap-1.5">
                    <ClipboardCheck className="w-3.5 h-3.5 text-cyan-300" />
                    QA Checklist ({e.checklistTemplateKey || 'N/A'})
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
                      e.checklistStatus === 'VERIFIED'
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                        : e.checklistStatus === 'PENDING'
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    {e.checklistStatus === 'NOT_REQUIRED'
                      ? 'Not Required'
                      : e.checklistStatus}
                  </span>
                </div>

                {/* Photographic Proof (Reuses AuthenticatedImage + PhotoLightboxModal) */}
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-cyan-300" />
                    Photographic Proof ({e.totalUploadedPhotos})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {renderPhotoBlock(
                      'Before Photo',
                      e._id,
                      e.beforePhotos,
                      e.beforeUnavailableReason,
                      combinedPhotos,
                      0
                    )}
                    {renderPhotoBlock(
                      'After Photo',
                      e._id,
                      e.afterPhotos,
                      e.afterUnavailableReason,
                      combinedPhotos,
                      e.beforePhotos.length
                    )}
                  </div>
                </div>

                {e.remarks && (
                  <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10 text-[11px] text-slate-300">
                    <span className="text-[9px] font-mono uppercase text-slate-500 block">
                      Site Remarks
                    </span>
                    {e.remarks}
                  </div>
                )}
              </div>
            );
          })()
        ) : null}
      </div>

      {lightboxState && (
        <PhotoLightboxModal
          isOpen={true}
          onClose={() => setLightboxState(null)}
          entryId={lightboxState.entryId}
          photos={lightboxState.photos}
          initialIndex={lightboxState.initialIndex}
        />
      )}
    </aside>
  );
};
