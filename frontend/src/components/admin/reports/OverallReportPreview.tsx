import React, { useMemo } from 'react';
import { OverallReportResponse, WorkPhoto } from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { renderOverallCumulativeChartDataUrl } from './reportMapRenderer';

interface OverallReportPreviewProps {
  report: OverallReportResponse;
  onOpenLightbox: (entryId: string, photos: WorkPhoto[], initialIndex: number) => void;
}

export const OverallReportPreview: React.FC<OverallReportPreviewProps> = ({
  report,
  onOpenLightbox,
}) => {
  const ex = report.executiveSummary;
  const chartUrl = useMemo(
    () => renderOverallCumulativeChartDataUrl(report.dateTimeline),
    [report.dateTimeline]
  );

  const periodStr = `${report.appliedFilters.startDate || 'Start'} to ${
    report.appliedFilters.endDate || 'Latest'
  }`;

  const renderPageHeader = (pageNum: number, heading: string) => (
    <div className="bg-[#064E3B] text-white p-4 rounded-lg flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-200">
          {report.project.projectCode} • OVERALL PROJECT REPORT ({periodStr})
        </div>
        <h3 className="text-base font-black">{heading}</h3>
        <p className="text-[11px] text-emerald-100">
          {report.project.name} — {report.project.section} ({report.project.state})
        </p>
      </div>
      <div className="text-right font-mono text-xs bg-emerald-900/80 border border-emerald-400/40 px-2.5 py-1 rounded font-bold">
        Page {pageNum} of 6
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* ===================================================================
          PAGE 1: EXECUTIVE SUMMARY AND PROJECT KPIs
          =================================================================== */}
      <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl mx-auto p-6 sm:p-8 space-y-5 print:shadow-none print:border-0">
        {renderPageHeader(1, 'Page 1: Executive Summary & Project KPIs')}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
          <div className="p-3 rounded-lg bg-[#ECFDF5] border border-emerald-200">
            <span className="text-[10px] font-sans uppercase text-slate-600 block">
              Total Corridor Length
            </span>
            <strong className="text-lg text-[#064E3B]">
              {report.project.corridor.totalLengthKm.toFixed(3)} km
            </strong>
          </div>
          <div className="p-3 rounded-lg bg-[#ECFDF5] border border-emerald-200">
            <span className="text-[10px] font-sans uppercase text-slate-600 block">
              Total Work Entries
            </span>
            <strong className="text-lg text-[#064E3B]">{ex.totalEntries}</strong>
          </div>
          <div className="p-3 rounded-lg bg-[#ECFDF5] border border-emerald-200">
            <span className="text-[10px] font-sans uppercase text-slate-600 block">
              Verified Photo Evidence
            </span>
            <strong className="text-lg text-emerald-700">{ex.verifiedPhotoEntries}</strong>
          </div>
          <div className="p-3 rounded-lg bg-[#ECFDF5] border border-emerald-200">
            <span className="text-[10px] font-sans uppercase text-slate-600 block">
              BOQ Value Progress
            </span>
            <strong className="text-lg text-emerald-700">
              {ex.boqValueProgressPct.toFixed(2)}%
            </strong>
          </div>
        </div>

        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider">
            Segregated Unit Progress (Sqmt / Cum / MT Never Mixed)
          </h4>
          <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200 font-mono">
            <thead>
              <tr className="bg-emerald-100 text-[#064E3B]">
                <th className="p-2 border border-emerald-200 text-left">Unit</th>
                <th className="p-2 border border-emerald-200 text-right">BOQ Target</th>
                <th className="p-2 border border-emerald-200 text-right">Planned</th>
                <th className="p-2 border border-emerald-200 text-right">Achieved</th>
                <th className="p-2 border border-emerald-200 text-right">Balance</th>
                <th className="p-2 border border-emerald-200 text-right">Comp %</th>
                <th className="p-2 border border-emerald-200 text-right">Avg Daily</th>
                <th className="p-2 border border-emerald-200 text-left">Peak Output Day</th>
              </tr>
            </thead>
            <tbody>
              {ex.unitSummaries.map((u) => (
                <tr key={u.unit} className="odd:bg-white even:bg-[#ECFDF5]">
                  <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">{u.unit}</td>
                  <td className="p-2 border border-emerald-200 text-right">{formatQty(u.boqTargetQty)}</td>
                  <td className="p-2 border border-emerald-200 text-right">{formatQty(u.plannedQty)}</td>
                  <td className="p-2 border border-emerald-200 text-right font-bold text-emerald-700">
                    {formatQty(u.achievedQty)}
                  </td>
                  <td className="p-2 border border-emerald-200 text-right">{formatQty(u.balanceQty)}</td>
                  <td className="p-2 border border-emerald-200 text-right">{u.completionPct.toFixed(1)}%</td>
                  <td className="p-2 border border-emerald-200 text-right">{formatQty(u.avgDailyOutput)}</td>
                  <td className="p-2 border border-emerald-200">
                    {u.peakOutputDay
                      ? `${u.peakOutputDay.workDate} (${formatQty(u.peakOutputDay.achievedQty)} ${u.unit})`
                      : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="text-[11px] font-mono text-slate-600">
            Operational Days in Scope: <strong>{ex.operationalDaysCount}</strong> • Zero-Output Operational Days:{' '}
            <strong>{ex.zeroOutputDaysCount}</strong> • Uploaded Photos (Before/After):{' '}
            <strong>
              {ex.totalBeforeUploaded} / {ex.totalAfterUploaded}
            </strong>
          </div>
        </section>
      </article>

      {/* ===================================================================
          PAGE 2: ACTIVITY-WISE PROGRESS & BOQ COMPARISON
          =================================================================== */}
      <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl mx-auto p-6 sm:p-8 space-y-4 print:shadow-none print:border-0">
        {renderPageHeader(2, 'Page 2: Activity-Wise Progress & BOQ Comparison')}
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200">
            <thead>
              <tr className="bg-emerald-100 text-[#064E3B]">
                <th className="p-2 border border-emerald-200 text-left">BOQ</th>
                <th className="p-2 border border-emerald-200 text-left">Activity Short Name</th>
                <th className="p-2 border border-emerald-200 text-left">Unit</th>
                <th className="p-2 border border-emerald-200 text-right">BOQ Target</th>
                <th className="p-2 border border-emerald-200 text-right">Planned</th>
                <th className="p-2 border border-emerald-200 text-right">Achieved</th>
                <th className="p-2 border border-emerald-200 text-right">Balance</th>
                <th className="p-2 border border-emerald-200 text-right">BOQ Rem.</th>
                <th className="p-2 border border-emerald-200 text-right">BOQ %</th>
              </tr>
            </thead>
            <tbody>
              {report.activityBreakdown.map((a) => (
                <tr key={a.activityId} className="odd:bg-white even:bg-[#ECFDF5]">
                  <td className="p-1.5 border border-emerald-200 font-mono">{a.boqSNo}</td>
                  <td className="p-1.5 border border-emerald-200 font-semibold">{a.shortName}</td>
                  <td className="p-1.5 border border-emerald-200 font-mono">{a.unit}</td>
                  <td className="p-1.5 border border-emerald-200 font-mono text-right">{formatQty(a.boqTargetQty)}</td>
                  <td className="p-1.5 border border-emerald-200 font-mono text-right">{formatQty(a.plannedQty)}</td>
                  <td className="p-1.5 border border-emerald-200 font-mono text-right font-bold text-emerald-700">
                    {formatQty(a.achievedQty)}
                  </td>
                  <td className="p-1.5 border border-emerald-200 font-mono text-right">{formatQty(a.balanceQty)}</td>
                  <td className="p-1.5 border border-emerald-200 font-mono text-right">{formatQty(a.boqRemainingQty)}</td>
                  <td className="p-1.5 border border-emerald-200 font-mono text-right">{a.boqProgressPct.toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      {/* ===================================================================
          PAGE 3: DATE-WISE CUMULATIVE PROGRESS TIMELINE
          =================================================================== */}
      <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl mx-auto p-6 sm:p-8 space-y-4 print:shadow-none print:border-0">
        {renderPageHeader(3, 'Page 3: Date-Wise Cumulative Progress Timeline')}
        {chartUrl && (
          <img
            src={chartUrl}
            alt="Date-Wise Cumulative Progress Chart"
            className="w-full rounded-lg border border-emerald-200"
          />
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200 font-mono">
            <thead>
              <tr className="bg-emerald-100 text-[#064E3B]">
                <th className="p-2 border border-emerald-200 text-left">Work Date</th>
                <th className="p-2 border border-emerald-200 text-right">Entries</th>
                <th className="p-2 border border-emerald-200 text-right">Sqmt (Day / Cum)</th>
                <th className="p-2 border border-emerald-200 text-right">Cum (Day / Cum)</th>
                <th className="p-2 border border-emerald-200 text-right">MT (Day / Cum)</th>
                <th className="p-2 border border-emerald-200 text-center">Zero-Output Day</th>
              </tr>
            </thead>
            <tbody>
              {report.dateTimeline.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-slate-500">
                    No dates recorded in selected period.
                  </td>
                </tr>
              ) : (
                report.dateTimeline.map((d) => (
                  <tr key={d.workDate} className="odd:bg-white even:bg-[#ECFDF5]">
                    <td className="p-2 border border-emerald-200 font-bold">{d.workDate}</td>
                    <td className="p-2 border border-emerald-200 text-right">{d.entryCount}</td>
                    <td className="p-2 border border-emerald-200 text-right">
                      {formatQty(d.units.Sqmt.dailyAchieved)} / {formatQty(d.units.Sqmt.cumulativeAchieved)}
                    </td>
                    <td className="p-2 border border-emerald-200 text-right">
                      {formatQty(d.units.Cum.dailyAchieved)} / {formatQty(d.units.Cum.cumulativeAchieved)}
                    </td>
                    <td className="p-2 border border-emerald-200 text-right">
                      {formatQty(d.units.MT.dailyAchieved)} / {formatQty(d.units.MT.cumulativeAchieved)}
                    </td>
                    <td className="p-2 border border-emerald-200 text-center">
                      {d.isZeroOutputDay ? 'YES' : 'NO'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </article>

      {/* ===================================================================
          PAGE 4: CHAINAGE-WISE WORK EXECUTION REGISTER
          =================================================================== */}
      <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl mx-auto p-6 sm:p-8 space-y-4 print:shadow-none print:border-0">
        {renderPageHeader(4, 'Page 4: Chainage-Wise Work Execution Register')}
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200">
            <thead>
              <tr className="bg-emerald-100 text-[#064E3B]">
                <th className="p-2 border border-emerald-200 text-left">Date</th>
                <th className="p-2 border border-emerald-200 text-left">Activity</th>
                <th className="p-2 border border-emerald-200 text-left">Side/Lane</th>
                <th className="p-2 border border-emerald-200 text-left">Chainage</th>
                <th className="p-2 border border-emerald-200 text-right">Planned</th>
                <th className="p-2 border border-emerald-200 text-right">Achieved</th>
                <th className="p-2 border border-emerald-200 text-left">Status</th>
                <th className="p-2 border border-emerald-200 text-left">Team Lead</th>
              </tr>
            </thead>
            <tbody>
              {report.chainageRegister.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-slate-500">
                    No work entries found in selected filters.
                  </td>
                </tr>
              ) : (
                report.chainageRegister.map((r) => (
                  <tr key={r._id} className="odd:bg-white even:bg-[#ECFDF5]">
                    <td className="p-1.5 border border-emerald-200 font-mono">{r.workDate}</td>
                    <td className="p-1.5 border border-emerald-200 font-semibold">{r.activityShortName}</td>
                    <td className="p-1.5 border border-emerald-200 font-mono">{r.side}/{r.lane}</td>
                    <td className="p-1.5 border border-emerald-200 font-mono">
                      {formatChainagePlus(r.fromChainageM)} – {formatChainagePlus(r.toChainageM)}
                    </td>
                    <td className="p-1.5 border border-emerald-200 font-mono text-right">
                      {formatQty(r.plannedQty)} {r.unit}
                    </td>
                    <td className="p-1.5 border border-emerald-200 font-mono text-right font-bold text-emerald-700">
                      {formatQty(r.actualAchievedQty)} {r.unit}
                    </td>
                    <td className="p-1.5 border border-emerald-200 font-mono">{r.status}</td>
                    <td className="p-1.5 border border-emerald-200">{r.teamLeadName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </article>

      {/* ===================================================================
          PAGE 5: QUALITY ASSURANCE & CHECKLIST AUDIT MATRIX
          =================================================================== */}
      <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl mx-auto p-6 sm:p-8 space-y-4 print:shadow-none print:border-0">
        {renderPageHeader(5, 'Page 5: Quality Assurance & Checklist Audit Matrix')}
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200">
            <thead>
              <tr className="bg-emerald-100 text-[#064E3B]">
                <th className="p-2 border border-emerald-200 text-left">Date</th>
                <th className="p-2 border border-emerald-200 text-left">Activity</th>
                <th className="p-2 border border-emerald-200 text-left">Chainage</th>
                <th className="p-2 border border-emerald-200 text-left">Type / Layer</th>
                <th className="p-2 border border-emerald-200 text-center">YES / NO / NA</th>
                <th className="p-2 border border-emerald-200 text-left">Status</th>
                <th className="p-2 border border-emerald-200 text-right">Revisions</th>
              </tr>
            </thead>
            <tbody>
              {report.checklistAuditMatrix.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-slate-500">
                    No BC/DBM checklist-applicable work entries in selected filters.
                  </td>
                </tr>
              ) : (
                report.checklistAuditMatrix.map((c) => (
                  <tr key={c.entryId} className="odd:bg-white even:bg-[#ECFDF5]">
                    <td className="p-2 border border-emerald-200 font-mono">{c.workDate}</td>
                    <td className="p-2 border border-emerald-200 font-semibold">{c.activityShortName}</td>
                    <td className="p-2 border border-emerald-200 font-mono">
                      {formatChainagePlus(c.fromChainageM)} – {formatChainagePlus(c.toChainageM)}
                    </td>
                    <td className="p-2 border border-emerald-200 font-mono">
                      {c.checklistType} {c.layerNumber ? `(${c.layerNumber})` : ''}
                    </td>
                    <td className="p-2 border border-emerald-200 font-mono text-center">
                      {c.yesCount} / {c.noCount} / {c.naCount}
                    </td>
                    <td className="p-2 border border-emerald-200 font-mono font-bold text-emerald-700">
                      {c.status}
                    </td>
                    <td className="p-2 border border-emerald-200 font-mono text-right">{c.revisionsCount}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </article>

      {/* ===================================================================
          PAGE 6: BEFORE/AFTER WORK EVIDENCE GALLERY & SUMMARY
          =================================================================== */}
      <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl mx-auto p-6 sm:p-8 space-y-5 print:shadow-none print:border-0">
        {renderPageHeader(6, 'Page 6: Work Evidence Gallery & Report Summary')}

        {report.evidenceGallery.length === 0 ? (
          <div className="p-6 rounded-lg bg-[#ECFDF5] border border-emerald-200 text-center text-xs text-slate-600">
            No Before/After work photographs uploaded in the selected date range.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {report.evidenceGallery.slice(0, 9).map((g) => (
              <div
                key={g.photoId}
                className="border border-emerald-200 rounded-lg overflow-hidden bg-[#ECFDF5]"
              >
                <button
                  type="button"
                  onClick={() =>
                    onOpenLightbox(
                      g.entryId,
                      [
                        {
                          _id: g.photoId,
                          workEntryId: g.entryId,
                          photoType: g.photoType,
                          uploadStatus: 'UPLOADED',
                          url: g.url,
                          originalFileName: g.originalFileName,
                          evidenceCategory: g.evidenceCategory,
                          evidenceDescription: g.evidenceDescription,
                          capturedAt: g.capturedAt || undefined,
                          gpsLocation: g.gpsLocation,
                          gpsVerification: g.gpsVerification,
                        },
                      ],
                      0
                    )
                  }
                  className="w-full h-32 bg-slate-900 block cursor-pointer"
                >
                  <AuthenticatedImage
                    src={g.url}
                    alt={g.originalFileName}
                    className="w-full h-full object-cover"
                  />
                </button>
                <div className="p-2 text-[10px] font-mono space-y-0.5">
                  <div className="font-bold text-[#064E3B]">
                    {g.photoType} • {g.activityShortName}
                  </div>
                  <div>
                    {g.workDate} • Ch. {formatChainagePlus(g.fromChainageM)}
                  </div>
                  <div className="text-slate-600">
                    GPS: {g.gpsVerification?.verificationResult || 'PENDING_ALIGNMENT'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          {['Prepared By (MIS / Planning)', 'Checked By (QA / QC)', 'Approved By (Project Head)'].map(
            (role) => (
              <div
                key={role}
                className="p-3 rounded-lg border border-slate-300 bg-slate-50 text-xs space-y-4"
              >
                <div className="font-bold text-[#064E3B]">{role}</div>
                <div className="pt-2 border-t border-dashed border-slate-300 text-[11px] font-mono text-slate-600">
                  Signature / Date
                </div>
              </div>
            )
          )}
        </section>
      </article>
    </div>
  );
};
