import { beforeAll, afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import path from 'path';
import { createApp } from '../src/app';
import { Activity, User, WorkPhoto } from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';
import { storageAdapter } from '../src/storage/localStorage';
import { cloudinaryStorage } from '../src/storage/cloudinaryStorage';
import { sanitizeEnvValue } from '../src/config/env';
import {
  DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
  getCoordinatesAtChainage,
  loadBfhlAlignmentPoints,
} from '../src/utils/chainageGpsVerifier';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tl1Token = '';
let tl2Token = '';
let adminToken = '';
let millingId = '';
let prevAlignmentEnv: string | undefined;
let roadPt: { lat: number; lon: number };

const VALID_PNG_1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);
const VALID_PNG_2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

describe('BFHL Permanent Cloudinary Photo Storage, Security, Fallback & Migration Suite', () => {
  beforeAll(async () => {
    prevAlignmentEnv = process.env.BFHL_ALIGNMENT_FILE_PATH;
    process.env.NODE_ENV = 'test';
    const csvAbs = path.resolve(__dirname, '../..', DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH);
    process.env.BFHL_ALIGNMENT_FILE_PATH = csvAbs;
    const pts = loadBfhlAlignmentPoints(csvAbs, { allowDefaultCsvInTest: true })!;
    const pt = getCoordinatesAtChainage(193300, pts);
    if (!pt) throw new Error('Expected Ch. 193+300 alignment point.');
    roadPt = pt;

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_cloudinary_photos'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('CloudPhoto@2026');
    await User.create({
      fullName: 'Cloud Lead 1',
      username: 'cloud.lead1',
      email: 'cloud.lead1@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    await User.create({
      fullName: 'Cloud Lead 2',
      username: 'cloud.lead2',
      email: 'cloud.lead2@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    await User.create({
      fullName: 'Cloud Admin',
      username: 'cloud.admin',
      email: 'cloud.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();
    tl1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'cloud.lead1', password: 'CloudPhoto@2026' })
    ).body.data.token;
    tl2Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'cloud.lead2', password: 'CloudPhoto@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'cloud.admin', password: 'CloudPhoto@2026' })
    ).body.data.token;

    const act = await Activity.findOne({ code: 'MILLING_1' }).lean();
    if (!act) throw new Error('MILLING_1 activity missing.');
    millingId = act._id.toString();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (prevAlignmentEnv === undefined) delete process.env.BFHL_ALIGNMENT_FILE_PATH;
    else process.env.BFHL_ALIGNMENT_FILE_PATH = prevAlignmentEnv;

    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Uploads BEFORE & AFTER photos to Cloudinary folders, saves metadata, enforces camera/GPS/duplicate rules, and streams securely for TL1 & Admin while blocking TL2 (403)', async () => {
    const inMemoryCloud = new Map<string, Buffer>();
    vi.spyOn(cloudinaryStorage, 'isConfigured').mockReturnValue(true);
    const uploadSpy = vi
      .spyOn(cloudinaryStorage, 'uploadWorkPhoto')
      .mockImplementation(async (params) => {
        const folder = `bfhl/work-photos/${params.projectId}/${params.workEntryId}/${params.photoType.toLowerCase()}`;
        const publicId = `${folder}/mock_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        inMemoryCloud.set(publicId, params.buffer);
        return {
          storageProvider: 'CLOUDINARY',
          storageKey: publicId,
          publicId,
          secureUrl: `https://res.cloudinary.com/demo-cloud/image/authenticated/v1/${publicId}.png`,
          format: 'png',
          assetId: 'asset_123',
          resourceType: 'image',
          deliveryType: 'authenticated',
          version: 1,
          folder,
          originalFileName: params.originalFileName,
          mimeType: params.mimeType,
          fileSizeBytes: params.buffer.length,
        };
      });
    vi.spyOn(cloudinaryStorage, 'fetchAssetBuffer').mockImplementation(async (params) => {
      const buf = inMemoryCloud.get(params.publicId);
      if (!buf) throw new Error('Not found');
      return { buffer: buf, contentType: 'image/png' };
    });

    const planRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        workDate: '2026-12-30',
        activityId: millingId,
        side: 'LHS',
        lane: 'F/L',
        fromChainageM: 193200,
        toChainageM: 193400,
        plannedWidthM: 3.5,
        plannedQty: 700,
      });
    expect(planRes.status).toBe(201);
    const entryId = planRes.body.data.entry._id;

    // Gallery upload MUST fail BEFORE calling Cloudinary
    const galleryRes = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'GALLERY')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(roadPt.lat))
      .field('longitude', String(roadPt.lon))
      .field('accuracyM', '15')
      .attach('photos', VALID_PNG_1, 'gal.png');
    expect(galleryRes.status).toBe(400);
    expect(uploadSpy).toHaveBeenCalledTimes(0);

    // Out-of-range GPS MUST fail BEFORE calling Cloudinary
    const badGpsRes = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(roadPt.lat + 0.01))
      .field('longitude', String(roadPt.lon + 0.01))
      .field('accuracyM', '15')
      .attach('photos', VALID_PNG_1, 'bad_gps.png');
    expect(badGpsRes.status).toBe(422);
    expect(uploadSpy).toHaveBeenCalledTimes(0);

    // Valid BEFORE live camera upload -> stored in Cloudinary
    const beforeRes = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(roadPt.lat))
      .field('longitude', String(roadPt.lon))
      .field('accuracyM', '15')
      .attach('photos', VALID_PNG_1, 'before_live.png');
    expect(beforeRes.status).toBe(201);
    const beforePhoto = beforeRes.body.data.photos[0];
    expect(beforePhoto.storageProvider).toBe('CLOUDINARY');
    expect(beforePhoto.cloudinaryFolder).toMatch(
      new RegExp(`^bfhl/work-photos/[a-f0-9]+/${entryId}/before$`)
    );
    expect(beforePhoto.cloudinaryDeliveryType).toBe('authenticated');
    expect(beforePhoto.gpsVerification.verificationResult).toBe('VERIFIED');

    // Exact duplicate BEFORE upload -> blocked with 409 DUPLICATE_PHOTO
    const dupRes = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(roadPt.lat))
      .field('longitude', String(roadPt.lon))
      .field('accuracyM', '15')
      .attach('photos', VALID_PNG_1, 'before_dup.png');
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_PHOTO');

    // Valid AFTER live camera upload -> stored in Cloudinary .../after folder
    const afterRes = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'AFTER')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Surface Condition')
      .field('latitude', String(roadPt.lat))
      .field('longitude', String(roadPt.lon))
      .field('accuracyM', '15')
      .attach('photos', VALID_PNG_2, 'after_live.png');
    expect(afterRes.status).toBe(201);
    const afterPhoto = afterRes.body.data.photos[0];
    expect(afterPhoto.cloudinaryFolder).toMatch(
      new RegExp(`^bfhl/work-photos/[a-f0-9]+/${entryId}/after$`)
    );

    // Secure retrieval checks:
    // TL1 -> 200 (exact bytes)
    const tl1Fetch = await request(app)
      .get(beforePhoto.url)
      .set('Authorization', `Bearer ${tl1Token}`);
    expect(tl1Fetch.status).toBe(200);
    expect(Buffer.compare(tl1Fetch.body, VALID_PNG_1)).toBe(0);

    // Admin -> 200 (exact bytes)
    const adminFetch = await request(app)
      .get(afterPhoto.url)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminFetch.status).toBe(200);
    expect(Buffer.compare(adminFetch.body, VALID_PNG_2)).toBe(0);

    // Unrelated Team Lead 2 -> 403 Forbidden
    const tl2Fetch = await request(app)
      .get(beforePhoto.url)
      .set('Authorization', `Bearer ${tl2Token}`);
    expect(tl2Fetch.status).toBe(403);
  });

  it('2. Handles Cloudinary upload failure without orphaned DB rows and rolls back Cloudinary asset if DB insert fails', async () => {
    vi.spyOn(cloudinaryStorage, 'isConfigured').mockReturnValue(true);

    const planRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        workDate: '2026-12-31',
        activityId: millingId,
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 193200,
        toChainageM: 193400,
        plannedWidthM: 3.5,
        plannedQty: 700,
      });
    const entryId = planRes.body.data.entry._id;

    // Upload failure -> 0 DB docs created
    vi.spyOn(cloudinaryStorage, 'uploadWorkPhoto').mockRejectedValueOnce(
      new Error('Cloudinary network error')
    );
    const failRes = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(roadPt.lat))
      .field('longitude', String(roadPt.lon))
      .field('accuracyM', '15')
      .attach('photos', VALID_PNG_1, 'fail.png');
    expect(failRes.status).toBe(400);
    expect(await WorkPhoto.countDocuments({ workEntryId: entryId })).toBe(0);

    // DB insert failure after Cloudinary upload -> destroyAsset rollback must run
    vi.spyOn(cloudinaryStorage, 'uploadWorkPhoto').mockResolvedValueOnce({
      storageProvider: 'CLOUDINARY',
      storageKey: 'bfhl/work-photos/proj/entry/before/rollback_1',
      publicId: 'bfhl/work-photos/proj/entry/before/rollback_1',
      secureUrl: 'https://res.cloudinary.com/demo/image/authenticated/v1/rollback_1.png',
      format: 'png',
      assetId: 'a1',
      resourceType: 'image',
      deliveryType: 'authenticated',
      version: 1,
      folder: 'bfhl/work-photos/proj/entry/before',
      originalFileName: 'rollback.png',
      mimeType: 'image/png',
      fileSizeBytes: VALID_PNG_1.length,
    });
    const destroySpy = vi.spyOn(cloudinaryStorage, 'destroyAsset').mockResolvedValueOnce();
    vi.spyOn(WorkPhoto, 'insertMany').mockRejectedValueOnce(new Error('Simulated DB outage'));

    const dbFailRes = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(roadPt.lat))
      .field('longitude', String(roadPt.lon))
      .field('accuracyM', '15')
      .attach('photos', VALID_PNG_1, 'rollback.png');
    expect(dbFailRes.status).toBe(400);
    expect(destroySpy).toHaveBeenCalledWith(
      'bfhl/work-photos/proj/entry/before/rollback_1',
      'authenticated'
    );
  });

  it('3. Preserves historical LOCAL WorkPhoto streaming cleanly alongside new Cloudinary records', async () => {
    const planRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        workDate: '2026-12-29',
        activityId: millingId,
        side: 'LHS',
        lane: 'S/L',
        fromChainageM: 193200,
        toChainageM: 193400,
        plannedWidthM: 3.5,
        plannedQty: 700,
      });
    const entryId = planRes.body.data.entry._id;

    // Upload via LOCAL fallback (isConfigured false in default test env) -> simulates existing historical record
    const localUpload = await request(app)
      .post(`/api/work-entries/${entryId}/photos`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(roadPt.lat))
      .field('longitude', String(roadPt.lon))
      .field('accuracyM', '15')
      .attach('photos', VALID_PNG_1, 'legacy_local.png');
    expect(localUpload.status).toBe(201);
    const localPhoto = localUpload.body.data.photos[0];
    expect(localPhoto.storageProvider).toBe('LOCAL');

    try {
      const fetchLocal = await request(app)
        .get(localPhoto.url)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(fetchLocal.status).toBe(200);
      expect(Buffer.compare(fetchLocal.body, VALID_PNG_1)).toBe(0);
    } finally {
      await storageAdapter.delete(localPhoto.storageKey);
    }
  });

  it('4. Safely strips whitespace/quotes from Cloudinary env vars and exposes non-secret status on /api/health', async () => {
    expect(sanitizeEnvValue('  "kvfztk3d"  ')).toBe('kvfztk3d');
    expect(sanitizeEnvValue(" 'authenticated' ")).toBe('authenticated');

    const prevCloud = process.env.CLOUDINARY_CLOUD_NAME;
    const prevKey = process.env.CLOUDINARY_API_KEY;
    const prevSec = process.env.CLOUDINARY_API_SECRET;
    const prevDeliv = process.env.CLOUDINARY_DELIVERY_TYPE;
    const prevTestEnable = process.env.BFHL_ENABLE_CLOUDINARY_IN_TEST;

    try {
      process.env.BFHL_ENABLE_CLOUDINARY_IN_TEST = 'true';
      process.env.CLOUDINARY_CLOUD_NAME = ' "kvfztk3d" ';
      process.env.CLOUDINARY_API_KEY = ' "key_123456" ';
      process.env.CLOUDINARY_API_SECRET = " 'secret_abc_999' ";
      process.env.CLOUDINARY_DELIVERY_TYPE = ' "authenticated" ';

      const healthOk = await request(app).get('/api/health');
      expect(healthOk.status).toBe(200);
      expect(healthOk.body.cloudinary).toEqual({
        cloudinaryConfigured: true,
        cloudNameMatchesExpected: true,
        deliveryType: 'authenticated',
        deliveryStatus: 'AUTHENTICATED_SIGNED_DELIVERY',
      });
      const bodyStr = JSON.stringify(healthOk.body);
      expect(bodyStr).not.toContain('key_123456');
      expect(bodyStr).not.toContain('secret_abc_999');

      process.env.CLOUDINARY_CLOUD_NAME = 'wrong_cloud';
      const healthMismatch = await request(app).get('/api/health');
      expect(healthMismatch.status).toBe(200);
      expect(healthMismatch.body.cloudinary.cloudinaryConfigured).toBe(true);
      expect(healthMismatch.body.cloudinary.cloudNameMatchesExpected).toBe(false);
    } finally {
      process.env.CLOUDINARY_CLOUD_NAME = prevCloud;
      process.env.CLOUDINARY_API_KEY = prevKey;
      process.env.CLOUDINARY_API_SECRET = prevSec;
      process.env.CLOUDINARY_DELIVERY_TYPE = prevDeliv;
      process.env.BFHL_ENABLE_CLOUDINARY_IN_TEST = prevTestEnable;
    }
  });

  it('5. Distinguishes config missing (503), Cloudinary 401 (502), 404, and 502/network failures on photo retrieval', async () => {
    const planRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        workDate: '2026-12-27',
        activityId: millingId,
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 193500,
        toChainageM: 193600,
        plannedWidthM: 3.5,
        plannedQty: 350,
      });
    expect(planRes.status).toBe(201);
    const entryId = planRes.body.data.entry._id;
    const publicId = `bfhl/work-photos/proj/${entryId}/before/err_case_1`;
    const photoUrl = `/api/work-entries/${entryId}/photos/file/${encodeURIComponent(publicId)}`;

    await WorkPhoto.create({
      workEntryId: entryId,
      photoType: 'BEFORE',
      uploadStatus: 'UPLOADED',
      storageProvider: 'CLOUDINARY',
      storageKey: publicId,
      url: photoUrl,
      cloudinaryPublicId: publicId,
      cloudinaryDeliveryType: 'authenticated',
      cloudinaryFormat: 'jpg',
      cloudinaryVersion: 1,
      mimeType: 'image/jpeg',
      uploadedById: planRes.body.data.entry.teamLeadId,
    });

    const prevCloud = process.env.CLOUDINARY_CLOUD_NAME;
    const prevKey = process.env.CLOUDINARY_API_KEY;
    const prevSec = process.env.CLOUDINARY_API_SECRET;
    const prevTestEnable = process.env.BFHL_ENABLE_CLOUDINARY_IN_TEST;

    try {
      // 1) Missing credentials -> 503 CLOUDINARY_NOT_CONFIGURED
      process.env.BFHL_ENABLE_CLOUDINARY_IN_TEST = 'true';
      process.env.CLOUDINARY_CLOUD_NAME = '';
      process.env.CLOUDINARY_API_KEY = '';
      process.env.CLOUDINARY_API_SECRET = '';
      const unconfRes = await request(app)
        .get(photoUrl)
        .set('Authorization', `Bearer ${tl1Token}`);
      expect(unconfRes.status).toBe(503);
      expect(unconfRes.body.code).toBe('CLOUDINARY_NOT_CONFIGURED');

      // Configure valid dummy credentials for fetch mock checks
      process.env.CLOUDINARY_CLOUD_NAME = 'kvfztk3d';
      process.env.CLOUDINARY_API_KEY = 'dummy_key';
      process.env.CLOUDINARY_API_SECRET = 'dummy_secret';
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      // 2) Cloudinary upstream 401 -> 502 CLOUDINARY_UPSTREAM_AUTH_ERROR
      fetchSpy.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));
      const authErrRes = await request(app)
        .get(photoUrl)
        .set('Authorization', `Bearer ${tl1Token}`);
      expect(authErrRes.status).toBe(502);
      expect(authErrRes.body.code).toBe('CLOUDINARY_UPSTREAM_AUTH_ERROR');
      expect(JSON.stringify(authErrRes.body)).not.toContain('dummy_secret');

      // 3) Cloudinary upstream 404 -> 404 CLOUDINARY_ASSET_NOT_FOUND
      fetchSpy.mockResolvedValueOnce(new Response('Not Found', { status: 404 }));
      const notFoundRes = await request(app)
        .get(photoUrl)
        .set('Authorization', `Bearer ${tl1Token}`);
      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body.code).toBe('CLOUDINARY_ASSET_NOT_FOUND');

      // 4) Cloudinary upstream 500 -> 502 CLOUDINARY_UPSTREAM_ERROR
      fetchSpy.mockResolvedValueOnce(new Response('Bad Gateway', { status: 500 }));
      const upstreamErrRes = await request(app)
        .get(photoUrl)
        .set('Authorization', `Bearer ${tl1Token}`);
      expect(upstreamErrRes.status).toBe(502);
      expect(upstreamErrRes.body.code).toBe('CLOUDINARY_UPSTREAM_ERROR');

      // 5) Network exception -> 502 CLOUDINARY_NETWORK_ERROR
      fetchSpy.mockRejectedValueOnce(new Error('socket hang up'));
      const netErrRes = await request(app)
        .get(photoUrl)
        .set('Authorization', `Bearer ${tl1Token}`);
      expect(netErrRes.status).toBe(502);
      expect(netErrRes.body.code).toBe('CLOUDINARY_NETWORK_ERROR');
    } finally {
      vi.restoreAllMocks();
      process.env.CLOUDINARY_CLOUD_NAME = prevCloud;
      process.env.CLOUDINARY_API_KEY = prevKey;
      process.env.CLOUDINARY_API_SECRET = prevSec;
      process.env.BFHL_ENABLE_CLOUDINARY_IN_TEST = prevTestEnable;
    }
  });
});
