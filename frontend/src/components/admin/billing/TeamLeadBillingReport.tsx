import React from 'react';
import { BillingReportsResponse } from '../../../types/bfhl';
import { formatInr, formatQty } from '../../../utils/formatters';

interface TeamLeadBillingReportProps {
  teamLeadReport: BillingReportsResponse['teamLeadReport'];
}

export const TeamLeadBillingReport: React.FC<TeamLeadBillingReportProps> = ({
  teamLeadReport,
}) => {
  return (
    <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
      <div className="px-4 py-3 bg-[#040912] border-b border-white/10">
        <h4 className="text-xs font-black uppercase tracking-wider text-white">
          D. Team Lead-Wise Billing Report ({teamLeadReport.length} Active Accounts)
        </h4>
        <p className="text-[11px] text-slate-400">
          Includes all active Team Leads, including zero-billable submission accounts.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
              <th className="py-2.5 px-3">Team Lead Name</th>
              <th className="py-2.5 px-3 text-right">Actual Submissions</th>
              <th className="py-2.5 px-3 min-w-[300px]">Activity-Wise Qty &amp; Calculated Amount</th>
              <th className="py-2.5 px-3 text-right">Total Calculated Work Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {teamLeadReport.map((tl) => (
              <tr key={tl.teamLeadId} className="hover:bg-white/[0.03]">
                <td className="py-2.5 px-3">
                  <div className="font-bold text-white">{tl.fullName}</div>
                  <div className="text-[10px] font-mono text-slate-400">@{tl.username}</div>
                </td>
                <td className="py-2.5 px-3 font-mono text-right font-bold text-white">
                  {tl.actualSubmissionsCount}
                </td>
                <td className="py-2.5 px-3">
                  {tl.activities.length === 0 ? (
                    <span className="text-[11px] font-mono text-slate-500">
                      No billable submissions
                    </span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {tl.activities.map((a) => (
                        <span
                          key={`${tl.teamLeadId}-${a.boqSNo}`}
                          className="px-2 py-0.5 rounded bg-[#040912] border border-white/10 text-[11px] font-mono text-slate-200"
                        >
                          {a.boqSNo}. {a.activityShortName}: {formatQty(a.qty)} {a.unit} →{' '}
                          <strong className="text-[#00E599]">{formatInr(a.amountInr)}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="py-2.5 px-3 font-mono text-right font-black text-[#00E599]">
                  {formatInr(tl.totalWorkValueInr)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
