import React from 'react';
import { BillingReportsResponse } from '../../../types/bfhl';
import { formatInr, formatQty } from '../../../utils/formatters';

interface ActivityBillingReportProps {
  activityReport: BillingReportsResponse['activityReport'];
}

export const ActivityBillingReport: React.FC<ActivityBillingReportProps> = ({
  activityReport,
}) => {
  return (
    <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
      <div className="px-4 py-3 bg-[#040912] border-b border-white/10">
        <h4 className="text-xs font-black uppercase tracking-wider text-white">
          C. Activity-Wise Billing Report (24 BOQ Items • Units Never Mixed)
        </h4>
        <p className="text-[11px] text-slate-400">
          Shows Actual Achieved Qty, Applicable Billing Rate, Total Work Value, and Remaining BOQ Qty per item.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
              <th className="py-2.5 px-3">BOQ Item</th>
              <th className="py-2.5 px-3 min-w-[200px]">Activity Name</th>
              <th className="py-2.5 px-3">Unit</th>
              <th className="py-2.5 px-3 text-right">BOQ Target</th>
              <th className="py-2.5 px-3 text-right">Actual Achieved</th>
              <th className="py-2.5 px-3 text-right">Applicable Rate (₹)</th>
              <th className="py-2.5 px-3 text-right">Total Work Value (₹)</th>
              <th className="py-2.5 px-3 text-right">Remaining BOQ Qty</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {activityReport.map((a) => (
              <tr key={a.activityId} className="hover:bg-white/[0.03]">
                <td className="py-2 px-3 font-mono text-cyan-200">{a.boqSNo}</td>
                <td className="py-2 px-3 font-semibold text-white">
                  {a.shortName}
                  <span className="block text-[10px] font-normal text-slate-400">
                    {a.activityType} • {a.entryCount} entries
                  </span>
                </td>
                <td className="py-2 px-3 font-mono text-cyan-300">{a.unit}</td>
                <td className="py-2 px-3 font-mono text-right text-slate-300">
                  {formatQty(a.boqTargetQty)}
                </td>
                <td className="py-2 px-3 font-mono text-right text-white font-bold">
                  {formatQty(a.actualAchievedQty)}
                </td>
                <td className="py-2 px-3 font-mono text-right">
                  {a.applicableRateInr !== null ? (
                    <span className="text-slate-200">{formatInr(a.applicableRateInr)}</span>
                  ) : (
                    <span className="text-amber-300 text-[11px]">Rate Not Configured</span>
                  )}
                </td>
                <td className="py-2 px-3 font-mono text-right font-bold text-[#00E599]">
                  {formatInr(a.totalWorkValueInr)}
                </td>
                <td className="py-2 px-3 font-mono text-right text-cyan-200">
                  {formatQty(a.remainingBoqQty)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
