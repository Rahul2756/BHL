import React from 'react';
import * as XLSX from 'xlsx';
import { ChainageLogRecord, DprReportResponse } from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';

interface DprExportActionsProps {
  dpr?: DprReportResponse | null;
  logsRecords?: ChainageLogRecord[];
  filenamePrefix: string;
  showPrint?: boolean;
  onExportLogsFetchAll?: () => Promise<ChainageLogRecord[]>;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csvContent =
    [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const DprExportActions: React.FC<DprExportActionsProps> = ({
  dpr,
  logsRecords,
  filenamePrefix,
  showPrint = true,
  onExportLogsFetchAll,
}) => {
  const buildDetailedRows = (records: ChainageLogRecord[]) =>
    records.map((r, idx) => [
      idx + 1,
      r.workDate,
      r.boqSNo,
      r.activityShortName,
      r.activityType,
      r.side,
      r.lane,
      formatChainagePlus(r.fromChainageM),
      formatChainagePlus(r.toChainageM),
      r.lengthM,
      r.widthM ?? 'Not Available',
      r.depthM ?? 'Not Available',
      r.unit,
      r.plannedQty,
      r.actualAchievedQty,
      r.pendingQty,
      `${r.achievementPercent}%`,
      r.teamLeadName,
      r.status,
      r.gpsStatus,
      r.photoStatus,
      r.beforePhotoStatus,
      r.afterPhotoStatus,
      r.checklistStatus,
      r.isDeleted ? 'ARCHIVED' : 'ACTIVE',
      r.deletionReason || '',
      r.remarks || '',
      r.updatedAt,
    ]);

  const detailedHeaders = [
    'S.No.',
    'Work Date',
    'BOQ S.No',
    'Activity Name',
    'Activity Type',
    'Side',
    'Lane',
    'From Chainage',
    'To Chainage',
    'Work Length (m)',
    'Width (m)',
    'Depth (m)',
    'Unit',
    'Planned Qty',
    'Actual Achieved Qty',
    'Pending Qty',
    'Achievement %',
    'Team Lead',
    'Work Status',
    'GPS Status',
    'Photo Status',
    'Before Photo Status',
    'After Photo Status',
    'Checklist Status',
    'Record State',
    'Archive Reason',
    'Remarks',
    'Last Updated',
  ];

  const handleDownloadCsv = async () => {
    const records = onExportLogsFetchAll
      ? await onExportLogsFetchAll()
      : dpr
      ? dpr.detailedRegister
      : logsRecords || [];
    downloadCsvFile(
      `${filenamePrefix}.csv`,
      detailedHeaders,
      buildDetailedRows(records)
    );
  };

  const handleDownloadExcel = async () => {
    const wb = XLSX.utils.book_new();

    if (dpr) {
      // Sheet 1: DPR Summary
      const summaryRows: Array<Array<string | number>> = [
        ['Project', dpr.project.name],
        ['Section', dpr.project.section],
        ['State', dpr.project.state],
        [
          'Corridor',
          `Ch. ${formatChainagePlus(dpr.project.corridor.startChainageM)} to Ch. ${formatChainagePlus(dpr.project.corridor.endChainageM)} (${dpr.project.corridor.totalLengthKm} km)`,
        ],
        ['DPR Mode', dpr.mode],
        ['Selected DPR Date', dpr.selectedDate || 'Cumulative Filtered Range'],
        ['DPR Number', dpr.project.dprNumber || 'Not Configured'],
        ['Total Entries', dpr.summary.totalEntries],
        ['Actual Submissions', dpr.summary.actualSubmissions],
        ['Completed Entries', dpr.summary.completedCount],
        ['Partially Completed', dpr.summary.partialCount],
        ['Planned Only (Awaiting Actual)', dpr.summary.awaitingActualCount],
        ['Archived Excluded Records', dpr.summary.archivedExcludedCount],
        ['BOQ Value Progress (%)', `${dpr.summary.boqValueProgressPct}%`],
        [],
        ['Unit-wise Summary (Segregated)', 'BOQ Target', 'Planned Qty', 'Achieved Qty', 'Daily Balance', 'BOQ Remaining', 'Achievement %'],
        ...dpr.unitSummaries.map((u) => [
          u.unit,
          u.boqTargetQty,
          u.plannedQty,
          u.achievedQty,
          u.dailyBalanceQty,
          u.boqRemainingQty,
          `${u.achievementPct}%`,
        ]),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'DPR Summary');

      // Sheet 2: Activity-wise Progress
      const actHeaders = [
        'BOQ S.No',
        'Activity Name',
        'Activity Type',
        'Unit',
        'BOQ Target Qty',
        'Planned Qty',
        'Achieved Qty',
        'Daily Balance Qty',
        'BOQ Remaining Qty',
        'Achievement %',
        'BOQ Progress %',
        'Status',
        'Entries',
      ];
      const actRows = dpr.activityDpr.map((a) => [
        a.boqSNo,
        a.shortName,
        a.activityType,
        a.unit,
        a.boqTargetQty,
        a.plannedQty,
        a.achievedQty,
        a.dailyBalanceQty,
        a.boqRemainingQty,
        `${a.achievementPct}%`,
        `${a.boqProgressPct}%`,
        a.status,
        a.entryCount,
      ]);
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([actHeaders, ...actRows]),
        'Activity-wise Progress'
      );

      // Sheet 3: Team Lead Performance
      const tlHeaders = [
        'Team Lead',
        'Username',
        'Activities',
        'Submissions',
        'Sqmt Planned',
        'Sqmt Achieved',
        'Cum Planned',
        'Cum Achieved',
        'MT Planned',
        'MT Achieved',
        'Photos Complete',
        'Photos Partial',
        'Photos Missing',
        'GPS Verified',
        'GPS Pending Alignment',
        'Checklist Verified',
        'Checklist Pending',
      ];
      const tlRows = dpr.teamLeadDpr.map((t) => [
        t.fullName,
        t.username,
        t.activitiesAssignedCount,
        t.submissionCount,
        t.units.Sqmt.plannedQty,
        t.units.Sqmt.achievedQty,
        t.units.Cum.plannedQty,
        t.units.Cum.achievedQty,
        t.units.MT.plannedQty,
        t.units.MT.achievedQty,
        t.photoStatus.complete,
        t.photoStatus.partial,
        t.photoStatus.missing,
        t.gpsStatus.verified,
        t.gpsStatus.pendingAlignment,
        t.checklistStatus.verified,
        t.checklistStatus.pending,
      ]);
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([tlHeaders, ...tlRows]),
        'Team Lead Performance'
      );

      // Sheet 4: Detailed Work Entries
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([detailedHeaders, ...buildDetailedRows(dpr.detailedRegister)]),
        'Detailed Work Entries'
      );

      // Sheet 5: Photo and GPS Compliance (Status & Coordinates only — no private photo URLs!)
      const photoGpsHeaders = [
        'Work Date',
        'BOQ S.No',
        'Activity Name',
        'Side',
        'Chainage Range',
        'Team Lead',
        'Photo Overall Status',
        'Before Photo Status',
        'Before Unavailable Reason',
        'After Photo Status',
        'After Unavailable Reason',
        'GPS Status',
        'Latitude',
        'Longitude',
        'Accuracy (m)',
        'GPS Source',
      ];
      const photoGpsRows = dpr.detailedRegister.map((r) => [
        r.workDate,
        r.boqSNo,
        r.activityShortName,
        r.side,
        `Ch. ${formatChainagePlus(r.fromChainageM)} – ${formatChainagePlus(r.toChainageM)}`,
        r.teamLeadName,
        r.photoStatus,
        r.beforePhotoStatus,
        r.beforeUnavailableReason || '',
        r.afterPhotoStatus,
        r.afterUnavailableReason || '',
        r.gpsStatus,
        r.primaryGps?.latitude ?? 'Not Captured',
        r.primaryGps?.longitude ?? 'Not Captured',
        r.primaryGps?.accuracyM ?? 'Not Available',
        r.primaryGps?.source ?? 'Not Captured',
      ]);
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([photoGpsHeaders, ...photoGpsRows]),
        'Photo and GPS Compliance'
      );

      // Sheet 6: Checklist Summary
      const chkHeaders = [
        'Work Date',
        'BOQ S.No',
        'Activity Name',
        'Side',
        'Chainage Range',
        'Team Lead',
        'Checklist Template',
        'Checklist Status',
        'QA Recheck Required',
        'Entry Status',
      ];
      const chkRows = dpr.detailedRegister.map((r) => [
        r.workDate,
        r.boqSNo,
        r.activityShortName,
        r.side,
        `Ch. ${formatChainagePlus(r.fromChainageM)} – ${formatChainagePlus(r.toChainageM)}`,
        r.teamLeadName,
        r.checklistTemplateKey || 'Not Configured',
        r.checklistStatus,
        r.requiresQARecheck ? 'Yes' : 'No',
        r.status,
      ]);
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([chkHeaders, ...chkRows]),
        'Checklist Summary'
      );
    } else {
      const records = onExportLogsFetchAll ? await onExportLogsFetchAll() : logsRecords || [];
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([detailedHeaders, ...buildDetailedRows(records)]),
        'Chainage Work Logs'
      );
    }

    XLSX.writeFile(wb, `${filenamePrefix}.xlsx`);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 bfhl-no-print">
      <button
        type="button"
        onClick={handleDownloadCsv}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A1320] hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-cyan-300" />
        <span>Download CSV</span>
      </button>

      <button
        type="button"
        onClick={handleDownloadExcel}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-bold text-[#00E599] cursor-pointer"
      >
        <FileSpreadsheet className="w-3.5 h-3.5" />
        <span>Download Excel (.xlsx)</span>
      </button>

      {showPrint && (
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-bold text-cyan-200 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print / Save as PDF</span>
        </button>
      )}
    </div>
  );
};
