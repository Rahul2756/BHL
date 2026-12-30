import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { WhatsAppSummaryResponse } from '../../../types/bfhl';
import { formatQty } from '../../../utils/formatters';
import {
  Check,
  Copy,
  Download,
  Loader2,
  MessageSquareText,
  RefreshCw,
} from 'lucide-react';

interface WhatsAppSummaryPanelProps {
  refreshNonce: number;
}

export const WhatsAppSummaryPanel: React.FC<WhatsAppSummaryPanelProps> = ({ refreshNonce }) => {
  const { apiFetch } = useAuth();
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [data, setData] = useState<WhatsAppSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadSummary = useCallback(
    async (dateOverride?: string) => {
      setLoading(true);
      setError(null);
      try {
        const d = dateOverride ?? selectedDate;
        const qs = d ? `?date=${encodeURIComponent(d)}` : '';
        const res = await apiFetch(`/api/admin/whatsapp-summary${qs}`);
        const payload = res.data as WhatsAppSummaryResponse;
        setData(payload);
        if (!d && payload.reportDate) {
          setSelectedDate(payload.reportDate);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load WhatsApp Daily Summary.');
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, selectedDate]
  );

  useEffect(() => {
    loadSummary();
  }, [loadSummary, refreshNonce]);

  const handleCopy = async () => {
    if (!data?.whatsappText) return;
    await navigator.clipboard.writeText(data.whatsappText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleExportCsv = () => {
    if (!data) return;
    const headers = ['Seq', 'Activity', 'BOQ S.No.', 'Unit', 'Today Qty', 'Cumulative Qty', 'BOQ Qty', '% Done'];
    const lines = [
      headers.join(','),
      ...data.activityRows.map((r) =>
        [
          r.seq,
          `"${r.label.replace(/"/g, '""')}"`,
          r.boqSNo,
          r.unit,
          r.todayQty,
          r.cumulativeQty,
          r.boqTargetQty,
          `${r.percentDone}%`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BFHL_WhatsApp_Summary_${data.reportDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div className="p-10 rounded-2xl bg-[#070E18] border border-white/10 flex items-center justify-center gap-2 text-xs font-mono text-slate-300">
        <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
        <span>Generating BFHL WhatsApp Daily Progress Summary...</span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
        {error}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="p-4 rounded-2xl bg-[#070E18] border border-emerald-500/25 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-[#00E599]" />
            <h3 className="text-sm sm:text-base font-black text-white">
              BFHL Baharampore Bypass Rectification — Daily Progress Summary
            </h3>
          </div>
          <p className="text-[11px] font-mono text-slate-400 mt-0.5">
            {data.project.corridorText} • {data.project.state} •{' '}
            {data.project.schedule.isConfigured
              ? `Time Elapsed: ${data.project.schedule.timeElapsedPct}% vs Work Done: ${data.kpis.overallProgressPct}% (${data.project.schedule.statusLabel})`
              : 'Schedule Dates Not Configured'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="WhatsApp Summary Report Date"
            value={selectedDate || data.reportDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              loadSummary(e.target.value);
            }}
            className="px-3 py-1.5 rounded-xl bg-[#040912] border border-white/15 text-xs font-mono text-white"
          >
            {(data.availableDates.length > 0 ? data.availableDates : [data.reportDate]).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 rounded-xl bg-[#00E599] hover:bg-[#00d18b] text-[#041410] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied for WhatsApp' : 'Copy WhatsApp Text'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-300" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => loadSummary(selectedDate)}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 cursor-pointer"
            title="Refresh Summary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00E599]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Executive WhatsApp KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10">
          <div className="text-[10px] font-mono uppercase text-slate-400">
            Today&apos;s Value ({data.reportDate})
          </div>
          <div className="text-2xl font-black text-[#00E599] font-mono mt-1">
            ₹{data.kpis.todayValueLakh.toFixed(2)} Lakh
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            {data.kpis.todayEntriesCount} DPR entries logged
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10">
          <div className="text-[10px] font-mono uppercase text-slate-400">Cumulative Value</div>
          <div className="text-2xl font-black text-cyan-300 font-mono mt-1">
            ₹{data.kpis.cumulativeValueLakh.toFixed(2)} Lakh
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            {data.kpis.totalExecutedEntriesToDate} entries up to {data.reportDate}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10">
          <div className="text-[10px] font-mono uppercase text-slate-400">Overall BOQ Progress</div>
          <div className="text-2xl font-black text-white font-mono mt-1">
            {data.kpis.overallProgressPct.toFixed(2)}%
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            BOQ Base: ₹{(data.kpis.totalBoqValueInr / 10000000).toFixed(2)} Cr
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10">
          <div className="text-[10px] font-mono uppercase text-slate-400">Schedule Status</div>
          <div className="text-lg font-black text-amber-300 font-mono mt-1">
            {data.project.schedule.statusLabel}
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            {data.project.schedule.isConfigured
              ? `${data.project.schedule.startDate} → ${data.project.schedule.targetCompletionDate}`
              : 'Not Configured'}
          </div>
        </div>
      </div>

      {/* Main Layout: Activity Sequence Table + Shareable WhatsApp Text */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 bg-[#040912] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-white">
              Activity-Wise Progress (Site Sequence)
            </h4>
            <span className="text-[10px] font-mono text-amber-300">{data.tackCoatSharedNote}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                  <th className="py-2 px-3">Seq</th>
                  <th className="py-2 px-3 min-w-[210px]">Activity</th>
                  <th className="py-2 px-3">BOQ</th>
                  <th className="py-2 px-3">Unit</th>
                  <th className="py-2 px-3 text-right">Today</th>
                  <th className="py-2 px-3 text-right">Cumulative</th>
                  <th className="py-2 px-3 text-right">BOQ Qty</th>
                  <th className="py-2 px-3 text-right">% Done</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.activityRows.map((r) => (
                  <tr
                    key={`${r.seq}-${r.label}`}
                    className={r.todayQty > 0 ? 'bg-emerald-500/[0.06]' : 'hover:bg-white/[0.02]'}
                  >
                    <td className="py-2 px-3 font-mono text-slate-400">{r.seq}</td>
                    <td className="py-2 px-3 font-semibold text-white">{r.label}</td>
                    <td className="py-2 px-3 font-mono text-cyan-300">{r.boqSNo}</td>
                    <td className="py-2 px-3 font-mono text-slate-300">{r.unit}</td>
                    <td className="py-2 px-3 font-mono text-right font-bold text-[#00E599]">
                      {formatQty(r.todayQty)}
                    </td>
                    <td className="py-2 px-3 font-mono text-right text-white">
                      {formatQty(r.cumulativeQty)}
                    </td>
                    <td className="py-2 px-3 font-mono text-right text-slate-300">
                      {formatQty(r.boqTargetQty)}
                    </td>
                    <td className="py-2 px-3 font-mono text-right font-bold text-cyan-200">
                      {r.percentDone.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* WhatsApp Shareable Preview */}
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#070E18] border border-emerald-500/25 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-[#00E599]">
                WhatsApp Message Preview
              </h4>
              <button
                type="button"
                onClick={handleCopy}
                className="text-[11px] font-bold text-cyan-300 hover:underline cursor-pointer"
              >
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-[#040912] border border-white/10 text-[11px] font-mono text-slate-200 whitespace-pre-wrap break-words max-h-[360px] overflow-y-auto leading-relaxed">
              {data.whatsappText}
            </pre>
          </div>

          <div className="rounded-2xl bg-[#070E18] border border-white/10 p-4 space-y-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-white">
              Today&apos;s Work Details ({data.todayWorkDetails.length})
            </h4>
            {data.todayWorkDetails.length === 0 ? (
              <p className="text-xs text-slate-400 font-mono">
                No entries executed on {data.reportDate}.
              </p>
            ) : (
              <div className="space-y-2">
                {data.todayWorkDetails.map((w) => (
                  <div
                    key={w.workEntryId}
                    className="p-2.5 rounded-xl bg-[#040912] border border-white/10 text-[11px] space-y-0.5"
                  >
                    <div className="flex items-center justify-between font-bold text-white">
                      <span>
                        [{w.boqSNo}] {w.activityLabel}
                      </span>
                      <span className="font-mono text-[#00E599]">
                        {formatQty(w.qty)} {w.unit}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {w.side} ({w.lane}) • {w.fromChainageText} → {w.toChainageText} ({w.lengthM}m
                      {w.avgWidthM ? ` × ${w.avgWidthM}m` : ''}
                      {w.thicknessMm ? ` × ${w.thicknessMm}mm` : ''}) • {w.teamLeadName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
