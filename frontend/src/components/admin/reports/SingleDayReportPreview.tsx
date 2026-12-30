import React from 'react';
import { SingleDayReportEntry, SingleDayReportResponse, WorkPhoto } from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { ReportGisMiniMap } from './ReportGisMiniMap';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileWarning,
  Maximize2,
  Route,
} from 'lucide-react';

interface SingleDayReportPreviewProps {
  report: SingleDayReportResponse;
  selectedEntryIndex: number;
  onSelectEntryIndex: (idx: number) => void;
  onOpenLightbox: (entryId: string, photos: WorkPhoto[], initialIndex: number) => void;
}

export const SingleDayReportPreview: React.FC<SingleDayReportPreviewProps> = ({
  report,
  selectedEntryIndex,
  onSelectEntryIndex,
  onOpenLightbox,
}) => {
  const entries = report.entries;

  if (entries.length === 0) {
    return (
      <div className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl mx-auto p-8 text-center space-y-2">
        <div className="bg-[#064E3B] text-white px-4 py-3 rounded-lg font-bold text-sm">
          {report.project.name} — Single Day Work Completion Report ({report.selectedDate})
        </div>
        <p className="text-sm text-slate-600 pt-4">
          No work entries recorded on <strong>{report.selectedDate}</strong> under active filters.
        </p>
      </div>
    );
  }

  const safeIdx = Math.min(selectedEntryIndex, entries.length - 1);
  const entry: SingleDayReportEntry = entries[safeIdx];
  const totalPages = entry.checklist ? 4 : 2;
  const allUploadedPhotos = [...entry.beforePhotos, ...entry.afterPhotos];

  const renderPhotoCard = (photo: WorkPhoto, stage: 'BEFORE' | 'AFTER') => {
    const gps = photo.gpsVerification;
    const idx = allUploadedPhotos.findIndex((p) => p._id === photo._id);
    return (
      <div
        key={photo._id}
        className="border border-emerald-200 rounded-lg overflow-hidden bg-white"
      >
        <button
          type="button"
          onClick={() => onOpenLightbox(entry._id, allUploadedPhotos, idx >= 0 ? idx : 0)}
          className="relative w-full h-36 bg-slate-900 block group cursor-pointer bfhl-no-print-btn"
        >
          <AuthenticatedImage
            src={photo.url || ''}
            alt={photo.originalFileName || stage}
            className="w-full h-full object-cover"
          />
          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
            <Maximize2 className="w-3 h-3" /> Zoom
          </span>
        </button>
        <div className="p-2 text-[10px] font-mono space-y-0.5 bg-[#ECFDF5] text-slate-800">
          <div className="font-bold text-[#064E3B] flex items-center justify-between">
            <span>{photo.evidenceCategory || 'Site Evidence'}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                gps?.verificationResult === 'VERIFIED'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-amber-100 text-amber-800 border border-amber-300'
              }`}
            >
              {gps?.verificationResult === 'OUT_OF_RANGE_TESTING_ONLY'
                ? 'OUT_OF_RANGE – TESTING ONLY'
                : gps?.verificationResult || 'PENDING_ALIGNMENT'}
            </span>
          </div>
          <div>
            Verified Ch.: <strong>{gps?.matchedChainageText || 'Pending Alignment'}</strong> • Offset:{' '}
            <strong>
              {gps?.distanceFromAlignmentM != null ? `${gps.distanceFromAlignmentM} m` : 'N/A'}
            </strong>
          </div>
          <div>
            GPS:{' '}
            {photo.gpsLocation
              ? `${photo.gpsLocation.latitude.toFixed(5)}, ${photo.gpsLocation.longitude.toFixed(5)} (±${
                  photo.gpsLocation.accuracyM != null ? Math.round(photo.gpsLocation.accuracyM) : '?'
                } m)`
              : 'Unavailable'}
          </div>
          <div className="text-slate-600">
            Captured:{' '}
            {photo.capturedAt ? new Date(photo.capturedAt).toLocaleString() : 'N/A'}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Entry Switcher if multiple entries exist on date */}
      {entries.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#070E18] border border-emerald-500/30 text-xs bfhl-no-print">
          <span className="font-bold text-[#00E599]">
            {entries.length} Work Entries Recorded on {report.selectedDate} (PDF exports all {entries.length} entries):
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {entries.map((e, i) => (
              <button
                key={e._id}
                type="button"
                onClick={() => onSelectEntryIndex(i)}
                className={`px-3 py-1.5 rounded-lg font-mono font-bold transition cursor-pointer ${
                  i === safeIdx
                    ? 'bg-[#00E599] text-black'
                    : 'bg-[#040912] border border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                #{i + 1}: {e.activityShortName} ({e.side} {formatChainagePlus(e.fromChainageM)})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================
          A4 PAGE 1 – PROJECT & WORK EXECUTION OVERVIEW
          =================================================================== */}
      <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl w-full min-w-0 overflow-hidden mx-auto p-4 sm:p-8 space-y-5 print:shadow-none print:border-0">
        {/* Project Header */}
        <div className="bg-[#064E3B] text-white p-4 rounded-lg flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-200">
              {report.project.projectCode} • SINGLE DAY WORK COMPLETION REPORT
            </div>
            <h3 className="text-lg font-black">{report.project.name}</h3>
            <p className="text-xs text-emerald-100">
              {report.project.section} • {report.project.state} • Corridor Ch.{' '}
              {formatChainagePlus(report.project.corridor.startChainageM)} –{' '}
              {formatChainagePlus(report.project.corridor.endChainageM)}
            </p>
          </div>
          <div className="text-right font-mono text-xs">
            <div className="bg-emerald-900/80 border border-emerald-400/40 px-2.5 py-1 rounded font-bold">
              Date: {report.selectedDate}
            </div>
            <div className="text-[10px] text-emerald-200 mt-1">
              Page 1 of {totalPages} (Entry #{safeIdx + 1})
            </div>
          </div>
        </div>

        {/* Section Overview */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider">
            1. Section &amp; Activity Overview
          </h4>
          <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200">
            <tbody>
              <tr className="bg-[#ECFDF5]">
                <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">BOQ Item &amp; Activity</td>
                <td className="p-2 border border-emerald-200 font-semibold">
                  {entry.boqSNo}. {entry.activityShortName} ({entry.activityType})
                </td>
                <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">Team Lead</td>
                <td className="p-2 border border-emerald-200">
                  {entry.teamLead.fullName} (@{entry.teamLead.username})
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">Carriageway / Lane</td>
                <td className="p-2 border border-emerald-200 font-mono">{entry.side} • {entry.lane}</td>
                <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">Work Status</td>
                <td className="p-2 border border-emerald-200 font-mono font-bold text-emerald-700">
                  {entry.status}
                </td>
              </tr>
              <tr className="bg-[#ECFDF5]">
                <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">BOQ Target</td>
                <td className="p-2 border border-emerald-200 font-mono">
                  {formatQty(entry.boqTargetQty)} {entry.unit}
                </td>
                <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">Avg Daily Output (Hist.)</td>
                <td className="p-2 border border-emerald-200 font-mono">
                  {formatQty(entry.avgDailyAchievedForActivity)} {entry.unit}/day
                </td>
              </tr>
            </tbody>
          </table>
          </div>
        </section>

        {/* Chainage Location Diagram */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
            <Route className="w-3.5 h-3.5" />
            2. Chainage Location Diagram
          </h4>
          <div className="p-3.5 rounded-lg bg-[#ECFDF5] border border-emerald-200 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-600">
              <span>Ch. 191+700</span>
              <span className="font-bold text-[#064E3B]">
                Active Work Stretch: Ch. {formatChainagePlus(entry.fromChainageM)} → Ch.{' '}
                {formatChainagePlus(entry.toChainageM)} ({formatQty(entry.lengthM)} m)
              </span>
              <span>Ch. 292+300</span>
            </div>
            <div className="relative h-3 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="absolute top-0 bottom-0 bg-emerald-600 rounded-full"
                style={{
                  left: `${Math.max(
                    0,
                    Math.min(95, ((entry.fromChainageM - 191700) / 100600) * 100)
                  )}%`,
                  width: `${Math.max(2, (entry.lengthM / 100600) * 100)}%`,
                }}
              />
            </div>
          </div>
        </section>

        {/* Before & After Photos */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5" />
            3. Before &amp; After Work Photos (with GPS Verification)
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* BEFORE */}
            <div className="p-3 rounded-lg bg-[#ECFDF5] border border-emerald-200 space-y-2">
              <div className="text-xs font-bold text-[#064E3B] uppercase">
                Before Work Photos ({entry.beforePhotos.length})
              </div>
              {entry.beforePhotos.length > 0 ? (
                <div className="space-y-2">
                  {entry.beforePhotos.map((p) => renderPhotoCard(p, 'BEFORE'))}
                </div>
              ) : entry.beforeUnavailableReason ? (
                <div className="p-3 rounded bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-1.5">
                  <FileWarning className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>
                    Official Unavailable Reason: <strong>{entry.beforeUnavailableReason}</strong>
                  </span>
                </div>
              ) : (
                <div className="p-4 rounded bg-white border border-dashed border-slate-300 text-xs text-slate-500 text-center">
                  No Before Work Photo Uploaded
                </div>
              )}
            </div>

            {/* AFTER */}
            <div className="p-3 rounded-lg bg-[#ECFDF5] border border-emerald-200 space-y-2">
              <div className="text-xs font-bold text-[#064E3B] uppercase">
                After Work Photos ({entry.afterPhotos.length})
              </div>
              {entry.afterPhotos.length > 0 ? (
                <div className="space-y-2">
                  {entry.afterPhotos.map((p) => renderPhotoCard(p, 'AFTER'))}
                </div>
              ) : entry.afterUnavailableReason ? (
                <div className="p-3 rounded bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-1.5">
                  <FileWarning className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>
                    Official Unavailable Reason: <strong>{entry.afterUnavailableReason}</strong>
                  </span>
                </div>
              ) : (
                <div className="p-4 rounded bg-white border border-dashed border-slate-300 text-xs text-slate-500 text-center">
                  No After Work Photo Uploaded
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Measurement & Quantity Comparison */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider">
            4. Measurement &amp; Planned vs Actual Comparison ({entry.unit})
          </h4>
          <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200 font-mono">
            <thead>
              <tr className="bg-emerald-100 text-[#064E3B]">
                <th className="p-2 border border-emerald-200 text-left">Stage</th>
                <th className="p-2 border border-emerald-200 text-left">Chainage</th>
                <th className="p-2 border border-emerald-200 text-right">Length (m)</th>
                <th className="p-2 border border-emerald-200 text-right">Width (m)</th>
                <th className="p-2 border border-emerald-200 text-right">Depth (m)</th>
                <th className="p-2 border border-emerald-200 text-right">Quantity</th>
                <th className="p-2 border border-emerald-200 text-right">Balance / Ach %</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white">
                <td className="p-2 border border-emerald-200 font-sans font-bold">Planned</td>
                <td className="p-2 border border-emerald-200">
                  {formatChainagePlus(entry.plannedFromChainageM)} –{' '}
                  {formatChainagePlus(entry.plannedToChainageM)}
                </td>
                <td className="p-2 border border-emerald-200 text-right">
                  {formatQty(entry.plannedLengthM)}
                </td>
                <td className="p-2 border border-emerald-200 text-right">
                  {entry.plannedWidthM ?? 'N/A'}
                </td>
                <td className="p-2 border border-emerald-200 text-right">
                  {entry.plannedDepthM ?? 'N/A'}
                </td>
                <td className="p-2 border border-emerald-200 text-right font-bold">
                  {formatQty(entry.plannedQty)} {entry.unit}
                </td>
                <td className="p-2 border border-emerald-200 text-right text-slate-600">
                  Baseline Target
                </td>
              </tr>
              <tr className="bg-[#ECFDF5]">
                <td className="p-2 border border-emerald-200 font-sans font-bold text-[#064E3B]">
                  Actual Achieved
                </td>
                <td className="p-2 border border-emerald-200">
                  {entry.actualFromChainageM != null && entry.actualToChainageM != null
                    ? `${formatChainagePlus(entry.actualFromChainageM)} – ${formatChainagePlus(
                        entry.actualToChainageM
                      )}`
                    : 'Pending Actual'}
                </td>
                <td className="p-2 border border-emerald-200 text-right">
                  {formatQty(entry.actualLengthM ?? entry.lengthM)}
                </td>
                <td className="p-2 border border-emerald-200 text-right">
                  {entry.actualWidthM ?? entry.widthM ?? 'N/A'}
                </td>
                <td className="p-2 border border-emerald-200 text-right">
                  {entry.actualDepthM ?? entry.depthM ?? 'N/A'}
                </td>
                <td className="p-2 border border-emerald-200 text-right font-bold text-emerald-700">
                  {formatQty(entry.actualAchievedQty)} {entry.unit}
                </td>
                <td className="p-2 border border-emerald-200 text-right">
                  Bal: {formatQty(entry.pendingQty)} ({entry.completionPct.toFixed(1)}%)
                </td>
              </tr>
            </tbody>
          </table>
          </div>
        </section>

        {/* Actual Work Location GIS Map */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider">
            5. Actual Work Location GIS Map (BFHL NH-12)
          </h4>
          <ReportGisMiniMap entry={entry} />
        </section>
      </article>

      {/* ===================================================================
          A4 PAGE 2 – WORK EXECUTION & QUALITY CONTROL
          =================================================================== */}
      <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl w-full min-w-0 overflow-hidden mx-auto p-4 sm:p-8 space-y-5 print:shadow-none print:border-0">
        <div className="bg-[#064E3B] text-white p-4 rounded-lg flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-200">
              {report.project.projectCode} • WORK EXECUTION &amp; QUALITY CONTROL
            </div>
            <h3 className="text-base font-black">{report.project.name}</h3>
          </div>
          <div className="text-right font-mono text-xs">
            <div>Date: {report.selectedDate}</div>
            <div className="text-[10px] text-emerald-200">Page 2 of {totalPages}</div>
          </div>
        </div>

        {/* Daily Unit Totals */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider">
            1. Work Execution Summary (Segregated by Unit)
          </h4>
          <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200 font-mono">
            <thead>
              <tr className="bg-emerald-100 text-[#064E3B]">
                <th className="p-2 border border-emerald-200 text-left">Unit</th>
                <th className="p-2 border border-emerald-200 text-right">Planned Qty</th>
                <th className="p-2 border border-emerald-200 text-right">Achieved Qty</th>
                <th className="p-2 border border-emerald-200 text-right">Balance Qty</th>
                <th className="p-2 border border-emerald-200 text-right">Completion %</th>
                <th className="p-2 border border-emerald-200 text-right">Entries</th>
              </tr>
            </thead>
            <tbody>
              {report.dailySummary.unitSummaries.map((u) => (
                <tr key={u.unit} className="odd:bg-white even:bg-[#ECFDF5]">
                  <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">{u.unit}</td>
                  <td className="p-2 border border-emerald-200 text-right">{formatQty(u.plannedQty)}</td>
                  <td className="p-2 border border-emerald-200 text-right font-bold text-emerald-700">
                    {formatQty(u.achievedQty)}
                  </td>
                  <td className="p-2 border border-emerald-200 text-right">{formatQty(u.balanceQty)}</td>
                  <td className="p-2 border border-emerald-200 text-right">{u.completionPct.toFixed(1)}%</td>
                  <td className="p-2 border border-emerald-200 text-right">{u.entryCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>

        {/* Activity Completion Status */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider">
            2. Activity Completion Status on {report.selectedDate}
          </h4>
          <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-emerald-200">
            <thead>
              <tr className="bg-emerald-100 text-[#064E3B]">
                <th className="p-2 border border-emerald-200 text-left">BOQ</th>
                <th className="p-2 border border-emerald-200 text-left">Activity</th>
                <th className="p-2 border border-emerald-200 text-left">Unit</th>
                <th className="p-2 border border-emerald-200 text-right">Planned</th>
                <th className="p-2 border border-emerald-200 text-right">Achieved</th>
                <th className="p-2 border border-emerald-200 text-right">Balance</th>
                <th className="p-2 border border-emerald-200 text-right">Completion %</th>
              </tr>
            </thead>
            <tbody>
              {report.activitySummary.map((a) => (
                <tr key={a.activityId} className="odd:bg-white even:bg-[#ECFDF5]">
                  <td className="p-2 border border-emerald-200 font-mono">{a.boqSNo}</td>
                  <td className="p-2 border border-emerald-200 font-semibold">{a.shortName}</td>
                  <td className="p-2 border border-emerald-200 font-mono">{a.unit}</td>
                  <td className="p-2 border border-emerald-200 font-mono text-right">{formatQty(a.plannedQty)}</td>
                  <td className="p-2 border border-emerald-200 font-mono text-right font-bold text-emerald-700">
                    {formatQty(a.achievedQty)}
                  </td>
                  <td className="p-2 border border-emerald-200 font-mono text-right">{formatQty(a.balanceQty)}</td>
                  <td className="p-2 border border-emerald-200 font-mono text-right">{a.completionPct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>

        {/* QC Evidence Gallery */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider">
            3. Quality Control Evidence Gallery ({entry.qcEvidencePhotos.length})
          </h4>
          {entry.qcEvidencePhotos.length === 0 ? (
            <div className="p-3 rounded bg-[#ECFDF5] border border-emerald-200 text-xs text-slate-600">
              No Quality Checking or Checklist evidence photographs uploaded for this entry.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {entry.qcEvidencePhotos.map((q, qIdx) => (
                <div
                  key={`${q.source}-${qIdx}`}
                  className="border border-emerald-200 rounded-lg overflow-hidden bg-[#ECFDF5]"
                >
                  <div className="h-28 bg-slate-900">
                    <AuthenticatedImage
                      src={q.url}
                      alt={q.originalFileName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-2 text-[10px] font-mono">
                    <div className="font-bold text-[#064E3B]">{q.evidenceCategory}</div>
                    <div className="text-slate-600 truncate">{q.originalFileName}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Checklist Summary & Observations + Static Sign-Offs */}
        <section className="space-y-2">
          <h4 className="bg-[#064E3B] text-white px-3 py-1.5 rounded text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
            <ClipboardCheck className="w-3.5 h-3.5" />
            4. Quality Checklist Summary &amp; Field Observations
          </h4>
          <div className="p-3 rounded bg-[#ECFDF5] border border-emerald-200 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Checklist Status:{' '}
                <strong className="font-mono text-[#064E3B]">{entry.checklistStatus}</strong>
              </span>
              {entry.checklist && (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-mono font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {entry.checklist.checklistType} • YES:{' '}
                  {entry.checklist.complianceSummary?.yesCount} / NO:{' '}
                  {entry.checklist.complianceSummary?.noCount} / NA:{' '}
                  {entry.checklist.complianceSummary?.naCount}
                </span>
              )}
              {!entry.checklist && entry.checklistTemplateKey && (
                <span className="inline-flex items-center gap-1 text-amber-700 font-mono font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  {entry.checklistTemplateKey} Pending Submission
                </span>
              )}
            </div>
            <div>
              Morning Remarks: <strong>{entry.plannedRemarks || 'Not Captured'}</strong>
            </div>
            <div>
              Evening Remarks: <strong>{entry.actualRemarks || entry.remarks || 'Not Captured'}</strong>
            </div>
          </div>
        </section>

        {/* Static Report Sign-off Fields (No approval workflow) */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          {[
            { role: 'Prepared By', sub: entry.teamLead.fullName },
            { role: 'Checked By', sub: 'QA / QC Engineer' },
            { role: 'Approved By', sub: 'Project Manager' },
          ].map((box) => (
            <div
              key={box.role}
              className="p-3 rounded-lg border border-slate-300 bg-slate-50 text-xs space-y-4"
            >
              <div className="font-bold text-[#064E3B]">{box.role}</div>
              <div className="pt-2 border-t border-dashed border-slate-300 text-[11px] font-mono text-slate-600">
                {box.sub}
              </div>
            </div>
          ))}
        </section>
      </article>

      {/* ===================================================================
          DYNAMIC PAGES 3 & 4 – QUALITY INSPECTION CHECKLIST (IF PRESENT)
          =================================================================== */}
      {entry.checklist && (
        <>
          <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl w-full min-w-0 overflow-hidden mx-auto p-4 sm:p-8 space-y-5 print:shadow-none print:border-0">
            <div className="bg-[#064E3B] text-white p-4 rounded-lg flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-200">
                  {entry.checklist.checklistType} QUALITY INSPECTION CHECKLIST
                </div>
                <h3 className="text-base font-black">
                  Sections 1 &amp; 2 — Laying &amp; Compaction
                </h3>
              </div>
              <div className="text-right font-mono text-xs">Page 3 of 4</div>
            </div>

            <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-emerald-200">
              <tbody>
                <tr className="bg-[#ECFDF5]">
                  <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">Work Description</td>
                  <td className="p-2 border border-emerald-200">
                    {entry.checklist.headerData?.descriptionOfWork || entry.activityShortName}
                  </td>
                  <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">Layer Number</td>
                  <td className="p-2 border border-emerald-200 font-mono">
                    {entry.checklist.headerData?.layerNumber || 'N/A'}
                  </td>
                </tr>
                <tr>
                  <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">Chainage &amp; Side</td>
                  <td className="p-2 border border-emerald-200 font-mono">
                    {entry.checklist.headerData?.chainageText} ({entry.side} • {entry.lane})
                  </td>
                  <td className="p-2 border border-emerald-200 font-bold text-[#064E3B]">Submitted At</td>
                  <td className="p-2 border border-emerald-200 font-mono">
                    {entry.checklist.submittedAt
                      ? new Date(entry.checklist.submittedAt).toLocaleString()
                      : report.selectedDate}
                  </td>
                </tr>
              </tbody>
            </table>
            </div>

            <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-emerald-200">
              <thead>
                <tr className="bg-emerald-100 text-[#064E3B]">
                  <th className="p-2 border border-emerald-200 text-left">Section</th>
                  <th className="p-2 border border-emerald-200 text-left">Code</th>
                  <th className="p-2 border border-emerald-200 text-left">Question</th>
                  <th className="p-2 border border-emerald-200 text-center">Answer</th>
                  <th className="p-2 border border-emerald-200 text-left">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {entry.checklist.items
                  .filter((it) => it.section !== 'SAFETY')
                  .map((it) => (
                    <tr key={it.itemCode} className="odd:bg-white even:bg-[#ECFDF5]">
                      <td className="p-2 border border-emerald-200 font-mono font-bold">
                        {it.section}
                      </td>
                      <td className="p-2 border border-emerald-200 font-mono">{it.itemCode}</td>
                      <td className="p-2 border border-emerald-200">{it.questionText}</td>
                      <td className="p-2 border border-emerald-200 text-center font-mono font-bold text-emerald-700">
                        {it.status}
                      </td>
                      <td className="p-2 border border-emerald-200 text-slate-700">
                        {it.remarks || '-'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            </div>
          </article>

          <article className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 max-w-4xl w-full min-w-0 overflow-hidden mx-auto p-4 sm:p-8 space-y-5 print:shadow-none print:border-0">
            <div className="bg-[#064E3B] text-white p-4 rounded-lg flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-200">
                  {entry.checklist.checklistType} QUALITY INSPECTION CHECKLIST
                </div>
                <h3 className="text-base font-black">
                  Section 3 — Safety &amp; Compliance Summary
                </h3>
              </div>
              <div className="text-right font-mono text-xs">Page 4 of 4</div>
            </div>

            <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-emerald-200">
              <thead>
                <tr className="bg-emerald-100 text-[#064E3B]">
                  <th className="p-2 border border-emerald-200 text-left">Code</th>
                  <th className="p-2 border border-emerald-200 text-left">Safety Question</th>
                  <th className="p-2 border border-emerald-200 text-center">Answer</th>
                  <th className="p-2 border border-emerald-200 text-left">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {entry.checklist.items
                  .filter((it) => it.section === 'SAFETY')
                  .map((it) => (
                    <tr key={it.itemCode} className="odd:bg-white even:bg-[#ECFDF5]">
                      <td className="p-2 border border-emerald-200 font-mono">{it.itemCode}</td>
                      <td className="p-2 border border-emerald-200">{it.questionText}</td>
                      <td className="p-2 border border-emerald-200 text-center font-mono font-bold text-emerald-700">
                        {it.status}
                      </td>
                      <td className="p-2 border border-emerald-200">{it.remarks || '-'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            </div>

            <div className="p-4 rounded-lg bg-[#ECFDF5] border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
              <span>
                Inspector: <strong>{entry.checklist.submittedByName}</strong> (
                {entry.checklist.submittedByRole})
              </span>
              <span>
                YES: <strong>{entry.checklist.complianceSummary?.yesCount}</strong> • NO:{' '}
                <strong>{entry.checklist.complianceSummary?.noCount}</strong> • NA:{' '}
                <strong>{entry.checklist.complianceSummary?.naCount}</strong> • Audit Revisions:{' '}
                <strong>{entry.checklist.auditTrail.length}</strong>
              </span>
            </div>
          </article>
        </>
      )}
    </div>
  );
};
