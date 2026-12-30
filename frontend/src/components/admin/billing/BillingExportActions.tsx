import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { useAuth } from '../../../context/AuthContext';
import {
  BillingOverviewResponse,
  BillingRateHistoryItem,
  BillingRateItem,
  BillingRegisterRow,
  BillingReportsResponse,
  BillingStatementDetailResponse,
  IESubmissionDocumentItem,
  IESubmissionItem,
} from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { Download, FileSpreadsheet, Loader2, Printer } from 'lucide-react';

interface BillingExportActionsProps {
  registerRecords?: BillingRegisterRow[];
  overviewData?: BillingOverviewResponse | null;
  rateMasterItems?: BillingRateItem[];
  rateHistoryItems?: BillingRateHistoryItem[];
  reportsData?: BillingReportsResponse | null;
  showPrint?: boolean;
  filenamePrefix?: string;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const BillingExportActions: React.FC<BillingExportActionsProps> = ({
  registerRecords,
  overviewData,
  rateMasterItems,
  rateHistoryItems,
  reportsData,
  showPrint = false,
  filenamePrefix = 'BFHL_Billing_Workbook',
}) => {
  const { apiFetch } = useAuth();
  const [exporting, setExporting] = useState(false);

  const loadMissingWorkbookData = async () => {
    const [ovRes, rmRes, rhRes, regRes, repRes, ieExpRes] = await Promise.all([
      overviewData ? Promise.resolve({ data: overviewData }) : apiFetch('/api/admin/billing/overview'),
      rateMasterItems
        ? Promise.resolve({ data: { items: rateMasterItems } })
        : apiFetch('/api/admin/billing/rates'),
      rateHistoryItems
        ? Promise.resolve({ data: { history: rateHistoryItems } })
        : apiFetch('/api/admin/billing/rates/history'),
      registerRecords
        ? Promise.resolve({ data: { records: registerRecords } })
        : apiFetch('/api/admin/billing/register?limit=100'),
      reportsData
        ? Promise.resolve({ data: reportsData })
        : apiFetch('/api/admin/billing/reports'),
      apiFetch('/api/admin/billing/ie-documents/export').catch(() => ({ data: { docs: [], subs: [] } })),
    ]);

    const ov = ovRes.data as BillingOverviewResponse;
    let stmtDetail: BillingStatementDetailResponse | null = null;
    if (ov.recentStatements && ov.recentStatements.length > 0) {
      try {
        const latestStmt = await apiFetch(`/api/admin/billing/statements/${ov.recentStatements[0]._id}`);
        stmtDetail = latestStmt.data as BillingStatementDetailResponse;
      } catch {
        stmtDetail = null;
      }
    }

    return {
      ov,
      rates: (rmRes.data?.items || []) as BillingRateItem[],
      history: (rhRes.data?.history || []) as BillingRateHistoryItem[],
      reg: (regRes.data?.records || []) as BillingRegisterRow[],
      rep: repRes.data as BillingReportsResponse,
      ieSubs: (ieExpRes.data?.subs || []) as IESubmissionItem[],
      ieDocs: (ieExpRes.data?.docs || []) as IESubmissionDocumentItem[],
      stmtDetail,
    };
  };

  const handleDownloadCsv = async () => {
    setExporting(true);
    try {
      const { reg } = await loadMissingWorkbookData();
      const headers = [
        'S.No.',
        'Work Date',
        'Team Lead',
        'BOQ Item',
        'Activity',
        'Side',
        'Lane',
        'From Chainage',
        'To Chainage',
        'Unit',
        'Actual Quantity',
        'Rate (INR)',
        'Amount (INR)',
        'Billing Status',
        'Bill Reference',
      ];
      const rows = reg.map((r, i) => [
        i + 1,
        r.workDate,
        r.teamLeadName,
        r.boqSNo,
        r.activityShortName,
        r.side,
        r.lane,
        formatChainagePlus(r.fromChainageM),
        formatChainagePlus(r.toChainageM),
        r.unit,
        r.actualAchievedQty,
        r.appliedRateInr !== null ? r.appliedRateInr : 'Rate Not Configured',
        r.appliedRateInr !== null ? r.amountInr : 0,
        r.billingStatus,
        r.billReferenceNo || '-',
      ]);
      downloadCsv(`${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadExcel = async () => {
    setExporting(true);
    try {
      const { ov, rates, history, reg, rep, ieSubs, ieDocs, stmtDetail } =
        await loadMissingWorkbookData();
      const wb = XLSX.utils.book_new();

      // 1. Billing Summary
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['BFHL CONTRACTOR BILLING & IE SUBMISSION SUMMARY', ''],
          ['Project', ov.project.name],
          ['Section', `${ov.project.section} (${ov.project.state})`],
          ['Corridor', 'Ch. 191+700 to Ch. 292+300 (100.600 km)'],
          ['Total Actual Work Value (INR)', ov.kpis.totalActualWorkValueInr],
          ['Total Billable Amount (INR)', ov.kpis.totalBillableAmountInr],
          ['Total Unbilled Amount (INR)', ov.kpis.totalUnbilledAmountInr],
          ['Total Draft Billing (INR)', ov.kpis.totalDraftAmountInr],
          ['Total Finalized Billing (INR)', ov.kpis.totalBilledAmountInr],
          ['Submitted Bills Count', ov.kpis.submittedBillsCount ?? ieSubs.length],
          ['Total Submitted Amount (INR)', ov.kpis.totalSubmittedAmountInr ?? 0],
          ['Total Approved Amount (INR)', ov.kpis.totalApprovedAmountInr ?? 0],
          ['Pending IE Response Amount (INR)', ov.kpis.totalPendingIeAmountInr ?? 0],
          ['Billable Rated Entries', ov.kpis.billableEntriesCount],
          ['Unrated Actual Entries', ov.kpis.unratedActualEntriesCount],
          [],
          ['Unit Group', 'Actual Quantity', 'Calculated Value (INR)', 'Entries', 'Unrated Entries'],
          ...ov.unitSummaries.map((u) => [
            u.unit,
            u.actualQty,
            u.calculatedValueInr,
            u.entryCount,
            u.unratedCount,
          ]),
        ]),
        'Billing Summary'
      );

      // 2. Detailed BOQ Billing (Excel-Style Statement)
      const boqRows = stmtDetail?.detailedBoq?.rows || [];
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          [
            'S.No.',
            'Activity Short Name',
            'Description of Item',
            'Unit',
            'Applicable Rate (INR)',
            'BOQ Quantity',
            'BOQ Amount (Rs.)',
            'Upto Date Bill Qty',
            'Upto Previous Bill Qty',
            'This Bill Qty',
            'Upto Date Bill Amount (Rs.)',
            'Upto Previous Bill Amount (Rs.)',
            'This Bill Amount (Rs.)',
            'BOQ Overrun Flag',
            'Remarks',
          ],
          ...(boqRows.length > 0
            ? boqRows.map((row) => [
                row.boqSNo,
                row.shortName,
                row.boqDescription,
                row.unit,
                row.applicableRateInr ?? 'Rate Not Configured',
                row.boqTargetQty,
                row.boqAmountInr ?? 'Rate Not Configured',
                row.uptoDateQty,
                row.uptoPrevQty,
                row.thisBillQty,
                row.uptoDateAmountInr,
                row.uptoPrevAmountInr,
                row.thisBillAmountInr,
                row.exceedsBoqTarget ? `EXCEEDS (+${row.excessQty} ${row.unit})` : 'Within BOQ',
                row.remarks || '',
              ])
            : rates.map((r) => [
                r.boqSNo,
                r.shortName,
                r.boqDescription,
                r.unit,
                r.activeRate ? r.activeRate.rateInr : 'Rate Not Configured',
                r.boqTargetQty,
                r.activeRate ? Number((r.boqTargetQty * r.activeRate.rateInr).toFixed(2)) : 'Rate Not Configured',
                0,
                0,
                0,
                0,
                0,
                0,
                'No Statement Yet',
                '',
              ])),
        ]),
        'Detailed BOQ Billing'
      );

      // 3. Activity-wise Billing
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          [
            'BOQ Item',
            'Activity Name',
            'Type',
            'Unit',
            'BOQ Target',
            'Actual Achieved Qty',
            'Applicable Rate (INR)',
            'Total Work Value (INR)',
            'Remaining BOQ Qty',
            'Entries',
          ],
          ...rep.activityReport.map((a) => [
            a.boqSNo,
            a.shortName,
            a.activityType,
            a.unit,
            a.boqTargetQty,
            a.actualAchievedQty,
            a.applicableRateInr !== null ? a.applicableRateInr : 'Rate Not Configured',
            a.totalWorkValueInr,
            a.remainingBoqQty,
            a.entryCount,
          ]),
        ]),
        'Activity-wise Billing'
      );

      // 4. Team Lead-wise Billing
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['Team Lead', 'Username', 'Actual Submissions', 'Total Work Value (INR)', 'Activity Breakdown'],
          ...rep.teamLeadReport.map((t) => [
            t.fullName,
            t.username,
            t.actualSubmissionsCount,
            t.totalWorkValueInr,
            t.activities
              .map((a) => `${a.boqSNo}. ${a.activityShortName}: ${formatQty(a.qty)} ${a.unit} (INR ${a.amountInr})`)
              .join('; ') || 'No billable submissions',
          ]),
        ]),
        'Team Lead-wise Billing'
      );

      // 5. Current Bill Entries
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          [
            'S.No.',
            'Work Entry ID',
            'Work Date',
            'Team Lead',
            'BOQ Item',
            'Activity',
            'Complete BOQ Description',
            'Side',
            'Lane',
            'From Chainage',
            'To Chainage',
            'Length (m)',
            'Width (m)',
            'Depth (m)',
            'Unit',
            'Actual Quantity',
            'Rate (INR)',
            'Amount (INR)',
            'Billing Status',
            'Statement Ref',
            'IE Status',
            'IE Submission Ref',
            'Shared Attachment',
          ],
          ...reg.map((r, i) => [
            i + 1,
            r.workEntryId,
            r.workDate,
            r.teamLeadName,
            r.boqSNo,
            r.activityShortName,
            r.activityDescription,
            r.side,
            r.lane,
            formatChainagePlus(r.fromChainageM),
            formatChainagePlus(r.toChainageM),
            r.lengthM,
            r.widthM ?? '-',
            r.depthM ?? '-',
            r.unit,
            r.actualAchievedQty,
            r.appliedRateInr !== null ? r.appliedRateInr : 'Rate Not Configured',
            r.appliedRateInr !== null ? r.amountInr : 0,
            r.billingStatus,
            r.billReferenceNo || '-',
            r.ieStatus || 'NOT_SUBMITTED',
            r.submissionReferenceNo || '-',
            r.sharedDocumentFileName || '-',
          ]),
        ]),
        'Current Bill Entries'
      );

      // 6. Previous Bill Comparison
      const prevComps = stmtDetail?.detailedBoq?.previousBillsComparison || [];
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['Bill Reference', 'Title', 'Period Start', 'Period End', 'Finalized At', 'IE Status', 'Entries', 'Total Amount (INR)'],
          ...(prevComps.length > 0
            ? prevComps.map((p) => [
                p.billReferenceNo,
                p.title,
                p.periodStartDate || '-',
                p.periodEndDate || '-',
                p.finalizedAt ? new Date(p.finalizedAt).toLocaleString('en-IN') : '-',
                p.ieStatus,
                p.totalEntries,
                p.totalAmountInr,
              ])
            : ov.recentStatements
                .filter((s) => s.status === 'FINALIZED')
                .map((s) => [
                  s.billReferenceNo,
                  s.title,
                  s.periodStartDate,
                  s.periodEndDate,
                  s.finalizedAt ? new Date(s.finalizedAt).toLocaleString('en-IN') : '-',
                  s.ieStatus || s.status,
                  s.totalEntries,
                  s.totalAmountInr,
                ])),
        ]),
        'Previous Bill Comparison'
      );

      // 7. IE Submission Register
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          [
            'Submission Ref',
            'Bill Ref',
            'Title',
            'Mode',
            'Period',
            'Entries Included',
            'Activities',
            'Total Amount (INR)',
            'IE Status',
            'Submitted At',
            'Submitted By',
            'IE Response Date',
            'IE Reference No',
            'IE Remarks',
            'Resubmission Count',
            'Primary Document',
          ],
          ...ieSubs.map((s) => [
            s.submissionReferenceNo,
            s.billReferenceNo,
            s.title,
            s.submissionMode,
            `${s.periodStartDate} to ${s.periodEndDate}`,
            s.totalEntries,
            (s.activitiesSummary || []).join(', '),
            s.totalAmountInr,
            s.ieStatus,
            new Date(s.submittedAt).toLocaleString('en-IN'),
            s.submittedByName,
            s.ieResponseDate || '-',
            s.ieReferenceNo || '-',
            s.ieRemarks || '',
            s.resubmissionCount || 0,
            s.documentFileName,
          ]),
        ]),
        'IE Submission Register'
      );

      // 8. Submission Document History
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['Document ID', 'Category', 'File Name', 'MIME Type', 'Size (KB)', 'SHA-256 Hash', 'Uploaded By', 'Uploaded At', 'Notes'],
          ...ieDocs.map((d) => [
            d._id,
            d.documentCategory,
            d.originalFileName,
            d.mimeType,
            Number((d.fileSizeBytes / 1024).toFixed(1)),
            d.sha256Hash,
            d.uploadedByName,
            new Date(d.uploadedAt).toLocaleString('en-IN'),
            d.notes || '',
          ]),
        ]),
        'Submission Document History'
      );

      // 9. Rate Master & 10. Rate Change History (retained)
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['BOQ S.No.', 'Activity Name', 'Type', 'Unit', 'BOQ Target Qty', 'Billing Rate (INR)', 'Effective From', 'Rate Status', 'Last Updated By'],
          ...rates.map((r) => [
            r.boqSNo,
            r.shortName,
            r.activityType,
            r.unit,
            r.boqTargetQty,
            r.activeRate ? r.activeRate.rateInr : 'Rate Not Configured',
            r.activeRate ? r.activeRate.effectiveFromDate : '-',
            r.rateStatusLabel,
            r.activeRate ? r.activeRate.updatedByName : '-',
          ]),
        ]),
        'Rate Master'
      );

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['BOQ Item', 'Activity', 'Unit', 'Action', 'Previous Rate (INR)', 'New Rate (INR)', 'New Effective Date', 'Changed By', 'Changed At', 'Reason'],
          ...history.map((h) => [
            h.boqSNo,
            h.activityShortName,
            h.unit,
            h.action,
            h.previousRateInr ?? 'N/A',
            h.newRateInr,
            h.newEffectiveDate,
            h.changedByName,
            new Date(h.changedAt).toLocaleString('en-IN'),
            h.reason || '',
          ]),
        ]),
        'Rate Change History'
      );

      XLSX.writeFile(wb, `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 bfhl-no-print">
      <button
        type="button"
        disabled={exporting}
        onClick={handleDownloadCsv}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-50"
      >
        {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
        <span>Download CSV</span>
      </button>

      <button
        type="button"
        disabled={exporting}
        onClick={handleDownloadExcel}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-bold text-[#00E599] cursor-pointer disabled:opacity-50"
      >
        {exporting ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <FileSpreadsheet className="w-3.5 h-3.5" />
        )}
        <span>Download Excel (.xlsx)</span>
      </button>

      {showPrint && (
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-bold text-cyan-200 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print / Save PDF</span>
        </button>
      )}
    </div>
  );
};
