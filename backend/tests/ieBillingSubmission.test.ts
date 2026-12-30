import fs from 'fs/promises';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app';
import { config } from '../src/config/env';
import {
  Activity,
  DailyWorkEntry,
  IESubmission,
  IESubmissionDocument,
  IEResponseHistory,
  Project,
  User,
  WorkBillingRecord,
} from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tlToken = '';
let adminToken = '';
let projectId = '';
let millingId = '';
let dbmId = '';
let tackId = '';
let subgradeId = '';

let millingEntry1Id = '';
let millingEntry2Id = '';
let dbmEntryId = '';
let tackEntryOverrunId = '';
let unratedEntryId = '';
let plannedOnlyEntryId = '';

let bill1SubmissionId = '';
let bill1StatementId = '';
let bill1DocId = '';
let bill2StatementId = '';
let draftStatementId = '';
const createdStorageKeys: string[] = [];

const MINIMAL_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 4\n0000000000 65535 f \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n140\n%%EOF\n',
  'utf-8'
);

// Minimal 1x1 valid PNG bytes
const MINIMAL_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe('BFHL IE Billing Submission & Statement Workflow Suite', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_ie_billing_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('IeBill@2026');
    const tl = await User.create({
      fullName: 'IE Billing Lead',
      username: 'ie.tl1',
      email: 'ie.tl1@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });
    await User.create({
      fullName: 'IE Billing Admin',
      username: 'ie.admin',
      email: 'ie.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    app = createApp();
    tlToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'ie.tl1', password: 'IeBill@2026' })
    ).body.data.token;
    adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'ie.admin', password: 'IeBill@2026' })
    ).body.data.token;

    const project = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    const millingAct = await Activity.findOne({ code: 'MILLING_1' }).lean();
    const dbmAct = await Activity.findOne({ code: 'DBM' }).lean();
    const tackAct = await Activity.findOne({ code: 'MILLING_2' }).lean();
    const subAct = await Activity.findOne({ shortName: 'Construction of Subgrade and Earthen Shoulders' }).lean();

    if (!project || !millingAct || !dbmAct || !tackAct || !subAct) {
      throw new Error('Required BFHL master data missing for test.');
    }

    projectId = project._id.toString();
    millingId = millingAct._id.toString();
    dbmId = dbmAct._id.toString();
    tackId = tackAct._id.toString();
    subgradeId = subAct._id.toString();

    // Configure rates for Milling1 (80), DBM (15000), Milling2 (25); leave subgrade unrated
    await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ activityId: millingId, unit: millingAct.unit, rateInr: 80, effectiveFromDate: '2026-12-01' });

    await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ activityId: dbmId, unit: dbmAct.unit, rateInr: 15000, effectiveFromDate: '2026-12-01' });

    await request(app)
      .post('/api/admin/billing/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ activityId: tackId, unit: tackAct.unit, rateInr: 25, effectiveFromDate: '2026-12-01' });

    const baseFields = (act: typeof millingAct) => ({
      projectId,
      teamLeadId: tl._id,
      createdById: tl._id,
      activityId: act._id,
      boqSNo: act.boqSNo,
      activityShortName: act.shortName,
      activityType: act.activityType,
      boqDescription: act.boqDescription,
      measurementFormula: act.measurementFormula,
      unit: act.unit,
    });

    // Create 4 COMPLETED work entries + 1 PLANNED-only entry
    const e1 = await DailyWorkEntry.create({
      ...baseFields(millingAct),
      workDate: '2026-12-05',
      side: 'LHS',
      lane: 'F/L',
      plannedFromChainageM: 192000,
      plannedToChainageM: 192500,
      plannedLengthM: 500,
      plannedWidthM: 3.5,
      plannedQty: 1750,
      actualFromChainageM: 192000,
      actualToChainageM: 192500,
      actualLengthM: 500,
      actualWidthM: 3.5,
      actualAchievedQty: 500,
      pendingQty: 1250,
      status: 'PARTIALLY_COMPLETED',
      morningSubmittedAt: new Date(),
      eveningSubmittedAt: new Date(),
    });
    millingEntry1Id = e1._id.toString();

    const e2 = await DailyWorkEntry.create({
      ...baseFields(millingAct),
      workDate: '2026-12-06',
      side: 'RHS',
      lane: 'S/L',
      plannedFromChainageM: 192500,
      plannedToChainageM: 193000,
      plannedLengthM: 500,
      plannedWidthM: 3.5,
      plannedQty: 1750,
      actualFromChainageM: 192500,
      actualToChainageM: 193000,
      actualLengthM: 500,
      actualWidthM: 3.5,
      actualAchievedQty: 300,
      pendingQty: 1450,
      status: 'COMPLETED',
      morningSubmittedAt: new Date(),
      eveningSubmittedAt: new Date(),
    });
    millingEntry2Id = e2._id.toString();

    const e3 = await DailyWorkEntry.create({
      ...baseFields(dbmAct),
      workDate: '2026-12-06',
      side: 'LHS',
      lane: 'F/L',
      plannedFromChainageM: 193000,
      plannedToChainageM: 193200,
      plannedLengthM: 200,
      plannedWidthM: 3.5,
      plannedDepthM: 0.05,
      plannedQty: 35,
      actualFromChainageM: 193000,
      actualToChainageM: 193100,
      actualLengthM: 100,
      actualWidthM: 3.5,
      actualDepthM: 0.05,
      actualAchievedQty: 10,
      pendingQty: 25,
      status: 'COMPLETED',
      morningSubmittedAt: new Date(),
      eveningSubmittedAt: new Date(),
    });
    dbmEntryId = e3._id.toString();

    const e4 = await DailyWorkEntry.create({
      ...baseFields(tackAct),
      workDate: '2026-12-07',
      side: 'LHS',
      lane: 'S/L',
      plannedFromChainageM: 193100,
      plannedToChainageM: 194100,
      plannedLengthM: 1000,
      plannedWidthM: 3.5,
      plannedQty: tackAct.boqTargetQty + 100,
      actualFromChainageM: 193100,
      actualToChainageM: 194100,
      actualLengthM: 1000,
      actualWidthM: 3.5,
      actualAchievedQty: tackAct.boqTargetQty + 50,
      pendingQty: 0,
      status: 'COMPLETED',
      morningSubmittedAt: new Date(),
      eveningSubmittedAt: new Date(),
    });
    tackEntryOverrunId = e4._id.toString();

    const eUnrated = await DailyWorkEntry.create({
      ...baseFields(subAct),
      workDate: '2026-12-07',
      side: 'LHS',
      lane: 'S/L',
      plannedFromChainageM: 194100,
      plannedToChainageM: 194200,
      plannedLengthM: 100,
      plannedWidthM: 3.5,
      plannedDepthM: 0.5,
      plannedQty: 175,
      actualFromChainageM: 194100,
      actualToChainageM: 194200,
      actualLengthM: 100,
      actualWidthM: 3.5,
      actualDepthM: 0.5,
      actualAchievedQty: 100,
      pendingQty: 75,
      status: 'COMPLETED',
      morningSubmittedAt: new Date(),
      eveningSubmittedAt: new Date(),
    });
    unratedEntryId = eUnrated._id.toString();

    const ePlanned = await DailyWorkEntry.create({
      ...baseFields(millingAct),
      workDate: '2026-12-08',
      side: 'RHS',
      lane: 'F/L',
      plannedFromChainageM: 195000,
      plannedToChainageM: 195200,
      plannedLengthM: 200,
      plannedWidthM: 3.5,
      plannedQty: 700,
      actualAchievedQty: 0,
      pendingQty: 700,
      status: 'PLANNED',
      morningSubmittedAt: new Date(),
    });
    plannedOnlyEntryId = ePlanned._id.toString();
  });

  afterAll(async () => {
    for (const key of createdStorageKeys) {
      const target = path.resolve(config.ieDocumentsDir, key);
      await fs.unlink(target).catch(() => undefined);
    }
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('1. Enforces Admin RBAC on IE billing routes and documents', async () => {
    const r1 = await request(app)
      .get('/api/admin/billing/ie-submissions')
      .set('Authorization', `Bearer ${tlToken}`);
    expect(r1.status).toBe(403);

    const r2 = await request(app)
      .post('/api/admin/billing/statements/preview-selection')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ workEntryIds: [millingEntry1Id] });
    expect(r2.status).toBe(403);
  });

  it('2. Register returns allFilteredEligibleIds, IE fields, and detailed entry payload (with width/depth)', async () => {
    const reg = await request(app)
      .get('/api/admin/billing/register?limit=2')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reg.status).toBe(200);
    // millingEntry1, millingEntry2, dbmEntry, tackEntryOverrun are eligible (unrated + planned are excluded)
    expect(reg.body.data.summary.eligibleCount).toBe(4);
    expect(reg.body.data.allFilteredEligibleIds).toHaveLength(4);
    expect(reg.body.data.allFilteredEligibleIds).not.toContain(unratedEntryId);
    expect(reg.body.data.allFilteredEligibleIds).not.toContain(plannedOnlyEntryId);

    const detail = await request(app)
      .get(`/api/admin/billing/register/${dbmEntryId}/detail`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.entry.actualDepthM).toBe(0.05);
    expect(detail.body.data.billingRecord.calculatedAmountInr).toBe(150000);
    expect(detail.body.data.billingRecord.ieStatus).toBe('NOT_SUBMITTED');
  });

  it('3. Selection preview detects unrated/planned exceptions and computes unit-separated totals', async () => {
    const preview = await request(app)
      .post('/api/admin/billing/statements/preview-selection')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ workEntryIds: [millingEntry1Id, dbmEntryId, unratedEntryId, plannedOnlyEntryId] });

    expect(preview.status).toBe(200);
    expect(preview.body.data.eligible).toHaveLength(2);
    expect(preview.body.data.exceptions).toHaveLength(2);
    expect(preview.body.data.totalAmountInr).toBe(500 * 80 + 10 * 15000); // 40,000 + 150,000 = 190,000
    expect(preview.body.data.unitTotals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ unit: 'Sqmt', quantity: 500, amountInr: 40000 }),
        expect.objectContaining({ unit: 'Cum', quantity: 10, amountInr: 150000 }),
      ])
    );
  });

  it('4. Draft statement supports line removal, BOQ remarks editing, and stays excluded from Upto Previous Bill', async () => {
    const draftRes = await request(app)
      .post('/api/admin/billing/statements/draft')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Temporary Draft Bill',
        workEntryIds: [millingEntry2Id, dbmEntryId],
      });
    expect(draftRes.status).toBe(201);
    draftStatementId = draftRes.body.data._id;

    // Remove dbmEntryId from draft so millingEntry2Id stays in Draft only
    const removedRes = await request(app)
      .patch(`/api/admin/billing/statements/${draftStatementId}/remove-entry`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ workEntryId: dbmEntryId });
    expect(removedRes.status).toBe(200);
    expect(removedRes.body.data.statement.lineItems).toHaveLength(1);
    expect(removedRes.body.data.statement.totalAmountInr).toBe(300 * 80);

    // Save BOQ remarks on Draft
    const remarksRes = await request(app)
      .patch(`/api/admin/billing/statements/${draftStatementId}/boq-remarks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ boqRemarksByActivity: { [millingId]: 'Initial Milling stretch verified' } });
    expect(remarksRes.status).toBe(200);
    const millingRow = remarksRes.body.data.detailedBoq.rows.find((r: any) => r.activityId === millingId);
    expect(millingRow.remarks).toBe('Initial Milling stretch verified');
  });

  it('5. Rejects IE submission without confirmation or with spoofed executable magic bytes', async () => {
    // Missing confirmation
    const noConfirm = await request(app)
      .post('/api/admin/billing/ie-submissions')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('workEntryIds', JSON.stringify([millingEntry1Id]))
      .field('confirmedByAdmin', 'false')
      .attach('document', MINIMAL_PDF_BUFFER, { filename: 'bill1.pdf', contentType: 'application/pdf' });
    expect(noConfirm.status).toBe(400);

    // Spoofed MZ header claiming application/pdf
    const fakePdf = await request(app)
      .post('/api/admin/billing/ie-submissions')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('workEntryIds', JSON.stringify([millingEntry1Id, dbmEntryId]))
      .field('confirmedByAdmin', 'true')
      .attach('document', Buffer.from('MZ\x90\x00FakeExecutablePayload'), {
        filename: 'evil.pdf',
        contentType: 'application/pdf',
      });
    expect(fakePdf.status).toBe(400);
    expect(fakePdf.body.error).toMatch(/magic-byte|invalid|corrupt/i);
  });

  it('6. Bulk IE submission stores 1 PDF, links all selected entries, never auto-approves, and tracks Upto Previous = 0 for Bill 1', async () => {
    const subRes = await request(app)
      .post('/api/admin/billing/ie-submissions')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('workEntryIds', JSON.stringify([millingEntry1Id, dbmEntryId]))
      .field('title', 'IPC-01 Baharampore Milling & DBM')
      .field('submissionNotes', 'Submitted consolidated IPC-01 with chainage annexures.')
      .field('confirmedByAdmin', 'true')
      .attach('document', MINIMAL_PDF_BUFFER, {
        filename: 'IPC_01_BFHL.pdf',
        contentType: 'application/pdf',
      });

    expect(subRes.status).toBe(201);
    const { submission, document, statement } = subRes.body.data;
    bill1SubmissionId = submission._id;
    bill1StatementId = statement._id;
    bill1DocId = document._id;
    createdStorageKeys.push(document.storageKey);

    expect(submission.ieStatus).toBe('SUBMITTED_TO_IE'); // never auto-APPROVED
    expect(submission.totalEntries).toBe(2);
    expect(submission.totalAmountInr).toBe(190000);
    expect(statement.status).toBe('FINALIZED');

    // Verify only 1 physical document & both WorkBillingRecords point to it
    const records = await WorkBillingRecord.find({
      workEntryId: { $in: [millingEntry1Id, dbmEntryId] },
    }).lean();
    expect(records).toHaveLength(2);
    for (const r of records) {
      expect(r.ieStatus).toBe('SUBMITTED_TO_IE');
      expect(r.sharedDocumentId?.toString()).toBe(bill1DocId);
      expect(r.submissionReferenceNo).toBe(submission.submissionReferenceNo);
    }

    // Overview count must reflect Submitted Bills (1), Approved Amount = 0
    const ov = await request(app)
      .get('/api/admin/billing/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ov.status).toBe(200);
    expect(ov.body.data.kpis.submittedBillsCount).toBe(1);
    expect(ov.body.data.kpis.totalSubmittedAmountInr).toBe(190000);
    expect(ov.body.data.kpis.totalApprovedAmountInr).toBe(0);

    // Download uploaded PDF via authenticated endpoint
    const dl = await request(app)
      .get(`/api/admin/billing/ie-documents/${bill1DocId}/file`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dl.status).toBe(200);
    expect(dl.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(dl.body).toString('utf-8')).toContain('%PDF-1.4');

    // Prevents duplicate submission of already submitted entry
    const dupRes = await request(app)
      .post('/api/admin/billing/ie-submissions')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('workEntryIds', JSON.stringify([millingEntry1Id]))
      .field('confirmedByAdmin', 'true')
      .attach('document', MINIMAL_PDF_BUFFER, { filename: 'dup.pdf', contentType: 'application/pdf' });
    expect(dupRes.status).toBe(400);
  });

  it('7. Detailed BOQ math on Bill 2: excludes DRAFT (millingEntry2Id), includes FINALIZED Bill 1, and flags BOQ overrun', async () => {
    // Release millingEntry2Id from draft first? No — keep draftStatementId AS DRAFT to prove draft is NOT counted in Upto Previous!
    // Create Bill 2 with tackEntryOverrunId (Tack Coat BOQ overrun!) and verify Previous vs Current vs Cumulative
    const bill2Draft = await request(app)
      .post('/api/admin/billing/statements/draft')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'IPC-02 Tack Coat Bill',
        workEntryIds: [tackEntryOverrunId],
      });
    expect(bill2Draft.status).toBe(201);
    bill2StatementId = bill2Draft.body.data._id;

    const stmtRes = await request(app)
      .get(`/api/admin/billing/statements/${bill2StatementId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(stmtRes.status).toBe(200);

    const { rows } = stmtRes.body.data.detailedBoq;
    const millingRow = rows.find((r: any) => r.activityId === millingId);
    const dbmRow = rows.find((r: any) => r.activityId === dbmId);
    const tackRow = rows.find((r: any) => r.activityId === tackId);

    // Bill 1 had 500 Sqmt Milling & 10 Cum DBM; Draft had 300 Sqmt Milling (MUST NOT be in Previous!)
    expect(millingRow.uptoPrevQty).toBe(500);
    expect(millingRow.thisBillQty).toBe(0);
    expect(millingRow.uptoDateQty).toBe(500);
    expect(millingRow.uptoPrevAmountInr).toBe(40000);

    expect(dbmRow.uptoPrevQty).toBe(10);
    expect(dbmRow.uptoPrevAmountInr).toBe(150000);

    // Tack coat exceeds BOQ target by 50
    expect(tackRow.thisBillQty).toBe(tackRow.boqTargetQty + 50);
    expect(tackRow.exceedsBoqTarget).toBe(true);
    expect(tackRow.excessQty).toBe(50);

    // Submit Bill 2 using PNG image (existing statementId mode)
    const bill2Submit = await request(app)
      .post('/api/admin/billing/ie-submissions')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('statementId', bill2StatementId)
      .field('submissionNotes', 'Consolidated scanned bill page 1')
      .field('confirmedByAdmin', 'true')
      .attach('document', MINIMAL_PNG_BUFFER, { filename: 'IPC_02_scan.png', contentType: 'image/png' });
    expect(bill2Submit.status).toBe(201);
    createdStorageKeys.push(bill2Submit.body.data.document.storageKey);
  });

  it('8. Tracks full IE response lifecycle: SUBMITTED -> ACKNOWLEDGED -> QUERIED -> RESUBMITTED -> APPROVED without overwriting docs', async () => {
    // 1) Acknowledge
    const ack = await request(app)
      .patch(`/api/admin/billing/ie-submissions/${bill1SubmissionId}/response`)
      .set('Authorization', `Bearer ${adminToken}`)
      .field('nextStatus', 'ACKNOWLEDGED_BY_IE')
      .field('ieResponseDate', '2026-12-09')
      .field('ieReferenceNo', 'IE-NH12-ACK-101')
      .field('remarks', 'Received at IE camp office');
    expect(ack.status).toBe(200);
    expect(ack.body.data.submission.ieStatus).toBe('ACKNOWLEDGED_BY_IE');

    // 2) Queried without remarks must fail
    const badQuery = await request(app)
      .patch(`/api/admin/billing/ie-submissions/${bill1SubmissionId}/response`)
      .set('Authorization', `Bearer ${adminToken}`)
      .field('nextStatus', 'QUERIED')
      .field('remarks', 'ok');
    expect(badQuery.status).toBe(400);

    // 3) Valid Queried + IE observation letter PDF
    const queried = await request(app)
      .patch(`/api/admin/billing/ie-submissions/${bill1SubmissionId}/response`)
      .set('Authorization', `Bearer ${adminToken}`)
      .field('nextStatus', 'QUERIED')
      .field('ieResponseDate', '2026-12-10')
      .field('ieReferenceNo', 'IE-QRY-09')
      .field('remarks', 'Attach density test sheet for Ch 193+000 DBM')
      .attach('document', MINIMAL_PDF_BUFFER, { filename: 'IE_Query_Letter.pdf', contentType: 'application/pdf' });
    expect(queried.status).toBe(200);
    const qDocId = queried.body.data.submission.attachedDocumentIds.slice(-1)[0];
    const qDoc = await IESubmissionDocument.findById(qDocId).lean();
    if (qDoc) createdStorageKeys.push(qDoc.storageKey);

    // 4) Resubmitted with revised package (does not overwrite earlier docs!)
    const resub = await request(app)
      .patch(`/api/admin/billing/ie-submissions/${bill1SubmissionId}/response`)
      .set('Authorization', `Bearer ${adminToken}`)
      .field('nextStatus', 'RESUBMITTED')
      .field('ieResponseDate', '2026-12-11')
      .field('ieReferenceNo', 'BFHL-RESUB-01')
      .field('remarks', 'Attached lab compaction report and resubmitted')
      .attach('document', MINIMAL_PDF_BUFFER, { filename: 'IPC_01_Revised.pdf', contentType: 'application/pdf' });
    expect(resub.status).toBe(200);
    expect(resub.body.data.submission.resubmissionCount).toBe(1);
    expect(resub.body.data.submission.attachedDocumentIds).toHaveLength(3);
    const rDocId = resub.body.data.submission.attachedDocumentIds.slice(-1)[0];
    const rDoc = await IESubmissionDocument.findById(rDocId).lean();
    if (rDoc) createdStorageKeys.push(rDoc.storageKey);

    // 5) Approved
    const appRes = await request(app)
      .patch(`/api/admin/billing/ie-submissions/${bill1SubmissionId}/response`)
      .set('Authorization', `Bearer ${adminToken}`)
      .field('nextStatus', 'APPROVED')
      .field('ieResponseDate', '2026-12-12')
      .field('ieReferenceNo', 'IE-CERT-01')
      .field('remarks', 'Recommended for payment by IE');
    expect(appRes.status).toBe(200);
    expect(appRes.body.data.submission.ieStatus).toBe('APPROVED');

    // History retains all 5 events and 3 docs
    const hist = await request(app)
      .get(`/api/admin/billing/ie-submissions/${bill1SubmissionId}/history`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(hist.status).toBe(200);
    expect(hist.body.data.history).toHaveLength(5);
    expect(hist.body.data.documents).toHaveLength(3);

    // Overview KPI reflects Approved Amount
    const ov = await request(app)
      .get('/api/admin/billing/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ov.body.data.kpis.submittedBillsCount).toBe(2);
    expect(ov.body.data.kpis.totalApprovedAmountInr).toBe(190000);

    // Submitted bills filter & export data check
    const listApproved = await request(app)
      .get('/api/admin/billing/ie-submissions?ieStatus=APPROVED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listApproved.body.data.submissions).toHaveLength(1);

    const exportRes = await request(app)
      .get('/api/admin/billing/ie-documents/export')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.data.docs.length).toBeGreaterThanOrEqual(4);
    expect(exportRes.body.data.subs).toHaveLength(2);
  });
});
