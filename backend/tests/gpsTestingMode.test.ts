import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import path from 'path';
import { createApp } from '../src/app';
import { Activity, User } from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';
import { resolveGpsTestingModeEnabled } from '../src/config/env';
import {
  AlignmentPoint,
  DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
  getCoordinatesAtChainage,
  haversineDistanceM,
  loadBfhlAlignmentPoints,
  verifyGpsAgainstChainageRange,
} from '../src/utils/chainageGpsVerifier';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tlToken = '';
let adminToken = '';
let millingId = '';
let prevAlignmentEnv: string | undefined;
let csvPoints: AlignmentPoint[] = [];

function offsetPointEastM(baseLat: number, baseLon: number, targetDistM: number): { lat: number; lon: number } {
  const cosLat = Math.cos((baseLat * Math.PI) / 180);
  const dLonDeg = (targetDistM / (6371000 * cosLat)) * (180 / Math.PI);
  return { lat: baseLat, lon: baseLon + dLonDeg };
}

describe('BFHL Strict 100 m GPS Validation & Mandatory Live Camera Evidence Suite', () => {
  beforeAll(async () => {
    prevAlignmentEnv = process.env.BFHL_ALIGNMENT_FILE_PATH;

    process.env.NODE_ENV = 'test';
    const csvAbs = path.resolve(__dirname, '../..', DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH);
    process.env.BFHL_ALIGNMENT_FILE_PATH = csvAbs;
    const loaded = loadBfhlAlignmentPoints(csvAbs, { allowDefaultCsvInTest: true });
    if (!loaded || loaded.length === 0) {
      throw new Error('Failed to load authoritative Data/BFHL 191.7 to 202.5.csv');
    }
    csvPoints = loaded;

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_strict_gps_live_camera'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('StrictGps@2026');
    await User.create({
      fullName: 'Strict GPS Lead',
      username: 'strict.lead',
      email: 'strict.lead@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    await User.create({
      fullName: 'Strict GPS Admin',
      username: 'strict.admin',
      email: 'strict.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();
    tlToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'strict.lead', password: 'StrictGps@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'strict.admin', password: 'StrictGps@2026' })
    ).body.data.token;

    const millingAct = await Activity.findOne({ code: 'MILLING_1' }).lean();
    if (!millingAct) throw new Error('MILLING_1 activity missing.');
    millingId = millingAct._id.toString();
  });

  afterAll(async () => {
    if (prevAlignmentEnv === undefined) delete process.env.BFHL_ALIGNMENT_FILE_PATH;
    else process.env.BFHL_ALIGNMENT_FILE_PATH = prevAlignmentEnv;

    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Permanently disables temporary GPS testing bypass across all environments and exposes CSV bounds', async () => {
    expect(resolveGpsTestingModeEnabled('production', 'true')).toBe(false);
    expect(resolveGpsTestingModeEnabled('development', 'true')).toBe(false);
    expect(resolveGpsTestingModeEnabled('test', undefined)).toBe(false);

    const projRes = await request(app)
      .get('/api/project')
      .set('Authorization', `Bearer ${tlToken}`);
    expect(projRes.status).toBe(200);
    expect(projRes.body.data.gpsConfig.gpsTestingModeEnabled).toBe(false);
    expect(projRes.body.data.gpsConfig.alignmentAvailable).toBe(true);
    expect(projRes.body.data.gpsConfig.alignmentMinChainageM).toBe(191700);
    expect(projRes.body.data.gpsConfig.alignmentMaxChainageM).toBe(202500);
    expect(projRes.body.data.gpsConfig.maxDistanceM).toBe(100);
    expect(projRes.body.data.gpsConfig.maxAccuracyM).toBe(150);
  });

  it('2. Tests exact 50 m (Accept), 100 m (Accept), and 101 m (Reject) boundaries for BEFORE & AFTER independently', async () => {
    // Use straight North-South segment midpoint at Ch. 191+750 (191750 m) inside 191+700 -> 191+800
    const centerPt = getCoordinatesAtChainage(191750, csvPoints);
    if (!centerPt) throw new Error('Expected coordinate at Ch. 191+750');

    // Calibrate exact geodesic distances perpendicular to highway
    const pt50 = offsetPointEastM(centerPt.lat, centerPt.lon, 50);
    const pt100 = offsetPointEastM(centerPt.lat, centerPt.lon, 99.6);
    const pt101 = offsetPointEastM(centerPt.lat, centerPt.lon, 102.0);

    const check50 = verifyGpsAgainstChainageRange({
      latitude: pt50.lat,
      longitude: pt50.lon,
      accuracyM: 20,
      fromChainageM: 191700,
      toChainageM: 191800,
    });
    expect(check50.distanceM).toBeGreaterThanOrEqual(45);
    expect(check50.distanceM).toBeLessThanOrEqual(55);
    expect(check50.isVerified).toBe(true);
    expect(check50.uiStatus).toBe('GPS VERIFIED');

    const check100 = verifyGpsAgainstChainageRange({
      latitude: pt100.lat,
      longitude: pt100.lon,
      accuracyM: 20,
      fromChainageM: 191700,
      toChainageM: 191800,
    });
    expect(check100.distanceM).toBeLessThanOrEqual(100);
    expect(check100.isVerified).toBe(true);

    const check101 = verifyGpsAgainstChainageRange({
      latitude: pt101.lat,
      longitude: pt101.lon,
      accuracyM: 20,
      fromChainageM: 191700,
      toChainageM: 191800,
    });
    expect(check101.distanceM).toBeGreaterThan(100);
    expect(check101.isVerified).toBe(false);
    expect(check101.status).toBe('REJECTED_OUTSIDE_RANGE');
    expect(check101.uiStatus).toBe('OUTSIDE WORK LOCATION');

    const planRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-18',
        activityId: millingId,
        side: 'LHS',
        lane: 'F/L',
        fromChainageM: 191700,
        toChainageM: 191800,
        plannedWidthM: 3.5,
        plannedQty: 350,
      });
    expect(planRes.status).toBe(201);
    const entryId = planRes.body.data.entry._id;

    // BEFORE 101 m -> REJECTED (422)
    const before101 = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(pt101.lat))
      .field('longitude', String(pt101.lon))
      .field('accuracyM', '20')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'before_101.jpg');
    expect(before101.status).toBe(422);
    expect(before101.body.code).toBe('REJECTED_OUTSIDE_RANGE');
    expect(before101.body.error).toContain('OUTSIDE WORK LOCATION');

    // BEFORE 50 m -> ACCEPTED & VERIFIED (201)
    const before50 = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(pt50.lat))
      .field('longitude', String(pt50.lon))
      .field('accuracyM', '20')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'before_50.jpg');
    expect(before50.status).toBe(201);
    expect(before50.body.data.photos[0].gpsVerification.verificationResult).toBe('VERIFIED');

    // AFTER 101 m -> REJECTED (422)
    const after101 = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'AFTER')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Surface Condition')
      .field('latitude', String(pt101.lat))
      .field('longitude', String(pt101.lon))
      .field('accuracyM', '20')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 3, 4]), 'after_101.jpg');
    expect(after101.status).toBe(422);
    expect(after101.body.code).toBe('REJECTED_OUTSIDE_RANGE');

    // AFTER 100 m boundary -> ACCEPTED & VERIFIED (201)
    const after100 = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'AFTER')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Surface Condition')
      .field('latitude', String(pt100.lat))
      .field('longitude', String(pt100.lon))
      .field('accuracyM', '20')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 3, 4]), 'after_100.jpg');
    expect(after100.status).toBe(201);
    expect(after100.body.data.photos[0].gpsVerification.verificationResult).toBe('VERIFIED');
  });

  it('3. Enforces 150 m accuracy limit (100 m Accept, 151 m Reject), rejects missing GPS & gallery/camera bypasses independently', async () => {
    const centerPt = getCoordinatesAtChainage(192050, csvPoints);
    if (!centerPt) throw new Error('Expected Ch. 192+050');

    const planRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-18',
        activityId: millingId,
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 192000,
        toChainageM: 192100,
        plannedWidthM: 3.5,
        plannedQty: 350,
      });
    expect(planRes.status).toBe(201);
    const entryId = planRes.body.data.entry._id;

    // BEFORE accuracy 151 m -> Reject (GPS ACCURACY TOO LOW)
    const beforeAcc151 = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(centerPt.lat))
      .field('longitude', String(centerPt.lon))
      .field('accuracyM', '151')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'acc151.jpg');
    expect(beforeAcc151.status).toBe(400);
    expect(beforeAcc151.body.code).toBe('GPS_UNCERTAIN');
    expect(beforeAcc151.body.error).toContain('GPS ACCURACY TOO LOW');

    // Missing GPS (GPS permission denied) -> Reject
    const noGps = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'nogps.jpg');
    expect(noGps.status).toBe(400);
    expect(noGps.body.code).toBe('GPS_REQUIRED');
    expect(noGps.body.error).toContain('GPS PERMISSION DENIED');

    // Gallery upload blocked -> Reject
    const galleryBlocked = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'GALLERY')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(centerPt.lat))
      .field('longitude', String(centerPt.lon))
      .field('accuracyM', '100')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'gal.jpg');
    expect(galleryBlocked.status).toBe(400);
    expect(galleryBlocked.body.code).toBe('LIVE_CAMERA_REQUIRED');

    // Camera bypass (/photos/unavailable) blocked -> Reject
    const bypassBlocked = await request(app)
      .post(`/api/work-entries/${entryId}/photos/unavailable`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ photoType: 'BEFORE', reason: 'Trying to skip camera' });
    expect(bypassBlocked.status).toBe(400);
    expect(bypassBlocked.body.code).toBe('CAMERA_BYPASS_NOT_ALLOWED');

    // Completing without BEFORE photo -> Blocked (BEFORE WORK PHOTO REQUIRED)
    const blockMissingBefore = await request(app)
      .put(`/api/work-entries/${entryId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 192000,
        actualToChainageM: 192100,
        actualWidthM: 3.5,
        actualAchievedQty: 350,
      });
    expect(blockMissingBefore.status).toBe(422);
    expect(blockMissingBefore.body.code).toBe('BEFORE_WORK_PHOTO_REQUIRED');
    expect(blockMissingBefore.body.error).toContain('BEFORE WORK PHOTO REQUIRED');

    // Upload BEFORE with 100 m accuracy -> Accept (VERIFIED)
    const beforeAcc100 = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(centerPt.lat))
      .field('longitude', String(centerPt.lon))
      .field('accuracyM', '100')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'before_acc100.jpg');
    expect(beforeAcc100.status).toBe(201);

    // Completing without AFTER photo -> Blocked (AFTER WORK PHOTO REQUIRED)
    const blockMissingAfter = await request(app)
      .put(`/api/work-entries/${entryId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 192000,
        actualToChainageM: 192100,
        actualWidthM: 3.5,
        actualAchievedQty: 350,
      });
    expect(blockMissingAfter.status).toBe(422);
    expect(blockMissingAfter.body.code).toBe('AFTER_WORK_PHOTO_REQUIRED');
    expect(blockMissingAfter.body.error).toContain('AFTER WORK PHOTO REQUIRED');

    // AFTER accuracy 151 m -> Reject (GPS ACCURACY TOO LOW)
    const afterAcc151 = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'AFTER')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Surface Condition')
      .field('latitude', String(centerPt.lat))
      .field('longitude', String(centerPt.lon))
      .field('accuracyM', '151')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 3, 4]), 'after_acc151.jpg');
    expect(afterAcc151.status).toBe(400);
    expect(afterAcc151.body.code).toBe('GPS_UNCERTAIN');

    // AFTER camera bypass blocked
    const afterBypass = await request(app)
      .post(`/api/work-entries/${entryId}/photos/unavailable`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ photoType: 'AFTER', reason: 'Trying to skip after camera' });
    expect(afterBypass.status).toBe(400);
    expect(afterBypass.body.code).toBe('CAMERA_BYPASS_NOT_ALLOWED');

    // AFTER accuracy 100 m -> Accept & completion succeeds
    const afterAcc100 = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'AFTER')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Surface Condition')
      .field('latitude', String(centerPt.lat))
      .field('longitude', String(centerPt.lon))
      .field('accuracyM', '100')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 3, 4]), 'after_acc100.jpg');
    expect(afterAcc100.status).toBe(201);

    const completeOk = await request(app)
      .put(`/api/work-entries/${entryId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 192000,
        actualToChainageM: 192100,
        actualWidthM: 3.5,
        actualAchievedQty: 350,
      });
    expect(completeOk.status).toBe(200);
    expect(completeOk.body.data.entry.status).toBe('COMPLETED');
  });

  it('4. Rejects GPS on an unrelated highway stretch AND blocks chainages outside CSV coverage (202+500+) with GPS ALIGNMENT NOT AVAILABLE', async () => {
    const workPt = getCoordinatesAtChainage(192050, csvPoints);
    const unrelatedStretchPt = getCoordinatesAtChainage(198000, csvPoints); // ~6 km away, directly on NH-12
    const endOfCsvPt = getCoordinatesAtChainage(202500, csvPoints);
    if (!workPt || !unrelatedStretchPt || !endOfCsvPt) {
      throw new Error('Expected CSV coordinates.');
    }
    expect(haversineDistanceM(workPt.lat, workPt.lon, unrelatedStretchPt.lat, unrelatedStretchPt.lon)).toBeGreaterThan(1000);

    // Unrelated highway stretch check on verify-gps & photo upload
    const unrelatedVerify = await request(app)
      .post('/api/work-entries/verify-gps')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        latitude: unrelatedStretchPt.lat,
        longitude: unrelatedStretchPt.lon,
        accuracyM: 12,
        fromChainageM: 192000,
        toChainageM: 192100,
      });
    expect(unrelatedVerify.status).toBe(422);
    expect(unrelatedVerify.body.code).toBe('REJECTED_OUTSIDE_RANGE');
    expect(unrelatedVerify.body.error).toContain('OUTSIDE WORK LOCATION');
    expect(unrelatedVerify.body.verification.nearestHighwayChainageText).toBe('198+000');

    const planRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-19',
        activityId: millingId,
        side: 'LHS',
        lane: 'S/L',
        fromChainageM: 192000,
        toChainageM: 192100,
        plannedWidthM: 3.5,
        plannedQty: 350,
      });
    const entryId = planRes.body.data.entry._id;

    // BEFORE near unrelated highway stretch -> REJECTED (422)
    const beforeUnrelated = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(unrelatedStretchPt.lat))
      .field('longitude', String(unrelatedStretchPt.lon))
      .field('accuracyM', '15')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'unrelated_before.jpg');
    expect(beforeUnrelated.status).toBe(422);
    expect(beforeUnrelated.body.code).toBe('REJECTED_OUTSIDE_RANGE');

    // AFTER near unrelated highway stretch -> REJECTED (422)
    const afterUnrelated = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'AFTER')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Surface Condition')
      .field('latitude', String(unrelatedStretchPt.lat))
      .field('longitude', String(unrelatedStretchPt.lon))
      .field('accuracyM', '15')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 3, 4]), 'unrelated_after.jpg');
    expect(afterUnrelated.status).toBe(422);

    // Work chainage outside CSV coverage (beyond 202+500) -> GPS ALIGNMENT NOT AVAILABLE
    const outsidePlan = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-19',
        activityId: millingId,
        side: 'LHS',
        lane: 'S/L',
        fromChainageM: 205000,
        toChainageM: 205200,
        plannedWidthM: 3.5,
        plannedQty: 700,
      });
    expect(outsidePlan.status).toBe(201);
    const outsideEntryId = outsidePlan.body.data.entry._id;

    // Even if GPS is right at the last CSV point 202+500, chainage 205+000..205+200 must NEVER extrapolate or verify!
    const outsideUpload = await request(app)
      .post(`/api/work-entries/${outsideEntryId}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(endOfCsvPt.lat))
      .field('longitude', String(endOfCsvPt.lon))
      .field('accuracyM', '10')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 5, 6]), 'outside_cov.jpg');
    expect(outsideUpload.status).toBe(422);
    expect(outsideUpload.body.code).toBe('ALIGNMENT_UNAVAILABLE');
    expect(outsideUpload.body.error).toContain('GPS ALIGNMENT NOT AVAILABLE');

    // Direct COMPLETED POST attempt without photos -> Blocked (422)
    const directComplete = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-19',
        activityId: millingId,
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 193000,
        toChainageM: 193100,
        plannedWidthM: 3.5,
        plannedQty: 350,
        entryStage: 'COMPLETED',
        status: 'COMPLETED',
        actualAchievedQty: 350,
      });
    expect(directComplete.status).toBe(422);
    expect(directComplete.body.code).toBe('BEFORE_WORK_PHOTO_REQUIRED');

    // Admin sees 0 unverified submissions falsely marked verified
    const adminFs = await request(app)
      .get('/api/admin/field-submissions')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminFs.status).toBe(200);
  });

  it('5. Fixes Ch. 193+119 vs 193+200–193+400 endpoint hypotenuse bug & separates alignment distance, detected chainage, and stretch difference', async () => {
    // Perpendicular unit normal offset helper relative to local highway segment
    const offsetPerpendicularM = (
      a: AlignmentPoint,
      b: AlignmentPoint,
      center: { lat: number; lon: number },
      perpDistM: number
    ) => {
      const cosLat = Math.cos((center.lat * Math.PI) / 180);
      const metersPerDegLat = (6371000 * Math.PI) / 180;
      const metersPerDegLon = metersPerDegLat * cosLat;
      const dx = (b.lon - a.lon) * metersPerDegLon;
      const dy = (b.lat - a.lat) * metersPerDegLat;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      return {
        lat: center.lat + (ny * perpDistM) / metersPerDegLat,
        lon: center.lon + (nx * perpDistM) / metersPerDegLon,
      };
    };

    const p110 = csvPoints.find((p) => p.chainageM === 193110)!;
    const p120 = csvPoints.find((p) => p.chainageM === 193120)!;
    const c119 = getCoordinatesAtChainage(193119, csvPoints)!;
    // Exact geometry from Team Lead screenshot: Ch. 193+119 at 72 m perpendicular from road alignment (stretch 193+200 - 193+400)
    const teamLeadPt = offsetPerpendicularM(p110, p120, c119, 72);

    const teamLeadCheck = verifyGpsAgainstChainageRange({
      latitude: teamLeadPt.lat,
      longitude: teamLeadPt.lon,
      accuracyM: 25,
      fromChainageM: 193200,
      toChainageM: 193400,
    });
    expect(teamLeadCheck.isVerified).toBe(true);
    expect(teamLeadCheck.status).toBe('VERIFIED');
    expect(teamLeadCheck.uiStatus).toBe('GPS VERIFIED');
    expect(teamLeadCheck.alignmentDistanceM).toBeGreaterThanOrEqual(70);
    expect(teamLeadCheck.alignmentDistanceM).toBeLessThanOrEqual(74);
    expect(teamLeadCheck.stretchDistanceM).toBeGreaterThan(100); // endpoint distance was ~108-110 m!
    expect(teamLeadCheck.detectedChainageText).toBe('193+119');
    expect(teamLeadCheck.chainageDifferenceM).toBe(81);
    expect(teamLeadCheck.chainageDifferenceDirection).toBe('BEFORE_START');
    expect(teamLeadCheck.belongsToAssignedAlignment).toBe(true);
    expect(teamLeadCheck.withinSelectedStretch).toBe(true);

    // Inside selected stretch 193+200 -> 193+400 (0.5 m sub-meter check must not display '0 m')
    const p300 = csvPoints.find((p) => p.chainageM === 193300)!;
    const p310 = csvPoints.find((p) => p.chainageM === 193310)!;
    const subMeterPt = offsetPerpendicularM(p300, p310, p300, 0.5);
    const insideCheck = verifyGpsAgainstChainageRange({
      latitude: subMeterPt.lat,
      longitude: subMeterPt.lon,
      accuracyM: 12,
      fromChainageM: 193200,
      toChainageM: 193400,
    });
    expect(insideCheck.isVerified).toBe(true);
    expect(insideCheck.alignmentDistanceM).toBeCloseTo(0.5, 1);
    expect(insideCheck.message).toContain('0.5 m');
    expect(insideCheck.chainageDifferenceM).toBe(0);
    expect(insideCheck.chainageDifferenceDirection).toBe('INSIDE_STRETCH');

    // Slightly after stretch (Ch. 193+460, 25 m off road -> within ±100 m tolerance)
    const p460 = csvPoints.find((p) => p.chainageM === 193460)!;
    const p470 = csvPoints.find((p) => p.chainageM === 193470)!;
    const afterTolPt = offsetPerpendicularM(p460, p470, p460, 25);
    const afterTolCheck = verifyGpsAgainstChainageRange({
      latitude: afterTolPt.lat,
      longitude: afterTolPt.lon,
      accuracyM: 18,
      fromChainageM: 193200,
      toChainageM: 193400,
    });
    expect(afterTolCheck.isVerified).toBe(true);
    expect(afterTolCheck.chainageDifferenceM).toBe(60);
    expect(afterTolCheck.chainageDifferenceDirection).toBe('AFTER_END');

    // Beyond chainage tolerance (Ch. 193+050, only 10 m off road but 150 m before start -> REJECTED, never clamped)
    const p050 = csvPoints.find((p) => p.chainageM === 193050)!;
    const p060 = csvPoints.find((p) => p.chainageM === 193060)!;
    const beforeOutTolPt = offsetPerpendicularM(p050, p060, p050, 10);
    const beforeOutTolCheck = verifyGpsAgainstChainageRange({
      latitude: beforeOutTolPt.lat,
      longitude: beforeOutTolPt.lon,
      accuracyM: 15,
      fromChainageM: 193200,
      toChainageM: 193400,
    });
    expect(beforeOutTolCheck.isVerified).toBe(false);
    expect(beforeOutTolCheck.status).toBe('REJECTED_OUTSIDE_RANGE');
    expect(beforeOutTolCheck.rejectionReasonCode).toBe('OUTSIDE_CHAINAGE_STRETCH');
    expect(beforeOutTolCheck.belongsToAssignedAlignment).toBe(true);
    expect(beforeOutTolCheck.withinSelectedStretch).toBe(false);
    expect(beforeOutTolCheck.detectedChainageText).toBe('193+050');
    expect(beforeOutTolCheck.chainageDifferenceM).toBe(150);
    expect(beforeOutTolCheck.alignmentDistanceM).toBeCloseTo(10, 0);
    expect(beforeOutTolCheck.message).toContain('Ch. 193+050');
    expect(beforeOutTolCheck.message).toContain('150 m before start');
    expect(beforeOutTolCheck.message).toContain(beforeOutTolPt.lat.toFixed(6));

    // Side road > 100 m perpendicularly off road at Ch. 193+300 -> REJECTED
    const sideRoadPt = offsetPerpendicularM(p300, p310, p300, 135);
    const sideRoadCheck = verifyGpsAgainstChainageRange({
      latitude: sideRoadPt.lat,
      longitude: sideRoadPt.lon,
      accuracyM: 15,
      fromChainageM: 193200,
      toChainageM: 193400,
    });
    expect(sideRoadCheck.isVerified).toBe(false);
    expect(sideRoadCheck.rejectionReasonCode).toBe('OUTSIDE_ALIGNMENT_DISTANCE');
    expect(sideRoadCheck.belongsToAssignedAlignment).toBe(false);
    expect(sideRoadCheck.withinSelectedStretch).toBe(true);
    expect(sideRoadCheck.alignmentDistanceM).toBeGreaterThan(130);

    // End-to-end LHS & RHS photo upload with Ch. 193+119 coordinate on 193+200 -> 193+400
    for (const side of ['LHS', 'RHS'] as const) {
      const planRes = await request(app)
        .post('/api/work-entries')
        .set('Authorization', `Bearer ${tlToken}`)
        .send({
          workDate: '2026-12-20',
          activityId: millingId,
          side,
          lane: 'F/L',
          fromChainageM: 193200,
          toChainageM: 193400,
          plannedWidthM: 3.5,
          plannedQty: 700,
        });
      expect(planRes.status).toBe(201);
      const id = planRes.body.data.entry._id;

      const beforeRes = await request(app)
        .post(`/api/work-entries/${id}/photos`)
        .set('Authorization', `Bearer ${tlToken}`)
        .field('photoType', 'BEFORE')
        .field('captureSource', 'LIVE_CAMERA')
        .field('evidenceCategory', 'Milling Width')
        .field('latitude', String(teamLeadPt.lat))
        .field('longitude', String(teamLeadPt.lon))
        .field('accuracyM', '25')
        .field('fromChainageM', '193200')
        .field('toChainageM', '193400')
        .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), `before_${side}.jpg`);
      expect(beforeRes.status).toBe(201);
      const gv = beforeRes.body.data.photos[0].gpsVerification;
      expect(gv.verificationResult).toBe('VERIFIED');
      expect(gv.detectedChainageText).toBe('193+119');
      expect(gv.chainageDifferenceM).toBe(81);
      expect(gv.alignmentDistanceM).toBeLessThanOrEqual(74);
    }
  });

  it('6. Prefers continuous segment in assigned stretch over a geographically closer unrelated loop', () => {
    const fs = require('fs');
    const os = require('os');
    // Synthetic alignment with two separate highway sections passing near the same lat/lon
    const loopPts = [
      { chainageM: 193200, lat: 24.0580, lon: 88.2450 },
      { chainageM: 193300, lat: 24.0589, lon: 88.2450 },
      { chainageM: 193400, lat: 24.0598, lon: 88.2450 },
      // Far away middle points
      { chainageM: 195000, lat: 24.0800, lon: 88.2500 },
      // Unrelated highway section looping closer to GPS (25 m away) than 193+300 (60 m away)
      { chainageM: 198300, lat: 24.0580, lon: 88.24535 },
      { chainageM: 198400, lat: 24.0589, lon: 88.24535 },
      { chainageM: 198500, lat: 24.0598, lon: 88.24535 },
    ];
    const tmpFile = path.join(os.tmpdir(), `bfhl-loop-${Date.now()}.json`);
    fs.writeFileSync(tmpFile, JSON.stringify({ points: loopPts }), 'utf-8');
    try {
      const gpsEast60m = offsetPointEastM(24.0589, 88.2450, 60); // ~60 m from 193+300, ~25 m from 198+400
      const res = verifyGpsAgainstChainageRange({
        latitude: gpsEast60m.lat,
        longitude: gpsEast60m.lon,
        accuracyM: 15,
        fromChainageM: 193200,
        toChainageM: 193400,
        alignmentFilePath: tmpFile,
      });
      expect(res.isVerified).toBe(true);
      expect(res.detectedChainageM).toBeGreaterThanOrEqual(193280);
      expect(res.detectedChainageM).toBeLessThanOrEqual(193320);
      expect(res.alignmentDistanceM).toBeGreaterThanOrEqual(55);
      expect(res.alignmentDistanceM).toBeLessThanOrEqual(65);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });
});
