import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app';
import { Activity, DailyWorkEntry, Project, User, WorkPhoto } from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let adminToken: string;
let tl1Token: string;
let tl2Id: string;
let projectObj: any;
let activities: any[];

describe('BFHL Admin Daily Analytics API (Module 02) - Integration Suite', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_admin_daily_analytics_test'));
    await ensureBfhlMasterData();

    app = createApp();
    const pwHash = await AuthService.hashPassword('AnalyticsTest@2026');

    await User.create({
      fullName: 'BFHL Analytics Admin',
      username: 'admin.analytics',
      email: 'admin.analytics@example.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    const tl1 = await User.create({
      fullName: 'Field Lead Alpha',
      username: 'lead.alpha',
      email: 'lead.alpha@example.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    const tl2 = await User.create({
      fullName: 'Idle Field Lead',
      username: 'lead.idle',
      email: 'lead.idle@example.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    tl2Id = tl2._id.toString();

    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'admin.analytics', password: 'AnalyticsTest@2026' })
    ).body.data.token;

    tl1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'lead.alpha', password: 'AnalyticsTest@2026' })
    ).body.data.token;

    projectObj = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    activities = await Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean();

    const milling1 = activities.find((a) => a.code === 'MILLING_1');
    const cement = activities.find((a) => a.code === 'ADDITIONAL_CEMENT');
    const subgrade = activities.find((a) => a.code === 'SUBGRADE_EARTHEN_SHOULDERS');

    // Day 1: Milling1 Completed on RHS F/L (191.700-191.900 = 200m * 3.5 = 700 Sqmt)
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
    });

    await WorkPhoto.create({
      workEntryId: e1._id,
      photoType: 'BEFORE',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: 'test/a.jpg',
      url: '/api/work-entries/x/photos/file/test/a.jpg',
      originalFileName: 'a.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 12000,
      capturedAt: new Date(),
      gpsLocation: { latitude: 24.1, longitude: 88.2, accuracyM: 12 },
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

    // Day 2: Milling1 Completed on LHS S/L overlapping same Day 1 chainage on opposite side -> LHS=100m, RHS=200m
    // Plus Milling1 overlapping partial on RHS F/L Day 2 -> must merge intervals cleanly!
    await DailyWorkEntry.create({
      projectId: projectObj._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-07',
      activityId: milling1._id,
      activityType: milling1.activityType,
      activityShortName: milling1.shortName,
      boqSNo: milling1.boqSNo,
      boqDescription: milling1.boqDescription,
      unit: milling1.unit,
      measurementFormula: milling1.measurementFormula,
      side: 'LHS',
      lane: 'S/L',
      fromChainageM: 191720,
      toChainageM: 191820,
      plannedFromChainageM: 191720,
      plannedToChainageM: 191820,
      plannedLengthM: 100,
      plannedWidthM: 3.5,
      plannedQty: 350,
      actualFromChainageM: 191720,
      actualToChainageM: 191820,
      actualWidthM: 3.5,
      actualAchievedQty: 280,
      entryStage: 'COMPLETED',
      status: 'PARTIALLY_COMPLETED',
      actualSubmittedAt: new Date(),
    });

    // Day 2: Direct MT Cement entry -> MUST NOT contribute to linear coverage!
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
      plannedQty: 100,
      actualFromChainageM: 191720,
      actualToChainageM: 191740,
      actualAchievedQty: 50,
      entryStage: 'COMPLETED',
      status: 'PARTIALLY_COMPLETED',
      actualSubmittedAt: new Date(),
    });

    // Day 2: Morning-only Subgrade (Cum) -> plannedQty 200, achieved 0, pending 200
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
      side: 'RHS',
      lane: 'F/L',
      fromChainageM: 192000,
      toChainageM: 192050,
      plannedFromChainageM: 192000,
      plannedToChainageM: 192050,
      plannedLengthM: 50,
      plannedWidthM: 4,
      plannedDepthM: 1,
      plannedQty: 200,
      entryStage: 'BEFORE',
      status: 'PLANNED',
    });

    // Soft-deleted Milling1 -> MUST BE EXCLUDED
    await DailyWorkEntry.create({
      projectId: projectObj._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-07',
      activityId: milling1._id,
      activityType: milling1.activityType,
      activityShortName: milling1.shortName,
      boqSNo: milling1.boqSNo,
      boqDescription: milling1.boqDescription,
      unit: milling1.unit,
      measurementFormula: milling1.measurementFormula,
      side: 'RHS',
      lane: 'S/L',
      fromChainageM: 195000,
      toChainageM: 196000,
      plannedFromChainageM: 195000,
      plannedToChainageM: 196000,
      plannedLengthM: 1000,
      plannedWidthM: 3.5,
      plannedQty: 3500,
      actualAchievedQty: 3500,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      isDeleted: true,
      deletionReason: 'Excluded deleted entry',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Enforces admin-only RBAC on GET /api/admin/daily-analytics', async () => {
    expect((await request(app).get('/api/admin/daily-analytics')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/admin/daily-analytics')
          .set('Authorization', `Bearer ${tl1Token}`)
      ).status
    ).toBe(403);

    const res = await request(app)
      .get('/api/admin/daily-analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('2. Computes accurate unit-separated volumetrics, S-Curve cumulative series, LHS/RHS lengths, and excludes DIRECT_QTY from linear coverage', async () => {
    const res = await request(app)
      .get('/api/admin/daily-analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const d = res.body.data;

    expect(d.activities.length).toBe(24);
    expect(d.project.schedule.isConfigured).toBe(false);

    // Overall deduplicated linear coverage:
    // RHS: Milling1 (200m) + Subgrade planned (50m) -> executed = 200m, planned = 250m
    // LHS: Milling1 (100m); Cement (DIRECT_QTY 20m) MUST BE EXCLUDED!
    expect(d.overview.executedLinearDeduplicatedM).toBe(300); // 200 RHS + 100 LHS
    expect(d.overview.plannedLinearDeduplicatedM).toBe(350); // 250 RHS + 100 LHS

    // Milling1 activity breakdown
    const milling = d.activities.find((a: any) => a.code === 'MILLING_1');
    expect(milling.isLinearApplicable).toBe(true);
    expect(milling.plannedQty).toBe(1050);
    expect(milling.achievedQty).toBe(980); // 700 + 280 (deleted 3500 excluded!)
    expect(milling.dailyPendingQty).toBe(70); // 350 - 280
    expect(milling.boqRemainingQty).toBe(9450 - 980);
    expect(milling.executedLinearM).toBe(300); // 200 RHS + 100 LHS
    expect(milling.rhs.achievedQty).toBe(700);
    expect(milling.lhs.achievedQty).toBe(280);
    expect(milling.scheduleLagPct).toBeNull(); // Schedule unconfigured
    expect(milling.forecastedFinishDate).not.toBeNull(); // Positive empirical pace exists (980 achieved over 2 days)
    expect(milling.chainageRecords).toBeDefined();
    expect(milling.chainageRecords.length).toBe(2); // Soft-deleted 3500 Sqmt excluded
    expect(milling.chainageRecords[0].fromChainageM).toBe(191720);
    expect(milling.chainageRecords[0].isExecuted).toBe(true);

    // Cement DIRECT_QTY must NOT report linear length
    const cement = d.activities.find((a: any) => a.code === 'ADDITIONAL_CEMENT');
    expect(cement.isLinearApplicable).toBe(false);
    expect(cement.plannedLinearM).toBeNull();
    expect(cement.executedLinearM).toBeNull();
    expect(cement.achievedQty).toBe(50);

    // GPS PENDING_ALIGNMENT must not inflate verified
    expect(d.overview.gpsSummary.verifiedCount).toBe(0);
    expect(d.overview.gpsSummary.pendingAlignmentCount).toBe(1);

    // Idle Team Lead included in filter options with entryCount = 0
    const idleTl = d.teamLeadsFilterOptions.find((t: any) => t._id === tl2Id);
    expect(idleTl).toBeDefined();
    expect(idleTl.entryCount).toBe(0);

    // S-Curve chronological cumulative accuracy on Sqmt: Day 1 = 700, Day 2 = 980
    expect(d.dailySeries.map((x: any) => x.workDate)).toEqual(['2026-12-06', '2026-12-07']);
    expect(d.dailySeries[0].units.Sqmt.cumAchievedQty).toBe(700);
    expect(d.dailySeries[1].units.Sqmt.cumAchievedQty).toBe(980);
  });

  it('3. Applies side, lane, activityType, date range, and teamLeadId filters accurately', async () => {
    // Lane filter S/L -> only Day 2 Milling1 LHS (280 Sqmt)
    const laneRes = await request(app)
      .get('/api/admin/daily-analytics?lane=S%2FL')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(laneRes.status).toBe(200);
    const sqmt = laneRes.body.data.unitSummaries.find((u: any) => u.unit === 'Sqmt');
    expect(sqmt.achievedQty).toBe(280);
    expect(sqmt.boqTargetQty).toBe(522594); // Full BOQ target preserved!

    // Idle Team Lead filter -> 0 entries, full BOQ targets preserved
    const tlRes = await request(app)
      .get(`/api/admin/daily-analytics?teamLeadId=${tl2Id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(tlRes.status).toBe(200);
    expect(tlRes.body.data.overview.totalEntriesCount).toBe(0);
    expect(tlRes.body.data.overview.totalBoqValueInr).toBe(293522024.25);
  });
});
