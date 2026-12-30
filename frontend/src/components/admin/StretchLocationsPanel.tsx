import React, { useState } from 'react';
import { ExecutiveWorkEntryItem, WorkPhoto } from '../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../utils/formatters';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle2,
  MapPin,
  X,
  AlertTriangle,
} from 'lucide-react';

interface StretchLocationsPanelProps {
  entries: ExecutiveWorkEntryItem[];
  alignmentAvailable: boolean;
  onOpenPhotos: (entryId: string, photos: WorkPhoto[], initialIndex: number) => void;
}

export const StretchLocationsPanel: React.FC<StretchLocationsPanelProps> = ({
  entries,
  alignmentAvailable,
  onOpenPhotos,
}) => {
  const [isVisible, setIsVisible] = useState(true);
  const [locatedEntry, setLocatedEntry] = useState<ExecutiveWorkEntryItem | null>(null);

  const renderGpsBadge = (entry: ExecutiveWorkEntryItem) => {
    if (entry.gpsStatus === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[#00E599] text-[10px] font-mono font-bold">
          <CheckCircle2 className="w-3 h-3" />
          <span>GPS Verified</span>
        </span>
      );
    }
    if (entry.gpsStatus === 'PENDING_ALIGNMENT') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-bold">
          <Clock className="w-3 h-3" />
          <span>Pending Alignment</span>
        </span>
      );
    }
    if (entry.gpsStatus === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-mono font-bold">
          <AlertTriangle className="w-3 h-3" />
          <span>GPS Rejected</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400 text-[10px] font-mono">
        <span>Location Unavailable</span>
      </span>
    );
  };

  return (
    <section className="rounded-2xl bg-[#070E18] border border-white/10 shadow-xl overflow-hidden">
      {/* Header matching Reference Screenshot 2 & 3 */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                DAILY WORK ENTRIES &amp; STRETCH LOCATIONS
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-mono font-bold text-[10px]">
                {entries.length} {entries.length === 1 ? 'Stretch' : 'Stretches'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Click Locate to inspect BFHL chainage &amp; GPS alignment status or View Photos to preview evidence
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsVisible((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
        >
          <span>{isVisible ? 'Hide' : 'Show'}</span>
          {isVisible ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {isVisible && (
        <div className="p-3 sm:p-4 max-h-[340px] overflow-y-auto space-y-2">
          {entries.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No daily work stretches match the selected date and filters.
            </div>
          ) : (
            entries.map((entry) => {
              const allUploaded = [...entry.beforePhotos, ...entry.afterPhotos];
              return (
                <div
                  key={entry._id}
                  className="p-3 rounded-xl bg-[#0A1320] hover:bg-[#0D1829] border border-white/10 flex flex-wrap items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs min-w-0">
                    <span className="font-mono text-slate-400 font-semibold">
                      {entry.workDate}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[11px] border ${
                        entry.activityType === 'Main'
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-[#00E599]'
                          : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                      }`}
                    >
                      #{entry.boqSNo} {entry.activityShortName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[11px] text-slate-300">
                      {entry.side} • {entry.lane}
                    </span>
                    <span className="font-mono text-slate-200 font-semibold">
                      Ch. {formatChainagePlus(entry.fromChainageM)} →{' '}
                      {formatChainagePlus(entry.toChainageM)}{' '}
                      <span className="text-slate-400 font-normal">({entry.lengthM} m)</span>
                    </span>
                    <span className="font-mono font-bold text-[#00E599]">
                      {formatQty(entry.achievedQty, entry.unit)} {entry.unit}
                    </span>
                    {entry.status === 'PLANNED' && (
                      <span className="text-[10px] font-mono text-blue-300">
                        (Plan: {formatQty(entry.plannedQty, entry.unit)} {entry.unit})
                      </span>
                    )}
                    {renderGpsBadge(entry)}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setLocatedEntry(entry)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-xs font-bold cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Locate</span>
                    </button>
                    <button
                      type="button"
                      disabled={allUploaded.length === 0}
                      onClick={() => {
                        if (allUploaded.length > 0) {
                          onOpenPhotos(entry._id, allUploaded, 0);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold ${
                        allUploaded.length > 0
                          ? 'bg-white/10 hover:bg-white/15 border-white/20 text-white cursor-pointer'
                          : 'bg-white/5 border-white/10 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>View Photos ({entry.totalUploadedPhotos})</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Stretch Location & Alignment Inspection Modal */}
      {locatedEntry && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0B111E] border border-cyan-500/30 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-cyan-400" />
                <h4 className="text-sm font-bold text-white">BFHL NH-12 Stretch Location</h4>
              </div>
              <button
                type="button"
                onClick={() => setLocatedEntry(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                <div className="text-slate-400 text-[10px] font-sans uppercase">
                  Activity &amp; Corridor Chainage
                </div>
                <div className="text-white font-bold text-sm font-sans">
                  #{locatedEntry.boqSNo} • {locatedEntry.activityShortName}
                </div>
                <div className="text-cyan-300">
                  {locatedEntry.side} • {locatedEntry.lane} • Ch.{' '}
                  {formatChainagePlus(locatedEntry.fromChainageM)} →{' '}
                  {formatChainagePlus(locatedEntry.toChainageM)} ({locatedEntry.lengthM} m)
                </div>
              </div>

              {locatedEntry.gpsStatus === 'PENDING_ALIGNMENT' ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 space-y-1 font-sans">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4" /> GPS Pending Alignment
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Device GPS coordinates were captured, but BFHL NH-12 corridor alignment geometry (`BFHL_ALIGNMENT_FILE_PATH`) is not yet configured.
                  </p>
                  {locatedEntry.beforePhotos[0]?.gpsLocation && (
                    <div className="font-mono text-[11px] text-white pt-1">
                      Lat: {locatedEntry.beforePhotos[0].gpsLocation.latitude.toFixed(6)}, Lon:{' '}
                      {locatedEntry.beforePhotos[0].gpsLocation.longitude.toFixed(6)}
                    </div>
                  )}
                </div>
              ) : locatedEntry.gpsStatus === 'VERIFIED' ? (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 space-y-1 font-sans">
                  <div className="font-bold text-[#00E599]">Location Verified Against Alignment</div>
                  {locatedEntry.gpsCoordinates && (
                    <div className="font-mono text-[11px]">
                      Lat: {locatedEntry.gpsCoordinates.latitude.toFixed(6)}, Lon:{' '}
                      {locatedEntry.gpsCoordinates.longitude.toFixed(6)}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-slate-300 font-sans space-y-1">
                  <div className="font-bold text-slate-200">Location Unavailable</div>
                  <p className="text-[11px] text-slate-400">
                    {alignmentAvailable
                      ? 'No GPS coordinates recorded on this entry.'
                      : 'No GPS coordinates captured on this entry and BFHL alignment GIS map is not configured.'}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setLocatedEntry(null)}
                className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-sans font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
