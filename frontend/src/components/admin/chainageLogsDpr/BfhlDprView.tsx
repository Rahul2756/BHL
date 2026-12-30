import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { DprReportResponse } from '../../../types/bfhl';
import { formatChainagePlus } from '../../../utils/formatters';
import { DprExportActions } from './DprExportActions';
import { DprSummaryCards } from './DprSummaryCards';
import { DprActivityTable } from './DprActivityTable';
import { DprTeamLeadTable } from './DprTeamLeadTable';
import { DprDetailedWorkRegister } from './DprDetailedWorkRegister';
import {
  AlertTriangle,
  Calendar,
  Eye,
  FileText,
  Loader2,
  ShieldAlert,
} from 'lucide-react';

interface GlobalFilterProps {
  startDate?: string;
  endDate?: string;
  activityType?: string;
  activityId?: string;
  side?: string;
  teamLeadId?: string;
}

interface BfhlDprViewProps {
  appliedFilters: GlobalFilterProps;
  refreshNonce: number;
  onSelectEntry: (entryId: string) => void;
}

export const BfhlDprView: React.FC<BfhlDprViewProps> = ({
  appliedFilters,
  refreshNonce,
  onSelectEntry,
}) => {
  const { apiFetch } = useAuth();
  const [dprMode, setDprMode] = useState<'SINGLE_DAY' | 'OVERALL'>('SINGLE_DAY');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [data, setData] = useState<DprReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDpr = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('mode', dprMode);
      if (dprMode === 'SINGLE_DAY' && selectedDate) {
        params.set('date', selectedDate);
      }
      if (appliedFilters.startDate) params.set('startDate', appliedFilters.startDate);
      if (appliedFilters.endDate) params.set('endDate', appliedFilters.endDate);
      if (appliedFilters.activityType && appliedFilters.activityType !== 'ALL') {
        params.set('activityType', appliedFilters.activityType);
      }
      if (appliedFilters.activityId && appliedFilters.activityId !== 'ALL') {
        params.set('activityId', appliedFilters.activityId);
      }
      if (appliedFilters.side && appliedFilters.side !== 'BOTH' && appliedFilters.side !== 'ALL') {
        params.set('side', appliedFilters.side);
      }
      if (appliedFilters.teamLeadId && appliedFilters.teamLeadId !== 'ALL') {
        params.set('teamLeadId', appliedFilters.teamLeadId);
      }

      const res = await apiFetch(`/api/admin/dpr?${params.toString()}`);
      const payload: DprReportResponse | null = res?.data || null;
      setData(payload);
      if (
        dprMode === 'SINGLE_DAY' &&
        !selectedDate &&
        payload?.selectedDate
      ) {
        setSelectedDate(payload.selectedDate);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load DPR Report.');
    } finally {
      setLoading(false);
    }
  }, [dprMode, selectedDate, appliedFilters, apiFetch, refreshNonce]);

  useEffect(() => {
    fetchDpr();
  }, [fetchDpr]);

  return (
    <div className="space-y-5 bfhl-print-surface">
      {/* Mode Controls & Report Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#070E18] border border-white/10 bfhl-no-print">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDprMode('SINGLE_DAY')}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
              dprMode === 'SINGLE_DAY'
                ? 'bg-[#00E599]/15 border-[#00E599]/50 text-[#00E599]'
                : 'bg-[#040912] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            Single-Day DPR
          </button>
          <button
            type="button"
            onClick={() => setDprMode('OVERALL')}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
              dprMode === 'OVERALL'
                ? 'bg-[#00E599]/15 border-[#00E599]/50 text-[#00E599]'
                : 'bg-[#040912] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            Overall / Cumulative DPR
          </button>

          {dprMode === 'SINGLE_DAY' && (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
              <Calendar className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <input
                type="date"
                value={selectedDate || data?.selectedDate || ''}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Select Single-Day DPR Date"
                className="min-w-0 flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg bg-[#040912] border border-white/15 text-xs font-mono text-white"
              />
              {data && data.availableDates.length > 0 && (
                <select
                  value={selectedDate || data.selectedDate || ''}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Quick select date with records"
                  className="min-w-0 max-w-full flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg bg-[#040912] border border-white/15 text-xs font-mono text-cyan-200 truncate"
                >
                  {data.availableDates.map((d) => (
                    <option key={d} value={d}>
                      {d} (Recorded)
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        <DprExportActions
          dpr={data}
          filenamePrefix={`BFHL_${dprMode === 'SINGLE_DAY' ? `DPR_${data?.selectedDate || 'Daily'}` : 'Overall_DPR'}`}
          showPrint={true}
        />
      </div>

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-300">
          <Loader2 className="w-7 h-7 animate-spin text-[#00E599]" />
          <span className="text-xs font-mono">Generating BFHL DPR Summary...</span>
        </div>
      ) : error ? (
        <div className="p-5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : (
        data && (
          <>
            {/* Official DPR Header */}
            <section className="p-5 rounded-2xl bg-gradient-to-r from-[#071525] via-[#07101C] to-[#081A17] border border-cyan-500/30 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200 inline-flex items-center gap-1">
                    <FileText className="w-3 h-3" />
                    {data.mode === 'SINGLE_DAY'
                      ? 'DAILY PROGRESS REPORT (SINGLE DAY)'
                      : 'OVERALL / CUMULATIVE PROGRESS REPORT'}
                  </span>
                  <h3 className="text-lg sm:text-xl font-black text-white mt-1.5">
                    {data.project.name}
                  </h3>
                  <p className="text-xs text-slate-300">
                    {data.project.section} • {data.project.state} • Corridor Ch.{' '}
                    {formatChainagePlus(data.project.corridor.startChainageM)} to Ch.{' '}
                    {formatChainagePlus(data.project.corridor.endChainageM)} (
                    {data.project.corridor.totalLengthKm.toFixed(3)} km)
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="p-2.5 rounded-xl bg-[#040912]/80 border border-white/10">
                    <span className="text-[9px] font-sans uppercase text-slate-400 block">
                      {data.mode === 'SINGLE_DAY' ? 'Selected DPR Date' : 'Date Scope'}
                    </span>
                    <strong className="text-[#00E599]">
                      {data.mode === 'SINGLE_DAY'
                        ? data.selectedDate || 'N/A'
                        : `${appliedFilters.startDate || 'Start'} -> ${
                            appliedFilters.endDate || 'Latest'
                          }`}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#040912]/80 border border-white/10">
                    <span className="text-[9px] font-sans uppercase text-slate-400 block">
                      DPR Number
                    </span>
                    <strong className="text-slate-300">
                      {data.project.dprNumber || 'Not Configured'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Honest Data Limitation Disclosures (Section 11) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-white/10 text-[10px] font-mono text-slate-400">
                <span>GPS Alignment CSV Coverage: {data.project.gpsAlignmentRange}</span>
                <span>•</span>
                <span>Weather / Temperature / Manpower / Machinery / Lab QC: Not Configured in Schema</span>
              </div>
            </section>

            {/* Summary KPI Cards, Unit Segregation & Side Breakdown */}
            <DprSummaryCards dpr={data} />

            {/* Activity-wise DPR */}
            <DprActivityTable activities={data.activityDpr} mode={data.mode} />

            {/* Team Lead-wise DPR */}
            <DprTeamLeadTable teamLeads={data.teamLeadDpr} />

            {/* Detailed Work Register */}
            <DprDetailedWorkRegister
              records={data.detailedRegister}
              onSelectEntry={onSelectEntry}
            />

            {/* Section 7: Missing Proof and Exception Tracking */}
            <section className="rounded-2xl bg-[#070E18] border border-amber-500/30 overflow-hidden">
              <div className="px-4 py-3 bg-[#040912] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-300" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-amber-200">
                    Missing Proof &amp; Exception Tracking ({data.exceptions.length})
                  </h4>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  Records flagged for missing photos, pending/rejected GPS, incomplete QC, or QA recheck
                </span>
              </div>

              {data.exceptions.length === 0 ? (
                <div className="p-6 text-center text-xs font-mono text-[#00E599]">
                  Zero compliance or verification exceptions for the selected DPR scope.
                </div>
              ) : (
                <div className="divide-y divide-white/5">
                  {data.exceptions.map((ex, idx) => (
                    <div
                      key={`${ex.entryId}-${ex.exceptionType}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.02]"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                              ex.severity === 'HIGH'
                                ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                                : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                            }`}
                          >
                            {ex.exceptionType}
                          </span>
                          <span className="text-xs font-bold text-white">
                            {ex.activityShortName} ({ex.side} • {ex.lane})
                          </span>
                          <span className="text-[11px] font-mono text-cyan-200">
                            {ex.workDate} • Ch. {formatChainagePlus(ex.fromChainageM)} –{' '}
                            {formatChainagePlus(ex.toChainageM)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">
                          {ex.detail} — Team Lead: <strong>{ex.teamLeadName}</strong>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectEntry(ex.entryId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-[11px] font-bold text-cyan-200 bfhl-no-print"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect Record
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
};
