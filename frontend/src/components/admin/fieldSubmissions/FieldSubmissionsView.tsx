import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  FieldSubmissionCardItem,
  FieldSubmissionsResponse,
  WorkPhoto,
} from '../../../types/bfhl';
import { PhotoLightboxModal } from '../../field/PhotoLightboxModal';
import { FieldSubmissionCard } from './FieldSubmissionCard';
import { PhotoComparisonModal } from './PhotoComparisonModal';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Filter,
  Loader2,
  LocateFixed,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';

interface GlobalFilterProps {
  startDate?: string;
  endDate?: string;
  activityType?: string;
  activityId?: string;
  side?: string;
  teamLeadId?: string;
}

interface FieldSubmissionsViewProps {
  appliedFilters: GlobalFilterProps;
  refreshNonce: number;
}

export const FieldSubmissionsView: React.FC<FieldSubmissionsViewProps> = ({
  appliedFilters,
  refreshNonce,
}) => {
  const { apiFetch } = useAuth();

  const [data, setData] = useState<FieldSubmissionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Module 05 Filters (Section 2)
  const [workDate, setWorkDate] = useState('');
  const [localActivityId, setLocalActivityId] = useState('ALL');
  const [localSide, setLocalSide] = useState('ALL');
  const [localLane, setLocalLane] = useState('ALL');
  const [localTeamLeadId, setLocalTeamLeadId] = useState('ALL');
  const [submissionStatus, setSubmissionStatus] = useState('ALL');
  const [photoStatus, setPhotoStatus] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [compareItem, setCompareItem] = useState<FieldSubmissionCardItem | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    isOpen: boolean;
    entryId: string;
    photos: WorkPhoto[];
    initialIndex: number;
  }>({ isOpen: false, entryId: '', photos: [], initialIndex: 0 });

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [
    appliedFilters.startDate,
    appliedFilters.endDate,
    appliedFilters.activityType,
    appliedFilters.activityId,
    appliedFilters.side,
    appliedFilters.teamLeadId,
    workDate,
    localActivityId,
    localSide,
    localLane,
    localTeamLeadId,
    submissionStatus,
    photoStatus,
  ]);

  const fetchSubmissions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '20');

      if (workDate) {
        params.set('workDate', workDate);
      } else {
        if (appliedFilters.startDate) params.set('startDate', appliedFilters.startDate);
        if (appliedFilters.endDate) params.set('endDate', appliedFilters.endDate);
      }

      const effActivityId =
        localActivityId !== 'ALL' ? localActivityId : appliedFilters.activityId;
      if (effActivityId && effActivityId !== 'ALL') {
        params.set('activityId', effActivityId);
      } else if (appliedFilters.activityType && appliedFilters.activityType !== 'ALL') {
        params.set('activityType', appliedFilters.activityType);
      }

      const effSide = localSide !== 'ALL' ? localSide : appliedFilters.side;
      if (effSide && effSide !== 'ALL' && effSide !== 'BOTH') {
        params.set('side', effSide);
      }

      if (localLane !== 'ALL') params.set('lane', localLane);

      const effTlId =
        localTeamLeadId !== 'ALL' ? localTeamLeadId : appliedFilters.teamLeadId;
      if (effTlId && effTlId !== 'ALL') params.set('teamLeadId', effTlId);

      if (submissionStatus !== 'ALL') params.set('status', submissionStatus);
      if (photoStatus !== 'ALL') params.set('photoStatus', photoStatus);
      if (debouncedSearch) params.set('search', debouncedSearch);

      const res = await apiFetch(`/api/admin/field-submissions?${params.toString()}`);
      setData(res?.data || null);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Field Submissions & Photo Quality.');
    } finally {
      setLoading(false);
    }
  }, [
    apiFetch,
    page,
    workDate,
    localActivityId,
    localSide,
    localLane,
    localTeamLeadId,
    submissionStatus,
    photoStatus,
    debouncedSearch,
    appliedFilters,
    refreshNonce,
  ]);

  useEffect(() => {
    fetchSubmissions();
  }, [fetchSubmissions]);

  const clearFilters = () => {
    setWorkDate('');
    setLocalActivityId('ALL');
    setLocalSide('ALL');
    setLocalLane('ALL');
    setLocalTeamLeadId('ALL');
    setSubmissionStatus('ALL');
    setPhotoStatus('ALL');
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  };

  const s = data?.summary;
  const laneOptions = data?.project?.laneOptions || [];

  return (
    <div className="space-y-5">
      {/* Module 05 Header */}
      <section className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#071525] via-[#07101C] to-[#081A17] border border-cyan-500/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-300">
                /// 05/05
              </span>
              <h2 className="text-base sm:text-lg font-black text-white">
                MODULE 05 • Field Submissions &amp; Photo Quality Audit
              </h2>
            </div>
            <p className="text-xs text-slate-300">
              Inspect Team Lead submissions, live camera Before/After photographic evidence, BFHL GPS alignment verification, unavailable-photo justifications, and BC/DBM checklists.
            </p>
          </div>

          <button
            type="button"
            onClick={fetchSubmissions}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00E599]' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {/* Summary KPI Cards */}
      {s && (
        <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#070E18] border border-white/10 space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">
              Total Submissions
            </span>
            <strong className="text-xl font-mono font-black text-white">
              {s.totalSubmissions}
            </strong>
            <div className="text-[10px] font-mono text-slate-400">
              P:{s.plannedCount} • Part:{s.partialCount} • Comp:{s.completedCount}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#070E18] border border-emerald-500/25 space-y-1">
            <span className="text-[10px] font-mono uppercase text-[#00E599] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Photo Verified
            </span>
            <strong className="text-xl font-mono font-black text-[#00E599]">
              {s.photoVerifiedCount}
            </strong>
            <div className="text-[10px] font-mono text-slate-400">
              Both BEFORE &amp; AFTER satisfied
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#070E18] border border-amber-500/25 space-y-1">
            <span className="text-[10px] font-mono uppercase text-amber-300 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Photo Pending
            </span>
            <strong className="text-xl font-mono font-black text-amber-300">
              {s.photoPendingCount}
            </strong>
            <div className="text-[10px] font-mono text-slate-400">
              Awaiting Before/After proof
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#070E18] border border-cyan-500/25 space-y-1">
            <span className="text-[10px] font-mono uppercase text-cyan-300 flex items-center gap-1">
              <LocateFixed className="w-3.5 h-3.5" />
              GPS Alignment
            </span>
            <strong className="text-xl font-mono font-black text-white">
              {s.gpsVerifiedCount} Verified
            </strong>
            <div className="text-[10px] font-mono text-slate-400">
              Pending:{s.gpsPendingAlignmentCount} • Rej:{s.gpsRejectedCount}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#070E18] border border-blue-500/25 space-y-1">
            <span className="text-[10px] font-mono uppercase text-blue-300 flex items-center gap-1">
              <ClipboardCheck className="w-3.5 h-3.5" />
              BC / DBM QC
            </span>
            <strong className="text-xl font-mono font-black text-white">
              {s.checklistVerifiedCount} Verified
            </strong>
            <div className="text-[10px] font-mono text-slate-400">
              Pending:{s.checklistPendingCount} • N/R:{s.checklistNotRequiredCount}
            </div>
          </div>
        </section>
      )}

      {/* Dedicated Module 05 Filter Bar */}
      <section className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Filter className="w-3.5 h-3.5 text-cyan-300" />
            <span>Submission &amp; Photo Compliance Filters</span>
          </div>
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Clear Filters
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
          <div className="sm:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Ch. 193+400, 193400, Team Lead..."
              aria-label="Search by chainage or Team Lead"
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <input
            type="date"
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
            aria-label="Filter by Work Date"
            className="px-2.5 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs font-mono text-white"
          />

          <select
            value={localActivityId}
            onChange={(e) => setLocalActivityId(e.target.value)}
            aria-label="Filter Field Submissions by Activity"
            className="px-2.5 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">All Activities</option>
            {data?.activitiesFilterOptions.map((a) => (
              <option key={a._id} value={a._id}>
                {a.boqSNo}. {a.shortName}
              </option>
            ))}
          </select>

          <select
            value={localSide}
            onChange={(e) => setLocalSide(e.target.value)}
            aria-label="Filter Field Submissions by Side"
            className="px-2.5 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">Side: Global/All</option>
            <option value="LHS">LHS</option>
            <option value="RHS">RHS</option>
          </select>

          <select
            value={localLane}
            onChange={(e) => setLocalLane(e.target.value)}
            aria-label="Filter Field Submissions by Lane"
            className="px-2.5 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">All Lanes</option>
            {laneOptions.map((ln) => (
              <option key={ln} value={ln}>
                {ln}
              </option>
            ))}
          </select>

          <select
            value={localTeamLeadId}
            onChange={(e) => setLocalTeamLeadId(e.target.value)}
            aria-label="Filter Field Submissions by Team Lead"
            className="px-2.5 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">All Team Leads</option>
            {data?.teamLeadsFilterOptions.map((tl) => (
              <option key={tl._id} value={tl._id}>
                {tl.fullName}
              </option>
            ))}
          </select>

          <select
            value={submissionStatus}
            onChange={(e) => setSubmissionStatus(e.target.value)}
            aria-label="Filter by Submission Status"
            className="px-2.5 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">Status: All</option>
            <option value="PLANNED">PLANNED</option>
            <option value="PARTIALLY_COMPLETED">PARTIAL</option>
            <option value="COMPLETED">COMPLETED</option>
          </select>

          <select
            value={photoStatus}
            onChange={(e) => setPhotoStatus(e.target.value)}
            aria-label="Filter by Photo Compliance Status"
            className="px-2.5 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">Photo: All</option>
            <option value="VERIFIED">VERIFIED</option>
            <option value="PHOTO_PENDING">PHOTO PENDING</option>
            <option value="PARTIAL">PARTIAL</option>
            <option value="MISSING">MISSING</option>
          </select>
        </div>
      </section>

      {/* Expandable Cards List */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-300">
          <Loader2 className="w-7 h-7 animate-spin text-[#00E599]" />
          <span className="text-xs font-mono">
            Loading Field Submissions &amp; Photo Compliance records...
          </span>
        </div>
      ) : error ? (
        <div className="p-5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : !data || data.submissions.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#070E18] border border-white/10 text-center space-y-2">
          <Camera className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-bold text-slate-300">
            No matching Field Submissions found.
          </p>
          <p className="text-xs text-slate-500">
            Clear or adjust filters to inspect submitted work entries and photo compliance.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.submissions.map((item) => (
            <FieldSubmissionCard
              key={item._id}
              submission={item}
              onOpenLightbox={(entryId, photos, initialIndex) =>
                setLightboxState({ isOpen: true, entryId, photos, initialIndex })
              }
              onCompare={(sub) => setCompareItem(sub)}
            />
          ))}

          {data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-[#070E18] border border-white/10 text-xs font-mono text-slate-300">
              <span>
                Page <strong>{data.pagination.page}</strong> of{' '}
                <strong>{data.pagination.totalPages}</strong> ({data.pagination.total} submissions)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg bg-[#040912] border border-white/15 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(data.pagination.totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg bg-[#040912] border border-white/15 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Photo Comparison & Lightbox Modals */}
      <PhotoComparisonModal
        submission={compareItem}
        onClose={() => setCompareItem(null)}
      />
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
