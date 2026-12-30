import fs from 'fs';
import path from 'path';
import request from 'supertest';
import * as XLSX from 'xlsx';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  Activity,
  ActivityRate,
  DailyWorkEntry,
  ExcelImportBatch,
  Project,
  User,
  WorkBillingRecord,
  WorkEntryAuditLog,
} from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';
import { syncUpdatedBoqMaster } from '../src/utils/syncUpdatedBoq';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let adminToken = '';
let tlToken = '';
let projectId = '';

const REAL_DPR_PATH = path.resolve(
  __dirname,
  '../../Data/DPR_BFHL_Baharampore Bypass rectification.xlsx'
);

function buildSyntheticWorkbook(rows: any[][], sheetName = 'DPR'): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

describe('BFHL Complete Master Update: BOQ 1A/1B + DPR Excel Import + Unified Reporting', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_master_update_test'));
    await ensureBfhlMasterData();
    await syncUpdatedBoqMaster();

    const pwHash = await AuthService.hashPassword('DprTest@2026');
    const admin = await User.create({
      fullName: 'BFHL Master Admin',
      username: 'master.admin',
      email: 'master.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    await User.create({
      fullName: 'Field Team Lead',
      username: 'master.tl',
      email: 'master.tl@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });

    app = createApp();
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'master.admin', password: 'DprTest@2026' })
    ).body.data.token;
    tlToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'master.tl', password: 'DprTest@2026' })
    ).body.data.token;

    const proj = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    if (!proj) throw new Error('BFHL-NH12 project missing.');
    projectId = proj._id.toString();

    // Pre-configure Billing Rate Master for 1B (₹90) to verify historical rate difference preservation (BOQ = ₹128)
    const milling1b = await Activity.findOne({ code: 'MILLING_2' }).lean();
    if (!milling1b) throw new Error('MILLING_2 (1B) missing.');
    await ActivityRate.create({
      projectId: proj._id,
      activityId: milling1b._id,
      boqSNo: milling1b.boqSNo,
      activityShortName: milling1b.shortName,
      unit: milling1b.unit,
      rateInr: 90,
      effectiveFromDate: '2026-11-01',
      versionNumber: 1,
      rateStatus: 'ACTIVE',
      createdById: admin._id,
      createdByName: admin.fullName,
      updatedById: admin._id,
      updatedByName: admin.fullName,
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('1. Enforces Milling 1A & 1B official descriptions and separate identities', async () => {
    const acts = await Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean();
    expect(acts.length).toBe(24);
    const m1a = acts.find((a) => a.code === 'MILLING_1');
    const m1b = acts.find((a) => a.code === 'MILLING_2');
    expect(m1a?.boqSNo).toBe('1A');
    expect(m1a?.shortName).toBe('1A – Milling: Up to a depth of 100 mm');
    expect(m1b?.boqSNo).toBe('1B');
    expect(m1b?.shortName).toBe('1B – Milling: Above 100 mm');
  });

  it('2. Previews real Data/DPR_BFHL_Baharampore Bypass rectification.xlsx accurately (22 rows, blank rows skipped)', async () => {
    const buf = fs.readFileSync(REAL_DPR_PATH);
    const res = await request(app)
      .post('/api/admin/dpr-import/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', buf, 'DPR_BFHL_Baharampore Bypass rectification.xlsx');

    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.summary.totalRowsScanned).toBe(22);
    expect(d.summary.skippedBlankRows).toBeGreaterThanOrEqual(1970);
    expect(d.summary.validNewCount).toBe(22);
    expect(d.summary.invalidRowCount).toBe(0);
    expect(d.summary.unmappedActivityCount).toBe(0);
    expect(d.summary.dateRangeStart).toBe('2026-11-19');
    expect(d.summary.dateRangeEnd).toBe('2026-12-09');
    expect(d.summary.unitTotalsAllValidInFile).toEqual({
      Sqmt: 10343.69,
      Cum: 1723.32,
      MT: 0,
    });
    expect(d.summary.estimatedBoqValueAllValidInFileInr).toBe(1999255.12);
    expect(d.detectedSchedule).toEqual({
      startDate: '2026-11-16',
      targetCompletionDate: '2027-03-15',
      durationDays: 120,
    });
  });

  it('3. Commits DPR workbook into unified DailyWorkEntry, Billing, Audit, Schedule & ImportHistory', async () => {
    const buf = fs.readFileSync(REAL_DPR_PATH);
    const res = await request(app)
      .post('/api/admin/dpr-import/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('applyScheduleIfDetected', 'true')
      .field('notes', 'Initial historical DPR upload')
      .attach('file', buf, 'DPR_BFHL_Baharampore Bypass rectification.xlsx');

    expect(res.status).toBe(201);
    const b = res.body.data.batch;
    expect(b.importedCount).toBe(22);
    expect(b.updatedCount).toBe(0);
    expect(b.unitTotals).toEqual({ Sqmt: 10343.69, Cum: 1723.32, MT: 0 });
    expect(res.body.data.scheduleUpdated).toBe(true);

    // Verify DailyWorkEntry fields & Billing valuation
    const entries = await DailyWorkEntry.find({ isDeleted: { $ne: true } }).lean();
    expect(entries.length).toBe(22);
    expect(entries.every((e) => e.source === 'EXCEL_IMPORT')).toBe(true);
    expect(entries.every((e) => e.plannedQty === 0)).toBe(true);

    const milling1bBilling = await WorkBillingRecord.find({ boqSNo: '1B' }).lean();
    expect(milling1bBilling.length).toBe(14);
    const total1bAmt = Number(
      milling1bBilling.reduce((s, r) => s + Number(r.calculatedAmountInr), 0).toFixed(2)
    );
    // 10343.69 Sqmt * ₹90 (Billing Rate Master rate preserved, NOT ₹128 BOQ rate)
    expect(total1bAmt).toBe(930932.1);

    const unratedWmmBilling = await WorkBillingRecord.find({ boqSNo: '2' }).lean();
    expect(unratedWmmBilling.every((r) => r.rateStatusAtCalc === 'RATE_NOT_CONFIGURED')).toBe(true);

    // Re-uploading identical file prevents duplicates
    const dupPreview = await request(app)
      .post('/api/admin/dpr-import/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', buf, 'DPR_BFHL_Baharampore Bypass rectification.xlsx');
    expect(dupPreview.status).toBe(200);
    expect(dupPreview.body.data.alreadyImportedIdenticalFile).toBe(true);
    expect(dupPreview.body.data.summary.validNewCount).toBe(0);
    expect(dupPreview.body.data.summary.unchangedDuplicateCount).toBe(22);

    // Import History endpoint reflects the batch
    const histRes = await request(app)
      .get('/api/admin/dpr-import/history')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.totalBatches).toBe(1);
    expect(histRes.body.data.batches[0].importedCount).toBe(22);
  });

  it('4. Detects modified row on re-upload and updates only upon explicit approval', async () => {
    const wb = XLSX.readFile(REAL_DPR_PATH);
    const dprSheet = wb.Sheets['DPR'];
    // Modify Row 3 (index 2 -> sheet cell K3) Qty from 665.26 to 670.00
    dprSheet['K3'] = { t: 'n', v: 670.0 };
    const modifiedBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer;

    const previewRes = await request(app)
      .post('/api/admin/dpr-import/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', modifiedBuf, 'DPR_modified.xlsx');

    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.summary.changedRowCount).toBe(1);
    expect(previewRes.body.data.summary.unchangedDuplicateCount).toBe(21);
    const changedRow = previewRes.body.data.rows.find((r: any) => r.category === 'CHANGED_ROW');
    expect(changedRow.rowNumber).toBe(3);
    expect(changedRow.diffs[0].previousValue).toBe(665.26);
    expect(changedRow.diffs[0].newValue).toBe(670);

    // Commit approving Row 3 update
    const confirmRes = await request(app)
      .post('/api/admin/dpr-import/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('approvedChangedRowNumbers', JSON.stringify([3]))
      .attach('file', modifiedBuf, 'DPR_modified.xlsx');

    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.data.batch.updatedCount).toBe(1);
    expect(confirmRes.body.data.batch.importedCount).toBe(0);
    expect(confirmRes.body.data.batch.skippedDuplicateCount).toBe(21);

    // Restore back to 665.26 so unified report math stays exact against source workbook
    dprSheet['K3'] = { t: 'n', v: 665.26 };
    const restoredBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer;
    await request(app)
      .post('/api/admin/dpr-import/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('approvedChangedRowNumbers', JSON.stringify([3]))
      .attach('file', restoredBuf, 'DPR_restored.xlsx');

    const auditCount = await WorkEntryAuditLog.countDocuments({});
    expect(auditCount).toBeGreaterThanOrEqual(24);
  });

  it('5. Flags ambiguous Milling, UOM mismatches, invalid chainages & allows Admin override + shared Tack Coat', async () => {
    const synthBuf = buildSyntheticWorkbook([
      ['S.No.', 'Date', 'Activity', 'UOM', 'From', 'To', 'Side', 'Length (m)', 'Avg Width (m)', 'Thickness (mm)', 'Qty', 'Remarks'],
      [1, '2026-12-10', 'Milling', 'Sqm', 193000, 193100, 'LHS', 100, 3.5, null, 350, 'Ambiguous depth'],
      [2, '2026-12-10', '1A – Milling: Up to a depth of 100 mm', 'Cum', 193100, 193200, 'LHS', 100, 3.5, null, 350, 'Wrong UOM'],
      [3, '2026-12-10', 'Tack coat (RS-1), before DBM', 'Sqm', 193200, 193300, 'RHS', 100, 3.5, null, 350, 'Before DBM tack'],
      [4, '2026-12-10', 'Tack coat (RS-1), before the wearing course', 'Sqm', 193200, 193300, 'RHS', 100, 3.5, null, 350, 'Before BC tack'],
      [5, '2026-12-10', 'Excavation of earthen shoulder', 'Cum', 180000, 180100, 'RHS', 100, 4, 300, 120, 'Out of corridor'],
    ]);

    const res1 = await request(app)
      .post('/api/admin/dpr-import/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', synthBuf, 'synthetic.xlsx');

    expect(res1.status).toBe(200);
    const d1 = res1.body.data;
    expect(d1.summary.unmappedActivityCount).toBe(1); // Row 2 (Excel rowNumber 2) 'Milling'
    expect(d1.summary.invalidRowCount).toBe(2); // Wrong UOM + Out of corridor
    expect(d1.summary.validNewCount).toBe(2); // Both Tack coat rows share BOQ Item 14!
    expect(d1.errorCsvContent).toContain('Ambiguous Milling');

    // Re-preview with Admin explicit override mapping row 2 -> MILLING_1 (1A)
    const res2 = await request(app)
      .post('/api/admin/dpr-import/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('activityOverrides', JSON.stringify({ 'row:2': 'MILLING_1' }))
      .attach('file', synthBuf, 'synthetic.xlsx');

    expect(res2.status).toBe(200);
    expect(res2.body.data.summary.unmappedActivityCount).toBe(0);
    expect(res2.body.data.summary.validNewCount).toBe(3);
  });

  it('6. Synchronizes Unified Executive Summary, WhatsApp Summary, Chainage Logs, Field Submissions, Strip Chart & Billing', async () => {
    // Also submit a fresh Team Lead planned+actual entry on 2026-12-11 for Milling 1A to test mixed sources
    const m1a = await Activity.findOne({ code: 'MILLING_1' }).lean();
    const createRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        projectId,
        workDate: '2026-12-11',
        activityId: m1a!._id.toString(),
        side: 'LHS',
        lane: 'F/L',
        fromChainageM: 192000,
        toChainageM: 192100,
        plannedWidthM: 3.5,
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    expect(createRes.status).toBe(201);
    const tlEntryId = createRes.body.data.entry._id;

    // Cross-source conflict check: an Excel upload on 2026-12-11 LHS Milling 1A 192000->192050 overlaps Team Lead entry
    const overlapBuf = buildSyntheticWorkbook([
      ['S.No.', 'Date', 'Activity', 'UOM', 'From', 'To', 'Side', 'Length (m)', 'Avg Width (m)', 'Qty', 'Remarks'],
      [1, '2026-12-11', '1A – Milling: Up to a depth of 100 mm', 'Sqm', 192000, 192050, 'LHS', 50, 3.5, 175, 'Overlap test'],
    ]);
    const overlapRes = await request(app)
      .post('/api/admin/dpr-import/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', overlapBuf, 'overlap.xlsx');
    expect(overlapRes.status).toBe(200);
    expect(overlapRes.body.data.summary.crossSourceConflictCount).toBe(1);
    expect(overlapRes.body.data.rows[0].crossSourceConflictWith.entryId).toBe(tlEntryId);

    // Executive Summary reflects unified Excel + Team Lead records + schedule
    const execRes = await request(app)
      .get('/api/admin/executive-summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(execRes.status).toBe(200);
    expect(execRes.body.data.project.schedule.isConfigured).toBe(true);
    expect(execRes.body.data.boqOverview.totalBoqValueInr).toBe(293522024.25);
    expect(execRes.body.data.boqOverview.filteredAchievedValueInr).toBe(1999255.12);
    // Team Lead table must only show 1 submission (from master.tl), NOT the 22 Excel rows!
    const tlPerf = execRes.body.data.teamLeadPerformance.find(
      (t: any) => t.username === 'master.tl'
    );
    expect(tlPerf.totalSubmissions).toBe(1);

    // WhatsApp Summary for 2026-12-09 matches official workbook KPIs
    const waRes = await request(app)
      .get('/api/admin/whatsapp-summary?date=2026-12-09')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(waRes.status).toBe(200);
    const wa = waRes.body.data;
    expect(wa.kpis.todayEntriesCount).toBe(1);
    expect(wa.kpis.todayValueLakh).toBe(0.64);
    expect(wa.kpis.cumulativeValueLakh).toBe(19.99);
    expect(wa.kpis.overallProgressPct).toBe(0.68);
    expect(wa.whatsappText).toContain('Excavation of earthen shoulder');
    expect(wa.whatsappText).toContain('402.48 Cum');

    // Chainage Logs filters cleanly by source=EXCEL_IMPORT vs source=TEAM_LEAD_INPUT
    const clExcelRes = await request(app)
      .get('/api/admin/chainage-logs?source=EXCEL_IMPORT&limit=50')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(clExcelRes.status).toBe(200);
    expect(clExcelRes.body.data.records.length).toBe(22);
    expect(clExcelRes.body.data.records[0].teamLeadName).toBe('Excel DPR Import');

    const [daRes, spRes, fsRes, repRes, billRes] = await Promise.all([
      request(app).get('/api/admin/daily-analytics').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/spatial-alignment').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/field-submissions').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/reports/overall').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/billing/register').set('Authorization', `Bearer ${adminToken}`),
    ]);
    expect(daRes.status).toBe(200);
    expect(spRes.status).toBe(200);
    expect(fsRes.status).toBe(200);
    expect(repRes.status).toBe(200);
    expect(billRes.status).toBe(200);
  });
});
