import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import path from 'path';
import fs from 'fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';
import { createApp } from '../src/app';
import { User, Activity, Project, Rfi, DailyWorkEntry } from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';
import {
  DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
  getCoordinatesAtChainage,
  loadBfhlAlignmentPoints,
} from '../src/utils/chainageGpsVerifier';
import { RapidOcrBridge } from '../src/services/rapidOcrBridge';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tl1Token: string;
let tl2Token: string;
let adminToken: string;
let projectObj: any;
let activities: any[];
let prevAlignmentEnv: string | undefined;

async function buildMultiPageRfiPdfBuffer(pageCount = 6): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  // Page 1: Real BFHL RFI details
  const p1 = doc.addPage([595, 842]);
  const linesP1 = [
    'BFHL HIGHWAY MAINTENANCE - NH-12 (Baharampore-Farakka)',
    'REQUEST FOR INSPECTION (RFI)',
    'RFI NO.: BFHL/NH12/RFI/101',
    'Submission Date: 24/12/2026',
    'Request for inspection of works of: Tack Coat for BC',
    'Description of Works: Application of Tack Coat on prepared surface',
    'Location/Chainage: 192+000 TO 192+800   Side: RHS',
    'Date of Inspection: 25/12/2026',
  ];
  linesP1.forEach((line, i) => {
    p1.drawText(line, {
      x: 45,
      y: 780 - i * 34,
      size: i < 2 ? 14 : 11,
      font: i < 2 ? fontBold : fontRegular,
      color: rgb(0.05, 0.05, 0.05),
    });
  });

  // Pages 2..N: Planted distractor lab / measurement sheets that MUST NEVER be extracted
  for (let p = 2; p <= pageCount; p++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`ATTACHMENT PAGE ${p} - LABORATORY / MEASUREMENT SHEET`, {
      x: 45,
      y: 780,
      size: 13,
      font: fontBold,
    });
    page.drawText(`RFI NO.: FAKE-PAGE${p}-RFI/999`, { x: 45, y: 740, size: 11, font: fontRegular });
    page.drawText('Submission Date: 01/01/2025', { x: 45, y: 710, size: 11, font: fontRegular });
    page.drawText('Request for inspection of works of: DBM PMB', {
      x: 45,
      y: 680,
      size: 11,
      font: fontRegular,
    });
    page.drawText('Location/Chainage: 250+000 TO 255+000 Side: LHS', {
      x: 45,
      y: 650,
      size: 11,
      font: fontRegular,
    });
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

function buildHandwrittenStyleRfiPngBuffer(): Buffer {
  const canvas = createCanvas(900, 620);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 900, 620);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('REQUEST FOR INSPECTION (RFI)', 230, 50);
  ctx.font = '20px sans-serif';
  ctx.fillText('RFI NO.: BFHL/IMG/RFI/202', 50, 120);
  ctx.fillText('Submission Date: 24/12/2026', 500, 120);
  ctx.fillText('Request for inspection of works of: Milling above 100 mm', 50, 190);
  ctx.fillText('Description of Works: Bituminous Milling work Ch 193+000 to 193+500', 50, 260);
  ctx.fillText('Location/Chainage: 193+000 TO 193+500', 50, 330);
  ctx.fillText('Side: LHS', 600, 330);
  ctx.fillText('Date of Inspection: 25/12/2026', 50, 400);
  return canvas.toBuffer('image/png');
}

describe('BFHL Team Lead RFI Upload, Page-1-Only Extraction, Audit & Daily Work Integration', () => {
  beforeAll(async () => {
    prevAlignmentEnv = process.env.BFHL_ALIGNMENT_FILE_PATH;
    process.env.NODE_ENV = 'test';
    process.env.BFHL_ALIGNMENT_FILE_PATH = path.resolve(
      __dirname,
      '../..',
      DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH
    );

    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri('bfhl_rfi_test');
    await mongoose.connect(uri);
    await ensureBfhlMasterData();

    app = createApp();

    const pwHash = await AuthService.hashPassword('TestRfiLead@2026');
    const tl1 = await User.create({
      fullName: 'RFI Lead One',
      username: 'rfi.lead1',
      email: 'rfi.lead1@example.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    const tl2 = await User.create({
      fullName: 'RFI Lead Two',
      username: 'rfi.lead2',
      email: 'rfi.lead2@example.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    const admin = await User.create({
      fullName: 'BFHL Admin',
      username: 'rfi.admin',
      email: 'rfi.admin@example.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    tl1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: tl1.username, password: 'TestRfiLead@2026' })
    ).body.data.token;
    tl2Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: tl2.username, password: 'TestRfiLead@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: admin.username, password: 'TestRfiLead@2026' })
    ).body.data.token;

    projectObj = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    activities = await Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean();
  });

  afterAll(async () => {
    await RapidOcrBridge.shutdown();
    if (prevAlignmentEnv === undefined) {
      delete process.env.BFHL_ALIGNMENT_FILE_PATH;
    } else {
      process.env.BFHL_ALIGNMENT_FILE_PATH = prevAlignmentEnv;
    }
    await mongoose.disconnect();
    await mongod.stop();
  });

  let createdRfiId = '';
  let tackCoatActivity: any;

  it('extracts ONLY Page 1 from a 6-page PDF and ignores all data on pages 2..6', async () => {
    const multiPdf = await buildMultiPageRfiPdfBuffer(6);

    const res = await request(app)
      .post('/api/rfis/extract')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, {
        filename: 'bfhl_6page_rfi_pack.pdf',
        contentType: 'application/pdf',
      });

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.success).toBe(true);

    const data = res.body.data;
    expect(data.totalPagesInDocument).toBe(6);
    expect(data.processedPagesCount).toBe(1);
    expect(data.page1OnlyEnforced).toBe(true);
    expect(data.rawTextPage1).not.toContain('FAKE-PAGE2-RFI/999');
    expect(data.rawTextPage1).not.toContain('250+000');

    expect(data.fields.rfiNumber).toBe('BFHL/NH12/RFI/101');
    expect(data.fields.submissionDate).toBe('2026-12-24');
    expect(data.fields.inspectionDate).toBe('2026-12-25');
    expect(data.fields.requestForInspection).toContain('Tack Coat');
    expect(data.fields.fromChainageM).toBe(192000);
    expect(data.fields.toChainageM).toBe(192800);
    expect(data.fields.side).toBe('RHS');
    expect(data.fields.boqSNo).toBe('14');
    expect(data.previewImageDataUrl).toMatch(/^data:image\/png;base64,/);

    tackCoatActivity = activities.find((a) => a._id.toString() === data.fields.activityId);
    expect(tackCoatActivity).toBeTruthy();
  }, 45000);

  it('extracts fields cleanly from single-page PNG/JPG RFI images via offline OCR', async () => {
    const pngBuffer = buildHandwrittenStyleRfiPngBuffer();

    const res = await request(app)
      .post('/api/rfis/extract')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', pngBuffer, {
        filename: 'scanned_rfi_page1.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.extractionMethod).toBe('IMAGE_OCR');
    expect(data.processedPagesCount).toBe(1);
    expect(data.totalPagesInDocument).toBe(1);
    expect(data.previewImageDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(data.fields.rfiNumber).toContain('BFHL');
    expect(data.fields.fromChainageM).toBe(193000);
    expect(data.fields.toChainageM).toBe(193500);
    expect(data.fields.side).toBe('LHS');
  }, 45000);

  it('extracts real handwritten & printed fields from the actual attached RFI JPEG sample', async () => {
    const sampleJpg = path.resolve(
      'C:/Users/hp/.gemini/antigravity/brain/f7951149-875f-47c4-99cb-64e4ba384196/.user_uploaded/media_1798090265311_111c1741.jpg'
    );
    expect(fs.existsSync(sampleJpg)).toBe(true);

    const res = await request(app)
      .post('/api/rfis/extract')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', fs.readFileSync(sampleJpg), {
        filename: 'handwritten_rfi.jpg',
        contentType: 'image/jpeg',
      });

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.processedPagesCount).toBe(1);
    expect(data.extractionMethod).toBe('IMAGE_OCR');
    expect(data.previewImageDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(data.overallConfidence).toBeGreaterThan(50);

    // Verify genuine OCR extraction against reference handwritten form values (without hardcoding!)
    expect(data.fields.rfiNumber.length).toBeGreaterThanOrEqual(4);
    expect(data.fields.submissionDate).toBe('2026-11-19');
    expect(data.fields.inspectionDate).toMatch(/^2026-(10|11)-20$/);
    expect(data.fields.requestForInspection.toLowerCase()).toContain('tack');
    expect(data.fields.descriptionOfWorks.length).toBeGreaterThan(10);
    expect(data.fields.fromChainageM).toBe(189910);
    expect(data.fields.toChainageM).toBe(190800);
    expect(data.fields.fromChainageText).toBe('189+910');
    expect(data.fields.toChainageText).toBe('190+800');
    expect(data.fields.side).toBe('RHS');
    expect(data.fields.boqSNo).toBe('14');
  }, 45000);

  it('saves reviewed/corrected RFI with full original 6-page PDF stored in GridFS and tracks user corrections', async () => {
    const multiPdf = await buildMultiPageRfiPdfBuffer(6);

    const ocrMeta = {
      extractionMethod: 'PDF_PAGE1_TEXT',
      processedPagesCount: 1,
      totalPagesInDocument: 6,
      page1OnlyEnforced: true,
      overallConfidence: 95,
      fieldConfidences: { rfiNumber: 100 },
      lowConfidenceFields: [],
      missingFields: [],
      rawTextPage1: 'RFI NO.: BFHL/NH12/RFI/101',
      extractedSnapshot: {
        rfiNumber: 'BFHL/NH12/RFI/101',
        submissionDate: '2026-12-24',
        requestForInspection: 'Tack Coat for BC',
        activityId: tackCoatActivity._id.toString(),
        descriptionOfWorks: 'Application of Tack Coat on prepared surface',
        fromChainageM: 192000,
        toChainageM: 192800,
        side: 'RHS',
      },
    };

    const createRes = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, {
        filename: 'bfhl_6page_rfi_pack.pdf',
        contentType: 'application/pdf',
      })
      .field('rfiNumber', 'BFHL/NH12/RFI/101')
      .field('submissionDate', '2026-12-24')
      .field('inspectionDate', '2026-12-25')
      .field('requestForInspection', 'Tack Coat for BC')
      .field('activityId', tackCoatActivity._id.toString())
      .field('descriptionOfWorks', 'Verified manually: Tack coat RS-1 before DBM')
      .field('fromChainageM', '192000')
      .field('toChainageM', '192800')
      .field('side', 'RHS')
      .field('ocrMetadata', JSON.stringify(ocrMeta));

    expect(createRes.status).toBe(201);
    const saved = createRes.body.data;
    createdRfiId = saved._id;

    expect(saved.status).toBe('SUBMITTED');
    expect(saved.originalDocument.pageCount).toBe(6);
    expect(saved.originalDocument.originalFileName).toBe('bfhl_6page_rfi_pack.pdf');
    expect(saved.descriptionOfWorks).toBe('Verified manually: Tack coat RS-1 before DBM');
    expect(saved.ocrMetadata.processedPagesCount).toBe(1);
    expect(saved.ocrMetadata.totalPagesInDocument).toBe(6);
    expect(saved.auditHistory).toHaveLength(1);
    expect(saved.auditHistory[0].action).toBe('CREATED');

    // Verify full 6-page PDF is preserved and streamable
    const docRes = await request(app)
      .get(`/api/rfis/${createdRfiId}/document`)
      .set('Authorization', `Bearer ${tl1Token}`);
    expect(docRes.status).toBe(200);
    expect(docRes.headers['content-type']).toContain('application/pdf');
    const loadedPdf = await PDFDocument.load(docRes.body);
    expect(loadedPdf.getPageCount()).toBe(6);

    // Verify Page-1 PNG preview streams properly
    const prevRes = await request(app)
      .get(`/api/rfis/${createdRfiId}/preview`)
      .set('Authorization', `Bearer ${tl1Token}`);
    expect(prevRes.status).toBe(200);
    expect(prevRes.headers['content-type']).toContain('image/png');
    expect(prevRes.body[0]).toBe(0x89);
    expect(prevRes.body[1]).toBe(0x50);
  }, 30000);

  it('prevents duplicate RFI numbers unless explicitly confirmed and isolates RFIs across Team Leads', async () => {
    const dupCheck = await request(app)
      .get('/api/rfis/check-duplicate?rfiNumber=bfhl/nh12/rfi/101')
      .set('Authorization', `Bearer ${tl1Token}`);
    expect(dupCheck.status).toBe(200);
    expect(dupCheck.body.data.isDuplicate).toBe(true);

    const multiPdf = await buildMultiPageRfiPdfBuffer(2);
    const dupReject = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, {
        filename: 'dup.pdf',
        contentType: 'application/pdf',
      })
      .field('rfiNumber', 'BFHL/NH12/RFI/101')
      .field('submissionDate', '2026-12-24')
      .field('requestForInspection', 'Tack Coat');

    expect(dupReject.status).toBe(409);
    expect(dupReject.body.code).toBe('DUPLICATE_RFI_NUMBER');

    // Another Team Lead cannot access or edit Team Lead 1's RFI
    const forbiddenGet = await request(app)
      .get(`/api/rfis/${createdRfiId}`)
      .set('Authorization', `Bearer ${tl2Token}`);
    expect(forbiddenGet.status).toBe(403);

    // Admin CAN view it for visibility
    const adminList = await request(app)
      .get('/api/rfis')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.rfis.some((r: any) => r._id === createdRfiId)).toBe(true);
  });

  it('enforces edit reason and appends immutable audit trail entries on edit', async () => {
    const noReasonRes = await request(app)
      .put(`/api/rfis/${createdRfiId}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        rfiNumber: 'BFHL/NH12/RFI/101',
        submissionDate: '2026-12-24',
        requestForInspection: 'Tack Coat Updated',
        editReason: '',
      });
    expect(noReasonRes.status).toBe(400);

    const editRes = await request(app)
      .put(`/api/rfis/${createdRfiId}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        rfiNumber: 'BFHL/NH12/RFI/101',
        submissionDate: '2026-12-24',
        requestForInspection: 'Tack Coat (RS-1) Full Width',
        toChainageM: 192900,
        editReason: 'Corrected chainage end from Page 1 scan',
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.toChainageM).toBe(192900);
    expect(editRes.body.data.auditHistory.some((a: any) => a.action === 'UPDATED')).toBe(true);
  });

  it('links multiple DailyWorkEntries to one RFI, preserves strict photo/GPS rules, and transitions status without auto-approving', async () => {
    // Load valid GPS coordinates on Ch. 192+400 from CSV alignment
    const alignmentPoints = loadBfhlAlignmentPoints(undefined, { allowDefaultCsvInTest: true })!;
    expect(alignmentPoints.length).toBeGreaterThan(100);
    const gpsOnRoad = getCoordinatesAtChainage(192400, alignmentPoints);
    expect(gpsOnRoad).toBeTruthy();

    // Work Entry 1 (F/L lane)
    const entry1Res = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        projectId: projectObj._id.toString(),
        rfiId: createdRfiId,
        workDate: '2026-12-24',
        activityId: tackCoatActivity._id.toString(),
        side: 'RHS',
        lane: 'F/L',
        plannedFromChainageM: 192000,
        plannedToChainageM: 192450,
        plannedWidthM: 3.5,
        plannedQty: 1575,
      });
    expect(entry1Res.status).toBe(201);
    const entry1 = entry1Res.body.data.entry;
    expect(entry1.rfiId).toBe(createdRfiId);
    expect(entry1.rfiNumber).toBe('BFHL/NH12/RFI/101');

    // Work Entry 2 (S/L lane on SAME RFI)
    const entry2Res = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        projectId: projectObj._id.toString(),
        rfiId: createdRfiId,
        workDate: '2026-12-24',
        activityId: tackCoatActivity._id.toString(),
        side: 'RHS',
        lane: 'S/L',
        plannedFromChainageM: 192450,
        plannedToChainageM: 192900,
        plannedWidthM: 3.5,
        plannedQty: 1575,
      });
    expect(entry2Res.status).toBe(201);

    const rfiLinked = await Rfi.findById(createdRfiId).lean();
    expect(rfiLinked?.status).toBe('LINKED_TO_WORK');
    expect(rfiLinked?.linkedWorkEntryIds).toHaveLength(2);

    // Completing Work Entry 1 without After Work photo MUST still fail strict validation!
    const failComplete = await request(app)
      .put(`/api/work-entries/${entry1._id}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: 192000,
        actualToChainageM: 192450,
        actualWidthM: 3.5,
        actualAchievedQty: 1575,
      });
    expect([400, 422]).toContain(failComplete.status);

    // Attach live camera BEFORE + AFTER photos within 100 m GPS for both entries
    const pngDummy = buildHandwrittenStyleRfiPngBuffer();
    for (const eid of [entry1._id, entry2Res.body.data.entry._id]) {
      for (const photoType of ['BEFORE', 'AFTER'] as const) {
        const up = await request(app)
          .post(`/api/work-entries/${eid}/photos`)
          .set('Authorization', `Bearer ${tl1Token}`)
          .field('photoType', photoType)
          .field('captureSource', 'LIVE_CAMERA')
          .field('evidenceCategory', 'Surface Cleaning')
          .field('capturedAt', new Date().toISOString())
          .field('latitude', String(gpsOnRoad!.lat))
          .field('longitude', String(gpsOnRoad!.lon))
          .field('accuracyM', '15')
          .attach('photos', pngDummy, {
            filename: `${photoType}.png`,
            contentType: 'image/png',
          });
        expect(up.status, JSON.stringify(up.body)).toBe(201);
      }

      const comp = await request(app)
        .put(`/api/work-entries/${eid}`)
        .set('Authorization', `Bearer ${tl1Token}`)
        .send({
          entryStage: 'COMPLETED',
          actualFromChainageM: eid === entry1._id ? 192000 : 192450,
          actualToChainageM: eid === entry1._id ? 192450 : 192900,
          actualWidthM: 3.5,
          actualAchievedQty: 1575,
        });
      expect(comp.status).toBe(200);
    }

    const rfiFinal = await Rfi.findById(createdRfiId).lean();
    expect(rfiFinal?.status).toBe('WORK_COMPLETED');
    // Must NEVER auto-approve RFIs
    expect((rfiFinal as any).status).not.toBe('APPROVED');
    expect(await DailyWorkEntry.countDocuments({ rfiId: createdRfiId, isDeleted: { $ne: true } })).toBe(2);
  }, 30000);

  it('links RFI uploaded directly against a Daily Progress Submission, allows larger RFI stretch coverage, blocks unconfirmed mismatches, preserves original work entry values, and leaves wbsCode null', async () => {
    const multiPdf = await buildMultiPageRfiPdfBuffer(2);

    // 1. Create standalone Daily Work Entry FIRST (LHS, Ch. 193+200 -> 193+600)
    const standaloneRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        projectId: projectObj._id.toString(),
        workDate: '2026-12-26',
        activityId: tackCoatActivity._id.toString(),
        side: 'LHS',
        lane: 'F/L',
        plannedFromChainageM: 193200,
        plannedToChainageM: 193600,
        plannedWidthM: 3.5,
        plannedQty: 1400,
      });
    expect(standaloneRes.status).toBe(201);
    const workEntry = standaloneRes.body.data.entry;

    // 2. Chainage Mismatch without confirmation -> 422
    const chMismatchRes = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, { filename: 'mismatch.pdf', contentType: 'application/pdf' })
      .field('rfiNumber', 'BFHL/ROW/RFI/01')
      .field('submissionDate', '2026-12-26')
      .field('requestForInspection', 'Tack coat work')
      .field('activityId', tackCoatActivity._id.toString())
      .field('fromChainageM', '195000')
      .field('toChainageM', '195500')
      .field('side', 'LHS')
      .field('linkedWorkEntryId', workEntry._id);
    expect(chMismatchRes.status).toBe(422);
    expect(chMismatchRes.body.code).toBe('RFI_COMPARISON_CONFIRMATION_REQUIRED');
    expect(chMismatchRes.body.comparisonSummary.status).toBe('RFI_CHAINAGE_MISMATCH');

    // 3. Side Mismatch without confirmation -> 422
    const sideMismatchRes = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, { filename: 'side_mismatch.pdf', contentType: 'application/pdf' })
      .field('rfiNumber', 'BFHL/ROW/RFI/01')
      .field('submissionDate', '2026-12-26')
      .field('requestForInspection', 'Tack coat work')
      .field('activityId', tackCoatActivity._id.toString())
      .field('fromChainageM', '193000')
      .field('toChainageM', '194000')
      .field('side', 'RHS')
      .field('linkedWorkEntryId', workEntry._id);
    expect(sideMismatchRes.status).toBe(422);
    expect(sideMismatchRes.body.comparisonSummary.status).toBe('RFI_SIDE_MISMATCH');

    // 4. Larger RFI stretch (193+000 -> 194+000) covers daily entry (193+200 -> 193+600) cleanly without mismatch!
    const validCoveredRes = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, { filename: 'covered.pdf', contentType: 'application/pdf' })
      .field('rfiNumber', 'BFHL/ROW/RFI/01')
      .field('submissionDate', '2026-12-26')
      .field('requestForInspection', 'Tack coat stretch')
      .field('activityId', tackCoatActivity._id.toString())
      .field('descriptionOfWorks', 'Full 1 km tack coat clearance')
      .field('fromChainageM', '193000')
      .field('toChainageM', '194000')
      .field('side', 'LHS')
      .field('linkedWorkEntryId', workEntry._id);
    expect(validCoveredRes.status, JSON.stringify(validCoveredRes.body)).toBe(201);

    const linkedRfi = validCoveredRes.body.data;
    expect(linkedRfi.linkedWorkEntryId).toBe(workEntry._id);
    expect(linkedRfi.comparisonSummary.status).toBe('RFI_DETAILS_MATCHED');
    expect(linkedRfi.comparisonSummary.chainageComparisonResult).toBe('COVERED_BY_RFI');
    expect(linkedRfi.wbsCode ?? null).toBeNull();

    // Verify original DailyWorkEntry chainage & side remain untouched while rfiSummary is populated
    const entriesListRes = await request(app)
      .get('/api/work-entries')
      .set('Authorization', `Bearer ${tl1Token}`);
    const refreshedEntry = entriesListRes.body.data.find((e: any) => e._id === workEntry._id);
    expect(refreshedEntry.fromChainageM).toBe(193200);
    expect(refreshedEntry.toChainageM).toBe(193600);
    expect(refreshedEntry.side).toBe('LHS');
    expect(refreshedEntry.rfiId).toBe(linkedRfi._id);
    expect(refreshedEntry.rfiSummary.comparisonStatus).toBe('RFI_DETAILS_MATCHED');
    expect(refreshedEntry.wbsCode ?? null).toBeNull();

    // 5. Prevent creating a second/duplicate RFI linked to the same submission
    const duplicateLinkRes = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, { filename: 'dup_link.pdf', contentType: 'application/pdf' })
      .field('rfiNumber', 'BFHL/ROW/RFI/02')
      .field('submissionDate', '2026-12-26')
      .field('requestForInspection', 'Tack coat')
      .field('activityId', tackCoatActivity._id.toString())
      .field('fromChainageM', '193200')
      .field('toChainageM', '193600')
      .field('side', 'LHS')
      .field('linkedWorkEntryId', workEntry._id);
    expect(duplicateLinkRes.status).toBe(409);
    expect(duplicateLinkRes.body.code).toBe('RFI_ALREADY_LINKED_TO_ENTRY');

    // 6. Editing linked RFI with confirmed mismatch updates single record cleanly & logs audit trail
    const editMismatchBlocked = await request(app)
      .put(`/api/rfis/${linkedRfi._id}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        side: 'RHS',
        editReason: 'Site engineer changed carriageway side note',
      });
    expect(editMismatchBlocked.status).toBe(422);

    const editMismatchConfirmed = await request(app)
      .put(`/api/rfis/${linkedRfi._id}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        side: 'RHS',
        editReason: 'Site engineer confirmed side variation note',
        confirmMismatch: true,
        mismatchConfirmationNote: 'Verified site side change with IE',
      });
    expect(editMismatchConfirmed.status).toBe(200);
    expect(editMismatchConfirmed.body.data.comparisonSummary.status).toBe('RFI_SIDE_MISMATCH');
    expect(editMismatchConfirmed.body.data.comparisonSummary.mismatchConfirmed).toBe(true);
    expect(await Rfi.countDocuments({ rfiNumberNormalized: 'BFHL/ROW/RFI/01', isDeleted: { $ne: true } })).toBe(1);
  }, 30000);

  it('deskews tilted RFI camera image cleanly and extracts RFI text accurately', async () => {
    // Rotate a generated handwritten-style PNG by 3.5 degrees to test deskew pipeline
    const basePng = buildHandwrittenStyleRfiPngBuffer();
    const { createCanvas, loadImage } = await import('@napi-rs/canvas');
    const img = await loadImage(basePng);
    const rotCanvas = createCanvas(940, 680);
    const ctx = rotCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 940, 680);
    ctx.translate(470, 340);
    ctx.rotate((3.5 * Math.PI) / 180);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    const tiltedPng = rotCanvas.toBuffer('image/png');

    const res = await request(app)
      .post('/api/rfis/extract')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', tiltedPng, { filename: 'tilted_rfi.png', contentType: 'image/png' });

    expect(res.status).toBe(200);
    expect(res.body.data.fields.rfiNumber).toContain('BFHL');
    expect(res.body.data.fields.fromChainageM).toBe(193000);
    expect(res.body.data.fields.toChainageM).toBe(193500);
    expect(res.body.data.fields.side).toBe('LHS');
  }, 45000);
});
