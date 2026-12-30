import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  ActivityTypeCategory,
  BfhlActivity,
  BfhlProject,
  ExecutiveSummaryData,
  WorkPhoto,
} from '../../types/bfhl';
import {
  formatChainagePlus,
  formatInr,
  getTodayIstDate,
} from '../../utils/formatters';
import { ScheduleMilestoneCard } from './ScheduleMilestoneCard';
import { BoqBaselineSection } from './BoqBaselineSection';
import { DailyTimelineScrubber } from './DailyTimelineScrubber';
import { StretchLocationsPanel } from './StretchLocationsPanel';
import { DailyTargetActualPanel } from './DailyTargetActualPanel';
import { VerifiedSubmissionsProofPanel } from './VerifiedSubmissionsProofPanel';
import { ExecutiveCharts } from './ExecutiveCharts';
import { TeamLeadPerformanceTable } from './TeamLeadPerformanceTable';
import { DailyAnalyticsView } from './dailyAnalytics/DailyAnalyticsView';
import { SpatialStripMapView } from './spatial/SpatialStripMapView';
import { ChainageLogsDprView } from './chainageLogsDpr/ChainageLogsDprView';
import { FieldSubmissionsView } from './fieldSubmissions/FieldSubmissionsView';
import { ReportsView } from './reports/ReportsView';
import { BillingModuleView } from './billing/BillingModuleView';
import { AdminRfiManagementView } from './rfi/AdminRfiManagementView';
import { ExcelDprImportModal } from './ExcelDprImportModal';
import { PhotoLightboxModal } from '../field/PhotoLightboxModal';
import {
  AlertCircle,
  BarChart2,
  Calendar,
  Camera,
  FileSpreadsheet,
  FileText,
  Filter,
  Home,
  IndianRupee,
  Loader2,
  LogOut,
  Map as MapIcon,
  Menu,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldCheck,
  SlidersHorizontal,
  UploadCloud,
  X,
} from 'lucide-react';

interface AdminExecutiveDashboardProps {
  project: BfhlProject | null;
  activities: BfhlActivity[];
  businessDate: string;
}

type DatePreset = 'ALL' | 'TODAY' | 'LAST_7_DAYS' | 'CUSTOM';

interface FilterState {
  startDate: string;
  endDate: string;
  activityType: 'ALL' | ActivityTypeCategory;
  activityId: string;
  side: string;
  teamLeadId: string;
}

const DEFAULT_FILTERS: FilterState = {
  startDate: '',
  endDate: '',
  activityType: 'ALL',
  activityId: 'ALL',
  side: 'ALL',
  teamLeadId: 'ALL',
};

function shiftIstDateDays(baseDateStr: string, deltaDays: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export const AdminExecutiveDashboard: React.FC<AdminExecutiveDashboardProps> = ({
  project,
  activities,
  businessDate,
}) => {
  const { user, logout, apiFetch } = useAuth();
  const todayIst = businessDate || getTodayIstDate();

  const [activeModule, setActiveModule] = useState<
    | 'EXECUTIVE_SUMMARY'
    | 'DAILY_ANALYTICS'
    | 'SPATIAL_STRIP_MAP'
    | 'CHAINAGE_LOGS_DPR'
    | 'FIELD_SUBMISSIONS_PHOTOS'
    | 'REPORTS'
    | 'BILLING'
    | 'RFI_MANAGEMENT'
  >('EXECUTIVE_SUMMARY');
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [isDprImportOpen, setIsDprImportOpen] = useState<boolean>(false);
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [draftFilters, setDraftFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [committedFilters, setCommittedFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [scrubberDate, setScrubberDate] = useState<string | 'ALL'>('ALL');

  const [summary, setSummary] = useState<ExecutiveSummaryData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [lightboxState, setLightboxState] = useState<{
    isOpen: boolean;
    entryId: string;
    photos: WorkPhoto[];
    initialIndex: number;
  }>({ isOpen: false, entryId: '', photos: [], initialIndex: 0 });

  const fetchExecutiveSummary = useCallback(
    async (f: FilterState = committedFilters) => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams();
        if (f.startDate) params.set('startDate', f.startDate);
        if (f.endDate) params.set('endDate', f.endDate);
        if (f.activityType !== 'ALL') params.set('activityType', f.activityType);
        if (f.activityId !== 'ALL') params.set('activityId', f.activityId);
        if (f.side !== 'ALL') params.set('side', f.side);
        if (f.teamLeadId !== 'ALL') params.set('teamLeadId', f.teamLeadId);

        const qs = params.toString();
        const res = await apiFetch(`/api/admin/executive-summary${qs ? `?${qs}` : ''}`);
        setSummary(res?.data || null);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to load BFHL Executive Summary.');
      } finally {
        setIsLoading(false);
      }
    },
    [apiFetch, committedFilters]
  );

  useEffect(() => {
    fetchExecutiveSummary(committedFilters);
  }, [fetchExecutiveSummary, committedFilters]);

  // Reset scrubber selection if selected date no longer exists in refreshed dailyTrend
  useEffect(() => {
    if (scrubberDate !== 'ALL' && summary?.dailyTrend) {
      const stillPresent = summary.dailyTrend.some((d) => d.workDate === scrubberDate);
      if (!stillPresent) setScrubberDate('ALL');
    }
  }, [summary, scrubberDate]);

  const applyFilterPatchImmediate = (patch: Partial<FilterState>) => {
    const next = { ...draftFilters, ...patch };
    setDraftFilters(next);
    setCommittedFilters(next);
  };

  const handleApplyFilters = () => {
    setCommittedFilters({ ...draftFilters });
  };

  const handleDatePreset = (preset: 'TODAY' | 'LAST_7_DAYS' | 'ALL') => {
    setDatePreset(preset);
    if (preset === 'ALL') {
      applyFilterPatchImmediate({ startDate: '', endDate: '' });
    } else if (preset === 'TODAY') {
      applyFilterPatchImmediate({ startDate: todayIst, endDate: todayIst });
    } else {
      applyFilterPatchImmediate({
        startDate: shiftIstDateDays(todayIst, -6),
        endDate: todayIst,
      });
    }
  };

  const handleResetFilters = () => {
    setDatePreset('ALL');
    setDraftFilters(DEFAULT_FILTERS);
    setCommittedFilters(DEFAULT_FILTERS);
    setScrubberDate('ALL');
  };

  const cascadedActivities = useMemo(() => {
    const src =
      activities.length > 0
        ? activities
        : (summary?.activitiesProgress || []).map((a) => ({
            _id: a.activityId,
            boqSNo: a.boqSNo,
            shortName: a.shortName,
            activityType: a.activityType,
            unit: a.unit,
          }));
    if (draftFilters.activityType === 'ALL') return src;
    return src.filter((a) => a.activityType === draftFilters.activityType);
  }, [activities, summary, draftFilters.activityType]);

  const handleActivityTypeChange = (nextType: 'ALL' | ActivityTypeCategory) => {
    let nextActId = draftFilters.activityId;
    if (nextType !== 'ALL' && nextActId !== 'ALL') {
      const sel = activities.find((a) => a._id === nextActId);
      if (sel && sel.activityType !== nextType) nextActId = 'ALL';
    }
    applyFilterPatchImmediate({ activityType: nextType, activityId: nextActId });
  };

  const hasActiveFilters =
    Boolean(committedFilters.startDate || committedFilters.endDate) ||
    committedFilters.activityType !== 'ALL' ||
    committedFilters.activityId !== 'ALL' ||
    committedFilters.side !== 'ALL' ||
    committedFilters.teamLeadId !== 'ALL';

  const projMeta = summary?.project || project;
  const startKm = formatChainagePlus(projMeta?.corridor.startChainageM ?? 191700);
  const endKm = formatChainagePlus(projMeta?.corridor.endChainageM ?? 292300);
  const corridorKm = projMeta?.corridor.totalLengthKm ?? 100.6;
  const scheduleMeta = summary?.project?.schedule;

  // Submissions & Stretches filtered by selected Timeline Scrubber date
  const scrubberFilteredEntries = useMemo(() => {
    const base = summary?.workEntries || [];
    if (scrubberDate === 'ALL') return base;
    return base.filter((e) => e.workDate === scrubberDate);
  }, [summary, scrubberDate]);

  const activeRangeText =
    committedFilters.startDate || committedFilters.endDate
      ? `${committedFilters.startDate || 'Start'} → ${committedFilters.endDate || 'Latest'}`
      : summary && summary.dailyTrend.length > 0
      ? `${summary.dailyTrend[0].workDate} → ${
          summary.dailyTrend[summary.dailyTrend.length - 1].workDate
        }`
      : 'All Recorded Dates';

  return (
    <div className="min-h-screen bg-[#030712] text-slate-100 flex flex-col">
      {/* =====================================================================
          HERO HEADER BANNER (Matching Reference Screenshot 5)
          ===================================================================== */}
      <header className="relative border-b border-white/10 bg-gradient-to-r from-[#040811] via-[#06111B] to-[#081A20] overflow-hidden bfhl-no-print">
        {/* Stylized Highway Vignette Accent on Right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-20 bg-[radial-gradient(ellipse_at_top_right,_rgba(0,229,153,0.35),_transparent_70%)]"
        />

        <div className="relative max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-4 space-y-3 sm:space-y-3.5">
          {/* Row 1: Logo + Project Heading + Highway Corridor Metrics + Mobile Hamburger */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-[#00E599]/25 to-emerald-950 border border-[#00E599]/40 flex flex-col items-center justify-center shrink-0 shadow-lg shadow-[#00E599]/10">
                <span className="font-black text-xs sm:text-sm tracking-wider text-[#00E599] leading-none">
                  BFHL
                </span>
                <span className="text-[8px] font-mono text-emerald-200/80 mt-0.5">NH-12</span>
              </div>
              <div className="min-w-0">
                <div className="text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-[0.14em] sm:tracking-[0.2em] text-slate-400 truncate">
                  MAJOR MAINTENANCE • {projMeta?.projectCode || 'BFHL-NH12'}
                </div>
                <h1 className="text-sm sm:text-xl font-black tracking-tight text-white truncate">
                  {projMeta?.section || 'Baharampore–Farakka Section – NH-12'} (KM {startKm} TO KM{' '}
                  {endKm})
                </h1>
              </div>
            </div>

            {/* Mobile Header Controls (Menu) */}
            <div className="flex md:hidden items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                aria-label={mobileNavOpen ? 'Close Admin Navigation' : 'Open Admin Navigation'}
                aria-expanded={mobileNavOpen}
                className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 cursor-pointer"
              >
                {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>

            <div className="hidden md:flex flex-wrap items-center gap-5 shrink-0">
              <div className="flex items-center gap-2.5">
                <Route className="w-5 h-5 text-[#00E599]" />
                <div>
                  <span className="text-[10px] text-slate-400 block">Corridor Length</span>
                  <span className="text-base font-black font-mono text-white">
                    {corridorKm.toFixed(3)} km
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <Calendar className="w-5 h-5 text-cyan-400" />
                <div>
                  <span className="text-[10px] text-slate-400 block">Planned Completion</span>
                  <span className="text-sm font-bold font-mono text-white">
                    {scheduleMeta?.isConfigured && scheduleMeta.targetCompletionDate
                      ? scheduleMeta.targetCompletionDate
                      : 'Not Configured'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Row 2 (Desktop): Data Source Status Pills + Admin Profile + Sign Out */}
          <div className="hidden md:flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/10 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-300">
                DB: <strong className="text-white">bfhl_field_portal</strong>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-300">
                BOQ Master: <strong className="text-white">UpdatedBOQ01..xlsx (24 Items)</strong>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#00E599] font-bold">
                • Active
              </span>
              <button
                type="button"
                onClick={() => setIsDprImportOpen(true)}
                title="Upload & Import DPR Excel Workbook"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-bold text-[11px] cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5 text-cyan-300" />
                <span>Upload DPR Excel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (
                    activeModule === 'DAILY_ANALYTICS' ||
                    activeModule === 'SPATIAL_STRIP_MAP' ||
                    activeModule === 'CHAINAGE_LOGS_DPR' ||
                    activeModule === 'FIELD_SUBMISSIONS_PHOTOS' ||
                    activeModule === 'REPORTS' ||
                    activeModule === 'BILLING'
                  ) {
                    setRefreshNonce((n) => n + 1);
                  } else {
                    fetchExecutiveSummary(committedFilters);
                  }
                }}
                disabled={isLoading}
                title="Refresh Dashboard"
                className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#00E599]' : ''}`}
                />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-white/5 border border-white/10">
                <ShieldCheck className="w-4 h-4 text-cyan-300" />
                <div className="leading-tight">
                  <div className="font-bold text-white text-xs">
                    {user?.fullName || user?.username}
                  </div>
                  <div className="text-[9px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                    ADMIN
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={logout}
                title="Sign Out of Portal"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-bold cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>

          {/* Mobile Drawer Menu (< md) */}
          {mobileNavOpen && (
            <div className="md:hidden pt-3 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/5 border border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold text-white text-xs truncate">
                      {user?.fullName || user?.username}
                    </div>
                    <div className="text-[10px] font-mono text-cyan-300 uppercase">
                      ADMIN • {corridorKm.toFixed(3)} km
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    { key: 'EXECUTIVE_SUMMARY', label: '01 • Executive Summary', icon: Home },
                    { key: 'DAILY_ANALYTICS', label: '02 • Daily Analytics', icon: BarChart2 },
                    { key: 'SPATIAL_STRIP_MAP', label: '03 • Spatial / Strip Map', icon: MapIcon },
                    { key: 'CHAINAGE_LOGS_DPR', label: '04 • Chainage Logs & DPR', icon: FileSpreadsheet },
                    { key: 'FIELD_SUBMISSIONS_PHOTOS', label: '05 • Field Submissions & Photos', icon: Camera },
                    { key: 'REPORTS', label: '06 • Reports', icon: FileText },
                    { key: 'BILLING', label: '07 • Billing', icon: IndianRupee },
                    { key: 'RFI_MANAGEMENT', label: '08 • RFI Management', icon: FileText },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeModule === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setActiveModule(tab.key);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-left transition cursor-pointer ${
                        active
                          ? 'bg-emerald-500/15 border border-[#00E599]/50 text-[#00E599]'
                          : 'bg-[#070F1C] border border-white/10 text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setIsDprImportOpen(true);
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-bold text-xs cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4 text-cyan-300" />
                  <span>Upload DPR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeModule === 'EXECUTIVE_SUMMARY') {
                      fetchExecutiveSummary(committedFilters);
                    } else {
                      setRefreshNonce((n) => n + 1);
                    }
                    setMobileNavOpen(false);
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-slate-200 font-bold text-xs cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#00E599]' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>
          )}

          {/* Row 3 (Desktop): Module Navigation Bar */}
          <nav className="hidden md:flex flex-wrap items-center gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveModule('EXECUTIVE_SUMMARY')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                activeModule === 'EXECUTIVE_SUMMARY'
                  ? 'bg-emerald-500/15 border border-[#00E599]/50 text-[#00E599] shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              <span>Executive Summary</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('DAILY_ANALYTICS')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                activeModule === 'DAILY_ANALYTICS'
                  ? 'bg-emerald-500/15 border border-[#00E599]/50 text-[#00E599] shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>Daily Analytics</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('SPATIAL_STRIP_MAP')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                activeModule === 'SPATIAL_STRIP_MAP'
                  ? 'bg-emerald-500/15 border border-[#00E599]/50 text-[#00E599] shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Spatial / Strip Map</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('CHAINAGE_LOGS_DPR')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                activeModule === 'CHAINAGE_LOGS_DPR'
                  ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Chainage Logs &amp; DPR</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('FIELD_SUBMISSIONS_PHOTOS')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                activeModule === 'FIELD_SUBMISSIONS_PHOTOS'
                  ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Field Submissions &amp; Photos</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('REPORTS')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                activeModule === 'REPORTS'
                  ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Reports</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('BILLING')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                activeModule === 'BILLING'
                  ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <IndianRupee className="w-3.5 h-3.5" />
              <span>Billing</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('RFI_MANAGEMENT')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                activeModule === 'RFI_MANAGEMENT'
                  ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>RFI Management</span>
            </button>
          </nav>
        </div>
      </header>

      {/* =====================================================================
          MAIN WORKSPACE
          ===================================================================== */}
      <main className="flex-1 max-w-7xl w-full min-w-0 mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-5 pb-24 md:pb-6 space-y-4 sm:space-y-5">
        {/* Global Filter Bar matching Reference Screenshot 5 (hidden on RFI Management which has its own dedicated RFI filter & search bar) */}
        {activeModule !== 'RFI_MANAGEMENT' && (
        <section className="p-3 sm:p-4 rounded-2xl bg-[#060D17] border border-white/10 shadow-lg space-y-3 bfhl-no-print">
          <div className="flex sm:hidden items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-xl bg-[#0A1320] border border-white/15 text-xs font-bold text-white cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#00E599]" />
              <span>{mobileFiltersOpen ? 'Hide Filters' : 'Filters'}</span>
              {hasActiveFilters && (
                <span className="px-1.5 py-0.5 rounded bg-[#00E599]/20 text-[#00E599] text-[10px] font-mono">
                  Active
                </span>
              )}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] rounded-xl bg-white/5 border border-white/15 text-amber-300 text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className={`${mobileFiltersOpen ? 'flex' : 'hidden sm:flex'} flex-wrap items-end gap-3`}>
            {/* Side Toggle Pill Group: LHS | RHS | Both */}
            <div className="w-full sm:w-auto">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block mb-1">
                Side
              </span>
              <div className="inline-flex items-center p-1 rounded-xl bg-[#0A1320] border border-white/10 text-xs font-bold max-w-full">
                {(
                  [
                    { key: 'LHS', label: 'LHS' },
                    { key: 'RHS', label: 'RHS' },
                    { key: 'ALL', label: 'Both' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => applyFilterPatchImmediate({ side: s.key })}
                    className={`px-3 py-1.5 sm:py-1 rounded-lg transition-colors cursor-pointer ${
                      draftFilters.side === s.key
                        ? 'bg-[#00E599] text-black'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Activity Type */}
            <div className="w-full sm:w-auto sm:min-w-[140px]">
              <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                Activity Type
              </label>
              <select
                aria-label="Filter by Activity Type"
                value={draftFilters.activityType}
                onChange={(e) =>
                  handleActivityTypeChange(e.target.value as 'ALL' | ActivityTypeCategory)
                }
                className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#0A1320] border border-white/15 text-xs text-white focus:outline-none focus:border-[#00E599]"
              >
                <option value="ALL">All Types ({activities.length || 24})</option>
                <option value="Main">
                  Main ({activities.filter((a) => a.activityType === 'Main').length || 16})
                </option>
                <option value="Miscellaneous">
                  Miscellaneous (
                  {activities.filter((a) => a.activityType === 'Miscellaneous').length || 8})
                </option>
              </select>
            </div>

            {/* Activity Name */}
            <div className="w-full sm:w-auto sm:min-w-[190px] sm:flex-1 min-w-0">
              <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                Activity
              </label>
              <select
                aria-label="Filter by Activity Name"
                value={draftFilters.activityId}
                onChange={(e) => applyFilterPatchImmediate({ activityId: e.target.value })}
                className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#0A1320] border border-white/15 text-xs text-white focus:outline-none focus:border-[#00E599]"
              >
                <option value="ALL">All Activities ({cascadedActivities.length})</option>
                {cascadedActivities.map((a) => (
                  <option key={a._id} value={a._id}>
                    #{a.boqSNo} • {a.shortName} ({a.unit})
                  </option>
                ))}
              </select>
            </div>

            {/* Date Range + Quick Presets */}
            <div className="w-full sm:w-auto flex flex-wrap items-end gap-2 min-w-0">
              <div className="w-full sm:w-auto min-w-0">
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Date Range
                  </span>
                  <div className="flex items-center gap-1 text-[10px] font-mono">
                    {(
                      [
                        { key: 'TODAY', label: 'Today' },
                        { key: 'LAST_7_DAYS', label: '7d' },
                        { key: 'ALL', label: 'All' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => handleDatePreset(p.key)}
                        className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                          datePreset === p.key
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-[#00E599] font-bold'
                            : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 bg-[#0A1320] border border-white/15 rounded-xl px-2.5 py-1.5 sm:py-1 w-full sm:w-auto min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-none">
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">FROM</span>
                    <input
                      type="date"
                      aria-label="Filter From Date"
                      value={draftFilters.startDate}
                      onChange={(e) => {
                        setDatePreset('CUSTOM');
                        setDraftFilters((prev) => ({ ...prev, startDate: e.target.value }));
                      }}
                      className="min-w-0 w-full sm:w-auto bg-transparent text-xs font-mono text-white focus:outline-none"
                    />
                  </div>
                  <span className="hidden sm:inline text-slate-500">→</span>
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-none">
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">TO</span>
                    <input
                      type="date"
                      aria-label="Filter To Date"
                      value={draftFilters.endDate}
                      onChange={(e) => {
                        setDatePreset('CUSTOM');
                        setDraftFilters((prev) => ({ ...prev, endDate: e.target.value }));
                      }}
                      className="min-w-0 w-full sm:w-auto bg-transparent text-xs font-mono text-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Team Lead */}
            <div className="w-full sm:w-auto sm:min-w-[170px] min-w-0">
              <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                Team Lead
              </label>
              <select
                aria-label="Filter by Team Lead"
                value={draftFilters.teamLeadId}
                onChange={(e) => applyFilterPatchImmediate({ teamLeadId: e.target.value })}
                className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#0A1320] border border-white/15 text-xs text-white focus:outline-none focus:border-[#00E599]"
              >
                <option value="ALL">All Team Leads</option>
                {(summary?.teamLeadsFilterOptions || []).map((tl) => (
                  <option key={tl._id} value={tl._id}>
                    {tl.fullName} (@{tl.username})
                  </option>
                ))}
              </select>
            </div>

            {/* Apply & Reset Buttons */}
            <div className="w-full sm:w-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleApplyFilters}
                className="flex-1 sm:flex-none min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] hover:from-[#00F5A3] hover:to-[#00C583] text-black font-extrabold text-xs shadow-lg shadow-[#00E599]/20 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Apply Filters</span>
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-amber-300 text-xs font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </section>
        )}

        {activeModule === 'RFI_MANAGEMENT' ? (
          <AdminRfiManagementView
            activities={activities}
            refreshNonce={refreshNonce}
          />
        ) : activeModule === 'BILLING' ? (
          <BillingModuleView
            appliedFilters={committedFilters}
            refreshNonce={refreshNonce}
          />
        ) : activeModule === 'REPORTS' ? (
          <ReportsView
            appliedFilters={committedFilters}
            refreshNonce={refreshNonce}
          />
        ) : activeModule === 'FIELD_SUBMISSIONS_PHOTOS' ? (
          <FieldSubmissionsView
            appliedFilters={committedFilters}
            refreshNonce={refreshNonce}
          />
        ) : activeModule === 'CHAINAGE_LOGS_DPR' ? (
          <ChainageLogsDprView
            appliedFilters={committedFilters}
            refreshNonce={refreshNonce}
          />
        ) : activeModule === 'SPATIAL_STRIP_MAP' ? (
          <SpatialStripMapView
            appliedFilters={committedFilters}
            refreshNonce={refreshNonce}
            onSideQuickChange={(nextSide) => applyFilterPatchImmediate({ side: nextSide })}
            onFiltersPatch={(patch) => applyFilterPatchImmediate(patch)}
            onResetFilters={handleResetFilters}
          />
        ) : activeModule === 'DAILY_ANALYTICS' ? (
          <DailyAnalyticsView
            appliedFilters={committedFilters}
            refreshNonce={refreshNonce}
            onActivityTypeQuickChange={handleActivityTypeChange}
          />
        ) : (
          <>
            {/* ===================================================================
                MODULE 01 HEADER & PROJECT METADATA (Matching Screenshot 4)
                =================================================================== */}
        <section className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <span className="px-3 py-1 rounded-full bg-[#0A1422] border border-cyan-500/35 font-mono text-xs font-bold text-cyan-300">
              /// 01/04
            </span>
            <span className="px-2.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 font-mono text-[10px] font-bold text-cyan-300 uppercase">
              MODULE 01
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white leading-tight">
                Executive Summary &amp; Baseline Milestone Control
              </h2>
              <p className="text-xs text-slate-400">
                {projMeta?.name || 'BFHL Highway Maintenance Project'} •{' '}
                {projMeta?.section || 'Baharampore–Farakka Section – NH-12'} •{' '}
                {projMeta?.state || 'West Bengal'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-slate-200">
              Corridor: Ch. {startKm} to Ch. {endKm} ({corridorKm.toFixed(3)} km)
            </span>
            <span className="px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
              Planned Completion:{' '}
              {scheduleMeta?.isConfigured && scheduleMeta.targetCompletionDate
                ? scheduleMeta.targetCompletionDate
                : 'Not Configured'}
            </span>
            <span className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
              Range: {activeRangeText}
            </span>
            <span className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[#00E599]">
              Side: {committedFilters.side === 'ALL' ? 'Both (LHS & RHS)' : committedFilters.side}
            </span>
            {committedFilters.activityType !== 'ALL' && (
              <span className="px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300">
                Type: {committedFilters.activityType}
              </span>
            )}
          </div>
        </section>

        {/* Error Alert */}
        {errorMsg && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchExecutiveSummary(committedFilters)}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-white font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading State */}
        {isLoading && !summary ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-[#00E599]" />
            <span className="text-sm font-mono">
              Loading BFHL Executive Summary &amp; Milestone Control...
            </span>
          </div>
        ) : summary ? (
          <>
            {/* Section 4: Schedule Milestone Variance */}
            <ScheduleMilestoneCard schedule={summary.project.schedule} />

            {/* Section 5: Total Project Scope & BOQ Baseline (KPIs + 24 Activity Cards + Table Toggle) */}
            <BoqBaselineSection
              corridorKm={summary.project.corridor.totalLengthKm}
              workIntervalTotalKm={summary.project.workIntervalsSummary.totalLengthKm}
              rhsIntervalKm={summary.project.workIntervalsSummary.rhsLengthKm}
              lhsIntervalKm={summary.project.workIntervalsSummary.lhsLengthKm}
              totalActivities={summary.boqOverview.totalActivities}
              mainCount={summary.boqOverview.mainCount}
              miscCount={summary.boqOverview.miscCount}
              totalBoqValueInr={summary.boqOverview.totalBoqValueInr}
              applicableBoqValueInr={summary.boqOverview.applicableBoqValueInr}
              filteredAchievedValueInr={summary.boqOverview.filteredAchievedValueInr}
              boqValueProgressPct={summary.boqOverview.boqValueProgressPct}
              unitSummaries={summary.unitSummaries}
              activitiesProgress={summary.activitiesProgress}
            />

            {/* Empty Notice when filters match 0 records */}
            {summary.submissionCounts.total === 0 && (
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 text-xs text-slate-300 flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  No field submissions match the active filters. Full BFHL BOQ targets and active Team Lead roster remain preserved.
                </span>
              </div>
            )}

            {/* Section 6: Daily Quick Insight Timeline & Day Scrubber */}
            <DailyTimelineScrubber
              dailyTrend={summary.dailyTrend}
              selectedDate={scrubberDate}
              onSelectDate={setScrubberDate}
              selectedSideLabel={
                committedFilters.side === 'ALL' ? 'Both' : committedFilters.side
              }
              totalSubmissionCount={summary.submissionCounts.total}
              totalDeduplicatedCoverageM={summary.coverageSummary.plannedDeduplicatedLengthM}
              overallUnitSummaries={summary.unitSummaries}
              overallActivitiesProgress={summary.activitiesProgress}
            />

            {/* Section 7: Daily Work Entries & Stretch Locations */}
            <StretchLocationsPanel
              entries={scrubberFilteredEntries}
              alignmentAvailable={summary.project.gpsConfig.alignmentAvailable}
              onOpenPhotos={(entryId, photos, initialIndex) =>
                setLightboxState({ isOpen: true, entryId, photos, initialIndex })
              }
            />

            {/* Section 8: Daily Planned Target vs Actual Submissions */}
            <DailyTargetActualPanel
              activitiesProgress={summary.activitiesProgress}
              dailyTrend={summary.dailyTrend}
              businessDate={todayIst}
              appliedSide={committedFilters.side !== 'ALL' ? committedFilters.side : undefined}
              appliedTeamLeadId={
                committedFilters.teamLeadId !== 'ALL' ? committedFilters.teamLeadId : undefined
              }
              appliedActivityType={
                committedFilters.activityType !== 'ALL'
                  ? committedFilters.activityType
                  : undefined
              }
              appliedActivityId={
                committedFilters.activityId !== 'ALL' ? committedFilters.activityId : undefined
              }
              onRefreshParent={() => fetchExecutiveSummary(committedFilters)}
            />

            {/* Section 9: Verified Work Submissions & Photographic Proof */}
            <VerifiedSubmissionsProofPanel
              entries={scrubberFilteredEntries}
              onOpenLightbox={(entryId, photos, initialIndex) =>
                setLightboxState({ isOpen: true, entryId, photos, initialIndex })
              }
            />

            {/* Progress Charts (Main vs Misc, LHS vs RHS, Trend, Activity, Team Lead) */}
            <ExecutiveCharts
              mainVsMisc={summary.mainVsMisc}
              lhsVsRhs={summary.lhsVsRhs}
              dailyTrend={summary.dailyTrend}
              activitiesProgress={summary.activitiesProgress}
              teamLeadPerformance={summary.teamLeadPerformance}
            />

            {/* Team Lead Performance & Accountability Table */}
            <TeamLeadPerformanceTable teamLeads={summary.teamLeadPerformance} />

            {/* Subtle total footer note */}
            <div className="text-[11px] font-mono text-slate-500 text-right pb-4">
              BFHL Independent Portal • Financial BOQ Target: {formatInr(summary.boqOverview.totalBoqValueInr, 2)} • Refreshed {new Date(summary.generatedAt).toLocaleTimeString()}
            </div>
          </>
        ) : null}
          </>
        )}
      </main>

      {/* Reusable Authenticated Photo Lightbox */}
      <PhotoLightboxModal
        isOpen={lightboxState.isOpen}
        onClose={() => setLightboxState((s) => ({ ...s, isOpen: false }))}
        entryId={lightboxState.entryId}
        photos={lightboxState.photos}
        initialIndex={lightboxState.initialIndex}
      />

      {/* DPR Excel Upload, Preview, Diff & History Modal */}
      <ExcelDprImportModal
        isOpen={isDprImportOpen}
        onClose={() => setIsDprImportOpen(false)}
        onImportCompleted={() => {
          setRefreshNonce((n) => n + 1);
          fetchExecutiveSummary(committedFilters);
        }}
      />

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#050B14]/95 backdrop-blur-lg border-t border-white/15 px-1.5 py-1.5 grid grid-cols-5 gap-1 bfhl-no-print"
      >
        {(
          [
            { key: 'EXECUTIVE_SUMMARY', label: 'Summary', icon: Home },
            { key: 'SPATIAL_STRIP_MAP', label: 'Spatial', icon: MapIcon },
            { key: 'CHAINAGE_LOGS_DPR', label: 'Logs/DPR', icon: FileSpreadsheet },
            { key: 'BILLING', label: 'Billing', icon: IndianRupee },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActiveModule(item.key);
                setMobileNavOpen(false);
              }}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold cursor-pointer transition ${
                active
                  ? 'bg-emerald-500/15 text-[#00E599]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="truncate max-w-full px-0.5">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setMobileNavOpen((prev) => !prev);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold cursor-pointer transition ${
            mobileNavOpen ||
            activeModule === 'DAILY_ANALYTICS' ||
            activeModule === 'FIELD_SUBMISSIONS_PHOTOS' ||
            activeModule === 'REPORTS' ||
            activeModule === 'RFI_MANAGEMENT'
              ? 'bg-cyan-500/15 text-cyan-300'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
};
