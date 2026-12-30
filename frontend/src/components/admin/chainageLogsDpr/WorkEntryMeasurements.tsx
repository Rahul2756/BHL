import React from 'react';
import { ChainageLogDetailResponse } from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { Calendar, CheckCircle2, Clock } from 'lucide-react';

interface WorkEntryMeasurementsProps {
  morningPlanned: ChainageLogDetailResponse['morningPlanned'];
  eveningActual: ChainageLogDetailResponse['eveningActual'];
}

export const WorkEntryMeasurements: React.FC<WorkEntryMeasurementsProps> = ({
  morningPlanned,
  eveningActual,
}) => {
  const formatTimestamp = (ts: string | null) =>
    ts ? new Date(ts).toLocaleString() : 'Not Available';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Section B: Morning Planned Work */}
      <div className="p-4 rounded-2xl bg-[#070E18] border border-blue-500/30 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-300" />
            <h4 className="text-xs font-black uppercase tracking-wider text-blue-300">
              B. Morning Planned Work
            </h4>
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            Submitted: {formatTimestamp(morningPlanned.submittedAt)}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
          <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
            <span className="text-[9px] font-sans uppercase text-slate-400 block">
              Planned From Ch.
            </span>
            <strong className="text-white">
              Ch. {formatChainagePlus(morningPlanned.fromChainageM)}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
            <span className="text-[9px] font-sans uppercase text-slate-400 block">
              Planned To Ch.
            </span>
            <strong className="text-white">
              Ch. {formatChainagePlus(morningPlanned.toChainageM)}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
            <span className="text-[9px] font-sans uppercase text-slate-400 block">
              Planned Length
            </span>
            <strong className="text-cyan-300">
              {morningPlanned.lengthM.toLocaleString('en-IN')} m
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
            <span className="text-[9px] font-sans uppercase text-slate-400 block">
              Planned Width
            </span>
            <strong className="text-white">
              {morningPlanned.widthM !== null ? `${morningPlanned.widthM} m` : 'Not Applicable'}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
            <span className="text-[9px] font-sans uppercase text-slate-400 block">
              Planned Depth
            </span>
            <strong className="text-white">
              {morningPlanned.depthM !== null ? `${morningPlanned.depthM} m` : 'Not Applicable'}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/30">
            <span className="text-[9px] font-sans uppercase text-blue-300 block">
              Planned Quantity
            </span>
            <strong className="text-blue-200 text-sm">
              {formatQty(morningPlanned.plannedQty, morningPlanned.unit)} {morningPlanned.unit}
            </strong>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10 text-xs">
          <span className="text-[10px] font-mono uppercase text-slate-400 block mb-0.5">
            Planned Remarks
          </span>
          <span className="text-slate-200">
            {morningPlanned.remarks || 'No planned remarks entered.'}
          </span>
        </div>
      </div>

      {/* Section C: Evening Actual Work */}
      <div className="p-4 rounded-2xl bg-[#070E18] border border-emerald-500/30 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#00E599]" />
            <h4 className="text-xs font-black uppercase tracking-wider text-[#00E599]">
              C. Evening Actual Work
            </h4>
          </div>
          <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {eveningActual.hasActualSubmission
              ? formatTimestamp(eveningActual.submittedAt)
              : 'Not Submitted Yet'}
          </span>
        </div>

        {!eveningActual.hasActualSubmission ? (
          <div className="p-4 rounded-xl bg-[#040912] border border-dashed border-white/15 text-xs font-mono text-amber-300 space-y-1">
            <div>Evening actual work has not been submitted yet (Awaiting Team Lead entry).</div>
            <div className="text-slate-400">
              Pending Balance: {formatQty(eveningActual.pendingQty, eveningActual.unit)}{' '}
              {eveningActual.unit}
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
              <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Actual From Ch.
                </span>
                <strong className="text-white">
                  {eveningActual.fromChainageM !== null
                    ? `Ch. ${formatChainagePlus(eveningActual.fromChainageM)}`
                    : 'Not Captured'}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Actual To Ch.
                </span>
                <strong className="text-white">
                  {eveningActual.toChainageM !== null
                    ? `Ch. ${formatChainagePlus(eveningActual.toChainageM)}`
                    : 'Not Captured'}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Actual Length
                </span>
                <strong className="text-cyan-300">
                  {eveningActual.lengthM !== null
                    ? `${eveningActual.lengthM.toLocaleString('en-IN')} m`
                    : 'Not Captured'}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Actual Width / Depth
                </span>
                <strong className="text-white">
                  {eveningActual.widthM !== null ? `${eveningActual.widthM}m` : '—'} /{' '}
                  {eveningActual.depthM !== null ? `${eveningActual.depthM}m` : '—'}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                <span className="text-[9px] font-sans uppercase text-[#00E599] block">
                  Achieved Qty ({eveningActual.achievementPercent}%)
                </span>
                <strong className="text-[#00E599] text-sm">
                  {formatQty(eveningActual.actualAchievedQty, eveningActual.unit)}{' '}
                  {eveningActual.unit}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <span className="text-[9px] font-sans uppercase text-amber-300 block">
                  Pending / Variance
                </span>
                <strong className="text-amber-200">
                  {formatQty(eveningActual.pendingQty, eveningActual.unit)} /{' '}
                  {eveningActual.varianceQty !== null
                    ? formatQty(eveningActual.varianceQty, eveningActual.unit)
                    : '0'}
                </strong>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#040912] border border-white/10 text-xs">
              <span className="text-[10px] font-mono uppercase text-slate-400 block mb-0.5">
                Actual Remarks
              </span>
              <span className="text-slate-200">
                {eveningActual.remarks || 'No actual remarks entered.'}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
