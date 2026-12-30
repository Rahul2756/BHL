import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  ExecutiveActivityProgressItem,
  ExecutiveDailyActivityItem,
  ExecutiveDailyTrendItem,
} from '../../types/bfhl';
import { formatQty } from '../../utils/formatters';
import { Calendar, CheckCircle2, Clock, Loader2, RefreshCw } from 'lucide-react';

interface DailyTargetActualPanelProps {
  activitiesProgress: ExecutiveActivityProgressItem[];
  dailyTrend: ExecutiveDailyTrendItem[];
  businessDate: string;
  appliedSide?: string;
  appliedTeamLeadId?: string;
  appliedActivityType?: string;
  appliedActivityId?: string;
  onRefreshParent: () => void;
}

export const DailyTargetActualPanel: React.FC<DailyTargetActualPanelProps> = ({
  activitiesProgress,
  dailyTrend,
  businessDate,
  appliedSide,
  appliedTeamLeadId,
  appliedActivityType,
  appliedActivityId,
  onRefreshParent,
}) => {
  const { apiFetch } = useAuth();
  const latestAvailableDate =
    dailyTrend.length > 0 ? dailyTrend[dailyTrend.length - 1].workDate : businessDate;

  const [selectedDate, setSelectedDate] = useState<string>(latestAvailableDate);
  const [showPlannedOnly, setShowPlannedOnly] = useState<boolean>(false);
  const [fetchedDayBreakdown, setFetchedDayBreakdown] = useState<{
    date: string;
    items: ExecutiveDailyActivityItem[];
  } | null>(null);
  const [isLoadingDate, setIsLoadingDate] = useState(false);

  // Sync default selected date when trend updates unless user picked an explicit custom date
  useEffect(() => {
    if (dailyTrend.length > 0) {
      const existsInTrend = dailyTrend.some((d) => d.workDate === selectedDate);
      if (!existsInTrend) {
        setSelectedDate(dailyTrend[dailyTrend.length - 1].workDate);
      }
    }
  }, [dailyTrend]);

  const trendMatch = dailyTrend.find((d) => d.workDate === selectedDate);

  const loadSpecificDate = async (targetDate: string) => {
    if (!targetDate) return;
    setIsLoadingDate(true);
    try {
      const params = new URLSearchParams({
        startDate: targetDate,
        endDate: targetDate,
      });
      if (appliedSide) params.set('side', appliedSide);
      if (appliedTeamLeadId) params.set('teamLeadId', appliedTeamLeadId);
      if (appliedActivityType) params.set('activityType', appliedActivityType);
      if (appliedActivityId) params.set('activityId', appliedActivityId);

      const res = await apiFetch(`/api/admin/executive-summary?${params.toString()}`);
      const dayRows: ExecutiveDailyTrendItem[] = res?.data?.dailyTrend || [];
      const row = dayRows.find((r) => r.workDate === targetDate);
      setFetchedDayBreakdown({
        date: targetDate,
        items: row?.activityBreakdown || [],
      });
    } catch {
      setFetchedDayBreakdown({ date: targetDate, items: [] });
    } finally {
      setIsLoadingDate(false);
    }
  };

  useEffect(() => {
    if (trendMatch) {
      setFetchedDayBreakdown(null);
      return;
    }
    if (selectedDate) {
      loadSpecificDate(selectedDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, appliedSide, appliedTeamLeadId, appliedActivityType, appliedActivityId]);

  const activeItemsMap = new Map<string, ExecutiveDailyActivityItem>();
  const sourceBreakdown = trendMatch
    ? trendMatch.activityBreakdown
    : fetchedDayBreakdown?.date === selectedDate
    ? fetchedDayBreakdown.items
    : [];

  for (const item of sourceBreakdown) {
    activeItemsMap.set(item.activityId, item);
  }

  // Merge active date breakdown onto all matching BOQ activities (planned activities appear first!)
  const cards = activitiesProgress
    .filter((a) => a.matchesFilter)
    .map((act) => {
      const dayItem = activeItemsMap.get(act.activityId);
      const isPlanned = Boolean(dayItem && (dayItem.plannedQty > 0 || dayItem.achievedQty > 0));
      return {
        activityId: act.activityId,
        boqSNo: act.boqSNo,
        shortName: act.shortName,
        activityType: act.activityType,
        unit: act.unit,
        targetQty: isPlanned ? dayItem!.plannedQty : null,
        achievedQty: isPlanned ? dayItem!.achievedQty : null,
        balanceQty: isPlanned ? dayItem!.balanceQty : null,
        status: isPlanned ? dayItem!.status : ('NOT_PLANNED' as const),
      };
    })
    .filter((c) => !showPlannedOnly || c.status !== 'NOT_PLANNED')
    .sort((a, b) => {
      const aPlanned = a.status !== 'NOT_PLANNED' ? 0 : 1;
      const bPlanned = b.status !== 'NOT_PLANNED' ? 0 : 1;
      return aPlanned - bPlanned;
    });

  const handleRefresh = () => {
    onRefreshParent();
    if (!trendMatch && selectedDate) {
      loadSpecificDate(selectedDate);
    }
  };

  const renderStatusBadge = (
    status: 'COMPLETED' | 'PARTIALLY_COMPLETED' | 'PLANNED' | 'NOT_PLANNED'
  ) => {
    if (status === 'COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#00E599] text-[10px] font-bold">
          <CheckCircle2 className="w-3 h-3" /> Completed
        </span>
      );
    }
    if (status === 'PARTIALLY_COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
          <Clock className="w-3 h-3" /> Partially Completed
        </span>
      );
    }
    if (status === 'PLANNED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 text-[10px] font-bold">
          Planned
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-500 text-[10px] font-semibold">
        Not Planned
      </span>
    );
  };

  return (
    <section className="p-5 sm:p-6 rounded-2xl bg-[#060D17] border border-white/10 shadow-xl space-y-4">
      {/* Header matching Reference Screenshot 3 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5 text-[#00E599]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-white">
                Daily Planned Target vs Actual Submissions
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 font-mono text-[11px] font-bold text-[#00E599]">
                {selectedDate}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Executive inspection of date-wise planned targets, achieved quantities, and remaining daily balance
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showPlannedOnly}
              onChange={(e) => setShowPlannedOnly(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-[#00E599]"
            />
            <span>Planned Only</span>
          </label>

          <div className="flex items-center gap-1.5 bg-[#0A1320] border border-white/15 rounded-xl px-2.5 py-1">
            <span className="text-[11px] text-slate-400 font-semibold">Date:</span>
            <input
              type="date"
              aria-label="Daily Target vs Actual Date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-xs font-mono text-white focus:outline-none py-0.5"
            />
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isLoadingDate}
            title="Refresh Daily Targets"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingDate ? 'animate-spin text-[#00E599]' : ''}`} />
          </button>
        </div>
      </div>

      {isLoadingDate ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#00E599]" />
          <span>Loading date targets for {selectedDate}...</span>
        </div>
      ) : cards.length === 0 ? (
        <div className="py-10 text-center rounded-xl bg-black/25 border border-white/5 text-xs text-slate-400">
          No planned or actual submissions recorded for {selectedDate}. Uncheck &ldquo;Planned Only&rdquo; to inspect all active BOQ activities.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {cards.map((c) => {
            const isPlanned = c.status !== 'NOT_PLANNED';
            const fillPct =
              isPlanned && c.targetQty && c.targetQty > 0 && c.achievedQty !== null
                ? Math.min(100, (c.achievedQty / c.targetQty) * 100)
                : 0;

            return (
              <div
                key={c.activityId}
                className={`p-4 rounded-2xl border transition-all space-y-3 ${
                  isPlanned
                    ? 'bg-gradient-to-b from-[#071921] to-[#071019] border-cyan-500/35 shadow-md'
                    : 'bg-[#070E17] border-white/10 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono font-bold text-[#00E599] block">
                      #{c.boqSNo} • {c.activityType}
                    </span>
                    <h4
                      className="text-xs font-extrabold uppercase tracking-wide text-white truncate mt-0.5"
                      title={c.shortName}
                    >
                      {c.shortName}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-cyan-300 uppercase shrink-0">
                    {c.unit}
                  </span>
                </div>

                {/* 3-Column Target / Achieved / Balance */}
                <div className="p-2.5 rounded-xl bg-black/35 border border-white/10 grid grid-cols-3 gap-1.5 text-center font-mono">
                  <div>
                    <span className="text-[9px] font-sans uppercase text-slate-400 block">
                      TARGET
                    </span>
                    <span className={`text-xs font-bold ${isPlanned ? 'text-white' : 'text-slate-500'}`}>
                      {c.targetQty !== null ? formatQty(c.targetQty, c.unit) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-sans uppercase text-slate-400 block">
                      ACHIEVED
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        c.achievedQty && c.achievedQty > 0 ? 'text-[#00E599]' : isPlanned ? 'text-cyan-300' : 'text-slate-500'
                      }`}
                    >
                      {c.achievedQty !== null ? formatQty(c.achievedQty, c.unit) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-sans uppercase text-slate-400 block">
                      BALANCE
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        c.balanceQty && c.balanceQty > 0 ? 'text-amber-300' : isPlanned ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {c.balanceQty !== null ? formatQty(c.balanceQty, c.unit) : '—'}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Status</span>
                    {renderStatusBadge(c.status)}
                  </div>
                  <div className="w-full h-1 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        c.status === 'COMPLETED'
                          ? 'bg-[#00E599]'
                          : c.status === 'PARTIALLY_COMPLETED'
                          ? 'bg-amber-400'
                          : c.status === 'PLANNED'
                          ? 'bg-blue-500/60'
                          : 'bg-transparent'
                      }`}
                      style={{
                        width:
                          c.status === 'PLANNED' ? '15%' : isPlanned ? `${fillPct}%` : '0%',
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
