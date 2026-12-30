import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app';
import {
  Activity,
  DailyWorkEntry,
  Project,
  QualityInspectionChecklist,
  User,
  WorkPhoto,
} from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let adminToken: string;
let tl1Token: string;
let tl1Id: string;
let tl2Id: string;
let projectObj: any;
let activities: any[];

describe('BFHL Admin Executive Summary API - Integration Suite', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_admin_exec_summary_test'));
    await ensureBfhlMasterData();

    app = createApp();
    const pwHash = await AuthService.hashPassword('AdminTestPass@2026');

    await User.create({
      fullName: 'BFHL Project Director',
      username: 'admin.bfhl',
      email: 'admin.bfhl@example.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    const tl1 = await User.create({
      fullName: 'Active Lead One',
      username: 'lead1.bfhl',
      email: 'lead1@example.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    const tl2 = await User.create({
      fullName: 'Zero Submission Lead',
      username: 'lead2.bfhl',
      email: 'lead2@example.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    tl1Id = tl1._id.toString();
    tl2Id = tl2._id.toString();

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ usernameOrEmail: 'admin.bfhl', password: 'AdminTestPass@2026' });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.token;

    const tlLogin = await request(app)
      .post('/api/auth/login')
      .send({ usernameOrEmail: 'lead1.bfhl', password: 'AdminTestPass@2026' });
    expect(tlLogin.status).toBe(200);
    tl1Token = tlLogin.body.data.token;

    projectObj = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    activities = await Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean();

    const milling1 = activities.find((a) => a.code === 'MILLING_1');
    const subgrade = activities.find((a) => a.code === 'SUBGRADE_EARTHEN_SHOULDERS');
    const tackCoat = activities.find((a) => a.code === 'TACK_COAT');
    const cement = activities.find((a) => a.code === 'ADDITIONAL_CEMENT');
    const ctb = activities.find((a) => a.code === 'CTB_FIBRE_GRID');

    // 1) Completed Milling1 entry on RHS 191.700-191.900 (200m * 3.5m = 700 Sqmt), rate 86 -> Rs 60,200
    const e1 = await DailyWorkEntry.create({
      projectId: projectObj._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-06',
      activityId: milling1._id,
      activityType: milling1.activityType,
      activityShortName: milling1.shortName,
      boqSNo: milling1.boqSNo,
      boqDescription: milling1.boqDescription,
      unit: milling1.unit,
      measurementFormula: milling1.measurementFormula,
      side: 'RHS',
      lane: 'F/L',
      fromChainageM: 191700,
      toChainageM: 191900,
      plannedFromChainageM: 191700,
      plannedToChainageM: 191900,
      plannedLengthM: 200,
      plannedWidthM: 3.5,
      plannedQty: 700,
      actualFromChainageM: 191700,
      actualToChainageM: 191900,
      actualWidthM: 3.5,
      actualAchievedQty: 700,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      actualSubmittedAt: new Date(),
      editCount: 1,
    });

    // Attach PENDING_ALIGNMENT photo -> must NOT be counted as GPS verified
    await WorkPhoto.create({
      workEntryId: e1._id,
      photoType: 'BEFORE',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: 'test/before1.jpg',
      url: '/api/work-entries/x/photos/file/test/before1.jpg',
      originalFileName: 'before1.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 12000,
      capturedAt: new Date(),
      gpsLocation: { latitude: 24.1, longitude: 88.2, accuracyM: 15 },
      gpsVerification: {
        enteredFromChainageM: 191700,
        enteredToChainageM: 191900,
        workRangeText: '191+700 – 191+900',
        verificationResult: 'PENDING_ALIGNMENT',
        verifiedAt: new Date(),
        captureSource: 'LIVE_CAMERA',
      },
      uploadedById: tl1._id,
    });

    // 2) Overlapping Tack Coat on RHS 191.700-191.900 on same date (different activity)
    // Deduplicated RHS linear coverage must stay 200m (NOT 400m)!
    await DailyWorkEntry.create({
      projectId: projectObj._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-06',
      activityId: tackCoat._id,
      activityType: tackCoat.activityType,
      activityShortName: tackCoat.shortName,
      boqSNo: tackCoat.boqSNo,
      boqDescription: tackCoat.boqDescription,
      unit: tackCoat.unit,
      measurementFormula: tackCoat.measurementFormula,
      side: 'RHS',
      lane: 'F/L',
      fromChainageM: 191700,
      toChainageM: 191900,
      plannedFromChainageM: 191700,
      plannedToChainageM: 191900,
      plannedLengthM: 200,
      plannedWidthM: 3.5,
      plannedQty: 700,
      actualFromChainageM: 191700,
      actualToChainageM: 191900,
      actualWidthM: 3.5,
      actualAchievedQty: 500, // Partial: pending 200 Sqmt
      entryStage: 'COMPLETED',
      status: 'PARTIALLY_COMPLETED',
      actualSubmittedAt: new Date(),
    });

    // 3) Morning-only PLANNED Subgrade (Cum) entry on LHS -> plannedQty 600, achieved 0, pending 600
    await DailyWorkEntry.create({
      projectId: projectObj._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-07',
      activityId: subgrade._id,
      activityType: subgrade.activityType,
      activityShortName: subgrade.shortName,
      boqSNo: subgrade.boqSNo,
      boqDescription: subgrade.boqDescription,
      unit: subgrade.unit,
      measurementFormula: subgrade.measurementFormula,
      side: 'LHS',
      lane: 'S/L',
      fromChainageM: 191720,
      toChainageM: 191800,
      plannedFromChainageM: 191720,
      plannedToChainageM: 191800,
      plannedLengthM: 80,
      plannedWidthM: 10,
      plannedDepthM: 0.75,
      plannedQty: 600,
      entryStage: 'BEFORE',
      status: 'PLANNED',
    });

    // 4) Miscellaneous Cement (MT) with Over-Execution against BOQ (750 MT BOQ target, 800 MT achieved)
    await DailyWorkEntry.create({
      projectId: projectObj._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-07',
      activityId: cement._id,
      activityType: cement.activityType,
      activityShortName: cement.shortName,
      boqSNo: cement.boqSNo,
      boqDescription: cement.boqDescription,
      unit: cement.unit,
      measurementFormula: cement.measurementFormula,
      side: 'LHS',
      lane: 'F/L',
      fromChainageM: 191720,
      toChainageM: 191740,
      plannedFromChainageM: 191720,
      plannedToChainageM: 191740,
      plannedLengthM: 20,
      plannedQty: 800,
      actualFromChainageM: 191720,
      actualToChainageM: 191740,
      actualAchievedQty: 800,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      actualSubmittedAt: new Date(),
    });

    // 5) Soft-deleted CTB entry -> MUST NEVER appear in any totals
    await DailyWorkEntry.create({
      projectId: projectObj._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-07',
      activityId: ctb._id,
      activityType: ctb.activityType,
      activityShortName: ctb.shortName,
      boqSNo: ctb.boqSNo,
      boqDescription: ctb.boqDescription,
      unit: ctb.unit,
      measurementFormula: ctb.measurementFormula,
      side: 'RHS',
      lane: 'F/L',
      fromChainageM: 192000,
      toChainageM: 192450,
      plannedFromChainageM: 192000,
      plannedToChainageM: 192450,
      plannedLengthM: 450,
      plannedWidthM: 7,
      plannedQty: 3150,
      actualAchievedQty: 3150,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      isDeleted: true,
      deletionReason: 'Test archive exclusion',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Enforces Admin-only authorization (401 unauth, 403 team_lead, 200 admin)', async () => {
    const unauth = await request(app).get('/api/admin/executive-summary');
    expect(unauth.status).toBe(401);

    const tlRes = await request(app)
      .get('/api/admin/executive-summary')
      .set('Authorization', `Bearer ${tl1Token}`);
    expect(tlRes.status).toBe(403);

    const adminRes = await request(app)
      .get('/api/admin/executive-summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.success).toBe(true);
  });

  it('2. Computes exact BOQ scope, separate units, financial-weighted progress, and excludes soft-deleted & planned-only achieved quantities', async () => {
    const res = await request(app)
      .get('/api/admin/executive-summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const data = res.body.data;

    // Project corridor & intervals
    expect(data.project.corridor.totalLengthKm).toBe(100.6);
    expect(data.project.workIntervalsSummary.totalLengthKm).toBe(6.7);
    expect(data.project.workIntervalsSummary.rhsLengthKm).toBe(5.7);
    expect(data.project.workIntervalsSummary.lhsLengthKm).toBe(1);

    // BOQ Overview: 24 activities (16 Main, 8 Misc), Rs 29,35,22,024.25
    expect(data.boqOverview.totalActivities).toBe(24);
    expect(data.boqOverview.mainCount).toBe(16);
    expect(data.boqOverview.miscCount).toBe(8);
    expect(data.boqOverview.totalBoqValueInr).toBe(293522024.25);

    // Achieved INR = Milling1(700*86=60,200) + TackCoat(500*13=6,500) + Cement(800*8025=6,420,000) = 6,486,700
    // Notice Subgrade PLANNED(600 Cum) contributes 0 achieved; deleted CTB(3150 Sqmt) excluded!
    expect(data.boqOverview.filteredAchievedValueInr).toBe(6486700);
    const expectedPct = Math.round(((6486700 / 293522024.25) * 100 + Number.EPSILON) * 100) / 100;
    expect(data.boqOverview.boqValueProgressPct).toBe(expectedPct);

    // Unit summaries kept strictly separate
    const sqmt = data.unitSummaries.find((u: any) => u.unit === 'Sqmt');
    const cum = data.unitSummaries.find((u: any) => u.unit === 'Cum');
    const mt = data.unitSummaries.find((u: any) => u.unit === 'MT');
    expect(sqmt.boqTargetQty).toBe(522594);
    expect(sqmt.plannedQty).toBe(1400);
    expect(sqmt.achievedQty).toBe(1200);
    expect(sqmt.dailyPendingQty).toBe(200);
    expect(sqmt.boqRemainingQty).toBe(522594 - 1200);

    expect(cum.boqTargetQty).toBe(95181.75);
    expect(cum.plannedQty).toBe(600);
    expect(cum.achievedQty).toBe(0);
    expect(cum.dailyPendingQty).toBe(600);

    expect(mt.boqTargetQty).toBe(9158);
    expect(mt.plannedQty).toBe(800);
    expect(mt.achievedQty).toBe(800);
    expect(mt.boqRemainingQty).toBe(9158 - 800);

    // Over-execution tracking on Cement (750 target, 800 achieved -> 50 over, 0 remaining)
    const cementRow = data.activitiesProgress.find((a: any) => a.code === 'ADDITIONAL_CEMENT');
    expect(cementRow.achievedQty).toBe(800);
    expect(cementRow.boqRemainingQty).toBe(0);
    expect(cementRow.overExecutionQty).toBe(50);
    expect(cementRow.isOverExecuted).toBe(true);

    // Soft-deleted CTB remains 0
    const ctbRow = data.activitiesProgress.find((a: any) => a.code === 'CTB_FIBRE_GRID');
    expect(ctbRow.entryCount).toBe(0);
    expect(ctbRow.achievedQty).toBe(0);

    // RHS deduplicated length is 200m (NOT 400m) despite Milling1 + TackCoat overlapping
    const rhs = data.lhsVsRhs.find((s: any) => s.side === 'RHS');
    expect(rhs.plannedDeduplicatedLengthM).toBe(200);
    expect(rhs.executedDeduplicatedLengthM).toBe(200);
    // LHS includes only 80m from Subgrade (DIRECT_QTY Cement does not inflate carriageway length)
    const lhs = data.lhsVsRhs.find((s: any) => s.side === 'LHS');
    expect(lhs.plannedDeduplicatedLengthM).toBe(80);
    expect(lhs.executedDeduplicatedLengthM).toBe(0);

    // GPS PENDING_ALIGNMENT must NOT count as verified
    expect(data.complianceSummary.gpsVerifiedCount).toBe(0);
    expect(data.complianceSummary.gpsPendingAlignmentCount).toBe(1);

    // Team Leads: BOTH tl1 (4 submissions) and tl2 (0 submissions) are returned
    expect(data.teamLeadPerformance.length).toBe(2);
    const tl2Perf = data.teamLeadPerformance.find((t: any) => t.teamLeadId === tl2Id);
    expect(tl2Perf.totalSubmissions).toBe(0);
    const tl1Perf = data.teamLeadPerformance.find((t: any) => t.teamLeadId === tl1Id);
    expect(tl1Perf.totalSubmissions).toBe(4);
    expect(tl1Perf.completedEntries).toBe(2);
    expect(tl1Perf.partiallyCompletedEntries).toBe(1);
    expect(tl1Perf.plannedEntries).toBe(1);
    expect(tl1Perf.auditStats.totalEdits).toBe(1);
    expect(tl1Perf.gpsStatus.verifiedCount).toBe(0);
    expect(tl1Perf.gpsStatus.pendingAlignmentCount).toBe(1);

    // Daily trend sorted ascending + deduplicated coverage & activity breakdown
    expect(data.dailyTrend.map((d: any) => d.workDate)).toEqual(['2026-12-06', '2026-12-07']);
    expect(data.dailyTrend[0].deduplicatedCoverageM).toBe(200);
    expect(data.dailyTrend[1].deduplicatedCoverageM).toBe(80);
    expect(data.coverageSummary.plannedDeduplicatedLengthM).toBe(280);
    expect(data.coverageSummary.executedDeduplicatedLengthM).toBe(200);

    // Schedule is unconfigured -> must return isConfigured: false and null dates
    expect(data.project.schedule.isConfigured).toBe(false);
    expect(data.project.schedule.startDate).toBeNull();
    expect(data.project.schedule.targetCompletionDate).toBeNull();

    // Enriched workEntries with paired photo proofs and honest GPS PENDING_ALIGNMENT status
    expect(data.workEntries.length).toBe(4);
    const millingEntry = data.workEntries.find((w: any) => w.boqSNo === '1A');
    expect(millingEntry.gpsStatus).toBe('PENDING_ALIGNMENT');
    expect(millingEntry.beforePhotos.length).toBe(1);
    expect(millingEntry.afterPhotos.length).toBe(0);
    expect(millingEntry.checklistStatus).toBe('NOT_REQUIRED');
  });

  it('3. Applies date, side, activityType, activityId, and teamLeadId filters while preserving full BOQ targets', async () => {
    // Filter by startDate/endDate = 2026-12-07 only: BOQ Target stays full 293,522,024.25!
    const dateRes = await request(app)
      .get('/api/admin/executive-summary?startDate=2026-12-07&endDate=2026-12-07')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dateRes.status).toBe(200);
    expect(dateRes.body.data.boqOverview.totalBoqValueInr).toBe(293522024.25);
    expect(dateRes.body.data.boqOverview.applicableBoqValueInr).toBe(293522024.25);
    expect(dateRes.body.data.submissionCounts.total).toBe(2); // Subgrade + Cement
    expect(dateRes.body.data.boqOverview.filteredAchievedValueInr).toBe(6420000); // Cement only

    // Filter by Zero Submission Lead -> Total submissions 0, BOQ Target STILL full project target!
    const tl2Res = await request(app)
      .get(`/api/admin/executive-summary?teamLeadId=${tl2Id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(tl2Res.status).toBe(200);
    expect(tl2Res.body.data.submissionCounts.total).toBe(0);
    expect(tl2Res.body.data.boqOverview.totalBoqValueInr).toBe(293522024.25);
    expect(tl2Res.body.data.boqOverview.applicableBoqValueInr).toBe(293522024.25);

    // Filter by side=RHS -> only Milling1 & TackCoat
    const rhsRes = await request(app)
      .get('/api/admin/executive-summary?side=RHS')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rhsRes.status).toBe(200);
    expect(rhsRes.body.data.submissionCounts.total).toBe(2);
    expect(rhsRes.body.data.boqOverview.filteredAchievedValueInr).toBe(66700);

    // Filter by activityType=Main -> applicable BOQ value is Main only (256,949,034.25 including #10 Geocomposite 6,840,000), total BOQ value remains 293,522,024.25
    const mainRes = await request(app)
      .get('/api/admin/executive-summary?activityType=Main')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(mainRes.status).toBe(200);
    expect(mainRes.body.data.boqOverview.totalBoqValueInr).toBe(293522024.25);
    expect(mainRes.body.data.boqOverview.applicableBoqValueInr).toBe(256949034.25);
    expect(mainRes.body.data.boqOverview.filteredAchievedValueInr).toBe(66700);
  });
});
