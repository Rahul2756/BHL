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
import {
  loadBfhlAlignmentPoints,
  verifyGpsAgainstChainageRange,
} from '../src/utils/chainageGpsVerifier';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tl1Token = '';
let tl2Token = '';
let adminToken = '';
let tl1Id = '';
let tl2Id = '';
let millingEntryId = '';
let dbmEntryId = '';
let plannedEntryId = '';

describe('BFHL Module 05 - Field Submissions & Photo Quality Integration Suite', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_mod5_field_submissions_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('Mod5Test@2026');
    const tl1 = await User.create({
      fullName: 'Field Alpha Lead',
      username: 'mod5.tl1',
      email: 'mod5.tl1@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    const tl2 = await User.create({
      fullName: 'Field Beta Lead',
      username: 'mod5.tl2',
      email: 'mod5.tl2@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    tl1Id = tl1._id.toString();
    tl2Id = tl2._id.toString();

    await User.create({
      fullName: 'BFHL Field Admin',
      username: 'mod5.admin',
      email: 'mod5.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();
    tl1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'mod5.tl1', password: 'Mod5Test@2026' })
    ).body.data.token;
    tl2Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'mod5.tl2', password: 'Mod5Test@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'mod5.admin', password: 'Mod5Test@2026' })
    ).body.data.token;

    const project = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    const millingAct = await Activity.findOne({ code: 'MILLING_1' }).lean();
    const dbmAct = await Activity.findOne({ code: 'DBM' }).lean();
    const subgradeAct = await Activity.findOne({ code: 'SUBGRADE_EARTHEN_SHOULDERS' }).lean();

    if (!project || !millingAct || !dbmAct || !subgradeAct) {
      throw new Error('Missing seeded BFHL master records.');
    }

    // 1. Completed Milling1 entry with BEFORE uploaded photo (VERIFIED) & AFTER NOT_AVAILABLE reason -> VERIFIED photo compliance
    const e1 = await DailyWorkEntry.create({
      projectId: project._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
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
      plannedRemarks: 'Morning milling setup',
      actualRemarks: 'Milling finished',
      remarks: 'Milling finished',
    });
    millingEntryId = e1._id.toString();

    await WorkPhoto.create([
      {
        workEntryId: e1._id,
        photoType: 'BEFORE',
        uploadStatus: 'UPLOADED',
        storageProvider: 'LOCAL',
        storageKey: 'mod5-before.jpg',
        url: `/api/work-entries/${millingEntryId}/photos/file/mod5-before.jpg`,
        originalFileName: 'before_milling.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 20480,
        capturedAt: new Date('2026-12-09T04:30:00Z'),
        gpsLocation: { latitude: 24.0462367, longitude: 88.2475138, accuracyM: 12 },
        gpsVerification: {
          enteredFromChainageM: 191700,
          enteredToChainageM: 191900,
          matchedChainageM: 191800,
          matchedChainageText: '191+800',
          workRangeText: '191+700 – 191+900',
          distanceFromAlignmentM: 8.5,
          verificationResult: 'VERIFIED',
          verificationNote: 'Location Verified (9 m from Ch. 191+800)',
          verifiedAt: new Date('2026-12-09T04:30:01Z'),
          captureSource: 'LIVE_CAMERA',
        },
        evidenceCategory: 'Existing Surface',
        uploadedById: tl1._id,
      },
      {
        workEntryId: e1._id,
        photoType: 'AFTER',
        uploadStatus: 'NOT_AVAILABLE',
        unavailableReason: 'Heavy rainfall started post milling',
        unavailableNotes: 'Site cleared before storm',
        uploadedById: tl1._id,
      },
    ]);

    // 2. DBM Partial entry belonging to tl2 with DBM checklist (Layer Number required) and missing AFTER photo -> PHOTO_PENDING
    const e2 = await DailyWorkEntry.create({
      projectId: project._id,
      teamLeadId: tl2._id,
      createdById: tl2._id,
      workDate: '2026-12-10',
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
    dbmEntryId = e2._id.toString();

    const chk = await QualityInspectionChecklist.create({
      workEntryId: e2._id,
      projectId: project._id,
      checklistType: 'DBM',
      headerData: {
        descriptionOfWork: 'Dense Bituminous Macadam (DBM) Base Layer',
        workDate: '2026-12-10',
        activityTypes: ['DBM'],
        layerNumber: 'DBM-L1',
        location: 'NH-12 Baharampore–Farakka',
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
          questionText: 'Tack coat applied properly?',
          status: 'YES',
          remarks: '',
          photos: [],
        },
        {
          itemCode: '2.1',
          section: 'COMPACTION',
          clauseReference: 'MoRTH 505',
          questionText: 'Compaction passes verified?',
          status: 'NA',
          remarks: 'Density test queued for morning shift',
          photos: [],
        },
        {
          itemCode: '3.1',
          section: 'SAFETY',
          clauseReference: 'IRC:SP:55',
          questionText: 'Workzone signage installed?',
          status: 'YES',
          remarks: '',
          photos: [],
        },
      ],
      completedSections: ['LAYING', 'COMPACTION', 'SAFETY'],
      submittedById: tl2._id,
      submittedByName: tl2.fullName,
      submittedByRole: 'team_lead',
      isCompleted: true,
    });
    e2.checklistId = chk._id;
    await e2.save();

    // 3. Planned Subgrade entry at 193+400 -> 193+450 (no photos -> PHOTO_PENDING / MISSING)
    const e3 = await DailyWorkEntry.create({
      projectId: project._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-10',
      activityId: subgradeAct._id,
      activityType: subgradeAct.activityType,
      activityShortName: subgradeAct.shortName,
      boqSNo: subgradeAct.boqSNo,
      boqDescription: subgradeAct.boqDescription,
      unit: subgradeAct.unit,
      measurementFormula: subgradeAct.measurementFormula,
      side: 'LHS',
      lane: 'F/L',
      fromChainageM: 193400,
      toChainageM: 193450,
      lengthM: 50,
      widthM: 2.5,
      depthM: 0.75,
      plannedFromChainageM: 193400,
      plannedToChainageM: 193450,
      plannedLengthM: 50,
      plannedWidthM: 2.5,
      plannedDepthM: 0.75,
      plannedQty: 93.75,
      actualAchievedQty: 0,
      achievedToday: 0,
      entryStage: 'BEFORE',
      status: 'PLANNED',
    });
    plannedEntryId = e3._id.toString();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Enforces Admin-only access on /api/admin/field-submissions and isolates Team Lead work-entries', async () => {
    const noAuth = await request(app).get('/api/admin/field-submissions');
    expect(noAuth.status).toBe(401);

    const tlForbidden = await request(app)
      .get('/api/admin/field-submissions')
      .set('Authorization', `Bearer ${tl1Token}`);
    expect(tlForbidden.status).toBe(403);

    const tl1Entries = await request(app)
      .get('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`);
    expect(tl1Entries.status).toBe(200);
    const tl1ReturnedIds = tl1Entries.body.data.map((x: any) => x._id);
    expect(tl1ReturnedIds).toContain(millingEntryId);
    expect(tl1ReturnedIds).toContain(plannedEntryId);
    expect(tl1ReturnedIds).not.toContain(dbmEntryId);
  });

  it('2. Verifies BFHL CSV alignment GPS logic (exact point verified, outside-range rejected, beyond-coverage pending)', () => {
    const points = loadBfhlAlignmentPoints(undefined, { allowDefaultCsvInTest: true });
    expect(points).not.toBeNull();
    expect(points!.length).toBe(1081);

    const ptAt191800 = points!.find((p) => p.chainageM === 191800)!;
    const verified = verifyGpsAgainstChainageRange({
      latitude: ptAt191800.lat,
      longitude: ptAt191800.lon,
      accuracyM: 15,
      fromChainageM: 191700,
      toChainageM: 191900,
      alignmentFilePath: 'Data/BFHL 191.7 to 202.5.csv',
    });
    expect(verified.status).toBe('VERIFIED');
    expect(verified.isVerified).toBe(true);
    expect(verified.distanceM).toBeLessThan(100);

    const rejected = verifyGpsAgainstChainageRange({
      latitude: ptAt191800.lat + 0.05,
      longitude: ptAt191800.lon + 0.05,
      accuracyM: 15,
      fromChainageM: 191700,
      toChainageM: 191900,
      alignmentFilePath: 'Data/BFHL 191.7 to 202.5.csv',
    });
    expect(rejected.status).toBe('REJECTED_OUTSIDE_RANGE');
    expect(rejected.isVerified).toBe(false);

    const pendingBeyondCoverage = verifyGpsAgainstChainageRange({
      latitude: ptAt191800.lat,
      longitude: ptAt191800.lon,
      accuracyM: 15,
      fromChainageM: 205000,
      toChainageM: 205200,
      alignmentFilePath: 'Data/BFHL 191.7 to 202.5.csv',
    });
    expect(pendingBeyondCoverage.status).toBe('ALIGNMENT_UNAVAILABLE');
    expect(pendingBeyondCoverage.isVerified).toBe(false);
  });

  it('3. Rejects non-live-camera photo uploads and requires valid unavailable reasons', async () => {
    const galleryAttempt = await request(app)
      .post(`/api/work-entries/${plannedEntryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'GALLERY')
      .field('evidenceCategory', 'Work Execution')
      .field('latitude', '24.0462')
      .field('longitude', '88.2475')
      .field('accuracyM', '15')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0]), {
        filename: 'gallery.jpg',
        contentType: 'image/jpeg',
      });
    expect(galleryAttempt.status).toBe(400);
    expect(galleryAttempt.body.code).toBe('LIVE_CAMERA_REQUIRED');

    const shortReason = await request(app)
      .post(`/api/work-entries/${plannedEntryId}/photos/unavailable`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({ photoType: 'BEFORE', reason: 'no' });
    expect(shortReason.status).toBe(400);
  });

  it('4. Returns enriched Admin Field Submissions cards with filters, stage compliance, Engineering details, GPS, & DBM checklist', async () => {
    const res = await request(app)
      .get('/api/admin/field-submissions')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.summary.totalSubmissions).toBe(3);
    expect(data.summary.photoVerifiedCount).toBe(1);
    expect(data.summary.photoPendingCount).toBe(2);

    const millingCard = data.submissions.find((s: any) => s._id === millingEntryId);
    expect(millingCard.photoComplianceStatus).toBe('VERIFIED');
    expect(millingCard.before.stageStatus).toBe('Photos Uploaded');
    expect(millingCard.after.stageStatus).toBe('Photos Unavailable – Reason Recorded');
    expect(millingCard.after.unavailableReason).toBe('Heavy rainfall started post milling');
    expect(millingCard.gpsStatus).toBe('VERIFIED');

    const dbmCard = data.submissions.find((s: any) => s._id === dbmEntryId);
    expect(dbmCard.status).toBe('PARTIALLY_COMPLETED');
    expect(dbmCard.pendingQty).toBe(35);
    expect(dbmCard.achievementPercent).toBe(50);
    expect(dbmCard.checklist.status).toBe('VERIFIED');
    expect(dbmCard.checklist.submittedChecklist.headerData.layerNumber).toBe('DBM-L1');
    expect(dbmCard.checklist.submittedChecklist.items).toHaveLength(3);

    // Smart chainage search (193+400 & 193400)
    const chSearch = await request(app)
      .get('/api/admin/field-submissions?search=193%2B400')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(chSearch.status).toBe(200);
    expect(chSearch.body.data.submissions).toHaveLength(1);
    expect(chSearch.body.data.submissions[0]._id).toBe(plannedEntryId);

    // Filter by photoStatus=VERIFIED & teamLeadId=tl2
    const verifiedRes = await request(app)
      .get('/api/admin/field-submissions?photoStatus=VERIFIED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(verifiedRes.body.data.submissions).toHaveLength(1);
    expect(verifiedRes.body.data.submissions[0]._id).toBe(millingEntryId);

    const tl2Res = await request(app)
      .get(`/api/admin/field-submissions?teamLeadId=${tl2Id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(tl2Res.body.data.submissions).toHaveLength(1);
    expect(tl2Res.body.data.submissions[0]._id).toBe(dbmEntryId);
  });
});
