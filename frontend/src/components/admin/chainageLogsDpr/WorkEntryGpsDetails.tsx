import React from 'react';
import { ChainageLogDetailResponse } from '../../../types/bfhl';
import { formatChainagePlus } from '../../../utils/formatters';
import { CheckCircle2, Clock, LocateFixed, ShieldAlert } from 'lucide-react';

interface WorkEntryGpsDetailsProps {
  gpsDetails: ChainageLogDetailResponse['gpsDetails'];
  fromChainageM: number;
  toChainageM: number;
}

export const WorkEntryGpsDetails: React.FC<WorkEntryGpsDetailsProps> = ({
  gpsDetails,
  fromChainageM,
  toChainageM,
}) => {
  const g = gpsDetails.primaryGps;

  return (
    <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
          <LocateFixed className="w-4 h-4" />
          E. GPS Verification Details
        </h4>
        {gpsDetails.status === 'VERIFIED' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-bold text-[#00E599]">
            <CheckCircle2 className="w-3 h-3" />
            VERIFIED
          </span>
        ) : gpsDetails.status === 'PENDING_ALIGNMENT' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono font-bold text-amber-300">
            <Clock className="w-3 h-3" />
            PENDING_ALIGNMENT (Not Verified)
          </span>
        ) : gpsDetails.status === 'OUT_OF_RANGE_TESTING_ONLY' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/35 text-[10px] font-mono font-bold text-orange-300">
            <ShieldAlert className="w-3 h-3" />
            OUT_OF_RANGE – TESTING ONLY
          </span>
        ) : gpsDetails.status === 'REJECTED' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-[10px] font-mono font-bold text-rose-300">
            <ShieldAlert className="w-3 h-3" />
            REJECTED
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-slate-400">
            Not Captured
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
        <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
          <span className="text-[9px] font-sans uppercase text-slate-400 block">Latitude</span>
          <strong className="text-white">
            {g ? g.latitude.toFixed(6) : 'Not Captured'}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
          <span className="text-[9px] font-sans uppercase text-slate-400 block">Longitude</span>
          <strong className="text-white">
            {g ? g.longitude.toFixed(6) : 'Not Captured'}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
          <span className="text-[9px] font-sans uppercase text-slate-400 block">Accuracy (m)</span>
          <strong className="text-cyan-300">
            {g && g.accuracyM !== null ? `±${Math.round(g.accuracyM)} m` : 'Not Available'}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
          <span className="text-[9px] font-sans uppercase text-slate-400 block">
            Entered Range
          </span>
          <strong className="text-white">
            Ch. {formatChainagePlus(fromChainageM)} – {formatChainagePlus(toChainageM)}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
          <span className="text-[9px] font-sans uppercase text-slate-400 block">
            Matched Chainage
          </span>
          <strong className="text-white">
            {g?.matchedChainageText || (g?.matchedChainageM !== null && g?.matchedChainageM !== undefined ? `Ch. ${formatChainagePlus(g.matchedChainageM)}` : 'Not Available')}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
          <span className="text-[9px] font-sans uppercase text-slate-400 block">
            Distance Offset
          </span>
          <strong className="text-white">
            {g && g.distanceFromAlignmentM !== null
              ? `${Math.round(g.distanceFromAlignmentM)} m`
              : 'Not Available'}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10 sm:col-span-2">
          <span className="text-[9px] font-sans uppercase text-slate-400 block">
            Verification Note
          </span>
          <span className="text-slate-300 text-[11px] font-sans">
            {g?.verificationNote || 'No GPS verification data available for this entry.'}
          </span>
        </div>
      </div>
    </div>
  );
};
