import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  ActivityTypeCategory,
  DailyAnalyticsActivityItem,
  DailyAnalyticsData,
} from '../../../types/bfhl';
import { formatChainageKm, formatChainagePlus, formatQty } from '../../../utils/formatters';
import { DailyAnalyticsCharts } from './DailyAnalyticsCharts';
import { ActivityDetailModal, ActivityDetailMode } from './ActivityDetailModal';
import {
  AlertCircle,
  Clock,
  Layers,
  Loader2,
  Maximize2,
  Route,
  TrendingUp,
} from 'lucide-react';

interface DailyAnalyticsViewProps {
  appliedFilters: {
    startDate: string;
    endDate: string;
    activityType: 'ALL' | ActivityTypeCategory;
    activityId: string;
    side: string;
    teamLeadId: string;
  };
  refreshNonce?: number;
  onActivityTypeQuickChange: (next: 'ALL' | ActivityTypeCategory) => void;
}

export const DailyAnalyticsView: React.FC<DailyAnalyticsViewProps> = ({
  appliedFilters,
  refreshNonce = 0,
  onActivityTypeQuickChange,
}) => {
  const { apiFetch } = useAuth();
  const [laneFilter, setLaneFilter] = useState<string>('ALL');
  const [volumetricScope, setVolumetricScope] = useState<'ACTIVE_FIRST' | 'ALL'>('ACTIVE_FIRST');
  const [selectedChartActivityId, setSelectedChartActivityId] = useState<string>('');
  const [modalState, setModalState] = useState<{
    activityId: string;
    mode: ActivityDetailMode;
  } | null>(null);
  const [analytics, setAnalytics] = useState<DailyAnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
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
      if (laneFilter !== 'ALL') params.set('lane', laneFilter);
      if (appliedFilters.teamLeadId !== 'ALL') {
        params.set('teamLeadId', appliedFilters.teamLeadId);
      }

      const qs = params.toString();
      const res = await apiFetch(`/api/admin/daily-analytics${qs ? `?${qs}` : ''}`);
      setAnalytics(res?.data || null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load BFHL Daily Analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch, appliedFilters, laneFilter]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics, refreshNonce]);

  // Select best default activity when data loads or filters change
  useEffect(() => {
    if (!analytics) return;
    const matched = analytics.activities.filter((a) => a.matchesFilter);
    const exists = matched.some((a) => a.activityId === selectedChartActivityId);
    if (!exists) {
      const withWork = matched.find((a) => a.plannedQty > 0 || a.achievedQty > 0);
      setSelectedChartActivityId(withWork?.activityId || matched[0]?.activityId || '');
    }
  }, [analytics, selectedChartActivityId]);

  const linearCards = useMemo(() => {
    if (!analytics) return [];
    const base = analytics.activities.filter((a) => a.matchesFilter && a.isLinearApplicable);
    const withWork = base.filter((a) => a.plannedQty > 0 || a.achievedQty > 0);
    return withWork.length > 0 ? withWork : base.slice(0, 4);
  }, [analytics]);

  const volumetricCards = useMemo(() => {
    if (!analytics) return [];
    const base = analytics.activities.filter((a) => a.matchesFilter);
    const sorted = [...base].sort((a, b) => {
      const aActive = a.plannedQty > 0 || a.achievedQty > 0 ? 0 : 1;
      const bActive = b.plannedQty > 0 || b.achievedQty > 0 ? 0 : 1;
      return aActive - bActive;
    });
    if (volumetricScope === 'ACTIVE_FIRST') {
      const activeOnly = sorted.filter((a) => a.plannedQty > 0 || a.achievedQty > 0);
      return activeOnly.length > 0 ? activeOnly : sorted.slice(0, 8);
    }
    return sorted;
  }, [analytics, volumetricScope]);

  const startKm = formatChainagePlus(analytics?.project.corridor.startChainageM ?? 191700);
  const endKm = formatChainagePlus(analytics?.project.corridor.endChainageM ?? 292300);
  const corridorKm = analytics?.project.corridor.totalLengthKm ?? 100.6;
  const dateRangeLabel =
    appliedFilters.startDate || appliedFilters.endDate
      ? `${appliedFilters.startDate || 'Start'} → ${appliedFilters.endDate || 'Latest'}`
      : analytics && analytics.dailySeries.length > 0
      ? `${analytics.dailySeries[0].workDate} → ${
          analytics.dailySeries[analytics.dailySeries.length - 1].workDate
        }`
      : 'All Recorded Dates';

  const cardThemeForIndex = (idx: number) => {
    const themes = [
      { border: 'border-amber-500/45', bar: 'bg-amber-400', accent: 'text-amber-300' },
      { border: 'border-cyan-500/45', bar: 'bg-cyan-400', accent: 'text-cyan-300' },
      { border: 'border-[#00E599]/45', bar: 'bg-[#00E599]', accent: 'text-[#00E599]' },
      { border: 'border-purple-500/45', bar: 'bg-purple-400', accent: 'text-purple-300' },
    ];
    return themes[idx % themes.length];
  };

  const renderVolumetricMiniBars = (act: DailyAnalyticsActivityItem, barColorClass: string) => {
    const maxV = Math.max(1, act.boqTargetQty, act.plannedQty, act.achievedQty, act.boqRemainingQty);
    const pH = Math.max(act.plannedQty > 0 ? 12 : 4, (act.plannedQty / maxV) * 100);
    const aH = Math.max(act.achievedQty > 0 ? 12 : 4, (act.achievedQty / maxV) * 100);
    const bH = Math.max(act.boqRemainingQty > 0 ? 12 : 4, (act.boqRemainingQty / maxV) * 100);

    return (
      <div className="p-2 rounded-xl bg-[#040912] border border-white/10 w-28 shrink-0">
        <div className="flex justify-between text-[8px] font-mono text-slate-400 mb-1">
          <span>Plan</span>
          <span>Act</span>
          <span>Bal</span>
        </div>
        <div className="h-9 flex items-end justify-between gap-1.5 px-1">
          <div className="flex-1 h-full flex items-end">
            <div className="w-full rounded-t bg-slate-500/70" style={{ height: `${pH}%` }} />
          </div>
          <div className="flex-1 h-full flex items-end">
            <div className={`w-full rounded-t ${barColorClass}`} style={{ height: `${aH}%` }} />
          </div>
          <div className="flex-1 h-full flex items-end">
            <div className="w-full rounded-t bg-amber-500/80" style={{ height: `${bH}%` }} />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* =====================================================================
          MODULE 02 HEADER STRIP (Matching Screenshot 1)
          ===================================================================== */}
      <section className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="px-3 py-1 rounded-full bg-[#0A1422] border border-cyan-500/35 font-mono text-xs font-bold text-cyan-300">
              /// 02/04
            </span>
            <span className="px-2.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 font-mono text-[10px] font-bold text-cyan-300 uppercase">
              MODULE 02
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white leading-tight">
                Daily Analytics &amp; Predictive Volumetrics
              </h2>
              <p className="text-xs text-slate-400">
                Volumetric KPIs, Linear Extent KPIs, Daily Progress Bar Chart, S-Curve Pace Forecast, Activity &amp; LHS/RHS Comparisons
              </p>
            </div>
          </div>

          {/* Scope & Lane Interactive Pills matching Screenshot 1 */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-mono text-slate-400">Type:</span>
              <div className="inline-flex p-1 rounded-full bg-[#0A1320] border border-white/10 text-[11px] font-bold">
                {(
                  [
                    {
                      key: 'ALL',
                      label: `All (${analytics?.activities?.length || 24})`,
                    },
                    {
                      key: 'Main',
                      label: `Main (${
                        analytics?.activities?.filter((a) => a.activityType === 'Main').length || 16
                      })`,
                    },
                    {
                      key: 'Miscellaneous',
                      label: `Misc (${
                        analytics?.activities?.filter((a) => a.activityType === 'Miscellaneous')
                          .length || 8
                      })`,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => onActivityTypeQuickChange(t.key)}
                    className={`px-2.5 py-0.5 rounded-full cursor-pointer transition-colors ${
                      appliedFilters.activityType === t.key
                        ? 'bg-cyan-500 text-black'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-mono text-slate-400">Lane:</span>
              <div className="inline-flex p-1 rounded-full bg-[#0A1320] border border-white/10 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setLaneFilter('ALL')}
                  className={`px-2.5 py-0.5 rounded-full cursor-pointer ${
                    laneFilter === 'ALL'
                      ? 'bg-cyan-500 text-black'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  All
                </button>
                {(analytics?.project.laneOptions || ['F/L', 'S/L', 'F/L & S/L']).map((ln) => (
                  <button
                    key={ln}
                    type="button"
                    onClick={() => setLaneFilter(ln)}
                    className={`px-2.5 py-0.5 rounded-full cursor-pointer ${
                      laneFilter === ln
                        ? 'bg-cyan-500 text-black'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {ln}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-slate-200">
            Side: {appliedFilters.side === 'ALL' ? 'Both Sides' : appliedFilters.side}
          </span>
          <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[#00E599] font-bold">
            Plan Adherence:{' '}
            {analytics?.overview.planAdherencePct !== null &&
            analytics?.overview.planAdherencePct !== undefined
              ? `${analytics.overview.planAdherencePct.toFixed(1)}%`
              : 'No Planned Target'}
          </span>
          <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-slate-300">
            Corridor: Ch. {startKm} – Ch. {endKm} ({corridorKm.toFixed(3)} km)
          </span>
          <span className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
            Range: {dateRangeLabel}
          </span>
          {analytics && analytics.overview.gpsSummary.pendingAlignmentCount > 0 && (
            <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 font-bold inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {analytics.overview.gpsSummary.pendingAlignmentCount} GPS Pending Alignment
            </span>
          )}
        </div>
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
            onClick={fetchAnalytics}
            className="px-3 py-1 rounded-lg bg-rose-500/20 text-white font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading && !analytics ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-[#00E599]" />
          <span className="text-sm font-mono">
            Computing BFHL Daily Analytics &amp; S-Curve Volumetrics...
          </span>
        </div>
      ) : analytics ? (
        <>
          {/* =================================================================
              SECTION 1 (Screenshot 1): PHYSICAL LINEAR HIGHWAY PROGRESS & CHAINAGE METRICS
              ================================================================= */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                  <Route className="w-4 h-4 text-cyan-300" />
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    LINEAR DISTANCE // METERS &amp; KM • Single Source of Truth: UpdatedBOQ01..xlsx (Excludes DIRECT_QTY MT)
                  </div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                    PHYSICAL LINEAR HIGHWAY PROGRESS &amp; CHAINAGE METRICS
                  </h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <span className="px-2.5 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
                  Unique Executed Stretch:{' '}
                  <strong>{formatChainageKm(analytics.overview.executedLinearDeduplicatedM)}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-300">
                  Unique Planned Stretch:{' '}
                  <strong>{formatChainageKm(analytics.overview.plannedLinearDeduplicatedM)}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {linearCards.map((act, idx) => {
                const theme = cardThemeForIndex(idx);
                const execM = act.executedLinearM || 0;
                const planM = act.plannedLinearM || 0;
                const linearCompletionPct =
                  planM > 0 ? Math.min(100, (execM / planM) * 100) : 0;

                return (
                  <div
                    key={act.activityId}
                    onClick={() => {
                      setSelectedChartActivityId(act.activityId);
                      setModalState({ activityId: act.activityId, mode: 'LINEAR' });
                    }}
                    className={`p-4 rounded-2xl bg-[#070E18] border ${theme.border} hover:brightness-110 transition-all cursor-pointer space-y-3 shadow-lg`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          title={`#${act.boqSNo} ${act.shortName}`}
                          className="text-[11px] font-extrabold uppercase tracking-wider text-white line-clamp-2 block"
                        >
                          #{act.boqSNo} {act.shortName}
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          {act.activityType} • {act.unit} Linear Stretch
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono font-bold text-[#00E599] shrink-0">
                        {act.boqProgressPct.toFixed(1)}% BOQ
                      </span>
                    </div>

                    <div>
                      <div className="flex items-baseline gap-1.5 font-mono">
                        <span className="text-2xl font-black text-white">
                          {(execM / 1000).toFixed(3)}
                        </span>
                        <span className={`text-xs font-bold ${theme.accent}`}>km</span>
                        <span className="text-[11px] text-slate-400">
                          ({execM.toLocaleString('en-IN')} m)
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-1">
                        Planned Stretch:{' '}
                        <strong className="text-slate-200">
                          {(planM / 1000).toFixed(3)} km ({planM.toLocaleString('en-IN')} m)
                        </strong>
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${theme.bar}`}
                        style={{ width: `${linearCompletionPct}%` }}
                      />
                    </div>

                    <div className="text-[10px] font-mono text-slate-400 text-center py-1 rounded bg-white/5 border border-white/5">
                      Side Linear Target: Not Configured in BOQ
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                      <div className="p-2 rounded-lg bg-[#0A1320] border border-white/5">
                        <span className="text-[8px] font-sans uppercase text-slate-400 block">
                          CURRENT PACE
                        </span>
                        <strong className="text-cyan-300">
                          {act.activeDays > 0 ? `${act.currentPacePctPerDay.toFixed(2)}%/d` : 'N/A'}
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-[#0A1320] border border-white/5">
                        <span className="text-[8px] font-sans uppercase text-slate-400 block">
                          PLANNED PACE
                        </span>
                        <strong className="text-blue-300">
                          {act.activeDays > 0 ? `${act.plannedPacePctPerDay.toFixed(2)}%/d` : 'N/A'}
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-[#0A1320] border border-white/5">
                        <span className="text-[8px] font-sans uppercase text-slate-400 block">
                          SCHEDULE LAG
                        </span>
                        <strong className={act.scheduleLagPct !== null ? 'text-rose-300' : 'text-slate-400'}>
                          {act.scheduleLagPct !== null ? `${act.scheduleLagPct.toFixed(1)}%` : 'Not Set'}
                        </strong>
                      </div>
                    </div>

                    <div className="text-[10px] text-[#00E599] font-semibold flex items-center justify-between pt-1 border-t border-white/5">
                      <span>Click for details &amp; chart</span>
                      <Maximize2 className="w-3 h-3" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* =================================================================
              SECTION 2 (Screenshot 2): CONTRACTUAL BOQ SCOPE & MATERIAL VOLUME METRICS
              ================================================================= */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                  <Layers className="w-4 h-4 text-amber-300" />
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    MATERIAL MASS // SQMT • CUM • MT • Contractual BOQ
                  </div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                    CONTRACTUAL BOQ SCOPE &amp; MATERIAL VOLUME METRICS
                  </h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-slate-300">
                  Targets:{' '}
                  {analytics.unitSummaries
                    .map((u) => `${formatQty(u.boqTargetQty, u.unit)} ${u.unit}`)
                    .join(' • ')}
                </span>

                <div className="inline-flex p-0.5 rounded-xl bg-[#0A1320] border border-white/10 font-sans font-bold">
                  <button
                    type="button"
                    onClick={() => setVolumetricScope('ACTIVE_FIRST')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      volumetricScope === 'ACTIVE_FIRST'
                        ? 'bg-[#00E599] text-black'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Active Focus
                  </button>
                  <button
                    type="button"
                    onClick={() => setVolumetricScope('ALL')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      volumetricScope === 'ALL'
                        ? 'bg-[#00E599] text-black'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    All {analytics.activities.filter((a) => a.matchesFilter).length}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {volumetricCards.map((act, idx) => {
                const theme = cardThemeForIndex(idx);
                const pctWidth = Math.min(100, act.boqProgressPct);

                return (
                  <div
                    key={act.activityId}
                    onClick={() => {
                      setSelectedChartActivityId(act.activityId);
                      setModalState({
                        activityId: act.activityId,
                        mode: 'VOLUME',
                      });
                    }}
                    className={`p-4 rounded-2xl bg-[#070E18] border ${theme.border} hover:brightness-110 transition-all cursor-pointer space-y-3 shadow-lg`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            title={`#${act.boqSNo} ${act.shortName}`}
                            className="text-xs font-black uppercase text-white line-clamp-2"
                          >
                            #{act.boqSNo} {act.shortName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[9px] font-bold text-slate-200 shrink-0">
                            {act.unit}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 block mt-0.5">
                          {act.activityType} • {act.entryCount}{' '}
                          {act.entryCount === 1 ? 'entry' : 'entries'}
                        </span>
                      </div>

                      <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 font-mono text-[10px] font-bold text-[#00E599] shrink-0">
                        {act.boqProgressPct.toFixed(1)}% Target
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400 block">
                          CUMULATIVE ACHIEVED
                        </span>
                        <div className="flex items-baseline gap-1 font-mono mt-0.5">
                          <span className="text-xl font-black text-white">
                            {formatQty(act.achievedQty, act.unit)}
                          </span>
                          <span className="text-[11px] text-slate-400">{act.unit}</span>
                        </div>
                      </div>
                      {renderVolumetricMiniBars(act, theme.bar)}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                      <div className="p-2 rounded-lg bg-[#0A1320] border border-white/5">
                        <span className="text-[9px] font-sans text-slate-400 block">Target Qty</span>
                        <strong className="text-white">
                          {formatQty(act.boqTargetQty, act.unit)} {act.unit}
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-[#0A1320] border border-white/5">
                        <span className="text-[9px] font-sans text-slate-400 block">
                          BOQ Balance
                        </span>
                        <strong className="text-amber-300">
                          {formatQty(act.boqRemainingQty, act.unit)} {act.unit}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span>
                        Plan: <strong className="text-blue-300">{formatQty(act.plannedQty, act.unit)}</strong>
                      </span>
                      <span>
                        Daily Pending:{' '}
                        <strong className="text-amber-300">
                          {formatQty(act.dailyPendingQty, act.unit)} {act.unit}
                        </strong>
                      </span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${theme.bar}`}
                        style={{ width: `${pctWidth}%` }}
                      />
                    </div>

                    <div className="text-[10px] text-cyan-300 font-semibold flex items-center justify-between pt-1 border-t border-white/5">
                      <span>Click for details &amp; chart</span>
                      <Maximize2 className="w-3 h-3" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* =================================================================
              SECTIONS 3, 4 & 5: Charts, S-Curves & LHS/RHS Variance
              ================================================================= */}
          <DailyAnalyticsCharts
            activities={analytics.activities}
            dailySeries={analytics.dailySeries}
            schedule={analytics.project.schedule}
            selectedActivityId={selectedChartActivityId}
            onSelectActivityId={setSelectedChartActivityId}
            dateRangeLabel={dateRangeLabel}
          />

          <div className="text-[11px] font-mono text-slate-500 text-right pb-4 inline-flex items-center justify-end gap-2 w-full">
            <TrendingUp className="w-3.5 h-3.5 text-[#00E599]" />
            <span>
              BFHL Module 02 • Active Days: {analytics.overview.activeDaysCount} • Plan Value:{' '}
              {formatQty(analytics.overview.filteredPlannedValueInr)} INR • Achieved Value:{' '}
              {formatQty(analytics.overview.filteredAchievedValueInr)} INR
            </span>
          </div>

          <ActivityDetailModal
            activity={
              modalState
                ? analytics.activities.find((a) => a.activityId === modalState.activityId) || null
                : null
            }
            initialMode={modalState?.mode || 'LINEAR'}
            dailySeries={analytics.dailySeries}
            schedule={analytics.project.schedule}
            corridor={analytics.project.corridor}
            sideFilter={appliedFilters.side}
            laneFilter={laneFilter}
            dateRangeLabel={dateRangeLabel}
            onClose={() => setModalState(null)}
          />
        </>
      ) : null}
    </div>
  );
};
