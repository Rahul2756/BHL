import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  BillingOverviewResponse,
  BillingRateHistoryItem,
  BillingRateItem,
  BillingRegisterDetailResponse,
  BillingRegisterResponse,
  BillingRegisterRow,
  BillingStatementItem,
  SelectionPreviewResponse,
  WorkPhoto,
} from '../../../types/bfhl';
import { formatChainagePlus, formatInr, formatQty } from '../../../utils/formatters';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { PhotoLightboxModal } from '../../field/PhotoLightboxModal';
import { BillingExportActions } from './BillingExportActions';
import { IeDocumentPreviewModal } from './IeDocumentPreviewModal';
import { IeDocumentUploadSubmitModal } from './IeDocumentUploadSubmitModal';
import { getIeStatusBadge } from './SubmittedBillsRegister';
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Send,
  X,
} from 'lucide-react';

interface GlobalFilterProps {
  startDate?: string;
  endDate?: string;
  activityType?: string;
  activityId?: string;
  side?: string;
  teamLeadId?: string;
}

interface BillingRegisterProps {
  appliedFilters: GlobalFilterProps;
  refreshNonce: number;
  overviewData: BillingOverviewResponse | null;
  rateMasterItems: BillingRateItem[];
  recentStatements: BillingStatementItem[];
  onOpenCreateStatement: (selectedWorkEntryIds?: string[]) => void;
  onOpenStatement: (stmtId: string) => void;
  onRefreshModule: () => void;
}

export const BillingRegister: React.FC<BillingRegisterProps> = ({
  appliedFilters,
  refreshNonce,
  overviewData,
  rateMasterItems,
  recentStatements,
  onOpenCreateStatement,
  onOpenStatement,
  onRefreshModule,
}) => {
  const { apiFetch } = useAuth();

  // Register filters + Search + Sort + Pagination
  const [startDate, setStartDate] = useState(appliedFilters.startDate || '');
  const [endDate, setEndDate] = useState(appliedFilters.endDate || '');
  const [workDate, setWorkDate] = useState('');
  const [activityId, setActivityId] = useState(appliedFilters.activityId || 'ALL');
  const [boqSNo, setBoqSNo] = useState('');
  const [teamLeadId, setTeamLeadId] = useState(appliedFilters.teamLeadId || 'ALL');
  const [side, setSide] = useState(appliedFilters.side || 'ALL');
  const [lane, setLane] = useState('ALL');
  const [billingStatus, setBillingStatus] = useState('ALL');
  const [ieStatus, setIeStatus] = useState('ALL');
  const [submissionReference, setSubmissionReference] = useState('');
  const [rateConfigStatus, setRateConfigStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<
    'workDate' | 'activityShortName' | 'actualAchievedQty' | 'amountInr' | 'billingStatus' | 'updatedAt'
  >('workDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<BillingRegisterResponse | null>(null);
  const [rateHistory, setRateHistory] = useState<BillingRateHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Multi-row bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionPreview, setSelectionPreview] = useState<SelectionPreviewResponse | null>(null);
  const [selectionSummaryLoading, setSelectionSummaryLoading] = useState(false);

  // Modals
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<BillingRegisterDetailResponse | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    documentId: string;
    fileName?: string;
    mimeType?: string;
  } | null>(null);
  const [ieUploadTarget, setIeUploadTarget] = useState<{
    workEntryIds: string[];
    defaultTitle?: string;
    dateRangeLabel?: string;
    unitTotals: { unit: 'Sqmt' | 'Cum' | 'MT'; quantity: number; amountInr: number; entryCount?: number }[];
    totalAmountInr: number;
    mode: 'BULK' | 'INDIVIDUAL';
  } | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    entryId: string;
    photos: WorkPhoto[];
    index: number;
  } | null>(null);

  // Keep synced when global filters change from top bar
  useEffect(() => {
    setStartDate(appliedFilters.startDate || '');
    setEndDate(appliedFilters.endDate || '');
    setActivityId(appliedFilters.activityId || 'ALL');
    setTeamLeadId(appliedFilters.teamLeadId || 'ALL');
    setSide(appliedFilters.side || 'ALL');
    setPage(1);
  }, [
    appliedFilters.startDate,
    appliedFilters.endDate,
    appliedFilters.activityId,
    appliedFilters.teamLeadId,
    appliedFilters.side,
  ]);

  const loadRegister = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (workDate) qs.set('workDate', workDate);
      if (activityId && activityId !== 'ALL') qs.set('activityId', activityId);
      if (boqSNo.trim()) qs.set('boqSNo', boqSNo.trim());
      if (teamLeadId && teamLeadId !== 'ALL') qs.set('teamLeadId', teamLeadId);
      if (side && side !== 'ALL') qs.set('side', side);
      if (lane && lane !== 'ALL') qs.set('lane', lane);
      if (billingStatus && billingStatus !== 'ALL') qs.set('billingStatus', billingStatus);
      if (ieStatus && ieStatus !== 'ALL') qs.set('ieStatus', ieStatus);
      if (submissionReference.trim()) qs.set('submissionReference', submissionReference.trim());
      if (rateConfigStatus && rateConfigStatus !== 'ALL') {
        qs.set('rateConfigStatus', rateConfigStatus);
      }
      if (search.trim()) qs.set('search', search.trim());
      qs.set('sortBy', sortBy);
      qs.set('sortOrder', sortOrder);
      qs.set('page', String(page));
      qs.set('limit', '25');

      const [regRes, histRes] = await Promise.all([
        apiFetch(`/api/admin/billing/register?${qs.toString()}`),
        apiFetch('/api/admin/billing/rates/history'),
      ]);
      const regPayload = regRes.data as BillingRegisterResponse;
      setData(regPayload);
      const eligibleSet = new Set(regPayload.allFilteredEligibleIds || []);
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set(Array.from(prev).filter((id) => eligibleSet.has(id)));
        return next.size === prev.size ? prev : next;
      });
      setRateHistory((histRes.data?.history || []) as BillingRateHistoryItem[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load billing register.');
    } finally {
      setLoading(false);
    }
  }, [
    apiFetch,
    startDate,
    endDate,
    workDate,
    activityId,
    boqSNo,
    teamLeadId,
    side,
    lane,
    billingStatus,
    ieStatus,
    submissionReference,
    rateConfigStatus,
    search,
    sortBy,
    sortOrder,
    page,
  ]);

  useEffect(() => {
    loadRegister();
  }, [loadRegister, refreshNonce]);

  // Keep server-authoritative selection totals synced whenever selectedIds change
  useEffect(() => {
    if (selectedIds.size === 0) {
      setSelectionPreview(null);
      return;
    }
    let cancelled = false;
    setSelectionSummaryLoading(true);
    apiFetch('/api/admin/billing/statements/preview-selection', {
      method: 'POST',
      body: JSON.stringify({ workEntryIds: Array.from(selectedIds) }),
    })
      .then((res) => {
        if (!cancelled) setSelectionPreview(res.data as SelectionPreviewResponse);
      })
      .catch(() => {
        if (!cancelled) setSelectionPreview(null);
      })
      .finally(() => {
        if (!cancelled) setSelectionSummaryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedIds, apiFetch]);

  const handleSort = (
    col:
      | 'workDate'
      | 'activityShortName'
      | 'actualAchievedQty'
      | 'amountInr'
      | 'billingStatus'
      | 'updatedAt'
  ) => {
    if (sortBy === col) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
    setPage(1);
  };

  const handleResetFilters = () => {
    setStartDate('');
    setEndDate('');
    setWorkDate('');
    setActivityId('ALL');
    setBoqSNo('');
    setTeamLeadId('ALL');
    setSide('ALL');
    setLane('ALL');
    setBillingStatus('ALL');
    setIeStatus('ALL');
    setSubmissionReference('');
    setRateConfigStatus('ALL');
    setSearch('');
    setPage(1);
  };

  const isRowSelectable = (row: BillingRegisterRow) =>
    row.billingStatus === 'UNBILLED' &&
    row.rateStatusAtCalc === 'CONFIGURED' &&
    row.appliedRateInr !== null &&
    row.actualAchievedQty > 0 &&
    row.ieStatus === 'NOT_SUBMITTED';

  const currentPageEligibleIds = (data?.records || [])
    .filter(isRowSelectable)
    .map((r) => r.workEntryId);

  const allOnPageSelected =
    currentPageEligibleIds.length > 0 &&
    currentPageEligibleIds.every((id) => selectedIds.has(id));

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        currentPageEligibleIds.forEach((id) => next.delete(id));
      } else {
        currentPageEligibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const selectAllFilteredEligible = () => {
    const ids = data?.allFilteredEligibleIds || [];
    setSelectedIds(new Set(ids));
  };

  const openDetail = async (row: BillingRegisterRow) => {
    setDetailLoading(true);
    setDetailData(null);
    try {
      const res = await apiFetch(`/api/admin/billing/register/${row.workEntryId}/detail`);
      setDetailData(res.data as BillingRegisterDetailResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load work billing details.');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Summary Strip + Create Statement & Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#070E18] border border-white/10">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-slate-400">Matching Entries: </span>
            <span className="font-mono font-bold text-white">
              {data?.summary.matchingEntries ?? 0}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Eligible Unbilled: </span>
            <span className="font-mono font-bold text-[#00E599]">
              {data?.summary.eligibleCount ?? data?.allFilteredEligibleIds?.length ?? 0}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Total Value: </span>
            <span className="font-mono font-bold text-cyan-300">
              {formatInr(data?.summary.totalAmountInr ?? 0)}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Unbilled: </span>
            <span className="font-mono font-bold text-blue-300">
              {formatInr(data?.summary.unbilledAmountInr ?? 0)}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Draft: </span>
            <span className="font-mono font-bold text-amber-300">
              {formatInr(data?.summary.draftAmountInr ?? 0)}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Finalized: </span>
            <span className="font-mono font-bold text-[#00E599]">
              {formatInr(data?.summary.finalizedAmountInr ?? 0)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(data?.allFilteredEligibleIds?.length || 0) > 0 && (
            <button
              type="button"
              onClick={selectAllFilteredEligible}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-200 cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Select All Eligible ({data?.allFilteredEligibleIds?.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenCreateStatement(selectedIds.size > 0 ? Array.from(selectedIds) : undefined)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00E599] hover:bg-[#00c986] text-[#050B14] text-xs font-extrabold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {selectedIds.size > 0
                ? `Create Billing Statement (${selectedIds.size})`
                : 'Create / Preview Billing Statement'}
            </span>
          </button>
          <BillingExportActions
            registerRecords={data?.records || []}
            overviewData={overviewData}
            rateMasterItems={rateMasterItems}
            rateHistoryItems={rateHistory}
            filenamePrefix="BFHL_Billing_Register"
          />
        </div>
      </div>

      {/* Sticky Bulk Selection Summary & Direct IE Submit Bar */}
      {selectedIds.size > 0 && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div className="space-y-1">
            <div className="text-xs font-black text-white flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#00E599]" />
              <span>{selectedIds.size} Eligible Billing Entries Selected</span>
              {selectionPreview?.dateRange.startDate && (
                <span className="text-[11px] font-mono font-normal text-slate-300">
                  ({selectionPreview.dateRange.startDate} to {selectionPreview.dateRange.endDate})
                </span>
              )}
              {selectionSummaryLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00E599]" />}
            </div>

            {selectionPreview && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-200">
                {selectionPreview.unitTotals.map((u) => (
                  <span key={u.unit} className="px-2 py-0.5 rounded bg-[#070E18] border border-white/10">
                    {formatQty(u.quantity)} {u.unit} ({formatInr(u.amountInr)})
                  </span>
                ))}
                <span className="font-black text-[#00E599]">
                  Total Selected Value: {formatInr(selectionPreview.totalAmountInr)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-300"
            >
              Clear Selection
            </button>

            <button
              type="button"
              onClick={() => onOpenCreateStatement(Array.from(selectedIds))}
              className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-extrabold text-white"
            >
              Create Billing Statement
            </button>

            {selectionPreview && selectionPreview.eligible.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setIeUploadTarget({
                    workEntryIds: selectionPreview.eligible.map((e) => e.workEntryId),
                    dateRangeLabel:
                      selectionPreview.dateRange.startDate && selectionPreview.dateRange.endDate
                        ? `${selectionPreview.dateRange.startDate} to ${selectionPreview.dateRange.endDate}`
                        : undefined,
                    unitTotals: selectionPreview.unitTotals,
                    totalAmountInr: selectionPreview.totalAmountInr,
                    mode: selectionPreview.eligible.length === 1 ? 'INDIVIDUAL' : 'BULK',
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#00E599] hover:bg-[#00d18b] text-[#050B14] text-xs font-black shadow"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit {selectionPreview.eligible.length} Entries to IE</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Recent Statements Quick Strip */}
      {recentStatements.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-xl bg-[#08121E] border border-white/10 text-xs">
          <span className="text-slate-400 font-bold uppercase text-[10px] tracking-wider flex items-center gap-1.5 mr-1">
            <FileCheck2 className="w-3.5 h-3.5 text-[#00E599]" />
            Statements:
          </span>
          {recentStatements.slice(0, 6).map((st) => (
            <button
              key={st._id}
              type="button"
              onClick={() => onOpenStatement(st._id)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-white cursor-pointer"
            >
              <span className="font-mono text-cyan-300">{st.billReferenceNo}</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                  st.status === 'FINALIZED'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : st.status === 'DRAFT'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-slate-600/30 text-slate-300'
                }`}
              >
                {st.ieStatus || st.status}
              </span>
              <span className="font-mono font-bold text-[#00E599]">
                {formatInr(st.totalAmountInr)}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Register Filters + Smart Search */}
      <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              End Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Exact Work Date
            </label>
            <input
              type="date"
              value={workDate}
              onChange={(e) => {
                setWorkDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Activity
            </label>
            <select
              value={activityId}
              onChange={(e) => {
                setActivityId(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            >
              <option value="ALL">All Activities</option>
              {(data?.activitiesFilterOptions || []).map((a) => (
                <option key={a._id} value={a._id}>
                  #{a.boqSNo} {a.shortName} ({a.unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              BOQ Item S.No.
            </label>
            <input
              type="text"
              placeholder="e.g. 1a or 3.1"
              value={boqSNo}
              onChange={(e) => {
                setBoqSNo(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Team Lead
            </label>
            <select
              value={teamLeadId}
              onChange={(e) => {
                setTeamLeadId(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            >
              <option value="ALL">All Team Leads</option>
              {(data?.teamLeadsFilterOptions || []).map((tl) => (
                <option key={tl._id} value={tl._id}>
                  {tl.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Side</label>
            <select
              value={side}
              onChange={(e) => {
                setSide(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            >
              <option value="ALL">Both (LHS & RHS)</option>
              <option value="LHS">LHS</option>
              <option value="RHS">RHS</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Lane</label>
            <select
              value={lane}
              onChange={(e) => {
                setLane(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            >
              <option value="ALL">All Lanes</option>
              {(data?.project.laneOptions || ['F/L', 'S/L', 'F/L & S/L']).map((ln) => (
                <option key={ln} value={ln}>
                  {ln}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Billing Status
            </label>
            <select
              value={billingStatus}
              onChange={(e) => {
                setBillingStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            >
              <option value="ALL">All Billing States</option>
              <option value="UNBILLED">Unbilled</option>
              <option value="DRAFT">Draft</option>
              <option value="FINALIZED">Finalized</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              IE Submission Status
            </label>
            <select
              value={ieStatus}
              onChange={(e) => {
                setIeStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
            >
              <option value="ALL">All IE States</option>
              <option value="NOT_SUBMITTED">Not Submitted</option>
              <option value="SUBMITTED_TO_IE">Submitted to IE</option>
              <option value="ACKNOWLEDGED_BY_IE">Acknowledged by IE</option>
              <option value="QUERIED">Queried</option>
              <option value="RESUBMITTED">Resubmitted</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Submission Ref / Rate
            </label>
            <div className="flex gap-1">
              <input
                type="text"
                placeholder="IE-SUB-..."
                value={submissionReference}
                onChange={(e) => {
                  setSubmissionReference(e.target.value);
                  setPage(1);
                }}
                className="w-1/2 px-2 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
              />
              <select
                value={rateConfigStatus}
                onChange={(e) => {
                  setRateConfigStatus(e.target.value);
                  setPage(1);
                }}
                className="w-1/2 px-1.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
              >
                <option value="ALL">All Rates</option>
                <option value="CONFIGURED">Rated</option>
                <option value="RATE_NOT_CONFIGURED">Unrated</option>
              </select>
            </div>
          </div>
          <div className="flex items-end gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search chainage / act / TL..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#050B14] border border-white/15 text-white"
              />
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              title="Reset Register Filters"
              className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-amber-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Detailed Billing Register Table with Bulk Selection */}
      <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-white/5 text-[10px] uppercase font-bold text-slate-400 border-b border-white/10">
              <tr>
                <th className="px-3 py-3">
                  <input
                    type="checkbox"
                    checked={allOnPageSelected}
                    disabled={currentPageEligibleIds.length === 0}
                    onChange={toggleSelectPage}
                    title="Select all eligible entries on this page"
                  />
                </th>
                <th className="px-3 py-3">S.No.</th>
                <th className="px-3 py-3">Entry ID</th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('workDate')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Work Date</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-3 py-3">Team Lead</th>
                <th className="px-3 py-3">BOQ S.No.</th>
                <th className="px-3 py-3 min-w-[240px]">
                  <button
                    type="button"
                    onClick={() => handleSort('activityShortName')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Activity &amp; Complete BOQ Description</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-3 py-3">Side / Lane</th>
                <th className="px-3 py-3">Chainage (From – To)</th>
                <th className="px-3 py-3">Dimensions (L / W / D)</th>
                <th className="px-3 py-3">Unit</th>
                <th className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('actualAchievedQty')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Actual Qty</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right">Rate</th>
                <th className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('amountInr')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Amount</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-3 py-3">Billing &amp; Statement</th>
                <th className="px-3 py-3">IE Status &amp; Shared Evidence</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan={17} className="px-4 py-12 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-[#00E599]" />
                    Loading Billing Register...
                  </td>
                </tr>
              ) : !data || data.records.length === 0 ? (
                <tr>
                  <td colSpan={17} className="px-4 py-12 text-center text-slate-400">
                    No billable actual work records match the selected filters. (Planned-only morning
                    entries and soft-deleted entries are excluded from billing.)
                  </td>
                </tr>
              ) : (
                data.records.map((row, index) => {
                  const rowNum = (data.pagination.page - 1) * data.pagination.limit + index + 1;
                  const selectable = isRowSelectable(row);
                  const checked = selectedIds.has(row.workEntryId);

                  return (
                    <tr
                      key={row.workEntryId}
                      className={`hover:bg-white/[0.03] ${checked ? 'bg-emerald-500/[0.06]' : ''}`}
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!selectable}
                          onChange={() => toggleSelectRow(row.workEntryId)}
                          title={
                            selectable
                              ? 'Select for billing statement / bulk IE submission'
                              : row.ieStatus !== 'NOT_SUBMITTED'
                                ? `Already linked to ${row.submissionReferenceNo || row.ieStatus}`
                                : row.billingStatus !== 'UNBILLED'
                                  ? `Already in ${row.billingStatus} statement`
                                  : 'Configure rate & ensure actual achieved qty > 0'
                          }
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-400">{rowNum}</td>
                      <td className="px-3 py-2.5 font-mono text-[10px] text-slate-400" title={row.workEntryId}>
                        #{row.workEntryId.slice(-6)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-200">{row.workDate}</td>
                      <td className="px-3 py-2.5 text-slate-200">
                        <div>{row.teamLeadName}</div>
                        {row.source === 'EXCEL_IMPORT' && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[9px] font-mono text-cyan-200">
                            EXCEL DPR
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-cyan-300">#{row.boqSNo}</td>
                      <td className="px-3 py-2.5 whitespace-normal min-w-[230px] max-w-[300px]">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <span>{row.activityShortName}</span>
                          <span className="px-1.5 py-0.2 rounded bg-white/5 text-[9px] text-slate-400 font-normal">
                            {row.activityType}
                          </span>
                        </div>
                        <div
                          className="text-[10px] text-slate-400 line-clamp-2 mt-0.5"
                          title={row.activityDescription}
                        >
                          {row.activityDescription}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300">
                        {row.side} • {row.lane}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-200">
                        {formatChainagePlus(row.fromChainageM)} – {formatChainagePlus(row.toChainageM)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">
                        L:{row.lengthM}m
                        {row.widthM ? ` × W:${row.widthM}m` : ''}
                        {row.thicknessMm
                          ? ` × T:${row.thicknessMm}mm`
                          : row.depthM
                          ? ` × D:${row.depthM}m`
                          : ''}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300">{row.unit}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-white">
                        {formatQty(row.actualAchievedQty)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {row.rateStatusAtCalc === 'CONFIGURED' && row.appliedRateInr !== null ? (
                          <div>
                            <span className="text-emerald-300">{formatInr(row.appliedRateInr)}</span>
                            {typeof row.boqContractRateInr === 'number' &&
                              row.boqContractRateInr > 0 &&
                              row.boqContractRateInr !== row.appliedRateInr && (
                                <span className="block text-[9px] text-slate-400">
                                  BOQ: {formatInr(row.boqContractRateInr)}
                                </span>
                              )}
                          </div>
                        ) : (
                          <div>
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px]">
                              Rate Not Configured
                            </span>
                            {typeof row.boqContractRateInr === 'number' && row.boqContractRateInr > 0 && (
                              <span className="block text-[9px] text-slate-400 mt-0.5">
                                BOQ Ref: {formatInr(row.boqContractRateInr)}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">
                        {row.rateStatusAtCalc === 'CONFIGURED' ? (
                          <span className="text-[#00E599]">{formatInr(row.amountInr)}</span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="space-y-1">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                              row.billingStatus === 'FINALIZED'
                                ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                                : row.billingStatus === 'DRAFT'
                                  ? 'bg-amber-500/15 border border-amber-500/35 text-amber-300'
                                  : 'bg-blue-500/15 border border-blue-500/35 text-blue-300'
                            }`}
                          >
                            {row.billingStatus}
                          </span>
                          {row.billReferenceNo && row.billingStatementId && (
                            <button
                              type="button"
                              onClick={() => onOpenStatement(row.billingStatementId!)}
                              className="block text-[10px] font-mono text-cyan-300 hover:underline"
                            >
                              {row.billReferenceNo}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="space-y-1">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold ${getIeStatusBadge(
                              row.ieStatus
                            )}`}
                          >
                            {row.ieStatus.replace(/_/g, ' ')}
                          </span>
                          {row.submissionReferenceNo && (
                            <div className="text-[10px] font-mono text-slate-300">
                              {row.submissionReferenceNo}
                            </div>
                          )}
                          {row.sharedDocumentId && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  documentId: row.sharedDocumentId!,
                                  fileName: row.sharedDocumentFileName || undefined,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-200 text-[10px]"
                            >
                              <FileText className="w-3 h-3" />
                              <span className="max-w-[120px] truncate">
                                {row.sharedDocumentFileName || 'Shared IE Doc'}
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openDetail(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-xs font-bold text-cyan-300 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Details</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-white/10 text-xs text-slate-400">
            <span>
              Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total}{' '}
              entries)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => Math.min(data.pagination.totalPages, p + 1))}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Comprehensive Work Entry View Details Modal */}
      {(detailLoading || detailData) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5">
          <div className="w-full max-w-5xl rounded-2xl bg-[#07101C] border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-5 py-4 bg-[#0B1726] border-b border-white/10">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  Complete Work Entry, Billing, Photos &amp; IE Submission Details
                </h3>
                <p className="text-xs text-slate-400">
                  Full field execution, BEFORE/AFTER proof, GPS status, checklist, rate calculation &amp; IE status
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {detailLoading ? (
                <div className="py-14 text-center text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-[#00E599]" />
                  Loading full work billing &amp; field evidence...
                </div>
              ) : detailData ? (
                <>
                  {/* Morning vs Evening + Billing Snapshot + IE Status Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#0B1726] border border-white/10 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase text-cyan-300">
                        Work Scope &amp; Morning vs Evening Dimensions
                      </div>
                      <div className="text-sm font-bold text-white">
                        #{detailData.activity.boqSNo} {detailData.activity.shortName}
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug">
                        {detailData.activity.boqDescription}
                      </div>
                      <div className="text-slate-300 pt-1">
                        Team Lead:{' '}
                        <span className="font-semibold text-white">
                          {detailData.entry.teamLeadId?.fullName || '—'}
                        </span>
                      </div>
                      <div className="font-mono text-slate-300">
                        {detailData.entry.workDate} • {detailData.entry.side} • {detailData.entry.lane}
                      </div>
                      <div className="pt-1 border-t border-white/10 space-y-1 font-mono text-[11px]">
                        <div className="text-slate-300">
                          Planned: {formatChainagePlus(detailData.entry.plannedFromChainageM)}–
                          {formatChainagePlus(detailData.entry.plannedToChainageM)} (L:{detailData.entry.plannedLengthM}m
                          {detailData.entry.plannedWidthM ? `, W:${detailData.entry.plannedWidthM}m` : ''}
                          {detailData.entry.plannedDepthM ? `, D:${detailData.entry.plannedDepthM}m` : ''}) →{' '}
                          <span className="text-white">{formatQty(detailData.entry.plannedQty)} {detailData.activity.unit}</span>
                        </div>
                        <div className="text-emerald-300">
                          Actual: {formatChainagePlus(detailData.entry.actualFromChainageM ?? detailData.entry.plannedFromChainageM)}–
                          {formatChainagePlus(detailData.entry.actualToChainageM ?? detailData.entry.plannedToChainageM)} (L:{detailData.entry.actualLengthM ?? detailData.entry.plannedLengthM}m
                          {detailData.entry.actualWidthM ? `, W:${detailData.entry.actualWidthM}m` : ''}
                          {detailData.entry.actualDepthM ? `, D:${detailData.entry.actualDepthM}m` : ''}) →{' '}
                          <span className="font-black text-[#00E599]">{formatQty(detailData.entry.actualAchievedQty)} {detailData.activity.unit}</span>
                        </div>
                        <div className="text-amber-300">
                          Pending Qty: {formatQty(detailData.entry.pendingQty)} {detailData.activity.unit}
                        </div>
                      </div>
                      {(detailData.entry.plannedRemarks || detailData.entry.actualRemarks) && (
                        <div className="text-[11px] text-slate-400 pt-1">
                          Remarks: {detailData.entry.actualRemarks || detailData.entry.plannedRemarks}
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#0B1726] border border-emerald-500/25 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase text-[#00E599]">
                        Billing Calculation &amp; Rate Snapshot
                      </div>
                      {detailData.billingRecord ? (
                        <>
                          <div className="text-xl font-mono font-black text-[#00E599]">
                            {detailData.billingRecord.rateStatusAtCalc === 'CONFIGURED'
                              ? formatInr(detailData.billingRecord.calculatedAmountInr)
                              : 'Rate Not Configured'}
                          </div>
                          <div className="font-mono text-slate-300">
                            Formula: {formatQty(detailData.billingRecord.billableQty)} {detailData.activity.unit} ×{' '}
                            {detailData.billingRecord.appliedRateInr !== null
                              ? formatInr(detailData.billingRecord.appliedRateInr)
                              : 'N/A'}
                          </div>
                          <div className="font-mono text-slate-300">
                            Effective Date: {detailData.billingRecord.rateEffectiveFromDate || '—'}
                          </div>
                          <div className="font-mono text-slate-300">
                            Statement Status:{' '}
                            <span className="text-white font-bold">{detailData.billingRecord.billingStatus}</span>
                            {detailData.billingRecord.billReferenceNo
                              ? ` (${detailData.billingRecord.billReferenceNo})`
                              : ''}
                          </div>
                          {detailData.rateHistory.length > 0 && (
                            <div className="pt-2 border-t border-white/10 text-[10px] text-slate-400">
                              Latest Rate Change: {formatInr(detailData.rateHistory[0].newRateInr)} on{' '}
                              {detailData.rateHistory[0].newEffectiveDate} by {detailData.rateHistory[0].changedByName}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-slate-400">
                          Morning planned entries are not billable.
                        </div>
                      )}
                    </div>

                    {/* Individual Entry IE Submission Status Card */}
                    <div className="p-3.5 rounded-xl bg-[#0B1726] border border-cyan-500/25 space-y-2">
                      <div className="text-[11px] font-bold uppercase text-cyan-300">
                        IE Submission Status &amp; Common Evidence
                      </div>
                      <div className="font-bold text-sm text-white">
                        IE Submission Status:{' '}
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] ${getIeStatusBadge(
                            detailData.billingRecord?.ieStatus || 'NOT_SUBMITTED'
                          )}`}
                        >
                          {(detailData.billingRecord?.ieStatus || 'NOT_SUBMITTED').replace(/_/g, ' ')}
                        </span>
                      </div>

                      {detailData.ieSubmission && detailData.sharedDocument ? (
                        <div className="space-y-1.5 text-[11px]">
                          <div className="font-mono text-cyan-200">
                            Ref: {detailData.ieSubmission.submissionReferenceNo}
                          </div>
                          <div className="text-slate-300">
                            Submitted: {new Date(detailData.ieSubmission.submittedAt).toLocaleString('en-IN')} by{' '}
                            {detailData.ieSubmission.submittedByName}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                documentId: detailData.sharedDocument!._id,
                                fileName: detailData.sharedDocument!.originalFileName,
                                mimeType: detailData.sharedDocument!.mimeType,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 font-bold"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>View Attached IE Document ({detailData.sharedDocument.originalFileName})</span>
                          </button>
                        </div>
                      ) : detailData.billingRecord &&
                        detailData.billingRecord.rateStatusAtCalc === 'CONFIGURED' &&
                        detailData.billingRecord.billableQty > 0 &&
                        detailData.billingRecord.billingStatus === 'UNBILLED' ? (
                        <div className="space-y-2">
                          <p className="text-[11px] text-slate-400">
                            Upload a PDF or image bill copy to submit this entry directly to the IE.
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              setIeUploadTarget({
                                workEntryIds: [detailData.entry._id],
                                defaultTitle: `IE Bill - #${detailData.activity.boqSNo} ${detailData.activity.shortName} (${detailData.entry.workDate})`,
                                dateRangeLabel: detailData.entry.workDate,
                                unitTotals: [
                                  {
                                    unit: detailData.activity.unit,
                                    quantity: detailData.billingRecord!.billableQty,
                                    amountInr: detailData.billingRecord!.calculatedAmountInr,
                                    entryCount: 1,
                                  },
                                ],
                                totalAmountInr: detailData.billingRecord!.calculatedAmountInr,
                                mode: 'INDIVIDUAL',
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#00E599] hover:bg-[#00d18b] text-[#050B14] font-black text-xs"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Mark as Submitted to IE</span>
                          </button>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400">
                          Configure a rate and submit evening actual work (or manage via statement) before IE submission.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* BEFORE & AFTER Photographic Proof + GPS Info */}
                  <div className="rounded-xl bg-[#050B14] border border-white/10 p-4 space-y-3">
                    <div className="text-[11px] font-bold uppercase text-slate-300 flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-[#00E599]" />
                      <span>Before &amp; After Site Photo Evidence ({detailData.photos.before.length + detailData.photos.after.length})</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['BEFORE', 'AFTER'] as const).map((stage) => {
                        const list = stage === 'BEFORE' ? detailData.photos.before : detailData.photos.after;
                        return (
                          <div key={stage} className="space-y-2">
                            <div className="text-[10px] font-mono uppercase text-cyan-300 font-bold">
                              {stage} WORK ({list.length})
                            </div>
                            {list.length === 0 ? (
                              <div className="p-3 rounded-lg bg-[#0B1526] border border-white/10 text-slate-500">
                                No {stage} photos uploaded.
                              </div>
                            ) : (
                              <div className="grid grid-cols-2 gap-2">
                                {list.map((p, idx) => (
                                  <button
                                    key={p._id}
                                    type="button"
                                    onClick={() =>
                                      setLightboxState({
                                        entryId: detailData.entry._id,
                                        photos: [...detailData.photos.before, ...detailData.photos.after],
                                        index:
                                          stage === 'BEFORE'
                                            ? idx
                                            : detailData.photos.before.length + idx,
                                      })
                                    }
                                    className="text-left rounded-lg overflow-hidden bg-[#0B1526] border border-white/10 hover:border-[#00E599]/50"
                                  >
                                    <AuthenticatedImage
                                      src={`/api/photos/${p._id}/file`}
                                      alt={`${stage} evidence`}
                                      className="w-full h-24 object-cover"
                                    />
                                    <div className="p-1.5 space-y-0.5 text-[10px]">
                                      <div className="text-white font-semibold truncate">{p.evidenceCategory}</div>
                                      <div className="font-mono text-slate-400 flex items-center gap-1">
                                        <MapPin className="w-2.5 h-2.5" />
                                        <span>{p.gpsVerification?.verificationResult || 'RECORDED'}</span>
                                      </div>
                                    </div>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quality Checklist Summary (BC / DBM) */}
                  {detailData.checklist && (
                    <div className="rounded-xl bg-[#050B14] border border-white/10 p-3.5 space-y-2">
                      <div className="text-[11px] font-bold uppercase text-emerald-300 flex items-center gap-1.5">
                        <ClipboardCheck className="w-4 h-4" />
                        <span>
                          Quality Inspection Checklist ({detailData.checklist.templateKey}) — Status:{' '}
                          {detailData.checklist.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                        {detailData.checklist.responses.map((r) => (
                          <div
                            key={r.itemCode}
                            className="p-2 rounded bg-[#0B1526] border border-white/10 text-[11px] flex justify-between gap-2"
                          >
                            <span className="text-slate-300">{r.itemCode} • {r.questionText}</span>
                            <span className="font-mono font-bold text-[#00E599] shrink-0">{r.response}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Billing Audit Trail */}
                  <div className="rounded-xl bg-[#050B14] border border-white/10 p-3.5 space-y-2">
                    <div className="text-[11px] font-bold uppercase text-slate-300">
                      Billing &amp; IE Submission Audit Trail ({detailData.billingAudits.length + detailData.ieHistory.length})
                    </div>
                    {detailData.billingAudits.length === 0 && detailData.ieHistory.length === 0 ? (
                      <div className="text-slate-500">No billing audit events yet.</div>
                    ) : (
                      <div className="divide-y divide-white/5">
                        {detailData.ieHistory.map((h) => (
                          <div key={h._id} className="py-2 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px] font-bold">
                                IE: {h.newStatus}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {new Date(h.performedAt).toLocaleString('en-IN')} • {h.performedByName}
                              </span>
                            </div>
                            <div className="text-slate-200">{h.remarks || `IE Ref: ${h.ieReferenceNo || '—'}`}</div>
                          </div>
                        ))}
                        {detailData.billingAudits.map((log) => (
                          <div key={log._id} className="py-2 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-mono text-[10px] font-bold">
                                {log.action}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {new Date(log.performedAt).toLocaleString('en-IN')} • {log.performedByName}
                              </span>
                            </div>
                            <div className="text-slate-200">{log.summary}</div>
                            {log.reason && <div className="text-[11px] text-slate-400">Reason: {log.reason}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {ieUploadTarget && (
        <IeDocumentUploadSubmitModal
          workEntryIds={ieUploadTarget.workEntryIds}
          defaultTitle={ieUploadTarget.defaultTitle}
          entryCount={ieUploadTarget.workEntryIds.length}
          dateRangeLabel={ieUploadTarget.dateRangeLabel}
          unitTotals={ieUploadTarget.unitTotals}
          totalAmountInr={ieUploadTarget.totalAmountInr}
          submissionMode={ieUploadTarget.mode}
          onClose={() => setIeUploadTarget(null)}
          onSubmitted={(result) => {
            setIeUploadTarget(null);
            setDetailData(null);
            setSelectedIds(new Set());
            loadRegister();
            onRefreshModule();
            onOpenStatement(result.statement._id);
          }}
        />
      )}

      {previewDoc && (
        <IeDocumentPreviewModal
          documentId={previewDoc.documentId}
          fileName={previewDoc.fileName}
          mimeType={previewDoc.mimeType}
          onClose={() => setPreviewDoc(null)}
        />
      )}

      {lightboxState && (
        <PhotoLightboxModal
          isOpen={true}
          onClose={() => setLightboxState(null)}
          entryId={lightboxState.entryId}
          photos={lightboxState.photos}
          initialIndex={lightboxState.index}
        />
      )}
    </div>
  );
};
