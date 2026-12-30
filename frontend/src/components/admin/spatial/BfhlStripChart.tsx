import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityTypeCategory,
  SpatialActivityItem,
  SpatialSelection,
  SpatialWorkEntryItem,
  SpatialWorkInterval,
} from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import {
  Activity as ActivityIcon,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Filter,
  Layers,
  MapPin,
  Maximize,
  Maximize2,
  Minimize,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Route,
  Search,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface StripChartFilterState {
  startDate: string;
  endDate: string;
  activityType: 'ALL' | ActivityTypeCategory;
  activityId: string;
  side: string;
  teamLeadId: string;
}

interface BfhlStripChartProps {
  activities: SpatialActivityItem[];
  workIntervals: SpatialWorkInterval[];
  entries: SpatialWorkEntryItem[];
  teamLeadsFilterOptions: {
    _id: string;
    fullName: string;
    username: string;
    entryCount: number;
  }[];
  corridorStartM: number;
  corridorEndM: number;
  coverageStartM: number | null;
  coverageEndM: number | null;
  appliedFilters: StripChartFilterState;
  onFiltersPatch: (patch: Partial<StripChartFilterState>) => void;
  onResetFilters?: () => void;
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

interface ClusteredStripBlock {
  key: string;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  stripState: 'COMPLETED' | 'PARTIAL' | 'PLANNED';
  primaryEntry: SpatialWorkEntryItem;
  clusterEntries: SpatialWorkEntryItem[];
  subLane: number;
}

/**
 * Groups repeated entries on the same stretch & state into a single block and assigns
 * non-overlapping vertical sub-lanes when distinct stretches overlap on the same activity track.
 */
function buildDeduplicatedTrackBlocks(rowEntries: SpatialWorkEntryItem[]): {
  blocks: ClusteredStripBlock[];
  subLaneCount: number;
} {
  const clusterMap = new Map<string, SpatialWorkEntryItem[]>();
  for (const entry of rowEntries) {
    const key = `${entry.fromChainageM}:${entry.toChainageM}:${entry.stripState}`;
    const list = clusterMap.get(key) || [];
    list.push(entry);
    clusterMap.set(key, list);
  }

  const rawBlocks: Omit<ClusteredStripBlock, 'subLane'>[] = Array.from(clusterMap.entries())
    .map(([key, list]) => {
      const sorted = list.slice().sort((a, b) => b.workDate.localeCompare(a.workDate));
      return {
        key,
        fromChainageM: sorted[0].fromChainageM,
        toChainageM: sorted[0].toChainageM,
        lengthM: sorted[0].lengthM,
        stripState: sorted[0].stripState,
        primaryEntry: sorted[0],
        clusterEntries: sorted,
      };
    })
    .sort((a, b) => a.fromChainageM - b.fromChainageM || b.toChainageM - a.toChainageM);

  const laneEnds: number[] = [];
  const blocks: ClusteredStripBlock[] = rawBlocks.map((b) => {
    let assignedLane = laneEnds.findIndex((endM) => endM <= b.fromChainageM);
    if (assignedLane === -1) {
      assignedLane = laneEnds.length;
      laneEnds.push(b.toChainageM);
    } else {
      laneEnds[assignedLane] = b.toChainageM;
    }
    return { ...b, subLane: assignedLane };
  });

  return { blocks, subLaneCount: Math.max(1, laneEnds.length) };
}

export const BfhlStripChart: React.FC<BfhlStripChartProps> = ({
  activities,
  workIntervals,
  entries,
  teamLeadsFilterOptions,
  corridorStartM,
  corridorEndM,
  coverageStartM,
  coverageEndM,
  appliedFilters,
  onFiltersPatch,
  onResetFilters,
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [lhsOpen, setLhsOpen] = useState(true);
  const [rhsOpen, setRhsOpen] = useState(true);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    const onResize = () => setIsNarrowViewport(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isFullscreen]);

  const toggleFullscreen = async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        if (containerRef.current?.requestFullscreen) {
          await containerRef.current.requestFullscreen();
        }
      } catch {
        // React fixed-viewport fallback remains active
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  };

  // Strict category counts from actual 24 BOQ master items
  const allCount = activities.length;
  const mainCount = useMemo(
    () => activities.filter((a) => a.activityType === 'Main').length,
    [activities]
  );
  const miscCount = useMemo(
    () => activities.filter((a) => a.activityType === 'Miscellaneous').length,
    [activities]
  );

  const categoryScopedActivities = useMemo(() => {
    if (appliedFilters.activityType === 'ALL') return activities;
    return activities.filter((a) => a.activityType === appliedFilters.activityType);
  }, [activities, appliedFilters.activityType]);

  const visibleActivities = useMemo(() => {
    if (appliedFilters.activityId === 'ALL') return categoryScopedActivities;
    return categoryScopedActivities.filter(
      (a) => a.activityId === appliedFilters.activityId
    );
  }, [categoryScopedActivities, appliedFilters.activityId]);

  const linearActivities = useMemo(
    () => visibleActivities.filter((a) => a.isLinearApplicable),
    [visibleActivities]
  );

  const directSupplyActivities = useMemo(
    () => visibleActivities.filter((a) => !a.isLinearApplicable),
    [visibleActivities]
  );

  const focusedActivityObj = useMemo(
    () =>
      appliedFilters.activityId !== 'ALL'
        ? activities.find((a) => a.activityId === appliedFilters.activityId) || null
        : null,
    [activities, appliedFilters.activityId]
  );

  const spanM = Math.max(200, viewRangeEndM - viewRangeStartM);
  const baseDefaultSpan = coverageEndM
    ? coverageEndM - (coverageStartM ?? corridorStartM)
    : 10800;
  const effectiveZoomDisplayPct = Math.round(zoomScale * 100);

  // Adaptive horizontal canvas + row heights driven by zoomScale so zooming enlarges content
  const labelColWidthPx = Math.round(
    (isNarrowViewport ? 168 : 288) + Math.max(0, zoomScale - 1) * (isNarrowViewport ? 22 : 44)
  );
  const gridMinWidthPx = Math.round((isNarrowViewport ? 720 : 960) * zoomScale);
  const subLaneHeightPx = Math.round(30 * zoomScale);
  const intervalRowHeightPx = Math.round(58 * zoomScale);
  const textScaleClass =
    zoomScale >= 1.75 ? 'text-xs' : zoomScale >= 1.25 ? 'text-[11px]' : 'text-[10px]';
  const labelTitleClass =
    zoomScale >= 1.5 ? 'text-sm font-bold' : 'text-xs font-bold';

  // Chainage ruler buckets
  const columns = useMemo<ChainageColumnBucket[]>(() => {
    const targetCols = Math.min(18, Math.max(8, Math.round(10 * zoomScale)));
    const rawStep = spanM / targetCols;
    const niceSteps = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
    const step = niceSteps.find((s) => s >= rawStep) || 10000;
    const unalignedStart = coverageEndM ?? corridorStartM;

    const out: ChainageColumnBucket[] = [];
    let cur = viewRangeStartM;
    while (cur < viewRangeEndM && out.length < 32) {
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
  }, [viewRangeStartM, viewRangeEndM, spanM, zoomScale, coverageEndM, corridorStartM]);

  const pctOf = (m: number) => ((m - viewRangeStartM) / spanM) * 100;

  const handleZoomIn = () => {
    setZoomScale((prev) => Math.min(3, Math.round((prev + 0.25) * 100) / 100));
  };

  const handleZoomOut = () => {
    if (zoomScale > 0.75) {
      setZoomScale((prev) => Math.max(0.75, Math.round((prev - 0.25) * 100) / 100));
    } else if (spanM < corridorEndM - corridorStartM) {
      const center = Math.round((viewRangeStartM + viewRangeEndM) / 2);
      const nextSpan = Math.min(corridorEndM - corridorStartM, Math.round(spanM * 1.4));
      let nextStart = Math.max(corridorStartM, Math.round(center - nextSpan / 2));
      let nextEnd = nextStart + nextSpan;
      if (nextEnd > corridorEndM) {
        nextEnd = corridorEndM;
        nextStart = Math.max(corridorStartM, corridorEndM - nextSpan);
      }
      onChangeWindow(nextStart, nextEnd);
    }
  };

  const handleFitToScreen = () => {
    setZoomScale(1);
    const s = coverageStartM ?? corridorStartM;
    const e = coverageEndM ?? Math.min(corridorEndM, s + baseDefaultSpan);
    onChangeWindow(s, e);
  };

  const handleResetZoom = () => {
    setZoomScale(1);
    const s = coverageStartM ?? corridorStartM;
    const e = coverageEndM ?? Math.min(corridorEndM, s + 10800);
    onChangeWindow(s, e);
  };

  const handleShift = (dir: -1 | 1) => {
    const step = Math.max(500, Math.round(spanM * 0.45));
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

  const handleSliderChange = (nextStartM: number) => {
    const clampedStart = Math.max(
      corridorStartM,
      Math.min(corridorEndM - spanM, nextStartM)
    );
    onChangeWindow(clampedStart, Math.min(corridorEndM, clampedStart + spanM));
  };

  const handleCategoryViewSelect = (nextType: 'ALL' | ActivityTypeCategory) => {
    let nextActId = appliedFilters.activityId;
    if (nextType !== 'ALL' && nextActId !== 'ALL') {
      const sel = activities.find((a) => a.activityId === nextActId);
      if (sel && sel.activityType !== nextType) nextActId = 'ALL';
    }
    onFiltersPatch({ activityType: nextType, activityId: nextActId });
  };

  const showLhs = appliedFilters.side === 'ALL' || appliedFilters.side === 'LHS';
  const showRhs = appliedFilters.side === 'ALL' || appliedFilters.side === 'RHS';

  const isIntervalSelected = (iv: SpatialWorkInterval) =>
    selection?.kind === 'INTERVAL' &&
    selection.interval.slNo === iv.slNo &&
    selection.interval.side === iv.side;

  const isEntrySelected = (e: SpatialWorkEntryItem) =>
    selection?.kind === 'ENTRY' &&
    (selection.entry._id === e._id ||
      selection.clusterEntries?.some((ce) => ce._id === e._id));

  const renderSideSection = (sideKey: 'LHS' | 'RHS', mirroredTop: boolean) => {
    const sideIntervals = workIntervals.filter((w) => w.side === sideKey);
    const sideEntries = entries.filter(
      (e) =>
        e.isLinearApplicable &&
        e.side === sideKey &&
        visibleActivities.some((a) => a.activityId === e.activityId)
    );
    const orderedActs = mirroredTop
      ? [...linearActivities].reverse()
      : linearActivities;

    const activityRows = orderedActs.map((act, idx) => {
      const rowEntries = sideEntries.filter((e) => e.activityId === act.activityId);
      const { blocks, subLaneCount } = buildDeduplicatedTrackBlocks(rowEntries);
      const dynamicRowHeight = Math.max(
        Math.round(54 * zoomScale),
        16 + subLaneCount * subLaneHeightPx
      );

      // Deduplicated planned envelopes for clear Planned vs Actual visual comparison
      const plannedEnvelopes = Array.from(
        new Map(
          rowEntries
            .filter((e) => e.plannedToChainageM > e.plannedFromChainageM)
            .map((e) => [
              `${e.plannedFromChainageM}:${e.plannedToChainageM}`,
              { fromM: e.plannedFromChainageM, toM: e.plannedToChainageM },
            ])
        ).values()
      );

      return (
        <div
          key={`${sideKey}-${act.activityId}`}
          style={{ minHeight: `${dynamicRowHeight}px` }}
          className={`flex border-b border-white/10 transition-colors ${idx % 2 === 0 ? 'bg-[#060E1A]' : 'bg-[#081221]'
            } hover:bg-[#0B172A]`}
        >
          {/* Sticky Left Readable Activity Label Column */}
          <div
            style={{ width: `${labelColWidthPx}px` }}
            className="sticky left-0 z-20 shrink-0 px-2 sm:px-3.5 py-2 border-r border-white/15 bg-inherit flex flex-col justify-center gap-1 shadow-[4px_0_12px_rgba(0,0,0,0.45)]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 font-mono text-[10px] font-bold text-cyan-300 shrink-0">
                  #{act.boqSNo}
                </span>
                <span
                  title={act.shortName}
                  className={`${labelTitleClass} text-white truncate`}
                >
                  {act.shortName}
                </span>
              </div>
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold shrink-0 ${act.activityType === 'Main'
                  ? 'bg-emerald-500/15 text-[#00E599] border border-emerald-500/30'
                  : 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                  }`}
              >
                {act.activityType === 'Main' ? 'MAIN' : 'MISC'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
              <span>Unit: <strong className="text-slate-200">{act.unit}</strong></span>
              <span className={rowEntries.length > 0 ? 'text-[#00E599] font-semibold' : 'text-slate-500'}>
                {rowEntries.length > 0
                  ? `${rowEntries.length} ${rowEntries.length === 1 ? 'entry' : 'entries'} (${sideKey})`
                  : 'No entries'}
              </span>
            </div>
          </div>

          {/* Chainage Linear Track */}
          <div className="relative flex-1">
            {columns.map((col) => (
              <div
                key={col.fromM}
                className={`absolute inset-y-0 border-r border-cyan-500/10 pointer-events-none ${col.isUnaligned ? 'bg-amber-500/[0.03]' : ''
                  }`}
                style={{
                  left: `${pctOf(col.fromM)}%`,
                  width: `${pctOf(col.toM) - pctOf(col.fromM)}%`,
                }}
              />
            ))}

            {/* Planned Morning Envelopes */}
            {plannedEnvelopes.map((env) => {
              if (env.toM <= viewRangeStartM || env.fromM >= viewRangeEndM) return null;
              const visStart = Math.max(viewRangeStartM, env.fromM);
              const visEnd = Math.min(viewRangeEndM, env.toM);
              const leftPct = pctOf(visStart);
              const widthPct = Math.max(0.6, pctOf(visEnd) - leftPct);
              return (
                <div
                  key={`plan-${env.fromM}-${env.toM}`}
                  title={`Planned Stretch: Ch. ${formatChainagePlus(env.fromM)} → ${formatChainagePlus(env.toM)} (${env.toM - env.fromM} m)`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className="absolute inset-y-1.5 rounded border border-dashed border-blue-400/50 bg-blue-500/[0.08] pointer-events-none"
                />
              );
            })}

            {/* Deduplicated Actual / Planned Work Blocks */}
            {blocks.map((block) => {
              if (
                block.toChainageM <= viewRangeStartM ||
                block.fromChainageM >= viewRangeEndM
              ) {
                return null;
              }
              const visStart = Math.max(viewRangeStartM, block.fromChainageM);
              const visEnd = Math.min(viewRangeEndM, block.toChainageM);
              const leftPct = pctOf(visStart);
              const widthPct = Math.max(0.85, pctOf(visEnd) - leftPct);
              const selected = isEntrySelected(block.primaryEntry);
              const countBadge =
                block.clusterEntries.length > 1 ? ` ×${block.clusterEntries.length}` : '';

              const barColor =
                block.stripState === 'COMPLETED'
                  ? 'bg-[#00E599] hover:bg-[#19f3ab] border-emerald-200 text-black shadow-sm shadow-emerald-500/30'
                  : block.stripState === 'PARTIAL'
                    ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-black shadow-sm shadow-amber-500/25'
                    : 'bg-blue-500 hover:bg-blue-400 border-blue-300 text-white shadow-sm shadow-blue-500/25';

              const topPx = 8 + block.subLane * subLaneHeightPx;
              const barH = Math.max(22, subLaneHeightPx - 6);

              return (
                <button
                  key={block.key}
                  type="button"
                  onClick={() =>
                    onSelect({
                      kind: 'ENTRY',
                      entry: block.primaryEntry,
                      clusterEntries: block.clusterEntries,
                    })
                  }
                  title={`${act.shortName} (${sideKey}) | Ch. ${formatChainagePlus(block.fromChainageM)} → ${formatChainagePlus(block.toChainageM)} (${block.lengthM} m) • ${block.stripState}${block.clusterEntries.length > 1
                    ? ` (${block.clusterEntries.length} grouped records on stretch)`
                    : ''
                    }`}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    top: `${topPx}px`,
                    height: `${barH}px`,
                  }}
                  className={`absolute rounded-md border ${textScaleClass} font-mono font-bold cursor-pointer overflow-hidden px-1.5 flex items-center justify-center whitespace-nowrap transition-transform ${barColor} ${selected ? 'ring-2 ring-white z-20 scale-[1.02]' : 'z-10'
                    }`}
                >
                  {widthPct * zoomScale > 7
                    ? `${formatChainagePlus(block.fromChainageM)}–${formatChainagePlus(block.toChainageM)} (${block.lengthM}m)${countBadge}`
                    : widthPct * zoomScale > 3
                      ? `${block.lengthM}m${countBadge}`
                      : countBadge || ''}
                </button>
              );
            })}
          </div>
        </div>
      );
    });

    // Clear Official BOQ Interval Track
    const intervalRow = (
      <div
        key={`${sideKey}-boq-intervals`}
        style={{ minHeight: `${intervalRowHeightPx}px` }}
        className="flex border-b border-cyan-500/25 bg-[#04101E]"
      >
        <div
          style={{ width: `${labelColWidthPx}px` }}
          className="sticky left-0 z-20 shrink-0 px-2 sm:px-3.5 py-2 border-r border-white/15 bg-[#04101E] flex flex-col justify-center gap-0.5 shadow-[4px_0_12px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-cyan-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 shrink-0" />
              {sideKey} BOQ Intervals ({sideIntervals.length})
            </span>
            <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-[10px] font-mono font-bold text-cyan-200">
              {(sideIntervals.reduce((s, x) => s + x.lengthM, 0) / 1000).toFixed(2)} km
            </span>
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            Click any BOQ stretch to inspect item &amp; remaining balance
          </span>
        </div>

        <div className="relative flex-1">
          {columns.map((col) => (
            <div
              key={col.fromM}
              className={`absolute inset-y-0 border-r border-cyan-500/10 pointer-events-none ${col.isUnaligned ? 'bg-amber-500/[0.03]' : ''
                }`}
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
            const widthPct = Math.max(0.75, pctOf(visEnd) - leftPct);
            const selected = isIntervalSelected(iv);

            const overlappingEntries = entries.filter(
              (e) =>
                e.isLinearApplicable &&
                e.side === sideKey &&
                e.fromChainageM < iv.toChainageM &&
                e.toChainageM > iv.fromChainageM &&
                visibleActivities.some((a) => a.activityId === e.activityId)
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
                    focusedActivity: focusedActivityObj,
                    allActivities: activities,
                  })
                }
                title={`${sideKey} BOQ Interval #${iv.slNo}: Ch. ${formatChainagePlus(iv.fromChainageM)} → ${formatChainagePlus(iv.toChainageM)} (${iv.lengthM} m) • ${overlappingEntries.length} work entries`}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className={`absolute top-2 bottom-2 rounded-lg border ${textScaleClass} font-mono font-bold cursor-pointer overflow-hidden px-1.5 flex flex-col items-center justify-center leading-tight transition-all ${selected
                  ? 'bg-white text-black border-white z-20 ring-2 ring-cyan-400'
                  : sideKey === 'RHS'
                    ? 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/60 text-cyan-100'
                    : 'bg-indigo-500/25 hover:bg-indigo-500/40 border-indigo-400/60 text-indigo-100'
                  }`}
              >
                {widthPct * zoomScale > 8 ? (
                  <>
                    <span>
                      #{iv.slNo} ({iv.lengthM}m)
                    </span>
                    <span className="text-[9px] opacity-85 truncate max-w-full">
                      {formatChainagePlus(iv.fromChainageM)}–{formatChainagePlus(iv.toChainageM)}
                    </span>
                  </>
                ) : widthPct * zoomScale > 2.2 ? (
                  <span>#{iv.slNo}</span>
                ) : null}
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
    <section
      ref={containerRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[95] bg-[#040810] overflow-y-auto p-4 sm:p-6 space-y-3'
          : 'space-y-3'
      }
    >
      {/* Top Collapse Bar */}
      <div className="px-3.5 py-2 rounded-2xl bg-[#060D17] border border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs font-mono font-bold text-cyan-200">
            <Route className="w-3.5 h-3.5 text-cyan-300" />
            BFHL NH-12 Strip Chart Progression Grid (Ch. {formatChainagePlus(corridorStartM)} to{' '}
            {formatChainagePlus(corridorEndM)})
          </span>
          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300">
            {visibleActivities.length} / 24 Active BOQ Items
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-bold text-cyan-200 cursor-pointer"
          >
            {isFullscreen ? (
              <>
                <Minimize className="w-3.5 h-3.5" />
                <span>Exit Full Screen</span>
              </>
            ) : (
              <>
                <Maximize className="w-3.5 h-3.5" />
                <span>Full Screen</span>
              </>
            )}
          </button>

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
      </div>

      {!isCollapsed && (
        <div className="p-4 sm:p-5 rounded-3xl bg-[#050B14] border border-white/10 shadow-2xl space-y-4">
          {/* Header Banner + BOQ Category & Carriageway View Switchers (Sections 1 & 2) */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-[#07131E] via-[#07101A] to-[#0B1726] border border-white/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-[#00E599]/15 border border-[#00E599]/40 flex items-center justify-center shrink-0">
                  <Route className="w-5 h-5 text-[#00E599]" />
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-widest text-slate-400">
                    HIGHWAY PROJECT MONITORING • LINEAR STRIP CHART
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-white leading-tight">
                    BFHL NH-12 Linear Highway Progression Grid
                  </h3>
                  <div className="text-xs font-mono text-slate-400">
                    Baharampore–Farakka Section &nbsp;|&nbsp; Ch. {formatChainagePlus(corridorStartM)} to Ch.{' '}
                    {formatChainagePlus(corridorEndM)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-slate-200">
                  Linear Tracks: <strong className="text-cyan-300">{linearActivities.length}</strong>
                  {directSupplyActivities.length > 0 && (
                    <> • Direct MT: <strong className="text-amber-300">{directSupplyActivities.length}</strong></>
                  )}
                </span>
              </div>
            </div>

            {/* Primary View Controls: BOQ Category + Carriageway Side */}
            <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              {/* Section 1: ALL ACTIVITIES | MAIN BOQ | MISCELLANEOUS BOQ */}
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
                  BOQ View:
                </span>
                <div className="flex flex-wrap sm:inline-flex p-1 rounded-xl bg-[#040912] border border-white/15 gap-1 w-full sm:w-auto">
                  {(
                    [
                      { key: 'ALL', label: `ALL ACTIVITIES (${allCount})` },
                      { key: 'Main', label: `MAIN BOQ (${mainCount})` },
                      { key: 'Miscellaneous', label: `MISCELLANEOUS BOQ (${miscCount})` },
                    ] as const
                  ).map((opt) => {
                    const active = appliedFilters.activityType === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleCategoryViewSelect(opt.key)}
                        className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-mono font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#00E599] text-black shadow-sm'
                            : 'text-slate-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section 2: LHS | RHS | BOTH */}
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
                  Carriageway:
                </span>
                <div className="flex flex-wrap sm:inline-flex p-1 rounded-xl bg-[#040912] border border-white/15 gap-1 w-full sm:w-auto">
                  {(
                    [
                      { key: 'LHS', label: `LHS (${lhsIntervalsCount})` },
                      { key: 'RHS', label: `RHS (${rhsIntervalsCount})` },
                      { key: 'ALL', label: 'BOTH (LHS & RHS)' },
                    ] as const
                  ).map((s) => {
                    const active = appliedFilters.side === s.key;
                    return (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => onFiltersPatch({ side: s.key })}
                        className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-mono font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-400 text-black shadow-sm'
                            : 'text-slate-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Section 7: Integrated Activity, Date Range & Team Lead Filter Bar */}
            <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
              <div className="lg:col-span-4">
                <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                  <Filter className="w-3 h-3 text-cyan-300" />
                  Activity ({categoryScopedActivities.length})
                </label>
                <select
                  aria-label="Strip Chart Activity Filter"
                  value={appliedFilters.activityId}
                  onChange={(e) => onFiltersPatch({ activityId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="ALL">
                    All {appliedFilters.activityType === 'ALL' ? '' : `${appliedFilters.activityType} `}
                    BOQ Activities ({categoryScopedActivities.length})
                  </option>
                  {categoryScopedActivities.map((a) => (
                    <option key={a.activityId} value={a.activityId}>
                      #{a.boqSNo} • {a.shortName} ({a.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-cyan-300" />
                  From Date
                </label>
                <input
                  type="date"
                  aria-label="Strip Chart Start Date"
                  value={appliedFilters.startDate}
                  onChange={(e) => onFiltersPatch({ startDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-[#040912] border border-white/15 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-cyan-300" />
                  To Date
                </label>
                <input
                  type="date"
                  aria-label="Strip Chart End Date"
                  value={appliedFilters.endDate}
                  onChange={(e) => onFiltersPatch({ endDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-[#040912] border border-white/15 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                  <Users className="w-3 h-3 text-cyan-300" />
                  Team Lead
                </label>
                <select
                  aria-label="Strip Chart Team Lead Filter"
                  value={appliedFilters.teamLeadId}
                  onChange={(e) => onFiltersPatch({ teamLeadId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="ALL">All Team Leads ({teamLeadsFilterOptions.length})</option>
                  {teamLeadsFilterOptions.map((tl) => (
                    <option key={tl._id} value={tl._id}>
                      {tl.fullName} ({tl.entryCount})
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (onResetFilters) {
                      onResetFilters();
                    } else {
                      onFiltersPatch({
                        startDate: '',
                        endDate: '',
                        activityType: 'ALL',
                        activityId: 'ALL',
                        side: 'ALL',
                        teamLeadId: 'ALL',
                      });
                    }
                    handleResetZoom();
                  }}
                  title="Reset Strip Chart Filters"
                  className="w-full px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </div>

          {/* 6 KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-white/10 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-slate-400">1. TOTAL CORRIDOR</span>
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

            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-purple-500/35 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-purple-300">2. GPS ALIGNMENT</span>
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
                  {((corridorEndM - (coverageEndM ?? corridorStartM)) / 1000).toFixed(2)} km
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-cyan-500/30 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-cyan-300">3. BOQ WORK INTERVALS</span>
                <span className="w-6 h-6 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-300 text-[10px]">
                  🛡
                </span>
              </div>
              <div>
                <div className="text-2xl font-black text-white font-mono">
                  {totalIntervalLengthKm} <span className="text-xs font-normal text-slate-400">km</span>
                </div>
                <div className="text-[11px] font-mono text-cyan-300 mt-0.5">
                  RHS {(rhsTotalLengthM / 1000).toFixed(1)}k ({rhsIntervalsCount}) • LHS{' '}
                  {(lhsTotalLengthM / 1000).toFixed(1)}k ({lhsIntervalsCount})
                </div>
              </div>
              <div className="pt-2 border-t border-white/5 flex justify-between text-[10px] font-mono text-slate-400">
                <span>Source</span>
                <span className="text-cyan-300">UpdatedBOQ01.xlsx</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-emerald-500/35 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-[#00E599] flex items-center gap-1">
                  4. COMPLETED WORK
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

            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-white/10 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-slate-300">5. PLANNED STRETCH</span>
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

            <div className="p-3.5 rounded-2xl bg-[#070E18] border border-emerald-500/30 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-slate-300">6. BOQ VALUE PROGRESS</span>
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

          {/* Left BOQ Activity List Sidebar + Enlarged Scrollable Strip Chart */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch">
            {sidebarOpen && (
              <aside className="w-full lg:w-72 shrink-0 rounded-2xl bg-[#070E18] border border-white/10 p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold uppercase text-cyan-300 pb-1.5 border-b border-white/10">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" />
                    BOQ ITEMS ({categoryScopedActivities.length})
                  </span>
                  <span className="text-[10px] text-slate-400">{appliedFilters.activityType}</span>
                </div>

                <button
                  type="button"
                  onClick={() => onFiltersPatch({ activityId: 'ALL' })}
                  className={`w-full text-left p-2.5 rounded-xl border cursor-pointer transition-colors flex items-center gap-2.5 ${appliedFilters.activityId === 'ALL'
                    ? 'bg-cyan-500/15 border-cyan-400/50 text-white'
                    : 'bg-[#040912] border-white/10 text-slate-300 hover:text-white'
                    }`}
                >
                  <CheckSquare className="w-4 h-4 text-cyan-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold leading-tight">
                      All {appliedFilters.activityType === 'ALL' ? 'BOQ' : appliedFilters.activityType} Items (
                      {categoryScopedActivities.length})
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {categoryScopedActivities.filter((a) => a.isLinearApplicable).length} linear •{' '}
                      {categoryScopedActivities.filter((a) => !a.isLinearApplicable).length} MT direct
                    </div>
                  </div>
                </button>

                <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
                  {categoryScopedActivities.map((act) => {
                    const isActive = appliedFilters.activityId === act.activityId;
                    return (
                      <button
                        key={act.activityId}
                        type="button"
                        onClick={() => onFiltersPatch({ activityId: act.activityId })}
                        className={`w-full text-left p-2.5 rounded-xl border text-xs cursor-pointer transition-colors space-y-1 ${isActive
                          ? 'bg-[#00E599]/15 border-[#00E599]/60 text-white'
                          : 'bg-[#040912] border-white/10 text-slate-300 hover:bg-white/5'
                          }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate flex items-center gap-1.5 font-bold">
                            <ActivityIcon className="w-3 h-3 text-cyan-300 shrink-0" />
                            <span className="font-mono text-cyan-300">#{act.boqSNo}</span>
                            <span className="truncate">{act.shortName}</span>
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold shrink-0 ${act.activityType === 'Main'
                              ? 'bg-emerald-500/15 text-[#00E599]'
                              : 'bg-purple-500/15 text-purple-300'
                              }`}
                          >
                            {act.activityType === 'Main' ? 'MAIN' : 'MISC'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                          <span>
                            {formatQty(act.achievedQty, act.unit)} / {formatQty(act.boqTargetQty, act.unit)}{' '}
                            {act.unit}
                          </span>
                          <span className={act.entryCount > 0 ? 'text-[#00E599] font-bold' : ''}>
                            {act.isLinearApplicable ? `${act.entryCount} entries` : 'MT Direct'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>
            )}

            {/* Main Strip Grid Area */}
            <div className="flex-1 min-w-0 rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden flex flex-col">
              {/* Top Strip Matrix Toolbar (Mode + Chainage Search + Zoom/Fit/Reset/Fullscreen) */}
              <div className="px-3.5 py-3 bg-[#050B14] border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSidebarOpen((v) => !v)}
                    title={sidebarOpen ? 'Collapse BOQ Sidebar' : 'Show BOQ Sidebar'}
                    className="px-2.5 py-1.5 rounded-xl bg-[#0A1320] hover:bg-white/10 border border-white/15 text-xs text-slate-200 cursor-pointer flex items-center gap-1"
                  >
                    {sidebarOpen ? (
                      <PanelLeftClose className="w-3.5 h-3.5 text-cyan-300" />
                    ) : (
                      <PanelLeftOpen className="w-3.5 h-3.5 text-cyan-300" />
                    )}
                    <span className="hidden sm:inline">{sidebarOpen ? 'Hide List' : 'BOQ List'}</span>
                  </button>

                  <div className="inline-flex p-0.5 rounded-xl bg-[#0A1320] border border-white/10 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => onTimelineModeChange('OVERALL')}
                      className={`px-3 py-1 rounded-lg cursor-pointer ${timelineMode === 'OVERALL'
                        ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                        }`}
                    >
                      Overall View
                    </button>
                    <button
                      type="button"
                      onClick={() => onTimelineModeChange('DAILY_DPR')}
                      className={`px-3 py-1 rounded-lg cursor-pointer ${timelineMode === 'DAILY_DPR'
                        ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                        }`}
                    >
                      Daily DPR View
                    </button>
                  </div>
                </div>

                {/* Search Chainage */}
                <form onSubmit={onChainageSearchSubmit} className="flex items-center gap-1.5 w-full sm:w-auto">
                  <div className="relative flex-1 sm:flex-none min-w-0">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={chainageSearchInput}
                      onChange={(e) => onChainageSearchInputChange(e.target.value)}
                      placeholder="Jump Ch. (193+400)"
                      aria-label="Search Chainage"
                      className="pl-8 pr-3 py-1.5 w-full sm:w-48 min-w-0 rounded-xl bg-[#0A1320] border border-white/15 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold cursor-pointer shrink-0"
                  >
                    Go
                  </button>
                </form>

                {/* Zoom In / Out / Fit to Screen / Reset Zoom / Full Corridor */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex items-center rounded-xl bg-[#0A1320] border border-white/15 text-xs font-mono overflow-hidden">
                    <button
                      type="button"
                      onClick={handleZoomOut}
                      title="Zoom Out"
                      aria-label="Zoom Out"
                      className="px-2.5 py-1.5 text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer flex items-center gap-1"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2.5 py-1.5 text-cyan-300 font-bold border-x border-white/10">
                      {effectiveZoomDisplayPct}%
                    </span>
                    <button
                      type="button"
                      onClick={handleZoomIn}
                      title="Zoom In"
                      aria-label="Zoom In"
                      className="px-2.5 py-1.5 text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer flex items-center gap-1"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleFitToScreen}
                    className="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Fit to Screen</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetZoom}
                    className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Zoom</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setZoomScale(1);
                      onChangeWindow(corridorStartM, corridorEndM);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 text-xs font-mono cursor-pointer"
                  >
                    100.6 km
                  </button>
                </div>
              </div>

              {/* Status Legend Bar */}
              <div className="px-3.5 py-2 bg-[#040912] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                <div className="flex flex-wrap items-center gap-3.5">
                  <span className="text-slate-400 uppercase font-bold">LEGEND:</span>
                  <span className="inline-flex items-center gap-1.5 text-[#00E599] font-semibold">
                    <span className="w-3 h-3 rounded bg-[#00E599] border border-emerald-200" />
                    Actual Completed
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                    <span className="w-3 h-3 rounded bg-amber-400 border border-amber-200" />
                    Partially Completed
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-blue-300 font-semibold">
                    <span className="w-3 h-3 rounded bg-blue-500 border border-blue-300" />
                    Planned Entry
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-blue-200">
                    <span className="w-3 h-3 rounded border border-dashed border-blue-400/70 bg-blue-500/20" />
                    Planned Envelope
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-indigo-200">
                    <span className="w-3 h-3 rounded bg-indigo-500/40 border border-indigo-400" />
                    LHS BOQ Interval
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-cyan-200">
                    <span className="w-3 h-3 rounded bg-cyan-500/35 border border-cyan-400" />
                    RHS BOQ Interval
                  </span>
                </div>
                <span className="text-slate-400">
                  Window: {((viewRangeEndM - viewRangeStartM) / 1000).toFixed(2)} km • Zoom {effectiveZoomDisplayPct}%
                </span>
              </div>

              {/* Scrollable Highway Strip Grid */}
              <div className="overflow-x-auto flex-1">
                <div style={{ minWidth: `${gridMinWidthPx}px` }}>
                  {/* LHS SECTION (Clearly Labelled & Separated) */}
                  {showLhs && (
                    <section aria-label="LHS Carriageway Strip Chart Section">
                      <div className="flex bg-[#0A1428] border-b border-indigo-400/35">
                        <button
                          type="button"
                          onClick={() => setLhsOpen((v) => !v)}
                          style={{ width: `${labelColWidthPx}px` }}
                          className="sticky left-0 z-20 shrink-0 px-3.5 py-2.5 border-r border-white/15 bg-[#0A1428] flex items-center justify-between gap-2 text-xs font-black text-indigo-300 cursor-pointer hover:bg-[#0E1C36]"
                        >
                          <span className="truncate">
                            LHS Carriageway {lhsOpen ? '⌃' : '⌄'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-[10px] font-mono text-indigo-200 shrink-0">
                            {lhsIntervalsCount} • {(lhsTotalLengthM / 1000).toFixed(2)}km
                          </span>
                        </button>
                        <div className="flex-1 px-4 flex items-center gap-4 text-[11px] font-mono text-indigo-200/85">
                          <span className="font-semibold">
                            Left Hand Side Progression ({linearActivities.length} linear tracks)
                          </span>
                          <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/25 text-indigo-200 text-[10px]">
                            {entries.filter((e) => e.isLinearApplicable && e.side === 'LHS').length} LHS logged entries
                          </span>
                        </div>
                      </div>
                      {lhsOpen &&
                        (linearActivities.length > 0 ? (
                          renderSideSection('LHS', true)
                        ) : (
                          <div className="p-4 text-xs font-mono text-slate-400">
                            No linear activities match current category filter (Direct MT supply items shown below).
                          </div>
                        ))}
                    </section>
                  )}

                  {/* HIGH-CONTRAST CENTRELINE CHAINAGE RULER */}
                  <div className="relative flex border-y-2 border-cyan-500/45 bg-[#030811]">
                    <div
                      style={{ width: `${labelColWidthPx}px` }}
                      className="sticky left-0 z-20 shrink-0 border-r border-white/20 bg-[#030811] flex shadow-[4px_0_12px_rgba(0,0,0,0.5)]"
                    >
                      <div className="w-16 sm:w-28 px-1 sm:px-2 py-2 border-r border-white/10 flex flex-col items-center justify-center text-center text-[9px] sm:text-[10px] font-mono font-bold text-cyan-300">
                        <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-300 mb-0.5" />
                        <span className="hidden sm:inline">CENTRELINE</span>
                        <span>CH.</span>
                      </div>
                      <div className="flex-1 flex flex-col justify-between text-[10px] sm:text-[11px] font-mono font-bold min-w-0">
                        <div className="px-1.5 sm:px-2.5 py-1.5 border-b border-white/10 text-cyan-300 truncate">From Ch.</div>
                        <div className="px-1.5 sm:px-2.5 py-1.5 border-b border-white/10 text-white truncate">To Ch.</div>
                        <div className="px-1.5 sm:px-2.5 py-1.5 text-amber-300 truncate">Len (m)</div>
                      </div>
                    </div>

                    <div className="relative flex-1 flex">
                      {columns.map((col) => (
                        <div
                          key={col.fromM}
                          style={{ width: `${pctOf(col.toM) - pctOf(col.fromM)}%` }}
                          className={`border-r border-white/15 last:border-r-0 flex flex-col justify-between text-center font-mono ${zoomScale >= 1.5 ? 'text-xs' : 'text-[11px]'
                            } ${col.isUnaligned ? 'bg-amber-500/10' : ''}`}
                        >
                          <div className="py-1.5 border-b border-white/10 text-cyan-300 font-bold truncate px-1">
                            Ch. {formatChainagePlus(col.fromM)}
                          </div>
                          <div className="py-1.5 border-b border-white/10 text-white truncate px-1">
                            Ch. {formatChainagePlus(col.toM)}
                          </div>
                          <div className="py-1.5 text-amber-300 font-bold truncate px-1">
                            {col.lengthM.toLocaleString('en-IN')} m
                          </div>
                        </div>
                      ))}

                      {focusedChainageM !== null &&
                        focusedChainageM >= viewRangeStartM &&
                        focusedChainageM <= viewRangeEndM && (
                          <div
                            className="absolute inset-y-0 border-l-2 border-rose-400 z-30 pointer-events-none"
                            style={{ left: `${pctOf(focusedChainageM)}%` }}
                          >
                            <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-mono font-bold whitespace-nowrap -translate-x-1/2 block">
                              Ch. {formatChainagePlus(focusedChainageM)}
                            </span>
                          </div>
                        )}
                    </div>
                  </div>

                  {/* RHS SECTION (Clearly Labelled & Separated) */}
                  {showRhs && (
                    <section aria-label="RHS Carriageway Strip Chart Section">
                      <div className="flex bg-[#061826] border-b border-cyan-400/35">
                        <button
                          type="button"
                          onClick={() => setRhsOpen((v) => !v)}
                          style={{ width: `${labelColWidthPx}px` }}
                          className="sticky left-0 z-20 shrink-0 px-3.5 py-2.5 border-r border-white/15 bg-[#061826] flex items-center justify-between gap-2 text-xs font-black text-cyan-300 cursor-pointer hover:bg-[#092336]"
                        >
                          <span className="truncate">
                            RHS Carriageway {rhsOpen ? '⌄' : '⌃'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-[10px] font-mono text-cyan-200 shrink-0">
                            {rhsIntervalsCount} • {(rhsTotalLengthM / 1000).toFixed(2)}km
                          </span>
                        </button>
                        <div className="flex-1 px-4 flex items-center gap-4 text-[11px] font-mono text-cyan-200/85">
                          <span className="font-semibold">
                            Right Hand Side Progression ({linearActivities.length} linear tracks)
                          </span>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/25 text-cyan-200 text-[10px]">
                            {entries.filter((e) => e.isLinearApplicable && e.side === 'RHS').length} RHS logged entries
                          </span>
                        </div>
                      </div>
                      {rhsOpen &&
                        (linearActivities.length > 0 ? (
                          renderSideSection('RHS', false)
                        ) : (
                          <div className="p-4 text-xs font-mono text-slate-400">
                            No linear activities match current category filter (Direct MT supply items shown below).
                          </div>
                        ))}
                    </section>
                  )}
                </div>
              </div>

              {/* Dedicated Non-Linear Direct Material Supply (MT) Panel (Kept strictly out of linear coverage!) */}
              {directSupplyActivities.length > 0 && (
                <div className="p-3.5 bg-[#050C17] border-t border-amber-500/25 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-amber-300">
                      <Package className="w-4 h-4" />
                      <span>
                        Direct Material Supply BOQ Items ({directSupplyActivities.length} — Non-Linear MT Excluded from Road Coverage)
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      Tracked in Metric Tonnes (MT) without linear chainage bars
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {directSupplyActivities.map((act) => {
                      const mtEntries = entries.filter((e) => e.activityId === act.activityId);
                      return (
                        <div
                          key={act.activityId}
                          className="p-3 rounded-xl bg-[#040912] border border-amber-500/25 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-mono font-bold text-cyan-300">
                                BOQ #{act.boqSNo} • {act.activityType} • {act.unit}
                              </span>
                              <div className="text-xs font-bold text-white truncate">
                                {act.shortName}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-[10px] font-mono font-bold text-amber-300 shrink-0">
                              {mtEntries.length} entries
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono pt-1 border-t border-white/10">
                            <div>
                              <span className="text-[9px] text-slate-400 block font-sans">BOQ Target</span>
                              <strong className="text-white">{formatQty(act.boqTargetQty, act.unit)}</strong>
                            </div>
                            <div>
                              <span className="text-[9px] text-slate-400 block font-sans">Achieved</span>
                              <strong className="text-[#00E599]">{formatQty(act.achievedQty, act.unit)}</strong>
                            </div>
                            <div>
                              <span className="text-[9px] text-slate-400 block font-sans">Remaining</span>
                              <strong className="text-amber-300">{formatQty(act.boqRemainingQty, act.unit)}</strong>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Bottom Horizontal Corridor Scrubber */}
              <div className="px-3.5 py-2.5 bg-[#040912] border-t border-white/10 flex flex-wrap items-center gap-3 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={handleFitToScreen}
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

                <span className="text-slate-300 whitespace-normal sm:whitespace-nowrap text-center sm:text-left">
                  Showing <strong className="text-white">Ch. {formatChainagePlus(viewRangeStartM)}</strong> –{' '}
                  <strong className="text-white">{formatChainagePlus(viewRangeEndM)}</strong>{' '}
                  <span className="text-slate-500">
                    (Total: {((corridorEndM - corridorStartM) / 1000).toFixed(3)} km)
                  </span>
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
