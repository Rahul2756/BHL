import React, { useState } from 'react';
import {
  ExecutiveActivityProgressItem,
  ExecutiveUnitMetrics,
} from '../../types/bfhl';
import { formatInr, formatQty } from '../../utils/formatters';
import { BoqProgressTable } from './BoqProgressTable';
import {
  AlertTriangle,
  Compass,
  IndianRupee,
  Layers,
  LayoutGrid,
  Route,
  Table2,
  TrendingUp,
} from 'lucide-react';

interface BoqBaselineSectionProps {
  corridorKm: number;
  workIntervalTotalKm: number;
  rhsIntervalKm: number;
  lhsIntervalKm: number;
  totalActivities: number;
  mainCount: number;
  miscCount: number;
  totalBoqValueInr: number;
  applicableBoqValueInr: number;
  filteredAchievedValueInr: number;
  boqValueProgressPct: number;
  unitSummaries: ExecutiveUnitMetrics[];
  activitiesProgress: ExecutiveActivityProgressItem[];
}

export const BoqBaselineSection: React.FC<BoqBaselineSectionProps> = ({
  corridorKm,
  workIntervalTotalKm,
  rhsIntervalKm,
  lhsIntervalKm,
  totalActivities,
  mainCount,
  miscCount,
  totalBoqValueInr,
  applicableBoqValueInr,
  filteredAchievedValueInr,
  boqValueProgressPct,
  unitSummaries,
  activitiesProgress,
}) => {
  const [viewMode, setViewMode] = useState<'CARDS' | 'TABLE'>('CARDS');
  const [groupFilter, setGroupFilter] = useState<'BOTH' | 'Main' | 'Miscellaneous'>('BOTH');

  const mainActivities = activitiesProgress.filter((a) => a.activityType === 'Main');
  const miscActivities = activitiesProgress.filter((a) => a.activityType === 'Miscellaneous');

  const renderActivityCard = (act: ExecutiveActivityProgressItem) => {
    const isMain = act.activityType === 'Main';
    const pctClamped = Math.min(100, act.boqProgressPct);
    const unitBadgeColor =
      act.unit === 'Sqmt'
        ? 'bg-emerald-500/15 border-emerald-500/30 text-[#00E599]'
        : act.unit === 'Cum'
        ? 'bg-purple-500/15 border-purple-500/30 text-purple-300'
        : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300';

    return (
      <div
        key={act.activityId}
        className={`p-4 rounded-2xl bg-[#071019] border transition-colors space-y-3 ${
          act.matchesFilter
            ? 'border-white/10 hover:border-emerald-500/35'
            : 'border-white/5 opacity-45'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[10px] font-bold text-[#00E599] shrink-0">
              #{act.boqSNo}
            </span>
            <h4
              className="text-xs sm:text-sm font-bold text-white leading-snug truncate"
              title={act.shortName}
            >
              {act.shortName}
            </h4>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${unitBadgeColor}`}
          >
            {act.unit}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              BOQ Target
            </span>
            <span className="text-lg sm:text-xl font-black font-mono text-white">
              {formatQty(act.boqTargetQty, act.unit)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              BOQ Progress
            </span>
            <span
              className={`text-sm font-black font-mono ${
                act.isOverExecuted
                  ? 'text-amber-300'
                  : act.boqProgressPct > 0
                  ? 'text-[#00E599]'
                  : 'text-slate-300'
              }`}
            >
              {act.boqProgressPct.toFixed(2)}%
            </span>
          </div>
        </div>

        <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
          <div
            className={`h-full rounded-full ${
              act.isOverExecuted
                ? 'bg-amber-400'
                : isMain
                ? 'bg-[#00E599]'
                : 'bg-cyan-400'
            }`}
            style={{ width: `${pctClamped}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-mono border-t border-white/5">
          <div>
            <span className="text-[9px] font-sans uppercase text-slate-400 block">Achieved</span>
            <span className="text-[#00E599] font-bold">
              {formatQty(act.achievedQty, act.unit)} {act.unit}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[9px] font-sans uppercase text-slate-400 block">Remaining</span>
            <span className="text-slate-200 font-semibold">
              {formatQty(act.boqRemainingQty, act.unit)} {act.unit}
            </span>
          </div>
        </div>

        {act.isOverExecuted && (
          <div className="text-[10px] font-mono text-amber-300 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span>+{formatQty(act.overExecutionQty, act.unit)} {act.unit} over BOQ</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="p-5 sm:p-6 rounded-2xl bg-[#060D17] border border-white/10 shadow-xl space-y-5">
      {/* Header matching Reference Screenshot 4 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5 text-[#00E599]" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              Total Project Scope &amp; BOQ Baseline
            </h3>
            <p className="text-[11px] text-slate-400">
              Work Program &amp; Contractual Bill of Quantities (Baharampore–Farakka NH-12)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs font-mono text-slate-200">
            <Route className="w-3.5 h-3.5 text-[#00E599]" />
            <span>NH-12:</span>
            <strong className="text-[#00E599]">{corridorKm.toFixed(3)} km</strong>
            <span className="text-slate-400">Total Corridor</span>
          </span>

          <div className="flex items-center gap-1 bg-[#0A1320] p-1 rounded-xl border border-white/10 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setViewMode('CARDS')}
              className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                viewMode === 'CARDS'
                  ? 'bg-[#00E599] text-black'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                viewMode === 'TABLE'
                  ? 'bg-[#00E599] text-black'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>BOQ Table &amp; CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* Top Executive KPI Cards Row (5 Core BFHL KPIs) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-xl bg-[#09121D] border border-white/10 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Project Corridor</span>
            <Route className="w-3.5 h-3.5 text-[#00E599]" />
          </span>
          <div className="text-lg sm:text-xl font-black font-mono text-white">
            {corridorKm.toFixed(3)} km
          </div>
          <div className="text-[10px] font-mono text-slate-400">Ch. 191+700 → 292+300</div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#09121D] border border-white/10 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>BOQ Work Intervals</span>
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
          </span>
          <div className="text-lg sm:text-xl font-black font-mono text-white">
            {workIntervalTotalKm.toFixed(3)} km
          </div>
          <div className="text-[10px] font-mono text-cyan-300">
            RHS {rhsIntervalKm.toFixed(3)} km • LHS {lhsIntervalKm.toFixed(3)} km
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#09121D] border border-white/10 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Total BOQ Activities</span>
            <Layers className="w-3.5 h-3.5 text-purple-400" />
          </span>
          <div className="text-lg sm:text-xl font-black font-mono text-white">
            {totalActivities}
          </div>
          <div className="text-[10px] font-mono text-slate-300">
            <span className="text-[#00E599] font-bold">{mainCount} Main</span> •{' '}
            <span className="text-cyan-300 font-bold">{miscCount} Miscellaneous</span>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#09121D] border border-white/10 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Total BOQ Value</span>
            <IndianRupee className="w-3.5 h-3.5 text-amber-400" />
          </span>
          <div className="text-base sm:text-lg font-black font-mono text-white truncate">
            {formatInr(totalBoqValueInr, 2)}
          </div>
          <div className="text-[10px] font-mono text-slate-400">
            Active 24 BOQ Contract Items
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-gradient-to-br from-[#091820] to-[#08221A] border border-[#00E599]/35 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#00E599] flex items-center justify-between">
            <span>BOQ Value Progress</span>
            <TrendingUp className="w-3.5 h-3.5" />
          </span>
          <div className="text-lg sm:text-xl font-black font-mono text-[#00E599]">
            {boqValueProgressPct.toFixed(2)}%
          </div>
          <div className="text-[10px] font-mono text-emerald-200/80 truncate">
            {formatInr(filteredAchievedValueInr, 0)} / {formatInr(applicableBoqValueInr, 0)}
          </div>
        </div>
      </div>

      {/* Separated BOQ Unit Group Cards (Sqmt / Cum / MT) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {unitSummaries.map((u) => (
          <div
            key={u.unit}
            className="p-3.5 rounded-xl bg-[#09121D] border border-white/10 flex flex-col justify-between space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[11px] font-bold text-white">
                Unit Group: {u.unit}
              </span>
              <span className="font-mono text-xs font-bold text-[#00E599]">
                {u.boqProgressPct.toFixed(2)}%
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5 text-[10px] font-mono">
              <div>
                <span className="text-slate-400 block">BOQ Target</span>
                <strong className="text-white">{formatQty(u.boqTargetQty, u.unit)}</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Planned</span>
                <strong className="text-blue-300">{formatQty(u.plannedQty, u.unit)}</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Achieved</span>
                <strong className="text-[#00E599]">{formatQty(u.achievedQty, u.unit)}</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Daily Pend</span>
                <strong className="text-amber-300">{formatQty(u.dailyPendingQty, u.unit)}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-400 block">BOQ Rem</span>
                <strong className="text-slate-200">{formatQty(u.boqRemainingQty, u.unit)}</strong>
              </div>
            </div>
          </div>
        ))}
      </div>

      {viewMode === 'TABLE' ? (
        <BoqProgressTable activities={activitiesProgress} />
      ) : (
        <div className="space-y-5">
          {/* Activity Group Sub-Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              {(
                [
                  { key: 'BOTH', label: `All 24 Activities (${activitiesProgress.length})` },
                  { key: 'Main', label: `Main Activities (${mainActivities.length})` },
                  { key: 'Miscellaneous', label: `Miscellaneous (${miscActivities.length})` },
                ] as const
              ).map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setGroupFilter(g.key)}
                  className={`px-3 py-1 rounded-xl border text-[11px] cursor-pointer transition-colors ${
                    groupFilter === g.key
                      ? 'bg-[#00E599]/15 border-[#00E599]/40 text-[#00E599]'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {(groupFilter === 'BOTH' || groupFilter === 'Main') && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider text-[#00E599]">
                  Main Activities ({mainActivities.length})
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Core Highway Pavement &amp; Milling Scope
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {mainActivities.map(renderActivityCard)}
              </div>
            </div>
          )}

          {(groupFilter === 'BOTH' || groupFilter === 'Miscellaneous') && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider text-cyan-300">
                  Miscellaneous Activities ({miscActivities.length})
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Shoulders, Shoulder Drainage, Additional Materials &amp; Median PCC
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {miscActivities.map(renderActivityCard)}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
