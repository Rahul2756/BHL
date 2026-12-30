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
  WorkEntryAuditLog,
  WorkPhoto,
} from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tl1Token = '';
let adminToken = '';
let tl1Id = '';
let tl2Id = '';
let completedEntryId = '';
let deletedEntryId = '';
let plannedEntryId = '';

describe('BFHL Module 04 - Chainage Logs & DPR Integration Suite', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_mod4_logs_dpr_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('Mod4Test@2026');
    const tl1 = await User.create({
      fullName: 'DPR Active Lead',
      username: 'dpr.tl1',
      email: 'dpr.tl1@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    const tl2 = await User.create({
      fullName: 'DPR Idle Lead',
      username: 'dpr.tl2',
      email: 'dpr.tl2@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    tl1Id = tl1._id.toString();
    tl2Id = tl2._id.toString();

    await User.create({
      fullName: 'BFHL DPR Admin',
      username: 'dpr.admin',
      email: 'dpr.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();
    tl1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'dpr.tl1', password: 'Mod4Test@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'dpr.admin', password: 'Mod4Test@2026' })
    ).body.data.token;

    const project = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    const activities = await Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean();

    const milling1 = activities.find((a) => a.code === 'MILLING_1')!;
    const subgrade = activities.find((a) => a.code === 'SUBGRADE_EARTHEN_SHOULDERS')!;
    const dbmRap = activities.find((a) => a.code === 'DBM_RAP')!;
    const cement = activities.find((a) => a.code === 'ADDITIONAL_CEMENT')!;

    // Entry 1: Day 2026-12-08 Completed Milling1 RHS 191+700 -> 191+900 (700 Sqmt), BEFORE photo PENDING_ALIGNMENT, AFTER unavailable reason, 1 Audit edit
    const e1 = await DailyWorkEntry.create({
      projectId: project!._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-08',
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
      actualLengthM: 200,
      actualWidthM: 3.5,
      actualAchievedQty: 700,
      pendingQty: 0,
      achievementPercent: 100,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      editCount: 1,
      lastEditedById: tl1._id,
      lastEditedAt: new Date(),
      actualSubmittedAt: new Date(),
    });
    completedEntryId = e1._id.toString();

    await WorkPhoto.create({
      workEntryId: e1._id,
      photoType: 'BEFORE',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: 'mod4_before.jpg',
      url: '/api/work-entries/test/photos/file/mod4_before.jpg',
      originalFileName: 'mod4_before.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 15000,
      capturedAt: new Date(),
      gpsLocation: { latitude: 24.0462367, longitude: 88.2475138, accuracyM: 11 },
      gpsVerification: {
        enteredFromChainageM: 191700,
        enteredToChainageM: 191900,
        matchedChainageM: null,
        matchedChainageText: null,
        distanceFromAlignmentM: null,
        workRangeText: '191+700 – 191+900',
        verificationResult: 'PENDING_ALIGNMENT',
        verifiedAt: new Date(),
        captureSource: 'LIVE_CAMERA',
      },
      evidenceCategory: 'Milling Width',
      uploadedById: tl1._id,
    });

    await WorkPhoto.create({
      workEntryId: e1._id,
      photoType: 'AFTER',
      uploadStatus: 'NOT_AVAILABLE',
      unavailableReason: 'Heavy rainfall during evening shift',
      unavailableNotes: 'Safety halt',
      uploadedById: tl1._id,
    });

    await WorkEntryAuditLog.create({
      workEntryId: e1._id,
      editedById: tl1._id,
      editorName: tl1.fullName,
      editorRole: 'team_lead',
      editedAt: new Date(),
      changedFields: ['actualRemarks'],
      previousValues: { actualRemarks: '' },
      newValues: { actualRemarks: 'Verified post-rain edge' },
      editReason: 'Updated remarks after supervisor walkthrough',
    });

    // Entry 2: Day 2026-12-08 Planned Subgrade LHS S/L 193+400 -> 193+450 (93.75 Cum planned, 0 achieved, missing photos)
    const e2 = await DailyWorkEntry.create({
      projectId: project!._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-08',
      activityId: subgrade._id,
      activityType: subgrade.activityType,
      activityShortName: subgrade.shortName,
      boqSNo: subgrade.boqSNo,
      boqDescription: subgrade.boqDescription,
      unit: subgrade.unit,
      measurementFormula: subgrade.measurementFormula,
      side: 'LHS',
      lane: 'S/L',
      fromChainageM: 193400,
      toChainageM: 193450,
      plannedFromChainageM: 193400,
      plannedToChainageM: 193450,
      plannedLengthM: 50,
      plannedWidthM: 2.5,
      plannedDepthM: 0.75,
      plannedQty: 93.75,
      actualAchievedQty: 0,
      pendingQty: 93.75,
      achievementPercent: 0,
      entryStage: 'BEFORE',
      status: 'PLANNED',
      plannedRemarks: 'Morning subgrade prep at 193+400',
    });
    plannedEntryId = e2._id.toString();

    // Entry 3: Day 2026-12-09 DBM RAP with Completed DBM Checklist + QA recheck required
    const e3 = await DailyWorkEntry.create({
      projectId: project!._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-09',
      activityId: dbmRap._id,
      activityType: dbmRap.activityType,
      activityShortName: dbmRap.shortName,
      boqSNo: dbmRap.boqSNo,
      boqDescription: dbmRap.boqDescription,
      unit: dbmRap.unit,
      measurementFormula: dbmRap.measurementFormula,
      side: 'RHS',
      lane: 'F/L',
      fromChainageM: 194100,
      toChainageM: 194200,
      plannedFromChainageM: 194100,
      plannedToChainageM: 194200,
      plannedLengthM: 100,
      plannedWidthM: 3.5,
      plannedDepthM: 0.05,
      plannedQty: 17.5,
      actualFromChainageM: 194100,
      actualToChainageM: 194200,
      actualLengthM: 100,
      actualWidthM: 3.5,
      actualDepthM: 0.05,
      actualAchievedQty: 14,
      pendingQty: 3.5,
      achievementPercent: 80,
      entryStage: 'COMPLETED',
      status: 'PARTIALLY_COMPLETED',
      hasCompletedChecklist: true,
      requiresQARecheck: true,
      qaRecheckNotice: 'Thickness changed after checklist',
      actualSubmittedAt: new Date(),
    });

    await QualityInspectionChecklist.create({
      workEntryId: e3._id,
      projectId: project!._id,
      checklistType: 'DBM',
      headerData: {
        descriptionOfWork: dbmRap.shortName,
        workDate: '2026-12-09',
        activityTypes: ['Laying'],
        location: 'NH-12',
        fromChainageM: 194100,
        toChainageM: 194200,
        chainageText: '194+100 – 194+200',
        side: 'RHS',
        lane: 'F/L',
      },
      isCompleted: true,
      completedSections: ['LAYING', 'COMPACTION'],
      items: [
        {
          itemCode: '1.1',
          section: 'LAYING',
          clauseReference: 'MoRTH 502',
          questionText: 'Tack coat applied uniformly?',
          status: 'YES',
          remarks: 'Verified at site',
          photos: [],
        },
        {
          itemCode: '2.1',
          section: 'COMPACTION',
          clauseReference: 'MoRTH 505',
          questionText: 'Core density achieved?',
          status: 'NA',
          remarks: 'Awaiting core lab test',
          photos: [],
        },
      ],
      submittedById: tl1._id,
      submittedByName: tl1.fullName,
      submittedByRole: 'team_lead',
      submittedAt: new Date(),
    });

    // Entry 4: Day 2026-12-09 Direct MT Cement (50 MT achieved)
    await DailyWorkEntry.create({
      projectId: project!._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-09',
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
      plannedQty: 60,
      actualAchievedQty: 50,
      pendingQty: 10,
      achievementPercent: 83.33,
      entryStage: 'COMPLETED',
      status: 'PARTIALLY_COMPLETED',
      actualSubmittedAt: new Date(),
    });

    // Entry 5: Soft-deleted entry on 2026-12-08 (MUST be excluded from DPR totals & Active logs, visible in DELETED scope)
    const eDel = await DailyWorkEntry.create({
      projectId: project!._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-08',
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
      pendingQty: 0,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      isDeleted: true,
      deletedAt: new Date(),
      deletedById: tl1._id,
      deletionReason: 'Duplicate morning punch corrected',
    });
    deletedEntryId = eDel._id.toString();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Enforces Admin RBAC on all three Module 04 endpoints', async () => {
    expect((await request(app).get('/api/admin/chainage-logs')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/admin/chainage-logs')
          .set('Authorization', `Bearer ${tl1Token}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/admin/chainage-logs/${completedEntryId}/detail`)
          .set('Authorization', `Bearer ${tl1Token}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/admin/dpr')
          .set('Authorization', `Bearer ${tl1Token}`)
      ).status
    ).toBe(403);
  });

  it('2. Supports Chainage Logs filters, smart search (193+400 & 193400), sorting, pagination, and active vs archived counts', async () => {
    const activeRes = await request(app)
      .get('/api/admin/chainage-logs?page=1&limit=2&sortBy=plannedQty&sortOrder=desc')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(activeRes.status).toBe(200);
    const ad = activeRes.body.data;
    expect(ad.counts.totalActive).toBe(4);
    expect(ad.counts.totalDeleted).toBe(1);
    expect(ad.records.length).toBe(2);
    expect(ad.pagination.totalPages).toBe(2);
    expect(ad.records[0].plannedQty).toBe(700);

    // Smart search using 193+400 and 193400 -> finds Subgrade (193+400 - 193+450)
    const searchPlus = await request(app)
      .get('/api/admin/chainage-logs?search=193%2B400')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(searchPlus.body.data.records.length).toBe(1);
    expect(searchPlus.body.data.records[0]._id).toBe(plannedEntryId);

    const searchMetres = await request(app)
      .get('/api/admin/chainage-logs?search=193400')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(searchMetres.body.data.records.length).toBe(1);
    expect(searchMetres.body.data.records[0]._id).toBe(plannedEntryId);

    // Archived / Deleted filter returns ONLY the archived entry
    const delRes = await request(app)
      .get('/api/admin/chainage-logs?recordScope=DELETED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.body.data.records.length).toBe(1);
    expect(delRes.body.data.records[0]._id).toBe(deletedEntryId);
    expect(delRes.body.data.records[0].isDeleted).toBe(true);
    expect(delRes.body.data.records[0].deletionReason).toBe('Duplicate morning punch corrected');

    // Compliance filter: GPS PENDING_ALIGNMENT
    const gpsPendingRes = await request(app)
      .get('/api/admin/chainage-logs?gpsStatus=PENDING_ALIGNMENT')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(gpsPendingRes.body.data.records.length).toBe(1);
    expect(gpsPendingRes.body.data.records[0]._id).toBe(completedEntryId);
  });

  it('3. Returns full Work Entry Detail (planned/actual split, photos, honest GPS PENDING_ALIGNMENT, checklist & audit trail)', async () => {
    const res = await request(app)
      .get(`/api/admin/chainage-logs/${completedEntryId}/detail`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const d = res.body.data;

    expect(d.basicInfo.activityName).toBe('1A – Milling: Up to a depth of 100 mm');
    expect(d.morningPlanned.plannedQty).toBe(700);
    expect(d.eveningActual.actualAchievedQty).toBe(700);
    expect(d.photos.before.status).toBe('UPLOADED');
    expect(d.photos.after.status).toBe('NOT_AVAILABLE');
    expect(d.photos.after.unavailableReason).toBe('Heavy rainfall during evening shift');
    expect(d.gpsDetails.status).toBe('PENDING_ALIGNMENT'); // NEVER VERIFIED!
    expect(d.auditHistory.length).toBe(1);
    expect(d.auditHistory[0].editReason).toBe('Updated remarks after supervisor walkthrough');

    // Checklist items check on DBM RAP entry
    const logsAll = await request(app)
      .get('/api/admin/chainage-logs?checklistStatus=VERIFIED')
      .set('Authorization', `Bearer ${adminToken}`);
    const dbmId = logsAll.body.data.records[0]._id;
    const dbmDetail = await request(app)
      .get(`/api/admin/chainage-logs/${dbmId}/detail`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dbmDetail.body.data.checklistDetails.submittedChecklist.items.length).toBe(2);
    expect(dbmDetail.body.data.checklistDetails.requiresQARecheck).toBe(true);
  });

  it('4. Computes accurate Single-Day & Overall DPR with segregated units, zero-entry Team Lead, and Exception Queue', async () => {
    // Single-Day DPR for 2026-12-08 (excludes deleted 3500 Sqmt!)
    const dayRes = await request(app)
      .get('/api/admin/dpr?mode=SINGLE_DAY&date=2026-12-08')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dayRes.status).toBe(200);
    const day = dayRes.body.data;
    expect(day.project.dprNumber).toBeNull();
    expect(day.summary.totalEntries).toBe(2);
    expect(day.summary.archivedExcludedCount).toBe(1);

    const sqmt = day.unitSummaries.find((u: any) => u.unit === 'Sqmt');
    const cum = day.unitSummaries.find((u: any) => u.unit === 'Cum');
    const mt = day.unitSummaries.find((u: any) => u.unit === 'MT');
    expect(sqmt.plannedQty).toBe(700);
    expect(sqmt.achievedQty).toBe(700);
    expect(cum.plannedQty).toBe(93.75);
    expect(cum.achievedQty).toBe(0);
    expect(cum.dailyBalanceQty).toBe(93.75);
    expect(mt.achievedQty).toBe(0);

    // Zero-entry Team Lead (tl2Id) included in teamLeadDpr
    const idleTl = day.teamLeadDpr.find((t: any) => t.teamLeadId === tl2Id);
    expect(idleTl).toBeDefined();
    expect(idleTl.submissionCount).toBe(0);

    // Exceptions populated cleanly on Single-Day DPR
    expect(
      day.exceptions.some(
        (ex: any) => ex.entryId === plannedEntryId && ex.exceptionType === 'MISSING_BEFORE_PHOTO'
      )
    ).toBe(true);
    expect(
      day.exceptions.some(
        (ex: any) => ex.entryId === completedEntryId && ex.exceptionType === 'GPS_PENDING_ALIGNMENT'
      )
    ).toBe(true);

    // Overall DPR spans both days (Sqmt 700, Cum 14, MT 50)
    const overallRes = await request(app)
      .get('/api/admin/dpr?mode=OVERALL')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overallRes.status).toBe(200);
    const ov = overallRes.body.data;
    expect(ov.summary.totalEntries).toBe(4);
    expect(ov.unitSummaries.find((u: any) => u.unit === 'Sqmt').achievedQty).toBe(700);
    expect(ov.unitSummaries.find((u: any) => u.unit === 'Cum').achievedQty).toBe(14);
    expect(ov.unitSummaries.find((u: any) => u.unit === 'MT').achievedQty).toBe(50);
    expect(
      ov.exceptions.some((ex: any) => ex.exceptionType === 'QA_RECHECK_REQUIRED')
    ).toBe(true);
  });
});
