import React from 'react';
import { DprReportResponse } from '../../../types/bfhl';
import { formatQty } from '../../../utils/formatters';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Layers,
  LocateFixed,
  TrendingUp,
} from 'lucide-react';

interface DprSummaryCardsProps {
  dpr: DprReportResponse;
}

export const DprSummaryCards: React.FC<DprSummaryCardsProps> = ({ dpr }) => {
  const { summary, unitSummaries, sideSummary, mode } = dpr;

  const formatInr = (val: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(val);

  return (
    <div className="space-y-4">
      {/* Row 1: Daily / Overall Operational KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Work Submissions & Activities */}
        <div className="p-4 rounded-2xl bg-[#070E18] border border-cyan-500/25 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-cyan-300">
            <span>Work Entries &amp; Activities</span>
            <Layers className="w-4 h-4" />
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div>
              <span className="text-[10px] font-sans text-slate-400 block">
                Planned Entries
              </span>
              <strong className="text-lg text-white">{summary.plannedEntries}</strong>
            </div>
            <div>
              <span className="text-[10px] font-sans text-slate-400 block">
                Actual Submissions
              </span>
              <strong className="text-lg text-[#00E599]">
                {summary.actualSubmissions}
              </strong>
            </div>
          </div>
          <div className="pt-2 border-t border-white/10 text-[10px] font-mono text-slate-300 flex flex-wrap gap-x-3 gap-y-1">
            <span>
              Completed Acts: <strong className="text-[#00E599]">{summary.activitiesCompletedCount}</strong>
            </span>
            <span>
              Partial: <strong className="text-amber-300">{summary.activitiesPartialCount}</strong>
            </span>
            <span>
              Planned Only: <strong className="text-blue-300">{summary.activitiesPlannedCount}</strong>
            </span>
            <span>
              Not Planned: <strong className="text-slate-400">{summary.activitiesNotPlannedCount}</strong>
            </span>
          </div>
        </div>

        {/* Financial BOQ Value Progress (Overall / Value Weighting) */}
        <div className="p-4 rounded-2xl bg-[#070E18] border border-emerald-500/25 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#00E599]">
            <span>BOQ Value Progress</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-mono font-black text-white">
              {summary.boqValueProgressPct.toFixed(2)}%
            </strong>
            <span className="text-[10px] font-mono text-slate-400">
              Weighted by Rate
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#00E599]"
              style={{ width: `${Math.min(100, summary.boqValueProgressPct)}%` }}
            />
          </div>
          <div className="text-[10px] font-mono text-slate-300 space-y-0.5">
            <div>
              Achieved Value: <strong className="text-[#00E599]">{formatInr(summary.achievedValueInr)}</strong>
            </div>
            <div>
              Applicable BOQ: <strong className="text-slate-200">{formatInr(summary.applicableBoqValueInr)}</strong>
            </div>
          </div>
        </div>

        {/* Photo & GPS Compliance */}
        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-amber-300">
            <span>Photo &amp; GPS Proof</span>
            <Camera className="w-4 h-4" />
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
            <div className="p-1.5 rounded-lg bg-[#040912] border border-white/10 text-center">
              <span className="text-[9px] font-sans text-slate-400 block">Complete</span>
              <strong className="text-[#00E599]">{summary.photoCompliance.complete}</strong>
            </div>
            <div className="p-1.5 rounded-lg bg-[#040912] border border-white/10 text-center">
              <span className="text-[9px] font-sans text-slate-400 block">Partial</span>
              <strong className="text-amber-300">{summary.photoCompliance.partial}</strong>
            </div>
            <div className="p-1.5 rounded-lg bg-[#040912] border border-white/10 text-center">
              <span className="text-[9px] font-sans text-slate-400 block">Missing</span>
              <strong className="text-rose-300">{summary.photoCompliance.missing}</strong>
            </div>
          </div>
          <div className="pt-1 text-[10px] font-mono text-slate-300 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <LocateFixed className="w-3 h-3 text-cyan-300 shrink-0" />
            <span>
              Verified: <strong className="text-[#00E599]">{summary.gpsSummary.verifiedCount}</strong>
            </span>
            <span>
              Pending Align:{' '}
              <strong className="text-amber-300">{summary.gpsSummary.pendingAlignmentCount}</strong>
            </span>
            <span>
              Rejected: <strong className="text-rose-300">{summary.gpsSummary.rejectedCount}</strong>
            </span>
          </div>
        </div>

        {/* Quality Checklist & Linear Coverage */}
        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-blue-300">
            <span>Checklist &amp; Coverage</span>
            <ClipboardCheck className="w-4 h-4" />
          </div>
          <div className="text-[11px] font-mono space-y-1 text-slate-200">
            <div className="flex justify-between">
              <span className="text-slate-400">QC Verified:</span>
              <strong className="text-[#00E599]">{summary.checklistSummary.verifiedCount}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">QC Pending:</span>
              <strong className="text-amber-300">{summary.checklistSummary.pendingCount}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Deduplicated Linear:</span>
              <strong className="text-cyan-200">
                {formatQty(summary.executedDeduplicatedLinearM)} /{' '}
                {formatQty(summary.plannedDeduplicatedLinearM)} m
              </strong>
            </div>
          </div>
          {summary.archivedExcludedCount > 0 && (
            <div className="text-[10px] font-mono text-rose-300 pt-1 border-t border-white/10">
              Excluded {summary.archivedExcludedCount} archived record(s) from operational totals.
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Segregated Unit Summaries (Sqmt, Cum, MT NEVER mixed) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {unitSummaries.map((u) => (
          <div
            key={u.unit}
            className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-xs font-mono font-black text-cyan-200">
                UNIT GROUP: {u.unit}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                {u.entryCount} entries
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono">
              <div className="p-2 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Planned
                </span>
                <strong className="text-white">{formatQty(u.plannedQty)}</strong>
              </div>
              <div className="p-2 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Achieved
                </span>
                <strong className="text-[#00E599]">{formatQty(u.achievedQty)}</strong>
              </div>
              <div className="p-2 rounded-xl bg-[#040912] border border-white/10">
                <span className="text-[9px] font-sans uppercase text-slate-400 block">
                  Daily Balance
                </span>
                <strong className="text-amber-300">{formatQty(u.dailyBalanceQty)}</strong>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-white/10">
              <span className="text-slate-400">
                Plan Achievement:{' '}
                <strong className="text-white">{u.achievementPct.toFixed(2)}%</strong>
              </span>
              {mode === 'OVERALL' ? (
                <span className="text-slate-400">
                  BOQ Rem:{' '}
                  <strong className="text-cyan-200">{formatQty(u.boqRemainingQty)}</strong>{' '}
                  <span className="text-slate-500">({u.boqProgressPct.toFixed(2)}%)</span>
                </span>
              ) : (
                <span className="text-slate-500">
                  BOQ Target: {formatQty(u.boqTargetQty)} {u.unit}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Row 3: LHS vs RHS Carriageway Summary (No invented side-wise BOQ targets) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {sideSummary.map((s) => (
          <div
            key={s.side}
            className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-cyan-300" />
                <span className="text-xs font-black uppercase text-white">
                  {s.side} Carriageway Summary
                </span>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                {s.boqIntervalsCount} BOQ Intervals • Exec Coverage:{' '}
                {formatQty(s.executedDeduplicatedM)} m / Plan {formatQty(s.plannedDeduplicatedM)} m
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
              {s.units.map((su) => (
                <div
                  key={`${s.side}-${su.unit}`}
                  className="p-2 rounded-xl bg-[#040912] border border-white/10 space-y-0.5"
                >
                  <div className="font-bold text-cyan-200">{su.unit}</div>
                  <div className="text-slate-300">P: {formatQty(su.plannedQty)}</div>
                  <div className="text-[#00E599]">A: {formatQty(su.achievedQty)}</div>
                  <div className="text-amber-300">B: {formatQty(su.dailyBalanceQty)}</div>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-slate-500">
              Note: Side-specific BOQ target % is not claimed because official BOQ targets are corridor-wide.
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
