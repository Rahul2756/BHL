import React, { useState } from 'react';
import {
  ActivityUnit,
  ExecutiveActivityProgressItem,
  ExecutiveDailyTrendItem,
  ExecutiveMainMiscItem,
  ExecutiveSideItem,
  ExecutiveTeamLeadItem,
} from '../../types/bfhl';
import { formatChainageKm, formatInr, formatQty } from '../../utils/formatters';
import {
  BarChart3,
  Calendar,
  Compass,
  Layers,
  TrendingUp,
  Users,
  AlertCircle,
} from 'lucide-react';

interface ExecutiveChartsProps {
  mainVsMisc: ExecutiveMainMiscItem[];
  lhsVsRhs: ExecutiveSideItem[];
  dailyTrend: ExecutiveDailyTrendItem[];
  activitiesProgress: ExecutiveActivityProgressItem[];
  teamLeadPerformance: ExecutiveTeamLeadItem[];
}

type TrendMetricKey = 'INR' | 'Sqmt' | 'Cum' | 'MT' | 'ENTRIES';

export const ExecutiveCharts: React.FC<ExecutiveChartsProps> = ({
  mainVsMisc,
  lhsVsRhs,
  dailyTrend,
  activitiesProgress,
  teamLeadPerformance,
}) => {
  const [trendMetric, setTrendMetric] = useState<TrendMetricKey>('INR');
  const [activitySortMode, setActivitySortMode] = useState<'VALUE_PCT' | 'BOQ_VALUE'>('VALUE_PCT');

  // Compute daily trend bar scaling
  const getTrendValues = (d: ExecutiveDailyTrendItem): { planned: number; achieved: number; label: string } => {
    switch (trendMetric) {
      case 'Sqmt':
        return {
          planned: d.units.Sqmt.plannedQty,
          achieved: d.units.Sqmt.achievedQty,
          label: 'Sqmt',
        };
      case 'Cum':
        return {
          planned: d.units.Cum.plannedQty,
          achieved: d.units.Cum.achievedQty,
          label: 'Cum',
        };
      case 'MT':
        return {
          planned: d.units.MT.plannedQty,
          achieved: d.units.MT.achievedQty,
          label: 'MT',
        };
      case 'ENTRIES':
        return {
          planned: d.entryCount,
          achieved: d.completedCount,
          label: 'Entries',
        };
      case 'INR':
      default:
        return {
          planned: d.plannedValueInr,
          achieved: d.achievedValueInr,
          label: 'INR',
        };
    }
  };

  const maxTrendVal = Math.max(
    1,
    ...dailyTrend.map((d) => {
      const v = getTrendValues(d);
      return Math.max(v.planned, v.achieved);
    })
  );

  // Prepare Activity-wise chart items (filtered/top 10 meaningful activities)
  const visibleActivities = activitiesProgress.filter((a) => a.matchesFilter);
  const sortedChartActivities = [...visibleActivities]
    .sort((a, b) => {
      if (activitySortMode === 'VALUE_PCT') {
        if (b.boqProgressPct !== a.boqProgressPct) return b.boqProgressPct - a.boqProgressPct;
        if (b.plannedQty !== a.plannedQty) return b.plannedQty - a.plannedQty;
        return b.boqAmountInr - a.boqAmountInr;
      }
      return b.boqAmountInr - a.boqAmountInr;
    })
    .slice(0, 12);

  const maxTlSubmissions = Math.max(1, ...teamLeadPerformance.map((t) => t.totalSubmissions));

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Main vs Miscellaneous Progress */}
        <div className="p-5 rounded-2xl bg-[#08101E] border border-white/10 shadow-lg space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#00E599]" />
                <span>Main vs Miscellaneous Progress</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Financial BOQ weighting (Achieved ₹ / Applicable BOQ ₹) &amp; unit separation
              </p>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300">
              BOQ Weighted
            </span>
          </div>

          <div className="space-y-3.5">
            {mainVsMisc.map((item) => {
              const isMain = item.activityType === 'Main';
              const clampedPct = Math.min(100, item.boqValueProgressPct);
              return (
                <div
                  key={item.activityType}
                  className="p-3.5 rounded-xl bg-[#0C1628] border border-white/10 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          isMain
                            ? 'bg-emerald-500/20 text-[#00E599] border border-emerald-500/30'
                            : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                        }`}
                      >
                        {item.activityType}
                      </span>
                      <span className="text-xs font-semibold text-slate-300">
                        {item.activityCount} BOQ {item.activityCount === 1 ? 'item' : 'items'} •{' '}
                        {item.entryCount} {item.entryCount === 1 ? 'entry' : 'entries'}
                      </span>
                    </div>
                    <div className="text-right font-mono">
                      <span className="text-sm font-black text-white">
                        {item.boqValueProgressPct.toFixed(2)}%
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        {formatInr(item.achievedValueInr, 0)} / {formatInr(item.applicableBoqValueInr, 0)}
                      </span>
                    </div>
                  </div>

                  {/* Progress Track */}
                  <div className="w-full h-2.5 rounded-full bg-slate-900 border border-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isMain
                          ? 'bg-gradient-to-r from-[#00E599] to-emerald-400'
                          : 'bg-gradient-to-r from-cyan-400 to-blue-400'
                      }`}
                      style={{ width: `${clampedPct}%` }}
                    />
                  </div>

                  {/* Separated Units Grid */}
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono">
                    {(['Sqmt', 'Cum', 'MT'] as ActivityUnit[]).map((u) => {
                      const um = item.units[u];
                      return (
                        <div
                          key={u}
                          className="p-2 rounded-lg bg-black/30 border border-white/5"
                        >
                          <span className="text-[10px] font-bold text-slate-400 block">
                            {u} (BOQ: {formatQty(um.boqTargetQty, u)})
                          </span>
                          <span className="text-white font-semibold block mt-0.5">
                            Ach: <strong className="text-[#00E599]">{formatQty(um.achievedQty, u)}</strong>
                          </span>
                          <span className="text-slate-400 text-[10px] block">
                            Plan: {formatQty(um.plannedQty, u)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. LHS vs RHS Work Progress */}
        <div className="p-5 rounded-2xl bg-[#08101E] border border-white/10 shadow-lg space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Compass className="w-4 h-4 text-cyan-400" />
                <span>LHS vs RHS Work Progress</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Planned vs achieved by unit &amp; deduplicated linear work coverage
              </p>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-300">
              No Side BOQ Split
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {lhsVsRhs.map((sideItem) => {
              const isRhs = sideItem.side === 'RHS';
              const intervalLenKm = formatChainageKm(sideItem.boqIntervalLengthM);
              return (
                <div
                  key={sideItem.side}
                  className="p-3.5 rounded-xl bg-[#0C1628] border border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-white/10">
                    <span
                      className={`px-2.5 py-0.5 rounded-md font-mono font-bold text-xs ${
                        isRhs
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                          : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                      }`}
                    >
                      {sideItem.side} Carriageway
                    </span>
                    <span className="text-xs font-mono text-slate-300">
                      {sideItem.entryCount} {sideItem.entryCount === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>

                  {/* Linear Work Interval vs Deduplicated Execution */}
                  <div className="space-y-1.5 text-[11px] font-mono bg-black/30 p-2.5 rounded-lg border border-white/5">
                    <div className="flex justify-between">
                      <span className="text-slate-400">BOQ Repair Scope:</span>
                      <span className="text-white font-bold">
                        {sideItem.boqIntervalLengthM > 0 ? intervalLenKm : 'Not Defined'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Unique Planned Stretch:</span>
                      <span className="text-blue-300 font-semibold">
                        {formatChainageKm(sideItem.plannedDeduplicatedLengthM)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Unique Executed Stretch:</span>
                      <span className="text-[#00E599] font-semibold">
                        {formatChainageKm(sideItem.executedDeduplicatedLengthM)}
                      </span>
                    </div>
                  </div>

                  {/* Per-Unit Planned vs Achieved */}
                  <div className="space-y-1.5 text-[11px] font-mono">
                    {sideItem.units.map((u) => (
                      <div
                        key={u.unit}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white/5"
                      >
                        <span className="font-bold text-slate-300 w-11">{u.unit}</span>
                        <span className="text-slate-300">
                          Plan: <strong className="text-white">{formatQty(u.plannedQty, u.unit)}</strong>
                        </span>
                        <span className="text-[#00E599]">
                          Ach: <strong>{formatQty(u.achievedQty, u.unit)}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-slate-400 flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <span>
              BFHL BOQ defines combined quantities across LHS and RHS (except patch interval lengths: RHS 5.700 km, LHS 1.000 km). Unique chainage coverage merges overlaps across sequential layers.
            </span>
          </div>
        </div>
      </div>

      {/* 3. Daily Work Progress Trend */}
      <div className="p-5 rounded-2xl bg-[#08101E] border border-white/10 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#00E599]" />
              <span>Daily Work Progress Trend</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Chronological comparison of daily Planned vs Achieved work under active filters
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-[#0C1628] p-1 rounded-xl border border-white/10">
            {(
              [
                { key: 'INR', label: '₹ BOQ Value' },
                { key: 'Sqmt', label: 'Sqmt' },
                { key: 'Cum', label: 'Cum' },
                { key: 'MT', label: 'MT' },
                { key: 'ENTRIES', label: 'Submissions' },
              ] as { key: TrendMetricKey; label: string }[]
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setTrendMetric(m.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  trendMetric === m.key
                    ? 'bg-[#00E599] text-black'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {dailyTrend.length === 0 ? (
          <div className="py-10 text-center rounded-xl bg-black/25 border border-white/5 text-xs text-slate-400 flex flex-col items-center gap-2">
            <Calendar className="w-6 h-6 text-slate-600" />
            <span>No work entries recorded for the selected date range and filters.</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-4 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-blue-500/80 border border-blue-400" />
                {trendMetric === 'ENTRIES' ? 'Total Submissions' : 'Planned'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#00E599]" />
                {trendMetric === 'ENTRIES' ? 'Completed Entries' : 'Achieved'}
              </span>
            </div>

            <div className="overflow-x-auto pb-2">
              <div className="min-w-[420px] flex items-end gap-3 h-44 px-3 pt-6 pb-2 rounded-xl bg-[#050A14] border border-white/5">
                {dailyTrend.map((d) => {
                  const vals = getTrendValues(d);
                  const planPct = Math.max(vals.planned > 0 ? 4 : 0, (vals.planned / maxTrendVal) * 100);
                  const achPct = Math.max(vals.achieved > 0 ? 4 : 0, (vals.achieved / maxTrendVal) * 100);
                  const formatVal = (n: number) =>
                    trendMetric === 'INR'
                      ? formatInr(n, 0)
                      : trendMetric === 'ENTRIES'
                      ? String(n)
                      : `${formatQty(n, trendMetric)} ${trendMetric}`;

                  return (
                    <div
                      key={d.workDate}
                      className="flex-1 min-w-[74px] max-w-[140px] flex flex-col items-center gap-1.5 h-full justify-end group"
                      title={`${d.workDate}\nPlanned: ${formatVal(vals.planned)}\nAchieved: ${formatVal(vals.achieved)}`}
                    >
                      <div className="flex items-end gap-1.5 w-full justify-center flex-1">
                        <div className="w-5 sm:w-6 flex flex-col justify-end h-full">
                          <div
                            className="w-full rounded-t-md bg-blue-500/75 border border-blue-400/50 transition-all duration-300"
                            style={{ height: `${planPct}%` }}
                          />
                        </div>
                        <div className="w-5 sm:w-6 flex flex-col justify-end h-full">
                          <div
                            className="w-full rounded-t-md bg-[#00E599] transition-all duration-300"
                            style={{ height: `${achPct}%` }}
                          />
                        </div>
                      </div>
                      <div className="text-center font-mono leading-tight">
                        <span className="text-[10px] font-bold text-slate-200 block">
                          {d.workDate}
                        </span>
                        <span className="text-[9px] text-slate-400 block">
                          {formatVal(vals.achieved)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4 & 5: Activity-wise Progress + Team Lead-wise Performance Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Activity-wise Progress Chart */}
        <div className="p-5 rounded-2xl bg-[#08101E] border border-white/10 shadow-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#00E599]" />
                <span>Activity-wise Progress (Top {sortedChartActivities.length})</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Achieved vs BOQ Target percentage per BOQ S.No
              </p>
            </div>

            <div className="flex items-center gap-1 bg-[#0C1628] p-1 rounded-xl border border-white/10 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setActivitySortMode('VALUE_PCT')}
                className={`px-2 py-1 rounded-lg cursor-pointer ${
                  activitySortMode === 'VALUE_PCT'
                    ? 'bg-[#00E599] text-black'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                By Activity %
              </button>
              <button
                type="button"
                onClick={() => setActivitySortMode('BOQ_VALUE')}
                className={`px-2 py-1 rounded-lg cursor-pointer ${
                  activitySortMode === 'BOQ_VALUE'
                    ? 'bg-[#00E599] text-black'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                By BOQ ₹
              </button>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
            {sortedChartActivities.map((act) => {
              const barPct = Math.min(100, act.boqProgressPct);
              const plannedPct =
                act.boqTargetQty > 0 ? Math.min(100, (act.plannedQty / act.boqTargetQty) * 100) : 0;
              return (
                <div key={act.activityId} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-200 font-semibold truncate">
                      <span className="font-mono text-[#00E599] mr-1.5">#{act.boqSNo}</span>
                      {act.shortName}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                      <span className="text-slate-400">
                        {formatQty(act.achievedQty, act.unit)} / {formatQty(act.boqTargetQty, act.unit)}{' '}
                        {act.unit}
                      </span>
                      <span
                        className={`font-bold ${
                          act.isOverExecuted ? 'text-amber-300' : 'text-white'
                        }`}
                      >
                        {act.boqProgressPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="relative h-2 rounded-full bg-slate-900 border border-white/5 overflow-hidden">
                    {plannedPct > barPct && (
                      <div
                        className="absolute inset-y-0 left-0 bg-blue-500/35 rounded-full"
                        style={{ width: `${plannedPct}%` }}
                      />
                    )}
                    <div
                      className={`relative h-full rounded-full ${
                        act.isOverExecuted ? 'bg-amber-400' : 'bg-[#00E599]'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Team Lead-wise Performance Chart */}
        <div className="p-5 rounded-2xl bg-[#08101E] border border-white/10 shadow-lg space-y-4">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <span>Team Lead-wise Performance</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Submission mix (Completed / Partial / Planned) and Achieved BOQ Value across all active Team Leads
            </p>
          </div>

          {teamLeadPerformance.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No active Team Leads found.
            </div>
          ) : (
            <div className="space-y-3 max-h-[320px] overflow-y-auto pr-1">
              {teamLeadPerformance.map((tl) => {
                const scale = maxTlSubmissions > 0 ? (tl.totalSubmissions / maxTlSubmissions) * 100 : 0;
                const compW = tl.totalSubmissions > 0 ? (tl.completedEntries / tl.totalSubmissions) * scale : 0;
                const partW =
                  tl.totalSubmissions > 0 ? (tl.partiallyCompletedEntries / tl.totalSubmissions) * scale : 0;
                const planW = tl.totalSubmissions > 0 ? (tl.plannedEntries / tl.totalSubmissions) * scale : 0;

                return (
                  <div
                    key={tl.teamLeadId}
                    className="p-3 rounded-xl bg-[#0C1628] border border-white/10 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-bold text-white">{tl.fullName}</span>
                        <span className="font-mono text-[10px] text-slate-400 ml-2">@{tl.username}</span>
                      </div>
                      <div className="font-mono text-[11px] text-right">
                        <span className="text-[#00E599] font-bold">
                          {formatInr(tl.achievedValueInr, 0)}
                        </span>
                        <span className="text-slate-400 ml-2">
                          ({tl.totalSubmissions} {tl.totalSubmissions === 1 ? 'entry' : 'entries'})
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-2.5 rounded-full bg-slate-900 border border-white/5 overflow-hidden flex">
                      {compW > 0 && (
                        <div
                          className="h-full bg-[#00E599]"
                          style={{ width: `${compW}%` }}
                          title={`Completed: ${tl.completedEntries}`}
                        />
                      )}
                      {partW > 0 && (
                        <div
                          className="h-full bg-amber-400"
                          style={{ width: `${partW}%` }}
                          title={`Partial: ${tl.partiallyCompletedEntries}`}
                        />
                      )}
                      {planW > 0 && (
                        <div
                          className="h-full bg-blue-500"
                          style={{ width: `${planW}%` }}
                          title={`Planned Only: ${tl.plannedEntries}`}
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-400">
                      <span className="text-emerald-300">Completed: {tl.completedEntries}</span>
                      <span className="text-amber-300">Partial: {tl.partiallyCompletedEntries}</span>
                      <span className="text-blue-300">Planned: {tl.plannedEntries}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
