import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { BillingReportsResponse } from '../../../types/bfhl';
import { formatChainagePlus, formatInr, formatQty } from '../../../utils/formatters';
import { ActivityBillingReport } from './ActivityBillingReport';
import { TeamLeadBillingReport } from './TeamLeadBillingReport';
import { BillingExportActions } from './BillingExportActions';
import {
  AlertTriangle,
  Calendar,
  FileText,
  Layers,
  Loader2,
  TrendingUp,
  UserCheck,
} from 'lucide-react';

interface GlobalFilterProps {
  startDate?: string;
  endDate?: string;
  activityId?: string;
  side?: string;
}

interface BillingReportsProps {
  appliedFilters: GlobalFilterProps;
  refreshNonce: number;
}

export const BillingReports: React.FC<BillingReportsProps> = ({
  appliedFilters,
  refreshNonce,
}) => {
  const { apiFetch } = useAuth();
  const [subTab, setSubTab] = useState<'DAILY' | 'MONTHLY' | 'ACTIVITY' | 'TEAM_LEAD' | 'OVERALL'>(
    'DAILY'
  );
  const [dailyDate, setDailyDate] = useState('');
  const [month, setMonth] = useState('');
  const [reports, setReports] = useState<BillingReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (appliedFilters.startDate) params.set('startDate', appliedFilters.startDate);
      if (appliedFilters.endDate) params.set('endDate', appliedFilters.endDate);
      if (appliedFilters.activityId && appliedFilters.activityId !== 'ALL') {
        params.set('activityId', appliedFilters.activityId);
      }
      if (appliedFilters.side && appliedFilters.side !== 'ALL') {
        params.set('side', appliedFilters.side);
      }
      if (dailyDate) params.set('dailyDate', dailyDate);
      if (month) params.set('month', month);

      const res = await apiFetch(`/api/admin/billing/reports?${params.toString()}`);
      const payload = res?.data as BillingReportsResponse | null;
      setReports(payload);
      if (payload) {
        if (!dailyDate && payload.dailyReport.dailyDate) {
          setDailyDate(payload.dailyReport.dailyDate);
        }
        if (!month && payload.monthlyReport.month) {
          setMonth(payload.monthlyReport.month);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to compute billing reports.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, appliedFilters, dailyDate, month, refreshNonce]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#070E18] border border-white/10">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'DAILY', label: 'Daily Billing Report', icon: Calendar },
              { key: 'MONTHLY', label: 'Monthly Billing Report', icon: TrendingUp },
              { key: 'ACTIVITY', label: 'Activity-Wise', icon: Layers },
              { key: 'TEAM_LEAD', label: 'Team Lead-Wise', icon: UserCheck },
              { key: 'OVERALL', label: 'Overall Cumulative', icon: FileText },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                subTab === t.key
                  ? 'bg-[#00E599]/15 border-[#00E599]/40 text-[#00E599]'
                  : 'bg-[#040912] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <BillingExportActions reportsData={reports} filenamePrefix="BFHL_Billing_Reports" />
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs font-mono text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" /> Generating Billing Reports...
        </div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      ) : (
        reports && (
          <>
            {subTab === 'DAILY' && (
              <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#040912] border-b border-white/10">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-white">
                      A. Daily Billing Report — {reports.dailyReport.dailyDate}
                    </h4>
                    <p className="text-[11px] font-mono text-[#00E599]">
                      Daily Total Value: <strong>{formatInr(reports.dailyReport.dailyTotalValueInr)}</strong>{' '}
                      ({reports.dailyReport.items.length} actual work records)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={dailyDate || reports.dailyReport.dailyDate}
                      onChange={(e) => setDailyDate(e.target.value)}
                      aria-label="Daily Billing Date"
                      className="px-2.5 py-1.5 rounded-lg bg-[#070E18] border border-white/15 text-xs font-mono text-white"
                    />
                  </div>
                </div>

                {reports.dailyReport.items.length === 0 ? (
                  <div className="p-8 text-center text-xs font-mono text-slate-400">
                    No billable actual work entries submitted on {reports.dailyReport.dailyDate}.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                          <th className="py-2.5 px-3">BOQ Item</th>
                          <th className="py-2.5 px-3">Activity</th>
                          <th className="py-2.5 px-3">Unit</th>
                          <th className="py-2.5 px-3 text-right">Actual Achieved Qty</th>
                          <th className="py-2.5 px-3 text-right">Applicable Rate</th>
                          <th className="py-2.5 px-3 text-right">Amount</th>
                          <th className="py-2.5 px-3">Team Lead</th>
                          <th className="py-2.5 px-3">Work Location / Chainage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {reports.dailyReport.items.map((r) => (
                          <tr key={r.workEntryId} className="hover:bg-white/[0.03]">
                            <td className="py-2 px-3 font-mono text-cyan-200">{r.boqSNo}</td>
                            <td className="py-2 px-3 font-semibold text-white">{r.activityShortName}</td>
                            <td className="py-2 px-3 font-mono text-cyan-300">{r.unit}</td>
                            <td className="py-2 px-3 font-mono text-right text-white">
                              {formatQty(r.actualAchievedQty)}
                            </td>
                            <td className="py-2 px-3 font-mono text-right">
                              {r.appliedRateInr !== null ? (
                                formatInr(r.appliedRateInr)
                              ) : (
                                <span className="text-amber-300">Rate Not Configured</span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono text-right font-bold text-[#00E599]">
                              {r.appliedRateInr !== null ? formatInr(r.amountInr) : '₹0.00'}
                            </td>
                            <td className="py-2 px-3 text-slate-200">{r.teamLeadName}</td>
                            <td className="py-2 px-3 font-mono text-slate-300">
                              {r.side} ({r.lane}) • Ch. {formatChainagePlus(r.fromChainageM)} –{' '}
                              {formatChainagePlus(r.toChainageM)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {subTab === 'MONTHLY' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#070E18] border border-white/10">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-white">
                      B. Monthly Billing Report —{' '}
                      {reports.monthlyReport.hasCustomRange
                        ? 'Filtered Custom Date Range'
                        : reports.monthlyReport.month}
                    </h4>
                    <p className="text-[11px] font-mono text-[#00E599]">
                      Total Work Value: <strong>{formatInr(reports.monthlyReport.totalWorkValueInr)}</strong>{' '}
                      • Entries: <strong>{reports.monthlyReport.entryCount}</strong>
                    </p>
                  </div>
                  <input
                    type="month"
                    value={month || reports.monthlyReport.month}
                    onChange={(e) => setMonth(e.target.value)}
                    aria-label="Billing Report Month"
                    className="px-3 py-1.5 rounded-lg bg-[#040912] border border-white/15 text-xs font-mono text-white"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
                    <div className="px-4 py-3 bg-[#040912] border-b border-white/10 text-xs font-black uppercase text-white">
                      Activity-Wise Monthly Total
                    </div>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                          <th className="py-2 px-3">Activity</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                          <th className="py-2 px-3 text-right">Entries</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {reports.monthlyReport.byActivity.map((a) => (
                          <tr key={a.activityId}>
                            <td className="py-2 px-3 font-semibold text-white">
                              {a.boqSNo}. {a.activityShortName}
                            </td>
                            <td className="py-2 px-3 font-mono text-right text-slate-200">
                              {formatQty(a.totalQty)} {a.unit}
                            </td>
                            <td className="py-2 px-3 font-mono text-right text-slate-400">
                              {a.entryCount}
                            </td>
                            <td className="py-2 px-3 font-mono text-right font-bold text-[#00E599]">
                              {formatInr(a.totalAmountInr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
                    <div className="px-4 py-3 bg-[#040912] border-b border-white/10 text-xs font-black uppercase text-white">
                      Team Lead-Wise Monthly Total
                    </div>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                          <th className="py-2 px-3">Team Lead</th>
                          <th className="py-2 px-3 text-right">Entries</th>
                          <th className="py-2 px-3 text-right">Total Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {reports.monthlyReport.byTeamLead.map((tl) => (
                          <tr key={tl.teamLeadId}>
                            <td className="py-2 px-3 font-semibold text-white">{tl.teamLeadName}</td>
                            <td className="py-2 px-3 font-mono text-right text-slate-400">
                              {tl.entryCount}
                            </td>
                            <td className="py-2 px-3 font-mono text-right font-bold text-[#00E599]">
                              {formatInr(tl.totalAmountInr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {subTab === 'ACTIVITY' && (
              <ActivityBillingReport activityReport={reports.activityReport} />
            )}

            {subTab === 'TEAM_LEAD' && (
              <TeamLeadBillingReport teamLeadReport={reports.teamLeadReport} />
            )}

            {subTab === 'OVERALL' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 font-mono">
                  <div className="p-4 rounded-2xl bg-[#070E18] border border-cyan-500/30">
                    <span className="text-[10px] font-sans uppercase text-cyan-300 block">
                      Cumulative Work Value
                    </span>
                    <strong className="text-xl text-white">
                      {formatInr(reports.overallCumulative.totalWorkValueInr)}
                    </strong>
                  </div>
                  {(['UNBILLED', 'DRAFT', 'FINALIZED'] as const).map((st) => (
                    <div key={st} className="p-4 rounded-2xl bg-[#070E18] border border-white/10">
                      <span className="text-[10px] font-sans uppercase text-slate-400 block">
                        Status: {st} ({reports.overallCumulative.statusBreakdown[st].count})
                      </span>
                      <strong className="text-lg text-[#00E599]">
                        {formatInr(reports.overallCumulative.statusBreakdown[st].amountInr)}
                      </strong>
                    </div>
                  ))}
                </div>

                {reports.overallCumulative.rateExceptions.length > 0 && (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                    <div className="text-xs font-black uppercase text-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      Rate Configuration Exceptions ({reports.overallCumulative.rateExceptions.length})
                    </div>
                    <div className="space-y-1 text-xs font-mono text-amber-100">
                      {reports.overallCumulative.rateExceptions.map((ex) => (
                        <div key={ex.workEntryId}>
                          {ex.workDate} • BOQ {ex.boqSNo} {ex.activityShortName} ({formatQty(ex.actualAchievedQty)}{' '}
                          {ex.unit}) — {ex.teamLeadName}: <strong>Rate Not Configured</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <ActivityBillingReport activityReport={reports.activityReport} />
                <TeamLeadBillingReport teamLeadReport={reports.teamLeadReport} />
              </div>
            )}
          </>
        )
      )}
    </div>
  );
};
