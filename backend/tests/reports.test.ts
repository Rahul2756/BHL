import { beforeAll, afterAll, describe, expect, it } from 'vitest';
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
let tlToken = '';
let adminToken = '';
let entry1Id = '';
let entry2Id = '';

describe('BFHL Reports Module - Single Day & Overall Integration Suite', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_reports_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('ReportsTest@2026');
    const tl = await User.create({
      fullName: 'Reports Site Lead',
      username: 'rep.tl',
      email: 'rep.tl@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    await User.create({
      fullName: 'BFHL Reports Admin',
      username: 'rep.admin',
      email: 'rep.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();
    tlToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'rep.tl', password: 'ReportsTest@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'rep.admin', password: 'ReportsTest@2026' })
    ).body.data.token;

    const project = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    const millingAct = await Activity.findOne({ shortName: 'Milling1' }).lean();
    const dbmAct = await Activity.findOne({ shortName: 'DBM' }).lean();
    const cementAct = await Activity.findOne({ shortName: 'Cement' }).lean();
    if (!project || !millingAct || !dbmAct || !cementAct) {
      throw new Error('Missing seeded BFHL master data.');
    }

    // Day 1 (2026-12-09): Milling1 (within 191.7-202.5 CSV alignment -> gisMap aligned!)
    const e1 = await DailyWorkEntry.create({
      projectId: project._id,
      teamLeadId: tl._id,
      createdById: tl._id,
      workDate: '2026-12-09',
      activityId: millingAct._id,
      activityType: millingAct.activityType,
      activityShortName: millingAct.shortName,
      boqSNo: millingAct.boqSNo,
      boqDescription: millingAct.boqDescription,
      unit: millingAct.unit,
      measurementFormula: millingAct.measurementFormula,
      side: 'RHS',
      lane: 'F/L',
      fromChainageM: 191700,
      toChainageM: 191900,
      lengthM: 200,
      widthM: 3.5,
      plannedFromChainageM: 191700,
      plannedToChainageM: 191900,
      plannedLengthM: 200,
      plannedWidthM: 3.5,
      plannedQty: 700,
      actualFromChainageM: 191700,
      actualToChainageM: 191900,
      actualLengthM: 200,
      actualWidthM: 3.5,
      actualAchievedQty: 700,
      achievedToday: 700,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
    });
    entry1Id = e1._id.toString();

    await WorkPhoto.create([
      {
        workEntryId: e1._id,
        photoType: 'BEFORE',
        uploadStatus: 'UPLOADED',
        storageProvider: 'LOCAL',
        storageKey: 'rep-before.jpg',
        url: `/api/work-entries/${entry1Id}/photos/file/rep-before.jpg`,
        originalFileName: 'rep_before.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 12000,
        capturedAt: new Date('2026-12-09T04:00:00Z'),
        gpsLocation: { latitude: 24.0462367, longitude: 88.2475138, accuracyM: 10 },
        gpsVerification: {
          enteredFromChainageM: 191700,
          enteredToChainageM: 191900,
          matchedChainageM: 191800,
          matchedChainageText: '191+800',
          workRangeText: '191+700 – 191+900',
          distanceFromAlignmentM: 6,
          verificationResult: 'VERIFIED',
          verifiedAt: new Date('2026-12-09T04:00:01Z'),
          captureSource: 'LIVE_CAMERA',
        },
        evidenceCategory: 'Quality Checking',
        uploadedById: tl._id,
      },
    ]);

    // Day 1 second entry (2026-12-09): DBM with checklist (to test multiple entries on same day)
    const e2 = await DailyWorkEntry.create({
      projectId: project._id,
      teamLeadId: tl._id,
      createdById: tl._id,
      workDate: '2026-12-09',
      activityId: dbmAct._id,
      activityType: dbmAct.activityType,
      activityShortName: dbmAct.shortName,
      boqSNo: dbmAct.boqSNo,
      boqDescription: dbmAct.boqDescription,
      unit: dbmAct.unit,
      measurementFormula: dbmAct.measurementFormula,
      side: 'LHS',
      lane: 'S/L',
      fromChainageM: 192000,
      toChainageM: 192200,
      lengthM: 200,
      widthM: 7.0,
      depthM: 0.05,
      plannedFromChainageM: 192000,
      plannedToChainageM: 192200,
      plannedLengthM: 200,
      plannedWidthM: 7.0,
      plannedDepthM: 0.05,
      plannedQty: 70,
      actualFromChainageM: 192000,
      actualToChainageM: 192100,
      actualLengthM: 100,
      actualWidthM: 7.0,
      actualDepthM: 0.05,
      actualAchievedQty: 35,
      achievedToday: 35,
      entryStage: 'COMPLETED',
      status: 'PARTIALLY_COMPLETED',
      hasCompletedChecklist: true,
    });
    entry2Id = e2._id.toString();

    const chk = await QualityInspectionChecklist.create({
      workEntryId: e2._id,
      projectId: project._id,
      checklistType: 'DBM',
      headerData: {
        descriptionOfWork: 'DBM Layer Check',
        workDate: '2026-12-09',
        activityTypes: ['DBM'],
        layerNumber: 'DBM-L1',
        location: 'NH-12',
        fromChainageM: 192000,
        toChainageM: 192200,
        chainageText: '192+000 to 192+200',
        side: 'LHS',
        lane: 'S/L',
      },
      items: [
        {
          itemCode: '1.1',
          section: 'LAYING',
          clauseReference: 'MoRTH 503',
          questionText: 'Surface cleaned?',
          status: 'YES',
          remarks: '',
          photos: [],
        },
        {
          itemCode: '2.1',
          section: 'COMPACTION',
          clauseReference: 'MoRTH 505',
          questionText: 'Density passed?',
          status: 'NA',
          remarks: 'Pending core cutter',
          photos: [],
        },
        {
          itemCode: '3.1',
          section: 'SAFETY',
          clauseReference: 'IRC:SP:55',
          questionText: 'Traffic cones placed?',
          status: 'YES',
          remarks: '',
          photos: [],
        },
      ],
      completedSections: ['LAYING', 'COMPACTION', 'SAFETY'],
      submittedById: tl._id,
      submittedByName: tl.fullName,
      submittedByRole: 'team_lead',
      isCompleted: true,
    });
    e2.checklistId = chk._id;
    await e2.save();

    // Day 2 (2026-12-10): Planned-only MT entry (zero-output operational day)
    await DailyWorkEntry.create({
      projectId: project._id,
      teamLeadId: tl._id,
      createdById: tl._id,
      workDate: '2026-12-10',
      activityId: cementAct._id,
      activityType: cementAct.activityType,
      activityShortName: cementAct.shortName,
      boqSNo: cementAct.boqSNo,
      boqDescription: cementAct.boqDescription,
      unit: cementAct.unit,
      measurementFormula: cementAct.measurementFormula,
      side: 'LHS',
      lane: 'F/L',
      fromChainageM: 205000,
      toChainageM: 205100,
      lengthM: 100,
      plannedFromChainageM: 205000,
      plannedToChainageM: 205100,
      plannedLengthM: 100,
      plannedQty: 50,
      actualAchievedQty: 0,
      achievedToday: 0,
      entryStage: 'BEFORE',
      status: 'PLANNED',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Guards report endpoints for Admin only', async () => {
    const unauth = await request(app).get('/api/admin/reports/single-day');
    expect(unauth.status).toBe(401);

    const tlBlocked = await request(app)
      .get('/api/admin/reports/overall')
      .set('Authorization', `Bearer ${tlToken}`);
    expect(tlBlocked.status).toBe(403);
  });

  it('2. Single Day Report returns multiple entries on selected date with BFHL GIS slice, segregated units, photos & DBM checklist', async () => {
    const res = await request(app)
      .get('/api/admin/reports/single-day?workDate=2026-12-09')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.selectedDate).toBe('2026-12-09');
    expect(data.dailySummary.totalEntries).toBe(2);

    const sqmt = data.dailySummary.unitSummaries.find((u: any) => u.unit === 'Sqmt');
    const cum = data.dailySummary.unitSummaries.find((u: any) => u.unit === 'Cum');
    expect(sqmt.achievedQty).toBe(700);
    expect(cum.plannedQty).toBe(70);
    expect(cum.achievedQty).toBe(35);
    expect(cum.balanceQty).toBe(35);

    const millingEntry = data.entries.find((e: any) => e._id === entry1Id);
    expect(millingEntry.gisMap.withinAlignmentCoverage).toBe(true);
    expect(millingEntry.gisMap.alignmentSlicePoints.length).toBeGreaterThan(2);
    expect(millingEntry.gisMap.gpsPhotoPins).toHaveLength(1);
    expect(millingEntry.qcEvidencePhotos).toHaveLength(1);

    const dbmEntry = data.entries.find((e: any) => e._id === entry2Id);
    expect(dbmEntry.checklist).not.toBeNull();
    expect(dbmEntry.checklist.headerData.layerNumber).toBe('DBM-L1');
    expect(dbmEntry.checklist.complianceSummary.yesCount).toBe(2);
    expect(dbmEntry.checklist.complianceSummary.naCount).toBe(1);
  });

  it('3. Single Day Report separates outside-alignment stretch honestly (>202+500) & handles empty dates', async () => {
    const res = await request(app)
      .get('/api/admin/reports/single-day?workDate=2026-12-10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.entries[0].gisMap.withinAlignmentCoverage).toBe(false);
    expect(res.body.data.entries[0].checklist).toBeNull();

    const emptyDay = await request(app)
      .get('/api/admin/reports/single-day?workDate=2026-01-01')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(emptyDay.status).toBe(200);
    expect(emptyDay.body.data.entries).toHaveLength(0);
  });

  it('4. Overall Project Report aggregates 6 sections with segregated units, zero-output day average, peak day & checklist audit matrix', async () => {
    const res = await request(app)
      .get('/api/admin/reports/overall')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.executiveSummary.totalEntries).toBe(3);
    expect(data.executiveSummary.operationalDaysCount).toBe(2);
    expect(data.executiveSummary.zeroOutputDaysCount).toBe(1);

    const sqmt = data.executiveSummary.unitSummaries.find((u: any) => u.unit === 'Sqmt');
    expect(sqmt.achievedQty).toBe(700);
    expect(sqmt.avgDailyOutput).toBe(350); // 700 / 2 operational days (includes zero-output day)
    expect(sqmt.peakOutputDay.workDate).toBe('2026-12-09');

    expect(data.activityBreakdown).toHaveLength(24);
    expect(data.dateTimeline).toHaveLength(2);
    expect(data.chainageRegister).toHaveLength(3);
    expect(data.checklistAuditMatrix.length).toBeGreaterThanOrEqual(1);
    expect(data.evidenceGallery).toHaveLength(1);
  });
});
