import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { AdminRfiListResponse, BfhlActivity, RfiRecord } from '../../../types/bfhl';
import { formatChainagePlus } from '../../../utils/formatters';
import { COMPARISON_STATUS_META } from '../../../utils/rfiComparison';
import { RfiDocumentViewerModal } from '../../field/RfiDocumentViewerModal';
import { AdminRfiDetailView } from './AdminRfiDetailView';
import { AdminRfiEditModal } from './AdminRfiEditModal';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  FileText,
  Layers,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';

interface AdminRfiManagementViewProps {
  activities: BfhlActivity[];
  refreshNonce?: number;
}

export const AdminRfiManagementView: React.FC<AdminRfiManagementViewProps> = ({
  activities,
  refreshNonce = 0,
}) => {
  const { apiFetch } = useAuth();

  const [selectedRfiId, setSelectedRfiId] = useState<string | null>(null);
  const [initialDetailSection, setInitialDetailSection] = useState<'OVERVIEW' | 'LINKED_WORK'>(
    'OVERVIEW'
  );

  // Filters & search
  const [searchInput, setSearchInput] = useState('');
  const [committedSearch, setCommittedSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activityId, setActivityId] = useState('');
  const [side, setSide] = useState('');
  const [teamLeadId, setTeamLeadId] = useState('');
  const [status, setStatus] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('ALL');

  // Pagination & sorting
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState('submissionDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Data
  const [data, setData] = useState<AdminRfiListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modals
  const [viewerRfi, setViewerRfi] = useState<RfiRecord | null>(null);
  const [editingRfi, setEditingRfi] = useState<RfiRecord | null>(null);

  const fetchRegister = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '15');
      params.set('sortBy', sortBy);
      params.set('sortDir', sortDir);
      if (committedSearch) params.set('search', committedSearch);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (activityId) params.set('activityId', activityId);
      if (side) params.set('side', side);
      if (teamLeadId) params.set('teamLeadId', teamLeadId);
      if (status) params.set('status', status);
      if (verificationFilter !== 'ALL') params.set('verificationFilter', verificationFilter);

      const res = await apiFetch<{ success: boolean } & AdminRfiListResponse>(
        `/api/admin/rfis?${params.toString()}`
      );
      setData(res);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load RFI Management register.');
    } finally {
      setLoading(false);
    }
  }, [
    apiFetch,
    page,
    sortBy,
    sortDir,
    committedSearch,
    startDate,
    endDate,
    activityId,
    side,
    teamLeadId,
    status,
    verificationFilter,
  ]);

  useEffect(() => {
    fetchRegister();
  }, [fetchRegister, refreshNonce]);

  const handleSort = (field: string) => {
    setPage(1);
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setCommittedSearch('');
    setStartDate('');
    setEndDate('');
    setActivityId('');
    setSide('');
    setTeamLeadId('');
    setStatus('');
    setVerificationFilter('ALL');
    setPage(1);
  };

  if (selectedRfiId) {
    return (
      <AdminRfiDetailView
        rfiId={selectedRfiId}
        activities={activities}
        initialSection={initialDetailSection}
        onBack={() => {
          setSelectedRfiId(null);
          fetchRegister();
        }}
        onRfiUpdated={fetchRegister}
      />
    );
  }

  const overview = data?.overview;
  const rfis = data?.rfis || [];
  const pagination = data?.pagination;

  const renderStatusBadge = (rfi: RfiRecord) => {
    if (rfi.status === 'WORK_COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[10px] whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3" />
          <span>WORK COMPLETED</span>
        </span>
      );
    }
    if (rfi.status === 'LINKED_TO_WORK') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-bold text-[10px] whitespace-nowrap">
          <Link2 className="w-3 h-3" />
          <span>LINKED TO WORK</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/35 text-blue-300 font-bold text-[10px] whitespace-nowrap">
        <Clock className="w-3 h-3" />
        <span>SUBMITTED</span>
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#00E599]">
            08 • RFI &amp; WBS Control Center
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-white">
            RFI Management &amp; Inspection Register
          </h2>
          <p className="text-xs text-slate-400">
            Submitted RFI Number serves directly as the project&rsquo;s <strong className="text-cyan-300">RFI / WBS Reference</strong>. Inspect linked work entries, photos, GPS, checklists &amp; original documents.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchRegister}
          disabled={loading}
          className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#00E599] ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-[#060D17] border border-white/10 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase font-bold text-slate-400">
            <span>Total Submitted RFIs</span>
            <FileText className="w-4 h-4 text-[#00E599]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-white">
            {overview?.totalSubmittedRfis ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">Active BFHL-NH12 RFIs</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#060D17] border border-white/10 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase font-bold text-slate-400">
            <span>Total Linked Daily Entries</span>
            <Layers className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-cyan-300">
            {overview?.totalLinkedWorkEntries ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">Non-deleted linked submissions</div>
        </div>

        <button
          type="button"
          onClick={() => {
            setVerificationFilter((v) => (v === 'NEEDS_VERIFICATION' ? 'ALL' : 'NEEDS_VERIFICATION'));
            setPage(1);
          }}
          className={`p-4 rounded-2xl text-left border transition cursor-pointer space-y-1 ${
            verificationFilter === 'NEEDS_VERIFICATION'
              ? 'bg-amber-500/15 border-amber-400/60'
              : 'bg-[#060D17] border-white/10 hover:border-amber-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] uppercase font-bold text-amber-300">
            <span>RFIs Requiring Verification</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-amber-300">
            {overview?.rfisRequiringVerification ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">Low OCR confidence / unverified</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setVerificationFilter((v) => (v === 'MISMATCH' ? 'ALL' : 'MISMATCH'));
            setPage(1);
          }}
          className={`p-4 rounded-2xl text-left border transition cursor-pointer space-y-1 ${
            verificationFilter === 'MISMATCH'
              ? 'bg-rose-500/15 border-rose-400/60'
              : 'bg-[#060D17] border-white/10 hover:border-rose-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] uppercase font-bold text-rose-300">
            <span>Chainage / Side Mismatches</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-rose-300">
            {overview?.chainageOrSideMismatchCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">Click to filter mismatches</div>
        </button>
      </div>

      {/* Search & Filters Bar */}
      <section className="p-4 rounded-2xl bg-[#060D17] border border-white/10 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setCommittedSearch(searchInput.trim());
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search exact or partial RFI / WBS Reference (e.g. MH1HO/316), Activity, Chainage (193+200), or Team Lead..."
              className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-xl bg-[#0B1424] border border-white/15 text-xs text-white placeholder-slate-400 focus:border-[#00E599] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] text-black font-extrabold text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap"
          >
            Search RFI
          </button>
          {(committedSearch ||
            startDate ||
            endDate ||
            activityId ||
            side ||
            teamLeadId ||
            status ||
            verificationFilter !== 'ALL') && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </form>

        {data?.exactMatchFound && committedSearch && (
          <div className="px-3 py-2 rounded-xl bg-[#00E599]/10 border border-[#00E599]/35 text-xs text-[#00E599] font-semibold flex items-center justify-between gap-2">
            <span>
              Exact RFI / WBS Reference match found for &ldquo;{committedSearch}&rdquo;.
            </span>
            {rfis.length === 1 && (
              <button
                type="button"
                onClick={() => {
                  setInitialDetailSection('OVERVIEW');
                  setSelectedRfiId(rfis[0]._id);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#00E599] text-black font-extrabold text-[11px] cursor-pointer"
              >
                Open Full Detail Page →
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">From Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1424] border border-white/15 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">To Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1424] border border-white/15 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">BOQ Activity</label>
            <select
              value={activityId}
              onChange={(e) => {
                setActivityId(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1424] border border-white/15 text-white"
            >
              <option value="">All Activities</option>
              {(overview?.activities || activities).map((a) => (
                <option key={a._id} value={a._id}>
                  #{a.boqSNo} {a.shortName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">Side</label>
            <select
              value={side}
              onChange={(e) => {
                setSide(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1424] border border-white/15 text-white"
            >
              <option value="">LHS &amp; RHS</option>
              <option value="LHS">LHS</option>
              <option value="RHS">RHS</option>
              <option value="BOTH">BOTH</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">Team Lead</label>
            <select
              value={teamLeadId}
              onChange={(e) => {
                setTeamLeadId(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1424] border border-white/15 text-white"
            >
              <option value="">All Team Leads</option>
              {(overview?.teamLeads || []).map((tl) => (
                <option key={tl._id} value={tl._id}>
                  {tl.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">RFI Status</label>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1424] border border-white/15 text-white"
            >
              <option value="">All Statuses</option>
              <option value="SUBMITTED">SUBMITTED</option>
              <option value="LINKED_TO_WORK">LINKED TO WORK</option>
              <option value="WORK_COMPLETED">WORK COMPLETED</option>
            </select>
          </div>
        </div>
      </section>

      {/* Register Table (Desktop) & Cards (Mobile) */}
      <div className="rounded-2xl bg-[#060D17] border border-white/10 overflow-hidden shadow-xl">
        {errorMsg ? (
          <div className="p-8 text-center text-rose-300 text-xs flex flex-col items-center gap-2">
            <AlertCircle className="w-6 h-6 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        ) : loading ? (
          <div className="p-12 text-center text-slate-400 flex flex-col items-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#00E599]" />
            <span className="text-xs font-mono">Loading RFI Register...</span>
          </div>
        ) : rfis.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <FileText className="w-8 h-8 mx-auto text-slate-600" />
            <div className="text-sm font-semibold text-slate-300">No matching RFI records found</div>
            <p className="text-xs text-slate-500">Adjust your search or filter criteria.</p>
          </div>
        ) : (
          <>
            <div className="hidden xl:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-white/10 bg-[#0B1424] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 px-2">
                      <button type="button" onClick={() => handleSort('rfiNumber')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                        <span>RFI / WBS Reference</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2">
                      <button type="button" onClick={() => handleSort('submissionDate')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                        <span>Date</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2">Activity / Request</th>
                    <th className="py-2.5 px-2">Description of Works</th>
                    <th className="py-2.5 px-2">
                      <button type="button" onClick={() => handleSort('fromChainageM')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                        <span>From</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2">To</th>
                    <th className="py-2.5 px-2">Side</th>
                    <th className="py-2.5 px-2 text-center">
                      <button type="button" onClick={() => handleSort('linkedCount')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                        <span>Linked</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2">Team Lead</th>
                    <th className="py-2.5 px-2">
                      <button type="button" onClick={() => handleSort('status')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                        <span>Status</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  {rfis.map((rfi) => {
                    const count = rfi.linkedEntriesCount ?? rfi.linkedWorkEntryIds?.length ?? 0;
                    const comp = rfi.comparisonSummary?.status;
                    return (
                      <tr key={rfi._id} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-2 font-mono font-extrabold text-[#00E599] whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setInitialDetailSection('OVERVIEW');
                              setSelectedRfiId(rfi._id);
                            }}
                            className="hover:underline text-left cursor-pointer"
                          >
                            {rfi.rfiWbsReference || rfi.rfiNumber}
                          </button>
                        </td>
                        <td className="py-2.5 px-2 font-mono whitespace-nowrap">{rfi.submissionDate}</td>
                        <td className="py-2.5 px-2 max-w-[155px]">
                          <div className="font-semibold text-white truncate" title={rfi.requestForInspection}>
                            {rfi.requestForInspection}
                          </div>
                          {rfi.activityShortName && (
                            <div className="text-[10px] font-mono text-cyan-300 truncate">
                              #{rfi.boqSNo} {rfi.activityShortName}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 max-w-[150px]">
                          <div className="text-slate-300 truncate" title={rfi.descriptionOfWorks || ''}>
                            {rfi.descriptionOfWorks || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-mono text-cyan-300 whitespace-nowrap">
                          {rfi.fromChainageM != null ? formatChainagePlus(rfi.fromChainageM) : '—'}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-cyan-300 whitespace-nowrap">
                          {rfi.toChainageM != null ? formatChainagePlus(rfi.toChainageM) : '—'}
                        </td>
                        <td className="py-2.5 px-2 font-mono font-bold whitespace-nowrap">{rfi.side || '—'}</td>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-cyan-300">{count}</td>
                        <td className="py-2.5 px-2 max-w-[115px] truncate">{rfi.teamLeadName}</td>
                        <td className="py-2.5 px-2">
                          <div className="flex flex-col gap-1 items-start">
                            {renderStatusBadge(rfi)}
                            {comp && comp !== 'NOT_APPLICABLE' && (
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${
                                  COMPARISON_STATUS_META[comp].badgeClass
                                }`}
                              >
                                {COMPARISON_STATUS_META[comp].label}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setInitialDetailSection('OVERVIEW');
                                setSelectedRfiId(rfi._id);
                              }}
                              className="px-2 py-1 rounded-lg bg-[#00E599]/15 hover:bg-[#00E599]/25 border border-[#00E599]/40 text-[#00E599] font-bold text-[10px] cursor-pointer whitespace-nowrap"
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              onClick={() => setViewerRfi(rfi)}
                              title="View Original RFI Document"
                              className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setInitialDetailSection('LINKED_WORK');
                                setSelectedRfiId(rfi._id);
                              }}
                              title="View Linked Work Entries"
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 cursor-pointer"
                            >
                              <Layers className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRfi(rfi)}
                              title="Edit RFI Metadata"
                              className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet Responsive Cards */}
            <div className="xl:hidden divide-y divide-white/10">
              {rfis.map((rfi) => {
                const count = rfi.linkedEntriesCount ?? rfi.linkedWorkEntryIds?.length ?? 0;
                return (
                  <div key={rfi._id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setInitialDetailSection('OVERVIEW');
                            setSelectedRfiId(rfi._id);
                          }}
                          className="font-mono font-extrabold text-[#00E599] text-sm hover:underline cursor-pointer"
                        >
                          RFI / WBS: {rfi.rfiWbsReference || rfi.rfiNumber}
                        </button>
                        <div className="text-[11px] font-mono text-slate-400">
                          {rfi.submissionDate} • {rfi.teamLeadName}
                        </div>
                      </div>
                      {renderStatusBadge(rfi)}
                    </div>
                    <div className="font-semibold text-white">{rfi.requestForInspection}</div>
                    {rfi.descriptionOfWorks && (
                      <div className="text-[11px] text-slate-400 line-clamp-2">{rfi.descriptionOfWorks}</div>
                    )}
                    <div className="font-mono text-[11px] text-cyan-300">
                      {rfi.side || '—'} •{' '}
                      {rfi.fromChainageM != null ? formatChainagePlus(rfi.fromChainageM) : '—'} →{' '}
                      {rfi.toChainageM != null ? formatChainagePlus(rfi.toChainageM) : '—'} • Linked:{' '}
                      {count}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setInitialDetailSection('OVERVIEW');
                          setSelectedRfiId(rfi._id);
                        }}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599] font-bold text-[11px] cursor-pointer"
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewerRfi(rfi)}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 font-bold text-[11px] cursor-pointer"
                      >
                        Original RFI
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInitialDetailSection('LINKED_WORK');
                          setSelectedRfiId(rfi._id);
                        }}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/15 text-slate-200 font-bold text-[11px] cursor-pointer"
                      >
                        Linked Work ({count})
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingRfi(rfi)}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 font-bold text-[11px] cursor-pointer"
                      >
                        Edit Metadata
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            {pagination && pagination.totalPages > 1 && (
              <div className="px-4 py-3 bg-[#0B1424] border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
                <span className="font-mono">
                  Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} RFIs)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg bg-white/5 border border-white/15 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    className="p-1.5 rounded-lg bg-white/5 border border-white/15 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <RfiDocumentViewerModal
        isOpen={Boolean(viewerRfi)}
        rfi={viewerRfi}
        onClose={() => setViewerRfi(null)}
      />

      <AdminRfiEditModal
        isOpen={Boolean(editingRfi)}
        rfi={editingRfi}
        activities={activities}
        onClose={() => setEditingRfi(null)}
        onUpdated={() => {
          fetchRegister();
        }}
      />
    </div>
  );
};
