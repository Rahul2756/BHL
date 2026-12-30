import React, { useMemo, useState } from 'react';
import {
  ActivityUnit,
  DailyAnalyticsActivityItem,
  DailyAnalyticsSeriesPoint,
  ProjectScheduleSummary,
} from '../../../types/bfhl';
import { formatChainageKm, formatQty } from '../../../utils/formatters';
import {
  Activity as ActivityIcon,
  BarChart3,
  Clock,
  Compass,
  GitBranch,
  TrendingUp,
} from 'lucide-react';

interface DailyAnalyticsChartsProps {
  activities: DailyAnalyticsActivityItem[];
  dailySeries: DailyAnalyticsSeriesPoint[];
  schedule: ProjectScheduleSummary;
  selectedActivityId: string;
  onSelectActivityId: (activityId: string) => void;
  dateRangeLabel: string;
}

type BarSeriesMode = 'UNIT_SQMT' | 'UNIT_CUM' | 'UNIT_MT' | string;

export const DailyAnalyticsCharts: React.FC<DailyAnalyticsChartsProps> = ({
  activities,
  dailySeries,
  schedule,
  selectedActivityId,
  onSelectActivityId,
  dateRangeLabel,
}) => {
  const [barMode, setBarMode] = useState<BarSeriesMode>('UNIT_SQMT');
  const [sCurveTabMode, setSCurveTabMode] = useState<'DAILY' | 'MILESTONES'>('DAILY');
  const [completionMetricMode, setCompletionMetricMode] = useState<'QUANTITY' | 'LINEAR'>('QUANTITY');
  const [sideCompareMode, setSideCompareMode] = useState<'QUANTITY' | 'LINEAR'>('QUANTITY');
  const [hoverDayIdx, setHoverDayIdx] = useState<number | null>(null);
  const [hoverFullIdx, setHoverFullIdx] = useState<number | null>(null);

  const visibleActivities = useMemo(
    () => activities.filter((a) => a.matchesFilter),
    [activities]
  );

  // Prioritize activities with recorded entries for quick selection pills
  const selectorActivities = useMemo(() => {
    const withWork = visibleActivities.filter((a) => a.plannedQty > 0 || a.achievedQty > 0);
    return withWork.length > 0 ? withWork.slice(0, 6) : visibleActivities.slice(0, 6);
  }, [visibleActivities]);

  const activeFocusAct = useMemo(() => {
    return (
      activities.find((a) => a.activityId === selectedActivityId) ||
      selectorActivities[0] ||
      visibleActivities[0] ||
      activities[0]
    );
  }, [activities, selectedActivityId, selectorActivities, visibleActivities]);

  // -------------------------------------------------------------------------
  // Panel A (Screenshot 3 Left): Planned vs Actual Daily Progress Bars
  // -------------------------------------------------------------------------
  const barSeriesMeta = useMemo(() => {
    if (barMode === 'UNIT_SQMT' || barMode === 'UNIT_CUM' || barMode === 'UNIT_MT') {
      const unit: ActivityUnit =
        barMode === 'UNIT_SQMT' ? 'Sqmt' : barMode === 'UNIT_CUM' ? 'Cum' : 'MT';
      const points = dailySeries.map((d) => ({
        workDate: d.workDate,
        planned: d.units[unit].plannedQty,
        achieved: d.units[unit].achievedQty,
        balance: d.units[unit].balanceQty,
      }));
      return { unit, label: `All ${unit}`, points };
    }
    const act = activities.find((a) => a.activityId === barMode);
    const unit: ActivityUnit = act?.unit || 'Sqmt';
    const points = dailySeries.map((d) => {
      const ba = d.byActivity[barMode];
      return {
        workDate: d.workDate,
        planned: ba?.plannedQty || 0,
        achieved: ba?.achievedQty || 0,
        balance: ba?.balanceQty || 0,
      };
    });
    return { unit, label: act ? `#${act.boqSNo} ${act.shortName}` : unit, points };
  }, [barMode, dailySeries, activities]);

  const maxBarVal = Math.max(
    1,
    ...barSeriesMeta.points.map((p) => Math.max(p.planned, p.achieved, p.balance))
  );

  // -------------------------------------------------------------------------
  // Panel B & Bottom S-Curve (Screenshot 3 Right & Screenshot 5)
  // -------------------------------------------------------------------------
  const sCurveSeries = useMemo(() => {
    const actId = activeFocusAct?.activityId;
    if (!actId) return [];
    return dailySeries.map((d) => {
      const ba = d.byActivity[actId];
      return {
        workDate: d.workDate,
        plannedPct: ba?.cumPlannedPct ?? 0,
        achievedPct: ba?.cumAchievedPct ?? 0,
        cumPlannedQty: ba?.cumPlannedQty ?? 0,
        cumAchievedQty: ba?.cumAchievedQty ?? 0,
      };
    });
  }, [dailySeries, activeFocusAct]);

  const sCurveMaxPct = Math.max(
    100,
    ...sCurveSeries.map((pt) => Math.max(pt.plannedPct, pt.achievedPct))
  );

  const renderSvgSCurve = (
    width: number,
    height: number,
    showForecast: boolean,
    hoverIdx: number | null,
    onHoverIdx: (idx: number | null) => void
  ) => {
    const padL = 42;
    const padR = showForecast && activeFocusAct?.forecastedFinishDate ? 78 : 24;
    const padT = 18;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const totalPts = sCurveSeries.length + (showForecast && activeFocusAct?.forecastedFinishDate ? 1 : 0);
    const xFor = (i: number) => {
      if (totalPts <= 1) return padL + plotW / 2;
      return padL + (i / (totalPts - 1)) * plotW;
    };
    const yFor = (pct: number) => padT + plotH - (Math.min(sCurveMaxPct, Math.max(0, pct)) / sCurveMaxPct) * plotH;

    const plannedPath = sCurveSeries
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(pt.plannedPct).toFixed(1)}`)
      .join(' ');
    const achievedPath = sCurveSeries
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(pt.achievedPct).toFixed(1)}`)
      .join(' ');

    const lastIdx = sCurveSeries.length - 1;
    const lastPt = lastIdx >= 0 ? sCurveSeries[lastIdx] : null;
    const hasForecastPt = Boolean(
      showForecast && lastPt && activeFocusAct?.forecastedFinishDate && lastPt.achievedPct < 100
    );

    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none overflow-visible"
      >
        {/* Horizontal Grid Lines */}
        {[0, 20, 40, 60, 80, 100].map((pct) => {
          const y = yFor(pct);
          return (
            <g key={pct}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="rgba(148,163,184,0.12)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 text-[9px] font-mono"
              >
                {pct}%
              </text>
            </g>
          );
        })}

        {/* Lines */}
        {sCurveSeries.length > 1 && (
          <>
            <path d={plannedPath} fill="none" stroke="#60A5FA" strokeWidth="2.2" />
            <path d={achievedPath} fill="none" stroke="#F87171" strokeWidth="2.4" />
          </>
        )}

        {/* Dotted Empirical Forecast Projection (only when positive pace exists) */}
        {hasForecastPt && lastPt && (
          <>
            <line
              x1={xFor(lastIdx)}
              y1={yFor(lastPt.achievedPct)}
              x2={xFor(sCurveSeries.length)}
              y2={yFor(100)}
              stroke="#FB7185"
              strokeWidth="2"
              strokeDasharray="5 5"
            />
            <circle
              cx={xFor(sCurveSeries.length)}
              cy={yFor(100)}
              r="4.5"
              fill="#0B111E"
              stroke="#FB7185"
              strokeWidth="2"
            />
            <text
              x={xFor(sCurveSeries.length)}
              y={height - 8}
              textAnchor="middle"
              className="fill-rose-300 text-[9px] font-mono"
            >
              {activeFocusAct?.forecastedFinishDate}
            </text>
          </>
        )}

        {/* Points & X Labels */}
        {sCurveSeries.map((pt, i) => {
          const cx = xFor(i);
          const cyP = yFor(pt.plannedPct);
          const cyA = yFor(pt.achievedPct);
          const isHovered = hoverIdx === i;

          return (
            <g
              key={pt.workDate}
              onMouseEnter={() => onHoverIdx(i)}
              onMouseLeave={() => onHoverIdx(null)}
              className="cursor-pointer"
            >
              {isHovered && (
                <line
                  x1={cx}
                  y1={padT}
                  x2={cx}
                  y2={padT + plotH}
                  stroke="rgba(255,255,255,0.22)"
                  strokeDasharray="3 3"
                />
              )}
              <circle
                cx={cx}
                cy={cyP}
                r={isHovered ? 5 : 3.5}
                fill="#0B111E"
                stroke="#60A5FA"
                strokeWidth="2"
              />
              <circle
                cx={cx}
                cy={cyA}
                r={isHovered ? 5.5 : 4}
                fill="#0B111E"
                stroke="#F87171"
                strokeWidth="2.2"
              />
              {(i === 0 || i === sCurveSeries.length - 1 || sCurveSeries.length <= 6 || i % Math.ceil(sCurveSeries.length / 5) === 0) && (
                <text
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-slate-400 text-[9px] font-mono"
                >
                  {pt.workDate.slice(5)}
                </text>
              )}
            </g>
          );
        })}

        {/* Latest Actual % Callout Badge */}
        {lastPt && (
          <g transform={`translate(${xFor(lastIdx)}, ${Math.max(18, yFor(lastPt.achievedPct) - 18)})`}>
            <rect
              x="-20"
              y="-10"
              width="40"
              height="16"
              rx="4"
              fill="#EF4444"
            />
            <text
              x="0"
              y="1"
              textAnchor="middle"
              className="fill-white text-[9px] font-mono font-bold"
            >
              {lastPt.achievedPct.toFixed(1)}%
            </text>
          </g>
        )}
      </svg>
    );
  };

  // Activity-wise completion & LHS/RHS list (active first, up to 8 cleanly scrollable)
  const sortedComparisonList = useMemo(() => {
    return [...visibleActivities].sort((a, b) => {
      const aHas = a.plannedQty > 0 || a.achievedQty > 0 ? 0 : 1;
      const bHas = b.plannedQty > 0 || b.achievedQty > 0 ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return b.boqProgressPct - a.boqProgressPct;
    });
  }, [visibleActivities]);

  const activeFocusPoint =
    hoverFullIdx !== null && sCurveSeries[hoverFullIdx]
      ? sCurveSeries[hoverFullIdx]
      : sCurveSeries.length > 0
      ? sCurveSeries[sCurveSeries.length - 1]
      : null;

  return (
    <div className="space-y-5">
      {/* =====================================================================
          SECTION 3 (Screenshot 3): Planned vs Actual Daily Progress + S-Curve
          ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Planned vs Actual Daily Progress Grouped Bar Chart */}
        <section className="p-5 rounded-2xl bg-[#070E18] border border-white/10 shadow-xl space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#00E599]" />
                <span>Planned vs Actual Daily Progress</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Comparing daily planned targets, actual achieved, and pending balance ({dateRangeLabel})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 bg-[#0C1628] p-1 rounded-xl border border-white/10 text-[10px] font-bold">
              {(
                [
                  { id: 'UNIT_SQMT', label: 'Sqmt' },
                  { id: 'UNIT_CUM', label: 'Cum' },
                  { id: 'UNIT_MT', label: 'MT' },
                ] as const
              ).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setBarMode(u.id)}
                  className={`px-2 py-1 rounded-lg cursor-pointer ${
                    barMode === u.id ? 'bg-[#00E599] text-black' : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {u.label}
                </button>
              ))}
              {selectorActivities.slice(0, 3).map((a) => (
                <button
                  key={a.activityId}
                  type="button"
                  onClick={() => setBarMode(a.activityId)}
                  className={`px-2 py-1 rounded-lg cursor-pointer truncate max-w-[95px] ${
                    barMode === a.activityId
                      ? 'bg-cyan-400 text-black'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                  title={a.shortName}
                >
                  {a.shortName}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded bg-indigo-500" />
                Planned Target
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded bg-cyan-400" />
                Actual Achieved
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded bg-amber-500" />
                Pending / Balance
              </span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              {barSeriesMeta.label} ({barSeriesMeta.unit})
            </span>
          </div>

          {barSeriesMeta.points.length === 0 ? (
            <div className="h-52 rounded-xl bg-[#050A14] border border-white/5 flex items-center justify-center text-xs text-slate-400">
              No daily records available for the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto pb-1">
              <div className="min-w-[360px] h-52 px-3 pt-6 pb-2 rounded-xl bg-[#050A14] border border-white/5 flex items-end gap-4">
                {barSeriesMeta.points.map((pt) => {
                  const pH = Math.max(pt.planned > 0 ? 6 : 0, (pt.planned / maxBarVal) * 100);
                  const aH = Math.max(pt.achieved > 0 ? 6 : 0, (pt.achieved / maxBarVal) * 100);
                  const bH = Math.max(pt.balance > 0 ? 6 : 0, (pt.balance / maxBarVal) * 100);

                  return (
                    <div
                      key={pt.workDate}
                      className="flex-1 min-w-[78px] max-w-[140px] h-full flex flex-col items-center justify-end gap-1.5"
                      title={`${pt.workDate}\nPlanned: ${formatQty(pt.planned, barSeriesMeta.unit)}\nAchieved: ${formatQty(pt.achieved, barSeriesMeta.unit)}\nPending: ${formatQty(pt.balance, barSeriesMeta.unit)}`}
                    >
                      <div className="w-full flex-1 flex items-end justify-center gap-1">
                        <div className="w-3.5 sm:w-4 h-full flex items-end">
                          <div
                            className="w-full rounded-t bg-indigo-500"
                            style={{ height: `${pH}%` }}
                          />
                        </div>
                        <div className="w-3.5 sm:w-4 h-full flex items-end">
                          <div
                            className="w-full rounded-t bg-cyan-400"
                            style={{ height: `${aH}%` }}
                          />
                        </div>
                        <div className="w-3.5 sm:w-4 h-full flex items-end">
                          <div
                            className="w-full rounded-t bg-amber-500"
                            style={{ height: `${bH}%` }}
                          />
                        </div>
                      </div>
                      <div className="font-mono text-center leading-tight">
                        <span className="text-[10px] font-bold text-slate-300 block">
                          {pt.workDate.slice(5)}
                        </span>
                        <span className="text-[9px] text-cyan-300 block">
                          {formatQty(pt.achieved, barSeriesMeta.unit)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Right: S-Curve Planned vs Actual (Execution To-Date) */}
        <section className="p-5 rounded-2xl bg-[#070E18] border border-white/10 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-cyan-400" />
                <span>S-Curve: Planned vs Actual (Execution To-Date)</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Activity: <strong className="text-white">#{activeFocusAct?.boqSNo} {activeFocusAct?.shortName}</strong> ({activeFocusAct?.unit})
              </p>
            </div>

            <div className="flex items-center gap-1 bg-[#0C1628] p-1 rounded-xl border border-white/10 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setSCurveTabMode('DAILY')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  sCurveTabMode === 'DAILY' ? 'bg-blue-500 text-white' : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                Daily ({sCurveSeries.length}d)
              </button>
              <button
                type="button"
                onClick={() => setSCurveTabMode('MILESTONES')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  sCurveTabMode === 'MILESTONES' ? 'bg-blue-500 text-white' : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                Milestones
              </button>
            </div>
          </div>

          {/* Activity Switcher Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {selectorActivities.map((a) => (
              <button
                key={a.activityId}
                type="button"
                onClick={() => onSelectActivityId(a.activityId)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                  activeFocusAct?.activityId === a.activityId
                    ? 'bg-blue-500/20 border-blue-400 text-blue-300'
                    : 'bg-[#0C1628] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                #{a.boqSNo} {a.shortName}
              </button>
            ))}
          </div>

          {sCurveTabMode === 'MILESTONES' && !schedule.isConfigured ? (
            <div className="h-44 rounded-xl bg-[#050A14] border border-white/5 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-400">
              <Clock className="w-5 h-5 text-amber-400" />
              <span className="font-semibold text-amber-300">Project Milestones Not Configured</span>
              <span className="text-[11px] text-slate-500">
                Set Project Start &amp; Target Completion dates in BFHL Project Master to display schedule milestones.
              </span>
            </div>
          ) : sCurveSeries.length === 0 ? (
            <div className="h-44 rounded-xl bg-[#050A14] border border-white/5 flex items-center justify-center text-xs text-slate-400">
              No cumulative entries recorded for #{activeFocusAct?.boqSNo} {activeFocusAct?.shortName}.
            </div>
          ) : (
            <div className="rounded-xl bg-[#050A14] border border-white/5 p-3">
              <div className="flex items-center justify-end gap-4 text-[10px] font-mono mb-1">
                <span className="text-blue-300">• Planned Target (%)</span>
                <span className="text-rose-300">• Actual Achieved (%)</span>
              </div>
              {renderSvgSCurve(520, 175, false, hoverDayIdx, setHoverDayIdx)}
            </div>
          )}

          {/* 4 Bottom Stat Boxes matching Screenshot 3 */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] font-mono">
            <div className="p-2.5 rounded-xl bg-[#0A1320] border border-white/10">
              <span className="text-[9px] font-sans uppercase text-slate-400 block">
                CURRENT PACE
              </span>
              <strong className="text-cyan-300">
                {activeFocusAct && activeFocusAct.activeDays > 0
                  ? `${activeFocusAct.currentPacePctPerDay.toFixed(2)}% / day`
                  : 'Not Available'}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-[#0A1320] border border-white/10">
              <span className="text-[9px] font-sans uppercase text-slate-400 block">
                PLANNED TARGET
              </span>
              <strong className="text-blue-300">
                {sCurveSeries.length > 0
                  ? `${sCurveSeries[sCurveSeries.length - 1].plannedPct.toFixed(2)}%`
                  : '0.00%'}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-[#0A1320] border border-white/10">
              <span className="text-[9px] font-sans uppercase text-slate-400 block">
                ACTUAL COMPLETED
              </span>
              <strong className="text-[#00E599]">
                {activeFocusAct ? `${activeFocusAct.boqProgressPct.toFixed(2)}%` : '0.00%'}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-[#0A1320] border border-white/10">
              <span className="text-[9px] font-sans uppercase text-slate-400 block">
                SCHEDULE LAG
              </span>
              <strong className={activeFocusAct?.scheduleLagPct !== null ? 'text-rose-300' : 'text-slate-400'}>
                {activeFocusAct?.scheduleLagPct !== null && activeFocusAct?.scheduleLagPct !== undefined
                  ? `${activeFocusAct.scheduleLagPct.toFixed(1)}%`
                  : 'Not Configured'}
              </strong>
            </div>
          </div>
        </section>
      </div>

      {/* =====================================================================
          SECTION 4 (Screenshot 4): Activity Completion & LHS vs RHS Variance
          ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Activity-wise Completion & Balance */}
        <section className="p-5 rounded-2xl bg-[#070E18] border border-white/10 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <ActivityIcon className="w-4 h-4 text-[#00E599]" />
                <span>Activity-wise Completion &amp; Balance</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {completionMetricMode === 'QUANTITY'
                  ? 'Work progress against contractual BOQ target'
                  : 'Executed vs planned deduplicated linear stretch length'}
              </p>
            </div>

            <div className="flex items-center gap-1 bg-[#0C1628] p-1 rounded-xl border border-white/10 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setCompletionMetricMode('QUANTITY')}
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  completionMetricMode === 'QUANTITY'
                    ? 'bg-[#00E599] text-black'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                Quantity
              </button>
              <button
                type="button"
                onClick={() => setCompletionMetricMode('LINEAR')}
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  completionMetricMode === 'LINEAR'
                    ? 'bg-[#00E599] text-black'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                Linear Length
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span className="w-3 h-3 rounded bg-[#00E599]" /> Completed
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span className="w-3 h-3 rounded bg-amber-500" /> Remaining
            </span>
          </div>

          <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
            {sortedComparisonList.map((act) => {
              let pct = act.boqProgressPct;
              let subLabel = `${formatQty(act.achievedQty, act.unit)} / ${formatQty(act.boqTargetQty, act.unit)} ${act.unit}`;

              if (completionMetricMode === 'LINEAR') {
                if (!act.isLinearApplicable) {
                  return (
                    <div
                      key={act.activityId}
                      className="p-2.5 rounded-xl bg-[#0A1320] border border-white/5 flex items-center justify-between text-xs"
                    >
                      <span className="text-slate-300 font-semibold">
                        #{act.boqSNo} {act.shortName} ({act.unit})
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        Not Applicable (Material Weight Only)
                      </span>
                    </div>
                  );
                }
                const pLen = act.plannedLinearM || 0;
                const eLen = act.executedLinearM || 0;
                pct = pLen > 0 ? Math.min(100, Math.round((eLen / pLen) * 1000) / 10) : 0;
                subLabel = `${formatChainageKm(eLen)} executed / ${formatChainageKm(pLen)} planned`;
              }

              const compWidth = Math.min(100, Math.max(0, pct));
              const remWidth = Math.max(0, 100 - compWidth);

              return (
                <div key={act.activityId} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-white truncate block">
                        #{act.boqSNo} {act.shortName}{' '}
                        <span className="text-slate-400 font-normal">({act.unit})</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">{subLabel}</span>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <span className="text-sm font-black text-[#00E599]">{pct.toFixed(1)}%</span>
                      <span className="text-[9px] text-slate-400 block">Completed</span>
                    </div>
                  </div>
                  <div className="h-5 w-full rounded-lg overflow-hidden flex text-[10px] font-mono font-bold border border-white/10">
                    {compWidth > 0 && (
                      <div
                        className="bg-[#00E599] text-black flex items-center justify-center transition-all"
                        style={{ width: `${compWidth}%` }}
                      >
                        {compWidth >= 14 ? `${pct.toFixed(1)}%` : ''}
                      </div>
                    )}
                    {remWidth > 0 && (
                      <div
                        className="bg-amber-500/85 text-black flex items-center justify-center transition-all"
                        style={{ width: `${remWidth}%` }}
                      >
                        {remWidth >= 18 ? `${remWidth.toFixed(1)}%` : ''}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: LHS vs RHS Progress Comparison (No invented side targets!) */}
        <section className="p-5 rounded-2xl bg-[#070E18] border border-white/10 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                EXECUTIVE PROGRESS VISUAL 02 • SIDE-BY-SIDE EXECUTION VARIANCE
              </div>
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 mt-0.5">
                <GitBranch className="w-4 h-4 text-cyan-400" />
                <span>LHS vs RHS Progress Comparison</span>
              </h3>
            </div>

            <div className="flex items-center gap-1 bg-[#0C1628] p-1 rounded-xl border border-white/10 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setSideCompareMode('QUANTITY')}
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  sideCompareMode === 'QUANTITY'
                    ? 'bg-cyan-500 text-black'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                Quantity
              </button>
              <button
                type="button"
                onClick={() => setSideCompareMode('LINEAR')}
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  sideCompareMode === 'LINEAR'
                    ? 'bg-cyan-500 text-black'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                Linear Length
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-cyan-300">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" /> LHS (Left Carriageway)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#00E599]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00E599]" /> RHS (Right Carriageway)
              </span>
            </div>
            <span className="text-[10px] font-mono text-amber-300">
              Share vs Executed (No Side BOQ Targets)
            </span>
          </div>

          <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
            {sortedComparisonList.map((act) => {
              if (sideCompareMode === 'LINEAR' && !act.isLinearApplicable) {
                return (
                  <div
                    key={act.activityId}
                    className="p-3 rounded-xl bg-[#0A1320] border border-white/5 flex items-center justify-between text-xs"
                  >
                    <span className="font-bold text-slate-300">
                      #{act.boqSNo} {act.shortName} ({act.unit})
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      Not Applicable (Direct MT)
                    </span>
                  </div>
                );
              }

              const lhsVal =
                sideCompareMode === 'QUANTITY'
                  ? act.lhs.achievedQty
                  : act.lhs.executedLinearM || 0;
              const rhsVal =
                sideCompareMode === 'QUANTITY'
                  ? act.rhs.achievedQty
                  : act.rhs.executedLinearM || 0;
              const lhsPlan =
                sideCompareMode === 'QUANTITY' ? act.lhs.plannedQty : act.lhs.plannedLinearM || 0;
              const rhsPlan =
                sideCompareMode === 'QUANTITY' ? act.rhs.plannedQty : act.rhs.plannedLinearM || 0;

              const totalExec = lhsVal + rhsVal;
              const maxSide = Math.max(1, lhsVal, rhsVal, lhsPlan, rhsPlan);
              const lhsBarPct = (lhsVal / maxSide) * 100;
              const rhsBarPct = (rhsVal / maxSide) * 100;
              const lhsSharePct = totalExec > 0 ? Math.round((lhsVal / totalExec) * 100) : 0;
              const rhsSharePct = totalExec > 0 ? Math.round((rhsVal / totalExec) * 100) : 0;

              const formatMetric = (v: number) =>
                sideCompareMode === 'QUANTITY'
                  ? `${formatQty(v, act.unit)} ${act.unit}`
                  : `${v} m`;

              return (
                <div
                  key={act.activityId}
                  className="p-3 rounded-xl bg-[#0A1320] border border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-white truncate">
                        #{act.boqSNo} {act.shortName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[10px] text-slate-300">
                        {act.unit}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 font-mono text-[10px] text-emerald-300 shrink-0">
                      {totalExec === 0
                        ? 'No Executed Work'
                        : rhsVal >= lhsVal
                        ? `RHS ${rhsSharePct}% share`
                        : `LHS ${lhsSharePct}% share`}
                    </span>
                  </div>

                  {/* LHS Row */}
                  <div className="space-y-1 text-[11px] font-mono">
                    <div className="flex justify-between text-slate-300">
                      <span>LHS Carriageway</span>
                      <span>
                        <strong className="text-cyan-300">{formatMetric(lhsVal)}</strong>{' '}
                        <span className="text-slate-500">(Plan: {formatMetric(lhsPlan)})</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-cyan-400"
                        style={{ width: `${lhsBarPct}%` }}
                      />
                    </div>
                  </div>

                  {/* RHS Row */}
                  <div className="space-y-1 text-[11px] font-mono">
                    <div className="flex justify-between text-slate-300">
                      <span>RHS Carriageway</span>
                      <span>
                        <strong className="text-[#00E599]">{formatMetric(rhsVal)}</strong>{' '}
                        <span className="text-slate-500">(Plan: {formatMetric(rhsPlan)})</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#00E599]"
                        style={{ width: `${rhsBarPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* =====================================================================
          SECTION 5 (Screenshot 5): Full-Width Predictive S-Curve & Forecast
          ===================================================================== */}
      <section className="p-5 rounded-2xl bg-[#070E18] border border-white/10 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              <span>
                S-Curve: Planned vs Actual (Cum. %) — #{activeFocusAct?.boqSNo}{' '}
                {activeFocusAct?.shortName}
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Cumulative BOQ progress ({activeFocusAct?.unit}) with empirical activity pace projection
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {selectorActivities.map((a) => (
                <button
                  key={a.activityId}
                  type="button"
                  onClick={() => onSelectActivityId(a.activityId)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                    activeFocusAct?.activityId === a.activityId
                      ? 'bg-blue-500 text-white border-blue-400'
                      : 'bg-[#0C1628] text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {a.shortName}
                </button>
              ))}
            </div>

            <span
              className={`px-3 py-1 rounded-full font-mono text-[10px] font-bold border inline-flex items-center gap-1.5 ${
                activeFocusAct?.forecastedFinishDate
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
            >
              <Clock className="w-3 h-3" />
              {activeFocusAct?.forecastedFinishDate
                ? `Projected Finish (Pace): ${activeFocusAct.forecastedFinishDate}`
                : 'Forecast: Pace Data Pending'}
            </span>
          </div>
        </div>

        <div className="relative rounded-xl bg-[#050A14] border border-white/5 p-4">
          {sCurveSeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              No historical submissions available for S-Curve projection on{' '}
              {activeFocusAct?.shortName}.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[10px] font-mono">
                {activeFocusPoint ? (
                  <div className="px-3 py-1.5 rounded-lg bg-[#0B1422] border border-white/15 text-slate-200 flex flex-wrap items-center gap-3">
                    <span className="font-bold text-white">{activeFocusPoint.workDate}</span>
                    <span className="text-blue-300">
                      Cum. Planned: {activeFocusPoint.plannedPct.toFixed(2)}% (
                      {formatQty(activeFocusPoint.cumPlannedQty, activeFocusAct?.unit)}{' '}
                      {activeFocusAct?.unit})
                    </span>
                    <span className="text-rose-300">
                      Cum. Actual: {activeFocusPoint.achievedPct.toFixed(2)}% (
                      {formatQty(activeFocusPoint.cumAchievedQty, activeFocusAct?.unit)}{' '}
                      {activeFocusAct?.unit})
                    </span>
                  </div>
                ) : <div />}

                <div className="flex items-center gap-4">
                  <span className="text-blue-300">• Planned Target (%)</span>
                  <span className="text-rose-300">• Actual Achieved (%)</span>
                  {activeFocusAct?.forecastedFinishDate && (
                    <span className="text-rose-400">-- Empirical Pace Forecast</span>
                  )}
                </div>
              </div>

              {renderSvgSCurve(880, 230, true, hoverFullIdx, setHoverFullIdx)}
            </>
          )}
        </div>

        {/* 4 Bottom Summary Cards matching Screenshot 5 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
          <div className="p-3.5 rounded-xl bg-[#0A1320] border border-white/10">
            <span className="text-[10px] font-sans uppercase text-slate-400 block mb-1">
              CURRENT PACE
            </span>
            <strong className="text-sm text-cyan-300">
              {activeFocusAct && activeFocusAct.activeDays > 0
                ? `${activeFocusAct.currentPacePctPerDay.toFixed(2)}% / day (${formatQty(activeFocusAct.currentPaceQtyPerDay, activeFocusAct.unit)} ${activeFocusAct.unit}/d)`
                : 'Not Available'}
            </strong>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0A1320] border border-white/10">
            <span className="text-[10px] font-sans uppercase text-slate-400 block mb-1">
              REQUIRED PACE (TO TARGET)
            </span>
            <strong className={activeFocusAct?.scheduleRequiredPacePctPerDay !== null ? 'text-amber-300 text-sm' : 'text-slate-400 text-sm'}>
              {activeFocusAct?.scheduleRequiredPacePctPerDay !== null &&
              activeFocusAct?.scheduleRequiredPacePctPerDay !== undefined
                ? `${activeFocusAct.scheduleRequiredPacePctPerDay.toFixed(2)}% / day`
                : 'Not Configured'}
            </strong>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0A1320] border border-white/10">
            <span className="text-[10px] font-sans uppercase text-slate-400 block mb-1">
              SCHEDULE SLIP
            </span>
            <strong className={activeFocusAct?.scheduleLagPct !== null ? 'text-rose-300 text-sm' : 'text-slate-400 text-sm'}>
              {activeFocusAct?.scheduleLagPct !== null && activeFocusAct?.scheduleLagPct !== undefined
                ? `${activeFocusAct.scheduleLagPct.toFixed(1)}%`
                : 'Not Configured'}
            </strong>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0A1320] border border-white/10">
            <span className="text-[10px] font-sans uppercase text-slate-400 block mb-1">
              PLAN ADHERENCE ({activeFocusAct?.shortName})
            </span>
            <strong className="text-sm text-[#00E599] inline-flex items-center gap-1">
              <Compass className="w-3.5 h-3.5" />
              {activeFocusAct?.planAdherencePct !== null &&
              activeFocusAct?.planAdherencePct !== undefined
                ? `${activeFocusAct.planAdherencePct.toFixed(1)}% of Planned`
                : 'No Planned Target'}
            </strong>
          </div>
        </div>
      </section>
    </div>
  );
};
