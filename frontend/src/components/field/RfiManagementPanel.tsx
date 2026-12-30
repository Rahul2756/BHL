import React, { useState, useMemo } from 'react';
import { BfhlActivity, RfiRecord } from '../../types/bfhl';
import { formatChainagePlus } from '../../utils/formatters';
import { COMPARISON_STATUS_META } from '../../utils/rfiComparison';
import {
  Search,
  Filter,
  RotateCcw,
  FileText,
  Eye,
  Edit3,
  ArrowRight,
  Upload,
  CheckCircle2,
  Clock,
  Link2,
} from 'lucide-react';

interface RfiManagementPanelProps {
  rfis: RfiRecord[];
  isLoading: boolean;
  activities: BfhlActivity[];
  onOpenUpload: () => void;
  onViewDocument: (rfi: RfiRecord) => void;
  onEditRfi: (rfi: RfiRecord) => void;
  onContinueToWorkEntry: (rfi: RfiRecord) => void;
}

export const RfiManagementPanel: React.FC<RfiManagementPanelProps> = ({
  rfis,
  isLoading,
  activities,
  onOpenUpload,
  onViewDocument,
  onEditRfi,
  onContinueToWorkEntry,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'LHS' | 'RHS' | 'BOTH'>('ALL');
  const [activityFilter, setActivityFilter] = useState<string>('ALL');

  const filteredRfis = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rfis.filter((r) => {
      if (dateFilter && r.submissionDate !== dateFilter) return false;
      if (sideFilter !== 'ALL' && r.side !== sideFilter) return false;
      if (activityFilter !== 'ALL' && r.activityId !== activityFilter) return false;
      if (q) {
        const chainageStr =
          r.fromChainageM != null && r.toChainageM != null
            ? `${r.fromChainageM} ${r.toChainageM} ${formatChainagePlus(
                r.fromChainageM
              )} ${formatChainagePlus(r.toChainageM)}`.toLowerCase()
            : '';
        const haystack = [
          r.rfiNumber,
          r.requestForInspection,
          r.activityShortName || '',
          r.descriptionOfWorks || '',
          chainageStr,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [rfis, searchTerm, dateFilter, sideFilter, activityFilter]);

  const resetFilters = () => {
    setSearchTerm('');
    setDateFilter('');
    setSideFilter('ALL');
    setActivityFilter('ALL');
  };

  const renderStatusBadge = (rfi: RfiRecord) => {
    const count = rfi.linkedWorkEntryIds?.length || 0;
    if (rfi.status === 'WORK_COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[10px]">
          <CheckCircle2 className="w-3 h-3" />
          <span>WORK COMPLETED ({count})</span>
        </span>
      );
    }
    if (rfi.status === 'LINKED_TO_WORK') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-bold text-[10px]">
          <Link2 className="w-3 h-3" />
          <span>LINKED ({count} {count === 1 ? 'Entry' : 'Entries'})</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-500/35 text-blue-300 font-bold text-[10px]">
        <Clock className="w-3 h-3" />
        <span>SUBMITTED</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-[#08101E] border border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 block">
            Search RFI / WBS Reference / Activity / Chainage
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="e.g. RFI/001, Tack Coat, 192+500..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl bg-[#141C2B] border border-white/15 text-xs text-white focus:outline-none focus:border-[#00E599]"
            />
          </div>
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 block">
            Submission Date
          </label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#141C2B] border border-white/15 text-xs text-white focus:outline-none focus:border-[#00E599]"
          />
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 block">
            Side
          </label>
          <select
            value={sideFilter}
            onChange={(e) => setSideFilter(e.target.value as any)}
            className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#141C2B] border border-white/15 text-xs text-white focus:outline-none focus:border-[#00E599]"
          >
            <option value="ALL">All Sides</option>
            <option value="LHS">LHS</option>
            <option value="RHS">RHS</option>
            <option value="BOTH">BOTH</option>
          </select>
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 block">
            Activity
          </label>
          <div className="flex items-center gap-2">
            <select
              value={activityFilter}
              onChange={(e) => setActivityFilter(e.target.value)}
              className="flex-1 min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#141C2B] border border-white/15 text-xs text-white focus:outline-none focus:border-[#00E599]"
            >
              <option value="ALL">All Activities</option>
              {activities.map((a) => (
                <option key={a._id} value={a._id}>
                  #{a.boqSNo} {a.shortName}
                </option>
              ))}
            </select>
            {(searchTerm || dateFilter || sideFilter !== 'ALL' || activityFilter !== 'ALL') && (
              <button
                type="button"
                onClick={resetFilters}
                title="Reset Filters"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* List / Table Container */}
      <div className="rounded-2xl bg-[#08101E] border border-white/10 overflow-hidden shadow-xl">
        <div className="px-4 py-3 border-b border-white/10 bg-[#0B1424] flex items-center justify-between text-xs">
          <span className="font-bold text-white flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-[#00E599]" />
            <span>Submitted RFI Register ({filteredRfis.length})</span>
          </span>
          <span className="text-[11px] text-slate-400">
            Click &ldquo;Continue Work Entry&rdquo; to prefill Morning Planned Work
          </span>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-400">Loading RFI records...</div>
        ) : filteredRfis.length === 0 ? (
          <div className="p-10 sm:p-14 text-center space-y-3">
            <FileText className="w-10 h-10 text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-white">No RFIs Found</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {rfis.length === 0
                ? 'Upload a Request for Inspection (PDF or image) to extract Page 1 details automatically and start daily work entry directly from the RFI.'
                : 'No RFI records match your active search or filter criteria.'}
            </p>
            <div>
              {rfis.length === 0 ? (
                <button
                  type="button"
                  onClick={onOpenUpload}
                  className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload First RFI</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 bg-[#0B1424] text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">RFI / WBS Reference</th>
                    <th className="py-3 px-4">Submission Date</th>
                    <th className="py-3 px-4">Activity / Request for Inspection</th>
                    <th className="py-3 px-4">Description of Works</th>
                    <th className="py-3 px-4">From – To Chainage</th>
                    <th className="py-3 px-4">Side</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  {filteredRfis.map((rfi) => (
                    <tr key={rfi._id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-white whitespace-nowrap">
                        <div>{rfi.rfiNumber}</div>
                        <div className="text-[10px] font-normal text-slate-400">
                          {rfi.originalDocument.pageCount > 1
                            ? `PDF (${rfi.originalDocument.pageCount}p • P1 extracted)`
                            : rfi.originalDocument.mimeType === 'application/pdf'
                            ? 'PDF (1p)'
                            : 'Image'}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div>{rfi.submissionDate}</div>
                        {rfi.inspectionDate && (
                          <div className="text-[10px] text-cyan-300">
                            Insp: {rfi.inspectionDate}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">
                          {rfi.activityShortName
                            ? `#${rfi.boqSNo} ${rfi.activityShortName}`
                            : rfi.requestForInspection}
                        </div>
                        {rfi.activityShortName && (
                          <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                            {rfi.requestForInspection}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 max-w-[240px]">
                        <p className="text-slate-300 line-clamp-2">
                          {rfi.descriptionOfWorks || '—'}
                        </p>
                      </td>

                      <td className="py-3 px-4 font-mono whitespace-nowrap text-cyan-300">
                        {rfi.fromChainageM != null && rfi.toChainageM != null
                          ? `Ch. ${formatChainagePlus(rfi.fromChainageM)} → ${formatChainagePlus(
                              rfi.toChainageM
                            )}`
                          : '—'}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap font-mono font-bold">
                        {rfi.side ? (
                          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                            {rfi.side}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div>{renderStatusBadge(rfi)}</div>
                        {rfi.comparisonSummary?.status && rfi.comparisonSummary.status !== 'NOT_APPLICABLE' && (
                          <div className="mt-1">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                                COMPARISON_STATUS_META[rfi.comparisonSummary.status].badgeClass
                              }`}
                            >
                              {COMPARISON_STATUS_META[rfi.comparisonSummary.status].label}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => onViewDocument(rfi)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          title="View Document"
                        >
                          <Eye className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Doc</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onEditRfi(rfi)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          title="View & Edit RFI"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-300" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onContinueToWorkEntry(rfi)}
                          className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-[#00E599]/20 to-[#00B377]/20 hover:from-[#00E599]/30 hover:to-[#00B377]/30 border border-[#00E599]/40 text-[#00E599] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Continue Work Entry</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="lg:hidden divide-y divide-white/10">
              {filteredRfis.map((rfi) => (
                <div key={rfi._id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-mono font-extrabold text-white">
                        {rfi.rfiNumber}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {rfi.submissionDate} • {rfi.side || 'Side N/A'}
                      </div>
                    </div>
                    <div className="text-right space-y-1">
                      <div>{renderStatusBadge(rfi)}</div>
                      {rfi.comparisonSummary?.status && rfi.comparisonSummary.status !== 'NOT_APPLICABLE' && (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                            COMPARISON_STATUS_META[rfi.comparisonSummary.status].badgeClass
                          }`}
                        >
                          {COMPARISON_STATUS_META[rfi.comparisonSummary.status].label}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-slate-100">
                      {rfi.activityShortName
                        ? `#${rfi.boqSNo} ${rfi.activityShortName}`
                        : rfi.requestForInspection}
                    </div>
                    {rfi.descriptionOfWorks && (
                      <p className="text-[11px] text-slate-400 line-clamp-2">
                        {rfi.descriptionOfWorks}
                      </p>
                    )}
                    {rfi.fromChainageM != null && rfi.toChainageM != null && (
                      <div className="text-[11px] font-mono text-cyan-300">
                        Ch. {formatChainagePlus(rfi.fromChainageM)} →{' '}
                        {formatChainagePlus(rfi.toChainageM)}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onViewDocument(rfi)}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-cyan-400" />
                      <span>View Doc</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditRfi(rfi)}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-amber-300" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onContinueToWorkEntry(rfi)}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#00E599] text-black text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Continue Work Entry</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
