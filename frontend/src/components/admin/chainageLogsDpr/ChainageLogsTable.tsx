import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { ChainageLogRecord, ChainageLogsResponse } from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { DprExportActions } from './DprExportActions';
import {
  AlertTriangle,
  Archive,
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';

interface GlobalFilterProps {
  startDate?: string;
  endDate?: string;
  activityType?: string;
  activityId?: string;
  side?: string;
  teamLeadId?: string;
}

interface ChainageLogsTableProps {
  appliedFilters: GlobalFilterProps;
  refreshNonce: number;
  onSelectEntry: (entryId: string) => void;
}

export const ChainageLogsTable: React.FC<ChainageLogsTableProps> = ({
  appliedFilters,
  refreshNonce,
  onSelectEntry,
}) => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<ChainageLogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Register-specific filters (Section 3)
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [lane, setLane] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [gpsStatusFilter, setGpsStatusFilter] = useState('ALL');
  const [photoStatusFilter, setPhotoStatusFilter] = useState('ALL');
  const [checklistStatusFilter, setChecklistStatusFilter] = useState('ALL');
  const [recordScope, setRecordScope] = useState<'ACTIVE' | 'DELETED' | 'ALL'>('ACTIVE');

  // Server-side sorting & pagination
  const [sortBy, setSortBy] = useState<string>('workDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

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
    lane,
    statusFilter,
    gpsStatusFilter,
    photoStatusFilter,
    checklistStatusFilter,
    recordScope,
  ]);

  const buildQueryString = useCallback(
    (overridePage?: number, overrideLimit?: number) => {
      const params = new URLSearchParams();
      params.set('page', String(overridePage ?? page));
      params.set('limit', String(overrideLimit ?? limit));
      params.set('sortBy', sortBy);
      params.set('sortOrder', sortOrder);
      params.set('recordScope', recordScope);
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
      if (lane !== 'ALL') params.set('lane', lane);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (gpsStatusFilter !== 'ALL') params.set('gpsStatus', gpsStatusFilter);
      if (photoStatusFilter !== 'ALL') params.set('photoStatus', photoStatusFilter);
      if (checklistStatusFilter !== 'ALL') {
        params.set('checklistStatus', checklistStatusFilter);
      }
      if (debouncedSearch) params.set('search', debouncedSearch);
      return params.toString();
    },
    [
      appliedFilters,
      lane,
      statusFilter,
      gpsStatusFilter,
      photoStatusFilter,
      checklistStatusFilter,
      recordScope,
      debouncedSearch,
      sortBy,
      sortOrder,
      page,
      limit,
    ]
  );

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString();
      const res = await apiFetch(`/api/admin/chainage-logs?${qs}`);
      setData(res?.data || null);
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch Chainage Logs.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryString, apiFetch, refreshNonce]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const fetchAllFilteredForExport = async (): Promise<ChainageLogRecord[]> => {
    const qs = buildQueryString(1, 5000);
    const res = await apiFetch(`/api/admin/chainage-logs?${qs}`);
    return res?.data?.records || [];
  };

  const handleSort = (col: string) => {
    if (sortBy === col) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
    setPage(1);
  };

  const resetLocalFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setLane('ALL');
    setStatusFilter('ALL');
    setGpsStatusFilter('ALL');
    setPhotoStatusFilter('ALL');
    setChecklistStatusFilter('ALL');
    setRecordScope('ACTIVE');
    setSortBy('workDate');
    setSortOrder('desc');
    setPage(1);
  };

  const renderSortIcon = (col: string) => (
    <ArrowDownUp
      className={`w-3 h-3 inline-block ml-1 ${
        sortBy === col ? 'text-[#00E599]' : 'text-slate-500'
      }`}
    />
  );

  const renderWorkStatusBadge = (r: ChainageLogRecord) => {
    if (r.isDeleted) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[10px] font-mono font-bold text-rose-300">
          <Trash2 className="w-2.5 h-2.5" />
          ARCHIVED
        </span>
      );
    }
    if (r.status === 'COMPLETED') {
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-bold text-[#00E599]">
          COMPLETED
        </span>
      );
    }
    if (r.status === 'PARTIALLY_COMPLETED') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono font-bold text-amber-300">
          PARTIAL
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-[10px] font-mono font-bold text-blue-300">
        PLANNED
      </span>
    );
  };

  const renderGpsBadge = (status: ChainageLogRecord['gpsStatus']) => {
    if (status === 'VERIFIED') {
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono text-[#00E599]">
          VERIFIED
        </span>
      );
    }
    if (status === 'PENDING_ALIGNMENT') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-300">
          PENDING ALIGN
        </span>
      );
    }
    if (status === 'OUT_OF_RANGE_TESTING_ONLY') {
      return (
        <span className="px-2 py-0.5 rounded bg-orange-500/15 border border-orange-500/35 text-[10px] font-mono text-orange-300">
          OUT_OF_RANGE – TESTING ONLY
        </span>
      );
    }
    if (status === 'REJECTED') {
      return (
        <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[10px] font-mono text-rose-300">
          REJECTED
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-400">
        UNAVAILABLE
      </span>
    );
  };

  const renderPhotoBadge = (r: ChainageLogRecord) => {
    if (r.photoStatus === 'COMPLETE') {
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono text-[#00E599]">
          COMPLETE ({r.totalUploadedPhotos})
        </span>
      );
    }
    if (r.photoStatus === 'PARTIAL') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-300">
          PARTIAL ({r.totalUploadedPhotos})
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/25 text-[10px] font-mono text-rose-300">
        MISSING (0)
      </span>
    );
  };

  const renderChecklistBadge = (r: ChainageLogRecord) => {
    if (r.checklistStatus === 'VERIFIED') {
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono text-[#00E599]">
          {r.checklistTemplateKey || 'QC'} VERIFIED
        </span>
      );
    }
    if (r.checklistStatus === 'PENDING') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-300">
          {r.checklistTemplateKey || 'QC'} PENDING
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-400">
        NOT REQUIRED
      </span>
    );
  };

  const laneOptions = data?.project?.laneOptions || [];

  return (
    <div className="space-y-4">
      {/* Counts Summary & Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#070E18] border border-white/10">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-200">
            Matching: <strong>{data?.counts.totalMatching ?? 0}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[#00E599]">
            Active: <strong>{data?.counts.totalActive ?? 0}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
            Archived / Deleted: <strong>{data?.counts.totalDeleted ?? 0}</strong>
          </span>
        </div>

        <DprExportActions
          logsRecords={data?.records || []}
          onExportLogsFetchAll={fetchAllFilteredForExport}
          filenamePrefix={`BFHL_Chainage_Logs_${recordScope}`}
          showPrint={false}
        />
      </div>

      {/* Register Search & Extended Filters */}
      <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Filter className="w-3.5 h-3.5 text-cyan-300" />
            <span>Register Search &amp; Record Filters</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ACTIVE', 'DELETED', 'ALL'] as const).map((scope) => (
              <button
                key={scope}
                type="button"
                onClick={() => setRecordScope(scope)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold transition inline-flex items-center gap-1 ${
                  recordScope === scope
                    ? scope === 'DELETED'
                      ? 'bg-rose-500/20 border-rose-500/45 text-rose-200'
                      : 'bg-cyan-500/20 border-cyan-500/45 text-cyan-200'
                    : 'bg-[#040912] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {scope === 'DELETED' && <Archive className="w-3 h-3" />}
                {scope === 'ACTIVE'
                  ? 'Active Records'
                  : scope === 'DELETED'
                  ? 'Archived / Deleted'
                  : 'All Records'}
              </button>
            ))}

            <button
              type="button"
              onClick={resetLocalFilters}
              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Register
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5">
          {/* Smart Search */}
          <div className="md:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Ch. 193+400, 193400, BOQ S.No., Activity, Team Lead..."
              aria-label="Smart Chainage & Register Search"
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <select
            value={lane}
            onChange={(e) => setLane(e.target.value)}
            aria-label="Filter by Lane"
            className="px-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">All Lanes</option>
            {laneOptions.map((ln) => (
              <option key={ln} value={ln}>
                Lane: {ln}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by Work Status"
            className="px-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">Work Status: All</option>
            <option value="PLANNED">Planned</option>
            <option value="PARTIALLY_COMPLETED">Partially Completed</option>
            <option value="COMPLETED">Completed</option>
          </select>

          <select
            value={gpsStatusFilter}
            onChange={(e) => setGpsStatusFilter(e.target.value)}
            aria-label="Filter by GPS Status"
            className="px-3 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
          >
            <option value="ALL">GPS: All</option>
            <option value="VERIFIED">Verified</option>
            <option value="PENDING_ALIGNMENT">Pending Alignment</option>
            <option value="OUT_OF_RANGE_TESTING_ONLY">OUT_OF_RANGE – TESTING ONLY</option>
            <option value="REJECTED">Rejected</option>
            <option value="UNAVAILABLE">Unavailable</option>
          </select>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={photoStatusFilter}
              onChange={(e) => setPhotoStatusFilter(e.target.value)}
              aria-label="Filter by Photo Status"
              className="px-2 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
            >
              <option value="ALL">Photo: All</option>
              <option value="COMPLETE">Complete</option>
              <option value="PARTIAL">Partial</option>
              <option value="MISSING">Missing</option>
            </select>
            <select
              value={checklistStatusFilter}
              onChange={(e) => setChecklistStatusFilter(e.target.value)}
              aria-label="Filter by Checklist Status"
              className="px-2 py-2 rounded-xl bg-[#040912] border border-white/15 text-xs text-white"
            >
              <option value="ALL">QC: All</option>
              <option value="VERIFIED">Verified</option>
              <option value="PENDING">Pending</option>
              <option value="NOT_REQUIRED">N/R</option>
            </select>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
        {loading ? (
          <div className="py-14 flex flex-col items-center justify-center gap-2 text-slate-300">
            <Loader2 className="w-6 h-6 animate-spin text-[#00E599]" />
            <span className="text-xs font-mono">Loading Chainage Logs Register...</span>
          </div>
        ) : error ? (
          <div className="p-6 text-xs text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : !data || data.records.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-300">
              No {recordScope === 'DELETED' ? 'archived/deleted' : 'matching'} chainage log
              records found.
            </p>
            <p className="text-xs text-slate-500">
              Adjust date range, status filters, or search query to inspect records.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                  <th className="py-2.5 px-3">S.No.</th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-white whitespace-nowrap"
                    onClick={() => handleSort('workDate')}
                  >
                    Work Date {renderSortIcon('workDate')}
                  </th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-white whitespace-nowrap"
                    onClick={() => handleSort('boqSNo')}
                  >
                    BOQ S.No. {renderSortIcon('boqSNo')}
                  </th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-white min-w-[180px]"
                    onClick={() => handleSort('activityName')}
                  >
                    Activity Name {renderSortIcon('activityName')}
                  </th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Side</th>
                  <th className="py-2.5 px-3">Lane</th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-white whitespace-nowrap"
                    onClick={() => handleSort('fromChainageM')}
                  >
                    From Ch. {renderSortIcon('fromChainageM')}
                  </th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-white whitespace-nowrap"
                    onClick={() => handleSort('toChainageM')}
                  >
                    To Ch. {renderSortIcon('toChainageM')}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Length (m)</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-white whitespace-nowrap"
                    onClick={() => handleSort('plannedQty')}
                  >
                    Planned {renderSortIcon('plannedQty')}
                  </th>
                  <th
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-white whitespace-nowrap"
                    onClick={() => handleSort('actualAchievedQty')}
                  >
                    Achieved {renderSortIcon('actualAchievedQty')}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Pending</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Ach %</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Team Lead</th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-white whitespace-nowrap"
                    onClick={() => handleSort('status')}
                  >
                    Work Status {renderSortIcon('status')}
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">GPS Status</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Photo Status</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Checklist</th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-white whitespace-nowrap"
                    onClick={() => handleSort('updatedAt')}
                  >
                    Last Updated {renderSortIcon('updatedAt')}
                  </th>
                  <th className="py-2.5 px-3 text-right sticky right-0 bg-[#040912]">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.records.map((r, idx) => {
                  const rowNum = (data.pagination.page - 1) * data.pagination.limit + idx + 1;
                  return (
                    <tr
                      key={r._id}
                      className={`hover:bg-white/[0.03] transition ${
                        r.isDeleted ? 'bg-rose-950/15 opacity-85' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono text-slate-400">{rowNum}</td>
                      <td className="py-2.5 px-3 font-mono text-white whitespace-nowrap">
                        {r.workDate}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-cyan-200 whitespace-nowrap">
                        {r.boqSNo}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-white">
                        {r.activityShortName}
                        {r.dprActivityLabel && r.dprActivityLabel !== r.activityShortName && (
                          <div className="text-[10px] font-normal text-cyan-200/80 mt-0.5">
                            DPR: {r.dprActivityLabel}
                          </div>
                        )}
                        {r.thicknessMm != null && (
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                            Thickness: {r.thicknessMm} mm
                          </div>
                        )}
                        {r.isDeleted && r.deletionReason && (
                          <div className="text-[10px] font-normal text-rose-300 mt-0.5">
                            Archived: {r.deletionReason}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-300">
                        {r.activityType}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-white">{r.side}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                        {r.lane}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                        {formatChainagePlus(r.fromChainageM)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                        {formatChainagePlus(r.toChainageM)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-200">
                        {formatQty(r.lengthM)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-cyan-300">{r.unit}</td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-200">
                        {formatQty(r.plannedQty)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right font-bold text-[#00E599]">
                        {formatQty(r.actualAchievedQty)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right text-amber-300">
                        {formatQty(r.pendingQty)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-200">
                        {r.achievementPercent.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">
                        <span>{r.teamLeadName}</span>
                        {r.source === 'EXCEL_IMPORT' && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[9px] font-mono text-cyan-200">
                            EXCEL
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderWorkStatusBadge(r)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderGpsBadge(r.gpsStatus)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderPhotoBadge(r)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderChecklistBadge(r)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[10px] text-slate-400 whitespace-nowrap">
                        {new Date(r.updatedAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right sticky right-0 bg-[#070E18]/95">
                        <button
                          type="button"
                          onClick={() => onSelectEntry(r._id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-[11px] font-bold text-cyan-200 whitespace-nowrap transition"
                        >
                          <Eye className="w-3 h-3" />
                          View Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Server Pagination Footer */}
        {data && data.pagination.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#040912] border-t border-white/10 text-xs font-mono text-slate-300">
            <div>
              Page <strong>{data.pagination.page}</strong> of{' '}
              <strong>{data.pagination.totalPages}</strong> ({data.pagination.total} records)
            </div>
            <div className="flex items-center gap-2">
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Rows per page"
                className="px-2 py-1 rounded-lg bg-[#070E18] border border-white/15 text-xs text-white"
              >
                <option value={10}>10 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg bg-[#070E18] border border-white/15 disabled:opacity-40 hover:border-cyan-400 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => Math.min(data.pagination.totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg bg-[#070E18] border border-white/15 disabled:opacity-40 hover:border-cyan-400 inline-flex items-center gap-1"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
