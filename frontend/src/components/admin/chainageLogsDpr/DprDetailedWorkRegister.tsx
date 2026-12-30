import React from 'react';
import { ChainageLogRecord } from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { Eye } from 'lucide-react';

interface DprDetailedWorkRegisterProps {
  records: ChainageLogRecord[];
  onSelectEntry: (entryId: string) => void;
}

export const DprDetailedWorkRegister: React.FC<DprDetailedWorkRegisterProps> = ({
  records,
  onSelectEntry,
}) => {
  return (
    <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
      <div className="px-4 py-3 bg-[#040912] border-b border-white/10">
        <h4 className="text-xs font-black uppercase tracking-wider text-white">
          Detailed Work Register ({records.length} Entries)
        </h4>
        <p className="text-[11px] text-slate-400">
          Every non-deleted record matching the active DPR date &amp; filters. Click Inspect for full photos, GPS, QC &amp; audit trail.
        </p>
      </div>

      {records.length === 0 ? (
        <div className="p-8 text-center text-xs font-mono text-slate-400">
          No work entries recorded for the selected DPR period and filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3 min-w-[160px]">Activity</th>
                <th className="py-2.5 px-3">Team Lead</th>
                <th className="py-2.5 px-3">Side</th>
                <th className="py-2.5 px-3">Lane</th>
                <th className="py-2.5 px-3 whitespace-nowrap">From Ch.</th>
                <th className="py-2.5 px-3 whitespace-nowrap">To Ch.</th>
                <th className="py-2.5 px-3 text-right">L (m)</th>
                <th className="py-2.5 px-3 text-right">W (m)</th>
                <th className="py-2.5 px-3 text-right">T (mm) / D (m)</th>
                <th className="py-2.5 px-3">Unit</th>
                <th className="py-2.5 px-3 text-right">Planned</th>
                <th className="py-2.5 px-3 text-right">Actual</th>
                <th className="py-2.5 px-3 min-w-[140px]">Remarks</th>
                <th className="py-2.5 px-3">Before Photo</th>
                <th className="py-2.5 px-3">After Photo</th>
                <th className="py-2.5 px-3">GPS</th>
                <th className="py-2.5 px-3">QC</th>
                <th className="py-2.5 px-3 text-right bfhl-no-print">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {records.map((r) => (
                <tr key={r._id} className="hover:bg-white/[0.03]">
                  <td className="py-2 px-3 font-mono text-white whitespace-nowrap">
                    {r.workDate}
                  </td>
                  <td className="py-2 px-3 font-semibold text-white">
                    {r.activityShortName}
                    {r.dprActivityLabel && r.dprActivityLabel !== r.activityShortName && (
                      <span className="block text-[10px] font-normal text-cyan-200/80">
                        DPR: {r.dprActivityLabel}
                      </span>
                    )}
                    <span className="block text-[10px] font-mono text-slate-400">
                      BOQ {r.boqSNo}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-slate-200 whitespace-nowrap">
                    <span>{r.teamLeadName}</span>
                    {r.source === 'EXCEL_IMPORT' && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[9px] font-mono text-cyan-300">
                        EXCEL
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 font-mono text-white">{r.side}</td>
                  <td className="py-2 px-3 font-mono text-slate-300">{r.lane}</td>
                  <td className="py-2 px-3 font-mono text-slate-200 whitespace-nowrap">
                    {formatChainagePlus(r.fromChainageM)}
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-200 whitespace-nowrap">
                    {formatChainagePlus(r.toChainageM)}
                  </td>
                  <td className="py-2 px-3 font-mono text-right text-slate-200">
                    {formatQty(r.lengthM)}
                  </td>
                  <td className="py-2 px-3 font-mono text-right text-slate-300">
                    {r.widthM != null ? formatQty(r.widthM) : 'N/A'}
                  </td>
                  <td className="py-2 px-3 font-mono text-right text-slate-300">
                    {r.thicknessMm != null
                      ? `${r.thicknessMm} mm`
                      : r.depthM != null
                      ? `${formatQty(r.depthM)} m`
                      : 'N/A'}
                  </td>
                  <td className="py-2 px-3 font-mono text-cyan-300">{r.unit}</td>
                  <td className="py-2 px-3 font-mono text-right text-white">
                    {formatQty(r.plannedQty)}
                  </td>
                  <td className="py-2 px-3 font-mono text-right font-bold text-[#00E599]">
                    {formatQty(r.actualAchievedQty)}
                  </td>
                  <td className="py-2 px-3 text-slate-300">
                    {r.remarks || <span className="text-slate-500">Not Captured</span>}
                  </td>
                  <td className="py-2 px-3 font-mono text-[10px] whitespace-nowrap text-slate-200">
                    {r.beforePhotoStatus}
                  </td>
                  <td className="py-2 px-3 font-mono text-[10px] whitespace-nowrap text-slate-200">
                    {r.afterPhotoStatus}
                  </td>
                  <td className="py-2 px-3 font-mono text-[10px] whitespace-nowrap text-slate-200">
                    {r.gpsStatus}
                  </td>
                  <td className="py-2 px-3 font-mono text-[10px] whitespace-nowrap text-slate-200">
                    {r.checklistStatus}
                  </td>
                  <td className="py-2 px-3 text-right bfhl-no-print">
                    <button
                      type="button"
                      onClick={() => onSelectEntry(r._id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-[10px] font-bold text-cyan-200"
                    >
                      <Eye className="w-3 h-3" />
                      Detail
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
