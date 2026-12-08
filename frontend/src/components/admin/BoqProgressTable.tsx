import React, { useMemo, useState } from 'react';
import { ExecutiveActivityProgressItem } from '../../types/bfhl';
import { formatInr, formatQty } from '../../utils/formatters';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Search,
} from 'lucide-react';

interface BoqProgressTableProps {
  activities: ExecutiveActivityProgressItem[];
}

type SortField =
  | 'displayOrder'
  | 'shortName'
  | 'activityType'
  | 'unit'
  | 'boqTargetQty'
  | 'plannedQty'
  | 'achievedQty'
  | 'dailyPendingQty'
  | 'boqRemainingQty'
  | 'boqProgressPct';

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const BoqProgressTable: React.FC<BoqProgressTableProps> = ({ activities }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortField, setSortField] = useState<SortField>('displayOrder');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showOnlyMatchedFilter, setShowOnlyMatchedFilter] = useState(false);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'displayOrder' || field === 'shortName' ? 'asc' : 'desc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = activities
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (showOnlyMatchedFilter && !item.matchesFilter) return false;
        if (!q) return true;
        return (
          item.boqSNo.toLowerCase().includes(q) ||
          item.shortName.toLowerCase().includes(q) ||
          item.boqDescription.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q)
        );
      });

    list.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortField === 'displayOrder') {
        return (a.idx - b.idx) * mul;
      }
      const va = a.item[sortField];
      const vb = b.item[sortField];
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * mul;
      }
      return String(va).localeCompare(String(vb)) * mul;
    });

    return list.map((x) => x.item);
  }, [activities, searchTerm, sortField, sortDir, showOnlyMatchedFilter]);

  const handleExportCsv = () => {
    const headers = [
      'BOQ S.No',
      'Activity Code',
      'Activity Name',
      'Activity Type',
      'Unit',
      'Unit Rate (INR)',
      'BOQ Target Qty',
      'Planned Qty',
      'Achieved Qty',
      'Daily Pending Qty',
      'BOQ Remaining Qty',
      'Over Execution Qty',
      'BOQ Progress (%)',
      'Achieved Value (INR)',
      'Measurement Rule Status',
    ];

    const rows = filteredAndSorted.map((a) => [
      a.boqSNo,
      a.code,
      a.shortName,
      a.activityType,
      a.unit,
      a.unitRate,
      a.boqTargetQty,
      a.plannedQty,
      a.achievedQty,
      a.dailyPendingQty,
      a.boqRemainingQty,
      a.overExecutionQty,
      a.boqProgressPct.toFixed(2),
      a.achievedValueInr,
      a.measurementRuleStatus,
    ]);

    const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BFHL_NH12_BOQ_Progress_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const renderSortHeader = (label: string, field: SortField, alignRight = false) => (
    <th className={`px-3 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 ${alignRight ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        onClick={() => handleSort(field)}
        className={`inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer ${
          sortField === field ? 'text-[#00E599]' : ''
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="w-3 h-3" />
      </button>
    </th>
  );

  return (
    <section className="rounded-2xl bg-[#08101E] border border-white/10 shadow-xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#00E599]" />
            <span>Detailed BOQ Progress Table (All {activities.length} Active Items)</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Unique by BOQ Activity ID &amp; S.No • Units kept separate (Sqmt / Cum / MT) • Over-execution tracked
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search BOQ S.No or activity..."
              aria-label="Search BOQ activities"
              className="pl-8 pr-3 py-1.5 rounded-xl bg-[#0D1628] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00E599] w-52"
            />
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
            <input
              type="checkbox"
              checked={showOnlyMatchedFilter}
              onChange={(e) => setShowOnlyMatchedFilter(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-[#00E599]"
            />
            <span>Filter Match Only</span>
          </label>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] hover:from-[#00F5A3] hover:to-[#00C583] text-black font-extrabold text-xs cursor-pointer shadow"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#050A14] border-b border-white/10">
              {renderSortHeader('BOQ S.No', 'displayOrder')}
              {renderSortHeader('Activity Name', 'shortName')}
              {renderSortHeader('Type', 'activityType')}
              {renderSortHeader('Unit', 'unit')}
              {renderSortHeader('BOQ Target', 'boqTargetQty', true)}
              {renderSortHeader('Planned Qty', 'plannedQty', true)}
              {renderSortHeader('Achieved Qty', 'achievedQty', true)}
              {renderSortHeader('Daily Pending', 'dailyPendingQty', true)}
              {renderSortHeader('BOQ Remaining', 'boqRemainingQty', true)}
              {renderSortHeader('BOQ Progress %', 'boqProgressPct', true)}
              <th className="px-3 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Measurement Rule
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-xs">
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-4 py-10 text-center text-slate-400">
                  No BOQ activities match your search/filter criteria.
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((act) => {
                const isMain = act.activityType === 'Main';
                const confirmed = act.measurementRuleStatus === 'CONFIRMED_BY_BOQ';
                const pctWidth = Math.min(100, act.boqProgressPct);

                return (
                  <tr
                    key={act.activityId}
                    className={`hover:bg-white/[0.03] transition-colors ${
                      !act.matchesFilter ? 'opacity-45' : ''
                    }`}
                  >
                    <td className="px-3 py-3 font-mono font-bold text-[#00E599] whitespace-nowrap">
                      {act.boqSNo}
                    </td>
                    <td className="px-3 py-3 max-w-[260px]">
                      <div className="font-bold text-white leading-snug">{act.shortName}</div>
                      <div
                        className="text-[10px] text-slate-400 truncate mt-0.5"
                        title={act.boqDescription}
                      >
                        {act.boqDescription}
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          isMain
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                        }`}
                      >
                        {act.activityType}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-300 whitespace-nowrap">{act.unit}</td>
                    <td className="px-3 py-3 font-mono text-right text-white font-semibold whitespace-nowrap">
                      <div>{formatQty(act.boqTargetQty, act.unit)}</div>
                      <div className="text-[10px] text-slate-500">{formatInr(act.boqAmountInr, 0)}</div>
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-blue-300 whitespace-nowrap">
                      {formatQty(act.plannedQty, act.unit)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right font-bold text-[#00E599] whitespace-nowrap">
                      {formatQty(act.achievedQty, act.unit)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-amber-300 whitespace-nowrap">
                      {formatQty(act.dailyPendingQty, act.unit)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-slate-200 whitespace-nowrap">
                      <div>{formatQty(act.boqRemainingQty, act.unit)}</div>
                      {act.isOverExecuted && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 mt-0.5">
                          <AlertTriangle className="w-3 h-3" /> +{formatQty(act.overExecutionQty, act.unit)} Over
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-right min-w-[125px]">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              act.isOverExecuted ? 'bg-amber-400' : 'bg-[#00E599]'
                            }`}
                            style={{ width: `${pctWidth}%` }}
                          />
                        </div>
                        <span
                          className={`font-bold ${
                            act.isOverExecuted ? 'text-amber-300' : 'text-white'
                          }`}
                        >
                          {act.boqProgressPct.toFixed(2)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {confirmed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Confirmed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
                          <Clock className="w-3 h-3" /> Pending Confirmation
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
