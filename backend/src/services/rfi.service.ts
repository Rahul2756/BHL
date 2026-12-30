import mongoose from 'mongoose';
import {
  Activity,
  DailyWorkEntry,
  IRfi,
  IRfiComparisonSummary,
  normalizeRfiNumber,
  Project,
  Rfi,
  RfiChainageComparisonResult,
  RfiComparisonStatus,
  RfiDocument,
  RfiSideComparisonResult,
  RfiWorkflowStatus,
  User,
} from '../models';
import { AuthUserPayload } from '../middleware/auth.middleware';
import { rfiStorage, validateRfiDocumentMagicBytes } from '../storage/rfiStorage';
import { RfiExtractionService, normalizeRfiDateString } from './rfiExtraction.service';
import { ensureBfhlMasterData } from '../utils/seedBfhlMaster';
import { parseChainageToMetres } from '../validators/workEntry.validator';
import { BFHL_CORRIDOR_MAX_CHAINAGE_M, BFHL_CORRIDOR_MIN_CHAINAGE_M } from '../models/DailyWorkEntry';

function formatChainagePlus(m: number | null | undefined): string {
  if (m === null || m === undefined || !Number.isFinite(m)) return '';
  const km = Math.floor(m / 1000);
  const rem = Math.round(m % 1000);
  return `${km}+${String(rem).padStart(3, '0')}`;
}

function parseOptionalChainage(raw: unknown): { metres: number | null; text: string } {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { metres: null, text: '' };
  }
  const str = String(raw).trim();
  const m = parseChainageToMetres(str);
  if (m === null) {
    const err = new Error(`Invalid chainage value "${str}". Enter format like 192+000 or 192000.`);
    (err as any).statusCode = 400;
    throw err;
  }
  if (m < BFHL_CORRIDOR_MIN_CHAINAGE_M || m > BFHL_CORRIDOR_MAX_CHAINAGE_M) {
    const err = new Error(
      `Chainage ${formatChainagePlus(m)} is outside the BFHL NH-12 corridor (${formatChainagePlus(BFHL_CORRIDOR_MIN_CHAINAGE_M)} to ${formatChainagePlus(BFHL_CORRIDOR_MAX_CHAINAGE_M)}).`
    );
    (err as any).statusCode = 400;
    throw err;
  }
  return { metres: m, text: formatChainagePlus(m) };
}

function sanitizeSide(raw: unknown): 'LHS' | 'RHS' | 'BOTH' | '' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'LHS' || s === 'RHS' || s === 'BOTH') return s;
  return '';
}

function parseJsonSafe(raw: unknown): Record<string, any> | null {
  if (!raw) return null;
  if (typeof raw === 'object') return raw as Record<string, any>;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return null;
}

export function compareRfiAgainstWorkEntry(params: {
  rfiFromChainageM: number | null;
  rfiToChainageM: number | null;
  rfiSide: 'LHS' | 'RHS' | 'BOTH' | '';
  rfiActivityId: string | null;
  workEntry: {
    _id: mongoose.Types.ObjectId | string;
    workDate: string;
    activityId: mongoose.Types.ObjectId | string;
    activityShortName: string;
    boqSNo: string;
    fromChainageM: number;
    toChainageM: number;
    side: string;
    lane: string;
  };
  mismatchConfirmed?: boolean;
  mismatchConfirmationNote?: string;
}): {
  summary: IRfiComparisonSummary;
  requiresConfirmation: boolean;
  mismatchReasons: string[];
} {
  const eFrom = Math.min(Number(params.workEntry.fromChainageM), Number(params.workEntry.toChainageM));
  const eTo = Math.max(Number(params.workEntry.fromChainageM), Number(params.workEntry.toChainageM));
  const eSide = String(params.workEntry.side || '').trim().toUpperCase();
  const eActId = String(params.workEntry.activityId);

  let chainageComparisonResult: RfiChainageComparisonResult = 'NOT_COMPARABLE';
  const mismatchReasons: string[] = [];

  if (
    typeof params.rfiFromChainageM === 'number' &&
    typeof params.rfiToChainageM === 'number' &&
    Number.isFinite(params.rfiFromChainageM) &&
    Number.isFinite(params.rfiToChainageM)
  ) {
    const rFrom = Math.min(params.rfiFromChainageM, params.rfiToChainageM);
    const rTo = Math.max(params.rfiFromChainageM, params.rfiToChainageM);

    if (rFrom === eFrom && rTo === eTo) {
      chainageComparisonResult = 'EXACT_MATCH';
    } else if (rFrom <= eFrom && rTo >= eTo) {
      // Larger RFI stretch fully covers this Daily Progress Submission -> valid match
      chainageComparisonResult = 'COVERED_BY_RFI';
    } else if (Math.max(rFrom, eFrom) < Math.min(rTo, eTo)) {
      chainageComparisonResult = 'PARTIAL_OVERLAP';
      mismatchReasons.push(
        `Daily entry chainage (Ch. ${formatChainagePlus(eFrom)}–${formatChainagePlus(eTo)}) extends outside RFI range (Ch. ${formatChainagePlus(rFrom)}–${formatChainagePlus(rTo)}).`
      );
    } else {
      chainageComparisonResult = 'OUTSIDE_RFI_RANGE';
      mismatchReasons.push(
        `Daily entry chainage (Ch. ${formatChainagePlus(eFrom)}–${formatChainagePlus(eTo)}) is completely outside RFI range (Ch. ${formatChainagePlus(rFrom)}–${formatChainagePlus(rTo)}).`
      );
    }
  } else {
    mismatchReasons.push('RFI From/To Chainage is missing and could not be verified against the daily work entry.');
  }

  let sideComparisonResult: RfiSideComparisonResult = 'NOT_COMPARABLE';
  if (params.rfiSide) {
    if (params.rfiSide === eSide) {
      sideComparisonResult = 'MATCHED';
    } else if (params.rfiSide === 'BOTH') {
      sideComparisonResult = 'COVERED_BY_BOTH';
    } else {
      sideComparisonResult = 'MISMATCH';
      mismatchReasons.push(
        `Carriageway side mismatch: Daily entry is ${eSide}, while RFI specifies ${params.rfiSide}.`
      );
    }
  } else {
    mismatchReasons.push('RFI Carriageway Side is missing and needs verification.');
  }

  let activityMatched: boolean | null = null;
  if (params.rfiActivityId) {
    activityMatched = params.rfiActivityId === eActId;
    if (!activityMatched) {
      mismatchReasons.push(
        `Activity mismatch: Daily entry is "${params.workEntry.activityShortName}", while RFI selected a different BOQ activity.`
      );
    }
  } else {
    mismatchReasons.push('RFI BOQ Activity is unselected and needs verification against the daily entry.');
  }

  let status: RfiComparisonStatus = 'RFI_DETAILS_MATCHED';
  if (chainageComparisonResult === 'OUTSIDE_RFI_RANGE') {
    status = 'RFI_CHAINAGE_MISMATCH';
  } else if (sideComparisonResult === 'MISMATCH') {
    status = 'RFI_SIDE_MISMATCH';
  } else if (chainageComparisonResult === 'PARTIAL_OVERLAP') {
    status = 'RFI_CHAINAGE_PARTIALLY_MATCHED';
  } else if (
    chainageComparisonResult === 'NOT_COMPARABLE' ||
    sideComparisonResult === 'NOT_COMPARABLE' ||
    activityMatched !== true
  ) {
    status = 'RFI_DETAILS_NEED_VERIFICATION';
  }

  const requiresConfirmation = status !== 'RFI_DETAILS_MATCHED';

  return {
    summary: {
      status,
      chainageComparisonResult,
      sideComparisonResult,
      activityMatched,
      mismatchConfirmed: Boolean(params.mismatchConfirmed && requiresConfirmation),
      mismatchConfirmationNote: requiresConfirmation
        ? String(params.mismatchConfirmationNote || '').trim()
        : '',
      comparedWorkEntrySnapshot: {
        workEntryId: String(params.workEntry._id),
        workDate: params.workEntry.workDate,
        activityId: eActId,
        activityShortName: params.workEntry.activityShortName,
        boqSNo: params.workEntry.boqSNo,
        fromChainageM: eFrom,
        toChainageM: eTo,
        fromChainageText: formatChainagePlus(eFrom),
        toChainageText: formatChainagePlus(eTo),
        side: eSide,
        lane: params.workEntry.lane,
      },
      comparedAt: new Date(),
    },
    requiresConfirmation,
    mismatchReasons,
  };
}

export class RfiService {
  private static async resolveProject(projectId?: string) {
    if (projectId && mongoose.Types.ObjectId.isValid(projectId)) {
      const p = await Project.findById(projectId).exec();
      if (p && p.status === 'active') return p;
    }
    let project = await Project.findOne({ projectCode: 'BFHL-NH12', status: 'active' }).exec();
    if (!project) {
      await ensureBfhlMasterData();
      project = await Project.findOne({ projectCode: 'BFHL-NH12', status: 'active' }).exec();
    }
    if (!project) {
      throw new Error('Active BFHL project configuration not found.');
    }
    return project;
  }

  public static async checkDuplicateRfiNumber(params: {
    projectId?: string;
    rfiNumber: string;
    excludeRfiId?: string;
  }) {
    const project = await this.resolveProject(params.projectId);
    const norm = normalizeRfiNumber(params.rfiNumber);
    if (!norm) {
      return { isDuplicate: false, existingRfi: null };
    }

    const query: Record<string, any> = {
      projectId: project._id,
      rfiNumberNormalized: norm,
      isDeleted: { $ne: true },
    };
    if (params.excludeRfiId && mongoose.Types.ObjectId.isValid(params.excludeRfiId)) {
      query._id = { $ne: new mongoose.Types.ObjectId(params.excludeRfiId) };
    }

    const existing = await Rfi.findOne(query)
      .select('_id rfiNumber submissionDate requestForInspection activityShortName side status teamLeadName fromChainageText toChainageText')
      .lean();

    return {
      isDuplicate: Boolean(existing),
      existingRfi: existing || null,
    };
  }

  public static async extractDocument(params: {
    buffer: Buffer;
    mimeType: string;
    fileName: string;
  }) {
    const result = await RfiExtractionService.extractPage1({
      buffer: params.buffer,
      mimeType: params.mimeType,
      fileName: params.fileName,
    });

    return {
      extractionMethod: result.extractionMethod,
      processedPagesCount: result.processedPagesCount,
      totalPagesInDocument: result.totalPagesInDocument,
      page1OnlyEnforced: result.page1OnlyEnforced,
      rawTextPage1: result.rawTextPage1,
      previewImageDataUrl: result.previewImageDataUrl,
      fields: result.fields,
      overallConfidence: result.overallConfidence,
      fieldConfidences: result.fieldConfidences,
      lowConfidenceFields: result.lowConfidenceFields,
      missingFields: result.missingFields,
      warnings: result.warnings,
    };
  }

  public static async createRfi(params: {
    user: AuthUserPayload;
    fileBuffer: Buffer;
    originalFileName: string;
    mimeType: string;
    body: Record<string, any>;
  }) {
    const normMime = validateRfiDocumentMagicBytes(params.fileBuffer, params.mimeType);
    const project = await this.resolveProject(params.body.projectId);
    const authorDoc = await User.findById(params.user.id).select('fullName username').lean();
    const authorName = authorDoc?.fullName || params.user.fullName || params.user.username;

    const rfiNumber = String(params.body.rfiNumber || '').trim();
    if (!rfiNumber || rfiNumber.length < 2) {
      const err = new Error('RFI Number is required.');
      (err as any).statusCode = 400;
      throw err;
    }

    const rawSubDate = String(params.body.submissionDate || '').trim();
    const normalizedSubDate = normalizeRfiDateString(rawSubDate) || rawSubDate;
    if (!normalizedSubDate) {
      const err = new Error('Submission Date is required.');
      (err as any).statusCode = 400;
      throw err;
    }

    const requestForInspection = String(params.body.requestForInspection || '').trim();
    if (!requestForInspection) {
      const err = new Error('Request for Inspection of Works is required.');
      (err as any).statusCode = 400;
      throw err;
    }

    const rawInspDate = String(params.body.inspectionDate || '').trim();
    const inspectionDate = rawInspDate ? normalizeRfiDateString(rawInspDate) || rawInspDate : null;
    const descriptionOfWorks = String(params.body.descriptionOfWorks || '').trim();

    const fromCh = parseOptionalChainage(params.body.fromChainageM ?? params.body.fromChainage);
    const toCh = parseOptionalChainage(params.body.toChainageM ?? params.body.toChainage);
    if (fromCh.metres !== null && toCh.metres !== null && toCh.metres <= fromCh.metres) {
      const err = new Error(
        `To Chainage (${toCh.text}) must be greater than From Chainage (${fromCh.text}).`
      );
      (err as any).statusCode = 400;
      throw err;
    }

    const side = sanitizeSide(params.body.side);

    let activityDoc: any = null;
    if (params.body.activityId && String(params.body.activityId).trim()) {
      if (!mongoose.Types.ObjectId.isValid(String(params.body.activityId))) {
        const err = new Error('Invalid BFHL activity selection.');
        (err as any).statusCode = 400;
        throw err;
      }
      activityDoc = await Activity.findById(String(params.body.activityId)).lean();
      if (!activityDoc || !activityDoc.isActive) {
        const err = new Error('Selected BFHL activity was not found or is inactive.');
        (err as any).statusCode = 404;
        throw err;
      }
    }

    // Check duplicate RFI number within the project
    const confirmDuplicate =
      params.body.confirmDuplicate === true ||
      String(params.body.confirmDuplicate || '').toLowerCase() === 'true';
    const dupCheck = await this.checkDuplicateRfiNumber({
      projectId: project._id.toString(),
      rfiNumber,
    });
    if (dupCheck.isDuplicate && !confirmDuplicate) {
      const err = new Error(
        `An RFI with number "${dupCheck.existingRfi?.rfiNumber}" already exists in BFHL-NH12 (${dupCheck.existingRfi?.submissionDate || ''}). Confirm duplicate override only if intentionally submitting another document with the same number.`
      );
      (err as any).statusCode = 409;
      (err as any).code = 'DUPLICATE_RFI_NUMBER';
      (err as any).existingRfi = dupCheck.existingRfi;
      throw err;
    }

    // Optional direct association to a Daily Progress Submission row (never overwrites entry chainage/side/qty)
    let linkedEntryDoc: any = null;
    if (params.body.linkedWorkEntryId && String(params.body.linkedWorkEntryId).trim()) {
      const targetEntryId = String(params.body.linkedWorkEntryId).trim();
      if (!mongoose.Types.ObjectId.isValid(targetEntryId)) {
        const err = new Error('Invalid linked Daily Work Entry ID.');
        (err as any).statusCode = 400;
        throw err;
      }
      linkedEntryDoc = await DailyWorkEntry.findOne({
        _id: targetEntryId,
        isDeleted: { $ne: true },
      }).exec();
      if (!linkedEntryDoc) {
        const err = new Error('Selected Daily Progress Submission was not found or is archived.');
        (err as any).statusCode = 404;
        throw err;
      }
      if (linkedEntryDoc.projectId.toString() !== project._id.toString()) {
        const err = new Error('Selected Daily Progress Submission belongs to a different project.');
        (err as any).statusCode = 403;
        throw err;
      }
      if (params.user.role === 'team_lead' && linkedEntryDoc.teamLeadId.toString() !== params.user.id) {
        const err = new Error('Forbidden: You can only upload an RFI against your own Daily Progress Submission.');
        (err as any).statusCode = 403;
        throw err;
      }
      if (linkedEntryDoc.rfiId) {
        const existingLinkedRfi = await Rfi.findOne({
          _id: linkedEntryDoc.rfiId,
          isDeleted: { $ne: true },
        }).lean();
        if (existingLinkedRfi) {
          const err = new Error(
            `This Daily Progress Submission already has linked RFI "${existingLinkedRfi.rfiNumber}". Use View/Edit RFI instead of creating a duplicate record.`
          );
          (err as any).statusCode = 409;
          (err as any).code = 'RFI_ALREADY_LINKED_TO_ENTRY';
          (err as any).existingRfi = existingLinkedRfi;
          throw err;
        }
      }
    }

    const confirmMismatch =
      params.body.confirmMismatch === true ||
      String(params.body.confirmMismatch || '').toLowerCase() === 'true';
    const mismatchConfirmationNote = String(params.body.mismatchConfirmationNote || '').trim();

    let comparisonSummary: IRfiComparisonSummary | null = null;
    if (linkedEntryDoc) {
      const comp = compareRfiAgainstWorkEntry({
        rfiFromChainageM: fromCh.metres,
        rfiToChainageM: toCh.metres,
        rfiSide: side,
        rfiActivityId: activityDoc ? String(activityDoc._id) : null,
        workEntry: linkedEntryDoc,
        mismatchConfirmed: confirmMismatch,
        mismatchConfirmationNote,
      });
      if (comp.requiresConfirmation && !confirmMismatch) {
        const err = new Error(
          `RFI details differ from the selected Daily Progress Submission (${comp.mismatchReasons.join(' ')}). Correct the RFI fields or confirm the mismatch explicitly to proceed.`
        );
        (err as any).statusCode = 422;
        (err as any).code = 'RFI_COMPARISON_CONFIRMATION_REQUIRED';
        (err as any).comparisonSummary = comp.summary;
        throw err;
      }
      comparisonSummary = comp.summary;
    }

    // Extract Page-1 preview & metadata cleanly (strictly Page 1 only)
    const clientOcrMeta = parseJsonSafe(params.body.ocrMetadata);
    const extraction = await RfiExtractionService.extractPage1({
      buffer: params.fileBuffer,
      mimeType: normMime,
      fileName: params.originalFileName,
    });

    // Save original full uploaded file + Page-1 PNG preview permanently into MongoDB GridFS
    const savedOriginal = await rfiStorage.saveBuffer({
      buffer: params.fileBuffer,
      fileName: params.originalFileName,
      mimeType: normMime,
      metadata: {
        kind: 'RFI_ORIGINAL',
        projectCode: project.projectCode,
        teamLeadId: params.user.id,
        rfiNumber,
        pageCount: extraction.totalPagesInDocument,
      },
    });

    let savedPreviewId: mongoose.Types.ObjectId | null = null;
    try {
      const previewRes = await rfiStorage.saveBuffer({
        buffer: extraction.previewImageBuffer,
        fileName: `${params.originalFileName}.page1.png`,
        mimeType: 'image/png',
        metadata: {
          kind: 'RFI_PAGE1_PREVIEW',
          originalGridFsFileId: savedOriginal.gridFsFileId,
        },
      });
      savedPreviewId = previewRes.gridFsFileId;

      const confirmedValuesSnapshot = {
        rfiNumber,
        submissionDate: normalizedSubDate,
        inspectionDate,
        requestForInspection,
        activityId: activityDoc ? String(activityDoc._id) : '',
        activityShortName: activityDoc ? activityDoc.shortName : '',
        boqSNo: activityDoc ? activityDoc.boqSNo : '',
        descriptionOfWorks,
        fromChainageM: fromCh.metres,
        toChainageM: toCh.metres,
        fromChainageText: fromCh.text,
        toChainageText: toCh.text,
        side,
      };

      const initialStatus: RfiWorkflowStatus = linkedEntryDoc
        ? linkedEntryDoc.status === 'COMPLETED'
          ? 'WORK_COMPLETED'
          : 'LINKED_TO_WORK'
        : 'SUBMITTED';

      const initialAudit: any[] = [
        {
          action: 'CREATED',
          editedById: new mongoose.Types.ObjectId(params.user.id),
          editedByName: authorName,
          editedByRole: params.user.role,
          reason: 'Initial RFI upload and review confirmation',
          changesSummary: `Uploaded ${params.originalFileName} (${extraction.totalPagesInDocument} page${extraction.totalPagesInDocument === 1 ? '' : 's'}, Page 1 extracted) as RFI ${rfiNumber}`,
          newValues: confirmedValuesSnapshot,
          timestamp: new Date(),
        },
      ];

      if (linkedEntryDoc) {
        initialAudit.push({
          action: 'LINKED_WORK_ENTRY',
          editedById: new mongoose.Types.ObjectId(params.user.id),
          editedByName: authorName,
          editedByRole: params.user.role,
          reason:
            comparisonSummary?.mismatchConfirmed
              ? `Linked with confirmed mismatch: ${comparisonSummary.mismatchConfirmationNote || comparisonSummary.status}`
              : 'Uploaded directly against Daily Progress Submission',
          changesSummary: `Linked submission ${linkedEntryDoc.workDate} ${linkedEntryDoc.activityShortName} (${formatChainagePlus(linkedEntryDoc.fromChainageM)} → ${formatChainagePlus(linkedEntryDoc.toChainageM)}, ${linkedEntryDoc.side}) [${comparisonSummary?.status || 'NOT_APPLICABLE'}]`,
          newValues: {
            workEntryId: linkedEntryDoc._id.toString(),
            comparisonStatus: comparisonSummary?.status || 'NOT_APPLICABLE',
            mismatchConfirmed: Boolean(comparisonSummary?.mismatchConfirmed),
          },
          timestamp: new Date(),
        });
      }

      const rfi = new Rfi({
        projectId: project._id,
        teamLeadId: new mongoose.Types.ObjectId(params.user.id),
        teamLeadName: authorName,
        createdById: new mongoose.Types.ObjectId(params.user.id),
        rfiNumber,
        rfiNumberNormalized: normalizeRfiNumber(rfiNumber),
        originalRfiNumber: rfiNumber,
        rfiWbsReference: rfiNumber,
        submissionDate: normalizedSubDate,
        inspectionDate,
        requestForInspection,
        activityId: activityDoc ? activityDoc._id : null,
        activityShortName: activityDoc ? activityDoc.shortName : '',
        boqSNo: activityDoc ? activityDoc.boqSNo : '',
        descriptionOfWorks,
        fromChainageM: fromCh.metres,
        toChainageM: toCh.metres,
        fromChainageText: fromCh.text,
        toChainageText: toCh.text,
        side,
        status: initialStatus,
        linkedWorkEntryId: linkedEntryDoc ? linkedEntryDoc._id : null,
        linkedWorkEntryIds: linkedEntryDoc ? [linkedEntryDoc._id] : [],
        correctedFields: confirmedValuesSnapshot,
        comparisonSummary,
        wbsCode: null,
        originalDocument: {
          storageProvider: 'GRIDFS',
          gridFsFileId: savedOriginal.gridFsFileId,
          originalFileName: params.originalFileName,
          mimeType: normMime,
          fileSizeBytes: savedOriginal.fileSizeBytes,
          sha256Hash: savedOriginal.sha256Hash,
          pageCount: extraction.totalPagesInDocument,
          uploadedAt: new Date(),
        },
        previewImage: {
          storageProvider: 'GRIDFS',
          gridFsFileId: savedPreviewId,
          mimeType: 'image/png',
        },
        ocrMetadata: {
          extractionMethod: clientOcrMeta?.extractionMethod || extraction.extractionMethod,
          processedPagesCount: 1,
          totalPagesInDocument: extraction.totalPagesInDocument,
          rawTextPage1: clientOcrMeta?.rawTextPage1 ?? extraction.rawTextPage1,
          overallConfidence: clientOcrMeta?.overallConfidence ?? extraction.overallConfidence,
          fieldConfidences: clientOcrMeta?.fieldConfidences ?? extraction.fieldConfidences,
          lowConfidenceFields: clientOcrMeta?.lowConfidenceFields ?? extraction.lowConfidenceFields,
          warnings: clientOcrMeta?.warnings ?? extraction.warnings,
          extractedFieldsSnapshot: clientOcrMeta?.extractedFieldsSnapshot ?? extraction.fields,
        },
        auditHistory: initialAudit,
        submittedAt: new Date(),
      });

      await rfi.save();

      // Update DailyWorkEntry linkage ONLY (never alters planned/actual chainages, side, or quantities)
      if (linkedEntryDoc) {
        linkedEntryDoc.rfiId = rfi._id;
        linkedEntryDoc.rfiNumber = rfi.rfiNumber;
        await linkedEntryDoc.save();
      }

      return await this.getRfiById(params.user, rfi._id.toString());
    } catch (err) {
      // Rollback GridFS blobs on DB error so storage stays clean
      await rfiStorage.deleteFile(savedOriginal.gridFsFileId);
      if (savedPreviewId) {
        await rfiStorage.deleteFile(savedPreviewId);
      }
      throw err;
    }
  }

  public static async attachLinkedEntries(rfis: any[]) {
    if (rfis.length === 0) return [];
    const allEntryIds = Array.from(
      new Set(rfis.flatMap((r) => (r.linkedWorkEntryIds || []).map((id: any) => String(id))))
    );

    const entryMap = new Map<string, any>();
    if (allEntryIds.length > 0) {
      const entries = await DailyWorkEntry.find({
        _id: { $in: allEntryIds },
        isDeleted: { $ne: true },
      })
        .select(
          '_id workDate activityId activityShortName activityType boqSNo unit side lane fromChainageM toChainageM lengthM plannedQty actualAchievedQty pendingQty status entryStage'
        )
        .sort({ workDate: -1, createdAt: -1 })
        .lean();
      for (const e of entries) {
        entryMap.set(String(e._id), {
          ...e,
          fromChainageText: formatChainagePlus(e.fromChainageM),
          toChainageText: formatChainagePlus(e.toChainageM),
        });
      }
    }

    return rfis.map((r) => {
      const linkedEntries = (r.linkedWorkEntryIds || [])
        .map((id: any) => entryMap.get(String(id)))
        .filter(Boolean);
      const rfiWbsReference = r.rfiWbsReference || r.rfiNumber;
      const originalRfiNumber = r.originalRfiNumber || r.rfiNumber;
      return {
        ...r,
        rfiWbsReference,
        originalRfiNumber,
        linkedEntries,
        linkedEntriesCount: linkedEntries.length,
      };
    });
  }

  public static async listRfis(user: AuthUserPayload, queryParams: Record<string, any>) {
    const project = await this.resolveProject(queryParams.projectId);
    const filter: Record<string, any> = {
      projectId: project._id,
      isDeleted: { $ne: true },
    };

    if (user.role === 'team_lead') {
      filter.teamLeadId = new mongoose.Types.ObjectId(user.id);
    } else if (queryParams.teamLeadId && mongoose.Types.ObjectId.isValid(queryParams.teamLeadId)) {
      filter.teamLeadId = new mongoose.Types.ObjectId(queryParams.teamLeadId);
    }

    if (queryParams.submissionDate) {
      filter.submissionDate = String(queryParams.submissionDate).trim();
    } else if (queryParams.startDate || queryParams.endDate) {
      filter.submissionDate = {};
      if (queryParams.startDate) filter.submissionDate.$gte = String(queryParams.startDate).trim();
      if (queryParams.endDate) filter.submissionDate.$lte = String(queryParams.endDate).trim();
    }

    if (queryParams.side && ['LHS', 'RHS', 'BOTH'].includes(String(queryParams.side).toUpperCase())) {
      filter.side = String(queryParams.side).toUpperCase();
    }

    if (queryParams.activityId && mongoose.Types.ObjectId.isValid(String(queryParams.activityId))) {
      filter.activityId = new mongoose.Types.ObjectId(String(queryParams.activityId));
    }

    if (
      queryParams.status &&
      ['SUBMITTED', 'LINKED_TO_WORK', 'WORK_COMPLETED'].includes(String(queryParams.status))
    ) {
      filter.status = String(queryParams.status);
    }

    if (queryParams.search && String(queryParams.search).trim()) {
      const rawSearch = String(queryParams.search).trim();
      const rx = new RegExp(rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const orClauses: any[] = [
        { rfiNumber: rx },
        { requestForInspection: rx },
        { activityShortName: rx },
        { descriptionOfWorks: rx },
        { fromChainageText: rx },
        { toChainageText: rx },
      ];
      const chM = parseChainageToMetres(rawSearch);
      if (chM !== null) {
        orClauses.push({
          $and: [{ fromChainageM: { $lte: chM } }, { toChainageM: { $gte: chM } }],
        });
      }
      filter.$or = orClauses;
    }

    const page = Math.max(1, Number(queryParams.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(queryParams.limit) || 50));
    const skip = (page - 1) * limit;

    const [rawRfis, total] = await Promise.all([
      Rfi.find(filter)
        .select('-ocrMetadata.rawTextPage1')
        .sort({ submissionDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Rfi.countDocuments(filter),
    ]);

    const items = await this.attachLinkedEntries(rawRfis);

    return {
      rfis: items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  public static async getAuthorizedRfiDoc(user: AuthUserPayload, rfiId: string): Promise<RfiDocument> {
    if (!mongoose.Types.ObjectId.isValid(rfiId)) {
      const err = new Error('Invalid RFI ID.');
      (err as any).statusCode = 400;
      throw err;
    }
    const rfi = await Rfi.findOne({ _id: rfiId, isDeleted: { $ne: true } }).exec();
    if (!rfi) {
      const err = new Error('RFI record not found.');
      (err as any).statusCode = 404;
      throw err;
    }
    if (user.role === 'team_lead' && rfi.teamLeadId.toString() !== user.id) {
      const err = new Error('Forbidden: you can only access your own RFI records.');
      (err as any).statusCode = 403;
      throw err;
    }
    return rfi;
  }

  public static async getRfiById(user: AuthUserPayload, rfiId: string) {
    const rfi = await this.getAuthorizedRfiDoc(user, rfiId);
    const [enriched] = await this.attachLinkedEntries([rfi.toObject()]);
    return enriched;
  }

  public static async updateRfi(
    user: AuthUserPayload,
    rfiId: string,
    body: Record<string, any>
  ) {
    const rfi = await this.getAuthorizedRfiDoc(user, rfiId);

    const editReason = String(body.editReason || '').trim();
    if (editReason.length < 5) {
      const err = new Error('A modification reason (at least 5 characters) is required when editing RFI details.');
      (err as any).statusCode = 400;
      throw err;
    }

    const rfiNumber = body.rfiNumber !== undefined ? String(body.rfiNumber).trim() : rfi.rfiNumber;
    if (!rfiNumber || rfiNumber.length < 2) {
      const err = new Error('RFI Number cannot be empty.');
      (err as any).statusCode = 400;
      throw err;
    }

    const confirmDuplicate =
      body.confirmDuplicate === true ||
      String(body.confirmDuplicate || '').toLowerCase() === 'true';

    if (normalizeRfiNumber(rfiNumber) !== rfi.rfiNumberNormalized) {
      const dup = await this.checkDuplicateRfiNumber({
        projectId: rfi.projectId.toString(),
        rfiNumber,
        excludeRfiId: rfi._id.toString(),
      });
      if (dup.isDuplicate && !confirmDuplicate) {
        const err = new Error(`RFI number "${rfiNumber}" already exists in BFHL-NH12.`);
        (err as any).statusCode = 409;
        (err as any).code = 'DUPLICATE_RFI_NUMBER';
        (err as any).existingRfi = dup.existingRfi;
        throw err;
      }
    }

    const submissionDate =
      body.submissionDate !== undefined
        ? normalizeRfiDateString(String(body.submissionDate)) || String(body.submissionDate).trim()
        : rfi.submissionDate;
    if (!submissionDate) {
      const err = new Error('Submission Date is required.');
      (err as any).statusCode = 400;
      throw err;
    }

    const requestForInspection =
      body.requestForInspection !== undefined
        ? String(body.requestForInspection).trim()
        : rfi.requestForInspection;
    if (!requestForInspection) {
      const err = new Error('Request for Inspection of Works is required.');
      (err as any).statusCode = 400;
      throw err;
    }

    const descriptionOfWorks =
      body.descriptionOfWorks !== undefined
        ? String(body.descriptionOfWorks).trim()
        : rfi.descriptionOfWorks;

    const inspectionDate =
      body.inspectionDate !== undefined
        ? String(body.inspectionDate || '').trim()
          ? normalizeRfiDateString(String(body.inspectionDate)) || String(body.inspectionDate).trim()
          : null
        : rfi.inspectionDate ?? null;

    let fromM = rfi.fromChainageM ?? null;
    let fromText = rfi.fromChainageText || '';
    if (body.fromChainageM !== undefined || body.fromChainage !== undefined) {
      const parsed = parseOptionalChainage(body.fromChainageM ?? body.fromChainage);
      fromM = parsed.metres;
      fromText = parsed.text;
    }

    let toM = rfi.toChainageM ?? null;
    let toText = rfi.toChainageText || '';
    if (body.toChainageM !== undefined || body.toChainage !== undefined) {
      const parsed = parseOptionalChainage(body.toChainageM ?? body.toChainage);
      toM = parsed.metres;
      toText = parsed.text;
    }

    if (fromM !== null && toM !== null && toM <= fromM) {
      const err = new Error(`To Chainage (${toText}) must be greater than From Chainage (${fromText}).`);
      (err as any).statusCode = 400;
      throw err;
    }

    const side = body.side !== undefined ? sanitizeSide(body.side) : rfi.side;

    let activityId = rfi.activityId ?? null;
    let activityShortName = rfi.activityShortName || '';
    let boqSNo = rfi.boqSNo || '';
    if (body.activityId !== undefined) {
      const rawActId = String(body.activityId || '').trim();
      if (!rawActId) {
        activityId = null;
        activityShortName = '';
        boqSNo = '';
      } else {
        if (!mongoose.Types.ObjectId.isValid(rawActId)) {
          const err = new Error('Invalid BFHL activity selection.');
          (err as any).statusCode = 400;
          throw err;
        }
        const act = await Activity.findById(rawActId).lean();
        if (!act || !act.isActive) {
          const err = new Error('Selected BFHL activity was not found or is inactive.');
          (err as any).statusCode = 404;
          throw err;
        }
        activityId = act._id;
        activityShortName = act.shortName;
        boqSNo = act.boqSNo;
      }
    }

    const previousValues = {
      rfiNumber: rfi.rfiNumber,
      submissionDate: rfi.submissionDate,
      inspectionDate: rfi.inspectionDate ?? null,
      requestForInspection: rfi.requestForInspection,
      activityShortName: rfi.activityShortName || '',
      descriptionOfWorks: rfi.descriptionOfWorks,
      fromChainageText: rfi.fromChainageText,
      toChainageText: rfi.toChainageText,
      side: rfi.side,
    };

    const newValues = {
      rfiNumber,
      submissionDate,
      inspectionDate,
      requestForInspection,
      activityShortName,
      descriptionOfWorks,
      fromChainageText: fromText,
      toChainageText: toText,
      side,
    };

    const changedKeys = Object.keys(previousValues).filter(
      (k) => String((previousValues as any)[k] ?? '') !== String((newValues as any)[k] ?? '')
    );

    const confirmMismatchEdit =
      body.confirmMismatch === true ||
      String(body.confirmMismatch || '').toLowerCase() === 'true';
    const mismatchNoteEdit = String(body.mismatchConfirmationNote || '').trim();

    // Recompute comparison summary if this RFI is linked to a primary DailyWorkEntry (never creates a duplicate RFI)
    const primaryWorkEntryId = rfi.linkedWorkEntryId || rfi.linkedWorkEntryIds?.[0] || null;
    let nextComparisonSummary = rfi.comparisonSummary ?? null;
    if (primaryWorkEntryId) {
      const targetEntry = await DailyWorkEntry.findOne({
        _id: primaryWorkEntryId,
        isDeleted: { $ne: true },
      }).lean();
      if (targetEntry) {
        const comp = compareRfiAgainstWorkEntry({
          rfiFromChainageM: fromM,
          rfiToChainageM: toM,
          rfiSide: side,
          rfiActivityId: activityId ? String(activityId) : null,
          workEntry: targetEntry,
          mismatchConfirmed: confirmMismatchEdit,
          mismatchConfirmationNote: mismatchNoteEdit,
        });
        if (comp.requiresConfirmation && !confirmMismatchEdit) {
          const err = new Error(
            `Updated RFI details differ from the linked Daily Progress Submission (${comp.mismatchReasons.join(' ')}). Confirm the mismatch explicitly or align fields.`
          );
          (err as any).statusCode = 422;
          (err as any).code = 'RFI_COMPARISON_CONFIRMATION_REQUIRED';
          (err as any).comparisonSummary = comp.summary;
          throw err;
        }
        nextComparisonSummary = comp.summary;
      }
    }

    rfi.rfiNumber = rfiNumber;
    rfi.rfiNumberNormalized = normalizeRfiNumber(rfiNumber);
    rfi.rfiWbsReference = rfiNumber;
    if (!rfi.originalRfiNumber) {
      rfi.originalRfiNumber = previousValues.rfiNumber;
    }
    rfi.submissionDate = submissionDate;
    rfi.inspectionDate = inspectionDate;
    rfi.requestForInspection = requestForInspection;
    rfi.activityId = activityId;
    rfi.activityShortName = activityShortName;
    rfi.boqSNo = boqSNo;
    rfi.descriptionOfWorks = descriptionOfWorks;
    rfi.fromChainageM = fromM;
    rfi.toChainageM = toM;
    rfi.fromChainageText = fromText;
    rfi.toChainageText = toText;
    rfi.side = side;
    rfi.correctedFields = {
      ...newValues,
      activityId: activityId ? String(activityId) : '',
      boqSNo,
      fromChainageM: fromM,
      toChainageM: toM,
    };
    if (nextComparisonSummary) {
      rfi.comparisonSummary = nextComparisonSummary;
    }

    const actorDoc = await User.findById(user.id).select('fullName username').lean();
    const actorName = actorDoc?.fullName || user.fullName || user.username;

    rfi.auditHistory.push({
      action: 'UPDATED',
      editedById: new mongoose.Types.ObjectId(user.id),
      editedByName: actorName,
      editedByRole: user.role,
      reason: editReason,
      changesSummary:
        changedKeys.length > 0
          ? `Updated fields: ${changedKeys.join(', ')}`
          : 'Re-confirmed RFI details',
      previousValues,
      newValues,
      timestamp: new Date(),
    });

    await rfi.save();

    // Cascade updated RFI number cleanly onto any linked DailyWorkEntry rows
    if (previousValues.rfiNumber !== rfi.rfiNumber && rfi.linkedWorkEntryIds.length > 0) {
      await DailyWorkEntry.updateMany(
        { _id: { $in: rfi.linkedWorkEntryIds } },
        { $set: { rfiNumber: rfi.rfiNumber } }
      );
    }

    return await this.getRfiById(user, rfi._id.toString());
  }

  public static async linkExistingEntryFromPortal(params: {
    user: AuthUserPayload;
    rfiId: string;
    workEntryId: string;
    confirmMismatch?: boolean;
    mismatchConfirmationNote?: string;
  }) {
    const rfi = await this.getAuthorizedRfiDoc(params.user, params.rfiId);
    if (!mongoose.Types.ObjectId.isValid(params.workEntryId)) {
      const err = new Error('Invalid Daily Work Entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const workEntry = await DailyWorkEntry.findOne({
      _id: params.workEntryId,
      isDeleted: { $ne: true },
    }).exec();
    if (!workEntry) {
      const err = new Error('Daily Progress Submission not found.');
      (err as any).statusCode = 404;
      throw err;
    }
    if (workEntry.projectId.toString() !== rfi.projectId.toString()) {
      const err = new Error('Project scope mismatch between RFI and Daily Work Entry.');
      (err as any).statusCode = 403;
      throw err;
    }
    if (params.user.role === 'team_lead' && workEntry.teamLeadId.toString() !== params.user.id) {
      const err = new Error('Forbidden: You can only link your own Daily Progress Submissions.');
      (err as any).statusCode = 403;
      throw err;
    }
    if (workEntry.rfiId && workEntry.rfiId.toString() !== rfi._id.toString()) {
      const existingRfi = await Rfi.findOne({ _id: workEntry.rfiId, isDeleted: { $ne: true } })
        .select('_id rfiNumber')
        .lean();
      const err = new Error(
        `This submission is already linked to RFI "${existingRfi?.rfiNumber || workEntry.rfiNumber || workEntry.rfiId}".`
      );
      (err as any).statusCode = 409;
      (err as any).code = 'RFI_ALREADY_LINKED_TO_ENTRY';
      (err as any).existingRfi = existingRfi;
      throw err;
    }

    const comp = compareRfiAgainstWorkEntry({
      rfiFromChainageM: rfi.fromChainageM ?? null,
      rfiToChainageM: rfi.toChainageM ?? null,
      rfiSide: (rfi.side as any) || '',
      rfiActivityId: rfi.activityId ? String(rfi.activityId) : null,
      workEntry,
      mismatchConfirmed: params.confirmMismatch,
      mismatchConfirmationNote: params.mismatchConfirmationNote,
    });

    if (comp.requiresConfirmation && !params.confirmMismatch) {
      const err = new Error(
        `RFI details differ from this Daily Progress Submission (${comp.mismatchReasons.join(' ')}). Confirm explicitly to link.`
      );
      (err as any).statusCode = 422;
      (err as any).code = 'RFI_COMPARISON_CONFIRMATION_REQUIRED';
      (err as any).comparisonSummary = comp.summary;
      throw err;
    }

    workEntry.rfiId = rfi._id;
    workEntry.rfiNumber = rfi.rfiNumber;
    await workEntry.save();

    if (!rfi.linkedWorkEntryId) {
      rfi.linkedWorkEntryId = workEntry._id;
    }
    if (!rfi.comparisonSummary) {
      rfi.comparisonSummary = comp.summary;
    }
    if (!rfi.linkedWorkEntryIds.some((id) => id.toString() === workEntry._id.toString())) {
      rfi.linkedWorkEntryIds.push(workEntry._id);
    }

    await this.recomputeRfiWorkStatus(rfi);

    const actorDoc = await User.findById(params.user.id).select('fullName username').lean();
    const actorName = actorDoc?.fullName || params.user.fullName || params.user.username;
    rfi.auditHistory.push({
      action: 'LINKED_WORK_ENTRY',
      editedById: new mongoose.Types.ObjectId(params.user.id),
      editedByName: actorName,
      editedByRole: params.user.role,
      reason: comp.summary.mismatchConfirmed
        ? `Linked with confirmed mismatch: ${comp.summary.mismatchConfirmationNote || comp.summary.status}`
        : 'Linked existing RFI to Daily Progress Submission',
      changesSummary: `Linked ${workEntry.workDate} ${workEntry.activityShortName} (${formatChainagePlus(workEntry.fromChainageM)} → ${formatChainagePlus(workEntry.toChainageM)}, ${workEntry.side}) [${comp.summary.status}]`,
      newValues: {
        workEntryId: workEntry._id.toString(),
        comparisonStatus: comp.summary.status,
      },
      timestamp: new Date(),
    });
    await rfi.save();

    return await this.getRfiById(params.user, rfi._id.toString());
  }

  public static async linkWorkEntryToRfi(params: {
    rfiId: string | mongoose.Types.ObjectId;
    workEntryId: mongoose.Types.ObjectId;
    workDate: string;
    activityShortName: string;
    fromChainageText: string;
    toChainageText: string;
    actor: AuthUserPayload;
  }): Promise<void> {
    const rfi = await Rfi.findById(params.rfiId).exec();
    if (!rfi) return;

    const already = rfi.linkedWorkEntryIds.some((id) => id.toString() === params.workEntryId.toString());
    if (!already) {
      rfi.linkedWorkEntryIds.push(params.workEntryId);
    }

    await this.recomputeRfiWorkStatus(rfi);

    const actorDoc = await User.findById(params.actor.id).select('fullName username').lean();
    const actorName = actorDoc?.fullName || params.actor.fullName || params.actor.username;

    rfi.auditHistory.push({
      action: 'LINKED_WORK_ENTRY',
      editedById: new mongoose.Types.ObjectId(params.actor.id),
      editedByName: actorName,
      editedByRole: params.actor.role,
      reason: 'Linked Daily Work Entry created from RFI',
      changesSummary: `Linked ${params.workDate} ${params.activityShortName} (${params.fromChainageText} → ${params.toChainageText})`,
      newValues: {
        workEntryId: params.workEntryId.toString(),
        status: rfi.status,
      },
      timestamp: new Date(),
    });

    await rfi.save();
  }

  public static async syncRfiStatusForEntry(rfiId: mongoose.Types.ObjectId | string | null | undefined) {
    if (!rfiId) return;
    const rfi = await Rfi.findById(rfiId).exec();
    if (!rfi) return;
    const changed = await this.recomputeRfiWorkStatus(rfi);
    if (changed) {
      await rfi.save();
    }
  }

  private static async recomputeRfiWorkStatus(rfi: RfiDocument): Promise<boolean> {
    const prev = rfi.status;
    const activeEntries = await DailyWorkEntry.find({
      _id: { $in: rfi.linkedWorkEntryIds },
      isDeleted: { $ne: true },
    })
      .select('status')
      .lean();

    let next: RfiWorkflowStatus = 'SUBMITTED';
    if (activeEntries.length > 0) {
      const allCompleted = activeEntries.every((e) => e.status === 'COMPLETED');
      next = allCompleted ? 'WORK_COMPLETED' : 'LINKED_TO_WORK';
    }
    rfi.status = next;
    return prev !== next;
  }

  public static async getFileStreamInfo(
    user: AuthUserPayload,
    rfiId: string,
    kind: 'document' | 'preview'
  ) {
    const rfi = await this.getAuthorizedRfiDoc(user, rfiId);

    const fileId =
      kind === 'preview' && rfi.previewImage?.gridFsFileId
        ? rfi.previewImage.gridFsFileId
        : rfi.originalDocument.gridFsFileId;

    const mimeType =
      kind === 'preview' && rfi.previewImage?.gridFsFileId
        ? rfi.previewImage.mimeType || 'image/png'
        : rfi.originalDocument.mimeType;

    const fileName =
      kind === 'preview' && rfi.previewImage?.gridFsFileId
        ? `${rfi.originalDocument.originalFileName}.page1.png`
        : rfi.originalDocument.originalFileName;

    const exists = await rfiStorage.exists(fileId);
    if (!exists) {
      const err = new Error('Stored RFI document binary was not found in GridFS.');
      (err as any).statusCode = 404;
      throw err;
    }

    return {
      stream: rfiStorage.openDownloadStream(fileId),
      mimeType,
      fileName,
    };
  }
}
