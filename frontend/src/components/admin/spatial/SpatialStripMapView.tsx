import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  ActivityTypeCategory,
  SpatialAlignmentData,
  SpatialSelection,
} from '../../../types/bfhl';
import { formatChainagePlus } from '../../../utils/formatters';
import { BfhlGisMapCanvas } from './BfhlGisMapCanvas';
import { BfhlStripChart } from './BfhlStripChart';
import { BfhlSpatialInspectorPanel } from './BfhlSpatialInspectorPanel';
import {
  AlertCircle,
  Calendar,
  Loader2,
  Map as MapIcon,
  Ruler,
  SplitSquareHorizontal,
} from 'lucide-react';

interface SpatialStripMapViewProps {
  appliedFilters: {
    startDate: string;
    endDate: string;
    activityType: 'ALL' | ActivityTypeCategory;
    activityId: string;
    side: string;
    teamLeadId: string;
  };
  refreshNonce?: number;
  onSideQuickChange: (nextSide: string) => void;
  onFiltersPatch?: (
    patch: Partial<{
      startDate: string;
      endDate: string;
      activityType: 'ALL' | ActivityTypeCategory;
      activityId: string;
      side: string;
      teamLeadId: string;
    }>
  ) => void;
  onResetFilters?: () => void;
}

type LayoutMode = 'SPLIT' | 'MAP' | 'STRIP';
type TimelineMode = 'OVERALL' | 'DAILY_DPR';

function parseChainageInputToMetres(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/^ch\.?\s*/i, '');
  if (!cleaned) return null;

  const plusMatch = cleaned.match(/^(\d+)\+(\d{1,3})$/);
  if (plusMatch) {
    const km = Number(plusMatch[1]);
    const m = Number(plusMatch[2].padEnd(3, '0'));
    if (Number.isFinite(km) && Number.isFinite(m)) return km * 1000 + m;
  }

  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return n >= 10000 ? Math.round(n) : Math.round(n * 1000);
}

export const SpatialStripMapView: React.FC<SpatialStripMapViewProps> = ({
  appliedFilters,
  refreshNonce = 0,
  onSideQuickChange,
  onFiltersPatch,
  onResetFilters,
}) => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<SpatialAlignmentData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [layoutMode, setLayoutMode] = useState<LayoutMode>('SPLIT');
  const [timelineMode, setTimelineMode] = useState<TimelineMode>('OVERALL');
  const [selectedDprDate, setSelectedDprDate] = useState<string>('');
  const [playbackScope, setPlaybackScope] = useState<'CUMULATIVE' | 'SINGLE_DAY'>('CUMULATIVE');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  const [chainageInput, setChainageInput] = useState<string>('');
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [focusedChainageM, setFocusedChainageM] = useState<number | null>(null);

  const [stripWindow, setStripWindow] = useState<{ startM: number; endM: number }>({
    startM: 191700,
    endM: 202500,
  });

  const [selection, setSelection] = useState<SpatialSelection | null>(null);

  const fetchSpatialData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (appliedFilters.startDate) params.set('startDate', appliedFilters.startDate);
      if (appliedFilters.endDate) params.set('endDate', appliedFilters.endDate);
      if (appliedFilters.activityType !== 'ALL') {
        params.set('activityType', appliedFilters.activityType);
      }
      if (appliedFilters.activityId !== 'ALL') {
        params.set('activityId', appliedFilters.activityId);
      }
      if (appliedFilters.side !== 'ALL') params.set('side', appliedFilters.side);
      if (appliedFilters.teamLeadId !== 'ALL') {
        params.set('teamLeadId', appliedFilters.teamLeadId);
      }

      const qs = params.toString();
      const res = await apiFetch(`/api/admin/spatial-alignment${qs ? `?${qs}` : ''}`);
      const payload: SpatialAlignmentData | null = res?.data || null;
      setData(payload);

      if (payload) {
        const defaultStart =
          payload.alignmentCoverage.startChainageM ??
          payload.project.corridor.startChainageM;
        const defaultEnd =
          payload.alignmentCoverage.endChainageM ??
          Math.min(payload.project.corridor.endChainageM, defaultStart + 10800);
        setStripWindow({ startM: defaultStart, endM: defaultEnd });

        if (payload.availableWorkDates.length > 0) {
          const sortedDates = Array.from(
            new Set(payload.entries.map((e) => e.workDate))
          ).sort();
          const pool = sortedDates.length > 0 ? sortedDates : payload.availableWorkDates;
          setSelectedDprDate((prev) =>
            prev && pool.includes(prev) ? prev : pool[pool.length - 1]
          );
        } else {
          setSelectedDprDate('');
        }
        setIsPlaying(false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load BFHL spatial alignment & strip chart.');
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch, appliedFilters]);

  useEffect(() => {
    fetchSpatialData();
  }, [fetchSpatialData, refreshNonce]);

  // Chronological playback dates strictly derived from active filtered non-deleted entries
  const playbackDates = useMemo(() => {
    if (!data) return [];
    const fromEntries = Array.from(new Set(data.entries.map((e) => e.workDate))).sort();
    return fromEntries;
  }, [data]);

  const daySpecificEntries = useMemo(() => {
    if (!data || !selectedDprDate) return [];
    return data.entries.filter((e) => e.workDate === selectedDprDate);
  }, [data, selectedDprDate]);

  const visibleEntries = useMemo(() => {
    if (!data) return [];
    if (timelineMode === 'DAILY_DPR' && selectedDprDate) {
      return playbackScope === 'CUMULATIVE'
        ? data.entries.filter((e) => e.workDate <= selectedDprDate)
        : data.entries.filter((e) => e.workDate === selectedDprDate);
    }
    return data.entries;
  }, [data, timelineMode, selectedDprDate, playbackScope]);

  // Helper to sync Highway Section Inspector & camera focus cleanly when moving to a date
  const syncInspectorForDate = useCallback(
    (targetDate: string) => {
      if (!data || !targetDate) return;
      const onDate = data.entries.filter((e) => e.workDate === targetDate);
      if (onDate.length === 0) return;
      const preferred = onDate.find((e) => e.isLinearApplicable && e.withinAlignmentCoverage) || onDate[0];
      setSelection({
        kind: 'ENTRY',
        entry: preferred,
        clusterEntries: onDate.length > 1 ? onDate : undefined,
      });
      if (preferred.isLinearApplicable && preferred.withinAlignmentCoverage) {
        setFocusedChainageM(Math.round((preferred.fromChainageM + preferred.toChainageM) / 2));
      }
    },
    [data]
  );

  // Automatic chronological playback timer (respects Play, Pause, Speed, Filters)
  useEffect(() => {
    if (!isPlaying || playbackDates.length === 0) return;
    const intervalMs = Math.max(300, Math.round(1400 / playbackSpeed));
    const timer = window.setInterval(() => {
      setSelectedDprDate((prev) => {
        const curIdx = playbackDates.indexOf(prev);
        const nextIdx = curIdx + 1;
        if (nextIdx >= playbackDates.length) {
          setIsPlaying(false);
          return prev || playbackDates[playbackDates.length - 1];
        }
        const nextDate = playbackDates[nextIdx];
        syncInspectorForDate(nextDate);
        return nextDate;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isPlaying, playbackSpeed, playbackDates, syncInspectorForDate]);

  const handleTogglePlay = useCallback(() => {
    if (playbackDates.length === 0) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    const curIdx = playbackDates.indexOf(selectedDprDate);
    let startDate = selectedDprDate;
    if (timelineMode !== 'DAILY_DPR' || curIdx === -1 || curIdx >= playbackDates.length - 1) {
      startDate = playbackDates[0];
      setTimelineMode('DAILY_DPR');
      setSelectedDprDate(startDate);
    }
    syncInspectorForDate(startDate);
    setIsPlaying(true);
  }, [isPlaying, playbackDates, selectedDprDate, timelineMode, syncInspectorForDate]);

  const handleStepDate = useCallback(
    (delta: -1 | 1) => {
      if (playbackDates.length === 0) return;
      setIsPlaying(false);
      if (timelineMode !== 'DAILY_DPR') {
        setTimelineMode('DAILY_DPR');
        const target = delta > 0 ? playbackDates[0] : playbackDates[playbackDates.length - 1];
        setSelectedDprDate(target);
        syncInspectorForDate(target);
        return;
      }
      const curIdx = playbackDates.indexOf(selectedDprDate);
      const nextIdx = Math.max(0, Math.min(playbackDates.length - 1, (curIdx === -1 ? 0 : curIdx) + delta));
      const nextDate = playbackDates[nextIdx];
      setSelectedDprDate(nextDate);
      syncInspectorForDate(nextDate);
    },
    [playbackDates, timelineMode, selectedDprDate, syncInspectorForDate]
  );

  const handleResetPlayback = useCallback(() => {
    setIsPlaying(false);
    setTimelineMode('OVERALL');
    if (playbackDates.length > 0) {
      setSelectedDprDate(playbackDates[playbackDates.length - 1]);
    }
    setSelection(null);
    if (data?.alignmentCoverage.startChainageM !== null && data?.alignmentCoverage.startChainageM !== undefined) {
      setFocusedChainageM(data.alignmentCoverage.startChainageM);
    }
  }, [playbackDates, data]);

  const jumpToChainageM = useCallback(
    (parsedM: number) => {
      if (!data) return;
      setSearchNotice(null);
      const corrStart = data.project.corridor.startChainageM;
      const corrEnd = data.project.corridor.endChainageM;
      if (parsedM < corrStart || parsedM > corrEnd) {
        setSearchNotice(
          `Ch. ${formatChainagePlus(parsedM)} is outside BFHL NH-12 corridor bounds (${formatChainagePlus(corrStart)} to ${formatChainagePlus(corrEnd)}).`
        );
        return;
      }

      const winHalf = 1000;
      const winStart = Math.max(corrStart, parsedM - winHalf);
      const winEnd = Math.min(corrEnd, Math.max(winStart + 2000, parsedM + winHalf));
      setStripWindow({ startM: winStart, endM: winEnd });
      setFocusedChainageM(parsedM);

      const covStart = data.alignmentCoverage.startChainageM;
      const covEnd = data.alignmentCoverage.endChainageM;
      if (covStart !== null && covEnd !== null && (parsedM < covStart || parsedM > covEnd)) {
        setSearchNotice(
          `Located Ch. ${formatChainagePlus(parsedM)} on Strip Chart. Note: GPS GIS map alignment is unavailable beyond ${formatChainagePlus(covEnd)}.`
        );
      }
    },
    [data]
  );

  const handleChainageSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedM = parseChainageInputToMetres(chainageInput);
    if (parsedM === null) {
      setSearchNotice('Enter chainage as km (e.g. 193.400) or plus notation (e.g. 193+400).');
      return;
    }
    jumpToChainageM(parsedM);
  };

  const handleFocusChainageRange = (fromM: number, toM: number) => {
    if (!data) return;
    const corrStart = data.project.corridor.startChainageM;
    const corrEnd = data.project.corridor.endChainageM;
    const pad = Math.max(400, Math.round((toM - fromM) * 0.6));
    setStripWindow({
      startM: Math.max(corrStart, fromM - pad),
      endM: Math.min(corrEnd, toM + pad),
    });
    setFocusedChainageM(Math.round((fromM + toM) / 2));
  };

  const rangePillLabel =
    appliedFilters.startDate || appliedFilters.endDate
      ? `${appliedFilters.startDate || 'Start'} → ${appliedFilters.endDate || 'Latest'}`
      : data && data.availableWorkDates.length > 0
      ? `${data.availableWorkDates[0]} → ${
          data.availableWorkDates[data.availableWorkDates.length - 1]
        }`
      : 'All Recorded Dates';

  return (
    <div className="space-y-4">
      {/* =====================================================================
          MODULE 03 HERO HEADER STRIP (Matching Screenshot 1)
          ===================================================================== */}
      <section className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="px-3 py-1 rounded-full bg-[#0A1422] border border-cyan-500/35 font-mono text-xs font-bold text-cyan-300">
              /// 03/04
            </span>
            <span className="px-2.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 font-mono text-[10px] font-bold text-[#00E599] uppercase">
              MODULE 03
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white leading-tight">
                Spatial Corridor Twin &amp; Linear Pavement Strip Map
              </h2>
              <p className="text-xs text-slate-400">
                Interactive 2D Highway Corridor Inspector, CSV Alignment &amp; Color-Coded Execution Strip Map
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[#00E599] font-bold">
              Bound: Ch. {formatChainagePlus(data?.project.corridor.startChainageM ?? 191700)} to Ch.{' '}
              {formatChainagePlus(data?.project.corridor.endChainageM ?? 292300)}
            </span>
            <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-slate-300">
              Corridor: Full Stretch ({(data?.project.corridor.totalLengthKm ?? 100.6).toFixed(3)} km)
            </span>
            <span className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
              Range: {rangePillLabel}
            </span>
          </div>
        </div>

        {/* Layout Mode + Daily DPR Date Picker Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#0A1320] border border-white/10 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLayoutMode('SPLIT')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer ${
                layoutMode === 'SPLIT'
                  ? 'bg-cyan-500 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <SplitSquareHorizontal className="w-3.5 h-3.5" />
              Split View
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('STRIP')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer ${
                layoutMode === 'STRIP'
                  ? 'bg-cyan-500 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              Strip Chart
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('MAP')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer ${
                layoutMode === 'MAP'
                  ? 'bg-cyan-500 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              2D GIS Map
            </button>
          </div>

          {data && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span className="px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-200">
                GPS Alignment: Ch. {formatChainagePlus(data.alignmentCoverage.startChainageM)} –{' '}
                {formatChainagePlus(data.alignmentCoverage.endChainageM)} (10.800 km)
              </span>
              <span className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
                {formatChainagePlus(data.alignmentCoverage.unalignedFromM)} –{' '}
                {formatChainagePlus(data.alignmentCoverage.unalignedToM)}: GPS Alignment Not Available
              </span>
            </div>
          )}
        </div>

        {timelineMode === 'DAILY_DPR' && data && (
          <div className="p-2.5 rounded-xl bg-[#070E18] border border-emerald-500/30 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-[#00E599] font-bold">
              <Calendar className="w-3.5 h-3.5" />
              DPR Date:
            </span>
            {playbackDates.length === 0 ? (
              <span className="text-slate-400 font-mono">
                No Daily Work Entries match current filters.
              </span>
            ) : (
              playbackDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setSelectedDprDate(d);
                    syncInspectorForDate(d);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold cursor-pointer ${
                    selectedDprDate === d
                      ? 'bg-[#00E599] text-black'
                      : 'bg-white/5 text-slate-300 hover:text-white'
                  }`}
                >
                  {d}
                </button>
              ))
            )}
          </div>
        )}

        {searchNotice && (
          <div className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs font-mono text-amber-200 flex items-center justify-between gap-2">
            <span>{searchNotice}</span>
            <button
              type="button"
              onClick={() => setSearchNotice(null)}
              className="text-amber-300 hover:text-white text-[11px] font-bold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={fetchSpatialData}
            className="px-3 py-1 rounded-lg bg-rose-500/20 text-white font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading && !data ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-[#00E599]" />
          <span className="text-sm font-mono">
            Loading BFHL NH-12 CSV Alignment &amp; Linear Progression Grid...
          </span>
        </div>
      ) : data ? (
        <div className="space-y-5">
          {/* TOP MASTER PROGRESSION STRIP CHART (Full-Width Redesigned Highway Grid) */}
          {(layoutMode === 'SPLIT' || layoutMode === 'STRIP') && (
            <BfhlStripChart
              activities={data.activities}
              workIntervals={data.workIntervals}
              entries={visibleEntries}
              teamLeadsFilterOptions={data.teamLeadsFilterOptions}
              corridorStartM={data.project.corridor.startChainageM}
              corridorEndM={data.project.corridor.endChainageM}
              coverageStartM={data.alignmentCoverage.startChainageM}
              coverageEndM={data.alignmentCoverage.endChainageM}
              appliedFilters={appliedFilters}
              onFiltersPatch={
                onFiltersPatch ||
                ((patch) => {
                  if (patch.side !== undefined) onSideQuickChange(patch.side);
                })
              }
              onResetFilters={onResetFilters}
              viewRangeStartM={stripWindow.startM}
              viewRangeEndM={stripWindow.endM}
              focusedChainageM={focusedChainageM}
              selection={selection}
              plannedLinearDeduplicatedM={data.overview.plannedLinearDeduplicatedM}
              executedLinearDeduplicatedM={data.overview.executedLinearDeduplicatedM}
              boqValueProgressPct={data.overview.boqValueProgressPct ?? 0}
              rhsIntervalsCount={data.boqIntervalsSummary.rhsIntervalsCount}
              rhsTotalLengthM={data.boqIntervalsSummary.rhsTotalLengthM}
              lhsIntervalsCount={data.boqIntervalsSummary.lhsIntervalsCount}
              lhsTotalLengthM={data.boqIntervalsSummary.lhsTotalLengthM}
              timelineMode={timelineMode}
              onTimelineModeChange={setTimelineMode}
              chainageSearchInput={chainageInput}
              onChainageSearchInputChange={setChainageInput}
              onChainageSearchSubmit={handleChainageSearch}
              onChangeWindow={(s, e) => setStripWindow({ startM: s, endM: e })}
              onSelect={setSelection}
            />
          )}

          {/* BOTTOM 2D GIS CORRIDOR MAP + HIGHWAY SECTION INSPECTOR (Side-by-Side — Screenshot 3!) */}
          {(layoutMode === 'SPLIT' || layoutMode === 'MAP') && (
            <div className="flex flex-col xl:flex-row gap-4 items-stretch">
              <div className="flex-1 min-w-0">
                <BfhlGisMapCanvas
                  alignmentPoints={data.alignmentPoints}
                  coverageStartM={data.alignmentCoverage.startChainageM}
                  coverageEndM={data.alignmentCoverage.endChainageM}
                  unalignedFromM={data.alignmentCoverage.unalignedFromM}
                  unalignedToM={data.alignmentCoverage.unalignedToM}
                  workIntervals={data.workIntervals}
                  entries={visibleEntries}
                  daySpecificEntries={daySpecificEntries}
                  availableWorkDates={playbackDates}
                  selectedDprDate={selectedDprDate}
                  onSelectedDprDateChange={(d) => {
                    setIsPlaying(false);
                    setSelectedDprDate(d);
                    syncInspectorForDate(d);
                  }}
                  playbackScope={playbackScope}
                  onPlaybackScopeChange={setPlaybackScope}
                  isPlaying={isPlaying}
                  onTogglePlay={handleTogglePlay}
                  playbackSpeed={playbackSpeed}
                  onPlaybackSpeedChange={setPlaybackSpeed}
                  onPrevDay={() => handleStepDate(-1)}
                  onNextDay={() => handleStepDate(1)}
                  onResetPlayback={handleResetPlayback}
                  sideFilter={appliedFilters.side}
                  onSideQuickChange={onSideQuickChange}
                  timelineMode={timelineMode}
                  onTimelineModeChange={(mode) => {
                    if (mode === 'OVERALL') setIsPlaying(false);
                    else if (selectedDprDate) syncInspectorForDate(selectedDprDate);
                    setTimelineMode(mode);
                  }}
                  chainageSearchInput={chainageInput}
                  onChainageSearchInputChange={setChainageInput}
                  onChainageSearchSubmit={handleChainageSearch}
                  focusedChainageM={focusedChainageM}
                  onFocusChainageMChange={setFocusedChainageM}
                  selection={selection}
                  onSelect={setSelection}
                />
              </div>

              <BfhlSpatialInspectorPanel
                selection={selection}
                recentEntries={visibleEntries}
                onSelectEntry={(entry) => setSelection({ kind: 'ENTRY', entry })}
                onFocusChainage={handleFocusChainageRange}
                onQuickJump={jumpToChainageM}
                onClear={() => setSelection(null)}
              />
            </div>
          )}

          {/* When in STRIP Only mode, keep Inspector accessible right beside or underneath cleanly */}
          {layoutMode === 'STRIP' && (
            <div className="w-full">
              <BfhlSpatialInspectorPanel
                selection={selection}
                recentEntries={visibleEntries}
                onSelectEntry={(entry) => setSelection({ kind: 'ENTRY', entry })}
                onFocusChainage={handleFocusChainageRange}
                onQuickJump={jumpToChainageM}
                onClear={() => setSelection(null)}
              />
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};
