import React from 'react';
import { DprTeamLeadItem } from '../../../types/bfhl';
import { formatQty } from '../../../utils/formatters';

interface DprTeamLeadTableProps {
  teamLeads: DprTeamLeadItem[];
}

export const DprTeamLeadTable: React.FC<DprTeamLeadTableProps> = ({ teamLeads }) => {
  return (
    <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
      <div className="px-4 py-3 bg-[#040912] border-b border-white/10">
        <h4 className="text-xs font-black uppercase tracking-wider text-white">
          Team Lead-wise DPR Performance ({teamLeads.length} Active Accounts)
        </h4>
        <p className="text-[11px] text-slate-400">
          Includes all active Team Leads, including zero-submission accounts for accountability.
        </p>
      </div>

      {teamLeads.length === 0 ? (
        <div className="p-6 text-center text-xs font-mono text-slate-400">
          No active Team Lead accounts found.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                <th className="py-2.5 px-3">Team Lead Name</th>
                <th className="py-2.5 px-3 text-right">Activities</th>
                <th className="py-2.5 px-3 text-right">Submissions</th>
                <th className="py-2.5 px-3">Sqmt (Planned / Ach)</th>
                <th className="py-2.5 px-3">Cum (Planned / Ach)</th>
                <th className="py-2.5 px-3">MT (Planned / Ach)</th>
                <th className="py-2.5 px-3">Photo Compliance</th>
                <th className="py-2.5 px-3">GPS Status</th>
                <th className="py-2.5 px-3">Checklist Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {teamLeads.map((tl) => (
                <tr key={tl.teamLeadId} className="hover:bg-white/[0.03]">
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-white">{tl.fullName}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      @{tl.username}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-right text-slate-200">
                    {tl.activitiesAssignedCount}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-right">
                    <span className="font-bold text-white">{tl.submissionCount}</span>
                    {tl.submissionCount > 0 && (
                      <div className="text-[10px] text-slate-400">
                        C:{tl.completedCount} P:{tl.partialCount} Pl:{tl.plannedOnlyCount}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                    {formatQty(tl.units.Sqmt.plannedQty)} /{' '}
                    <strong className="text-[#00E599]">
                      {formatQty(tl.units.Sqmt.achievedQty)}
                    </strong>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                    {formatQty(tl.units.Cum.plannedQty)} /{' '}
                    <strong className="text-[#00E599]">
                      {formatQty(tl.units.Cum.achievedQty)}
                    </strong>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                    {formatQty(tl.units.MT.plannedQty)} /{' '}
                    <strong className="text-[#00E599]">
                      {formatQty(tl.units.MT.achievedQty)}
                    </strong>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                    <span className="text-[#00E599]">C:{tl.photoStatus.complete}</span>{' '}
                    <span className="text-amber-300">P:{tl.photoStatus.partial}</span>{' '}
                    <span className="text-rose-300">M:{tl.photoStatus.missing}</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                    <span className="text-[#00E599]">V:{tl.gpsStatus.verified}</span>{' '}
                    <span className="text-amber-300">PA:{tl.gpsStatus.pendingAlignment}</span>{' '}
                    <span className="text-rose-300">R:{tl.gpsStatus.rejected}</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                    <span className="text-[#00E599]">V:{tl.checklistStatus.verified}</span>{' '}
                    <span className="text-amber-300">P:{tl.checklistStatus.pending}</span>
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
