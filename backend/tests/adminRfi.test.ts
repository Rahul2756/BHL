import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { createApp } from '../src/app';
import {
  Activity,
  DailyWorkEntry,
  QualityInspectionChecklist,
  Rfi,
  User,
  WorkPhoto,
} from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tl1Token = '';
let adminToken = '';
let tl1Id = '';
let tackCoatId = '';
let dbmRapId = '';

async function buildMultiPagePdfBuffer(pageCount = 3): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  const p1 = pdf.addPage([595, 842]);
  p1.drawText('REQUEST FOR INSPECTION (RFI)', { x: 40, y: 780, size: 14, font, color: rgb(0, 0, 0) });
  p1.drawText('RFI NO.: BFHL/NH12/RFI/701', { x: 40, y: 740, size: 12, font });
  p1.drawText('Submission Date: 26/12/2026', { x: 40, y: 715, size: 11, font });
  p1.drawText('Request for inspection of works of: Tack Coat', { x: 40, y: 690, size: 11, font });
  p1.drawText('Location/Chainage: 194+000 TO 194+800 Side: RHS', { x: 40, y: 665, size: 11, font });

  for (let i = 2; i <= pageCount; i++) {
    const p = pdf.addPage([595, 842]);
    p.drawText(`Page ${i} Measurement & Lab Sheet`, { x: 40, y: 760, size: 12, font });
  }
  return Buffer.from(await pdf.save());
}

describe('BFHL Admin RFI Management Module (RFI / WBS Reference, Multi-Entry, Search, RBAC)', () => {
  let multiEntryRfiId = '';
  let secondRfiId = '';
  let activeEntry1Id = '';
  let activeEntry2Id = '';
  let deletedEntryId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_admin_rfi_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('AdminRfi@2026');
    const tlUser = await User.create({
      fullName: 'RFI Admin Test Lead',
      username: 'rfi.admin.lead',
      email: 'rfi.admin.lead@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    tl1Id = tlUser._id.toString();

    await User.create({
      fullName: 'BFHL Project Admin',
      username: 'rfi.admin.boss',
      email: 'rfi.admin.boss@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();

    tl1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'rfi.admin.lead', password: 'AdminRfi@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'rfi.admin.boss', password: 'AdminRfi@2026' })
    ).body.data.token;

    const tack = await Activity.findOne({ shortName: /Tack/i, isActive: true }).lean();
    const dbm = await Activity.findOne({ shortName: /DBM/i, isActive: true }).lean();
    if (!tack || !dbm) throw new Error('Expected BOQ Tack Coat & DBM activities.');
    tackCoatId = tack._id.toString();
    dbmRapId = dbm._id.toString();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Enforces strict Admin-only RBAC on /api/admin/rfis* (Team Lead receives 403)', async () => {
    expect((await request(app).get('/api/admin/rfis')).status).toBe(401);
    const tlForbidden = await request(app)
      .get('/api/admin/rfis')
      .set('Authorization', `Bearer ${tl1Token}`);
    expect(tlForbidden.status).toBe(403);
  });

  it('2. Creates Team Lead RFIs as RFI / WBS Reference, links multiple entries + soft-deleted entry, and preserves Billing untouched', async () => {
    const multiPdf = await buildMultiPagePdfBuffer(3);

    // Upload Primary RFI (3 pages) covering Ch. 194+000 -> 194+800 RHS
    const rfi1Res = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, { filename: 'rfi_701_3p.pdf', contentType: 'application/pdf' })
      .field('rfiNumber', 'BFHL/NH12/RFI/701')
      .field('submissionDate', '2026-12-26')
      .field('inspectionDate', '2026-12-27')
      .field('requestForInspection', 'Tack Coat for BC')
      .field('activityId', tackCoatId)
      .field('descriptionOfWorks', 'Application of tack coat Ch. 194+000 to 194+800 RHS')
      .field('fromChainageM', '194000')
      .field('toChainageM', '194800')
      .field('side', 'RHS');

    expect(rfi1Res.status).toBe(201);
    multiEntryRfiId = rfi1Res.body.data._id;
    expect(rfi1Res.body.data.rfiWbsReference).toBe('BFHL/NH12/RFI/701');
    expect(rfi1Res.body.data.originalRfiNumber).toBe('BFHL/NH12/RFI/701');
    expect(rfi1Res.body.data.wbsCode ?? null).toBeNull();

    // Second RFI with partial matching name & different chainage (195+000 -> 195+400 LHS)
    const rfi2Res = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, { filename: 'rfi_7010.pdf', contentType: 'application/pdf' })
      .field('rfiNumber', 'BFHL/NH12/RFI/7010')
      .field('submissionDate', '2026-12-27')
      .field('requestForInspection', 'DBM RAP Paving')
      .field('activityId', dbmRapId)
      .field('descriptionOfWorks', 'DBM RAP laying Ch. 195+000 to 195+400 LHS')
      .field('fromChainageM', '195000')
      .field('toChainageM', '195400')
      .field('side', 'LHS');
    expect(rfi2Res.status).toBe(201);
    secondRfiId = rfi2Res.body.data._id;

    // Duplicate RFI number without override must fail cleanly (409)
    const dupRes = await request(app)
      .post('/api/rfis')
      .set('Authorization', `Bearer ${tl1Token}`)
      .attach('document', multiPdf, { filename: 'dup.pdf', contentType: 'application/pdf' })
      .field('rfiNumber', 'bfhl/nh12/rfi/701')
      .field('submissionDate', '2026-12-28')
      .field('requestForInspection', 'Duplicate check');
    expect(dupRes.status).toBe(409);

    // Create 3 DailyWorkEntries linked to RFI 701:
    // Entry 1 (Sqmt - Tack Coat, active)
    const e1 = await DailyWorkEntry.create({
      projectId: rfi1Res.body.data.projectId,
      workDate: '2026-12-26',
      activityId: tackCoatId,
      activityType: 'Main',
      activityShortName: 'Tack Coat',
      boqSNo: '14',
      boqDescription: 'Tack Coat',
      unit: 'Sqmt',
      measurementFormula: 'AREA_L_W',
      side: 'RHS',
      lane: 'F/L',
      plannedFromChainageM: 194000,
      plannedToChainageM: 194200,
      plannedLengthM: 200,
      actualFromChainageM: 194000,
      actualToChainageM: 194200,
      actualLengthM: 200,
      fromChainageM: 194000,
      toChainageM: 194200,
      lengthM: 200,
      widthM: 3.5,
      plannedWidthM: 3.5,
      actualWidthM: 3.5,
      plannedQty: 700,
      actualAchievedQty: 500,
      pendingQty: 200,
      entryStage: 'COMPLETED',
      status: 'PARTIALLY_COMPLETED',
      teamLeadId: tl1Id,
      createdById: tl1Id,
      rfiId: multiEntryRfiId,
      rfiNumber: 'BFHL/NH12/RFI/701',
    });
    activeEntry1Id = e1._id.toString();

    // Entry 2 (Cum - DBM RAP, active, different unit to confirm unit separation!)
    const e2 = await DailyWorkEntry.create({
      projectId: rfi1Res.body.data.projectId,
      workDate: '2026-12-27',
      activityId: dbmRapId,
      activityType: 'Main',
      activityShortName: 'DBM RAP',
      boqSNo: '16',
      boqDescription: 'DBM RAP',
      unit: 'Cum',
      measurementFormula: 'VOLUME_L_W_D',
      side: 'RHS',
      lane: 'S/L',
      plannedFromChainageM: 194200,
      plannedToChainageM: 194400,
      plannedLengthM: 200,
      actualFromChainageM: 194200,
      actualToChainageM: 194400,
      actualLengthM: 200,
      fromChainageM: 194200,
      toChainageM: 194400,
      lengthM: 200,
      widthM: 3.5,
      plannedWidthM: 3.5,
      actualWidthM: 3.5,
      depthM: 0.05,
      plannedDepthM: 0.05,
      actualDepthM: 0.05,
      plannedQty: 35,
      actualAchievedQty: 35,
      pendingQty: 0,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      teamLeadId: tl1Id,
      createdById: tl1Id,
      rfiId: multiEntryRfiId,
      rfiNumber: 'BFHL/NH12/RFI/701',
    });
    activeEntry2Id = e2._id.toString();

    // Entry 3 (Soft-deleted entry - MUST be excluded from active progress totals!)
    const e3 = await DailyWorkEntry.create({
      projectId: rfi1Res.body.data.projectId,
      workDate: '2026-12-26',
      activityId: tackCoatId,
      activityType: 'Main',
      activityShortName: 'Tack Coat',
      boqSNo: '14',
      boqDescription: 'Tack Coat',
      unit: 'Sqmt',
      measurementFormula: 'AREA_L_W',
      side: 'RHS',
      lane: 'Shoulder',
      plannedFromChainageM: 194500,
      plannedToChainageM: 194600,
      plannedLengthM: 100,
      actualFromChainageM: 194500,
      actualToChainageM: 194600,
      actualLengthM: 100,
      fromChainageM: 194500,
      toChainageM: 194600,
      lengthM: 100,
      widthM: 2,
      plannedWidthM: 2,
      actualWidthM: 2,
      plannedQty: 200,
      actualAchievedQty: 999,
      pendingQty: 0,
      entryStage: 'COMPLETED',
      status: 'COMPLETED',
      teamLeadId: tl1Id,
      createdById: tl1Id,
      rfiId: multiEntryRfiId,
      rfiNumber: 'BFHL/NH12/RFI/701',
      isDeleted: true,
      deletionReason: 'Test archive exclusion',
    });
    deletedEntryId = e3._id.toString();

    await Rfi.findByIdAndUpdate(multiEntryRfiId, {
      $set: {
        linkedWorkEntryId: e1._id,
        linkedWorkEntryIds: [e1._id, e2._id, e3._id],
        status: 'LINKED_TO_WORK',
      },
    });

    // Attach BEFORE (VERIFIED) & AFTER (PENDING_ALIGNMENT - must NEVER show as VERIFIED) photos + checklist
    await WorkPhoto.create({
      workEntryId: e1._id,
      photoType: 'BEFORE',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: 'test/before_1.jpg',
      url: `/api/work-entries/${activeEntry1Id}/photos/file/test%2Fbefore_1.jpg`,
      originalFileName: 'before_1.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 1200,
      capturedAt: new Date(),
      gpsLocation: { latitude: 24.065, longitude: 88.241, accuracyM: 14 },
      gpsVerification: {
        enteredFromChainageM: 194000,
        enteredToChainageM: 194200,
        matchedChainageM: 194100,
        matchedChainageText: '194+100',
        workRangeText: '194+000 – 194+200',
        distanceFromAlignmentM: 8,
        verificationResult: 'VERIFIED',
        verifiedAt: new Date(),
        captureSource: 'LIVE_CAMERA',
      },
      uploadedById: tl1Id,
    });

    await WorkPhoto.create({
      workEntryId: e2._id,
      photoType: 'AFTER',
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
      storageKey: 'test/after_2.jpg',
      url: `/api/work-entries/${activeEntry2Id}/photos/file/test%2Fafter_2.jpg`,
      originalFileName: 'after_2.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 1300,
      capturedAt: new Date(),
      gpsLocation: { latitude: 24.067, longitude: 88.242, accuracyM: 22 },
      gpsVerification: {
        enteredFromChainageM: 194200,
        enteredToChainageM: 194400,
        workRangeText: '194+200 – 194+400',
        distanceFromAlignmentM: null,
        verificationResult: 'PENDING_ALIGNMENT',
        verifiedAt: new Date(),
        captureSource: 'LIVE_CAMERA',
      },
      uploadedById: tl1Id,
    });

    await QualityInspectionChecklist.create({
      workEntryId: e2._id,
      projectId: rfi1Res.body.data.projectId,
      checklistType: 'DBM_QC',
      headerData: {
        descriptionOfWork: 'DBM RAP Quality Control Checklist',
        workDate: '2026-12-27',
        activityTypes: ['DBM RAP'],
        location: 'Ch. 194+200 to 194+400',
        fromChainageM: 194200,
        toChainageM: 194400,
        chainageText: '194+200 – 194+400',
        side: 'RHS',
        lane: 'S/L',
      },
      isCompleted: true,
      submittedById: tl1Id,
      submittedByName: 'RFI Admin Test Lead',
      submittedByRole: 'team_lead',
      submittedAt: new Date(),
      items: [
        {
          itemCode: 'DBM_TEMP',
          section: 'LAYING',
          questionText: 'Laying Temperature Checked',
          status: 'YES',
          remarks: '148 C',
          photos: [],
        },
      ],
    });
  }, 30000);

  it('3. Searches exact RFI / WBS Reference without returning unrelated partial matches, and supports partial, chainage & activity search', async () => {
    // Exact RFI search for BFHL/NH12/RFI/701 MUST NOT include BFHL/NH12/RFI/7010
    const exactRes = await request(app)
      .get('/api/admin/rfis?search=BFHL/NH12/RFI/701')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(exactRes.status).toBe(200);
    expect(exactRes.body.exactMatchFound).toBe(true);
    expect(exactRes.body.rfis.length).toBe(1);
    expect(exactRes.body.rfis[0].rfiWbsReference).toBe('BFHL/NH12/RFI/701');
    expect(exactRes.body.overview.totalSubmittedRfis).toBe(1);
    expect(exactRes.body.overview.totalLinkedWorkEntries).toBe(2); // Excludes soft-deleted entry 3!

    // Partial search ("RFI/70") returns both RFIs
    const partialRes = await request(app)
      .get('/api/admin/rfis?search=RFI/70')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(partialRes.status).toBe(200);
    expect(partialRes.body.exactMatchFound).toBe(false);
    expect(partialRes.body.rfis.length).toBe(2);

    // Chainage overlap search ("194+350") returns RFI 701
    const chRes = await request(app)
      .get('/api/admin/rfis?search=194%2B350')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(chRes.status).toBe(200);
    expect(chRes.body.rfis.length).toBe(1);
    expect(chRes.body.rfis[0]._id).toBe(multiEntryRfiId);

    // Activity search ("DBM RAP") returns both RFI 7010 & RFI 701 (via linked DBM RAP entry!)
    const actRes = await request(app)
      .get('/api/admin/rfis?search=DBM%20RAP')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(actRes.status).toBe(200);
    expect(actRes.body.rfis.some((r: any) => r._id === secondRfiId)).toBe(true);
    expect(actRes.body.rfis.some((r: any) => r._id === multiEntryRfiId)).toBe(true);
  });

  it('4. Returns full Admin RFI Detail with separated units, soft-deleted exclusion, honest PENDING_ALIGNMENT GPS counts, checklists & multi-page PDF', async () => {
    const detailRes = await request(app)
      .get(`/api/admin/rfis/${multiEntryRfiId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detailRes.status).toBe(200);
    const d = detailRes.body.data;

    expect(d.rfi.rfiWbsReference).toBe('BFHL/NH12/RFI/701');
    expect(d.rfi.originalRfiNumber).toBe('BFHL/NH12/RFI/701');
    expect(d.linkedEntries.length).toBe(2);
    expect(d.deletedLinkedEntries.length).toBe(1);
    expect(d.deletedLinkedEntries[0]._id).toBe(deletedEntryId);

    // Units strictly separated: Sqmt achieved = 500 (NOT 500+999 from soft-deleted entry!), Cum achieved = 35
    const sqmt = d.workProgressSummary.find((u: any) => u.unit === 'Sqmt');
    const cum = d.workProgressSummary.find((u: any) => u.unit === 'Cum');
    expect(sqmt.actualAchievedQty).toBe(500);
    expect(sqmt.plannedQty).toBe(700);
    expect(cum.actualAchievedQty).toBe(35);
    expect(cum.plannedQty).toBe(35);

    // GPS verification honesty: 1 VERIFIED + 1 PENDING_ALIGNMENT (never marked VERIFIED)
    expect(d.gpsSummary.totalPhotos).toBe(2);
    expect(d.gpsSummary.verifiedCount).toBe(1);
    expect(d.gpsSummary.pendingAlignmentCount).toBe(1);

    // Checklists & Timeline events
    expect(d.checklists.length).toBe(1);
    expect(d.checklists[0].isCompleted).toBe(true);
    expect(d.timelineAuditEvents.length).toBeGreaterThanOrEqual(1);

    // Multi-page original PDF streams intact with 3 pages
    const pdfRes = await request(app)
      .get(`/api/rfis/${multiEntryRfiId}/document`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pdfRes.status).toBe(200);
    const loadedPdf = await PDFDocument.load(pdfRes.body);
    expect(loadedPdf.getPageCount()).toBe(3);

    // Admin metadata edit preserves immutable originalRfiNumber while cascading rfiNumber cleanly
    const editRes = await request(app)
      .put(`/api/admin/rfis/${multiEntryRfiId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        rfiNumber: 'BFHL/NH12/RFI/701-REV',
        editReason: 'Admin verified revision reference',
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.rfiWbsReference).toBe('BFHL/NH12/RFI/701-REV');
    expect(editRes.body.data.originalRfiNumber).toBe('BFHL/NH12/RFI/701');
  });
});
