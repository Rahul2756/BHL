import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { BfhlActivity, DailyWorkEntry } from '../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../utils/formatters';
import { StatusBadge, PhotoStatusBadge } from '../common/StatusBadge';
import { Search, RefreshCw, Eye, FileText } from 'lucide-react';

interface SubmissionHistoryViewProps {
  activities: BfhlActivity[];
  refreshSignal: number;
  onSelectEntry: (entry: DailyWorkEntry) => void;
}

export const SubmissionHistoryView: React.FC<SubmissionHistoryViewProps> = ({
  activities,
  refreshSignal,
  onSelectEntry,
}) => {
  const { apiFetch } = useAuth();
  const [entries, setEntries] = useState<DailyWorkEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [workDate, setWorkDate] = useState('');
  const [activityId, setActivityId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ limit: '50' });
    if (search.trim()) params.set('search', search.trim());
    if (workDate) params.set('workDate', workDate);
    if (activityId) params.set('activityId', activityId);
    if (statusFilter) params.set('status', statusFilter);

    try {
      const res = await apiFetch(`/api/work-entries?${params.toString()}`);
      setEntries(Array.isArray(res.data) ? res.data : []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, search, workDate, activityId, statusFilter]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshSignal]);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Submission History</h2>
            <p className="text-xs text-slate-500">
              View, inspect photos, edit with reason, and review audit history
            </p>
          </div>
          <button
            type="button"
            onClick={loadHistory}
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-600' : ''}`} />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search activity, BOQ, remarks..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
            />
          </div>

          <input
            type="date"
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
          />

          <select
            value={activityId}
            onChange={(e) => setActivityId(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white"
          >
            <option value="">All Activities</option>
            {activities.map((a) => (
              <option key={a._id} value={a._id}>
                {a.shortName} ({a.activityType})
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white"
          >
            <option value="">All Statuses</option>
            <option value="PLANNED">Planned</option>
            <option value="PARTIALLY_COMPLETED">Partial</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </div>
      </div>

      {/* Results */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading submissions...</div>
        ) : entries.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No matching submissions found</p>
            <p className="text-xs text-slate-500">Adjust filters or submit a Morning Planned entry.</p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Activity</th>
                    <th className="py-3 px-4">Chainage</th>
                    <th className="py-3 px-4">Side &amp; Lane</th>
                    <th className="py-3 px-4">Planned</th>
                    <th className="py-3 px-4">Actual</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Photos</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((entry) => (
                    <tr key={entry._id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">
                        {entry.workDate}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        <div>{entry.activityShortName}</div>
                        <div className="text-[11px] font-normal text-slate-500">
                          {entry.activityType} • BOQ {entry.boqSNo}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {formatChainagePlus(entry.fromChainageM)} → {formatChainagePlus(entry.toChainageM)}
                        <div className="text-[11px] text-slate-500">{entry.lengthM} m</div>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {entry.side} • {entry.lane}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {formatQty(entry.plannedQty, entry.unit)} {entry.unit}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-emerald-700">
                        {formatQty(entry.actualAchievedQty ?? 0, entry.unit)} {entry.unit}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={entry.status} />
                      </td>
                      <td className="py-3 px-4">
                        <PhotoStatusBadge
                          overallStatus={entry.photoSummary?.overallStatus}
                          beforeCount={entry.photoSummary?.beforeCount}
                          afterCount={entry.photoSummary?.afterCount}
                          beforeUnavailable={entry.photoSummary?.beforeUnavailable}
                          afterUnavailable={entry.photoSummary?.afterUnavailable}
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectEntry(entry)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Details</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {entries.map((entry) => (
                <button
                  key={entry._id}
                  type="button"
                  onClick={() => onSelectEntry(entry)}
                  className="w-full text-left p-4 space-y-2 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">{entry.activityShortName}</span>
                    <StatusBadge status={entry.status} />
                  </div>
                  <div className="text-xs font-mono text-slate-600">
                    {entry.workDate} • {entry.side} ({entry.lane}) •{' '}
                    {formatChainagePlus(entry.fromChainageM)} → {formatChainagePlus(entry.toChainageM)}
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono pt-1">
                    <span>
                      Plan: <strong>{formatQty(entry.plannedQty, entry.unit)}</strong> {entry.unit}
                    </span>
                    <span className="text-emerald-700">
                      Actual: <strong>{formatQty(entry.actualAchievedQty ?? 0, entry.unit)}</strong>{' '}
                      {entry.unit}
                    </span>
                  </div>
                  <PhotoStatusBadge
                    overallStatus={entry.photoSummary?.overallStatus}
                    beforeCount={entry.photoSummary?.beforeCount}
                    afterCount={entry.photoSummary?.afterCount}
                    beforeUnavailable={entry.photoSummary?.beforeUnavailable}
                    afterUnavailable={entry.photoSummary?.afterUnavailable}
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
