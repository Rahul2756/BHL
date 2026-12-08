import React, { useEffect, useState } from 'react';
import {
  ActivityUnit,
  ExecutiveActivityProgressItem,
  ExecutiveDailyTrendItem,
  ExecutiveUnitMetrics,
} from '../../types/bfhl';
import { formatChainageKm, formatQty } from '../../utils/formatters';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Pause,
  Play,
  AlertCircle,
} from 'lucide-react';

interface DailyTimelineScrubberProps {
  dailyTrend: ExecutiveDailyTrendItem[];
  selectedDate: string | 'ALL';
  onSelectDate: (next: string | 'ALL') => void;
  selectedSideLabel: string;
  totalSubmissionCount: number;
  totalDeduplicatedCoverageM: number;
  overallUnitSummaries: ExecutiveUnitMetrics[];
  overallActivitiesProgress: ExecutiveActivityProgressItem[];
}

export const DailyTimelineScrubber: React.FC<DailyTimelineScrubberProps> = ({
  dailyTrend,
  selectedDate,
  onSelectDate,
  selectedSideLabel,
  totalSubmissionCount,
  totalDeduplicatedCoverageM,
  overallUnitSummaries,
  overallActivitiesProgress,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);

  const dates = dailyTrend.map((d) => d.workDate);

  // Auto-advance scrubber timeline when playing
  useEffect(() => {
    if (!isPlaying || dates.length === 0) return;
    const timer = window.setInterval(() => {
      onSelectDate(
        (() => {
          if (selectedDate === 'ALL') return dates[0];
          const idx = dates.indexOf(selectedDate);
          if (idx === -1 || idx + 1 >= dates.length) return 'ALL';
          return dates[idx + 1];
        })()
      );
    }, 1800);
    return () => window.clearInterval(timer);
  }, [isPlaying, dates, selectedDate, onSelectDate]);

  const handlePrev = () => {
    setIsPlaying(false);
    if (dates.length === 0) return;
    if (selectedDate === 'ALL') {
      onSelectDate(dates[dates.length - 1]);
      return;
    }
    const idx = dates.indexOf(selectedDate);
    if (idx <= 0) onSelectDate('ALL');
    else onSelectDate(dates[idx - 1]);
  };

  const handleNext = () => {
    setIsPlaying(false);
    if (dates.length === 0) return;
    if (selectedDate === 'ALL') {
      onSelectDate(dates[0]);
      return;
    }
    const idx = dates.indexOf(selectedDate);
    if (idx === -1 || idx + 1 >= dates.length) onSelectDate('ALL');
    else onSelectDate(dates[idx + 1]);
  };

  const activeDayData =
    selectedDate === 'ALL'
      ? null
      : dailyTrend.find((d) => d.workDate === selectedDate) || null;

  const displayedRecordsCount = activeDayData ? activeDayData.entryCount : totalSubmissionCount;
  const displayedCoverageM = activeDayData
    ? activeDayData.deduplicatedCoverageM
    : totalDeduplicatedCoverageM;

  // Build unit cards comparing selected day/all achieved against full BOQ unit targets
  const unitCards = (['Sqmt', 'Cum', 'MT'] as ActivityUnit[]).map((u) => {
    const boqUnit = overallUnitSummaries.find((x) => x.unit === u);
    const boqTarget = boqUnit?.boqTargetQty || 0;
    const achieved = activeDayData
      ? activeDayData.units[u].achievedQty
      : boqUnit?.achievedQty || 0;
    const planned = activeDayData
      ? activeDayData.units[u].plannedQty
      : boqUnit?.plannedQty || 0;
    const pct = boqTarget > 0 ? Math.min(100, (achieved / boqTarget) * 100) : 0;
    const rawPct = boqTarget > 0 ? (achieved / boqTarget) * 100 : 0;
    return { unit: u, boqTarget, achieved, planned, pct, rawPct };
  });

  // Top active activities with achieved/planned work for selected scope
  const activeActivityHighlights = activeDayData
    ? activeDayData.activityBreakdown.slice(0, 3)
    : overallActivitiesProgress
        .filter((a) => a.plannedQty > 0 || a.achievedQty > 0)
        .slice(0, 3);

  const rangeSubtitle =
    dates.length > 0
      ? `${dates[0]} to ${dates[dates.length - 1]}`
      : 'No recorded work dates';

  return (
    <section className="rounded-2xl bg-[#070E18] border border-cyan-500/25 shadow-xl overflow-hidden">
      {/* Header Row matching Screenshot 2 */}
      <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0 mt-0.5">
            <Clock className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                DAILY QUICK INSIGHT TIMELINE &amp; DAY SCRUBBER
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[10px] font-mono font-bold">
                {selectedDate === 'ALL'
                  ? 'Cumulative Scope (All Dates)'
                  : `Selected Day: ${selectedDate}`}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[#00E599] text-[10px] font-mono font-bold">
                Side: {selectedSideLabel}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {selectedDate === 'ALL'
                ? `Viewing Cumulative Progress: All Dates (${rangeSubtitle})`
                : `Viewing Daily Work & Cumulative BOQ Impact on ${selectedDate}`}
            </p>
          </div>
        </div>

        {/* Prev / Play-Pause / Next + All Dates Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrev}
            disabled={dates.length === 0}
            aria-label="Previous date"
            className="p-2 rounded-lg bg-[#0C1628] hover:bg-white/10 border border-white/15 text-slate-300 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            disabled={dates.length === 0}
            aria-label={isPlaying ? 'Pause timeline' : 'Play timeline'}
            className="p-2 rounded-lg bg-[#0C1628] hover:bg-white/10 border border-white/15 text-[#00E599] disabled:opacity-40 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleNext}
            disabled={dates.length === 0}
            aria-label="Next date"
            className="p-2 rounded-lg bg-[#0C1628] hover:bg-white/10 border border-white/15 text-slate-300 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onSelectDate('ALL');
            }}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
              selectedDate === 'ALL'
                ? 'bg-[#00E599] text-black border-[#00E599]'
                : 'bg-[#0C1628] text-slate-300 border-white/15 hover:bg-white/10'
            }`}
          >
            • All Dates
          </button>
        </div>
      </div>

      {/* Glowing Cyan Scrubber Track */}
      <div className="h-[3px] w-full bg-gradient-to-r from-cyan-400 via-[#00E599] to-blue-500 shadow-[0_0_12px_rgba(34,211,238,0.65)]" />

      {/* Horizontal Date Scrubber Buttons */}
      <div className="px-4 sm:px-5 py-3 bg-[#050A14] border-b border-white/10 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-max">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onSelectDate('ALL');
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
              selectedDate === 'ALL'
                ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-md shadow-indigo-500/30'
                : 'bg-[#0B1424] text-slate-300 border border-white/10 hover:border-white/25'
            }`}
          >
            ✨ ALL
          </button>

          {dates.map((dt) => {
            const active = selectedDate === dt;
            const dInfo = dailyTrend.find((x) => x.workDate === dt);
            const hasAchieved =
              (dInfo?.units.Sqmt.achievedQty || 0) > 0 ||
              (dInfo?.units.Cum.achievedQty || 0) > 0 ||
              (dInfo?.units.MT.achievedQty || 0) > 0;
            return (
              <button
                key={dt}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  onSelectDate(dt);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#00E599] text-black shadow-md shadow-[#00E599]/25'
                    : 'bg-[#0B1424] text-slate-300 border border-white/10 hover:border-cyan-500/40'
                }`}
              >
                <span>{dt}</span>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    active ? 'bg-black' : hasAchieved ? 'bg-[#00E599]' : 'bg-amber-400'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Insight Summary Cards Row */}
      <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Records Logged & Unique Stretch Coverage */}
        <div className="p-4 rounded-xl bg-[#0A1320] border border-white/10 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              RECORDS LOGGED
            </span>
            <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300">
              {selectedDate === 'ALL' ? 'All Dates' : selectedDate}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black font-mono text-[#00E599]">
              {displayedRecordsCount}
            </span>
            <span className="text-xs text-slate-400 font-semibold">
              {displayedRecordsCount === 1 ? 'work entry' : 'work entries'}
            </span>
          </div>
          <div className="text-[10px] font-mono text-slate-400">
            Unique Active Stretch Coverage:{' '}
            <strong className="text-cyan-300">{formatChainageKm(displayedCoverageM)}</strong>
          </div>
        </div>

        {/* Unit-Separated Achieved vs BOQ Scope Cards */}
        {unitCards.map((uc) => (
          <div
            key={uc.unit}
            className="p-4 rounded-xl bg-[#0A1320] border border-white/10 flex flex-col justify-between space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {uc.unit.toUpperCase()} {selectedDate === 'ALL' ? 'CUMULATIVE' : 'DAY ACTUAL'}
              </span>
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[10px] font-bold text-white">
                {uc.rawPct.toFixed(2)}% BOQ
              </span>
            </div>

            <div className="flex items-baseline gap-1.5 font-mono">
              <span className="text-xl sm:text-2xl font-black text-white">
                {formatQty(uc.achieved, uc.unit)}
              </span>
              <span className="text-xs text-slate-400">{uc.unit}</span>
              <span className="text-[10px] text-blue-300 ml-auto">
                Plan: {formatQty(uc.planned, uc.unit)}
              </span>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-mono text-slate-400">
                Total BOQ Scope: {formatQty(uc.boqTarget, uc.unit)} {uc.unit}
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    uc.unit === 'Sqmt'
                      ? 'bg-cyan-400'
                      : uc.unit === 'Cum'
                      ? 'bg-[#00E599]'
                      : 'bg-amber-400'
                  }`}
                  style={{ width: `${uc.pct}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Active Activity Breakdown Strip for Scrubber Selection */}
      {activeActivityHighlights.length > 0 ? (
        <div className="px-4 sm:px-5 pb-4 flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="text-slate-400 font-sans font-semibold">
            {selectedDate === 'ALL' ? 'Active BOQ Activities:' : `Activities on ${selectedDate}:`}
          </span>
          {activeActivityHighlights.map((a: any) => (
            <span
              key={a.activityId}
              className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-200"
            >
              #{a.boqSNo} {a.shortName}:{' '}
              <strong className="text-[#00E599]">{formatQty(a.achievedQty, a.unit)}</strong> / Plan{' '}
              {formatQty(a.plannedQty, a.unit)} {a.unit}
            </span>
          ))}
        </div>
      ) : (
        <div className="px-4 sm:px-5 pb-4 text-xs text-slate-400 flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>No actual or planned submissions found for this timeline selection.</span>
        </div>
      )}
    </section>
  );
};
