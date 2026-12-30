import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  History,
  IndianRupee,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import {
  BillingStatementDetailResponse,
  IEBillStatus,
  IEResponseHistoryItem,
  IESubmissionDocumentItem,
  IESubmissionItem,
  SubmittedBillsResponse,
} from '../../../types/bfhl';
import { IeDocumentPreviewModal } from './IeDocumentPreviewModal';
import { IeResponseUpdateModal } from './IeResponseUpdateModal';
import { exportBillingStatementPdf } from './pdfStatementExporter';

interface SubmittedBillsRegisterProps {
  refreshNonce: number;
  onOpenStatement: (statementId: string) => void;
  onRefreshModule: () => void;
}

const formatInr = (val: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val || 0);

const formatQty = (val: number) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(val || 0);

export const getIeStatusBadge = (status: string) => {
  switch (status) {
    case 'APPROVED':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';
    case 'ACKNOWLEDGED_BY_IE':
      return 'bg-sky-500/20 text-sky-300 border-sky-400/40';
    case 'SUBMITTED_TO_IE':
      return 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40';
    case 'RESUBMITTED':
      return 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40';
    case 'QUERIED':
      return 'bg-amber-500/20 text-amber-200 border-amber-400/40';
    case 'REJECTED':
      return 'bg-rose-500/20 text-rose-200 border-rose-400/40';
    case 'READY_FOR_SUBMISSION':
      return 'bg-teal-500/20 text-teal-200 border-teal-400/40';
    default:
      return 'bg-slate-500/20 text-slate-300 border-white/15';
  }
};

export const SubmittedBillsRegister: React.FC<SubmittedBillsRegisterProps> = ({
  refreshNonce,
  onOpenStatement,
  onRefreshModule,
}) => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<SubmittedBillsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [ieStatus, setIeStatus] = useState<'ALL' | IEBillStatus>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activityId, setActivityId] = useState('ALL');
  const [teamLeadId, setTeamLeadId] = useState('ALL');
  const [side, setSide] = useState<'ALL' | 'LHS' | 'RHS'>('ALL');
  const [lane, setLane] = useState('ALL');

  // Expanded history drawer per submission
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [historyBySub, setHistoryBySub] = useState<
    Record<
      string,
      {
        loading: boolean;
        history: IEResponseHistoryItem[];
        documents: IESubmissionDocumentItem[];
      }
    >
  >({});

  // Modals
  const [previewDoc, setPreviewDoc] = useState<{
    documentId: string;
    fileName?: string;
    mimeType?: string;
    title?: string;
  } | null>(null);
  const [responseModalSub, setResponseModalSub] = useState<IESubmissionItem | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  const loadSubmittedBills = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (ieStatus !== 'ALL') qs.set('ieStatus', ieStatus);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (activityId !== 'ALL') qs.set('activityId', activityId);
      if (teamLeadId !== 'ALL') qs.set('teamLeadId', teamLeadId);
      if (side !== 'ALL') qs.set('side', side);
      if (lane !== 'ALL') qs.set('lane', lane);

      const res = await apiFetch(`/api/admin/billing/ie-submissions?${qs.toString()}`);
      setData(res.data as SubmittedBillsResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Submitted Bills Register.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, search, ieStatus, startDate, endDate, activityId, teamLeadId, side, lane]);

  useEffect(() => {
    loadSubmittedBills();
  }, [loadSubmittedBills, refreshNonce]);

  const handleToggleHistory = async (subId: string) => {
    if (expandedId === subId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(subId);
    setHistoryBySub((prev) => ({
      ...prev,
      [subId]: { loading: true, history: prev[subId]?.history || [], documents: prev[subId]?.documents || [] },
    }));
    try {
      const res = await apiFetch(`/api/admin/billing/ie-submissions/${subId}/history`);
      setHistoryBySub((prev) => ({
        ...prev,
        [subId]: {
          loading: false,
          history: res.data.history || [],
          documents: res.data.documents || [],
        },
      }));
    } catch {
      setHistoryBySub((prev) => ({
        ...prev,
        [subId]: { loading: false, history: [], documents: [] },
      }));
    }
  };

  const handleDownloadPdf = async (sub: IESubmissionItem) => {
    setExportingId(sub._id);
    try {
      const res = await apiFetch(`/api/admin/billing/statements/${sub.billingStatementId}`);
      exportBillingStatementPdf(res.data as BillingStatementDetailResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setExportingId(null);
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setIeStatus('ALL');
    setStartDate('');
    setEndDate('');
    setActivityId('ALL');
    setTeamLeadId('ALL');
    setSide('ALL');
    setLane('ALL');
  };

  const summary = data?.summary;
  const submissions = data?.submissions || [];

  return (
    <div className="space-y-5">
      {/* 6 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="rounded-xl bg-[#070E18] border border-white/10 p-4">
          <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center justify-between">
            <span>Total Submitted Bills</span>
            <Send className="w-3.5 h-3.5 text-[#00E599]" />
          </div>
          <div className="text-2xl font-black text-white mt-1.5">
            {summary?.totalSubmittedBills ?? 0}
          </div>
        </div>

        <div className="rounded-xl bg-[#070E18] border border-emerald-500/20 p-4">
          <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center justify-between">
            <span>Total Submitted Amount</span>
            <IndianRupee className="w-3.5 h-3.5 text-[#00E599]" />
          </div>
          <div className="text-lg font-black text-[#00E599] mt-1.5">
            {formatInr(summary?.totalSubmittedAmountInr ?? 0)}
          </div>
        </div>

        <div className="rounded-xl bg-[#070E18] border border-white/10 p-4">
          <div className="text-[11px] font-mono uppercase text-slate-400">
            Total Submitted Entries
          </div>
          <div className="text-2xl font-black text-cyan-300 mt-1.5">
            {summary?.totalSubmittedEntries ?? 0}
          </div>
        </div>

        <div className="rounded-xl bg-[#070E18] border border-cyan-500/20 p-4">
          <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center justify-between">
            <span>Pending IE Response</span>
            <Clock className="w-3.5 h-3.5 text-cyan-300" />
          </div>
          <div className="text-lg font-black text-cyan-200 mt-1.5">
            {summary?.pendingIeResponseCount ?? 0}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            {formatInr(summary?.pendingIeResponseAmountInr ?? 0)}
          </div>
        </div>

        <div className="rounded-xl bg-[#070E18] border border-emerald-400/30 p-4">
          <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center justify-between">
            <span>Approved Amount</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-lg font-black text-emerald-300 mt-1.5">
            {formatInr(summary?.approvedAmountInr ?? 0)}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            {summary?.approvedCount ?? 0} certified bill(s)
          </div>
        </div>

        <div className="rounded-xl bg-[#070E18] border border-amber-500/25 p-4">
          <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center justify-between">
            <span>Queried / Rejected</span>
            <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
          </div>
          <div className="text-lg font-black text-amber-200 mt-1.5">
            {formatInr(summary?.queriedOrRejectedAmountInr ?? 0)}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            {summary?.queriedOrRejectedCount ?? 0} bill(s)
          </div>
        </div>
      </div>

      {/* Filters Panel */}
      <div className="rounded-2xl bg-[#070E18] border border-white/10 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <Filter className="w-4 h-4 text-[#00E599]" />
            <span>Submitted Bills Filter &amp; Smart Search</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
            <button
              type="button"
              onClick={loadSubmittedBills}
              className="px-3 py-1.5 rounded-lg bg-[#00E599]/15 hover:bg-[#00E599]/25 border border-[#00E599]/35 text-[#00E599] text-xs font-bold inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-2.5">
          <div className="sm:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Bill Ref, IE Ref, File, Activity..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0B1526] border border-white/15 text-xs text-white focus:border-[#00E599] focus:outline-none"
            />
          </div>

          <select
            value={ieStatus}
            onChange={(e) => setIeStatus(e.target.value as 'ALL' | IEBillStatus)}
            className="px-3 py-2 rounded-xl bg-[#0B1526] border border-white/15 text-xs text-white"
          >
            <option value="ALL">All IE Statuses</option>
            <option value="SUBMITTED_TO_IE">Submitted to IE</option>
            <option value="ACKNOWLEDGED_BY_IE">Acknowledged by IE</option>
            <option value="QUERIED">Queried</option>
            <option value="RESUBMITTED">Resubmitted</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            title="Submitted/Period From Date"
            className="px-2.5 py-2 rounded-xl bg-[#0B1526] border border-white/15 text-xs text-white"
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            title="Submitted/Period To Date"
            className="px-2.5 py-2 rounded-xl bg-[#0B1526] border border-white/15 text-xs text-white"
          />

          <select
            value={activityId}
            onChange={(e) => setActivityId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#0B1526] border border-white/15 text-xs text-white"
          >
            <option value="ALL">All Activities</option>
            {(data?.activitiesFilterOptions || []).map((a) => (
              <option key={a._id} value={a._id}>
                {a.boqSNo} • {a.shortName}
              </option>
            ))}
          </select>

          <select
            value={teamLeadId}
            onChange={(e) => setTeamLeadId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#0B1526] border border-white/15 text-xs text-white"
          >
            <option value="ALL">All Team Leads</option>
            {(data?.teamLeadsFilterOptions || []).map((t) => (
              <option key={t._id} value={t._id}>
                {t.fullName}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={side}
              onChange={(e) => setSide(e.target.value as 'ALL' | 'LHS' | 'RHS')}
              className="px-2 py-2 rounded-xl bg-[#0B1526] border border-white/15 text-xs text-white"
            >
              <option value="ALL">Side: All</option>
              <option value="LHS">LHS</option>
              <option value="RHS">RHS</option>
            </select>
            <select
              value={lane}
              onChange={(e) => setLane(e.target.value)}
              className="px-2 py-2 rounded-xl bg-[#0B1526] border border-white/15 text-xs text-white"
            >
              <option value="ALL">Lane: All</option>
              {(data?.project.laneOptions || ['F/L', 'S/L', 'F/L & S/L']).map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Register Table */}
      <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden shadow-xl">
        {loading ? (
          <div className="p-10 flex flex-col items-center gap-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-[#00E599]" />
            <span className="text-xs font-mono">Loading Submitted IE Bills...</span>
          </div>
        ) : submissions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-sm font-bold text-slate-300">No IE Bill Submissions Found</p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Select verified actual billing entries in the Billing Register or open a prepared
              Billing Statement and click Submit to IE with your consolidated PDF/image document.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0D1B2E] text-[10px] uppercase tracking-wider text-slate-300 border-b border-white/10">
                  <th className="px-3 py-3 font-bold">Submission Ref</th>
                  <th className="px-3 py-3 font-bold">Bill Title / Period</th>
                  <th className="px-3 py-3 font-bold">Submitted Date</th>
                  <th className="px-3 py-3 font-bold text-center">Entries</th>
                  <th className="px-3 py-3 font-bold">Activities Summary</th>
                  <th className="px-3 py-3 font-bold">Quantities (Unit-Wise)</th>
                  <th className="px-3 py-3 font-bold text-right">Total Amount</th>
                  <th className="px-3 py-3 font-bold">Shared IE Document</th>
                  <th className="px-3 py-3 font-bold">IE Status</th>
                  <th className="px-3 py-3 font-bold">IE Response Date &amp; Ref</th>
                  <th className="px-3 py-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {submissions.map((sub) => {
                  const histState = historyBySub[sub._id];
                  const isExpanded = expandedId === sub._id;

                  return (
                    <React.Fragment key={sub._id}>
                      <tr className="hover:bg-white/[0.03] transition-colors align-top">
                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          <div className="font-bold text-[#00E599]">
                            {sub.submissionReferenceNo}
                          </div>
                          <div className="text-[10px] text-slate-400">{sub.billReferenceNo}</div>
                        </td>

                        <td className="px-3 py-3 min-w-[190px]">
                          <div className="font-bold text-white">{sub.title}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {sub.periodStartDate} to {sub.periodEndDate}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            By {sub.submittedByName} ({sub.submissionMode})
                          </div>
                        </td>

                        <td className="px-3 py-3 font-mono text-slate-300 whitespace-nowrap">
                          {new Date(sub.submittedAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>

                        <td className="px-3 py-3 text-center">
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-white/10 text-white font-bold">
                            {sub.totalEntries}
                          </span>
                        </td>

                        <td className="px-3 py-3 min-w-[160px] text-slate-300">
                          <div className="flex flex-wrap gap-1">
                            {(sub.activitiesSummary || []).map((a) => (
                              <span
                                key={a}
                                className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px]"
                              >
                                {a}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          <div className="space-y-0.5">
                            {sub.unitTotals
                              .filter((u) => u.quantity > 0 || u.amountInr > 0)
                              .map((u) => (
                                <div key={u.unit} className="text-slate-200 text-[11px]">
                                  <span className="font-bold">{formatQty(u.quantity)}</span>{' '}
                                  <span className="text-slate-400">{u.unit}</span>
                                </div>
                              ))}
                          </div>
                        </td>

                        <td className="px-3 py-3 text-right font-mono font-black text-emerald-300 whitespace-nowrap">
                          {formatInr(sub.totalAmountInr)}
                        </td>

                        <td className="px-3 py-3 min-w-[170px]">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                documentId: sub.documentId,
                                fileName: sub.documentFileName,
                                mimeType: sub.documentMimeType,
                                title: `${sub.submissionReferenceNo} Evidence`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/30 text-cyan-200 text-[11px] font-semibold max-w-[190px]"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{sub.documentFileName}</span>
                          </button>
                          <div className="text-[10px] text-slate-500 mt-1">
                            {sub.attachedDocumentIds?.length || 1} doc(s) attached
                          </div>
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full border text-[10px] font-black tracking-wide ${getIeStatusBadge(
                              sub.ieStatus
                            )}`}
                          >
                            {sub.ieStatus.replace(/_/g, ' ')}
                          </span>
                          {sub.resubmissionCount > 0 && (
                            <div className="text-[10px] text-indigo-300 mt-1">
                              Resubmissions: {sub.resubmissionCount}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 text-[11px] min-w-[150px]">
                          <div className="font-mono text-slate-200">
                            {sub.ieResponseDate || 'Pending'}
                          </div>
                          <div className="text-slate-400 truncate max-w-[160px]">
                            {sub.ieReferenceNo || '-'}
                          </div>
                          {sub.ieRemarks && (
                            <div className="text-[10px] text-amber-200/90 mt-0.5 line-clamp-2">
                              {sub.ieRemarks}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenStatement(sub.billingStatementId)}
                              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                              title="View Excel-style Bill Statement"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View Bill</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  documentId: sub.documentId,
                                  fileName: sub.documentFileName,
                                  mimeType: sub.documentMimeType,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-cyan-200 text-[11px] font-semibold inline-flex items-center gap-1"
                              title="View Submitted Document"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Doc</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(sub)}
                              disabled={exportingId === sub._id}
                              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1"
                              title="Download Contractor Bill PDF"
                            >
                              <Download className="w-3 h-3" />
                              <span>PDF</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleHistory(sub._id)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 ${
                                isExpanded
                                  ? 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200'
                                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
                              }`}
                            >
                              <History className="w-3 h-3" />
                              <span>History</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setResponseModalSub(sub)}
                              className="px-2.5 py-1 rounded-lg bg-[#00E599]/15 hover:bg-[#00E599]/25 border border-[#00E599]/40 text-[#00E599] text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <FileSpreadsheet className="w-3 h-3" />
                              <span>Update IE Status</span>
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expandable History & Preserved Documents Drawer */}
                      {isExpanded && (
                        <tr className="bg-[#050A12]">
                          <td colSpan={11} className="p-4 border-t border-white/10">
                            {histState?.loading ? (
                              <div className="flex items-center gap-2 text-xs text-slate-400">
                                <Loader2 className="w-4 h-4 animate-spin text-[#00E599]" />
                                <span>Loading IE response trail &amp; preserved documents...</span>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                <div className="lg:col-span-2 space-y-2">
                                  <div className="text-xs font-bold text-white uppercase tracking-wider">
                                    IE Response &amp; Audit History
                                  </div>
                                  {(histState?.history || []).length === 0 ? (
                                    <p className="text-xs text-slate-400">No history entries yet.</p>
                                  ) : (
                                    <div className="space-y-2">
                                      {(histState?.history || []).map((h) => (
                                        <div
                                          key={h._id}
                                          className="rounded-xl bg-[#0B1526] border border-white/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                                        >
                                          <div className="space-y-0.5">
                                            <div className="flex items-center gap-2">
                                              <span
                                                className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${getIeStatusBadge(
                                                  h.newStatus
                                                )}`}
                                              >
                                                {h.newStatus.replace(/_/g, ' ')}
                                              </span>
                                              {h.ieReferenceNo && (
                                                <span className="font-mono text-cyan-300">
                                                  Ref: {h.ieReferenceNo}
                                                </span>
                                              )}
                                              {h.ieResponseDate && (
                                                <span className="text-slate-400 font-mono">
                                                  Date: {h.ieResponseDate}
                                                </span>
                                              )}
                                            </div>
                                            {h.remarks && (
                                              <div className="text-slate-200 mt-1">{h.remarks}</div>
                                            )}
                                            <div className="text-[10px] text-slate-500">
                                              By {h.performedByName} ({h.performedByRole}) •{' '}
                                              {new Date(h.performedAt).toLocaleString('en-IN')}
                                            </div>
                                          </div>
                                          {h.documentId && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPreviewDoc({
                                                  documentId: h.documentId!,
                                                  fileName: h.documentFileName || undefined,
                                                })
                                              }
                                              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 text-[11px] font-semibold inline-flex items-center gap-1"
                                            >
                                              <FileText className="w-3 h-3" />
                                              <span>{h.documentFileName || 'Open Doc'}</span>
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                <div className="space-y-2">
                                  <div className="text-xs font-bold text-white uppercase tracking-wider">
                                    Preserved Document Versions ({histState?.documents?.length || 0})
                                  </div>
                                  <div className="space-y-2">
                                    {(histState?.documents || []).map((doc) => (
                                      <div
                                        key={doc._id}
                                        className="rounded-xl bg-[#0B1526] border border-white/10 p-3 flex items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="min-w-0">
                                          <div className="text-[10px] font-mono text-[#00E599] uppercase">
                                            {doc.documentCategory.replace(/_/g, ' ')}
                                          </div>
                                          <div className="font-semibold text-white truncate">
                                            {doc.originalFileName}
                                          </div>
                                          <div className="text-[10px] text-slate-400">
                                            {(doc.fileSizeBytes / 1024).toFixed(1)} KB •{' '}
                                            {new Date(doc.uploadedAt).toLocaleDateString('en-IN')}
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPreviewDoc({
                                              documentId: doc._id,
                                              fileName: doc.originalFileName,
                                              mimeType: doc.mimeType,
                                            })
                                          }
                                          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-cyan-200 text-[11px] font-bold shrink-0"
                                        >
                                          Preview
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {previewDoc && (
        <IeDocumentPreviewModal
          documentId={previewDoc.documentId}
          fileName={previewDoc.fileName}
          mimeType={previewDoc.mimeType}
          title={previewDoc.title}
          onClose={() => setPreviewDoc(null)}
        />
      )}

      {responseModalSub && (
        <IeResponseUpdateModal
          submission={responseModalSub}
          onClose={() => setResponseModalSub(null)}
          onUpdated={() => {
            setResponseModalSub(null);
            loadSubmittedBills();
            onRefreshModule();
            if (expandedId === responseModalSub._id) {
              handleToggleHistory(responseModalSub._id);
              handleToggleHistory(responseModalSub._id);
            }
          }}
        />
      )}
    </div>
  );
};
