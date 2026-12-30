import jsPDF from 'jspdf';
import { BillingStatementDetailResponse } from '../../../types/bfhl';

const fmtInr = (n: number | null | undefined) => {
  if (n === null || n === undefined) return 'Rate Not Configured';
  return 'Rs. ' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
};

const fmtQty = (n: number | null | undefined) => {
  if (n === null || n === undefined || n === 0) return '-';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(n);
};

/**
 * Generates an official A4 Landscape Contractor Billing Statement & Detailed BOQ Abstract PDF
 * for BFHL NH-12 Baharampore-Farakka Section. Never invents GST, retention, or unconfigured rates.
 */
export function exportBillingStatementPdf(detail: BillingStatementDetailResponse) {
  const { project, statement, detailedBoq, ieSubmission, ieDocuments } = detail;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;

  let y = 12;

  const addHeader = () => {
    doc.setFillColor(11, 21, 38);
    doc.rect(margin, 8, pageWidth - margin * 2, 18, 'F');
    doc.setTextColor(0, 229, 153);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text(`${project.projectCode} • ${project.name.toUpperCase()}`, margin + 4, 13.5);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.text('CONTRACTOR BILLING STATEMENT & EXCEL-FORMAT BOQ ABSTRACT', margin + 4, 19.5);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(`${project.section} | ${project.state} | Ch. 191+700 to Ch. 292+300`, margin + 4, 24);
    doc.text(
      `Bill Ref: ${statement.billReferenceNo} | Status: ${statement.ieStatus || statement.status}`,
      pageWidth - margin - 4,
      14,
      { align: 'right' }
    );
    if (ieSubmission) {
      doc.text(
        `IE Ref: ${ieSubmission.submissionReferenceNo} | Doc: ${ieSubmission.documentFileName}`,
        pageWidth - margin - 4,
        20,
        { align: 'right' }
      );
    }
    doc.text(`Period: ${statement.periodStartDate} to ${statement.periodEndDate}`, pageWidth - margin - 4, 24.5, {
      align: 'right',
    });
    y = 30;
  };

  addHeader();

  // Summary strip
  doc.setTextColor(20, 30, 45);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Bill Title: ${statement.title}`, margin, y);
  doc.text(`Total Line Entries: ${statement.totalEntries}`, margin + 125, y);
  doc.text(`This Bill Total: ${fmtInr(detailedBoq.financialTotals.thisBillAmountInr)}`, margin + 180, y);
  doc.text(`Cumulative Billed: ${fmtInr(detailedBoq.financialTotals.uptoDateAmountInr)}`, margin + 232, y);
  y += 6;

  // Table headers matching Excel BOQ statement
  const widths = [11, 56, 11, 20, 19, 24, 19, 19, 19, 24, 24, 21, 10]; // sum = 277
  const headers = [
    'S.No',
    'Description of Item',
    'Unit',
    'Rate (INR)',
    'BOQ Qty',
    'BOQ Amt',
    'Upto Date Qty',
    'Prev Qty',
    'This Qty',
    'Upto Date Amt',
    'Prev Amt',
    'This Amt',
    'Rmk',
  ];

  const drawTableHeader = () => {
    doc.setFillColor(18, 45, 70);
    doc.rect(margin, y, 277, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    let cx = margin;
    headers.forEach((h, i) => {
      doc.text(h, cx + 1.2, y + 4.8);
      cx += widths[i];
    });
    y += 7;
  };

  drawTableHeader();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.3);
  for (const row of detailedBoq.rows) {
    if (y > pageHeight - 24) {
      doc.addPage();
      addHeader();
      drawTableHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
    }

    const descLines = doc.splitTextToSize(`${row.shortName}: ${row.boqDescription}`, widths[1] - 2);
    const rowHeight = Math.max(6, Math.min(3, descLines.length) * 3.1 + 2.5);

    doc.setDrawColor(210, 218, 226);
    doc.rect(margin, y, 277, rowHeight);
    doc.setTextColor(25, 35, 50);

    const cells = [
      row.boqSNo,
      descLines.slice(0, 3).join('\n'),
      row.unit,
      row.applicableRateInr !== null ? String(row.applicableRateInr) : 'Unrated',
      fmtQty(row.boqTargetQty),
      row.boqAmountInr !== null ? fmtInr(row.boqAmountInr).replace('Rs. ', '') : '-',
      fmtQty(row.uptoDateQty),
      fmtQty(row.uptoPrevQty),
      fmtQty(row.thisBillQty),
      row.uptoDateAmountInr ? fmtInr(row.uptoDateAmountInr).replace('Rs. ', '') : '-',
      row.uptoPrevAmountInr ? fmtInr(row.uptoPrevAmountInr).replace('Rs. ', '') : '-',
      row.thisBillAmountInr ? fmtInr(row.thisBillAmountInr).replace('Rs. ', '') : '-',
      row.exceedsBoqTarget ? 'OVER' : (row.remarks || '').slice(0, 10),
    ];

    let cx = margin;
    cells.forEach((val, i) => {
      doc.text(String(val), cx + 1.2, y + 3.8);
      cx += widths[i];
    });
    y += rowHeight;
  }

  // Unit & Grand Totals footer
  if (y > pageHeight - 36) {
    doc.addPage();
    addHeader();
  }
  y += 4;
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Unit-Separated Totals (Sqmt / Cum / MT never mixed):', margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  for (const u of detailedBoq.unitTotals) {
    doc.text(
      `• ${u.unit}: BOQ ${fmtQty(u.boqTargetQty)} | Previous ${fmtQty(u.uptoPrevQty)} | This Bill ${fmtQty(u.thisBillQty)} | Cumulative ${fmtQty(u.uptoDateQty)} | This Bill Amount: ${fmtInr(u.thisBillAmountInr)}`,
      margin + 2,
      y
    );
    y += 4;
  }

  if (ieDocuments.length > 0) {
    y += 3;
    doc.setFont('helvetica', 'bold');
    doc.text(
      `Attached IE Documents (${ieDocuments.length}): ` +
        ieDocuments.map((d) => `${d.originalFileName} [${d.documentCategory}]`).join(', '),
      margin,
      y
    );
  }

  // Sign-off block
  y = Math.min(pageHeight - 14, y + 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(`Prepared By: ${statement.createdByName}`, margin, y);
  doc.text(`Submitted to IE By: ${statement.submittedByName || 'Pending Submission'}`, margin + 95, y);
  doc.text(`Checked / IE Ref: ${ieSubmission?.ieReferenceNo || 'Awaiting IE Reference'}`, margin + 200, y);

  const safeRef = (statement.billReferenceNo || 'BFHL-Bill').replace(/[^a-zA-Z0-9._-]/g, '_');
  doc.save(`${safeRef}_Contractor_Statement.pdf`);
}
