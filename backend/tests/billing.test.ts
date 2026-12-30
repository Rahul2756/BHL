import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import path from 'path';
import { createApp } from '../src/app';
import {
  Activity,
  ActivityRate,
  BillingAuditLog,
  DailyWorkEntry,
  Project,
  QualityInspectionChecklist,
  RateHistory,
  User,
  WorkBillingRecord,
  WorkPhoto,
} from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';
import {
  AlignmentPoint,
  DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
  getCoordinatesAtChainage,
  loadBfhlAlignmentPoints,
} from '../src/utils/chainageGpsVerifier';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let prevAlignmentEnv: string | undefined;
let csvPts: AlignmentPoint[] = [];

async function seedVerifiedEntryPhotos(entryId: string, fromM: number, toM: number, uploadedById: string) {
  const pt = getCoordinatesAtChainage(Math.round((fromM + toM) / 2), csvPts);
  if (!pt) throw new Error(`Missing CSV point near ${fromM}-${toM}`);
  await WorkPhoto.create([
    {
      workEntryId: new mongoose.Types.ObjectId(entryId),
      photoType: 'BEFORE',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: `${entryId}_before.jpg`,
      url: `/api/work-entries/${entryId}/photos/file/${entryId}_before.jpg`,
      gpsLocation: { latitude: pt.lat, longitude: pt.lon, accuracyM: 12 },
      gpsVerification: {
        enteredFromChainageM: fromM,
        enteredToChainageM: toM,
        matchedChainageM: Math.round((fromM + toM) / 2),
        matchedChainageText: `${Math.floor((fromM + toM) / 2000)}+${String(Math.round(((fromM + toM) / 2) % 1000)).padStart(3, '0')}`,
        workRangeText: `${fromM}–${toM}`,
        distanceFromAlignmentM: 0,
        verificationResult: 'VERIFIED',
        verifiedAt: new Date(),
        captureSource: 'LIVE_CAMERA',
      },
      uploadedById: new mongoose.Types.ObjectId(uploadedById),
    },
    {
      workEntryId: new mongoose.Types.ObjectId(entryId),
      photoType: 'AFTER',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: `${entryId}_after.jpg`,
      url: `/api/work-entries/${entryId}/photos/file/${entryId}_after.jpg`,
      gpsLocation: { latitude: pt.lat, longitude: pt.lon, accuracyM: 12 },
      gpsVerification: {
        enteredFromChainageM: fromM,
        enteredToChainageM: toM,
        matchedChainageM: Math.round((fromM + toM) / 2),
        matchedChainageText: `${Math.floor((fromM + toM) / 2000)}+${String(Math.round(((fromM + toM) / 2) % 1000)).padStart(3, '0')}`,
        workRangeText: `${fromM}–${toM}`,
        distanceFromAlignmentM: 0,
        verificationResult: 'VERIFIED',
        verifiedAt: new Date(),
        captureSource: 'LIVE_CAMERA',
      },
      uploadedById: new mongoose.Types.ObjectId(uploadedById),
    },
  ]);
}
let tl1Token = '';
let tl2Token = '';
let adminToken = '';
let projectId = '';
let millingId = '';
let dbmId = '';
let subgradeId = '';
let plannedOnlyId = '';
let millingEntry1Id = '';
let millingEntry2Id = '';
let dbmEntryId = '';
let archivedEntryId = '';
let draftStmtId = '';

describe('BFHL Billing Module - Complete Integration Suite', () => {
  beforeAll(async () => {
    prevAlignmentEnv = process.env.BFHL_ALIGNMENT_FILE_PATH;
    process.env.NODE_ENV = 'test';
    const csvAbs = path.resolve(__dirname, '../..', DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH);
    process.env.BFHL_ALIGNMENT_FILE_PATH = csvAbs;
    csvPts = loadBfhlAlignmentPoints(csvAbs, { allowDefaultCsvInTest: true }) || [];
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_billing_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('BillTest@2026');
    await User.create({
      fullName: 'Billing Lead One',
      username: 'bill.tl1',
      email: 'bill.tl1@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    await User.create({
      fullName: 'Billing Zero Lead',
      username: 'bill.tl2',
      email: 'bill.tl2@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    await User.create({
      fullName: 'BFHL Billing Admin',
      username: 'bill.admin',
      email: 'bill.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();
    tl1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'bill.tl1', password: 'BillTest@2026' })
    ).body.data.token;
    tl2Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'bill.tl2', password: 'BillTest@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'bill.admin', password: 'BillTest@2026' })
    ).body.data.token;

    const project = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    const millingAct = await Activity.findOne({ code: 'MILLING_1' }).lean();
    const dbmAct = await Activity.findOne({ code: 'DBM' }).lean();
    const subAct = await Activity.findOne({ shortName: 'Construction of Subgrade and Earthen Shoulders' }).lean();
    if (!project || !millingAct || !dbmAct || !subAct) {
      throw new Error('Missing BFHL seeded master data.');
    }
    projectId = project._id.toString();
    millingId = millingAct._id.toString();
    dbmId = dbmAct._id.toString();
    subgradeId = subAct._id.toString();
  });

  afterAll(async () => {
    if (prevAlignmentEnv === undefined) delete process.env.BFHL_ALIGNMENT_FILE_PATH;
    else process.env.BFHL_ALIGNMENT_FILE_PATH = prevAlignmentEnv;
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Enforces Admin-only permissions across billing routes & reports Rate Not Configured initially', async () => {
    const unauth = await request(app).get('/api/admin/billing/overview');
    expect(unauth.status).toBe(401);

    const tlBlocked = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({ activityId: millingId, unit: 'Sqmt', rateInr: 80, effectiveFromDate: '2026-12-01', reason: 'Test' });
    expect(tlBlocked.status).toBe(403);

    const ratesRes = await request(app)
      .get('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ratesRes.status).toBe(200);
    expect(ratesRes.body.data.items).toHaveLength(24);
    expect(ratesRes.body.data.summary.configuredCount).toBe(0);
    expect(ratesRes.body.data.items[0].rateStatusLabel).toBe('Rate Not Configured');
  });

  it('2. Creates, edits, validates units, and preserves historical rates with RateHistory', async () => {
    // Unit mismatch must fail cleanly
    const mismatch = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: millingId,
        unit: 'Cum',
        rateInr: 80,
        effectiveFromDate: '2026-12-01',
        reason: 'Wrong unit check',
      });
    expect(mismatch.status).toBe(400);

    // Set Milling1 = ₹80 effective 2026-12-01
    const r1 = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: millingId,
        unit: 'Sqmt',
        rateInr: 80,
        effectiveFromDate: '2026-12-01',
        reason: 'Initial BOQ billing rate for Milling1',
      });
    expect(r1.status).toBe(201);

    // Update Milling1 = ₹85 effective 2026-12-15
    const r2 = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: millingId,
        unit: 'Sqmt',
        rateInr: 85,
        effectiveFromDate: '2026-12-15',
        reason: 'Mid-month diesel & cutter rate revision',
      });
    expect(r2.status).toBe(201);

    // Set DBM = ₹15,000 effective 2026-12-01
    const r3 = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: dbmId,
        unit: 'Cum',
        rateInr: 15000,
        effectiveFromDate: '2026-12-01',
        reason: 'Approved DBM contract billing rate',
      });
    expect(r3.status).toBe(201);

    const hist = await request(app)
      .get(`/api/admin/billing/rates/history?activityId=${millingId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(hist.status).toBe(200);
    expect(hist.body.data.history).toHaveLength(2);
    expect(hist.body.data.history[0].previousRateInr).toBe(80);
    expect(hist.body.data.history[0].newRateInr).toBe(85);
  });

  it('3. Never bills Morning Planned alone; auto-calculates Milling (500x80 & 100x85), DBM (10x15000) & handles missing rate', async () => {
    // A. Morning Planned Only (Subgrade, no rate configured, BEFORE only) -> MUST NOT bill
    const planOnly = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        projectId,
        workDate: '2026-12-10',
        activityId: subgradeId,
        side: 'LHS',
        lane: 'F/L',
        fromChainageM: 193400,
        toChainageM: 193450,
        widthM: 2.5,
        depthM: 0.75,
        plannedQty: 93.75,
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    expect(planOnly.status).toBe(201);
    plannedOnlyId = planOnly.body.data.entry._id;

    // B. Milling1 on 2026-12-10 (500 Sqmt actual -> uses ₹80 effective 2026-12-01 = ₹40,000)
    const m1Plan = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        projectId,
        workDate: '2026-12-10',
        activityId: millingId,
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 191700,
        toChainageM: 191900,
        widthM: 3.5,
        plannedQty: 700,
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    expect(m1Plan.status).toBe(201);
    millingEntry1Id = m1Plan.body.data.entry._id;
    await seedVerifiedEntryPhotos(millingEntry1Id, 191700, 191900, m1Plan.body.data.entry.teamLeadId);

    const m1Actual = await request(app)
      .put(`/api/work-entries/${millingEntry1Id}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 191700,
        actualToChainageM: 191900,
        actualWidthM: 2.5,
        actualAchievedQty: 500,
      });
    expect(m1Actual.status).toBe(200);

    // C. Milling1 on 2026-12-16 (100 Sqmt actual -> uses ₹85 effective 2026-12-15 = ₹8,500)
    const m2Plan = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        projectId,
        workDate: '2026-12-16',
        activityId: millingId,
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 192000,
        toChainageM: 192100,
        widthM: 1.0,
        plannedQty: 100,
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    millingEntry2Id = m2Plan.body.data.entry._id;
    await seedVerifiedEntryPhotos(millingEntry2Id, 192000, 192100, m2Plan.body.data.entry.teamLeadId);
    await request(app)
      .put(`/api/work-entries/${millingEntry2Id}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 192000,
        actualToChainageM: 192100,
        actualWidthM: 1.0,
        actualAchievedQty: 100,
      });

    // D. DBM on 2026-12-10 with completed checklist (10 Cum actual * ₹15,000 = ₹1,50,000)
    const dPlan = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        projectId,
        workDate: '2026-12-10',
        activityId: dbmId,
        side: 'LHS',
        lane: 'S/L',
        fromChainageM: 191700,
        toChainageM: 191750,
        widthM: 4.0,
        depthM: 0.05,
        plannedQty: 10,
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    dbmEntryId = dPlan.body.data.entry._id;
    await QualityInspectionChecklist.create({
      workEntryId: dbmEntryId,
      projectId,
      checklistType: 'DBM',
      headerData: {
        descriptionOfWork: 'DBM Check',
        workDate: '2026-12-10',
        activityTypes: ['DBM'],
        layerNumber: 'L1',
        location: 'NH-12',
        fromChainageM: 191700,
        toChainageM: 191750,
        chainageText: '191+700 to 191+750',
        side: 'LHS',
        lane: 'S/L',
      },
      items: [{ itemCode: '1.1', section: 'LAYING', questionText: 'Check', status: 'YES', photos: [] }],
      completedSections: ['LAYING'],
      submittedById: dPlan.body.data.entry.teamLeadId,
      submittedByName: 'Billing Lead One',
      submittedByRole: 'team_lead',
      isCompleted: true,
    });
    await DailyWorkEntry.findByIdAndUpdate(dbmEntryId, { hasCompletedChecklist: true });
    await seedVerifiedEntryPhotos(dbmEntryId, 191700, 191750, dPlan.body.data.entry.teamLeadId);

    const dActual = await request(app)
      .put(`/api/work-entries/${dbmEntryId}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 191700,
        actualToChainageM: 191750,
        actualWidthM: 4.0,
        actualDepthM: 0.05,
        actualAchievedQty: 10,
      });
    expect(dActual.status).toBe(200);

    // E. Unrated activity (Subgrade) with actual submission -> RATE_NOT_CONFIGURED (amount 0, not billed)
    await seedVerifiedEntryPhotos(plannedOnlyId, 193400, 193450, planOnly.body.data.entry.teamLeadId);
    const subActual = await request(app)
      .put(`/api/work-entries/${plannedOnlyId}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 193400,
        actualToChainageM: 193450,
        actualWidthM: 2.5,
        actualDepthM: 0.75,
        actualAchievedQty: 93.75,
      });
    expect(subActual.status).toBe(200);

    // F. Soft-deleted actual entry must be excluded
    const delPlan = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        projectId,
        workDate: '2026-12-10',
        activityId: millingId,
        side: 'LHS',
        lane: 'F/L',
        fromChainageM: 195000,
        toChainageM: 195100,
        widthM: 3.5,
        plannedQty: 350,
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    archivedEntryId = delPlan.body.data.entry._id;
    await seedVerifiedEntryPhotos(archivedEntryId, 195000, 195100, delPlan.body.data.entry.teamLeadId);
    await request(app)
      .put(`/api/work-entries/${archivedEntryId}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 195000,
        actualToChainageM: 195100,
        actualWidthM: 3.5,
        actualAchievedQty: 350,
      });
    await request(app)
      .delete(`/api/work-entries/${archivedEntryId}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({ deletionReason: 'Wrong duplicate test chainage' });

    // Check overview & register totals: 40,000 + 8,500 + 1,50,000 = 1,98,500
    const ov = await request(app)
      .get('/api/admin/billing/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ov.status).toBe(200);
    expect(ov.body.data.kpis.totalActualWorkValueInr).toBe(198500);
    expect(ov.body.data.kpis.billableEntriesCount).toBe(3);
    expect(ov.body.data.kpis.unratedActualEntriesCount).toBe(1);

    const reg = await request(app)
      .get('/api/admin/billing/register')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reg.status).toBe(200);
    const ids = reg.body.data.records.map((r: any) => r.workEntryId);
    expect(ids).not.toContain(archivedEntryId);
    expect(await WorkBillingRecord.countDocuments({ workEntryId: millingEntry1Id })).toBe(1);
  });

  it('4. Generates Daily, Monthly, Activity-wise, Team Lead-wise (incl. zero-entry) & Overall reports accurately', async () => {
    const rep = await request(app)
      .get('/api/admin/billing/reports?dailyDate=2026-12-10&month=2026-12')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rep.status).toBe(200);
    const d = rep.body.data;
    expect(d.dailyReport.dailyTotalValueInr).toBe(190000); // 40,000 + 150,000
    expect(d.monthlyReport.totalWorkValueInr).toBe(198500);
    expect(d.activityReport).toHaveLength(24);
    expect(d.teamLeadReport).toHaveLength(2);
    const tl2 = d.teamLeadReport.find((t: any) => t.username === 'bill.tl2');
    expect(tl2.actualSubmissionsCount).toBe(0);
    expect(tl2.totalWorkValueInr).toBe(0);
    expect(d.overallCumulative.rateExceptions).toHaveLength(1);
  });

  it('5. Recalculates on work entry edit and protects Finalized statements with post-finalization adjustments', async () => {
    // Edit Milling1 Entry 2 (100 -> 200 Sqmt on 2026-12-16 @ ₹85 = ₹17,000) before billing
    const editRes = await request(app)
      .put(`/api/work-entries/${millingEntry2Id}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        isGeneralEdit: true,
        editReason: 'Corrected width to 2.0 m post-check',
        actualFromChainageM: 192000,
        actualToChainageM: 192100,
        actualWidthM: 2.0,
        actualAchievedQty: 200,
      });
    expect(editRes.status).toBe(200);
    const rec2 = await WorkBillingRecord.findOne({ workEntryId: millingEntry2Id }).lean();
    expect(rec2?.calculatedAmountInr).toBe(17000);

    // Preview Billing Period 2026-12-01 to 2026-12-15 -> eligible: Milling1(500*80=40k) + DBM(10*15k=150k) = 190k
    const prev = await request(app)
      .post('/api/admin/billing/statements/preview-period')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ periodStartDate: '2026-12-01', periodEndDate: '2026-12-15' });
    expect(prev.status).toBe(200);
    expect(prev.body.data.eligibleCount).toBe(2);
    expect(prev.body.data.eligibleAmountInr).toBe(190000);
    expect(prev.body.data.excludedCount).toBe(1); // Subgrade unrated

    // Create Draft Statement
    const draft = await request(app)
      .post('/api/admin/billing/statements/draft')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        periodStartDate: '2026-12-01',
        periodEndDate: '2026-12-15',
        title: 'First Fortnight Bill Dec 2026',
      });
    expect(draft.status).toBe(201);
    draftStmtId = draft.body.data._id;
    expect(draft.body.data.totalAmountInr).toBe(190000);

    // Finalize Statement -> Locks billReferenceNo BFHL-BILL-...
    const fin = await request(app)
      .post(`/api/admin/billing/statements/${draftStmtId}/finalize`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(fin.status).toBe(200);
    expect(fin.body.data.status).toBe('FINALIZED');
    expect(fin.body.data.billReferenceNo).toMatch(/^BFHL-BILL-/);

    // Re-preview same period -> no longer eligible
    const prevAfter = await request(app)
      .post('/api/admin/billing/statements/preview-period')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ periodStartDate: '2026-12-01', periodEndDate: '2026-12-15' });
    expect(prevAfter.body.data.eligibleCount).toBe(0);

    // Editing a finalized entry MUST NOT rewrite finalized statement; records pendingAdjustment
    const postFinEdit = await request(app)
      .put(`/api/work-entries/${millingEntry1Id}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        isGeneralEdit: true,
        editReason: 'Joint measurement adjustment post billing',
        actualFromChainageM: 191700,
        actualToChainageM: 191900,
        actualWidthM: 2.75,
        actualAchievedQty: 550,
      });
    expect(postFinEdit.status).toBe(200);

    const rec1 = await WorkBillingRecord.findOne({ workEntryId: millingEntry1Id }).lean();
    expect(rec1?.finalizedAmountInr).toBe(40000); // Frozen!
    expect(rec1?.hasAdjustment).toBe(true);
    expect(rec1?.pendingAdjustmentQty).toBe(50);
    expect(rec1?.pendingAdjustmentAmountInr).toBe(4000); // 50 * ₹80

    const audits = await BillingAuditLog.find({ workEntryId: millingEntry1Id }).lean();
    expect(audits.some((a) => a.action === 'POST_FINALIZATION_ADJUSTMENT')).toBe(true);

    // Keep tl2Token active check clean (no unused var)
    expect(tl2Token.length).toBeGreaterThan(10);
  });

  it('6. Makes reason optional for first-time rate configuration and mandatory from second rate change onwards (including deactivated rates)', async () => {
    const milling2Act = await Activity.findOne({ code: 'MILLING_2' }).lean();
    const limeAct = await Activity.findOne({ shortName: 'Lime' }).lean();
    const cementAct = await Activity.findOne({ shortName: 'Cement' }).lean();
    if (!milling2Act || !limeAct || !cementAct) {
      throw new Error('Expected Milling2, Lime, Cement BOQ activities.');
    }

    // 1. First rate saved WITHOUT a reason (omitted / null) -> should succeed
    const firstWithoutReason = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: milling2Act._id.toString(),
        unit: milling2Act.unit,
        rateInr: 120,
        effectiveFromDate: '2026-12-01',
        reason: null,
      });
    expect(firstWithoutReason.status).toBe(201);
    expect(firstWithoutReason.body.data.createdRate.changeReason).toBeNull();
    expect(firstWithoutReason.body.data.history.action).toBe('CREATED');
    expect(firstWithoutReason.body.data.history.reason).toBeNull();
    expect(firstWithoutReason.body.data.history.changedByName).toBe('BFHL Billing Admin');

    // 2. First rate saved WITH a reason on a different BOQ item -> should succeed
    const firstWithReason = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: limeAct._id.toString(),
        unit: limeAct.unit,
        rateInr: 14000,
        effectiveFromDate: '2026-12-01',
        reason: 'Approved baseline supply rate',
      });
    expect(firstWithReason.status).toBe(201);
    expect(firstWithReason.body.data.history.reason).toBe('Approved baseline supply rate');

    // 3. Second rate change WITHOUT a reason -> should fail (400)
    const secondWithoutReason = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: milling2Act._id.toString(),
        unit: milling2Act.unit,
        rateInr: 125,
        effectiveFromDate: '2026-12-10',
        reason: '',
      });
    expect(secondWithoutReason.status).toBe(400);
    expect(secondWithoutReason.body.error).toMatch(/minimum 3 characters/i);

    // 4. Second rate change WITH fewer than 3 characters -> should fail (400)
    const secondShortReason = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: milling2Act._id.toString(),
        unit: milling2Act.unit,
        rateInr: 125,
        effectiveFromDate: '2026-12-10',
        reason: 'ab',
      });
    expect(secondShortReason.status).toBe(400);
    expect(secondShortReason.body.error).toMatch(/minimum 3 characters/i);

    // 5. Second rate change WITH a valid reason -> should succeed & log previous/new rate
    const secondValid = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: milling2Act._id.toString(),
        unit: milling2Act.unit,
        rateInr: 125,
        effectiveFromDate: '2026-12-10',
        reason: 'Updated milling contractor tariff',
      });
    expect(secondValid.status).toBe(201);
    expect(secondValid.body.data.history.action).toBe('UPDATED');
    expect(secondValid.body.data.history.previousRateInr).toBe(120);
    expect(secondValid.body.data.history.newRateInr).toBe(125);
    expect(secondValid.body.data.history.reason).toBe('Updated milling contractor tariff');

    // 6. Deactivated previous rate followed by a new rate -> reason MUST still be required
    await ActivityRate.updateMany(
      { activityId: limeAct._id },
      { $set: { rateStatus: 'SUPERSEDED', supersededAt: new Date() } }
    );
    const rateMasterRes = await request(app)
      .get('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`);
    const limeMasterItem = rateMasterRes.body.data.items.find(
      (i: any) => i.activityId === limeAct._id.toString()
    );
    expect(limeMasterItem.isRateConfigured).toBe(false);
    expect(limeMasterItem.hasRateHistory).toBe(true);

    const afterDeactivatedNoReason = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: limeAct._id.toString(),
        unit: limeAct.unit,
        rateInr: 14500,
        effectiveFromDate: '2026-12-15',
        reason: null,
      });
    expect(afterDeactivatedNoReason.status).toBe(400);

    const afterDeactivatedValid = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: limeAct._id.toString(),
        unit: limeAct.unit,
        rateInr: 14500,
        effectiveFromDate: '2026-12-15',
        reason: 'Re-activated lime contract rate',
      });
    expect(afterDeactivatedValid.status).toBe(201);
    expect(afterDeactivatedValid.body.data.history.action).toBe('UPDATED');
    expect(afterDeactivatedValid.body.data.history.previousRateInr).toBe(14000);

    // Per-BOQ isolation: Cement (never configured) can still be configured without a reason
    const cementFirst = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: cementAct._id.toString(),
        unit: cementAct.unit,
        rateInr: 6500,
        effectiveFromDate: '2026-12-01',
      });
    expect(cementFirst.status).toBe(201);
    expect(cementFirst.body.data.history.reason).toBeNull();

    const cementHistoryCount = await RateHistory.countDocuments({ activityId: cementAct._id });
    expect(cementHistoryCount).toBe(1);
  });

  it('7. Syncs all 24 approved BOQ rates safely, preserves manual overrides, and calculates historical DPR quantities with baseline active rates (never ₹0)', async () => {
    const m1bAct = await Activity.findOne({ code: 'MILLING_2' }).lean();
    const wmmAct = await Activity.findOne({ code: 'DISMANTLING_WMM' }).lean();
    const shAct = await Activity.findOne({ code: 'EXCAVATION_EARTHEN_SHOULDER' }).lean();
    if (!m1bAct || !wmmAct || !shAct) throw new Error('Expected 1B, WMM, Shoulder activities.');

    // Simulate historical DPR actual entries BEFORE 1B active rate effective date (2026-12-17)
    const dpr1b = await DailyWorkEntry.create({
      projectId: new mongoose.Types.ObjectId(projectId),
      teamLeadId: (await User.findOne({ username: 'bill.admin' }))!._id,
      createdById: (await User.findOne({ username: 'bill.admin' }))!._id,
      workDate: '2026-11-19',
      source: 'EXCEL_IMPORT',
      sourceTeamLeadLabel: 'Excel DPR Import',
      activityId: m1bAct._id,
      activityType: m1bAct.activityType,
      activityShortName: m1bAct.shortName,
      boqSNo: m1bAct.boqSNo,
      boqDescription: m1bAct.boqDescription,
      unit: m1bAct.unit,
      measurementFormula: m1bAct.measurementFormula,
      side: 'RHS',
      lane: 'Carriageway',
      fromChainageM: 191992,
      toChainageM: 192500,
      lengthM: 508,
      plannedFromChainageM: 191992,
      plannedToChainageM: 192500,
      plannedLengthM: 508,
      plannedQty: 0,
      actualFromChainageM: 191992,
      actualToChainageM: 192500,
      actualLengthM: 508,
      actualAchievedQty: 10343.69,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
    });
    expect(dpr1b).toBeTruthy();

    const previewRes = await request(app)
      .get('/api/admin/billing/rates/boq-sync-preview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.summary.totalActivities).toBe(24);
    expect(previewRes.body.data.summary.manualOverrideCount).toBeGreaterThanOrEqual(3);
    expect(previewRes.body.data.summary.missingInRateMasterCount).toBeGreaterThanOrEqual(15);

    // Populate unconfigured BOQ rates WITHOUT overwriting manual overrides
    const applyRes = await request(app)
      .post('/api/admin/billing/rates/boq-sync-apply')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ populateMissing: true, overwriteActivityIds: [], effectiveFromDate: '2026-11-16' });
    expect(applyRes.status).toBe(200);
    expect(applyRes.body.data.summary.configuredCount).toBe(24);
    expect(applyRes.body.data.summary.unconfiguredCount).toBe(0);

    // Manual override from Test 6 (1B = ₹125 vs BOQ ₹128) MUST be preserved!
    const rateMasterRes = await request(app)
      .get('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`);
    const m1bMaster = rateMasterRes.body.data.items.find((i: any) => i.boqSNo === '1B');
    const wmmMaster = rateMasterRes.body.data.items.find((i: any) => i.boqSNo === '2');
    const shMaster = rateMasterRes.body.data.items.find((i: any) => i.boqSNo === '3');
    expect(m1bMaster.activeRate.rateInr).toBe(125);
    expect(m1bMaster.boqContractRateInr).toBe(128);
    expect(wmmMaster.activeRate.rateInr).toBe(550);
    expect(shMaster.activeRate.rateInr).toBe(160);

    // Billing Reports: Milling 1B on 2026-11-19 uses active rate v2=₹125 (10,343.69 x 125 = ₹12,92,961.25)
    const repRes = await request(app)
      .get('/api/admin/billing/reports')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(repRes.status).toBe(200);
    const m1bRep = repRes.body.data.activityReport.find((a: any) => a.boqSNo === '1B');
    expect(m1bRep.actualAchievedQty).toBe(10343.69);
    expect(m1bRep.applicableRateInr).toBe(125);
    expect(m1bRep.totalWorkValueInr).toBe(1292961.25);

    // Attempting to overwrite manual override without reason must fail 400
    const badOverwrite = await request(app)
      .post('/api/admin/billing/rates/boq-sync-apply')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ populateMissing: false, overwriteActivityIds: [m1bAct._id.toString()], reason: '' });
    expect(badOverwrite.status).toBe(400);
  });

  it('8. Immediately recalculates Activity-wise Billing Report, Overview, Register & Draft statements on Rate Master update while keeping Finalized bills immutable', async () => {
    const m1bAct = await Activity.findOne({ code: 'MILLING_2' }).lean();
    if (!m1bAct) throw new Error('Expected MILLING_2 (1B).');

    // 1. Put 1B historical entry (10,343.69 Sqmt @ ₹125) inside a DRAFT statement
    const draftRes = await request(app)
      .post('/api/admin/billing/statements/draft')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        periodStartDate: '2026-11-01',
        periodEndDate: '2026-11-30',
        title: 'Nov 2026 Draft Verification Bill',
      });
    expect(draftRes.status).toBe(201);
    const novDraftId = draftRes.body.data._id;
    expect(draftRes.body.data.totalAmountInr).toBe(1292961.25);

    // 2. Admin changes Milling 1B rate in Rate Master to ₹140 effective 2026-11-16
    const rateUpdateRes = await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        activityId: m1bAct._id.toString(),
        unit: m1bAct.unit,
        rateInr: 140,
        effectiveFromDate: '2026-11-16',
        reason: 'Revised 1B milling contract rate to ₹140',
      });
    expect(rateUpdateRes.status).toBe(201);

    // 3. Immediately check Activity-wise Report, Overview, Register & Draft Statement (10,343.69 x 140 = ₹14,48,116.60)
    const [repRes, ovRes, regRes, novDraftDetail, finalizedDetail] = await Promise.all([
      request(app).get('/api/admin/billing/reports').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/billing/overview').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/billing/register?boqSNo=1B').set('Authorization', `Bearer ${adminToken}`),
      request(app).get(`/api/admin/billing/statements/${novDraftId}`).set('Authorization', `Bearer ${adminToken}`),
      request(app).get(`/api/admin/billing/statements/${draftStmtId}`).set('Authorization', `Bearer ${adminToken}`),
    ]);

    const rep1b = repRes.body.data.activityReport.find((a: any) => a.boqSNo === '1B');
    expect(rep1b.applicableRateInr).toBe(140);
    expect(rep1b.totalWorkValueInr).toBe(1448116.6);
    expect(ovRes.body.data.kpis.totalDraftAmountInr).toBe(1448116.6);
    expect(regRes.body.data.records[0].appliedRateInr).toBe(140);
    expect(regRes.body.data.records[0].amountInr).toBe(1448116.6);
    expect(novDraftDetail.body.data.statement.totalAmountInr).toBe(1448116.6);

    // Finalized bill snapshot from Test 5 remains 100% immutable!
    expect(finalizedDetail.body.data.statement.status).toBe('FINALIZED');
    expect(finalizedDetail.body.data.statement.totalAmountInr).toBe(190000);

    // Draft recalculation created an audit trail
    const draftAudits = await BillingAuditLog.find({
      billingStatementId: new mongoose.Types.ObjectId(novDraftId),
      action: 'DRAFT_STATEMENT_RATE_RECALCULATED',
    }).lean();
    expect(draftAudits.length).toBeGreaterThanOrEqual(1);
  });
});
