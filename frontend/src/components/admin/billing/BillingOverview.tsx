import React from 'react';
import { BillingOverviewResponse, BillingStatementItem } from '../../../types/bfhl';
import { formatInr, formatQty } from '../../../utils/formatters';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  IndianRupee,
  Settings,
} from 'lucide-react';

interface BillingOverviewProps {
  overview: BillingOverviewResponse;
  onNavigateTab: (tab: 'OVERVIEW' | 'RATE_MASTER' | 'REGISTER' | 'REPORTS' | 'RATE_HISTORY') => void;
  onOpenStatement: (stmtId: string) => void;
}

export const BillingOverview: React.FC<BillingOverviewProps> = ({
  overview,
  onNavigateTab,
  onOpenStatement,
}) => {
  const { kpis, unitSummaries, recentStatements, recentAuditLogs } = overview;

  return (
    <div className="space-y-5">
      {/* Row 1: 4 Valuation Lifecycle KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-[#070E18] border border-cyan-500/30 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-cyan-300">
            <span>Calculated Work Value</span>
            <IndianRupee className="w-4 h-4" />
          </div>
          <div className="text-xl sm:text-2xl font-mono font-black text-white">
            {formatInr(kpis.totalActualWorkValueInr)}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Billable Value (Actual Qty × Rate) • Not payment received
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-blue-500/30 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-blue-300">
            <span>Total Unbilled Amount</span>
            <Clock className="w-4 h-4" />
          </div>
          <div className="text-xl sm:text-2xl font-mono font-black text-blue-200">
            {formatInr(kpis.totalUnbilledAmountInr)}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Eligible rated work awaiting Draft statement
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-amber-500/30 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-amber-300">
            <span>Draft Billing</span>
            <ClipboardList className="w-4 h-4" />
          </div>
          <div className="text-xl sm:text-2xl font-mono font-black text-amber-200">
            {formatInr(kpis.totalDraftAmountInr)}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Pending Admin statement finalization
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-emerald-500/35 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#00E599]">
            <span>Finalized Billing</span>
            <FileCheck2 className="w-4 h-4" />
          </div>
          <div className="text-xl sm:text-2xl font-mono font-black text-[#00E599]">
            {formatInr(kpis.totalBilledAmountInr)}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Locked in Finalized Billing Statements
          </div>
        </div>
      </div>

      {/* Row 2: Operational Counts & Rate Coverage Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono uppercase text-slate-400 block">
              Billable Work Entries
            </span>
            <strong className="text-2xl font-mono font-black text-white">
              {kpis.billableEntriesCount}
            </strong>
            <span className="text-[11px] text-slate-400 block">
              Rated actual submissions ({kpis.unratedActualEntriesCount} missing rate)
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('REGISTER')}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-bold text-cyan-200 cursor-pointer"
          >
            Open Register
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-emerald-500/25 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono uppercase text-[#00E599] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Activities With Rates Configured
            </span>
            <strong className="text-2xl font-mono font-black text-white">
              {kpis.activitiesWithRatesCount} / {kpis.totalBoqActivities}
            </strong>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('RATE_MASTER')}
            className="px-3 py-1.5 rounded-xl bg-[#00E599]/15 hover:bg-[#00E599]/25 border border-[#00E599]/40 text-xs font-bold text-[#00E599] cursor-pointer inline-flex items-center gap-1"
          >
            <Settings className="w-3.5 h-3.5" />
            Rate Master
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-amber-500/25 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono uppercase text-amber-300 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              Activities Without Rates
            </span>
            <strong className="text-2xl font-mono font-black text-amber-300">
              {kpis.activitiesWithoutRatesCount}
            </strong>
            <span className="text-[11px] text-slate-400 block">
              Display &quot;Rate Not Configured&quot; until Admin sets rate
            </span>
          </div>
        </div>
      </div>

      {/* Row 3: Unit-Wise Segregated Actuals & Calculated Value */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {unitSummaries.map((u) => (
          <div
            key={u.unit}
            className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-xs font-mono font-black text-cyan-200">
                UNIT: {u.unit}
              </span>
              <span className="text-xs font-mono text-slate-400">
                {u.entryCount} actual entries
              </span>
            </div>
            <div className="flex items-baseline justify-between font-mono">
              <div>
                <span className="text-[10px] font-sans text-slate-400 block">
                  Actual Achieved Qty
                </span>
                <strong className="text-lg text-white">
                  {formatQty(u.actualQty)} {u.unit}
                </strong>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-sans text-slate-400 block">
                  Calculated Value
                </span>
                <strong className="text-lg text-[#00E599]">
                  {formatInr(u.calculatedValueInr)}
                </strong>
              </div>
            </div>
            {u.unratedCount > 0 && (
              <div className="text-[10px] font-mono text-amber-300">
                {u.unratedCount} entry(s) awaiting Rate Master configuration
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Row 4: Recent Statements & Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-white">
            Recent Billing Statements ({recentStatements.length})
          </h3>
          {recentStatements.length === 0 ? (
            <div className="p-6 text-center text-xs font-mono text-slate-400 border border-dashed border-white/10 rounded-xl">
              No Draft or Finalized billing statements created yet.
            </div>
          ) : (
            <div className="space-y-2">
              {recentStatements.map((st: BillingStatementItem) => (
                <div
                  key={st._id}
                  className="p-3 rounded-xl bg-[#040912] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <strong className="text-xs font-mono text-cyan-200">
                        {st.billReferenceNo}
                      </strong>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                          st.status === 'FINALIZED'
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-[#00E599]'
                            : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        }`}
                      >
                        {st.status}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {st.periodStartDate} → {st.periodEndDate} • {st.totalEntries} lines •{' '}
                      <strong className="text-white">{formatInr(st.totalAmountInr)}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStatement(st._id)}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-[11px] font-bold text-cyan-200 cursor-pointer"
                  >
                    Open Statement
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-white">
            Recent Billing Audit Trail ({recentAuditLogs.length})
          </h3>
          {recentAuditLogs.length === 0 ? (
            <div className="p-6 text-center text-xs font-mono text-slate-400 border border-dashed border-white/10 rounded-xl">
              No automatic valuations or statement audits recorded yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {recentAuditLogs.map((log) => (
                <div
                  key={log._id}
                  className="p-2.5 rounded-xl bg-[#040912] border border-white/10 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="text-[#00E599] font-bold">{log.action}</span>
                    <span className="text-slate-500">
                      {new Date(log.performedAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-slate-200">{log.summary}</div>
                  <div className="text-[10px] text-slate-400">
                    By {log.performedByName} • {log.reason}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
