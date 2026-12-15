import React, { useMemo, useState } from 'react';
import {
  SpatialActivityItem,
  SpatialSelection,
  SpatialWorkEntryItem,
  SpatialWorkInterval,
} from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import {
  Activity as ActivityIcon,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  MapPin,
  Maximize2,
  Package,
  RotateCcw,
  Route,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface BfhlStripChartProps {
  activities: SpatialActivityItem[];
  workIntervals: SpatialWorkInterval[];
  entries: SpatialWorkEntryItem[];
  corridorStartM: number;
  corridorEndM: number;
  coverageStartM: number | null;
  coverageEndM: number | null;
  sideFilter: string;
  viewRangeStartM: number;
  viewRangeEndM: number;
  focusedChainageM: number | null;
  selection: SpatialSelection | null;
  plannedLinearDeduplicatedM: number;
  executedLinearDeduplicatedM: number;
  boqValueProgressPct: number;
  rhsIntervalsCount: number;
  rhsTotalLengthM: number;
  lhsIntervalsCount: number;
  lhsTotalLengthM: number;
  timelineMode: 'OVERALL' | 'DAILY_DPR';
  onTimelineModeChange: (mode: 'OVERALL' | 'DAILY_DPR') => void;
  chainageSearchInput: string;
  onChainageSearchInputChange: (val: string) => void;
  onChainageSearchSubmit: (e: React.FormEvent) => void;
  onChangeWindow: (startM: number, endM: number) => void;
  onSelect: (sel: SpatialSelection) => void;
}

interface ChainageColumnBucket {
  fromM: number;
  toM: number;
  lengthM: number;
  isUnaligned: boolean;
}

export const BfhlStripChart: React.FC<BfhlStripChartProps> = ({
  activities,
  workIntervals,
  entries,
  corridorStartM,
  corridorEndM,
  coverageStartM,
  coverageEndM,
  sideFilter,
  viewRangeStartM,
  viewRangeEndM,
  focusedChainageM,
  selection,
  plannedLinearDeduplicatedM,
  executedLinearDeduplicatedM,
  boqValueProgressPct,
  rhsIntervalsCount,
  rhsTotalLengthM,
  lhsIntervalsCount,
  lhsTotalLengthM,
  timelineMode,
  onTimelineModeChange,
  chainageSearchInput,
  onChainageSearchInputChange,
  onChainageSearchSubmit,
  onChangeWindow,
  onSelect,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [selectedActivityId, setSelectedActivityId] = useState<string>('ALL');
  const [lhsOpen, setLhsOpen] = useState(true);
  const [rhsOpen, setRhsOpen] = useState(true);

  const linearActivities = useMemo(
    () => activities.filter((a) => a.matchesFilter && a.isLinearApplicable),
    [activities]
  );

  const visibleLinearActivities = useMemo(() => {
    if (selectedActivityId === 'ALL') return linearActivities;
    return linearActivities.filter((a) => a.activityId === selectedActivityId);
  }, [linearActivities, selectedActivityId]);

  const directSupplyActivities = useMemo(
    () => activities.filter((a) => a.matchesFilter && !a.isLinearApplicable),
    [activities]
  );

  const spanM = Math.max(200, viewRangeEndM - viewRangeStartM);
  const zoomPct = Math.round(((coverageEndM ? coverageEndM - (coverageStartM ?? corridorStartM) : 10800) / spanM) * 100);

  // Build tabular chainage columns (From Ch., To Ch., Length m) across visible window (~10-12 columns)
  const columns = useMemo<ChainageColumnBucket[]>(() => {
    const targetCols = 11;
    const rawStep = spanM / targetCols;
    const niceSteps = [100, 250, 500, 1000, 2000, 5000, 10000];
    const step = niceSteps.find((s) => s >= rawStep) || 10000;
    const unalignedStart = coverageEndM ?? corridorStartM;

    const out: ChainageColumnBucket[] = [];
    let cur = viewRangeStartM;
    while (cur < viewRangeEndM && out.length < 24) {
      const nextBoundary = Math.min(
        viewRangeEndM,
        cur % step === 0 ? cur + step : Math.ceil(cur / step) * step
      );
      const safeTo = nextBoundary > cur ? nextBoundary : Math.min(viewRangeEndM, cur + step);
      out.push({
        fromM: cur,
        toM: safeTo,
        lengthM: safeTo - cur,
        isUnaligned: safeTo > unalignedStart,
      });
      cur = safeTo;
    }
    return out;
  }, [viewRangeStartM, viewRangeEndM, spanM, coverageEndM, corridorStartM]);

  const pctOf = (m: number) => ((m - viewRangeStartM) / spanM) * 100;

  const handleZoom = (factor: number) => {
    const center = Math.round((viewRangeStartM + viewRangeEndM) / 2);
    const nextSpan = Math.min(
      corridorEndM - corridorStartM,
      Math.max(1000, Math.round(spanM * factor))
    );
    let nextStart = Math.max(corridorStartM, Math.round(center - nextSpan / 2));
    let nextEnd = nextStart + nextSpan;
    if (nextEnd > corridorEndM) {
      nextEnd = corridorEndM;
      nextStart = Math.max(corridorStartM, corridorEndM - nextSpan);
    }
    onChangeWindow(nextStart, nextEnd);
  };

  const handleShift = (dir: -1 | 1) => {
    const step = Math.max(500, Math.round(spanM * 0.5));
    let nextStart = viewRangeStartM + dir * step;
    let nextEnd = nextStart + spanM;
    if (nextStart < corridorStartM) {
      nextStart = corridorStartM;
      nextEnd = Math.min(corridorEndM, corridorStartM + spanM);
    }
    if (nextEnd > corridorEndM) {
      nextEnd = corridorEndM;
      nextStart = Math.max(corridorStartM, corridorEndM - spanM);
    }
    onChangeWindow(nextStart, nextEnd);
  };

  const handleFitDefault = () => {
    const s = coverageStartM ?? corridorStartM;
    const e = coverageEndM ?? Math.min(corridorEndM, s + 10800);
    onChangeWindow(s, e);
  };

  const handleSliderChange = (nextStartM: number) => {
    const clampedStart = Math.max(
      corridorStartM,
      Math.min(corridorEndM - spanM, nextStartM)
    );
    onChangeWindow(clampedStart, Math.min(corridorEndM, clampedStart + spanM));
  };

  const showLhs = sideFilter === 'ALL' || sideFilter === 'LHS';
  const showRhs = sideFilter === 'ALL' || sideFilter === 'RHS';

  const isIntervalSelected = (iv: SpatialWorkInterval) =>
    selection?.kind === 'INTERVAL' &&
    selection.interval.slNo === iv.slNo &&
    selection.interval.side === iv.side;

  const isEntrySelected = (e: SpatialWorkEntryItem) =>
    selection?.kind === 'ENTRY' && selection.entry._id === e._id;

  const renderSideRows = (sideKey: 'LHS' | 'RHS', mirroredTop: boolean) => {
    const sideIntervals = workIntervals.filter((w) => w.side === sideKey);
    const orderedActs = mirroredTop
      ? [...visibleLinearActivities].reverse()
      : visibleLinearActivities;

    const activityRows = orderedActs.map((act) => {
      const rowEntries = entries.filter(
        (e) =>
          e.isLinearApplicable &&
          e.activityId === act.activityId &&
          e.side === sideKey
      );
      return (
        <div
          key={`${sideKey}-${act.activityId}`}
          className="flex border-b border-white/5 hover:bg-white/[0.02] h-9"
        >
          <div className="w-56 shrink-0 px-3 border-r border-white/10 flex items-center justify-between gap-2 text-[11px]">
            <span
              title={`#${act.boqSNo} ${act.shortName}`}
              className="text-slate-200 font-semibold truncate"
            >
              #{act.boqSNo} {act.shortName}
            </span>
            <span className="text-[9px] font-mono text-slate-400 shrink-0">{act.unit}</span>
          </div>
          <div className="relative flex-1 bg-[#040B15]">
            {columns.map((col) => (
              <div
                key={col.fromM}
                className={`absolute inset-y-0 border-r border-cyan-500/10 pointer-events-none ${
                  col.isUnaligned ? 'bg-amber-500/[0.03]' : ''
                }`}
                style={{
                  left: `${pctOf(col.fromM)}%`,
                  width: `${pctOf(col.toM) - pctOf(col.fromM)}%`,
                }}
              />
            ))}

            {rowEntries.map((entry) => {
              if (
                entry.toChainageM <= viewRangeStartM ||
                entry.fromChainageM >= viewRangeEndM
              ) {
                return null;
              }
              const visStart = Math.max(viewRangeStartM, entry.fromChainageM);
              const visEnd = Math.min(viewRangeEndM, entry.toChainageM);
              const leftPct = pctOf(visStart);
              const widthPct = Math.max(0.7, pctOf(visEnd) - leftPct);
              const selected = isEntrySelected(entry);
              const barColor =
                entry.stripState === 'COMPLETED'
                  ? 'bg-[#00E599]/85 hover:bg-[#00E599] border-[#00E599] text-black'
                  : entry.stripState === 'PARTIAL'
                  ? 'bg-amber-400/85 hover:bg-amber-400 border-amber-300 text-black'
                  : 'bg-blue-500/80 hover:bg-blue-400 border-blue-300 text-white';

              return (
                <button
                  key={entry._id}
                  type="button"
                  onClick={() => onSelect({ kind: 'ENTRY', entry })}
                  title={`${entry.activityShortName} (${sideKey} • ${entry.lane}) | Ch. ${formatChainagePlus(entry.fromChainageM)} → ${formatChainagePlus(entry.toChainageM)} (${entry.lengthM}m)`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-1.5 h-6 rounded border text-[9px] font-mono font-bold cursor-pointer overflow-hidden px-1 flex items-center justify-center transition-transform ${barColor} ${
                    selected ? 'ring-2 ring-white z-20 scale-y-110' : ''
                  }`}
                >
                  {widthPct > 3.8 ? `${entry.lane} (${entry.lengthM}m)` : ''}
                </button>
              );
            })}
          </div>
        </div>
      );
    });

    const intervalRow = (
      <div
        key={`${sideKey}-boq-intervals`}
        className="flex border-b border-white/10 bg-[#06101D] h-9"
      >
        <div className="w-56 shrink-0 px-3 border-r border-white/10 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-cyan-300 font-bold flex items-center gap-1.5 truncate">
            <Layers className="w-3 h-3 shrink-0" />
            BOQ Intervals ({sideIntervals.length})
          </span>
          <span className="text-[9px] font-mono text-cyan-400 shrink-0">
            {(sideIntervals.reduce((s, x) => s + x.lengthM, 0) / 1000).toFixed(1)}km
          </span>
        </div>
        <div className="relative flex-1">
          {columns.map((col) => (
            <div
              key={col.fromM}
              className="absolute inset-y-0 border-r border-cyan-500/10 pointer-events-none"
              style={{
                left: `${pctOf(col.fromM)}%`,
                width: `${pctOf(col.toM) - pctOf(col.fromM)}%`,
              }}
            />
          ))}
          {sideIntervals.map((iv) => {
            if (iv.toChainageM <= viewRangeStartM || iv.fromChainageM >= viewRangeEndM) {
              return null;
            }
            const visStart = Math.max(viewRangeStartM, iv.fromChainageM);
            const visEnd = Math.min(viewRangeEndM, iv.toChainageM);
            const leftPct = pctOf(visStart);
            const widthPct = Math.max(0.5, pctOf(visEnd) - leftPct);
            const selected = isIntervalSelected(iv);
            const overlappingEntries = entries.filter(
              (e) =>
                e.isLinearApplicable &&
                e.side === sideKey &&
                e.fromChainageM < iv.toChainageM &&
                e.toChainageM > iv.fromChainageM
            );
            return (
              <button
                key={`${sideKey}-iv-${iv.slNo}`}
                type="button"
                onClick={() =>
                  onSelect({
                    kind: 'INTERVAL',
                    interval: iv,
                    overlappingEntries,
                  })
                }
                title={`BOQ ${sideKey} #${iv.slNo}: Ch. ${formatChainagePlus(iv.fromChainageM)} → ${formatChainagePlus(iv.toChainageM)} (${iv.lengthM} m)`}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className={`absolute top-1.5 h-6 rounded border text-[9px] font-mono font-bold cursor-pointer overflow-hidden px-1 flex items-center justify-center ${
                  selected
                    ? 'bg-white text-black border-white z-20'
                    : sideKey === 'RHS'
                    ? 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200'
                    : 'bg-indigo-500/25 hover:bg-indigo-500/40 border-indigo-400/50 text-indigo-200'
                }`}
              >
                {widthPct > 2.2 ? `#${iv.slNo}` : ''}
              </button>
            );
          })}
        </div>
      </div>
    );

    return mirroredTop ? [...activityRows, intervalRow] : [intervalRow, ...activityRows];
  };

  const covLenKm =
    coverageStartM !== null && coverageEndM !== null
      ? ((coverageEndM - coverageStartM) / 1000).toFixed(2)
      : '0.00';
  const totalIntervalLengthKm = ((rhsTotalLengthM + lhsTotalLengthM) / 1000).toFixed(2);
  const executedKm = (executedLinearDeduplicatedM / 1000).toFixed(2);
  const plannedKm = (plannedLinearDeduplicatedM / 1000).toFixed(2);

  return (
    <section className="space-y-3">
      {/* Top Collapse Bar matching Screenshot 1 */}
      <div className="px-3.5 py-2 rounded-2xl bg-[#060D17] border border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs font-mono font-bold text-cyan-200">
            <Route className="w-3.5 h-3.5 text-cyan-300" />
            BFHL NH-12 Linear Progression Grid (Ch. {formatChainagePlus(corridorStartM)} to{' '}
            {formatChainagePlus(corridorEndM)})
          </span>
          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300">
            BOQ Master Format
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsCollapsed((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          {isCollapsed ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Expand Grid</span>
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Hide / Collapse</span>
            </>
          )}
        </button>
      </div>

      {!isCollapsed && (
        <div className="p-4 sm:p-5 rounded-3xl bg-[#050B14] border border-white/10 shadow-2xl space-y-4">
          {/* Hero Grid Title Banner matching Screenshot 1 */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-[#07131E] via-[#07101A] to-[#0B1726] border border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#00E599]/15 border border-[#00E599]/40 flex items-center justify-center shrink-0">
                <Route className="w-5 h-5 text-[#00E599]" />
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-slate-400">
                  MAJOR MAINTENANCE DASHBOARD
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white leading-tight">
                  BFHL NH-12 Linear Highway Progression Grid
                </h3>
                <div className="text-xs font-mono text-slate-400">
                  Baharampore–Farakka Section &nbsp;|&nbsp; Ch. {formatChainagePlus(corridorStartM)} to Ch.{' '}
                  {formatChainagePlus(corridorEndM)} (BHS)
                </div>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono text-slate-300">
              {linearActivities.length} Linear + {directSupplyActivities.length} MT Direct
            </span>
          </div>

          {/* 6 KPI Summary Cards matching Screenshot 1 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            {/* 1. TOTAL CORRIDOR */}
            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-white/10 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-slate-400">
                  1. TOTAL CORRIDOR
                </span>
                <span className="w-6 h-6 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-300 text-[10px]">
                  ⇄
                </span>
              </div>
              <div>
                <div className="text-2xl font-black text-white font-mono">
                  {((corridorEndM - corridorStartM) / 1000).toFixed(2)}{' '}
                  <span className="text-xs font-normal text-slate-400">km</span>
                </div>
                <div className="text-[11px] font-mono text-cyan-300 mt-0.5">
                  Ch. {formatChainagePlus(corridorStartM)} – {formatChainagePlus(corridorEndM)}
                </div>
              </div>
              <div className="pt-2 border-t border-white/5 flex justify-between text-[10px] font-mono text-slate-400">
                <span>50 Intervals</span>
                <span>BOQ Sum: {totalIntervalLengthKm} km</span>
              </div>
            </div>

            {/* 2. GPS ALIGNMENT COVERAGE */}
            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-purple-500/35 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-purple-300">
                  2. GPS ALIGNMENT
                </span>
                <span className="w-6 h-6 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-300 text-[10px]">
                  ⊘
                </span>
              </div>
              <div>
                <div className="text-2xl font-black text-white font-mono">
                  {covLenKm} <span className="text-xs font-normal text-slate-400">km</span>
                </div>
                <div className="text-[10px] font-mono text-purple-300 mt-0.5">
                  CSV {formatChainagePlus(coverageStartM)} → {formatChainagePlus(coverageEndM)}
                </div>
              </div>
              <div className="pt-2 border-t border-white/5 flex justify-between text-[10px] font-mono text-slate-400">
                <span>Unaligned</span>
                <span className="text-amber-300">
                  {(((corridorEndM - (coverageEndM ?? corridorStartM)) / 1000)).toFixed(2)} km
                </span>
              </div>
            </div>

            {/* 3. BOQ REPAIR INTERVALS */}
            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-cyan-500/30 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-cyan-300">
                  3. BOQ WORK INTERVALS
                </span>
                <span className="w-6 h-6 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-300 text-[10px]">
                  🛡
                </span>
              </div>
              <div>
                <div className="text-2xl font-black text-white font-mono">
                  {totalIntervalLengthKm}{' '}
                  <span className="text-xs font-normal text-slate-400">km</span>
                </div>
                <div className="text-[11px] font-mono text-cyan-300 mt-0.5">
                  RHS {(rhsTotalLengthM / 1000).toFixed(1)}k ({rhsIntervalsCount}) • LHS{' '}
                  {(lhsTotalLengthM / 1000).toFixed(1)}k ({lhsIntervalsCount})
                </div>
              </div>
              <div className="pt-2 border-t border-white/5 flex justify-between text-[10px] font-mono text-slate-400">
                <span>Source</span>
                <span className="text-cyan-300">BFHL_BOQ01.xlsx</span>
              </div>
            </div>

            {/* 4. EXECUTED LINEAR SCOPE */}
            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-emerald-500/35 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-[#00E599] flex items-center gap-1">
                  4. COMPLETED WORK
                  <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-[8px]">Overall</span>
                </span>
                <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-[#00E599] text-[10px]">
                  ✓
                </span>
              </div>
              <div>
                <div className="text-2xl font-black text-[#00E599] font-mono">
                  {executedKm} <span className="text-xs font-normal text-slate-400">km</span>
                </div>
                <div className="text-[11px] font-mono text-slate-300 mt-0.5">
                  Union ({entries.filter((e) => e.isLinearApplicable).length} linear entries)
                </div>
              </div>
              <div className="pt-2 border-t border-white/5 flex justify-between text-[10px] font-mono text-slate-400">
                <span>Unique Coverage</span>
                <span className="text-[#00E599]">actualAchievedQty</span>
              </div>
            </div>

            {/* 5. PLANNED LINEAR STRETCH */}
            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-white/10 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-slate-300">
                  5. PLANNED STRETCH
                </span>
                <span className="w-6 h-6 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-300 text-[10px]">
                  ◷
                </span>
              </div>
              <div>
                <div className="text-2xl font-black text-white font-mono">
                  {plannedKm} <span className="text-xs font-normal text-slate-400">km</span>
                </div>
                <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono text-amber-300">
                  {entries.filter((e) => e.stripState !== 'COMPLETED').length} Open / Partial
                </span>
              </div>
              <div className="pt-2 border-t border-white/5 flex justify-between text-[10px] font-mono text-slate-400">
                <span>Pending Linear</span>
                <span className="text-cyan-300">
                  {(Math.max(0, plannedLinearDeduplicatedM - executedLinearDeduplicatedM) / 1000).toFixed(2)} km
                </span>
              </div>
            </div>

            {/* 6. BOQ VALUE PROGRESS */}
            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-emerald-500/30 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-slate-300">
                  6. BOQ VALUE PROGRESS
                </span>
                <span className="w-6 h-6 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-[#00E599] text-[10px]">
                  %
                </span>
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-1 font-mono">
                  <span className="text-2xl font-black text-[#00E599]">
                    {boqValueProgressPct.toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {executedKm}/{totalIntervalLengthKm} km
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden mt-1.5">
                  <div
                    className="h-full rounded-full bg-[#00E599]"
                    style={{ width: `${Math.min(100, boqValueProgressPct)}%` }}
                  />
                </div>
              </div>
              <div className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[10px] font-mono text-amber-300 flex items-center justify-between">
                <span>GPS Outside CSV:</span>
                <strong>{entries.filter((e) => e.isLinearApplicable && !e.withinAlignmentCoverage).length}</strong>
              </div>
            </div>
          </div>

          {/* Left Activity List + Mirror Strip Chart Matrix (Matching Screenshot 2!) */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch">
            {/* Left Activities Selector Column (Screenshot 2) */}
            <div className="w-full lg:w-64 shrink-0 rounded-2xl bg-[#070E18] border border-white/10 p-3 flex flex-col gap-2.5">
              <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-cyan-300 pb-1 border-b border-white/10">
                <Layers className="w-3.5 h-3.5" />
                <span>ACTIVITIES ({linearActivities.length})</span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedActivityId('ALL')}
                className={`w-full text-left p-2.5 rounded-xl border cursor-pointer transition-colors flex items-center gap-2.5 ${
                  selectedActivityId === 'ALL'
                    ? 'bg-cyan-500/15 border-cyan-400/50 text-white'
                    : 'bg-[#040912] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <CheckSquare className="w-4 h-4 text-cyan-300 shrink-0" />
                <div>
                  <div className="text-xs font-bold leading-tight">All Activities</div>
                  <div className="text-[10px] text-slate-400">Complete view ({linearActivities.length} linear)</div>
                </div>
              </button>

              <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                {linearActivities.map((act) => {
                  const isActive = selectedActivityId === act.activityId;
                  return (
                    <button
                      key={act.activityId}
                      type="button"
                      onClick={() => setSelectedActivityId(act.activityId)}
                      className={`w-full text-left px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-[#00E599]/15 border-[#00E599]/50 text-white font-bold'
                          : 'bg-[#040912] border-white/5 text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span className="truncate flex items-center gap-1.5">
                        <ActivityIcon className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">
                          #{act.boqSNo} {act.shortName}
                        </span>
                      </span>
                      {act.entryCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-[#00E599] text-[9px] font-mono shrink-0">
                          {act.entryCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Excluded Non-Linear Direct MT Summary in Sidebar Footer */}
              {directSupplyActivities.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[9px] font-mono uppercase text-amber-300 flex items-center gap-1">
                    <Package className="w-3 h-3" />
                    Non-Linear Direct MT ({directSupplyActivities.length})
                  </div>
                  {directSupplyActivities.map((act) => (
                    <div
                      key={act.activityId}
                      className="px-2 py-1.5 rounded-lg bg-[#040912] border border-white/5 flex items-center justify-between text-[10px] font-mono"
                    >
                      <span className="text-slate-300 truncate">#{act.boqSNo} {act.shortName}</span>
                      <span className="text-[#00E599] shrink-0">
                        {formatQty(act.achievedQty, act.unit)}/{formatQty(act.boqTargetQty, act.unit)} MT
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Main Strip Grid Area (Matching Screenshot 2!) */}
            <div className="flex-1 min-w-0 rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden flex flex-col">
              {/* Top Strip Matrix Toolbar */}
              <div className="px-3.5 py-2.5 bg-[#050B14] border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex p-0.5 rounded-xl bg-[#0A1320] border border-white/10 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => onTimelineModeChange('OVERALL')}
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      timelineMode === 'OVERALL'
                        ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Overall View (All History)
                  </button>
                  <button
                    type="button"
                    onClick={() => onTimelineModeChange('DAILY_DPR')}
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      timelineMode === 'DAILY_DPR'
                        ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Daily DPR View
                  </button>
                </div>

                {/* Search Chainage */}
                <form onSubmit={onChainageSearchSubmit} className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={chainageSearchInput}
                      onChange={(e) => onChainageSearchInputChange(e.target.value)}
                      placeholder="Search Ch. (e.g. 193+400)"
                      aria-label="Search Chainage"
                      className="pl-8 pr-3 py-1.5 w-44 sm:w-52 rounded-xl bg-[#0A1320] border border-white/15 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold cursor-pointer"
                  >
                    Go
                  </button>
                </form>

                {/* Zoom / Fit / Reset Controls */}
                <div className="inline-flex items-center rounded-xl bg-[#0A1320] border border-white/10 text-[11px] font-mono overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleZoom(0.65)}
                    title="Zoom In Strip Chart"
                    className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 text-slate-300 border-x border-white/10">{zoomPct}%</span>
                  <button
                    type="button"
                    onClick={() => handleZoom(1.5)}
                    title="Zoom Out Strip Chart"
                    className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleFitDefault}
                    className="px-2.5 py-1 text-cyan-300 hover:bg-white/5 border-l border-white/10 inline-flex items-center gap-1 cursor-pointer font-bold"
                  >
                    <Maximize2 className="w-3 h-3" />
                    Fit
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeWindow(corridorStartM, corridorEndM)}
                    title="View Full 100.6 km Corridor"
                    className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/5 border-l border-white/10 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Status Legend Bar (Screenshot 2) */}
              <div className="px-3.5 py-2 bg-[#040912] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-300">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-slate-400 uppercase font-bold">STATUS LEGEND:</span>
                  <span className="inline-flex items-center gap-1 text-[#00E599]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#00E599]" />
                    Completed
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    Partially Completed
                  </span>
                  <span className="inline-flex items-center gap-1 text-blue-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                    Planned (Morning)
                  </span>
                  <span className="inline-flex items-center gap-1 text-cyan-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-500/40 border border-cyan-400" />
                    Official BOQ Interval (LHS / RHS)
                  </span>
                </div>
                <span className="text-slate-400">
                  50 Intervals • Ch. {formatChainagePlus(corridorStartM)} to{' '}
                  {formatChainagePlus(corridorEndM)}
                </span>
              </div>

              {/* Mirror Progression Grid Canvas */}
              <div className="overflow-x-auto flex-1">
                <div className="min-w-[780px]">
                  {/* TOP MIRROR: LHS LAYER PROGRESSION */}
                  {showLhs && (
                    <div>
                      <div className="flex bg-[#06111E] border-b border-cyan-500/25">
                        <button
                          type="button"
                          onClick={() => setLhsOpen((v) => !v)}
                          className="w-56 shrink-0 px-3 py-1.5 border-r border-white/10 flex items-center justify-between text-xs font-black text-indigo-300 cursor-pointer hover:bg-white/5"
                        >
                          <span>LHS {lhsOpen ? '⌃' : '⌄'} <span className="text-[9px] text-slate-400 font-mono">MCW</span></span>
                          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300">
                            LHS LAYER PROGRESSION
                          </span>
                        </button>
                        <div className="flex-1 bg-[#050C15]" />
                      </div>
                      {lhsOpen && renderSideRows('LHS', true)}
                    </div>
                  )}

                  {/* CENTER DIVIDER: CENTRELINE CHAINAGE (From Ch. / To Ch. / Length m — Screenshot 2!) */}
                  <div className="relative flex border-y-2 border-cyan-500/35 bg-[#030811]">
                    <div className="w-56 shrink-0 border-r border-white/15 flex">
                      <div className="w-24 px-2 py-2 border-r border-white/10 flex flex-col items-center justify-center text-center text-[9px] font-mono font-bold text-slate-400">
                        <MapPin className="w-3.5 h-3.5 text-cyan-300 mb-0.5" />
                        CENTRELINE
                        <span>CHAINAGE</span>
                      </div>
                      <div className="flex-1 flex flex-col justify-between text-[10px] font-mono font-bold">
                        <div className="px-2 py-1 border-b border-white/5 text-slate-300">From Ch.</div>
                        <div className="px-2 py-1 border-b border-white/5 text-slate-300">To Ch.</div>
                        <div className="px-2 py-1 text-slate-300">Length (m)</div>
                      </div>
                    </div>

                    <div className="relative flex-1 flex">
                      {columns.map((col) => (
                        <div
                          key={col.fromM}
                          style={{ width: `${pctOf(col.toM) - pctOf(col.fromM)}%` }}
                          className={`border-r border-white/10 last:border-r-0 flex flex-col justify-between text-center font-mono text-[10px] ${
                            col.isUnaligned ? 'bg-amber-500/5' : ''
                          }`}
                        >
                          <div className="py-1 border-b border-white/5 text-cyan-300 font-bold truncate px-1">
                            {formatChainagePlus(col.fromM)}
                          </div>
                          <div className="py-1 border-b border-white/5 text-slate-200 truncate px-1">
                            {formatChainagePlus(col.toM)}
                          </div>
                          <div className="py-1 text-amber-300 font-bold truncate px-1">
                            {col.lengthM.toLocaleString('en-IN')}m
                          </div>
                        </div>
                      ))}

                      {focusedChainageM !== null &&
                        focusedChainageM >= viewRangeStartM &&
                        focusedChainageM <= viewRangeEndM && (
                          <div
                            className="absolute inset-y-0 border-l-2 border-rose-400 z-30 pointer-events-none"
                            style={{ left: `${pctOf(focusedChainageM)}%` }}
                          />
                        )}
                    </div>
                  </div>

                  {/* BOTTOM MIRROR: RHS LAYER PROGRESSION */}
                  {showRhs && (
                    <div>
                      <div className="flex bg-[#06111E] border-b border-cyan-500/25">
                        <button
                          type="button"
                          onClick={() => setRhsOpen((v) => !v)}
                          className="w-56 shrink-0 px-3 py-1.5 border-r border-white/10 flex items-center justify-between text-xs font-black text-cyan-300 cursor-pointer hover:bg-white/5"
                        >
                          <span>RHS {rhsOpen ? '⌄' : '⌃'} <span className="text-[9px] text-slate-400 font-mono">MCW</span></span>
                          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300">
                            RHS LAYER PROGRESSION
                          </span>
                        </button>
                        <div className="flex-1 bg-[#050C15]" />
                      </div>
                      {rhsOpen && renderSideRows('RHS', false)}
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Horizontal Corridor Scrubber matching Screenshot 2 */}
              <div className="px-3.5 py-2.5 bg-[#040912] border-t border-white/10 flex flex-wrap items-center gap-3 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={handleFitDefault}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[#00E599] font-bold cursor-pointer shrink-0"
                >
                  Start: Ch. {formatChainagePlus(corridorStartM)}
                </button>

                <button
                  type="button"
                  onClick={() => handleShift(-1)}
                  disabled={viewRangeStartM <= corridorStartM}
                  aria-label="Previous Chainage Window"
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                <input
                  type="range"
                  aria-label="Corridor Chainage Window Slider"
                  min={corridorStartM}
                  max={Math.max(corridorStartM, corridorEndM - spanM)}
                  step={100}
                  value={viewRangeStartM}
                  onChange={(e) => handleSliderChange(Number(e.target.value))}
                  className="flex-1 min-w-[140px] accent-cyan-400 cursor-pointer"
                />

                <button
                  type="button"
                  onClick={() => handleShift(1)}
                  disabled={viewRangeEndM >= corridorEndM}
                  aria-label="Next Chainage Window"
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                <span className="text-slate-300 whitespace-nowrap">
                  Showing <strong className="text-white">Ch. {formatChainagePlus(viewRangeStartM)}</strong> –{' '}
                  <strong className="text-white">{formatChainagePlus(viewRangeEndM)}</strong>{' '}
                  <span className="text-slate-500">(Total: {((corridorEndM - corridorStartM) / 1000).toFixed(3)} km)</span>
                </span>

                <button
                  type="button"
                  onClick={() =>
                    onChangeWindow(Math.max(corridorStartM, corridorEndM - spanM), corridorEndM)
                  }
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[#00E599] font-bold cursor-pointer shrink-0"
                >
                  End: Ch. {formatChainagePlus(corridorEndM)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
