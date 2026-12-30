import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import path from 'path';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createApp } from '../src/app';
import { User, Activity, Project, DailyWorkEntry, WorkEntryAuditLog, WorkPhoto } from '../src/models';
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
let tlToken: string;
let tl2Token: string;
let projectObj: any;
let activities: any[];
let tempAlignmentPath: string;
let prevAlignmentEnv: string | undefined;

describe('BFHL Team Lead Field Portal - Backend Integration Suite', () => {
  beforeAll(async () => {
    prevAlignmentEnv = process.env.BFHL_ALIGNMENT_FILE_PATH;
    process.env.NODE_ENV = 'test';
    process.env.BFHL_ALIGNMENT_FILE_PATH = path.resolve(
      __dirname,
      '../..',
      DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH
    );
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri('bfhl_field_portal_test');
    await mongoose.connect(uri);
    await ensureBfhlMasterData();

    app = createApp();

    // Provision two isolated Team Lead accounts via AuthService (test-only setup)
    const pwHash = await AuthService.hashPassword('TestFieldLead@2026');
    const tl1 = await User.create({
      fullName: 'Arjun Mondal',
      username: 'arjun.bfhl',
      email: 'arjun.bfhl@example.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    const tl2 = await User.create({
      fullName: 'Subrata Roy',
      username: 'subrata.bfhl',
      email: 'subrata.bfhl@example.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });

    const login1 = await request(app)
      .post('/api/auth/login')
      .send({ usernameOrEmail: tl1.username, password: 'TestFieldLead@2026' });
    expect(login1.status).toBe(200);
    tlToken = login1.body.data.token;

    const login2 = await request(app)
      .post('/api/auth/login')
      .send({ usernameOrEmail: tl2.email, password: 'TestFieldLead@2026' });
    expect(login2.status).toBe(200);
    tl2Token = login2.body.data.token;

    projectObj = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    activities = await Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean();

    // Create a temporary BFHL test alignment file ONLY for unit testing GPS verifier when alignment IS supplied
    tempAlignmentPath = path.join(os.tmpdir(), `bfhl_test_alignment_${Date.now()}.json`);
    fs.writeFileSync(
      tempAlignmentPath,
      JSON.stringify({
        points: [
          { chainageM: 191700, lat: 24.1000, lon: 88.2500 },
          { chainageM: 192700, lat: 24.1090, lon: 88.2500 },
        ],
      })
    );
  });

  afterAll(async () => {
    if (prevAlignmentEnv === undefined) delete process.env.BFHL_ALIGNMENT_FILE_PATH;
    else process.env.BFHL_ALIGNMENT_FILE_PATH = prevAlignmentEnv;
    if (tempAlignmentPath && fs.existsSync(tempAlignmentPath)) {
      fs.unlinkSync(tempAlignmentPath);
    }
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('1. Login with username or email, protected route guard, and logout', async () => {
    const unauth = await request(app).get('/api/work-entries');
    expect(unauth.status).toBe(401);

    const badPass = await request(app)
      .post('/api/auth/login')
      .send({ usernameOrEmail: 'arjun.bfhl', password: 'WrongPassword' });
    expect(badPass.status).toBe(401);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tlToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.username).toBe('arjun.bfhl');

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${tlToken}`);
    expect(logoutRes.status).toBe(200);
  });

  it('2. Project & BOQ Activity Master integrity (24 BOQ items, exact Main/Misc split, preserved targets)', async () => {
    const projRes = await request(app)
      .get('/api/project')
      .set('Authorization', `Bearer ${tlToken}`);
    expect(projRes.status).toBe(200);
    expect(projRes.body.data.projectCode).toBe('BFHL-NH12');
    expect(projRes.body.data.corridor.startChainageM).toBe(191700);
    expect(projRes.body.data.corridor.endChainageM).toBe(292300);
    expect(projRes.body.data.workIntervals.length).toBe(50); // 24 RHS + 26 LHS

    expect(activities.length).toBe(24);
    const mainActs = activities.filter((a) => a.activityType === 'Main');
    const miscActs = activities.filter((a) => a.activityType === 'Miscellaneous');
    expect(mainActs.length).toBe(16);
    expect(miscActs.length).toBe(8);

    const milling1 = activities.find((a) => a.code === 'MILLING_1');
    expect(milling1.unit).toBe('Sqmt');
    expect(milling1.boqTargetQty).toBe(9450);

    const cement = activities.find((a) => a.shortName === 'Cement');
    expect(cement.unit).toBe('MT');
    expect(cement.measurementFormula).toBe('DIRECT_QTY');
    expect(cement.boqTargetQty).toBe(750);
  });

  it('3. Morning Planned Entry: Main (Sqmt), Cum, and Miscellaneous (MT) + automatic quantity calculations', async () => {
    const milling1 = activities.find((a) => a.code === 'MILLING_1'); // Sqmt (L * W)
    const res1 = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-07',
        activityId: milling1._id.toString(),
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 191700,
        toChainageM: 191900, // 200 m
        plannedWidthM: 3.5,
        plannedRemarks: 'Morning milling plan at Baharampore start',
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    expect(res1.status).toBe(201);
    const e1 = res1.body.data.entry;
    expect(e1.lengthM).toBe(200);
    expect(e1.plannedQty).toBe(700); // 200 * 3.5
    expect(e1.status).toBe('PLANNED');
    expect(e1.pendingQty).toBe(700);

    // Miscellaneous MT direct quantity
    const cement = activities.find((a) => a.shortName === 'Cement');
    const res2 = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-07',
        activityId: cement._id.toString(),
        side: 'LHS',
        lane: 'S/L',
        fromChainageM: 191720,
        toChainageM: 191740,
        plannedQty: 12.5,
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    expect(res2.status).toBe(201);
    expect(res2.body.data.entry.plannedQty).toBe(12.5);
    expect(res2.body.data.entry.unit).toBe('MT');
  });

  it('4. Chainage validation & Overlap Detection across conflicting lanes (F/L vs F/L & S/L)', async () => {
    const milling1 = activities.find((a) => a.code === 'MILLING_1');

    // Out of bounds chainage
    const outOfBounds = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-07',
        activityId: milling1._id.toString(),
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 180000,
        toChainageM: 180500,
        plannedWidthM: 3.5,
      });
    expect(outOfBounds.status).toBe(400);

    // Reverse chainage
    const reverseCh = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-07',
        activityId: milling1._id.toString(),
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 192200,
        toChainageM: 192000,
        plannedWidthM: 3.5,
      });
    expect(reverseCh.status).toBe(400);

    // Overlapping range on same date/side/activity with conflicting lane "F/L & S/L"
    const overlapRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-07',
        activityId: milling1._id.toString(),
        side: 'RHS',
        lane: 'F/L & S/L',
        fromChainageM: 191800,
        toChainageM: 192000,
        plannedWidthM: 3.5,
      });
    expect(overlapRes.status).toBe(409);
    expect(overlapRes.body.conflictEntry).toBeDefined();
    expect(overlapRes.body.conflictEntry.fromChainageText).toBe('191+700');

    // Non-conflicting lane S/L on same chainage SHOULD succeed
    const nonConflictLane = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-07',
        activityId: milling1._id.toString(),
        side: 'RHS',
        lane: 'S/L',
        fromChainageM: 191700,
        toChainageM: 191900,
        plannedWidthM: 3.5,
      });
    expect(nonConflictLane.status).toBe(201);
  });

  it('5. Evening Actual Work, Pending Calculation, Photo Capture (Live Camera + GPS Pending Alignment), Edit with Reason, and Audit Trail', async () => {
    const milling1 = activities.find((a) => a.code === 'MILLING_1');
    const entriesRes = await request(app)
      .get('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`);
    const entry = entriesRes.body.data.find(
      (e: any) => e.activityId === milling1._id.toString() && e.lane === 'F/L'
    );
    expect(entry).toBeDefined();

    // Reject gallery/non-live photo upload
    const galleryReject = await request(app)
      .post(`/api/work-entries/${entry._id}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'GALLERY')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', '24.101')
      .field('longitude', '88.250')
      .field('accuracyM', '10')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]), 'gallery.jpg');
    expect(galleryReject.status).toBe(400);

    // Live camera BEFORE photo upload with real CSV alignment coordinates -> saved as VERIFIED
    const pts = loadBfhlAlignmentPoints(process.env.BFHL_ALIGNMENT_FILE_PATH, { allowDefaultCsvInTest: true })!;
    const workPt = getCoordinatesAtChainage(191750, pts)!;

    const liveBefore = await request(app)
      .post(`/api/work-entries/${entry._id}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(workPt.lat))
      .field('longitude', String(workPt.lon))
      .field('accuracyM', '12')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]), 'before_live.jpg');
    expect(liveBefore.status).toBe(201);
    expect(liveBefore.body.data.photos[0].gpsVerification.verificationResult).toBe('VERIFIED');

    // Camera bypass (/photos/unavailable) must be blocked strictly
    const unavailRes = await request(app)
      .post(`/api/work-entries/${entry._id}/photos/unavailable`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ photoType: 'AFTER', reason: 'Heavy monsoon rain at site after sunset' });
    expect(unavailRes.status).toBe(400);
    expect(unavailRes.body.code).toBe('CAMERA_BYPASS_NOT_ALLOWED');

    // Completing without AFTER live photo is blocked
    const blockedNoAfter = await request(app)
      .put(`/api/work-entries/${entry._id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 191700,
        actualToChainageM: 191850,
        actualWidthM: 3.5,
        actualAchievedQty: 525,
      });
    expect(blockedNoAfter.status).toBe(422);
    expect(blockedNoAfter.body.code).toBe('AFTER_WORK_PHOTO_REQUIRED');

    // Live camera AFTER photo upload with verified CSV alignment -> both stages verified
    const liveAfter = await request(app)
      .post(`/api/work-entries/${entry._id}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'AFTER')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Surface Condition')
      .field('latitude', String(workPt.lat))
      .field('longitude', String(workPt.lon))
      .field('accuracyM', '12')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 5, 6, 7, 8]), 'after_live.jpg');
    expect(liveAfter.status).toBe(201);
    expect(liveAfter.body.data.verificationStatus.isVerified).toBe(true);

    // Evening partial actual submission (150m * 3.5m = 525 Sqmt out of 700 planned -> 175 pending)
    const actualRes = await request(app)
      .put(`/api/work-entries/${entry._id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 191700,
        actualToChainageM: 191850,
        actualWidthM: 3.5,
        actualAchievedQty: 525,
        actualRemarks: 'Stopped early due to rain',
      });
    expect(actualRes.status).toBe(200);
    expect(actualRes.body.data.entry.status).toBe('PARTIALLY_COMPLETED');
    expect(actualRes.body.data.entry.pendingQty).toBe(175);
    expect(actualRes.body.data.entry.achievementPercent).toBe(75);

    // General edit requires mandatory editReason >= 5 chars
    const noReasonEdit = await request(app)
      .put(`/api/work-entries/${entry._id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        isGeneralEdit: true,
        actualAchievedQty: 560,
        editReason: 'fix',
      });
    expect(noReasonEdit.status).toBe(400);

    const validEdit = await request(app)
      .put(`/api/work-entries/${entry._id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        isGeneralEdit: true,
        actualToChainageM: 191860,
        actualAchievedQty: 560,
        editReason: 'Rechecked tape measurement with site supervisor',
      });
    expect(validEdit.status).toBe(200);
    expect(validEdit.body.data.entry.pendingQty).toBe(140);

    // Audit history contains both records
    const auditRes = await request(app)
      .get(`/api/work-entries/${entry._id}/audit-logs`)
      .set('Authorization', `Bearer ${tlToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(2);
    expect(auditRes.body.data[0].editReason).toBe('Rechecked tape measurement with site supervisor');

    // Ownership isolation: Team Lead 2 cannot access Team Lead 1's entry
    const forbidden = await request(app)
      .get(`/api/work-entries/${entry._id}`)
      .set('Authorization', `Bearer ${tl2Token}`);
    expect(forbidden.status).toBe(403);
  });

  it('6. Quality Inspection Checklist Gate for BC/DBM activities (not applied to non-BC/DBM)', async () => {
    const bcPmb = activities.find((a) => a.shortName === 'BC PMB');
    const planRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-07',
        activityId: bcPmb._id.toString(),
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 192000,
        toChainageM: 192450, // 450m
        plannedWidthM: 7.0,
        plannedDepthM: 0.030,
      });
    expect(planRes.status).toBe(201);
    const bcEntry = planRes.body.data.entry;
    expect(bcEntry.plannedQty).toBe(94.5); // 450 * 7 * 0.03 = 94.5 Cum

    // Upload verified BEFORE & AFTER live camera photos for 192+000 -> 192+450
    const pts = loadBfhlAlignmentPoints(process.env.BFHL_ALIGNMENT_FILE_PATH, { allowDefaultCsvInTest: true })!;
    const bcPt = getCoordinatesAtChainage(192200, pts)!;
    await WorkPhoto.create([
      {
        workEntryId: bcEntry._id,
        photoType: 'BEFORE',
        uploadStatus: 'UPLOADED',
        storageProvider: 'LOCAL',
        storageKey: 'bc_before.jpg',
        url: `/api/work-entries/${bcEntry._id}/photos/file/bc_before.jpg`,
        gpsLocation: { latitude: bcPt.lat, longitude: bcPt.lon, accuracyM: 12 },
        gpsVerification: {
          enteredFromChainageM: 192000,
          enteredToChainageM: 192450,
          matchedChainageM: 192200,
          matchedChainageText: '192+200',
          workRangeText: '192+000 – 192+450',
          distanceFromAlignmentM: 0,
          verificationResult: 'VERIFIED',
          verifiedAt: new Date(),
          captureSource: 'LIVE_CAMERA',
        },
        uploadedById: bcEntry.teamLeadId,
      },
      {
        workEntryId: bcEntry._id,
        photoType: 'AFTER',
        uploadStatus: 'UPLOADED',
        storageProvider: 'LOCAL',
        storageKey: 'bc_after.jpg',
        url: `/api/work-entries/${bcEntry._id}/photos/file/bc_after.jpg`,
        gpsLocation: { latitude: bcPt.lat, longitude: bcPt.lon, accuracyM: 12 },
        gpsVerification: {
          enteredFromChainageM: 192000,
          enteredToChainageM: 192450,
          matchedChainageM: 192200,
          matchedChainageText: '192+200',
          workRangeText: '192+000 – 192+450',
          distanceFromAlignmentM: 0,
          verificationResult: 'VERIFIED',
          verifiedAt: new Date(),
          captureSource: 'LIVE_CAMERA',
        },
        uploadedById: bcEntry.teamLeadId,
      },
    ]);

    // Attempt Evening Actual before checklist -> blocked with 422 CHECKLIST_REQUIRED
    const blockedActual = await request(app)
      .put(`/api/work-entries/${bcEntry._id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 192000,
        actualToChainageM: 192450,
        actualWidthM: 7.0,
        actualDepthM: 0.030,
        actualAchievedQty: 94.5,
      });
    expect(blockedActual.status).toBe(422);
    expect(blockedActual.body.code).toBe('CHECKLIST_REQUIRED');

    // Load template and submit checklist
    const tplRes = await request(app)
      .get(`/api/work-entries/${bcEntry._id}/checklist/template`)
      .set('Authorization', `Bearer ${tlToken}`);
    expect(tplRes.status).toBe(200);
    expect(tplRes.body.data.required).toBe(true);
    expect(tplRes.body.data.checklistType).toBe('BC');

    const answeredItems = tplRes.body.data.template.items.map((it: any, idx: number) => ({
      itemCode: it.itemCode,
      section: it.section,
      clauseReference: it.clauseReference,
      questionText: it.questionText,
      status: idx === 0 ? 'NA' : 'YES',
      remarks: idx === 0 ? 'Tack coat verified under separate work entry' : '',
      photos: [],
    }));

    const submitChecklist = await request(app)
      .post(`/api/work-entries/${bcEntry._id}/checklist`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        checklistType: 'BC',
        headerData: tplRes.body.data.headerData,
        items: answeredItems,
      });
    expect(submitChecklist.status).toBe(201);

    // Now Evening Actual succeeds!
    const okActual = await request(app)
      .put(`/api/work-entries/${bcEntry._id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 192000,
        actualToChainageM: 192450,
        actualWidthM: 7.0,
        actualDepthM: 0.030,
        actualAchievedQty: 94.5,
      });
    expect(okActual.status).toBe(200);
    expect(okActual.body.data.entry.status).toBe('COMPLETED');
  });

  it('7. GPS Verifier checks distance & accuracy when BFHL alignment file is supplied', () => {
    const verified = verifyGpsAgainstChainageRange({
      latitude: 24.1045,
      longitude: 88.2500,
      accuracyM: 15,
      fromChainageM: 191700,
      toChainageM: 192700,
      alignmentFilePath: tempAlignmentPath,
    });
    expect(verified.isVerified).toBe(true);
    expect(verified.status).toBe('VERIFIED');
    expect(verified.matchedChainageM).toBeGreaterThanOrEqual(192150);

    const farAway = verifyGpsAgainstChainageRange({
      latitude: 24.1045,
      longitude: 88.2600, // ~1 km off alignment
      accuracyM: 15,
      fromChainageM: 191700,
      toChainageM: 192700,
      alignmentFilePath: tempAlignmentPath,
    });
    expect(farAway.isVerified).toBe(false);
    expect(farAway.status).toBe('REJECTED_OUTSIDE_RANGE');
  });
});
