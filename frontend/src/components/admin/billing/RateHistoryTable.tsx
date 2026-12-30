import React, { useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { BillingRateHistoryItem } from '../../../types/bfhl';
import { formatInr } from '../../../utils/formatters';
import { History, Loader2, Search } from 'lucide-react';

interface RateHistoryTableProps {
  initialActivityId?: string;
  refreshNonce: number;
}

export const RateHistoryTable: React.FC<RateHistoryTableProps> = ({
  initialActivityId = 'ALL',
  refreshNonce,
}) => {
  const { apiFetch } = useAuth();
  const [activityId, setActivityId] = useState(initialActivityId);
  const [search, setSearch] = useState('');
  const [history, setHistory] = useState<BillingRateHistoryItem[]>([]);
  const [activities, setActivities] = useState<
    { _id: string; boqSNo: string; shortName: string; unit: string }[]
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setActivityId(initialActivityId);
  }, [initialActivityId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (activityId !== 'ALL') params.set('activityId', activityId);
    if (search.trim()) params.set('search', search.trim());

    apiFetch(`/api/admin/billing/rates/history?${params.toString()}`)
      .then((res: any) => {
        if (!cancelled) {
          setHistory(res?.data?.history || []);
          setActivities(res?.data?.activitiesFilterOptions || []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiFetch, activityId, search, refreshNonce]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#070E18] border border-white/10">
        <div className="flex items-center gap-2 text-xs font-bold uppercase text-white">
          <History className="w-4 h-4 text-cyan-300" />
          <span>Immutable Rate Change History ({history.length})</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto min-w-0">
          <select
            value={activityId}
            onChange={(e) => setActivityId(e.target.value)}
            aria-label="Filter Rate History by Activity"
            className="w-full sm:w-64 min-w-0 max-w-full min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-[#040912] border border-white/15 text-xs text-white truncate"
          >
            <option value="ALL">All BOQ Activities</option>
            {activities.map((a) => (
              <option key={a._id} value={a._id}>
                {a.boqSNo}. {a.shortName} ({a.unit})
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-52 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search admin or reason..."
              className="w-full min-w-0 min-h-[40px] sm:min-h-0 pl-8 pr-3 py-1.5 rounded-lg bg-[#040912] border border-white/15 text-xs text-white"
            />
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs font-mono text-slate-300">
            <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" /> Loading Rate History...
          </div>
        ) : history.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-slate-400">
            No rate configuration changes recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                  <th className="py-2.5 px-3">BOQ Item</th>
                  <th className="py-2.5 px-3">Activity</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-3 text-right">Previous Rate</th>
                  <th className="py-2.5 px-3 text-right">New Rate</th>
                  <th className="py-2.5 px-3">Previous Effective</th>
                  <th className="py-2.5 px-3">New Effective</th>
                  <th className="py-2.5 px-3">Changed By</th>
                  <th className="py-2.5 px-3">Changed At</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Reason for Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {history.map((h) => (
                  <tr key={h._id} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-3 font-mono text-cyan-200">{h.boqSNo}</td>
                    <td className="py-2.5 px-3 font-bold text-white">{h.activityShortName}</td>
                    <td className="py-2.5 px-3 font-mono text-cyan-300">{h.unit}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-400">
                      {h.previousRateInr !== null ? formatInr(h.previousRateInr) : 'Initial Setup'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right font-bold text-[#00E599]">
                      {formatInr(h.newRateInr)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400">
                      {h.previousEffectiveDate || '-'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-white">{h.newEffectiveDate}</td>
                    <td className="py-2.5 px-3 text-slate-200">{h.changedByName}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(h.changedAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">{h.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
