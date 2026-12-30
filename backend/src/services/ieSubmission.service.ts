import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  Activity,
  ActivityRate,
  ALLOWED_IE_DOCUMENT_MIME_TYPES,
  BillingAuditLog,
  BillingStatement,
  DailyWorkEntry,
  IEDocumentCategory,
  IEResponseHistory,
  IESubmission,
  IESubmissionDocument,
  IESubmissionStatus,
  MAX_IE_DOCUMENT_SIZE_BYTES,
  User,
  WorkBillingRecord,
} from '../models';
import { ActivityUnit } from '../data/bfhlBoqSeed';
import { AuthUserPayload } from '../middleware/auth.middleware';
import { ieDocumentStorageAdapter } from '../storage/localStorage';
import { KeyedMutex } from '../utils/mutex';
import { getPrecisionForUnit, roundToPrecision } from '../utils/quantityCalculator';
import { BillingService } from './billing.service';
import { parseSmartChainageSearch } from './chainageDpr.service';
import { WorkEntryService } from './workEntry.service';

const ALL_UNITS: ActivityUnit[] = ['Sqmt', 'Cum', 'MT'];

function roundCurrency(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export interface DetailedBoqBillingRow {
  activityId: string;
  boqSNo: string;
  shortName: string;
  boqDescription: string;
  activityType: 'Main' | 'Miscellaneous';
  unit: ActivityUnit;
  boqContractRateInr: number;
  applicableRateInr: number | null;
  rateStatus: 'CONFIGURED' | 'RATE_NOT_CONFIGURED';
  boqTargetQty: number;
  boqAmountInr: number | null;
  uptoPrevQty: number;
  uptoPrevAmountInr: number;
  thisBillQty: number;
  thisBillAmountInr: number;
  uptoDateQty: number;
  uptoDateAmountInr: number;
  balanceBoqQty: number;
  executionPercent: number;
  exceedsBoqTarget: boolean;
  excessQty: number;
  remarks: string;
}

export function validateMagicBytesAndMime(buffer: Buffer, rawMime: string): string {
  const normMime = (rawMime || '').toLowerCase() === 'image/jpg' ? 'image/jpeg' : (rawMime || '').toLowerCase();
  if (!ALLOWED_IE_DOCUMENT_MIME_TYPES.includes(normMime as any)) {
    const err = new Error(
      `Unsupported document format (${rawMime}). Only PDF, JPG, JPEG, and PNG files are allowed.`
    );
    (err as any).statusCode = 400;
    throw err;
  }

  if (!buffer || buffer.length === 0) {
    const err = new Error('Uploaded document is empty.');
    (err as any).statusCode = 400;
    throw err;
  }
  if (buffer.length > MAX_IE_DOCUMENT_SIZE_BYTES) {
    const err = new Error('Document exceeds the maximum allowed size of 15 MB.');
    (err as any).statusCode = 400;
    throw err;
  }

  // Magic-byte signature verification to reject disguised executables or arbitrary scripts
  if (normMime === 'application/pdf') {
    if (buffer.slice(0, 4).toString('ascii') !== '%PDF') {
      const err = new Error('Invalid PDF file signature.');
      (err as any).statusCode = 400;
      throw err;
    }
  } else if (normMime === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      const err = new Error('Invalid JPEG image signature.');
      (err as any).statusCode = 400;
      throw err;
    }
  } else if (normMime === 'image/png') {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (buffer.length < 8 || !sig.every((b, idx) => buffer[idx] === b)) {
      const err = new Error('Invalid PNG image signature.');
      (err as any).statusCode = 400;
      throw err;
    }
  }

  return normMime;
}

export class IESubmissionService {
  /**
   * Computes the full Excel-style BOQ Detailed Billing table for any statement OR a selected set of line items.
   * - Upto Previous Bill Qty/Amount comes ONLY from prior FINALIZED statements (never Drafts/Cancelled),
   *   deduplicated by workEntryId so no entry can ever be double-counted.
   * - Keeps Sqmt, Cum, and MT separate.
   */
  public static async buildDetailedBoqStatement(params: {
    statement?: any;
    lineItemsOverride?: Array<{
      workEntryId: string;
      activityId: string;
      unit: ActivityUnit;
      quantity: number;
      rateInr: number;
      amountInr: number;
    }>;
  }) {
    const [activities, activeRates] = await Promise.all([
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      ActivityRate.find({ rateStatus: 'ACTIVE' }).lean(),
    ]);
    const activeRateMap = new Map(activeRates.map((r) => [String(r.activityId), Number(r.rateInr)]));

    const stmt = params.statement || null;
    const currentLineItems = params.lineItemsOverride || (stmt?.lineItems || []);
    const currentRemarksMap: Record<string, string> = stmt?.boqRemarksByActivity || {};

    // Previous finalized statements strictly prior to current statement (or all finalized if previewing new selection)
    const prevFilter: Record<string, any> = { status: 'FINALIZED' };
    if (stmt && stmt._id) {
      prevFilter._id = { $ne: stmt._id };
      if (stmt.status === 'FINALIZED' && stmt.finalizedAt) {
        prevFilter.$or = [
          { finalizedAt: { $lt: new Date(stmt.finalizedAt) } },
          { finalizedAt: new Date(stmt.finalizedAt), createdAt: { $lt: new Date(stmt.createdAt) } },
        ];
      }
    }

    const prevFinalizedStatements = await BillingStatement.find(prevFilter)
      .sort({ finalizedAt: 1, createdAt: 1 })
      .lean();

    const prevSeenEntryIds = new Set<string>();
    const prevByActivity = new Map<string, { qty: number; amt: number }>();

    for (const prevStmt of prevFinalizedStatements) {
      for (const li of prevStmt.lineItems || []) {
        const eid = String(li.workEntryId);
        if (prevSeenEntryIds.has(eid)) continue;
        prevSeenEntryIds.add(eid);

        const aid = String(li.activityId);
        const cur = prevByActivity.get(aid) || { qty: 0, amt: 0 };
        cur.qty += Number(li.quantity || 0);
        cur.amt += Number(li.amountInr || 0);
        prevByActivity.set(aid, cur);
      }
    }

    const thisByActivity = new Map<
      string,
      { qty: number; amt: number; ratesUsed: Set<number>; entryCount: number }
    >();
    const thisSeenIds = new Set<string>();
    for (const li of currentLineItems) {
      const eid = String(li.workEntryId);
      if (thisSeenIds.has(eid)) continue;
      thisSeenIds.add(eid);

      const aid = String(li.activityId);
      const cur = thisByActivity.get(aid) || {
        qty: 0,
        amt: 0,
        ratesUsed: new Set<number>(),
        entryCount: 0,
      };
      cur.qty += Number(li.quantity || 0);
      cur.amt += Number(li.amountInr || 0);
      cur.ratesUsed.add(Number(li.rateInr));
      cur.entryCount += 1;
      thisByActivity.set(aid, cur);
    }

    const rows: DetailedBoqBillingRow[] = activities.map((act) => {
      const aid = String(act._id);
      const unit = act.unit as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      const boqTargetQty = roundToPrecision(Number(act.boqTargetQty || 0), prec);

      const thisData = thisByActivity.get(aid);
      const prevData = prevByActivity.get(aid);

      const activeRate = activeRateMap.has(aid) ? activeRateMap.get(aid)! : null;
      const firstThisRate =
        thisData && thisData.ratesUsed.size === 1 ? Array.from(thisData.ratesUsed)[0] : null;
      const displayRate = firstThisRate ?? activeRate;

      const boqAmountInr = displayRate !== null ? roundCurrency(boqTargetQty * displayRate) : null;

      const uptoPrevQty = roundToPrecision(prevData?.qty || 0, prec);
      const uptoPrevAmountInr = roundCurrency(prevData?.amt || 0);

      const thisBillQty = roundToPrecision(thisData?.qty || 0, prec);
      const thisBillAmountInr = roundCurrency(thisData?.amt || 0);

      const uptoDateQty = roundToPrecision(uptoPrevQty + thisBillQty, prec);
      const uptoDateAmountInr = roundCurrency(uptoPrevAmountInr + thisBillAmountInr);

      const exceedsBoqTarget = uptoDateQty > boqTargetQty;
      const excessQty = exceedsBoqTarget
        ? roundToPrecision(uptoDateQty - boqTargetQty, prec)
        : 0;
      const balanceBoqQty = roundToPrecision(Math.max(0, boqTargetQty - uptoDateQty), prec);
      const executionPercent =
        boqTargetQty > 0 ? roundToPrecision((uptoDateQty / boqTargetQty) * 100, 2) : 0;

      return {
        activityId: aid,
        boqSNo: act.boqSNo,
        shortName: act.shortName,
        boqDescription: act.boqDescription,
        activityType: act.activityType,
        unit,
        boqContractRateInr: Number(act.unitRate || 0),
        applicableRateInr: displayRate,
        rateStatus: displayRate !== null ? 'CONFIGURED' : 'RATE_NOT_CONFIGURED',
        boqTargetQty,
        boqAmountInr,
        uptoPrevQty,
        uptoPrevAmountInr,
        thisBillQty,
        thisBillAmountInr,
        uptoDateQty,
        uptoDateAmountInr,
        balanceBoqQty,
        executionPercent,
        exceedsBoqTarget,
        excessQty,
        remarks:
          currentRemarksMap[aid] ||
          (exceedsBoqTarget
            ? `Warning: Cumulative billed qty exceeds BOQ target by ${excessQty} ${unit}`
            : ''),
      };
    });

    const unitTotals = ALL_UNITS.map((unit) => {
      const prec = getPrecisionForUnit(unit);
      const uRows = rows.filter((r) => r.unit === unit);
      return {
        unit,
        boqTargetQty: roundToPrecision(uRows.reduce((s, r) => s + r.boqTargetQty, 0), prec),
        boqAmountInr: roundCurrency(uRows.reduce((s, r) => s + (r.boqAmountInr ?? 0), 0)),
        uptoPrevQty: roundToPrecision(uRows.reduce((s, r) => s + r.uptoPrevQty, 0), prec),
        thisBillQty: roundToPrecision(uRows.reduce((s, r) => s + r.thisBillQty, 0), prec),
        uptoDateQty: roundToPrecision(uRows.reduce((s, r) => s + r.uptoDateQty, 0), prec),
        uptoPrevAmountInr: roundCurrency(uRows.reduce((s, r) => s + r.uptoPrevAmountInr, 0)),
        thisBillAmountInr: roundCurrency(uRows.reduce((s, r) => s + r.thisBillAmountInr, 0)),
        uptoDateAmountInr: roundCurrency(uRows.reduce((s, r) => s + r.uptoDateAmountInr, 0)),
      };
    });

    const financialTotals = {
      boqTotalConfiguredAmountInr: roundCurrency(
        rows.reduce((s, r) => s + (r.boqAmountInr ?? 0), 0)
      ),
      uptoPrevAmountInr: roundCurrency(rows.reduce((s, r) => s + r.uptoPrevAmountInr, 0)),
      thisBillAmountInr: roundCurrency(rows.reduce((s, r) => s + r.thisBillAmountInr, 0)),
      uptoDateAmountInr: roundCurrency(rows.reduce((s, r) => s + r.uptoDateAmountInr, 0)),
      boqOverrunActivitiesCount: rows.filter((r) => r.exceedsBoqTarget).length,
      unconfiguredRateActivitiesCount: rows.filter((r) => r.rateStatus === 'RATE_NOT_CONFIGURED')
        .length,
    };

    const previousBillsComparison = prevFinalizedStatements.map((ps: any) => ({
      statementId: String(ps._id),
      billReferenceNo: ps.billReferenceNo,
      title: ps.title,
      periodStartDate: ps.periodStartDate,
      periodEndDate: ps.periodEndDate,
      totalEntries: ps.totalEntries,
      totalAmountInr: ps.totalAmountInr,
      finalizedAt: ps.finalizedAt,
      ieStatus: ps.ieStatus || 'DRAFT',
      submissionReferenceNo: ps.submissionReferenceNo || null,
    }));

    return {
      rows,
      unitTotals,
      financialTotals,
      previousBillsComparison,
    };
  }

  /**
   * Validates selected workEntryIds (for 1 or N bulk entries), verifies zero duplicate/deleted/unrated/finalized conflicts,
   * stores the single uploaded PDF/image document ONCE, finalizes a statement (if not already finalized), creates
   * an IESubmission + IEResponseHistory, and links that single documentId across every selected WorkBillingRecord.
   */
  public static async submitBillToIE(
    admin: AuthUserPayload,
    file: Express.Multer.File | undefined,
    input: {
      statementId?: string;
      workEntryIds?: string[];
      title?: string;
      submissionNotes?: string;
      submissionMode?: 'BULK_CONSOLIDATED' | 'INDIVIDUAL';
      confirmedByAdmin: boolean;
    }
  ) {
    if (!input.confirmedByAdmin) {
      const err = new Error('Explicit Admin confirmation is required before submitting to IE.');
      (err as any).statusCode = 400;
      throw err;
    }

    if (!file) {
      const err = new Error(
        'Supporting consolidated PDF or image document (PDF, JPG, JPEG, PNG) is required before submitting to IE.'
      );
      (err as any).statusCode = 400;
      throw err;
    }

    const validMime = validateMagicBytesAndMime(file.buffer, file.mimetype);
    const sha256Hash = crypto.createHash('sha256').update(file.buffer).digest('hex');

    const project = await WorkEntryService.resolveProject();
    let storedDocKey: string | null = null;

    return KeyedMutex.runExclusive('billing:ie-submissions', async () => {
      try {
        // Resolve or create + finalize the BillingStatement cleanly
        let targetStatement: any = null;

        if (input.statementId && mongoose.Types.ObjectId.isValid(input.statementId)) {
          targetStatement = await BillingStatement.findById(input.statementId).lean();
          if (!targetStatement) {
            const err = new Error('Referenced billing statement was not found.');
            (err as any).statusCode = 404;
            throw err;
          }
          if (targetStatement.status === 'CANCELLED') {
            const err = new Error('Cannot submit a cancelled draft billing statement.');
            (err as any).statusCode = 400;
            throw err;
          }
          if (targetStatement.ieSubmissionId) {
            const err = new Error(
              `Statement ${targetStatement.billReferenceNo} already has IE submission ${targetStatement.submissionReferenceNo}. Use IE Resubmission instead.`
            );
            (err as any).statusCode = 409;
            throw err;
          }
          if (targetStatement.status === 'DRAFT') {
            targetStatement = await BillingService.finalizeStatement(
              admin,
              String(targetStatement._id)
            );
          }
        } else {
          const requestedIds = Array.from(
            new Set((input.workEntryIds || []).map((id) => String(id).trim()).filter(Boolean))
          );
          if (requestedIds.length === 0) {
            const err = new Error('Select at least one eligible billable work entry.');
            (err as any).statusCode = 400;
            throw err;
          }

          // Inspect selection boundaries server-side
          const preview = await BillingService.previewSelectedEntries(requestedIds, admin);
          if (preview.exceptions.length > 0) {
            const err = new Error(
              `Selection contains ${preview.exceptions.length} ineligible entry(ies): ${preview.exceptions[0].reason}`
            );
            (err as any).statusCode = 400;
            throw err;
          }

          const draft = await BillingService.createDraftStatement(admin, {
            periodStartDate: preview.dateRange.startDate,
            periodEndDate: preview.dateRange.endDate,
            title:
              input.title?.trim() ||
              (requestedIds.length === 1
                ? `BFHL Individual Bill (${preview.eligible[0].boqSNo} ${preview.eligible[0].activityShortName})`
                : `BFHL Consolidated IE Bill (${preview.eligible.length} entries)`),
            notes: input.submissionNotes?.trim() || '',
            workEntryIds: preview.eligible.map((e: any) => e.workEntryId),
          });
          targetStatement = await BillingService.finalizeStatement(admin, String(draft!._id));
        }

        const mode: 'BULK_CONSOLIDATED' | 'INDIVIDUAL' =
          input.submissionMode ||
          (targetStatement.totalEntries === 1 ? 'INDIVIDUAL' : 'BULK_CONSOLIDATED');

        const docCategory: IEDocumentCategory =
          mode === 'INDIVIDUAL' ? 'INDIVIDUAL_BILL' : 'CONSOLIDATED_BILL';

        // Store uploaded file physically ONCE
        const stored = await ieDocumentStorageAdapter.save(
          file.buffer,
          file.originalname,
          validMime,
          `${targetStatement.periodStartDate.slice(0, 7)}`
        );
        storedDocKey = stored.storageKey;

        const now = new Date();
        const docRecord = await IESubmissionDocument.create({
          projectId: project._id,
          documentCategory: docCategory,
          originalFileName: stored.originalFileName,
          mimeType: stored.mimeType,
          fileSizeBytes: stored.fileSizeBytes,
          sha256Hash,
          storageProvider: 'LOCAL',
          storageKey: stored.storageKey,
          uploadedById: new mongoose.Types.ObjectId(admin.id),
          uploadedByName: admin.fullName,
          uploadedAt: now,
          notes: input.submissionNotes?.trim() || '',
        });

        const monthTag = targetStatement.periodStartDate.slice(0, 7).replace('-', '');
        const seq = (await IESubmission.countDocuments({})) + 1;
        const submissionReferenceNo = `BFHL-IE-${monthTag}-${String(seq).padStart(3, '0')}`;

        const activitiesSummary = Array.from(
          new Set(
            (targetStatement.lineItems || []).map(
              (li: any) => `${li.boqSNo} ${li.activityShortName}`
            )
          )
        ) as string[];

        const submission = await IESubmission.create({
          projectId: project._id,
          submissionReferenceNo,
          submissionMode: mode,
          billingStatementId: targetStatement._id,
          billReferenceNo: targetStatement.billReferenceNo,
          title: targetStatement.title,
          periodStartDate: targetStatement.periodStartDate,
          periodEndDate: targetStatement.periodEndDate,
          workEntryIds: targetStatement.workEntryIds,
          workBillingRecordIds: targetStatement.billingRecordIds,
          activitiesSummary,
          unitTotals: targetStatement.unitTotals,
          totalEntries: targetStatement.totalEntries,
          totalAmountInr: targetStatement.totalAmountInr,
          documentId: docRecord._id,
          documentFileName: docRecord.originalFileName,
          documentMimeType: docRecord.mimeType,
          documentFileSizeBytes: docRecord.fileSizeBytes,
          ieStatus: 'SUBMITTED_TO_IE',
          submittedById: new mongoose.Types.ObjectId(admin.id),
          submittedByName: admin.fullName,
          submittedAt: now,
          submissionNotes: input.submissionNotes?.trim() || '',
          attachedDocumentIds: [docRecord._id],
          lastUpdatedById: new mongoose.Types.ObjectId(admin.id),
          lastUpdatedByName: admin.fullName,
          lastUpdatedAt: now,
        });

        // Update BillingStatement + link shared document to EVERY selected WorkBillingRecord
        await Promise.all([
          BillingStatement.updateOne(
            { _id: targetStatement._id },
            {
              $set: {
                ieStatus: 'SUBMITTED_TO_IE',
                ieSubmissionId: submission._id,
                submissionReferenceNo,
                primaryDocumentId: docRecord._id,
                primaryDocumentFileName: docRecord.originalFileName,
                submittedAt: now,
                submittedByName: admin.fullName,
              },
            }
          ).exec(),
          WorkBillingRecord.updateMany(
            { _id: { $in: targetStatement.billingRecordIds } },
            {
              $set: {
                ieStatus: 'SUBMITTED_TO_IE',
                ieSubmissionId: submission._id,
                submissionReferenceNo,
                sharedDocumentId: docRecord._id,
                sharedDocumentFileName: docRecord.originalFileName,
                submittedToIeAt: now,
                submittedToIeByName: admin.fullName,
              },
            }
          ).exec(),
          IEResponseHistory.create({
            projectId: project._id,
            ieSubmissionId: submission._id,
            billingStatementId: targetStatement._id,
            submissionReferenceNo,
            action: 'SUBMITTED_TO_IE',
            previousStatus: 'READY_FOR_SUBMISSION',
            newStatus: 'SUBMITTED_TO_IE',
            ieResponseDate: null,
            ieReferenceNo: null,
            remarks:
              input.submissionNotes?.trim() ||
              `Consolidated document "${docRecord.originalFileName}" attached to ${targetStatement.totalEntries} entry(ies) and submitted to IE.`,
            documentId: docRecord._id,
            documentFileName: docRecord.originalFileName,
            performedById: new mongoose.Types.ObjectId(admin.id),
            performedByName: admin.fullName,
            performedByRole: admin.role,
            performedAt: now,
          }),
          BillingAuditLog.create({
            projectId: project._id,
            entityType: 'BILLING_STATEMENT',
            entityId: targetStatement._id,
            billingStatementId: targetStatement._id,
            action: 'IE_SUBMISSION_CONFIRMED',
            summary: `Submitted ${targetStatement.billReferenceNo} (${submissionReferenceNo}) to IE with shared document ${docRecord.originalFileName} across ${targetStatement.totalEntries} work entries (₹${targetStatement.totalAmountInr}).`,
            previousValues: { ieStatus: targetStatement.ieStatus || 'DRAFT' },
            newValues: {
              ieStatus: 'SUBMITTED_TO_IE',
              submissionReferenceNo,
              documentId: String(docRecord._id),
              workEntryIds: targetStatement.workEntryIds.map(String),
            },
            reason: input.submissionNotes?.trim() || 'Submitted to IE by Admin',
            performedById: new mongoose.Types.ObjectId(admin.id),
            performedByName: admin.fullName,
            performedByRole: admin.role,
            performedAt: now,
          }),
        ]);

        return {
          submission: await IESubmission.findById(submission._id).lean(),
          document: docRecord.toObject(),
          statement: await BillingStatement.findById(targetStatement._id).lean(),
        };
      } catch (err) {
        if (storedDocKey) {
          await ieDocumentStorageAdapter.delete(storedDocKey);
        }
        throw err;
      }
    });
  }

  public static async listSubmittedBills(rawQuery: Record<string, any>) {
    const [project, allSubmissions, activities, teamLeads] = await Promise.all([
      WorkEntryService.resolveProject(),
      IESubmission.find({}).sort({ submittedAt: -1 }).lean(),
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      User.find({ role: 'team_lead', status: 'active' })
        .select('fullName username')
        .sort({ fullName: 1 })
        .lean(),
    ]);

    const allWorkEntryIds = Array.from(
      new Set(allSubmissions.flatMap((s) => (s.workEntryIds || []).map(String)))
    );
    const linkedEntries =
      allWorkEntryIds.length > 0
        ? await DailyWorkEntry.find({ _id: { $in: allWorkEntryIds } })
            .select(
              'workDate activityId boqSNo activityShortName side lane teamLeadId actualFromChainageM actualToChainageM fromChainageM toChainageM'
            )
            .lean()
        : [];
    const entryMap = new Map(linkedEntries.map((e: any) => [String(e._id), e]));

    // Summary cards strictly over ALL active submitted IE bills
    const totalSubmittedBills = allSubmissions.length;
    const totalSubmittedAmountInr = roundCurrency(
      allSubmissions.reduce((s, b) => s + Number(b.totalAmountInr || 0), 0)
    );
    const totalSubmittedEntries = allSubmissions.reduce(
      (s, b) => s + Number(b.totalEntries || 0),
      0
    );
    const pendingList = allSubmissions.filter((b) =>
      ['SUBMITTED_TO_IE', 'ACKNOWLEDGED_BY_IE', 'RESUBMITTED'].includes(b.ieStatus)
    );
    const approvedList = allSubmissions.filter((b) => b.ieStatus === 'APPROVED');
    const queriedRejectedList = allSubmissions.filter((b) =>
      ['QUERIED', 'REJECTED'].includes(b.ieStatus)
    );

    const summary = {
      totalSubmittedBills,
      totalSubmittedAmountInr,
      totalSubmittedEntries,
      pendingIeResponseCount: pendingList.length,
      pendingIeResponseAmountInr: roundCurrency(
        pendingList.reduce((s, b) => s + Number(b.totalAmountInr || 0), 0)
      ),
      approvedCount: approvedList.length,
      approvedAmountInr: roundCurrency(
        approvedList.reduce((s, b) => s + Number(b.totalAmountInr || 0), 0)
      ),
      queriedRejectedCount: queriedRejectedList.length,
      queriedRejectedAmountInr: roundCurrency(
        queriedRejectedList.reduce((s, b) => s + Number(b.totalAmountInr || 0), 0)
      ),
    };

    // Apply filters
    const filtered = allSubmissions.filter((sub) => {
      const subEntries = (sub.workEntryIds || [])
        .map((id) => entryMap.get(String(id)))
        .filter(Boolean);

      if (
        typeof rawQuery.startDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.startDate.trim()) &&
        sub.periodEndDate < rawQuery.startDate.trim()
      ) {
        return false;
      }
      if (
        typeof rawQuery.endDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.endDate.trim()) &&
        sub.periodStartDate > rawQuery.endDate.trim()
      ) {
        return false;
      }
      if (
        typeof rawQuery.ieStatus === 'string' &&
        rawQuery.ieStatus !== 'ALL' &&
        sub.ieStatus !== rawQuery.ieStatus
      ) {
        return false;
      }
      if (typeof rawQuery.submissionReference === 'string' && rawQuery.submissionReference.trim()) {
        const refQ = rawQuery.submissionReference.trim().toLowerCase();
        if (
          !sub.submissionReferenceNo.toLowerCase().includes(refQ) &&
          !sub.billReferenceNo.toLowerCase().includes(refQ)
        ) {
          return false;
        }
      }
      if (
        typeof rawQuery.activityId === 'string' &&
        rawQuery.activityId !== 'ALL' &&
        !subEntries.some((e: any) => String(e.activityId) === rawQuery.activityId)
      ) {
        return false;
      }
      if (typeof rawQuery.boqSNo === 'string' && rawQuery.boqSNo.trim()) {
        const q = rawQuery.boqSNo.trim().toLowerCase();
        if (!subEntries.some((e: any) => String(e.boqSNo || '').toLowerCase() === q)) {
          return false;
        }
      }
      if (
        typeof rawQuery.teamLeadId === 'string' &&
        rawQuery.teamLeadId !== 'ALL' &&
        !subEntries.some((e: any) => String(e.teamLeadId) === rawQuery.teamLeadId)
      ) {
        return false;
      }
      if (
        typeof rawQuery.side === 'string' &&
        ['LHS', 'RHS'].includes(rawQuery.side) &&
        !subEntries.some((e: any) => e.side === rawQuery.side)
      ) {
        return false;
      }
      if (
        typeof rawQuery.lane === 'string' &&
        rawQuery.lane !== 'ALL' &&
        !subEntries.some((e: any) => e.lane === rawQuery.lane)
      ) {
        return false;
      }
      if (typeof rawQuery.search === 'string' && rawQuery.search.trim()) {
        const parsed = parseSmartChainageSearch(rawQuery.search.trim());
        if (parsed.metresPoint !== null) {
          const pt = parsed.metresPoint;
          const hitCh = subEntries.some((e: any) => {
            const fromM = Number(e.actualFromChainageM ?? e.fromChainageM ?? 0);
            const toM = Number(e.actualToChainageM ?? e.toChainageM ?? 0);
            return fromM <= pt && toM >= pt;
          });
          if (!hitCh) return false;
        } else {
          const q = parsed.textQuery.toLowerCase();
          const hitText =
            sub.billReferenceNo.toLowerCase().includes(q) ||
            sub.submissionReferenceNo.toLowerCase().includes(q) ||
            sub.title.toLowerCase().includes(q) ||
            sub.activitiesSummary.some((a) => a.toLowerCase().includes(q)) ||
            sub.documentFileName.toLowerCase().includes(q);
          if (!hitText) return false;
        }
      }
      return true;
    });

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        laneOptions: project.laneOptions,
      },
      summary,
      submissions: filtered,
      activitiesFilterOptions: activities.map((a) => ({
        _id: String(a._id),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        unit: a.unit,
      })),
      teamLeadsFilterOptions: teamLeads.map((u) => ({
        _id: String(u._id),
        fullName: u.fullName,
        username: u.username,
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  public static async updateIeResponse(
    admin: AuthUserPayload,
    submissionId: string,
    file: Express.Multer.File | undefined,
    input: {
      nextStatus: IESubmissionStatus;
      ieResponseDate?: string;
      ieReferenceNo?: string;
      remarks?: string;
    }
  ) {
    if (!mongoose.Types.ObjectId.isValid(submissionId)) {
      const err = new Error('Invalid IE submission ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const allowedStatuses: IESubmissionStatus[] = [
      'READY_FOR_SUBMISSION',
      'SUBMITTED_TO_IE',
      'ACKNOWLEDGED_BY_IE',
      'APPROVED',
      'QUERIED',
      'REJECTED',
      'RESUBMITTED',
    ];
    if (!allowedStatuses.includes(input.nextStatus)) {
      const err = new Error(`Unsupported IE status transition: ${input.nextStatus}`);
      (err as any).statusCode = 400;
      throw err;
    }

    const remarks = String(input.remarks || '').trim();
    if (['QUERIED', 'REJECTED', 'RESUBMITTED'].includes(input.nextStatus) && remarks.length < 3) {
      const err = new Error(
        `Remarks (minimum 3 characters) are required when setting IE status to ${input.nextStatus}.`
      );
      (err as any).statusCode = 400;
      throw err;
    }

    let storedKey: string | null = null;
    return KeyedMutex.runExclusive(`billing:ie-sub:${submissionId}`, async () => {
      try {
        const sub = await IESubmission.findById(submissionId).exec();
        if (!sub) {
          const err = new Error('IE submission record not found.');
          (err as any).statusCode = 404;
          throw err;
        }

        const prevStatus = sub.ieStatus;
        let attachedDoc: any = null;
        if (file) {
          const validMime = validateMagicBytesAndMime(file.buffer, file.mimetype);
          const sha256Hash = crypto.createHash('sha256').update(file.buffer).digest('hex');
          const category: IEDocumentCategory =
            input.nextStatus === 'RESUBMITTED' ? 'RESUBMISSION' : 'IE_RESPONSE';
          const stored = await ieDocumentStorageAdapter.save(
            file.buffer,
            file.originalname,
            validMime,
            `${sub.periodStartDate.slice(0, 7)}`
          );
          storedKey = stored.storageKey;
          attachedDoc = await IESubmissionDocument.create({
            projectId: sub.projectId,
            documentCategory: category,
            originalFileName: stored.originalFileName,
            mimeType: stored.mimeType,
            fileSizeBytes: stored.fileSizeBytes,
            sha256Hash,
            storageProvider: 'LOCAL',
            storageKey: stored.storageKey,
            uploadedById: new mongoose.Types.ObjectId(admin.id),
            uploadedByName: admin.fullName,
            notes: remarks,
          });
        }

        if (input.nextStatus === 'RESUBMITTED' && !attachedDoc && !sub.documentId) {
          const err = new Error('Attach supporting document for resubmission.');
          (err as any).statusCode = 400;
          throw err;
        }

        const now = new Date();
        sub.ieStatus = input.nextStatus;
        if (input.ieResponseDate && /^\d{4}-\d{2}-\d{2}$/.test(input.ieResponseDate)) {
          sub.ieResponseDate = input.ieResponseDate;
        } else {
          sub.ieResponseDate = now.toISOString().slice(0, 10);
        }
        if (input.ieReferenceNo !== undefined && input.ieReferenceNo.trim()) {
          sub.ieReferenceNo = input.ieReferenceNo.trim();
        }
        if (remarks) {
          sub.ieRemarks = remarks;
        }
        if (attachedDoc) {
          sub.responseDocumentId = attachedDoc._id;
          sub.responseDocumentFileName = attachedDoc.originalFileName;
          // Preserve all previous attachments — never overwrite previous document list!
          sub.attachedDocumentIds = [...(sub.attachedDocumentIds || []), attachedDoc._id];
        }
        if (input.nextStatus === 'RESUBMITTED') {
          sub.resubmissionCount = (sub.resubmissionCount || 0) + 1;
        }
        sub.lastUpdatedById = new mongoose.Types.ObjectId(admin.id);
        sub.lastUpdatedByName = admin.fullName;
        sub.lastUpdatedAt = now;
        await sub.save();

        const actionMap: Record<string, any> = {
          ACKNOWLEDGED_BY_IE: 'ACKNOWLEDGED_BY_IE',
          APPROVED: 'APPROVED',
          QUERIED: 'QUERIED',
          REJECTED: 'REJECTED',
          RESUBMITTED: 'RESUBMITTED',
        };

        await Promise.all([
          BillingStatement.updateOne(
            { _id: sub.billingStatementId },
            { $set: { ieStatus: input.nextStatus } }
          ).exec(),
          WorkBillingRecord.updateMany(
            { ieSubmissionId: sub._id },
            { $set: { ieStatus: input.nextStatus } }
          ).exec(),
          IEResponseHistory.create({
            projectId: sub.projectId,
            ieSubmissionId: sub._id,
            billingStatementId: sub.billingStatementId,
            submissionReferenceNo: sub.submissionReferenceNo,
            action: actionMap[input.nextStatus] || 'STATUS_UPDATED',
            previousStatus: prevStatus,
            newStatus: input.nextStatus,
            ieResponseDate: sub.ieResponseDate,
            ieReferenceNo: sub.ieReferenceNo,
            remarks: remarks || `IE status updated from ${prevStatus} to ${input.nextStatus}`,
            documentId: attachedDoc ? attachedDoc._id : null,
            documentFileName: attachedDoc ? attachedDoc.originalFileName : null,
            performedById: new mongoose.Types.ObjectId(admin.id),
            performedByName: admin.fullName,
            performedByRole: admin.role,
            performedAt: now,
          }),
          BillingAuditLog.create({
            projectId: sub.projectId,
            entityType: 'BILLING_STATEMENT',
            entityId: sub.billingStatementId,
            billingStatementId: sub.billingStatementId,
            action: `IE_${input.nextStatus}`,
            summary: `Updated IE status of ${sub.submissionReferenceNo} (${sub.billReferenceNo}) from ${prevStatus} to ${input.nextStatus}`,
            previousValues: { ieStatus: prevStatus },
            newValues: {
              ieStatus: input.nextStatus,
              ieResponseDate: sub.ieResponseDate,
              ieReferenceNo: sub.ieReferenceNo,
            },
            reason: remarks || `IE response recorded by ${admin.fullName}`,
            performedById: new mongoose.Types.ObjectId(admin.id),
            performedByName: admin.fullName,
            performedByRole: admin.role,
            performedAt: now,
          }),
        ]);

        return {
          submission: sub.toObject(),
          history: await IEResponseHistory.find({ ieSubmissionId: sub._id })
            .sort({ performedAt: -1 })
            .lean(),
        };
      } catch (err) {
        if (storedKey) {
          await ieDocumentStorageAdapter.delete(storedKey);
        }
        throw err;
      }
    });
  }

  public static async getSubmissionHistory(submissionId: string) {
    if (!mongoose.Types.ObjectId.isValid(submissionId)) {
      const err = new Error('Invalid IE submission ID.');
      (err as any).statusCode = 400;
      throw err;
    }
    const sub = await IESubmission.findById(submissionId).lean();
    if (!sub) {
      const err = new Error('IE submission record not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    const docIds = Array.from(
      new Set([
        String(sub.documentId),
        ...(sub.responseDocumentId ? [String(sub.responseDocumentId)] : []),
        ...(sub.attachedDocumentIds || []).map(String),
      ])
    );

    const [history, documents] = await Promise.all([
      IEResponseHistory.find({ ieSubmissionId: sub._id }).sort({ performedAt: -1 }).lean(),
      IESubmissionDocument.find({ _id: { $in: docIds } }).sort({ uploadedAt: -1 }).lean(),
    ]);

    return {
      submission: sub,
      history,
      documents,
    };
  }

  public static async getDocumentFile(documentId: string) {
    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      const err = new Error('Invalid document ID.');
      (err as any).statusCode = 400;
      throw err;
    }
    const doc = await IESubmissionDocument.findById(documentId).lean();
    if (!doc) {
      const err = new Error('Submitted document not found.');
      (err as any).statusCode = 404;
      throw err;
    }
    const exists = await ieDocumentStorageAdapter.exists(doc.storageKey);
    if (!exists) {
      const err = new Error('Document file is missing from server storage.');
      (err as any).statusCode = 404;
      throw err;
    }
    return {
      absolutePath: ieDocumentStorageAdapter.getAbsoluteFilePath(doc.storageKey),
      mimeType: doc.mimeType,
      originalFileName: doc.originalFileName,
      doc,
    };
  }

  public static async listSubmissionDocumentsForExport() {
    const [docs, subs] = await Promise.all([
      IESubmissionDocument.find({}).sort({ uploadedAt: -1 }).lean(),
      IESubmission.find({}).sort({ submittedAt: -1 }).lean(),
    ]);
    return { docs, subs };
  }
}
