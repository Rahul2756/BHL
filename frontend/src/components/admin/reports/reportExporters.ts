import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import {
  OverallReportResponse,
  SingleDayReportEntry,
  SingleDayReportResponse,
} from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import {
  renderBfhlGisMapDataUrl,
  renderOverallCumulativeChartDataUrl,
} from './reportMapRenderer';

type ApiFetchFn = <T = any>(url: string, options?: any) => Promise<T>;

async function fetchAuthenticatedImageDataUrl(
  apiFetch: ApiFetchFn,
  url?: string | null
): Promise<string | null> {
  if (!url) return null;
  try {
    const blob = await apiFetch<Blob>(url, { responseType: 'blob' });
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function drawA4HeaderBand(
  doc: jsPDF,
  title: string,
  subtitle: string,
  pageTag: string
) {
  doc.setFillColor(6, 78, 59); // Dark emerald #064E3B
  doc.rect(12, 10, 186, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(title, 16, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(subtitle, 16, 23);
  doc.setFont('helvetica', 'bold');
  doc.text(pageTag, 194, 17, { align: 'right' });
  doc.setTextColor(15, 23, 42);
}

function drawSectionHeader(doc: jsPDF, y: number, title: string): number {
  doc.setFillColor(6, 78, 59);
  doc.rect(12, y, 186, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(title, 15, y + 4.5);
  doc.setTextColor(15, 23, 42);
  return y + 8.5;
}

function drawSimpleTable(
  doc: jsPDF,
  startY: number,
  headers: string[],
  rows: Array<Array<string | number>>,
  colWidths: number[],
  maxY = 278,
  onNewPage?: () => number
): number {
  let y = startY;
  const rowH = 6.2;

  const drawHdr = (curY: number) => {
    doc.setFillColor(209, 250, 229); // Light green #D1FAE5
    doc.rect(12, curY, 186, rowH, 'F');
    doc.setDrawColor(16, 185, 129);
    doc.rect(12, curY, 186, rowH, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(6, 78, 59);
    let x = 13.5;
    headers.forEach((h, i) => {
      doc.text(String(h).slice(0, 28), x, curY + 4.2);
      x += colWidths[i];
    });
    doc.setTextColor(15, 23, 42);
    return curY + rowH;
  };

  y = drawHdr(y);

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    if (y + rowH > maxY) {
      doc.addPage();
      y = onNewPage ? onNewPage() : 16;
      y = drawHdr(y);
    }
    if (rIdx % 2 === 1) {
      doc.setFillColor(236, 253, 245); // Soft light green #ECFDF5
      doc.rect(12, y, 186, rowH, 'F');
    }
    doc.setDrawColor(203, 213, 225);
    doc.rect(12, y, 186, rowH, 'S');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    let x = 13.5;
    rows[rIdx].forEach((cell, i) => {
      const maxChars = Math.max(6, Math.floor(colWidths[i] / 1.65));
      doc.text(String(cell ?? '').slice(0, maxChars), x, y + 4.2);
      x += colWidths[i];
    });
    y += rowH;
  }

  return y + 3;
}

function drawChainageDiagram(doc: jsPDF, y: number, entry: SingleDayReportEntry): number {
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(12, y, 186, 18, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(6, 78, 59);
  doc.text('LINEAR CHAINAGE LOCATION DIAGRAM (BFHL NH-12 CORRIDOR)', 15, y + 5);

  // Axis track
  const barX = 24;
  const barW = 162;
  const barY = y + 11.5;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(1.2);
  doc.line(barX, barY, barX + barW, barY);

  // Highlighted work stretch bar in center proportional segment
  const segX = barX + 42;
  const segW = 78;
  doc.setDrawColor(5, 150, 105);
  doc.setLineWidth(3.2);
  doc.line(segX, barY, segX + segW, barY);
  doc.setLineWidth(0.2);

  doc.setFillColor(5, 150, 105);
  doc.circle(segX, barY, 1.8, 'F');
  doc.circle(segX + segW, barY, 1.8, 'F');

  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text(`Ch. 191+700`, barX, barY - 2);
  doc.text(`Ch. 292+300`, barX + barW - 15, barY - 2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(6, 78, 59);
  doc.text(
    `Active: Ch. ${formatChainagePlus(entry.fromChainageM)} -> Ch. ${formatChainagePlus(
      entry.toChainageM
    )} (${formatQty(entry.lengthM)} m | ${entry.side} ${entry.lane})`,
    barX + barW / 2,
    barY + 5,
    { align: 'center' }
  );
  doc.setTextColor(15, 23, 42);
  return y + 21;
}

function drawFooter(doc: jsPDF, pageLabel: string, generatedAt: string) {
  doc.setDrawColor(203, 213, 225);
  doc.line(12, 285, 198, 285);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `BFHL Highway Maintenance Project (NH-12) • Generated ${new Date(generatedAt).toLocaleString()}`,
    12,
    289
  );
  doc.text(pageLabel, 198, 289, { align: 'right' });
}

export async function exportSingleDayPdf(
  report: SingleDayReportResponse,
  apiFetch: ApiFetchFn
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const entries = report.entries;

  if (entries.length === 0) {
    drawA4HeaderBand(
      doc,
      report.project.name,
      `${report.project.section} (${report.project.state}) • Date: ${report.selectedDate}`,
      'SINGLE DAY REPORT'
    );
    drawSectionHeader(doc, 32, 'NO WORK SUBMISSIONS RECORDED');
    doc.setFontSize(9.5);
    doc.text(
      `No active work submissions exist for ${report.selectedDate} under the current filters.`,
      14,
      46
    );
    drawFooter(doc, 'Page 1 of 1', report.generatedAt);
    doc.save(`BFHL_Single_Day_Report_${report.selectedDate}.pdf`);
    return;
  }

  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx];
    if (idx > 0) doc.addPage();

    const totalPagesForEntry = entry.checklist ? 4 : 2;
    const subtitle = `${report.project.section} | Ch. ${formatChainagePlus(
      entry.fromChainageM
    )} – ${formatChainagePlus(entry.toChainageM)} | Date: ${report.selectedDate}`;

    // =========================================================================
    // PAGE 1 – PROJECT & WORK EXECUTION OVERVIEW
    // =========================================================================
    drawA4HeaderBand(
      doc,
      `${report.project.name} — SINGLE DAY WORK COMPLETION REPORT`,
      subtitle,
      `Entry ${idx + 1}/${entries.length} • P1/${totalPagesForEntry}`
    );

    let y = 31;
    y = drawSectionHeader(doc, y, '1. SECTION & SUBMISSION OVERVIEW');
    y = drawSimpleTable(
      doc,
      y,
      ['Parameter', 'Detail', 'Parameter', 'Detail'],
      [
        ['Activity', `${entry.boqSNo}. ${entry.activityShortName}`, 'Work Date', entry.workDate],
        ['Carriageway / Lane', `${entry.side} • ${entry.lane}`, 'Team Lead', `${entry.teamLead.fullName} (@${entry.teamLead.username})`],
        ['BOQ Target', `${formatQty(entry.boqTargetQty)} ${entry.unit}`, 'Avg Daily (Hist.)', `${formatQty(entry.avgDailyAchievedForActivity)} ${entry.unit}/day`],
        ['Status', entry.status, 'Checklist Status', entry.checklistStatus],
      ],
      [34, 62, 34, 56]
    );

    y = drawSectionHeader(doc, y, '2. CHAINAGE LOCATION DIAGRAM');
    y = drawChainageDiagram(doc, y, entry);

    // Fetch real Before/After photos via authenticated API
    const beforePhoto = entry.beforePhotos[0] || null;
    const afterPhoto = entry.afterPhotos[0] || null;
    const [beforeImg, afterImg] = await Promise.all([
      fetchAuthenticatedImageDataUrl(apiFetch, beforePhoto?.url),
      fetchAuthenticatedImageDataUrl(apiFetch, afterPhoto?.url),
    ]);

    y = drawSectionHeader(doc, y, '3. BEFORE & AFTER WORK PHOTOS WITH GPS VERIFICATION');
    const photoBoxW = 90;
    const photoBoxH = 44;

    // BEFORE box
    doc.setDrawColor(203, 213, 225);
    doc.rect(12, y, photoBoxW, photoBoxH + 14, 'S');
    doc.setFillColor(254, 243, 199);
    doc.rect(12, y, photoBoxW, 5.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(`BEFORE WORK (${entry.beforePhotos.length})`, 14, y + 3.8);

    if (beforeImg) {
      doc.addImage(beforeImg, 'JPEG', 14, y + 6.5, photoBoxW - 4, photoBoxH - 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      const gps = beforePhoto?.gpsVerification;
      doc.text(
        `Ch.: ${gps?.matchedChainageText || 'Pending'} | Offset: ${
          gps?.distanceFromAlignmentM ?? 'N/A'
        }m | ${gps?.verificationResult || 'PENDING_ALIGNMENT'}`,
        14,
        y + photoBoxH + 8
      );
      doc.text(
        `Cat: ${beforePhoto?.evidenceCategory || 'Site'} | GPS: ${
          beforePhoto?.gpsLocation
            ? `${beforePhoto.gpsLocation.latitude.toFixed(5)}, ${beforePhoto.gpsLocation.longitude.toFixed(5)}`
            : 'N/A'
        }`,
        14,
        y + photoBoxH + 12
      );
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(
        entry.beforeUnavailableReason
          ? `Unavailable: ${entry.beforeUnavailableReason}`
          : 'No Before Work Photo Uploaded',
        14,
        y + 24
      );
    }

    // AFTER box
    const rightX = 108;
    doc.rect(rightX, y, photoBoxW, photoBoxH + 14, 'S');
    doc.setFillColor(209, 250, 229);
    doc.rect(rightX, y, photoBoxW, 5.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(`AFTER WORK (${entry.afterPhotos.length})`, rightX + 2, y + 3.8);

    if (afterImg) {
      doc.addImage(afterImg, 'JPEG', rightX + 2, y + 6.5, photoBoxW - 4, photoBoxH - 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      const gps = afterPhoto?.gpsVerification;
      doc.text(
        `Ch.: ${gps?.matchedChainageText || 'Pending'} | Offset: ${
          gps?.distanceFromAlignmentM ?? 'N/A'
        }m | ${gps?.verificationResult || 'PENDING_ALIGNMENT'}`,
        rightX + 2,
        y + photoBoxH + 8
      );
      doc.text(
        `Cat: ${afterPhoto?.evidenceCategory || 'Site'} | GPS: ${
          afterPhoto?.gpsLocation
            ? `${afterPhoto.gpsLocation.latitude.toFixed(5)}, ${afterPhoto.gpsLocation.longitude.toFixed(5)}`
            : 'N/A'
        }`,
        rightX + 2,
        y + photoBoxH + 12
      );
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(
        entry.afterUnavailableReason
          ? `Unavailable: ${entry.afterUnavailableReason}`
          : 'No After Work Photo Uploaded',
        rightX + 2,
        y + 24
      );
    }
    y += photoBoxH + 17;

    y = drawSectionHeader(doc, y, '4. MEASUREMENT & PLANNED vs ACTUAL COMPARISON');
    y = drawSimpleTable(
      doc,
      y,
      ['Stage', 'Chainage Range', 'L x W x D (m)', 'Quantity', 'Completion / Balance'],
      [
        [
          'Planned',
          `${formatChainagePlus(entry.plannedFromChainageM)} – ${formatChainagePlus(entry.plannedToChainageM)}`,
          `${formatQty(entry.plannedLengthM)} x ${entry.plannedWidthM ?? 'N/A'} x ${entry.plannedDepthM ?? 'N/A'}`,
          `${formatQty(entry.plannedQty)} ${entry.unit}`,
          'Morning Target',
        ],
        [
          'Actual Achieved',
          entry.actualFromChainageM != null && entry.actualToChainageM != null
            ? `${formatChainagePlus(entry.actualFromChainageM)} – ${formatChainagePlus(entry.actualToChainageM)}`
            : 'Pending',
          `${formatQty(entry.actualLengthM ?? entry.lengthM)} x ${entry.actualWidthM ?? entry.widthM ?? 'N/A'} x ${entry.actualDepthM ?? entry.depthM ?? 'N/A'}`,
          `${formatQty(entry.actualAchievedQty)} ${entry.unit}`,
          `${entry.completionPct.toFixed(1)}% (Bal: ${formatQty(entry.pendingQty)} ${entry.unit})`,
        ],
      ],
      [26, 48, 38, 32, 42]
    );

    y = drawSectionHeader(doc, y, '5. ACTUAL WORK LOCATION GIS MAP (BFHL NH-12 ALIGNMENT)');
    const mapUrl = renderBfhlGisMapDataUrl(entry);
    if (mapUrl) {
      doc.addImage(mapUrl, 'PNG', 12, y, 186, 62);
    }
    drawFooter(doc, `Entry ${idx + 1}/${entries.length} • Page 1 of ${totalPagesForEntry}`, report.generatedAt);

    // =========================================================================
    // PAGE 2 – WORK EXECUTION & QUALITY CONTROL
    // =========================================================================
    doc.addPage();
    drawA4HeaderBand(
      doc,
      `${report.project.name} — WORK EXECUTION & QUALITY CONTROL`,
      subtitle,
      `Entry ${idx + 1}/${entries.length} • P2/${totalPagesForEntry}`
    );

    let y2 = 31;
    y2 = drawSectionHeader(doc, y2, '1. WORK EXECUTION SUMMARY & DAILY UNIT TOTALS');
    y2 = drawSimpleTable(
      doc,
      y2,
      ['Unit Group', 'Daily Planned', 'Daily Achieved', 'Daily Balance', 'Completion %', 'Entries'],
      report.dailySummary.unitSummaries.map((u) => [
        u.unit,
        formatQty(u.plannedQty),
        formatQty(u.achievedQty),
        formatQty(u.balanceQty),
        `${u.completionPct.toFixed(1)}%`,
        u.entryCount,
      ]),
      [28, 34, 34, 34, 32, 24]
    );

    y2 = drawSectionHeader(doc, y2, '2. ACTIVITY COMPLETION STATUS (SELECTED DATE)');
    y2 = drawSimpleTable(
      doc,
      y2,
      ['BOQ', 'Activity Short Name', 'Unit', 'Planned', 'Achieved', 'Balance', 'Ach %'],
      report.activitySummary.map((a) => [
        a.boqSNo,
        a.shortName,
        a.unit,
        formatQty(a.plannedQty),
        formatQty(a.achievedQty),
        formatQty(a.balanceQty),
        `${a.completionPct.toFixed(1)}%`,
      ]),
      [14, 68, 16, 22, 22, 22, 22]
    );

    y2 = drawSectionHeader(doc, y2, '3. QUALITY CONTROL EVIDENCE GALLERY');
    if (entry.qcEvidencePhotos.length === 0) {
      doc.setFontSize(8);
      doc.text('No separate Quality Control evidence photographs attached for this entry.', 14, y2 + 4);
      y2 += 12;
    } else {
      const qcImgs = await Promise.all(
        entry.qcEvidencePhotos.slice(0, 3).map((q) => fetchAuthenticatedImageDataUrl(apiFetch, q.url))
      );
      entry.qcEvidencePhotos.slice(0, 3).forEach((q, qIdx) => {
        const qx = 12 + qIdx * 63;
        doc.rect(qx, y2, 60, 42, 'S');
        if (qcImgs[qIdx]) {
          doc.addImage(qcImgs[qIdx]!, 'JPEG', qx + 1.5, y2 + 1.5, 57, 30);
        }
        doc.setFontSize(6.5);
        doc.text(`${q.source} • ${q.evidenceCategory}`.slice(0, 34), qx + 2, y2 + 36);
        doc.text(q.originalFileName.slice(0, 32), qx + 2, y2 + 40);
      });
      y2 += 47;
    }

    y2 = drawSectionHeader(doc, y2, '4. BC / DBM QUALITY INSPECTION CHECKLIST SUMMARY');
    if (entry.checklist) {
      const cs = entry.checklist.complianceSummary;
      y2 = drawSimpleTable(
        doc,
        y2,
        ['Checklist Type', 'Layer No.', 'YES', 'NO', 'NA', 'Submitted By'],
        [
          [
            entry.checklist.checklistType,
            entry.checklist.headerData?.layerNumber || 'N/A',
            cs?.yesCount ?? 0,
            cs?.noCount ?? 0,
            cs?.naCount ?? 0,
            entry.checklist.submittedByName,
          ],
        ],
        [32, 32, 22, 22, 22, 56]
      );
    } else {
      doc.setFontSize(8);
      doc.text(
        entry.checklistTemplateKey
          ? `${entry.checklistTemplateKey} Quality Inspection Checklist is PENDING submission.`
          : 'Quality checklist is not configured / required for this activity.',
        14,
        y2 + 4
      );
      y2 += 12;
    }

    y2 = drawSectionHeader(doc, y2, '5. OBSERVATIONS, REMARKS & SIGN-OFF');
    doc.setFontSize(8);
    doc.text(`Morning Remarks: ${entry.plannedRemarks || 'Not Captured'}`, 14, y2 + 4);
    doc.text(`Evening Remarks: ${entry.actualRemarks || entry.remarks || 'Not Captured'}`, 14, y2 + 10);

    // Static report sign-off boxes (not an approval workflow)
    const signY = Math.max(y2 + 22, 232);
    ['Prepared By (Field Team Lead)', 'Checked By (Quality Control)', 'Approved By (Project Engineer)'].forEach(
      (label, sIdx) => {
        const sx = 12 + sIdx * 63;
        doc.rect(sx, signY, 60, 26, 'S');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text(label, sx + 3, signY + 6);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.text(sIdx === 0 ? entry.teamLead.fullName : 'Signature: ______________', sx + 3, signY + 18);
        doc.text('Date: ____/____/20__', sx + 3, signY + 23);
      }
    );

    drawFooter(doc, `Entry ${idx + 1}/${entries.length} • Page 2 of ${totalPagesForEntry}`, report.generatedAt);

    // =========================================================================
    // PAGES 3 & 4 – DYNAMIC QUALITY INSPECTION CHECKLIST (ONLY IF EXISTS)
    // =========================================================================
    if (entry.checklist) {
      const chk = entry.checklist;
      const itemsS12 = chk.items.filter((i) => i.section !== 'SAFETY');
      const itemsS3 = chk.items.filter((i) => i.section === 'SAFETY');

      // Page 3: Checklist Header + Laying & Compaction
      doc.addPage();
      drawA4HeaderBand(
        doc,
        `${chk.checklistType} QUALITY INSPECTION CHECKLIST (SECTIONS 1 & 2)`,
        subtitle,
        `Entry ${idx + 1}/${entries.length} • P3/4`
      );
      let y3 = 31;
      y3 = drawSectionHeader(doc, y3, 'CHECKLIST HEADER DETAILS');
      y3 = drawSimpleTable(
        doc,
        y3,
        ['Field', 'Value', 'Field', 'Value'],
        [
          ['Description', chk.headerData?.descriptionOfWork || entry.activityShortName, 'Date & Time', chk.submittedAt ? new Date(chk.submittedAt).toLocaleString() : entry.workDate],
          ['Chainage', chk.headerData?.chainageText || `${formatChainagePlus(entry.fromChainageM)} – ${formatChainagePlus(entry.toChainageM)}`, 'Side / Lane', `${entry.side} • ${entry.lane}`],
          ['Layer Number', chk.headerData?.layerNumber || 'Not Applicable', 'Inspector', chk.submittedByName],
        ],
        [28, 66, 28, 64]
      );

      y3 = drawSectionHeader(doc, y3, 'SECTION 1 (LAYING) & SECTION 2 (COMPACTION) INSPECTION');
      y3 = drawSimpleTable(
        doc,
        y3,
        ['Sec', 'Code', 'Inspection Item', 'Status', 'Remarks'],
        itemsS12.map((it) => [it.section, it.itemCode, it.questionText, it.status, it.remarks || '-']),
        [24, 14, 92, 16, 40]
      );
      drawFooter(doc, `Entry ${idx + 1}/${entries.length} • Page 3 of 4`, report.generatedAt);

      // Page 4: Safety & Compliance Summary
      doc.addPage();
      drawA4HeaderBand(
        doc,
        `${chk.checklistType} QUALITY INSPECTION CHECKLIST (SECTION 3 & COMPLIANCE)`,
        subtitle,
        `Entry ${idx + 1}/${entries.length} • P4/4`
      );
      let y4 = 31;
      y4 = drawSectionHeader(doc, y4, 'SECTION 3 – SAFETY & TRAFFIC MANAGEMENT');
      y4 = drawSimpleTable(
        doc,
        y4,
        ['Code', 'Inspection Item', 'Status', 'Remarks'],
        itemsS3.map((it) => [it.itemCode, it.questionText, it.status, it.remarks || '-']),
        [16, 108, 18, 44]
      );

      y4 = drawSectionHeader(doc, y4, 'COMPLIANCE SUMMARY & AUDIT HISTORY');
      const cs = chk.complianceSummary;
      const compPct =
        cs && cs.totalCount - cs.naCount > 0
          ? ((cs.yesCount / (cs.totalCount - cs.naCount)) * 100).toFixed(1)
          : '100.0';
      y4 = drawSimpleTable(
        doc,
        y4,
        ['Total Checks', 'YES', 'NO', 'NA', 'Compliance %', 'Audit Revisions'],
        [[cs?.totalCount ?? 0, cs?.yesCount ?? 0, cs?.noCount ?? 0, cs?.naCount ?? 0, `${compPct}%`, chk.auditTrail.length]],
        [30, 26, 26, 26, 38, 40]
      );
      drawFooter(doc, `Entry ${idx + 1}/${entries.length} • Page 4 of 4`, report.generatedAt);
    }
  }

  doc.save(`BFHL_Single_Day_Report_${report.selectedDate}.pdf`);
}

export async function exportOverallProjectPdf(
  report: OverallReportResponse,
  apiFetch: ApiFetchFn
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const rangeStr = `${report.appliedFilters.startDate || 'Start'} to ${
    report.appliedFilters.endDate || 'Latest'
  }`;
  const subtitle = `${report.project.section} (${report.project.state}) • Period: ${rangeStr}`;

  // PAGE 1: Executive Summary and Project KPIs
  drawA4HeaderBand(doc, `${report.project.name} — OVERALL PROJECT REPORT`, subtitle, 'Page 1 of 6');
  let y1 = 31;
  const ex = report.executiveSummary;
  y1 = drawSectionHeader(doc, y1, 'PAGE 1: EXECUTIVE SUMMARY & PROJECT KPIs');
  y1 = drawSimpleTable(
    doc,
    y1,
    ['Metric', 'Value', 'Metric', 'Value'],
    [
      ['Total Corridor Length', `${report.project.corridor.totalLengthKm.toFixed(3)} km`, 'Total BOQ Activities', ex.totalBoqActivities],
      ['Total Work Entries', ex.totalEntries, 'Operational / Zero-Output Days', `${ex.operationalDaysCount} / ${ex.zeroOutputDaysCount}`],
      ['BOQ Value Progress', `${ex.boqValueProgressPct.toFixed(2)}%`, 'Photo Verified Submissions', ex.verifiedPhotoEntries],
      ['Checklists Verified / Pending', `${ex.checklistStats.verified} / ${ex.checklistStats.pending}`, 'GPS Verified / Pending Align', `${ex.gpsStats.verified} / ${ex.gpsStats.pendingAlignment}`],
    ],
    [48, 45, 52, 41]
  );

  y1 = drawSectionHeader(doc, y1, 'UNIT-WISE CUMULATIVE PROGRESS (NEVER MIXING UNITS)');
  y1 = drawSimpleTable(
    doc,
    y1,
    ['Unit', 'BOQ Target', 'Planned', 'Achieved', 'Balance', 'Ach %', 'Avg Daily', 'Peak Day'],
    ex.unitSummaries.map((u) => [
      u.unit,
      formatQty(u.boqTargetQty),
      formatQty(u.plannedQty),
      formatQty(u.achievedQty),
      formatQty(u.balanceQty),
      `${u.completionPct.toFixed(1)}%`,
      formatQty(u.avgDailyOutput),
      u.peakOutputDay ? `${u.peakOutputDay.workDate} (${formatQty(u.peakOutputDay.achievedQty)})` : 'N/A',
    ]),
    [14, 24, 22, 22, 22, 16, 22, 44]
  );
  drawFooter(doc, 'Page 1 of 6', report.generatedAt);

  // PAGE 2: Activity-Wise Progress & BOQ Comparison
  doc.addPage();
  drawA4HeaderBand(doc, `${report.project.name} — ACTIVITY & BOQ PROGRESS`, subtitle, 'Page 2 of 6');
  let y2 = 31;
  y2 = drawSectionHeader(doc, y2, 'PAGE 2: ACTIVITY-WISE PROGRESS & BOQ COMPARISON (24 ITEMS)');
  drawSimpleTable(
    doc,
    y2,
    ['BOQ', 'Activity Short Name', 'Unit', 'BOQ Target', 'Planned', 'Achieved', 'Balance', 'BOQ Rem', 'BOQ %'],
    report.activityBreakdown.map((a) => [
      a.boqSNo,
      a.shortName,
      a.unit,
      formatQty(a.boqTargetQty),
      formatQty(a.plannedQty),
      formatQty(a.achievedQty),
      formatQty(a.balanceQty),
      formatQty(a.boqRemainingQty),
      `${a.boqProgressPct.toFixed(1)}%`,
    ]),
    [12, 54, 14, 22, 18, 18, 16, 18, 14]
  );
  drawFooter(doc, 'Page 2 of 6', report.generatedAt);

  // PAGE 3: Date-Wise Cumulative Progress Timeline
  doc.addPage();
  drawA4HeaderBand(doc, `${report.project.name} — DATE-WISE TIMELINE`, subtitle, 'Page 3 of 6');
  let y3 = 31;
  y3 = drawSectionHeader(doc, y3, 'PAGE 3: DATE-WISE CUMULATIVE PROGRESS CHART & TIMELINE');
  const chartUrl = renderOverallCumulativeChartDataUrl(report.dateTimeline);
  if (chartUrl) {
    doc.addImage(chartUrl, 'PNG', 12, y3, 186, 56);
    y3 += 60;
  }
  drawSimpleTable(
    doc,
    y3,
    ['Date', 'Entries', 'Sqmt (Day / Cum)', 'Cum (Day / Cum)', 'MT (Day / Cum)', 'Zero Day'],
    report.dateTimeline.map((d) => [
      d.workDate,
      d.entryCount,
      `${formatQty(d.units.Sqmt.dailyAchieved)} / ${formatQty(d.units.Sqmt.cumulativeAchieved)}`,
      `${formatQty(d.units.Cum.dailyAchieved)} / ${formatQty(d.units.Cum.cumulativeAchieved)}`,
      `${formatQty(d.units.MT.dailyAchieved)} / ${formatQty(d.units.MT.cumulativeAchieved)}`,
      d.isZeroOutputDay ? 'YES' : 'NO',
    ]),
    [24, 16, 44, 44, 40, 18]
  );
  drawFooter(doc, 'Page 3 of 6', report.generatedAt);

  // PAGE 4: Chainage-Wise Execution Register
  doc.addPage();
  drawA4HeaderBand(doc, `${report.project.name} — CHAINAGE EXECUTION REGISTER`, subtitle, 'Page 4 of 6');
  let y4 = 31;
  y4 = drawSectionHeader(doc, y4, 'PAGE 4: CHAINAGE-WISE WORK EXECUTION REGISTER');
  drawSimpleTable(
    doc,
    y4,
    ['Date', 'Activity', 'Side/Ln', 'Chainage', 'Unit', 'Plan', 'Ach', 'Status', 'Team Lead'],
    report.chainageRegister.map((r) => [
      r.workDate,
      r.activityShortName,
      `${r.side}/${r.lane}`,
      `${formatChainagePlus(r.fromChainageM)}–${formatChainagePlus(r.toChainageM)}`,
      r.unit,
      formatQty(r.plannedQty),
      formatQty(r.actualAchievedQty),
      r.status === 'PARTIALLY_COMPLETED' ? 'PARTIAL' : r.status,
      r.teamLeadName,
    ]),
    [20, 38, 16, 36, 12, 14, 14, 18, 18]
  );
  drawFooter(doc, 'Page 4 of 6', report.generatedAt);

  // PAGE 5: Quality Assurance & Checklist Audit Matrix
  doc.addPage();
  drawA4HeaderBand(doc, `${report.project.name} — QA & CHECKLIST AUDIT MATRIX`, subtitle, 'Page 5 of 6');
  let y5 = 31;
  y5 = drawSectionHeader(doc, y5, 'PAGE 5: QUALITY ASSURANCE & CHECKLIST AUDIT MATRIX');
  if (report.checklistAuditMatrix.length === 0) {
    doc.setFontSize(9);
    doc.text('No BC/DBM checklist-applicable work entries exist in the selected range.', 14, y5 + 6);
  } else {
    drawSimpleTable(
      doc,
      y5,
      ['Date', 'Activity', 'Chainage', 'Type', 'Layer', 'YES/NO/NA', 'Status', 'Rev'],
      report.checklistAuditMatrix.map((c) => [
        c.workDate,
        c.activityShortName,
        `${formatChainagePlus(c.fromChainageM)}–${formatChainagePlus(c.toChainageM)}`,
        c.checklistType,
        c.layerNumber || '-',
        `${c.yesCount}/${c.noCount}/${c.naCount}`,
        c.status,
        c.revisionsCount,
      ]),
      [22, 34, 38, 16, 20, 22, 22, 12]
    );
  }
  drawFooter(doc, 'Page 5 of 6', report.generatedAt);

  // PAGE 6: Work Evidence Gallery & Official Summary
  doc.addPage();
  drawA4HeaderBand(doc, `${report.project.name} — WORK EVIDENCE GALLERY`, subtitle, 'Page 6 of 6');
  let y6 = 31;
  y6 = drawSectionHeader(doc, y6, 'PAGE 6: BEFORE / AFTER WORK EVIDENCE GALLERY & SIGN-OFF');

  const galleryItems = report.evidenceGallery.slice(0, 6);
  if (galleryItems.length === 0) {
    doc.setFontSize(9);
    doc.text('No uploaded photographic proof exists in the selected date range.', 14, y6 + 6);
  } else {
    const imgs = await Promise.all(
      galleryItems.map((g) => fetchAuthenticatedImageDataUrl(apiFetch, g.url))
    );
    galleryItems.forEach((g, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 12 + col * 95;
      const by = y6 + row * 56;
      doc.setDrawColor(203, 213, 225);
      doc.rect(bx, by, 91, 52, 'S');
      if (imgs[idx]) {
        doc.addImage(imgs[idx]!, 'JPEG', bx + 2, by + 2, 87, 36);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text(`${g.photoType} • ${g.activityShortName} (${g.workDate})`.slice(0, 44), bx + 2, by + 43);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.text(
        `Ch. ${formatChainagePlus(g.fromChainageM)} | GPS: ${
          g.gpsVerification?.verificationResult || 'PENDING_ALIGNMENT'
        }`,
        bx + 2,
        by + 48
      );
    });
  }

  ['Prepared By (Planning / MIS)', 'Checked By (QA / QC)', 'Approved By (Project Head)'].forEach(
    (label, sIdx) => {
      const sx = 12 + sIdx * 63;
      doc.rect(sx, 248, 60, 24, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(label, sx + 3, 254);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.text('Signature: ______________', sx + 3, 265);
      doc.text('Date: ____/____/20__', sx + 3, 270);
    }
  );
  drawFooter(doc, 'Page 6 of 6', report.generatedAt);

  doc.save(`BFHL_Overall_Project_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportSingleDayExcel(report: SingleDayReportResponse): void {
  const wb = XLSX.utils.book_new();

  // 1. Daily Summary
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['BFHL SINGLE DAY REPORT SUMMARY', ''],
      ['Project', report.project.name],
      ['Section', `${report.project.section} (${report.project.state})`],
      ['Work Date', report.selectedDate],
      ['Total Work Entries', report.dailySummary.totalEntries],
      ['Active Activities', report.dailySummary.totalActivities],
      ['Photo Verified Entries', report.dailySummary.photoStats.verifiedPhotoEntries],
      ['Photo Pending Entries', report.dailySummary.photoStats.pendingPhotoEntries],
      [],
      ['Unit Group', 'Planned Qty', 'Achieved Qty', 'Balance Qty', 'Completion %', 'Avg Daily Project-Wide', 'Entries'],
      ...report.dailySummary.unitSummaries.map((u) => [
        u.unit,
        u.plannedQty,
        u.achievedQty,
        u.balanceQty,
        u.completionPct,
        u.avgDailyAchievedProjectWide,
        u.entryCount,
      ]),
    ]),
    'Daily Summary'
  );

  // 2. Work Entries
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Work Date', 'BOQ S.No.', 'Activity', 'Type', 'Side', 'Lane', 'From Ch.', 'To Ch.', 'Length (m)', 'Width (m)', 'Depth (m)', 'Unit', 'Planned', 'Achieved', 'Balance', 'Ach %', 'Status', 'Team Lead', 'GPS Status', 'Photo Compliance', 'Checklist Status'],
      ...report.entries.map((e) => [
        e.workDate,
        e.boqSNo,
        e.activityShortName,
        e.activityType,
        e.side,
        e.lane,
        formatChainagePlus(e.fromChainageM),
        formatChainagePlus(e.toChainageM),
        e.lengthM,
        e.widthM ?? 'N/A',
        e.depthM ?? 'N/A',
        e.unit,
        e.plannedQty,
        e.actualAchievedQty,
        e.pendingQty,
        e.completionPct,
        e.status,
        e.teamLead.fullName,
        e.gpsStatus,
        e.photoComplianceStatus,
        e.checklistStatus,
      ]),
    ]),
    'Work Entries'
  );

  // 3. Planned vs Actual
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Activity', 'Unit', 'Planned From', 'Planned To', 'Planned Qty', 'Actual From', 'Actual To', 'Actual Qty', 'Balance Qty', 'Completion %'],
      ...report.entries.map((e) => [
        e.activityShortName,
        e.unit,
        formatChainagePlus(e.plannedFromChainageM),
        formatChainagePlus(e.plannedToChainageM),
        e.plannedQty,
        e.actualFromChainageM != null ? formatChainagePlus(e.actualFromChainageM) : 'Pending',
        e.actualToChainageM != null ? formatChainagePlus(e.actualToChainageM) : 'Pending',
        e.actualAchievedQty,
        e.pendingQty,
        e.completionPct,
      ]),
    ]),
    'Planned vs Actual'
  );

  // 4. Activity Progress
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['BOQ S.No.', 'Activity Name', 'Type', 'Unit', 'BOQ Target', 'Daily Planned', 'Daily Achieved', 'Daily Balance', 'Completion %', 'Entries'],
      ...report.activitySummary.map((a) => [
        a.boqSNo,
        a.shortName,
        a.activityType,
        a.unit,
        a.boqTargetQty,
        a.plannedQty,
        a.achievedQty,
        a.balanceQty,
        a.completionPct,
        a.entryCount,
      ]),
    ]),
    'Activity Progress'
  );

  // 5. QC Evidence
  const qcRows: Array<Array<string | number>> = [];
  for (const e of report.entries) {
    for (const q of e.qcEvidencePhotos) {
      qcRows.push([
        e.workDate,
        e.activityShortName,
        e.side,
        q.source,
        q.evidenceCategory,
        q.originalFileName,
        q.capturedAt || '',
      ]);
    }
  }
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Work Date', 'Activity', 'Side', 'Source', 'Evidence Category', 'File Name', 'Captured At'],
      ...qcRows,
    ]),
    'QC Evidence'
  );

  // 6. Photo Details (No private storage URLs)
  const photoRows: Array<Array<string | number>> = [];
  for (const e of report.entries) {
    for (const p of [...e.beforePhotos, ...e.afterPhotos]) {
      photoRows.push([
        e.workDate,
        e.activityShortName,
        p.photoType,
        p.evidenceCategory || '',
        p.capturedAt || '',
        p.gpsLocation ? `${p.gpsLocation.latitude}, ${p.gpsLocation.longitude}` : 'N/A',
        p.gpsLocation?.accuracyM ?? 'N/A',
        p.gpsVerification?.matchedChainageText || 'Pending Alignment',
        p.gpsVerification?.distanceFromAlignmentM ?? 'N/A',
        p.gpsVerification?.verificationResult || 'PENDING_ALIGNMENT',
      ]);
    }
  }
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Work Date', 'Activity', 'Stage', 'Category', 'Captured At', 'GPS Coordinates', 'Accuracy (m)', 'Matched Ch.', 'Distance (m)', 'Verification Status'],
      ...photoRows,
    ]),
    'Photo Details'
  );

  // 7. Checklist Details
  const chkRows: Array<Array<string | number>> = [];
  for (const e of report.entries) {
    if (!e.checklist) continue;
    for (const it of e.checklist.items) {
      chkRows.push([
        e.workDate,
        e.activityShortName,
        e.checklist.checklistType,
        e.checklist.headerData?.layerNumber || 'N/A',
        it.section,
        it.itemCode,
        it.questionText,
        it.status,
        it.remarks || '',
        e.checklist.submittedByName,
      ]);
    }
  }
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Work Date', 'Activity', 'Checklist Type', 'Layer No.', 'Section', 'Item Code', 'Question', 'Answer', 'Remarks', 'Inspector'],
      ...chkRows,
    ]),
    'Checklist Details'
  );

  XLSX.writeFile(wb, `BFHL_Single_Day_Report_${report.selectedDate}.xlsx`);
}

export function exportOverallExcel(report: OverallReportResponse): void {
  const wb = XLSX.utils.book_new();
  const ex = report.executiveSummary;

  // 1. Project Overview
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['BFHL OVERALL PROJECT REPORT OVERVIEW', ''],
      ['Project', report.project.name],
      ['Section', `${report.project.section} (${report.project.state})`],
      ['Corridor', `Ch. ${formatChainagePlus(report.project.corridor.startChainageM)} – ${formatChainagePlus(report.project.corridor.endChainageM)} (${report.project.corridor.totalLengthKm} km)`],
      ['Total Work Entries', ex.totalEntries],
      ['Operational Days', ex.operationalDaysCount],
      ['Zero-Output Days', ex.zeroOutputDaysCount],
      ['BOQ Value Progress (%)', ex.boqValueProgressPct],
      ['Photo Verified Entries', ex.verifiedPhotoEntries],
      [],
      ['Unit Group', 'BOQ Target', 'Planned', 'Achieved', 'Balance', 'Completion %', 'Avg Daily Output', 'Peak Output Day'],
      ...ex.unitSummaries.map((u) => [
        u.unit,
        u.boqTargetQty,
        u.plannedQty,
        u.achievedQty,
        u.balanceQty,
        u.completionPct,
        u.avgDailyOutput,
        u.peakOutputDay ? `${u.peakOutputDay.workDate} (${u.peakOutputDay.achievedQty})` : 'N/A',
      ]),
    ]),
    'Project Overview'
  );

  // 2. Activity Breakdown
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['BOQ S.No.', 'Activity', 'Type', 'Unit', 'BOQ Target', 'Planned Qty', 'Achieved Qty', 'Balance Qty', 'BOQ Remaining', 'Completion %', 'BOQ Progress %', 'Entries'],
      ...report.activityBreakdown.map((a) => [
        a.boqSNo,
        a.shortName,
        a.activityType,
        a.unit,
        a.boqTargetQty,
        a.plannedQty,
        a.achievedQty,
        a.balanceQty,
        a.boqRemainingQty,
        a.completionPct,
        a.boqProgressPct,
        a.entryCount,
      ]),
    ]),
    'Activity Breakdown'
  );

  // 3. Date Timeline
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Work Date', 'Entries', 'Zero-Output Day', 'Sqmt Day', 'Sqmt Cum', 'Cum Day', 'Cum Cum', 'MT Day', 'MT Cum'],
      ...report.dateTimeline.map((d) => [
        d.workDate,
        d.entryCount,
        d.isZeroOutputDay ? 'YES' : 'NO',
        d.units.Sqmt.dailyAchieved,
        d.units.Sqmt.cumulativeAchieved,
        d.units.Cum.dailyAchieved,
        d.units.Cum.cumulativeAchieved,
        d.units.MT.dailyAchieved,
        d.units.MT.cumulativeAchieved,
      ]),
    ]),
    'Date Timeline'
  );

  // 4. Chainage Register
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Work Date', 'BOQ S.No.', 'Activity', 'Side', 'Lane', 'From Ch.', 'To Ch.', 'Length (m)', 'Unit', 'Planned', 'Achieved', 'Balance', 'Status', 'Team Lead', 'GPS Status', 'Photo Compliance'],
      ...report.chainageRegister.map((r) => [
        r.workDate,
        r.boqSNo,
        r.activityShortName,
        r.side,
        r.lane,
        formatChainagePlus(r.fromChainageM),
        formatChainagePlus(r.toChainageM),
        r.lengthM,
        r.unit,
        r.plannedQty,
        r.actualAchievedQty,
        r.balanceQty,
        r.status,
        r.teamLeadName,
        r.gpsStatus,
        r.photoComplianceStatus,
      ]),
    ]),
    'Chainage Register'
  );

  // 5. Quality Checklists
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Work Date', 'Activity', 'Side', 'Lane', 'From Ch.', 'To Ch.', 'Checklist Type', 'Layer No.', 'Status', 'YES', 'NO', 'NA', 'Inspector', 'Audit Revisions'],
      ...report.checklistAuditMatrix.map((c) => [
        c.workDate,
        c.activityShortName,
        c.side,
        c.lane,
        formatChainagePlus(c.fromChainageM),
        formatChainagePlus(c.toChainageM),
        c.checklistType,
        c.layerNumber || 'N/A',
        c.status,
        c.yesCount,
        c.noCount,
        c.naCount,
        c.submittedByName || 'Pending',
        c.revisionsCount,
      ]),
    ]),
    'Quality Checklists'
  );

  XLSX.writeFile(wb, `BFHL_Overall_Project_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
