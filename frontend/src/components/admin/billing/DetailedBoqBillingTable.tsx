import React, { useState } from 'react';
import { AlertTriangle, Check, Edit3, Loader2, Save } from 'lucide-react';
import { DetailedBoqBillingPayload } from '../../../types/bfhl';

interface DetailedBoqBillingTableProps {
  detailedBoq: DetailedBoqBillingPayload;
  canEditRemarks?: boolean;
  initialRemarks?: Record<string, string>;
  onSaveRemarks?: (remarksMap: Record<string, string>) => Promise<void>;
  compact?: boolean;
}

const formatInr = (val: number | null | undefined) => {
  if (val === null || val === undefined) return 'Rate Not Configured';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
};

const formatQty = (val: number | null | undefined) => {
  if (val === null || val === undefined || val === 0) return '-';
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(val);
};

export const DetailedBoqBillingTable: React.FC<DetailedBoqBillingTableProps> = ({
  detailedBoq,
  canEditRemarks = false,
  initialRemarks,
  onSaveRemarks,
  compact = false,
}) => {
  const [onlyNonZero, setOnlyNonZero] = useState(false);
  const [editingRemarks, setEditingRemarks] = useState(false);
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = { ...(initialRemarks || {}) };
    for (const row of detailedBoq.rows) {
      if (map[row.activityId] === undefined) {
        map[row.activityId] = row.remarks || '';
      }
    }
    return map;
  });
  const [savingRemarks, setSavingRemarks] = useState(false);
  const [remarksSavedToast, setRemarksSavedToast] = useState(false);

  const visibleRows = onlyNonZero
    ? detailedBoq.rows.filter(
        (r) => r.thisBillQty > 0 || r.uptoPrevQty > 0 || r.uptoDateQty > 0
      )
    : detailedBoq.rows;

  const overrunRows = detailedBoq.rows.filter((r) => r.exceedsBoqTarget);

  const handleSave = async () => {
    if (!onSaveRemarks) return;
    setSavingRemarks(true);
    try {
      await onSaveRemarks(remarksMap);
      setEditingRemarks(false);
      setRemarksSavedToast(true);
      setTimeout(() => setRemarksSavedToast(false), 2500);
    } finally {
      setSavingRemarks(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Top toolbar + BOQ overrun alert */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyNonZero((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
              onlyNonZero
                ? 'bg-[#00E599]/15 border-[#00E599]/40 text-[#00E599]'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            {onlyNonZero ? 'Showing Active Items Only' : 'Show All 24 BOQ Items'}
          </button>

          {remarksSavedToast && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-semibold">
              <Check className="w-3.5 h-3.5" /> BOQ remarks saved
            </span>
          )}
        </div>

        {canEditRemarks && onSaveRemarks && (
          <div className="flex items-center gap-2">
            {!editingRemarks ? (
              <button
                type="button"
                onClick={() => setEditingRemarks(true)}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#00E599]" />
                <span>Edit BOQ Remarks</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setEditingRemarks(false)}
                  disabled={savingRemarks}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={savingRemarks}
                  className="px-3 py-1.5 rounded-lg bg-[#00E599] hover:bg-[#00d18b] text-[#041410] text-xs font-black inline-flex items-center gap-1.5"
                >
                  {savingRemarks ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Remarks</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {overrunRows.length > 0 && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-4 py-3 text-xs text-amber-100 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <span className="font-black text-amber-200">
              BOQ Target Quantity Exceeded ({overrunRows.length} item{overrunRows.length > 1 ? 's' : ''}):
            </span>{' '}
            {overrunRows
              .map(
                (r) =>
                  `${r.boqSNo} ${r.shortName} (Cumulative ${r.uptoDateQty.toLocaleString('en-IN')} ${r.unit} vs BOQ ${r.boqTargetQty.toLocaleString('en-IN')} ${r.unit}, Excess: +${r.excessQty.toLocaleString('en-IN')} ${r.unit})`
              )
              .join(' • ')}
          </div>
        </div>
      )}

      {/* Excel-Style Grouped Header Table */}
      <div className="overflow-x-auto rounded-xl border border-white/15 bg-[#070E18] print:bg-white print:text-black print:border-slate-400">
        <table className={`w-full border-collapse text-left ${compact ? 'text-[11px]' : 'text-xs'}`}>
          <thead>
            <tr className="bg-[#0D1B2E] text-slate-200 border-b border-white/15 print:bg-slate-200 print:text-black">
              <th rowSpan={2} className="px-2.5 py-2 border-r border-white/10 font-bold whitespace-nowrap">
                S.No.
              </th>
              <th rowSpan={2} className="px-3 py-2 border-r border-white/10 font-bold min-w-[240px]">
                Description of Item
              </th>
              <th rowSpan={2} className="px-2.5 py-2 border-r border-white/10 font-bold text-center whitespace-nowrap">
                Unit
              </th>
              <th rowSpan={2} className="px-2.5 py-2 border-r border-white/10 font-bold text-right whitespace-nowrap">
                Rate (₹)
              </th>
              <th
                colSpan={2}
                className="px-2.5 py-1.5 border-r border-b border-white/10 font-black text-center bg-sky-500/15 text-sky-200 print:bg-sky-100 print:text-black"
              >
                BOQ
              </th>
              <th
                colSpan={3}
                className="px-2.5 py-1.5 border-r border-b border-white/10 font-black text-center bg-emerald-500/15 text-emerald-200 print:bg-emerald-100 print:text-black"
              >
                Quantity
              </th>
              <th
                colSpan={3}
                className="px-2.5 py-1.5 border-r border-b border-white/10 font-black text-center bg-cyan-500/15 text-cyan-200 print:bg-cyan-100 print:text-black"
              >
                Amount (Rs.)
              </th>
              <th rowSpan={2} className="px-3 py-2 font-bold min-w-[150px]">
                Remarks
              </th>
            </tr>
            <tr className="bg-[#0B1728] text-[10px] uppercase tracking-wider text-slate-300 border-b border-white/15 print:bg-slate-100 print:text-black">
              <th className="px-2.5 py-1.5 border-r border-white/10 text-right whitespace-nowrap">Quantity</th>
              <th className="px-2.5 py-1.5 border-r border-white/10 text-right whitespace-nowrap">Amount (Rs.)</th>
              <th className="px-2.5 py-1.5 border-r border-white/10 text-right whitespace-nowrap">Upto Date Bill</th>
              <th className="px-2.5 py-1.5 border-r border-white/10 text-right whitespace-nowrap">Upto Previous Bill</th>
              <th className="px-2.5 py-1.5 border-r border-white/10 text-right whitespace-nowrap text-emerald-300">This Bill</th>
              <th className="px-2.5 py-1.5 border-r border-white/10 text-right whitespace-nowrap">Upto Date Bill</th>
              <th className="px-2.5 py-1.5 border-r border-white/10 text-right whitespace-nowrap">Upto Previous Bill</th>
              <th className="px-2.5 py-1.5 border-r border-white/10 text-right whitespace-nowrap text-cyan-300">This Bill</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-white/10">
            {visibleRows.map((row) => {
              const isHighlighted = row.thisBillQty > 0;
              return (
                <tr
                  key={row.activityId}
                  className={`${
                    row.exceedsBoqTarget
                      ? 'bg-amber-500/10'
                      : isHighlighted
                      ? 'bg-emerald-500/[0.06]'
                      : 'hover:bg-white/[0.03]'
                  } transition-colors`}
                >
                  <td className="px-2.5 py-2 border-r border-white/10 font-mono font-bold text-slate-200 whitespace-nowrap align-top">
                    {row.boqSNo}
                  </td>
                  <td className="px-3 py-2 border-r border-white/10 align-top">
                    <div className="font-bold text-white print:text-black flex flex-wrap items-center gap-1.5">
                      <span>{row.shortName}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-300 font-normal">
                        {row.activityType}
                      </span>
                      {row.exceedsBoqTarget && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 font-bold border border-amber-400/30">
                          BOQ Overrun +{formatQty(row.excessQty)}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 print:text-slate-700 mt-0.5 leading-snug">
                      {row.boqDescription}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-center font-mono text-slate-300 align-top">
                    {row.unit}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono align-top whitespace-nowrap">
                    {row.applicableRateInr !== null ? (
                      <div>
                        <span className="text-slate-200">{formatInr(row.applicableRateInr)}</span>
                        {typeof row.boqContractRateInr === 'number' &&
                          row.boqContractRateInr > 0 &&
                          row.boqContractRateInr !== row.applicableRateInr && (
                            <span className="block text-[9px] text-slate-400">
                              BOQ: {formatInr(row.boqContractRateInr)}
                            </span>
                          )}
                      </div>
                    ) : (
                      <div>
                        <span className="text-[10px] text-amber-300 font-semibold block">
                          Rate Not Configured
                        </span>
                        {typeof row.boqContractRateInr === 'number' && row.boqContractRateInr > 0 && (
                          <span className="text-[9px] text-slate-400 block">
                            BOQ: {formatInr(row.boqContractRateInr)}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono text-slate-200 align-top whitespace-nowrap">
                    {row.boqTargetQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono text-slate-300 align-top whitespace-nowrap">
                    {row.boqAmountInr !== null ? formatInr(row.boqAmountInr) : '-'}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono font-bold text-white align-top whitespace-nowrap">
                    {formatQty(row.uptoDateQty)}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono text-slate-300 align-top whitespace-nowrap">
                    {formatQty(row.uptoPrevQty)}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono font-black text-[#00E599] align-top whitespace-nowrap">
                    {formatQty(row.thisBillQty)}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono font-bold text-white align-top whitespace-nowrap">
                    {row.uptoDateAmountInr > 0 ? formatInr(row.uptoDateAmountInr) : '-'}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono text-slate-300 align-top whitespace-nowrap">
                    {row.uptoPrevAmountInr > 0 ? formatInr(row.uptoPrevAmountInr) : '-'}
                  </td>
                  <td className="px-2.5 py-2 border-r border-white/10 text-right font-mono font-black text-cyan-300 align-top whitespace-nowrap">
                    {row.thisBillAmountInr > 0 ? formatInr(row.thisBillAmountInr) : '-'}
                  </td>
                  <td className="px-2.5 py-2 align-top">
                    {editingRemarks ? (
                      <input
                        type="text"
                        value={remarksMap[row.activityId] ?? row.remarks ?? ''}
                        onChange={(e) =>
                          setRemarksMap((prev) => ({ ...prev, [row.activityId]: e.target.value }))
                        }
                        placeholder="Add BOQ remark..."
                        className="w-full px-2 py-1 rounded bg-[#050A12] border border-white/20 text-[11px] text-white focus:border-[#00E599] focus:outline-none"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-300">{row.remarks || '-'}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Unit-Separated Subtotals & Financial Grand Totals */}
          <tfoot className="bg-[#0B1728] border-t-2 border-emerald-500/35 font-mono text-xs print:bg-slate-200 print:text-black">
            {detailedBoq.unitTotals.map((ut) => (
              <tr key={ut.unit} className="border-b border-white/10 text-slate-200">
                <td colSpan={2} className="px-3 py-2 font-bold text-emerald-300">
                  Unit Subtotal — {ut.unit} (Quantities Not Mixed)
                </td>
                <td className="px-2.5 py-2 text-center font-bold">{ut.unit}</td>
                <td className="px-2.5 py-2 text-right text-slate-500">-</td>
                <td className="px-2.5 py-2 text-right font-bold">{ut.boqTargetQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</td>
                <td className="px-2.5 py-2 text-right">{formatInr(ut.boqAmountInr)}</td>
                <td className="px-2.5 py-2 text-right font-bold">{formatQty(ut.uptoDateQty)}</td>
                <td className="px-2.5 py-2 text-right">{formatQty(ut.uptoPrevQty)}</td>
                <td className="px-2.5 py-2 text-right font-black text-[#00E599]">{formatQty(ut.thisBillQty)}</td>
                <td className="px-2.5 py-2 text-right font-bold">{formatInr(ut.uptoDateAmountInr)}</td>
                <td className="px-2.5 py-2 text-right">{formatInr(ut.uptoPrevAmountInr)}</td>
                <td className="px-2.5 py-2 text-right font-black text-cyan-300">{formatInr(ut.thisBillAmountInr)}</td>
                <td />
              </tr>
            ))}
            <tr className="bg-emerald-500/10 text-white font-black">
              <td colSpan={4} className="px-3 py-2.5 uppercase tracking-wide">
                Grand Financial Total (INR) — BOQ &amp; Billed Values
              </td>
              <td className="px-2.5 py-2.5 text-right text-slate-400">N/A</td>
              <td className="px-2.5 py-2.5 text-right">{formatInr(detailedBoq.financialTotals.boqTotalConfiguredAmountInr)}</td>
              <td className="px-2.5 py-2.5 text-right text-slate-400">N/A</td>
              <td className="px-2.5 py-2.5 text-right text-slate-400">N/A</td>
              <td className="px-2.5 py-2.5 text-right text-slate-400">N/A</td>
              <td className="px-2.5 py-2.5 text-right text-white">{formatInr(detailedBoq.financialTotals.uptoDateAmountInr)}</td>
              <td className="px-2.5 py-2.5 text-right text-slate-200">{formatInr(detailedBoq.financialTotals.uptoPrevAmountInr)}</td>
              <td className="px-2.5 py-2.5 text-right text-[#00E599] text-sm">{formatInr(detailedBoq.financialTotals.thisBillAmountInr)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
