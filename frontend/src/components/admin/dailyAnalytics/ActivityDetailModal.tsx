import React, { useEffect, useMemo, useState } from 'react';
import {
  DailyAnalyticsActivityItem,
  DailyAnalyticsSeriesPoint,
  ProjectScheduleSummary,
} from '../../../types/bfhl';

export type ActivityDetailMode = 'LINEAR' | 'VOLUME';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Layers,
  Route,
  TrendingUp,
  X,
} from 'lucide-react';

interface ActivityDetailModalProps {
  activity: DailyAnalyticsActivityItem | null;
  initialMode?: ActivityDetailMode;
  dailySeries: DailyAnalyticsSeriesPoint[];
  schedule: ProjectScheduleSummary;
  corridor: {
    startChainageM: number;
    endChainageM: number;
    totalLengthKm: number;
  };
  sideFilter: string;
  laneFilter: string;
  dateRangeLabel: string;
  onClose: () => void;
}

const formatShortDateLabel = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [, m, d] = iso.split('-');
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${Number(d)}-${months[Number(m) - 1] || m}`;
};

const formatDotDate = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};

const formatCompactK = (v: number) => {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(Math.round(v));
};

export const ActivityDetailModal: React.FC<ActivityDetailModalProps> = ({
  activity,
  initialMode = 'LINEAR',
  dailySeries,
  schedule,
  corridor,
  sideFilter,
  laneFilter,
  dateRangeLabel,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'LINEAR' | 'VOLUME'>(
    activity && activity.isLinearApplicable ? initialMode : 'VOLUME'
  );
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!activity) return;
    setViewMode(activity.isLinearApplicable ? initialMode : 'VOLUME');
    setHoverIdx(null);
  }, [activity, initialMode]);

  useEffect(() => {
    if (!activity) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activity, onClose]);

  const seriesPoints = useMemo(() => {
    if (!activity) return [];
    let lastP = 0;
    let lastA = 0;
    let lastPQty = 0;
    let lastAQty = 0;
    return dailySeries.map((pt) => {
      const m = pt.byActivity[activity.activityId];
      if (m) {
        lastP = m.cumPlannedPct;
        lastA = m.cumAchievedPct;
        lastPQty = m.cumPlannedQty;
        lastAQty = m.cumAchievedQty;
      }
      return {
        workDate: pt.workDate,
        cumPlannedPct: lastP,
        cumAchievedPct: lastA,
        cumPlannedQty: lastPQty,
        cumAchievedQty: lastAQty,
      };
    });
  }, [activity, dailySeries]);

  if (!activity) return null;

  const isLinearView = viewMode === 'LINEAR' && activity.isLinearApplicable;
  const startKm = formatChainagePlus(corridor.startChainageM);
  const endKm = formatChainagePlus(corridor.endChainageM);
  const sideLabel = sideFilter === 'ALL' ? 'Both Sides' : sideFilter;
  const laneLabel = laneFilter === 'ALL' ? 'All Lanes' : laneFilter;

  const plannedLinearM = activity.plannedLinearM ?? 0;
  const executedLinearM = activity.executedLinearM ?? 0;
  const pendingLinearM = Math.max(0, plannedLinearM - executedLinearM);
  const linearCompletionPct =
    plannedLinearM > 0 ? Math.min(100, (executedLinearM / plannedLinearM) * 100) : 0;

  const box1PlanVal = isLinearView ? plannedLinearM : activity.boqTargetQty;
  const box1ActVal = isLinearView ? executedLinearM : activity.achievedQty;
  const box1BalVal = isLinearView ? pendingLinearM : activity.boqRemainingQty;
  const box1RatioPct = isLinearView
    ? linearCompletionPct
    : Math.min(100, activity.boqProgressPct);
  const maxBar = Math.max(1, box1PlanVal, activity.plannedQty, box1ActVal, box1BalVal);
  const planBarPct = Math.max(box1PlanVal > 0 ? 12 : 4, (box1PlanVal / maxBar) * 100);
  const actBarPct = Math.max(box1ActVal > 0 ? 12 : 4, (box1ActVal / maxBar) * 100);
  const balBarPct = Math.max(box1BalVal > 0 ? 12 : 4, (box1BalVal / maxBar) * 100);

  const plannedBoqPct =
    activity.boqTargetQty > 0
      ? ((activity.plannedQty / activity.boqTargetQty) * 100).toFixed(1)
      : '0.0';

  const activePointIdx =
    hoverIdx !== null
      ? Math.min(seriesPoints.length - 1, hoverIdx)
      : seriesPoints.length - 1;
  const activePoint = activePointIdx >= 0 ? seriesPoints[activePointIdx] : null;
  const latestPoint =
    seriesPoints.length > 0 ? seriesPoints[seriesPoints.length - 1] : null;

  // SVG chart geometry
  const W = 720;
  const H = 200;
  const PAD = { left: 42, right: 34, top: 24, bottom: 28 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const maxSeriesPct = Math.max(
    100,
    ...seriesPoints.map((p) => Math.max(p.cumPlannedPct, p.cumAchievedPct))
  );
  const hasForecast = Boolean(
    activity.forecastedFinishDate && latestPoint && activity.currentPacePctPerDay > 0
  );
  const totalSlots = Math.max(1, seriesPoints.length - 1 + (hasForecast ? 2 : 0));
  const xFor = (i: number) => PAD.left + (i / totalSlots) * plotW;
  const yFor = (pct: number) =>
    PAD.top + plotH - Math.min(1, Math.max(0, pct / maxSeriesPct)) * plotH;

  const planPath = seriesPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.cumPlannedPct).toFixed(1)}`)
    .join(' ');
  const actPath = seriesPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.cumAchievedPct).toFixed(1)}`)
    .join(' ');

  const records = activity.chainageRecords || [];
  const executionStatusText =
    activity.achievedQty >= activity.boqTargetQty && activity.boqTargetQty > 0
      ? 'BOQ Target Completed'
      : activity.achievedQty > 0
      ? `Active (${activity.entryCount} ${activity.entryCount === 1 ? 'entry' : 'entries'} logged)`
      : activity.plannedQty > 0
      ? `Planned (${activity.entryCount} pending evening actuals)`
      : 'No Submissions in Filter';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Activity Detail: ${activity.shortName}`}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl rounded-3xl bg-[#050B14] border border-white/15 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Top colorful gradient accent strip matching NH-334 Modal */}
        <div className="h-1 w-full bg-gradient-to-r from-cyan-400 via-[#00E599] to-amber-400 shrink-0" />

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          {/* Header Section */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                {isLinearView ? (
                  <Route className="w-5 h-5 text-amber-300" />
                ) : (
                  <Layers className="w-5 h-5 text-[#00E599]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-black text-white leading-tight">
                    #{activity.boqSNo} {activity.shortName}
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-mono font-bold text-[#00E599]">
                    {activity.boqProgressPct.toFixed(1)}% BOQ
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isLinearView
                    ? `Physical Highway Linear Progress (${sideLabel} • ${laneLabel})`
                    : `Contractual BOQ Volumetric Progress (${sideLabel} • ${laneLabel})`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close activity details modal"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Metadata Pills */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-300">
            <span className="text-cyan-300 font-bold">
              Corridor: Ch. {startKm} to {endKm} BHS ({corridor.totalLengthKm.toFixed(2)} km)
            </span>
            <span className="text-slate-600">•</span>
            <span>
              Side: <strong className="text-white">{sideLabel}</strong>
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-200">
              Lane: {laneLabel}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-cyan-200">
              <Calendar className="w-3 h-3" />
              Period: {dateRangeLabel}
            </span>
          </div>

          {/* ===============================================================
              BOX 1: SCOPE VS ACHIEVEMENT VS BALANCE (COLUMN VISUAL)
              =============================================================== */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#070E19] border border-cyan-500/25 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-cyan-300" />
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                  SCOPE VS ACHIEVEMENT VS BALANCE (COLUMN VISUAL)
                </span>
              </div>

              <div className="flex items-center gap-2">
                {activity.isLinearApplicable ? (
                  <div className="inline-flex p-0.5 rounded-lg bg-[#0A1320] border border-white/10 text-[10px] font-mono font-bold">
                    <button
                      type="button"
                      onClick={() => setViewMode('LINEAR')}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        viewMode === 'LINEAR'
                          ? 'bg-cyan-500 text-black'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Linear (m / km)
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('VOLUME')}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        viewMode === 'VOLUME'
                          ? 'bg-cyan-500 text-black'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      BOQ ({activity.unit})
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-mono text-slate-400">
                    Unit: {activity.unit}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-stretch">
              {/* Plan / Scope Box */}
              <div className="p-3.5 rounded-xl bg-[#0A1320] border border-white/10 text-center flex flex-col justify-center">
                <span className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1.5">
                  <span className="w-2 h-2 rounded-sm bg-slate-500 inline-block" />
                  {isLinearView ? 'Planned Stretch' : 'BOQ Target'}
                </span>
                <div className="text-xl sm:text-2xl font-black text-white font-mono mt-1">
                  {isLinearView
                    ? plannedLinearM.toLocaleString('en-IN')
                    : formatQty(activity.boqTargetQty, activity.unit)}
                </div>
                <span className="text-[11px] font-mono text-slate-400 mt-0.5">
                  {isLinearView
                    ? `${(plannedLinearM / 1000).toFixed(3)} km (Linear)`
                    : `Daily Plan: ${formatQty(activity.plannedQty, activity.unit)} ${activity.unit}`}
                </span>
              </div>

              {/* Achieved Box */}
              <div className="p-3.5 rounded-xl bg-[#0A1320] border border-cyan-500/30 text-center flex flex-col justify-center">
                <span className="text-[10px] font-mono text-amber-300 flex items-center justify-center gap-1.5">
                  <span className="w-2 h-2 rounded-sm bg-amber-400 inline-block" />
                  {isLinearView ? 'Executed Stretch' : 'Achieved'}
                </span>
                <div className="text-xl sm:text-2xl font-black text-white font-mono mt-1">
                  {isLinearView
                    ? executedLinearM.toLocaleString('en-IN')
                    : formatQty(activity.achievedQty, activity.unit)}
                </div>
                <span className="text-[11px] font-mono text-cyan-300 mt-0.5">
                  {isLinearView
                    ? `${(executedLinearM / 1000).toFixed(3)} km`
                    : `${activity.unit} executed`}
                </span>
              </div>

              {/* Balance Box */}
              <div className="p-3.5 rounded-xl bg-[#0A1320] border border-amber-500/30 text-center flex flex-col justify-center">
                <span className="text-[10px] font-mono text-amber-300 flex items-center justify-center gap-1.5">
                  <span className="w-2 h-2 rounded-sm bg-amber-500 inline-block" />
                  {isLinearView ? 'Pending Linear' : 'BOQ Balance'}
                </span>
                <div className="text-xl sm:text-2xl font-black text-white font-mono mt-1">
                  {isLinearView
                    ? pendingLinearM.toLocaleString('en-IN')
                    : formatQty(activity.boqRemainingQty, activity.unit)}
                </div>
                <span className="text-[11px] font-mono text-amber-300 mt-0.5">
                  {isLinearView
                    ? `${(pendingLinearM / 1000).toFixed(3)} km`
                    : `Daily Pending: ${formatQty(activity.dailyPendingQty, activity.unit)}`}
                </span>
              </div>

              {/* Compact Column Visual Box */}
              <div className="p-3.5 rounded-xl bg-[#040912] border border-white/10 flex flex-col justify-between">
                <div className="flex justify-around text-[9px] font-mono text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                    Plan
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    Act
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                    Bal
                  </span>
                </div>
                <div className="h-12 flex items-end justify-around gap-2 px-2 my-1">
                  <div className="flex-1 h-full flex items-end">
                    <div
                      className="w-full rounded-t bg-slate-500/80"
                      style={{ height: `${planBarPct}%` }}
                    />
                  </div>
                  <div className="flex-1 h-full flex items-end">
                    <div
                      className="w-full rounded-t bg-amber-400"
                      style={{ height: `${actBarPct}%` }}
                    />
                  </div>
                  <div className="flex-1 h-full flex items-end">
                    <div
                      className="w-full rounded-t bg-orange-500"
                      style={{ height: `${balBarPct}%` }}
                    />
                  </div>
                </div>
                <div className="text-[10px] font-mono text-center text-slate-300">
                  <strong className="text-white">{formatCompactK(box1ActVal)}</strong> /{' '}
                  <span className="text-slate-400">{formatCompactK(box1PlanVal)}</span>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-mono mb-1.5">
                <span className="text-slate-400">
                  {isLinearView ? 'Planned Stretch Completion Ratio:' : 'BOQ Completion Ratio:'}
                </span>
                <span className="text-cyan-300 font-bold">{box1RatioPct.toFixed(1)}%</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-[#00E599]"
                  style={{ width: `${Math.min(100, box1RatioPct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* ===============================================================
              BOX 2: EXECUTION PACE & COMPLETION FORECAST
              =============================================================== */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#070E19] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-cyan-300" />
                  <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
                    EXECUTION PACE &amp; COMPLETION FORECAST
                  </h4>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Activity-wise cumulative % vs Planned Work Entries (Planned, Actual &amp; Dotted Pace Forecast)
                </p>
              </div>

              {activity.forecastedFinishDate ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-[11px] font-mono font-bold text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Forecast Finish: {activity.forecastedFinishDate}
                </span>
              ) : activity.boqRemainingQty <= 0 && activity.achievedQty > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-mono font-bold text-[#00E599]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  BOQ Target Achieved
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono text-slate-400">
                  <Clock className="w-3.5 h-3.5" />
                  Forecast Finish: Pace Not Available
                </span>
              )}
            </div>

            {seriesPoints.length === 0 ? (
              <div className="h-44 rounded-xl bg-[#040912] border border-white/5 flex items-center justify-center text-xs font-mono text-slate-500">
                No chronological daily entries recorded for #{activity.boqSNo} {activity.shortName}.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                  <div className="text-slate-300">
                    {activePoint && (
                      <span>
                        <strong className="text-white">{activePoint.workDate}</strong> • Plan:{' '}
                        <span className="text-blue-300 font-bold">
                          {activePoint.cumPlannedPct.toFixed(1)}%
                        </span>{' '}
                        ({formatQty(activePoint.cumPlannedQty, activity.unit)} {activity.unit}) • Act:{' '}
                        <span className="text-rose-300 font-bold">
                          {activePoint.cumAchievedPct.toFixed(1)}%
                        </span>{' '}
                        ({formatQty(activePoint.cumAchievedQty, activity.unit)} {activity.unit})
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-blue-400" />
                      Planned Target (%)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      Actual Achieved (%)
                    </span>
                    {hasForecast && (
                      <span className="inline-flex items-center gap-1 text-rose-300">
                        <span className="w-3 border-t border-dashed border-rose-400" />
                        Pace Forecast (Dotted)
                      </span>
                    )}
                  </div>
                </div>

                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible">
                  {[0, 20, 40, 60, 80, 100].map((pct) => {
                    const y = yFor(pct);
                    return (
                      <g key={pct}>
                        <line
                          x1={PAD.left}
                          y1={y}
                          x2={W - PAD.right}
                          y2={y}
                          stroke="rgba(148,163,184,0.12)"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={PAD.left - 8}
                          y={y + 3}
                          textAnchor="end"
                          className="fill-slate-500 text-[9px] font-mono"
                        >
                          {pct}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Vertical "As of" marker on latest date */}
                  {latestPoint && (
                    <line
                      x1={xFor(seriesPoints.length - 1)}
                      y1={PAD.top}
                      x2={xFor(seriesPoints.length - 1)}
                      y2={H - PAD.bottom}
                      stroke="rgba(148,163,184,0.28)"
                      strokeDasharray="3 3"
                    />
                  )}

                  {/* Planned & Actual lines */}
                  {seriesPoints.length > 1 && (
                    <>
                      <path d={planPath} fill="none" stroke="#3b82f6" strokeWidth={2.5} />
                      <path d={actPath} fill="none" stroke="#f87171" strokeWidth={2.5} />
                    </>
                  )}

                  {/* Empirical Pace Projection (only when actual pace > 0) */}
                  {hasForecast && latestPoint && (
                    <>
                      <line
                        x1={xFor(seriesPoints.length - 1)}
                        y1={yFor(latestPoint.cumAchievedPct)}
                        x2={xFor(totalSlots)}
                        y2={yFor(100)}
                        stroke="#f87171"
                        strokeWidth={2}
                        strokeDasharray="6 5"
                      />
                      <circle
                        cx={xFor(totalSlots)}
                        cy={yFor(100)}
                        r={4.5}
                        fill="#050B14"
                        stroke="#f87171"
                        strokeWidth={2}
                      />
                      <text
                        x={xFor(totalSlots)}
                        y={H - PAD.bottom + 14}
                        textAnchor="middle"
                        className="fill-rose-300 text-[9px] font-mono font-bold"
                      >
                        {formatShortDateLabel(activity.forecastedFinishDate!)}
                      </text>
                    </>
                  )}

                  {/* Schedule Finish indicator if configured */}
                  {schedule.isConfigured && schedule.targetCompletionDate && (
                    <text
                      x={W - PAD.right}
                      y={PAD.top - 8}
                      textAnchor="end"
                      className="fill-[#00E599] text-[9px] font-mono"
                    >
                      Contract Finish: {schedule.targetCompletionDate}
                    </text>
                  )}

                  {/* Interactive Data Nodes */}
                  {seriesPoints.map((pt, i) => {
                    const x = xFor(i);
                    const yP = yFor(pt.cumPlannedPct);
                    const yA = yFor(pt.cumAchievedPct);
                    const isLatest = i === seriesPoints.length - 1;
                    const showLabel =
                      seriesPoints.length <= 7 || i === 0 || isLatest;

                    return (
                      <g
                        key={pt.workDate}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoverIdx(i)}
                      >
                        <circle
                          cx={x}
                          cy={yP}
                          r={i === activePointIdx ? 5 : 3.5}
                          fill="#050B14"
                          stroke="#60a5fa"
                          strokeWidth={2}
                        />
                        <circle
                          cx={x}
                          cy={yA}
                          r={i === activePointIdx ? 5 : 3.5}
                          fill="#050B14"
                          stroke="#f87171"
                          strokeWidth={2}
                        />
                        {isLatest && (
                          <g>
                            <rect
                              x={x - 19}
                              y={Math.max(4, yA - 24)}
                              width={38}
                              height={16}
                              rx={6}
                              fill="#ef4444"
                            />
                            <text
                              x={x}
                              y={Math.max(15, yA - 13)}
                              textAnchor="middle"
                              className="fill-white text-[9px] font-mono font-bold"
                            >
                              {pt.cumAchievedPct.toFixed(1)}%
                            </text>
                          </g>
                        )}
                        {showLabel && (
                          <text
                            x={x}
                            y={H - PAD.bottom + 14}
                            textAnchor="middle"
                            className="fill-slate-400 text-[9px] font-mono"
                          >
                            {formatShortDateLabel(pt.workDate)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            {/* 3 Pace Metric Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono">
              <div className="p-3 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[10px] font-sans uppercase tracking-wider text-slate-400 block">
                  CURRENT PACE
                </span>
                <div className="text-base font-black text-cyan-300 mt-0.5">
                  {activity.activeDays > 0
                    ? `${activity.currentPacePctPerDay.toFixed(2)}%/day`
                    : '0.00%/day'}
                </div>
                <span className="text-[10px] text-slate-500">
                  {activity.boqProgressPct.toFixed(1)}% / {activity.activeDays}d
                </span>
              </div>

              <div className="p-3 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[10px] font-sans uppercase tracking-wider text-slate-400 block">
                  {schedule.isConfigured ? 'PLANNED PACE' : 'PLANNED ENTRY PACE'}
                </span>
                <div className="text-base font-black text-blue-300 mt-0.5">
                  {activity.activeDays > 0
                    ? `${activity.plannedPacePctPerDay.toFixed(2)}%/day`
                    : '0.00%/day'}
                </div>
                <span className="text-[10px] text-slate-500">
                  {plannedBoqPct}% / {activity.activeDays}d{' '}
                  {!schedule.isConfigured ? '• Schedule Not Set' : ''}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[10px] font-sans uppercase tracking-wider text-slate-400 block">
                  SCHEDULE LAG
                </span>
                <div
                  className={`text-base font-black mt-0.5 ${
                    activity.scheduleLagPct !== null ? 'text-rose-300' : 'text-slate-400'
                  }`}
                >
                  {activity.scheduleLagPct !== null
                    ? `${activity.scheduleLagPct > 0 ? '+' : ''}${activity.scheduleLagPct.toFixed(1)}%`
                    : 'Not Configured'}
                </div>
                <span className="text-[10px] text-slate-500">
                  {activity.scheduleLagPct !== null
                    ? activity.scheduleLagPct > 0
                      ? 'Behind schedule'
                      : 'On / ahead of schedule'
                    : 'Requires project schedule dates'}
                </span>
              </div>
            </div>
          </div>

          {/* ===============================================================
              4 KPI GRID CARDS (2x2 matching Screenshot 2)
              =============================================================== */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-[#070E19] border border-white/10">
              <span className="text-xs text-slate-400 block">Contractual BOQ Scope</span>
              <div className="text-xl font-black text-white font-mono mt-1">
                {formatQty(activity.boqTargetQty, activity.unit)}{' '}
                <span className="text-xs text-cyan-300 font-bold">{activity.unit}</span>
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {isLinearView
                  ? 'Side/activity linear target is not configured in BFHL BOQ master'
                  : `BOQ S.No #${activity.boqSNo} • ${activity.activityType} Activity`}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#070E19] border border-white/10">
              <span className="text-xs text-slate-400 block">Cumulative Achieved</span>
              <div className="text-xl font-black text-white font-mono mt-1">
                {isLinearView ? (
                  <>
                    {(executedLinearM / 1000).toFixed(3)}{' '}
                    <span className="text-xs text-cyan-300 font-bold">km</span>{' '}
                    <span className="text-xs text-slate-400">
                      ({executedLinearM.toLocaleString('en-IN')} m)
                    </span>
                  </>
                ) : (
                  <>
                    {formatQty(activity.achievedQty, activity.unit)}{' '}
                    <span className="text-xs text-cyan-300 font-bold">{activity.unit}</span>
                  </>
                )}
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {activity.boqProgressPct.toFixed(1)}% of Contractual BOQ target achieved
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#070E19] border border-white/10">
              <span className="text-xs text-slate-400 block">
                Period Output ({dateRangeLabel})
              </span>
              <div className="text-xl font-black text-[#00E599] font-mono mt-1">
                {isLinearView ? (
                  <>
                    +{executedLinearM.toLocaleString('en-IN')} m{' '}
                    <span className="text-xs text-slate-400 font-normal">
                      ({(executedLinearM / 1000).toFixed(3)} km)
                    </span>
                  </>
                ) : (
                  <>
                    +{formatQty(activity.achievedQty, activity.unit)}{' '}
                    <span className="text-xs text-slate-400 font-normal">
                      {activity.unit}
                    </span>
                  </>
                )}
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Planned in range: {formatQty(activity.plannedQty, activity.unit)} {activity.unit}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#070E19] border border-white/10">
              <span className="text-xs text-slate-400 block">
                {isLinearView ? 'Remaining Linear & BOQ Balance' : 'Remaining BOQ Balance'}
              </span>
              <div className="text-xl font-black text-amber-300 font-mono mt-1">
                {isLinearView ? (
                  <>
                    {(pendingLinearM / 1000).toFixed(3)} km{' '}
                    <span className="text-xs text-slate-400 font-normal">
                      ({pendingLinearM.toLocaleString('en-IN')} m of plan)
                    </span>
                  </>
                ) : (
                  <>
                    {formatQty(activity.boqRemainingQty, activity.unit)}{' '}
                    <span className="text-xs text-slate-400 font-normal">
                      {activity.unit}
                    </span>
                  </>
                )}
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">
                BOQ Remaining: {formatQty(activity.boqRemainingQty, activity.unit)} {activity.unit}{' '}
                • Daily Pending: {formatQty(activity.dailyPendingQty, activity.unit)} {activity.unit}
              </span>
            </div>
          </div>

          {/* ===============================================================
              STATUS + CONTRACTUAL BOQ BASELINE + CHAINAGE RECORDS (Screenshot 3)
              =============================================================== */}
          <div className="p-4 rounded-2xl bg-[#070E19] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Execution Status
              </span>
              <strong className="text-white font-mono">{executionStatusText}</strong>
            </div>
            <span className="font-mono font-bold text-cyan-300">
              {sideLabel} • {laneLabel}
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-[#070E19] border border-cyan-500/25 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-cyan-300 font-bold">Contractual BOQ Baseline Volume</span>
              <span className="text-cyan-300 font-bold">
                {activity.boqProgressPct.toFixed(1)}% BOQ Done
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[10px] text-slate-400 block">BOQ Scope:</span>
                <strong className="text-white text-sm">
                  {formatQty(activity.boqTargetQty, activity.unit)} {activity.unit}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[10px] text-slate-400 block">BOQ Achieved:</span>
                <strong className="text-[#00E599] text-sm">
                  {formatQty(activity.achievedQty, activity.unit)} {activity.unit}
                </strong>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#070E19] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <div className="flex items-center gap-2 text-white font-bold">
                <BarChart3 className="w-3.5 h-3.5 text-cyan-300" />
                <span>Chainage &amp; Work Records ({records.length})</span>
              </div>
              <span className="text-cyan-300 text-[11px]">
                {laneLabel} • {sideLabel}
              </span>
            </div>

            {records.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#040912] border border-white/5 text-center text-xs font-mono text-slate-500">
                No work entries recorded for #{activity.boqSNo} {activity.shortName} under current filters.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {records.map((rec) => {
                  const hasChainage =
                    rec.fromChainageM !== null && rec.toChainageM !== null;
                  const statusTone = rec.isExecuted
                    ? 'text-[#00E599] bg-emerald-500/10 border-emerald-500/30'
                    : rec.status === 'PARTIAL'
                    ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
                    : 'text-blue-300 bg-blue-500/10 border-blue-500/30';

                  return (
                    <div
                      key={rec.entryId}
                      className="px-3 py-2 rounded-xl bg-[#040912] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="text-slate-400 shrink-0">
                          {formatDotDate(rec.workDate)}
                        </span>
                        <span className="text-white font-bold">
                          {hasChainage
                            ? `Ch. ${formatChainagePlus(rec.fromChainageM!)} → ${formatChainagePlus(rec.toChainageM!)}`
                            : 'Direct Material Delivery (MT)'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] text-slate-300">
                          {rec.side} • {rec.lane}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${statusTone}`}>
                          {rec.status}
                        </span>
                      </div>

                      <div className="text-right font-bold shrink-0">
                        {rec.lengthM !== null ? (
                          <span className={rec.isExecuted ? 'text-cyan-300' : 'text-blue-300'}>
                            {rec.isExecuted ? '+' : ''}
                            {rec.lengthM.toLocaleString('en-IN')} m{' '}
                            <span className="text-slate-400 font-normal">
                              ({formatQty(rec.isExecuted ? rec.achievedQty : rec.plannedQty, activity.unit)} {activity.unit})
                            </span>
                          </span>
                        ) : (
                          <span className={rec.isExecuted ? 'text-cyan-300' : 'text-blue-300'}>
                            {formatQty(rec.isExecuted ? rec.achievedQty : rec.plannedQty, activity.unit)}{' '}
                            {activity.unit}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer matching Screenshot 3 */}
        <div className="px-5 py-3.5 bg-[#040912] border-t border-white/10 flex items-center justify-between text-xs shrink-0">
          <span className="font-mono text-slate-400">Press Esc to close</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold cursor-pointer transition-colors"
          >
            Close Details
          </button>
        </div>
      </div>
    </div>
  );
};
