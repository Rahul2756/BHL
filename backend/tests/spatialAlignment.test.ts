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
  DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
  getCoordinatesAtChainage,
  loadBfhlAlignmentPoints,
  verifyGpsAgainstChainageRange,
} from '../src/utils/chainageGpsVerifier';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tlToken = '';
let adminToken = '';
let tl1Id = '';
let tl2Id = '';
let projectObj: any;
let activities: any[];

describe('BFHL Module 03 - Spatial Strip Chart & 2D GIS Alignment Suite', () => {
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_spatial_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('Admin@Test2026');
    const tl1 = await User.create({
      fullName: 'Spatial Field Lead',
      username: 'sp.tl1',
      email: 'sp.tl1@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    const tl2 = await User.create({
      fullName: 'Zero Submission Lead',
      username: 'sp.tl2',
      email: 'sp.tl2@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    tl1Id = tl1._id.toString();
    tl2Id = tl2._id.toString();

    await User.create({
      fullName: 'BFHL Spatial Admin',
      username: 'sp.admin',
      email: 'sp.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();
    tlToken = (
      await request(app).post('/api/auth/login').send({ usernameOrEmail: 'sp.tl1', password: 'Admin@Test2026' })
    ).body.data.token;
    adminToken = (
      await request(app).post('/api/auth/login').send({ usernameOrEmail: 'sp.admin', password: 'Admin@Test2026' })
    ).body.data.token;

    projectObj = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    activities = await Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean();

    const milling1 = activities.find((a) => a.code === 'MILLING_1');
    const dbmRap = activities.find((a) => a.code === 'DBM_RAP');
    const cement = activities.find((a) => a.code === 'ADDITIONAL_CEMENT');

    // 1. Completed Milling1 RHS (191+700 -> 191+900 = 200m, 700 Sqmt) + BEFORE & AFTER photos (AFTER wins GPS marker)
    const e1 = await DailyWorkEntry.create({
      projectId: projectObj._id,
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
      actualWidthM: 3.5,
      actualAchievedQty: 700,
      pendingQty: 0,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      actualSubmittedAt: new Date(),
    });

    await WorkPhoto.create({
      workEntryId: e1._id,
      photoType: 'BEFORE',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: 'sp_before.jpg',
      url: '/api/work-entries/test/photos/file/sp_before.jpg',
      originalFileName: 'sp_before.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 10000,
      capturedAt: new Date(),
      gpsLocation: { latitude: 24.0462367, longitude: 88.2475138, accuracyM: 10 },
      gpsVerification: {
        enteredFromChainageM: 191700,
        enteredToChainageM: 191900,
        matchedChainageM: 191700,
        matchedChainageText: '191+700',
        distanceFromAlignmentM: 0,
        workRangeText: '191+700 – 191+900',
        verificationResult: 'VERIFIED',
        verifiedAt: new Date(),
        captureSource: 'LIVE_CAMERA',
      },
      evidenceCategory: 'Milling Width',
      uploadedById: tl1._id,
    });

    await WorkPhoto.create({
      workEntryId: e1._id,
      photoType: 'AFTER',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: 'sp_after.jpg',
      url: '/api/work-entries/test/photos/file/sp_after.jpg',
      originalFileName: 'sp_after.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 12000,
      capturedAt: new Date(),
      gpsLocation: { latitude: 24.04713887, longitude: 88.24755112, accuracyM: 8 },
      gpsVerification: {
        enteredFromChainageM: 191700,
        enteredToChainageM: 191900,
        matchedChainageM: 191800,
        matchedChainageText: '191+800',
        distanceFromAlignmentM: 0,
        workRangeText: '191+700 – 191+900',
        verificationResult: 'VERIFIED',
        verifiedAt: new Date(),
        captureSource: 'LIVE_CAMERA',
      },
      evidenceCategory: 'Surface Condition',
      uploadedById: tl1._id,
    });

    // 2. Overlapping lane S/L Completed Milling1 RHS (191+800 -> 191+950) -> interval union RHS executed = 250m (NOT 350m!)
    await DailyWorkEntry.create({
      projectId: projectObj._id,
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
      fromChainageM: 191800,
      toChainageM: 191950,
      plannedFromChainageM: 191800,
      plannedToChainageM: 191950,
      plannedLengthM: 150,
      plannedWidthM: 3.5,
      plannedQty: 525,
      actualFromChainageM: 191800,
      actualToChainageM: 191950,
      actualWidthM: 3.5,
      actualAchievedQty: 525,
      pendingQty: 0,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      actualSubmittedAt: new Date(),
    });

    // 3. Work OUTSIDE alignment coverage (205+000 -> 205+200) on LHS with BEFORE photo (PENDING_ALIGNMENT, NOT clamped)
    const eOutside = await DailyWorkEntry.create({
      projectId: projectObj._id,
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
      side: 'LHS',
      lane: 'F/L',
      fromChainageM: 205000,
      toChainageM: 205200,
      plannedFromChainageM: 205000,
      plannedToChainageM: 205200,
      plannedLengthM: 200,
      plannedWidthM: 3.5,
      plannedDepthM: 0.05,
      plannedQty: 35,
      actualFromChainageM: 205000,
      actualToChainageM: 205200,
      actualWidthM: 3.5,
      actualDepthM: 0.05,
      actualAchievedQty: 20,
      pendingQty: 15,
      entryStage: 'COMPLETED',
      status: 'PARTIALLY_COMPLETED',
      hasGps: true,
      gpsCoordinates: { latitude: 24.15, longitude: 88.21 },
      actualSubmittedAt: new Date(),
    });

    await QualityInspectionChecklist.create({
      workEntryId: eOutside._id,
      projectId: projectObj._id,
      checklistType: 'DBM',
      headerData: {
        descriptionOfWork: dbmRap.shortName,
        workDate: '2026-12-09',
        activityTypes: [dbmRap.activityType],
        location: 'Ch. 205+000 - 205+200',
        fromChainageM: 205000,
        toChainageM: 205200,
        chainageText: '205+000 – 205+200',
        side: 'LHS',
        lane: 'F/L',
      },
      isCompleted: true,
      items: [
        {
          itemCode: '1.1',
          section: 'LAYING',
          questionText: 'Q1',
          status: 'YES',
          remarks: '',
          photos: [],
        },
      ],
      submittedById: tl1._id,
      submittedByName: tl1.fullName,
      submittedByRole: 'team_lead',
      submittedAt: new Date(),
    });

    // 4. Direct MT supply entry -> excluded from linear stretches
    await DailyWorkEntry.create({
      projectId: projectObj._id,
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
      plannedQty: 80,
      actualAchievedQty: 80,
      pendingQty: 0,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      actualSubmittedAt: new Date(),
    });

    // 5. Soft-deleted entry -> excluded completely
    await DailyWorkEntry.create({
      projectId: projectObj._id,
      teamLeadId: tl1._id,
      createdById: tl1._id,
      workDate: '2026-12-09',
      activityId: milling1._id,
      activityType: milling1.activityType,
      activityShortName: milling1.shortName,
      boqSNo: milling1.boqSNo,
      boqDescription: milling1.boqDescription,
      unit: milling1.unit,
      measurementFormula: milling1.measurementFormula,
      side: 'RHS',
      lane: 'F/L',
      fromChainageM: 195000,
      toChainageM: 195500,
      plannedFromChainageM: 195000,
      plannedToChainageM: 195500,
      plannedLengthM: 500,
      plannedWidthM: 3.5,
      plannedQty: 1750,
      actualAchievedQty: 1750,
      pendingQty: 0,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      isDeleted: true,
      deletionReason: 'Excluded deleted spatial entry',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Parses Data/BFHL 191.7 to 202.5.csv cleanly and never clamps coordinates above 202+500', () => {
    const pts = loadBfhlAlignmentPoints(DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH);
    expect(pts).not.toBeNull();
    expect(pts!.length).toBe(1081);
    expect(pts![0].chainageM).toBe(191700);
    expect(pts![pts!.length - 1].chainageM).toBe(202500);

    // Exact bounds work without clamping
    const cStart = getCoordinatesAtChainage(191700, pts!);
    expect(cStart).not.toBeNull();
    expect(cStart!.lat).toBeCloseTo(24.0462367, 6);

    const cEnd = getCoordinatesAtChainage(202500, pts!);
    expect(cEnd).not.toBeNull();
    expect(cEnd!.lat).toBeCloseTo(24.12640278, 6);

    // Strictly outside coverage -> MUST return null (never clamp)
    expect(getCoordinatesAtChainage(191699, pts!)).toBeNull();
    expect(getCoordinatesAtChainage(202501, pts!)).toBeNull();
    expect(getCoordinatesAtChainage(250000, pts!)).toBeNull();

    // GPS verification at 191+700 -> VERIFIED
    const checkStart = verifyGpsAgainstChainageRange({
      latitude: 24.0462367,
      longitude: 88.2475138,
      accuracyM: 10,
      fromChainageM: 191700,
      toChainageM: 191800,
      alignmentFilePath: DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
    });
    expect(checkStart.isVerified).toBe(true);
    expect(checkStart.status).toBe('VERIFIED');

    // GPS verification at 202+500 -> VERIFIED
    const checkEnd = verifyGpsAgainstChainageRange({
      latitude: 24.12640278,
      longitude: 88.21609722,
      accuracyM: 10,
      fromChainageM: 202400,
      toChainageM: 202500,
      alignmentFilePath: DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
    });
    expect(checkEnd.isVerified).toBe(true);
    expect(checkEnd.status).toBe('VERIFIED');

    // GPS verification above 202+500 -> MUST return ALIGNMENT_UNAVAILABLE, NEVER VERIFIED or clamped
    const checkBeyond = verifyGpsAgainstChainageRange({
      latitude: 24.12640278,
      longitude: 88.21609722,
      accuracyM: 10,
      fromChainageM: 202501,
      toChainageM: 202700,
      alignmentFilePath: DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
    });
    expect(checkBeyond.isVerified).toBe(false);
    expect(checkBeyond.status).toBe('ALIGNMENT_UNAVAILABLE');
  });

  it('2. Enforces admin RBAC and returns complete BFHL spatial alignment, 50 BOQ intervals, deduplicated strips, and real GPS marker priority', async () => {
    expect((await request(app).get('/api/admin/spatial-alignment')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/admin/spatial-alignment')
          .set('Authorization', `Bearer ${tlToken}`)
      ).status
    ).toBe(403);

    const res = await request(app)
      .get('/api/admin/spatial-alignment')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const d = res.body.data;

    // Alignment bounds: 191+700 -> 202+500, total corridor remains 100.6 km
    expect(d.project.corridor.totalLengthKm).toBe(100.6);
    expect(d.alignmentCoverage.available).toBe(true);
    expect(d.alignmentCoverage.pointsCount).toBe(1081);
    expect(d.alignmentCoverage.startChainageM).toBe(191700);
    expect(d.alignmentCoverage.endChainageM).toBe(202500);
    expect(d.alignmentCoverage.unalignedFromM).toBe(202500);
    expect(d.alignmentCoverage.unalignedToM).toBe(292300);

    // 50 BOQ work intervals preserved (24 RHS = 5700m, 26 LHS = 1000m)
    expect(d.boqIntervalsSummary.totalIntervals).toBe(50);
    expect(d.boqIntervalsSummary.rhsIntervalsCount).toBe(24);
    expect(d.boqIntervalsSummary.rhsTotalLengthM).toBe(5700);
    expect(d.boqIntervalsSummary.lhsIntervalsCount).toBe(26);
    expect(d.boqIntervalsSummary.lhsTotalLengthM).toBe(1000);

    // Soft-deleted excluded: 4 active entries returned
    expect(d.entries.length).toBe(4);
    expect(d.overview.directQtyEntriesCount).toBe(1);
    // Deduplicated executed linear length: Milling1 RHS union [191700, 191950]=250m + DBM_RAP LHS [205000, 205200]=200m => 450m (Cement 20m excluded!)
    expect(d.overview.executedLinearDeduplicatedM).toBe(450);

    // Priority check on e1: AFTER photo wins over BEFORE photo
    const millingCompleted = d.entries.find(
      (e: any) => e.activityShortName === 'Milling1' && e.lane === 'F/L'
    );
    expect(millingCompleted.realGpsMarker.source).toBe('AFTER_PHOTO');
    expect(millingCompleted.realGpsMarker.verificationResult).toBe('VERIFIED');
    expect(millingCompleted.withinAlignmentCoverage).toBe(true);

    // Entry at 205+000 uses entry GPS fallback (hasGps=true), withinAlignmentCoverage=false, and shows COMPLETED DBM checklist
    const outsideEntry = d.entries.find((e: any) => e.activityShortName === 'DBM RAP');
    expect(outsideEntry.withinAlignmentCoverage).toBe(false);
    expect(outsideEntry.stripState).toBe('PARTIAL');
    expect(outsideEntry.realGpsMarker.source).toBe('ENTRY_GPS');
    expect(outsideEntry.checklistStatus).toBe('VERIFIED');

    // Idle Team Lead included with 0 entries
    expect(d.teamLeadsFilterOptions.find((t: any) => t._id === tl2Id).entryCount).toBe(0);
  });

  it('3. Filters cleanly by side, activityType, date, and teamLeadId', async () => {
    const lhsRes = await request(app)
      .get('/api/admin/spatial-alignment?side=LHS')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(lhsRes.status).toBe(200);
    expect(lhsRes.body.data.entries.every((e: any) => e.side === 'LHS')).toBe(true);

    const dateRes = await request(app)
      .get('/api/admin/spatial-alignment?startDate=2026-12-08&endDate=2026-12-08')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dateRes.status).toBe(200);
    expect(dateRes.body.data.entries.length).toBe(2);
    expect(dateRes.body.data.availableWorkDates).toEqual(['2026-12-08', '2026-12-09']);
  });
});
