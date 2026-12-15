import React, { useMemo, useState } from 'react';
import { DprActivityItem } from '../../../types/bfhl';
import { formatQty } from '../../../utils/formatters';
import { Search } from 'lucide-react';

interface DprActivityTableProps {
  activities: DprActivityItem[];
  mode: 'SINGLE_DAY' | 'OVERALL';
}

export const DprActivityTable: React.FC<DprActivityTableProps> = ({
  activities,
  mode,
}) => {
  const [search, setSearch] = useState('');
  const [onlyPlannedOrActive, setOnlyPlannedOrActive] = useState(false);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((a) => {
      if (onlyPlannedOrActive && a.entryCount === 0) return false;
      if (!q) return true;
      return (
        a.shortName.toLowerCase().includes(q) ||
        a.boqSNo.toLowerCase().includes(q) ||
        a.unit.toLowerCase().includes(q)
      );
    });
  }, [activities, search, onlyPlannedOrActive]);

  const renderStatus = (status: DprActivityItem['status']) => {
    if (status === 'Completed') {
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-bold text-[#00E599]">
          Completed
        </span>
      );
    }
    if (status === 'Partially Completed') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono font-bold text-amber-300">
          Partially Completed
        </span>
      );
    }
    if (status === 'Planned') {
      return (
        <span className="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-[10px] font-mono font-bold text-blue-300">
          Planned
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-400">
        Not Planned
      </span>
    );
  };

  return (
    <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#040912] border-b border-white/10">
        <div>
          <h4 className="text-xs font-black uppercase tracking-wider text-white">
            Activity-wise DPR Progress ({visibleRows.length} / {activities.length})
          </h4>
          <p className="text-[11px] text-slate-400">
            Daily Plan Balance is tracked separately from Cumulative BOQ Remaining. Units are never combined.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 bfhl-no-print">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyPlannedOrActive}
              onChange={(e) => setOnlyPlannedOrActive(e.target.checked)}
              className="rounded border-white/20 bg-[#070E18]"
            />
            Planned / Active Only
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter activity or S.No..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#070E18] border border-white/15 text-xs text-white placeholder-slate-500"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
              <th className="py-2.5 px-3">BOQ S.No.</th>
              <th className="py-2.5 px-3 min-w-[200px]">Activity Name</th>
              <th className="py-2.5 px-3">Type</th>
              <th className="py-2.5 px-3">Unit</th>
              <th className="py-2.5 px-3 text-right">BOQ Target</th>
              <th className="py-2.5 px-3 text-right">Planned Qty</th>
              <th className="py-2.5 px-3 text-right">Achieved Qty</th>
              <th className="py-2.5 px-3 text-right">Daily Balance</th>
              {mode === 'OVERALL' && (
                <th className="py-2.5 px-3 text-right">BOQ Remaining</th>
              )}
              <th className="py-2.5 px-3 text-right">Plan Ach %</th>
              {mode === 'OVERALL' && (
                <th className="py-2.5 px-3 text-right">BOQ Progress %</th>
              )}
              <th className="py-2.5 px-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {visibleRows.map((a) => (
              <tr key={a.activityId} className="hover:bg-white/[0.03]">
                <td className="py-2 px-3 font-mono text-cyan-200">{a.boqSNo}</td>
                <td className="py-2 px-3 font-semibold text-white">{a.shortName}</td>
                <td className="py-2 px-3 text-slate-300">{a.activityType}</td>
                <td className="py-2 px-3 font-mono text-cyan-300">{a.unit}</td>
                <td className="py-2 px-3 font-mono text-right text-slate-300">
                  {formatQty(a.boqTargetQty)}
                </td>
                <td className="py-2 px-3 font-mono text-right text-white">
                  {formatQty(a.plannedQty)}
                </td>
                <td className="py-2 px-3 font-mono text-right font-bold text-[#00E599]">
                  {formatQty(a.achievedQty)}
                </td>
                <td className="py-2 px-3 font-mono text-right text-amber-300">
                  {formatQty(a.dailyBalanceQty)}
                </td>
                {mode === 'OVERALL' && (
                  <td className="py-2 px-3 font-mono text-right text-cyan-200">
                    {formatQty(a.boqRemainingQty)}
                  </td>
                )}
                <td className="py-2 px-3 font-mono text-right text-slate-200">
                  {a.achievementPct.toFixed(1)}%
                </td>
                {mode === 'OVERALL' && (
                  <td className="py-2 px-3 font-mono text-right text-slate-200">
                    {a.boqProgressPct.toFixed(2)}%
                  </td>
                )}
                <td className="py-2 px-3 whitespace-nowrap">{renderStatus(a.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
