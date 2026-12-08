import React from 'react';
import { ActivityUnit, ExecutiveTeamLeadItem } from '../../types/bfhl';
import { formatInr, formatQty } from '../../utils/formatters';
import {
  Camera,
  CheckCircle2,
  Clock,
  FileCheck,
  History,
  MapPin,
  Users,
} from 'lucide-react';

interface TeamLeadPerformanceTableProps {
  teamLeads: ExecutiveTeamLeadItem[];
}

export const TeamLeadPerformanceTable: React.FC<TeamLeadPerformanceTableProps> = ({
  teamLeads,
}) => {
  return (
    <section className="rounded-2xl bg-[#08101E] border border-white/10 shadow-xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-400" />
            <span>Team Lead Performance &amp; Accountability ({teamLeads.length})</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Includes all active Team Leads (including zero-submission leads). GPS photos awaiting corridor alignment remain marked Pending Alignment.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#050A14] border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <th className="px-3 py-3">Team Lead</th>
              <th className="px-3 py-3 text-center">Submissions</th>
              <th className="px-3 py-3 text-center">Status Breakdown</th>
              <th className="px-3 py-3">Planned vs Achieved (By Unit)</th>
              <th className="px-3 py-3">Photo Compliance</th>
              <th className="px-3 py-3">GPS Capture Status</th>
              <th className="px-3 py-3">Checklists</th>
              <th className="px-3 py-3">Edit / Audit Trail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-xs">
            {teamLeads.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                  No active Team Lead accounts found.
                </td>
              </tr>
            ) : (
              teamLeads.map((tl) => (
                <tr key={tl.teamLeadId} className="hover:bg-white/[0.03] transition-colors">
                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <div className="font-bold text-white">{tl.fullName}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      @{tl.username} • {tl.email}
                    </div>
                    <div className="text-[10px] font-mono text-emerald-300 mt-0.5">
                      Achieved Value: {formatInr(tl.achievedValueInr, 0)}
                    </div>
                  </td>

                  <td className="px-3 py-3.5 text-center font-mono">
                    <span className="inline-flex items-center justify-center min-w-[36px] px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 font-black text-sm text-white">
                      {tl.totalSubmissions}
                    </span>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <div className="flex flex-wrap justify-center gap-1.5 font-mono text-[10px] font-bold">
                      <span className="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/30 text-blue-300">
                        Plan: {tl.plannedEntries}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">
                        Part: {tl.partiallyCompletedEntries}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[#00E599]">
                        Done: {tl.completedEntries}
                      </span>
                    </div>
                  </td>

                  <td className="px-3 py-3.5 min-w-[210px] font-mono text-[11px] space-y-1">
                    {(['Sqmt', 'Cum', 'MT'] as ActivityUnit[]).map((u) => {
                      const ub = tl.units[u];
                      const active = ub.plannedQty > 0 || ub.achievedQty > 0;
                      return (
                        <div
                          key={u}
                          className={`flex items-center justify-between gap-3 ${
                            active ? 'text-slate-200' : 'text-slate-500'
                          }`}
                        >
                          <span className="font-bold w-10">{u}:</span>
                          <span>P {formatQty(ub.plannedQty, u)}</span>
                          <span className={ub.achievedQty > 0 ? 'text-[#00E599] font-bold' : ''}>
                            A {formatQty(ub.achievedQty, u)}
                          </span>
                        </div>
                      );
                    })}
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap font-mono text-[11px] space-y-1">
                    <div className="flex items-center gap-1.5 text-slate-200">
                      <Camera className="w-3.5 h-3.5 text-cyan-400" />
                      <span>
                        {tl.photoCompliance.uploadedPhotos} photos • {tl.photoCompliance.unavailableReasons} unavail
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Complete: {tl.photoCompliance.complete} • Partial: {tl.photoCompliance.partial} • Missing: {tl.photoCompliance.missing}
                    </div>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap font-mono text-[11px] space-y-1">
                    {tl.gpsStatus.verifiedCount > 0 && (
                      <div className="inline-flex items-center gap-1 text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{tl.gpsStatus.verifiedCount} GPS Verified</span>
                      </div>
                    )}
                    <div className="inline-flex items-center gap-1 text-amber-300 block">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{tl.gpsStatus.pendingAlignmentCount} Pending Alignment</span>
                    </div>
                    <div className="inline-flex items-center gap-1 text-[10px] text-slate-400 block">
                      <MapPin className="w-3 h-3 inline mr-1" />
                      Entries w/ GPS: {tl.gpsStatus.entriesWithGps}
                    </div>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap font-mono text-[11px]">
                    <div className="inline-flex items-center gap-1.5 text-slate-200">
                      <FileCheck className="w-3.5 h-3.5 text-[#00E599]" />
                      <span>
                        {tl.checklistCompletion.completedCount} / {tl.checklistCompletion.requiredCount}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {tl.checklistCompletion.requiredCount === 0 ? 'None triggered' : 'QA Checklists'}
                    </div>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap font-mono text-[11px]">
                    <div className="inline-flex items-center gap-1.5 text-slate-200">
                      <History className="w-3.5 h-3.5 text-amber-400" />
                      <span>{tl.auditStats.totalEdits} edits</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Across {tl.auditStats.entriesEdited} {tl.auditStats.entriesEdited === 1 ? 'entry' : 'entries'}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
