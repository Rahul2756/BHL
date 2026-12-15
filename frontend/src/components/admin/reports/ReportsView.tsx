import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  OverallReportResponse,
  SingleDayReportResponse,
  WorkPhoto,
} from '../../../types/bfhl';
import { PhotoLightboxModal } from '../../field/PhotoLightboxModal';
import { SingleDayReportPreview } from './SingleDayReportPreview';
import { OverallReportPreview } from './OverallReportPreview';
import {
  exportOverallExcel,
  exportOverallProjectPdf,
  exportSingleDayExcel,
  exportSingleDayPdf,
} from './reportExporters';
import {
  AlertTriangle,
  Calendar,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';

interface GlobalFilterProps {
  startDate?: string;
  endDate?: string;
  activityType?: string;
  activityId?: string;
  side?: string;
}

interface ReportsViewProps {
  appliedFilters: GlobalFilterProps;
  refreshNonce: number;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  appliedFilters,
  refreshNonce,
}) => {
  const { apiFetch } = useAuth();

  const [mode, setMode] = useState<'SINGLE_DAY' | 'OVERALL'>('SINGLE_DAY');

  // Single Day Filters
  const [workDate, setWorkDate] = useState('');
  const [singleActivityId, setSingleActivityId] = useState('ALL');
  const [singleSide, setSingleSide] = useState('ALL');
  const [singleLane, setSingleLane] = useState('ALL');
  const [selectedEntryIndex, setSelectedEntryIndex] = useState(0);

  // Overall Filters
  const [ovStartDate, setOvStartDate] = useState('');
  const [ovEndDate, setOvEndDate] = useState('');
  const [ovActivityId, setOvActivityId] = useState('ALL');
  const [ovSide, setOvSide] = useState('ALL');
  const [ovLane, setOvLane] = useState('ALL');

  const [singleReport, setSingleReport] = useState<SingleDayReportResponse | null>(null);
  const [overallReport, setOverallReport] = useState<OverallReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewVisible, setPreviewVisible] = useState(true);

  const [lightboxState, setLightboxState] = useState<{
    isOpen: boolean;
    entryId: string;
    photos: WorkPhoto[];
    initialIndex: number;
  }>({ isOpen: false, entryId: '', photos: [], initialIndex: 0 });

  const fetchSingleDay = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (workDate) params.set('workDate', workDate);
      const effAct =
        singleActivityId !== 'ALL' ? singleActivityId : appliedFilters.activityId;
      if (effAct && effAct !== 'ALL') params.set('activityId', effAct);
      else if (appliedFilters.activityType && appliedFilters.activityType !== 'ALL') {
        params.set('activityType', appliedFilters.activityType);
      }

      const effSide = singleSide !== 'ALL' ? singleSide : appliedFilters.side;
      if (effSide && effSide !== 'ALL' && effSide !== 'BOTH') {
        params.set('side', effSide);
      }
      if (singleLane !== 'ALL') params.set('lane', singleLane);

      const res = await apiFetch(`/api/admin/reports/single-day?${params.toString()}`);
      const payload: SingleDayReportResponse | null = res?.data || null;
      setSingleReport(payload);
      setSelectedEntryIndex(0);
      if (!workDate && payload?.selectedDate) {
        setWorkDate(payload.selectedDate);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to generate Single Day Report.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, workDate, singleActivityId, singleSide, singleLane, appliedFilters, refreshNonce]);

  const fetchOverall = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      const sDate = ovStartDate || appliedFilters.startDate;
      const eDate = ovEndDate || appliedFilters.endDate;
      if (sDate) params.set('startDate', sDate);
      if (eDate) params.set('endDate', eDate);

      const effAct = ovActivityId !== 'ALL' ? ovActivityId : appliedFilters.activityId;
      if (effAct && effAct !== 'ALL') params.set('activityId', effAct);
      else if (appliedFilters.activityType && appliedFilters.activityType !== 'ALL') {
        params.set('activityType', appliedFilters.activityType);
      }

      const effSide = ovSide !== 'ALL' ? ovSide : appliedFilters.side;
      if (effSide && effSide !== 'ALL' && effSide !== 'BOTH') {
        params.set('side', effSide);
      }
      if (ovLane !== 'ALL') params.set('lane', ovLane);

      const res = await apiFetch(`/api/admin/reports/overall?${params.toString()}`);
      setOverallReport(res?.data || null);
    } catch (err: any) {
      setError(err?.message || 'Failed to generate Overall Project Report.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, ovStartDate, ovEndDate, ovActivityId, ovSide, ovLane, appliedFilters, refreshNonce]);

  useEffect(() => {
    if (mode === 'SINGLE_DAY') {
      fetchSingleDay();
    } else {
      fetchOverall();
    }
  }, [mode, fetchSingleDay, fetchOverall]);

  const clearSingleFilters = () => {
    setSingleActivityId('ALL');
    setSingleSide('ALL');
    setSingleLane('ALL');
    if (singleReport?.availableDates?.[0]) {
      setWorkDate(singleReport.availableDates[0]);
    }
  };

  const clearOverallFilters = () => {
    setOvStartDate('');
    setOvEndDate('');
    setOvActivityId('ALL');
    setOvSide('ALL');
    setOvLane('ALL');
  };

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    try {
      if (mode === 'SINGLE_DAY' && singleReport) {
        await exportSingleDayPdf(singleReport, apiFetch);
      } else if (mode === 'OVERALL' && overallReport) {
        await exportOverallProjectPdf(overallReport, apiFetch);
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    if (mode === 'SINGLE_DAY' && singleReport) {
      exportSingleDayExcel(singleReport);
    } else if (mode === 'OVERALL' && overallReport) {
      exportOverallExcel(overallReport);
    }
  };

  const activeActivities =
    mode === 'SINGLE_DAY'
      ? singleReport?.activitiesFilterOptions || []
      : overallReport?.activitiesFilterOptions || [];
  const laneOptions =
    mode === 'SINGLE_DAY'
      ? singleReport?.project?.laneOptions || []
      : overallReport?.project?.laneOptions || [];

  return (
    <div className="space-y-5 bfhl-print-surface">
      {/* Reports Module Banner & Mode Switch */}
      <section className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#071525] via-[#07101C] to-[#081A17] border border-cyan-500/30 space-y-4 bfhl-no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-300">
                /// 06/06
              </span>
              <h2 className="text-base sm:text-lg font-black text-white">
                MODULE 06 • Official Engineering Reports &amp; A4 PDF Generator
              </h2>
            </div>
            <p className="text-xs text-slate-300">
              Generate A4 Single Day Work Completion Reports (with GIS map &amp; dynamic QC checklists) and 6-page Overall Project Reports using live BFHL MongoDB records.
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[#040912] border border-white/10 gap-1">
            <button
              type="button"
              onClick={() => setMode('SINGLE_DAY')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                mode === 'SINGLE_DAY'
                  ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Single Day Report
            </button>
            <button
              type="button"
              onClick={() => setMode('OVERALL')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                mode === 'OVERALL'
                  ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Overall Project Report
            </button>
          </div>
        </div>

        {/* Mode-specific Filters */}
        <div className="p-3.5 rounded-xl bg-[#040912] border border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Filter className="w-3.5 h-3.5 text-cyan-300" />
              {mode === 'SINGLE_DAY' ? 'Single Day Report Filters' : 'Overall Project Report Filters'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={mode === 'SINGLE_DAY' ? clearSingleFilters : clearOverallFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Clear Filters
              </button>
              <button
                type="button"
                onClick={mode === 'SINGLE_DAY' ? fetchSingleDay : fetchOverall}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin text-[#00E599]' : ''}`} />{' '}
                Refresh
              </button>
            </div>
          </div>

          {mode === 'SINGLE_DAY' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                aria-label="Single Day Report Work Date"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs font-mono text-white"
              />
              {singleReport && singleReport.availableDates.length > 0 && (
                <select
                  value={workDate || singleReport.selectedDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  aria-label="Quick Select Recorded Work Date"
                  className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs font-mono text-cyan-200"
                >
                  {singleReport.availableDates.map((d) => (
                    <option key={d} value={d}>
                      {d} (Recorded)
                    </option>
                  ))}
                </select>
              )}
              <select
                value={singleActivityId}
                onChange={(e) => setSingleActivityId(e.target.value)}
                aria-label="Single Day Report Activity"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs text-white"
              >
                <option value="ALL">All Activities</option>
                {activeActivities.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.boqSNo}. {a.shortName}
                  </option>
                ))}
              </select>
              <select
                value={singleSide}
                onChange={(e) => setSingleSide(e.target.value)}
                aria-label="Single Day Report Side"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs text-white"
              >
                <option value="ALL">Side: Global/All</option>
                <option value="LHS">LHS</option>
                <option value="RHS">RHS</option>
              </select>
              <select
                value={singleLane}
                onChange={(e) => setSingleLane(e.target.value)}
                aria-label="Single Day Report Lane"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs text-white"
              >
                <option value="ALL">All Lanes</option>
                {laneOptions.map((ln) => (
                  <option key={ln} value={ln}>
                    {ln}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="date"
                value={ovStartDate}
                onChange={(e) => setOvStartDate(e.target.value)}
                aria-label="Overall Report Start Date"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs font-mono text-white"
              />
              <input
                type="date"
                value={ovEndDate}
                onChange={(e) => setOvEndDate(e.target.value)}
                aria-label="Overall Report End Date"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs font-mono text-white"
              />
              <select
                value={ovActivityId}
                onChange={(e) => setOvActivityId(e.target.value)}
                aria-label="Overall Report Activity"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs text-white"
              >
                <option value="ALL">All Activities</option>
                {activeActivities.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.boqSNo}. {a.shortName}
                  </option>
                ))}
              </select>
              <select
                value={ovSide}
                onChange={(e) => setOvSide(e.target.value)}
                aria-label="Overall Report Side"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs text-white"
              >
                <option value="ALL">Side: Global/All</option>
                <option value="LHS">LHS</option>
                <option value="RHS">RHS</option>
              </select>
              <select
                value={ovLane}
                onChange={(e) => setOvLane(e.target.value)}
                aria-label="Overall Report Lane"
                className="px-3 py-2 rounded-xl bg-[#070E18] border border-white/15 text-xs text-white"
              >
                <option value="ALL">All Lanes</option>
                {laneOptions.map((ln) => (
                  <option key={ln} value={ln}>
                    {ln}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Export Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="text-[11px] font-mono text-slate-400">
              {mode === 'SINGLE_DAY' && singleReport
                ? `Selected Date: ${singleReport.selectedDate} • ${singleReport.entries.length} Entry(s)`
                : overallReport
                ? `Overall Scope: ${overallReport.executiveSummary.totalEntries} Entries • ${overallReport.executiveSummary.operationalDaysCount} Operational Days`
                : 'Loading summary...'}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewVisible((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-bold text-cyan-200 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{mode === 'SINGLE_DAY' ? 'Preview Report' : 'Preview Overall Report'}</span>
              </button>

              <button
                type="button"
                disabled={loading || exportingPdf}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00E599] hover:bg-[#00F5A3] text-black text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{mode === 'SINGLE_DAY' ? 'Download PDF' : 'Download Overall PDF'}</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleDownloadExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-bold text-[#00E599] cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{mode === 'SINGLE_DAY' ? 'Download Excel' : 'Download Overall Excel'}</span>
              </button>

              {mode === 'SINGLE_DAY' && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Body Preview */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-300">
          <Loader2 className="w-7 h-7 animate-spin text-[#00E599]" />
          <span className="text-xs font-mono">Preparing official A4 engineering report...</span>
        </div>
      ) : error ? (
        <div className="p-5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : !previewVisible ? (
        <div className="p-8 rounded-2xl bg-[#070E18] border border-white/10 text-center text-xs text-slate-400">
          A4 Report Preview hidden. Click &quot;{mode === 'SINGLE_DAY' ? 'Preview Report' : 'Preview Overall Report'}&quot; to display pages.
        </div>
      ) : mode === 'SINGLE_DAY' && singleReport ? (
        <SingleDayReportPreview
          report={singleReport}
          selectedEntryIndex={selectedEntryIndex}
          onSelectEntryIndex={setSelectedEntryIndex}
          onOpenLightbox={(entryId, photos, initialIndex) =>
            setLightboxState({ isOpen: true, entryId, photos, initialIndex })
          }
        />
      ) : (
        overallReport && (
          <OverallReportPreview
            report={overallReport}
            onOpenLightbox={(entryId, photos, initialIndex) =>
              setLightboxState({ isOpen: true, entryId, photos, initialIndex })
            }
          />
        )
      )}

      <PhotoLightboxModal
        isOpen={lightboxState.isOpen}
        onClose={() => setLightboxState((prev) => ({ ...prev, isOpen: false }))}
        entryId={lightboxState.entryId}
        photos={lightboxState.photos}
        initialIndex={lightboxState.initialIndex}
      />
    </div>
  );
};
