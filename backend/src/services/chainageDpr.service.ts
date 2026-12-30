import mongoose from 'mongoose';
import {
  Activity,
  ChecklistTemplate,
  DailyWorkEntry,
  QualityInspectionChecklist,
  User,
  WorkEntryAuditLog,
  WorkPhoto,
} from '../models';
import { ActivityUnit, BFHL_DPR_ACTIVITY_MAPPINGS } from '../data/bfhlBoqSeed';
import {
  mergeIntervalsTotalLengthM,
  parseExecutiveFilters,
} from './adminDashboard.service';
import { getIndiaBusinessDateStr, WorkEntryService } from './workEntry.service';
import { formatChainageKmText, getPrecisionForUnit, roundToPrecision } from '../utils/quantityCalculator';

const ALL_UNITS: ActivityUnit[] = ['Sqmt', 'Cum', 'MT'];

const VALID_WORK_STATUSES = ['PLANNED', 'PARTIALLY_COMPLETED', 'COMPLETED', 'PENDING'];
const VALID_GPS_STATUSES = [
  'VERIFIED',
  'PENDING_ALIGNMENT',
  'REJECTED',
  'OUT_OF_RANGE_TESTING_ONLY',
  'UNAVAILABLE',
];
const VALID_PHOTO_STATUSES = ['COMPLETE', 'PARTIAL', 'MISSING'];
const VALID_CHECKLIST_STATUSES = ['VERIFIED', 'PENDING', 'NOT_REQUIRED'];

export interface ChainageSearchParsed {
  metresPoint: number | null;
  metresRange: [number, number] | null;
  textQuery: string;
}

export function parseSmartChainageSearch(raw: string | undefined): ChainageSearchParsed {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  if (!cleaned) {
    return { metresPoint: null, metresRange: null, textQuery: '' };
  }

  const normalized = cleaned.replace(/^ch\.?\s*/i, '').trim();

  // Range e.g. "191+700 - 191+900" or "191.7-191.9" or "191700-191900"
  const rangeMatch = normalized.match(
    /^(\d+(?:\+\d{1,3}|\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\+\d{1,3}|\.\d+)?)$/i
  );
  const tokenToMetres = (tok: string): number | null => {
    const plus = tok.match(/^(\d+)\+(\d{1,3})$/);
    if (plus) {
      return Number(plus[1]) * 1000 + Number(plus[2].padEnd(3, '0'));
    }
    const n = Number(tok);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (n >= 100000 && Number.isInteger(n)) return n;
    if (n >= 100 && n <= 350) return Math.round(n * 1000);
    return null;
  };

  if (rangeMatch) {
    const a = tokenToMetres(rangeMatch[1]);
    const b = tokenToMetres(rangeMatch[2]);
    if (a !== null && b !== null) {
      return {
        metresPoint: null,
        metresRange: [Math.min(a, b), Math.max(a, b)],
        textQuery: cleaned,
      };
    }
  }

  const singleM = tokenToMetres(normalized);
  if (singleM !== null) {
    return { metresPoint: singleM, metresRange: null, textQuery: cleaned };
  }

  return { metresPoint: null, metresRange: null, textQuery: cleaned };
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function deriveEntryEnrichment(
  entry: any,
  act: any,
  tl: any,
  photos: any[],
  checklistDoc: any
) {
  const unit = (act?.unit || entry.unit || 'Sqmt') as ActivityUnit;
  const prec = getPrecisionForUnit(unit);

  const beforeUploaded = photos.filter(
    (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED'
  );
  const afterUploaded = photos.filter(
    (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
  );
  const beforeUnavail = photos.find(
    (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'NOT_AVAILABLE'
  );
  const afterUnavail = photos.find(
    (p) => p.photoType === 'AFTER' && p.uploadStatus === 'NOT_AVAILABLE'
  );

  const beforeSatisfied = beforeUploaded.length > 0 || Boolean(beforeUnavail);
  const afterSatisfied = afterUploaded.length > 0 || Boolean(afterUnavail);

  const beforePhotoStatus: 'UPLOADED' | 'NOT_AVAILABLE' | 'MISSING' =
    beforeUploaded.length > 0
      ? 'UPLOADED'
      : beforeUnavail
      ? 'NOT_AVAILABLE'
      : 'MISSING';
  const afterPhotoStatus: 'UPLOADED' | 'NOT_AVAILABLE' | 'MISSING' =
    afterUploaded.length > 0
      ? 'UPLOADED'
      : afterUnavail
      ? 'NOT_AVAILABLE'
      : 'MISSING';

  const photoStatus: 'COMPLETE' | 'PARTIAL' | 'MISSING' =
    beforeSatisfied && afterSatisfied
      ? 'COMPLETE'
      : beforeSatisfied || afterSatisfied
      ? 'PARTIAL'
      : 'MISSING';

  const uploadedPhotos = [...afterUploaded, ...beforeUploaded];
  let gpsStatus:
    | 'VERIFIED'
    | 'PENDING_ALIGNMENT'
    | 'REJECTED'
    | 'OUT_OF_RANGE_TESTING_ONLY'
    | 'UNAVAILABLE' = 'UNAVAILABLE';
  if (uploadedPhotos.some((p) => p.gpsVerification?.verificationResult === 'REJECTED')) {
    gpsStatus = 'REJECTED';
  } else if (
    uploadedPhotos.some(
      (p) => p.gpsVerification?.verificationResult === 'OUT_OF_RANGE_TESTING_ONLY'
    )
  ) {
    gpsStatus = 'OUT_OF_RANGE_TESTING_ONLY';
  } else if (
    uploadedPhotos.some((p) => p.gpsVerification?.verificationResult === 'VERIFIED')
  ) {
    gpsStatus = 'VERIFIED';
  } else if (
    uploadedPhotos.some(
      (p) => p.gpsVerification?.verificationResult === 'PENDING_ALIGNMENT'
    ) ||
    entry.hasGps
  ) {
    gpsStatus = 'PENDING_ALIGNMENT';
  }

  // Primary real GPS coordinates priority: AFTER photo -> BEFORE photo -> DailyWorkEntry.hasGps
  const afterGps = afterUploaded.find(
    (p) =>
      typeof p.gpsLocation?.latitude === 'number' &&
      typeof p.gpsLocation?.longitude === 'number'
  );
  const beforeGps = beforeUploaded.find(
    (p) =>
      typeof p.gpsLocation?.latitude === 'number' &&
      typeof p.gpsLocation?.longitude === 'number'
  );
  const primaryGpsPhoto = afterGps || beforeGps || null;

  const primaryGps = primaryGpsPhoto
    ? {
        latitude: primaryGpsPhoto.gpsLocation.latitude,
        longitude: primaryGpsPhoto.gpsLocation.longitude,
        accuracyM: primaryGpsPhoto.gpsLocation.accuracyM ?? null,
        source: primaryGpsPhoto.photoType === 'AFTER' ? 'AFTER_PHOTO' : 'BEFORE_PHOTO',
        matchedChainageM: primaryGpsPhoto.gpsVerification?.matchedChainageM ?? null,
        matchedChainageText: primaryGpsPhoto.gpsVerification?.matchedChainageText ?? null,
        distanceFromAlignmentM:
          primaryGpsPhoto.gpsVerification?.distanceFromAlignmentM ?? null,
        verificationResult:
          primaryGpsPhoto.gpsVerification?.verificationResult || 'PENDING_ALIGNMENT',
        verificationNote: primaryGpsPhoto.gpsVerification?.verificationNote || '',
      }
    : entry.hasGps &&
      typeof entry.gpsCoordinates?.latitude === 'number' &&
      typeof entry.gpsCoordinates?.longitude === 'number'
    ? {
        latitude: entry.gpsCoordinates.latitude,
        longitude: entry.gpsCoordinates.longitude,
        accuracyM: null,
        source: 'ENTRY_GPS',
        matchedChainageM: null,
        matchedChainageText: null,
        distanceFromAlignmentM: null,
        verificationResult: 'PENDING_ALIGNMENT',
        verificationNote: 'Device GPS recorded on work entry.',
      }
    : null;

  const checklistRequired = Boolean(act?.checklistTemplateKey);
  const checklistCompleted = Boolean(
    checklistDoc ? checklistDoc.isCompleted : entry.hasCompletedChecklist
  );
  const checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED' = !checklistRequired
    ? checklistCompleted
      ? 'VERIFIED'
      : 'NOT_REQUIRED'
    : checklistCompleted
    ? 'VERIFIED'
    : 'PENDING';

  const fromM = entry.fromChainageM;
  const toM = entry.toChainageM;
  const lengthM =
    typeof fromM === 'number' && typeof toM === 'number' && toM > fromM
      ? toM - fromM
      : entry.lengthM || 0;

  return {
    _id: String(entry._id),
    workDate: entry.workDate,
    boqSNo: entry.boqSNo || act?.boqSNo || '',
    activityId: String(entry.activityId),
    activityShortName: act?.shortName || entry.activityShortName || '',
    activityType: (act?.activityType || entry.activityType || 'Main') as
      | 'Main'
      | 'Miscellaneous',
    unit,
    measurementFormula: entry.measurementFormula,
    side: entry.side,
    lane: entry.lane,
    fromChainageM: fromM,
    toChainageM: toM,
    lengthM,
    widthM: entry.widthM ?? entry.actualWidthM ?? entry.plannedWidthM ?? null,
    depthM: entry.depthM ?? entry.actualDepthM ?? entry.plannedDepthM ?? null,
    plannedFromChainageM: entry.plannedFromChainageM ?? fromM,
    plannedToChainageM: entry.plannedToChainageM ?? toM,
    plannedLengthM: entry.plannedLengthM ?? lengthM,
    plannedWidthM: entry.plannedWidthM ?? null,
    plannedDepthM: entry.plannedDepthM ?? null,
    plannedQty: roundToPrecision(entry.plannedQty || 0, prec),
    plannedRemarks: entry.plannedRemarks || '',
    plannedSubmittedAt: entry.plannedSubmittedAt || null,
    actualFromChainageM: entry.actualFromChainageM ?? null,
    actualToChainageM: entry.actualToChainageM ?? null,
    actualLengthM: entry.actualLengthM ?? null,
    actualWidthM: entry.actualWidthM ?? null,
    actualDepthM: entry.actualDepthM ?? null,
    actualAchievedQty: roundToPrecision(entry.actualAchievedQty || 0, prec),
    actualRemarks: entry.actualRemarks || '',
    actualSubmittedAt: entry.actualSubmittedAt || null,
    pendingQty: roundToPrecision(entry.pendingQty || 0, prec),
    achievementPercent: Number(entry.achievementPercent || 0),
    varianceQty:
      entry.varianceQty !== null && entry.varianceQty !== undefined
        ? roundToPrecision(Number(entry.varianceQty), prec)
        : null,
    remarks: entry.actualRemarks || entry.plannedRemarks || entry.remarks || '',
    entryStage: entry.entryStage,
    status: entry.status,
    source: entry.source || 'TEAM_LEAD_INPUT',
    sourceTeamLeadLabel: entry.sourceTeamLeadLabel || null,
    dprActivityLabel: entry.dprActivityLabel || null,
    thicknessMm: entry.thicknessMm ?? null,
    sourceFileName: entry.sourceFileName || null,
    sourceRowNumber: entry.sourceRowNumber ?? null,
    reconciliationStatus: entry.reconciliationStatus || 'UNAMBIGUOUS',
    quantityWarning: entry.quantityWarning || null,
    isHistoricalExcelImport: entry.source === 'EXCEL_IMPORT',
    teamLeadId: String(entry.teamLeadId?._id || entry.teamLeadId),
    teamLeadName:
      entry.source === 'EXCEL_IMPORT'
        ? entry.sourceTeamLeadLabel || 'Excel DPR Import'
        : tl?.fullName || entry.teamLeadId?.fullName || 'Team Lead',
    teamLeadUsername:
      entry.source === 'EXCEL_IMPORT'
        ? 'excel.import'
        : tl?.username || entry.teamLeadId?.username || '',
    gpsStatus,
    primaryGps,
    photoStatus,
    beforePhotoStatus,
    afterPhotoStatus,
    beforePhotoCount: beforeUploaded.length,
    afterPhotoCount: afterUploaded.length,
    totalUploadedPhotos: beforeUploaded.length + afterUploaded.length,
    beforeUnavailableReason: beforeUnavail?.unavailableReason || null,
    afterUnavailableReason: afterUnavail?.unavailableReason || null,
    checklistStatus,
    checklistTemplateKey: act?.checklistTemplateKey || checklistDoc?.checklistType || null,
    checklistIsCompleted: checklistCompleted,
    requiresQARecheck: Boolean(entry.requiresQARecheck),
    editCount: entry.editCount || 0,
    isDeleted: Boolean(entry.isDeleted),
    deletedAt: entry.deletedAt || null,
    deletionReason: entry.deletionReason || null,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

export class ChainageDprService {
  /**
   * Admin Chainage Logs Register:
   * Server-side filtered, sortable & paginated list supporting ACTIVE / DELETED / ALL records,
   * smart chainage search (193+400 & 193400 & text), compliance filters, and counts.
   */
  public static async listChainageLogs(rawQuery: Record<string, any>) {
    const baseFilters = parseExecutiveFilters(rawQuery);
    const project = await WorkEntryService.resolveProject();
    const activities = await Activity.find({ isActive: true })
      .sort({ displayOrder: 1 })
      .lean();
    const activityMap = new Map(activities.map((a) => [a._id.toString(), a]));

    const activeTeamLeads = await User.find({ role: 'team_lead', status: 'active' })
      .select('fullName username email status')
      .sort({ fullName: 1 })
      .lean();
    const allUsers = await User.find({})
      .select('fullName username email role')
      .lean();
    const userMap = new Map(allUsers.map((u) => [u._id.toString(), u]));

    const matchStage: Record<string, any> = {};
    if (baseFilters.startDate || baseFilters.endDate) {
      matchStage.workDate = {};
      if (baseFilters.startDate) matchStage.workDate.$gte = baseFilters.startDate;
      if (baseFilters.endDate) matchStage.workDate.$lte = baseFilters.endDate;
    }
    if (baseFilters.activityId) {
      matchStage.activityId = new mongoose.Types.ObjectId(baseFilters.activityId);
    } else if (baseFilters.activityType) {
      matchStage.activityType = baseFilters.activityType;
    }
    if (baseFilters.side) matchStage.side = baseFilters.side;
    if (baseFilters.lane) matchStage.lane = baseFilters.lane;
    if (baseFilters.teamLeadId) {
      matchStage.teamLeadId = new mongoose.Types.ObjectId(baseFilters.teamLeadId);
    }

    const workStatusParam =
      typeof rawQuery.status === 'string' && VALID_WORK_STATUSES.includes(rawQuery.status)
        ? rawQuery.status
        : undefined;
    if (workStatusParam) {
      matchStage.status = workStatusParam;
    }

    if (
      typeof rawQuery.source === 'string' &&
      ['TEAM_LEAD_INPUT', 'EXCEL_IMPORT', 'ADMIN_CORRECTION'].includes(rawQuery.source.trim())
    ) {
      matchStage.source = rawQuery.source.trim();
    }

    const searchParsed = parseSmartChainageSearch(rawQuery.search);
    if (searchParsed.metresPoint !== null) {
      const m = searchParsed.metresPoint;
      matchStage.$or = [
        { fromChainageM: { $lte: m }, toChainageM: { $gte: m } },
        { plannedFromChainageM: { $lte: m }, plannedToChainageM: { $gte: m } },
      ];
    } else if (searchParsed.metresRange !== null) {
      const [rFrom, rTo] = searchParsed.metresRange;
      matchStage.$or = [
        { fromChainageM: { $lte: rTo }, toChainageM: { $gte: rFrom } },
        { plannedFromChainageM: { $lte: rTo }, plannedToChainageM: { $gte: rFrom } },
      ];
    } else if (searchParsed.textQuery) {
      const rx = new RegExp(escapeRegex(searchParsed.textQuery), 'i');
      const matchingTlIds = allUsers
        .filter((u) => rx.test(u.fullName) || rx.test(u.username))
        .map((u) => u._id);
      matchStage.$or = [
        { activityShortName: rx },
        { boqSNo: rx },
        { boqDescription: rx },
        { plannedRemarks: rx },
        { actualRemarks: rx },
        { remarks: rx },
        { deletionReason: rx },
        ...(matchingTlIds.length > 0 ? [{ teamLeadId: { $in: matchingTlIds } }] : []),
      ];
    }

    const recordScopeRaw = String(rawQuery.recordScope || rawQuery.includeDeleted || 'ACTIVE').toUpperCase();
    const recordScope: 'ACTIVE' | 'DELETED' | 'ALL' =
      recordScopeRaw === 'DELETED' || recordScopeRaw === 'TRUE_ONLY_DELETED'
        ? 'DELETED'
        : recordScopeRaw === 'ALL' || recordScopeRaw === 'TRUE'
        ? 'ALL'
        : 'ACTIVE';

    const gpsStatusFilter =
      typeof rawQuery.gpsStatus === 'string' && VALID_GPS_STATUSES.includes(rawQuery.gpsStatus)
        ? rawQuery.gpsStatus
        : undefined;
    const photoStatusFilter =
      typeof rawQuery.photoStatus === 'string' &&
      VALID_PHOTO_STATUSES.includes(rawQuery.photoStatus)
        ? rawQuery.photoStatus
        : undefined;
    const checklistStatusFilter =
      typeof rawQuery.checklistStatus === 'string' &&
      VALID_CHECKLIST_STATUSES.includes(rawQuery.checklistStatus)
        ? rawQuery.checklistStatus
        : undefined;

    // Fetch DB-filtered records, then enrich with photos & checklists for exact compliance filters + dynamic sorting
    const candidates = await DailyWorkEntry.find(matchStage).lean();
    const candidateIds = candidates.map((c) => c._id);

    const [photos, checklists] =
      candidateIds.length > 0
        ? await Promise.all([
            WorkPhoto.find({ workEntryId: { $in: candidateIds } }).lean(),
            QualityInspectionChecklist.find({ workEntryId: { $in: candidateIds } })
              .select('workEntryId checklistType isCompleted')
              .lean(),
          ])
        : [[], []];

    const photosByEntry = new Map<string, any[]>();
    for (const p of photos) {
      const k = String(p.workEntryId);
      if (!photosByEntry.has(k)) photosByEntry.set(k, []);
      photosByEntry.get(k)!.push(p);
    }
    const checklistByEntry = new Map<string, any>();
    for (const c of checklists) {
      checklistByEntry.set(String(c.workEntryId), c);
    }

    const enrichedAll = candidates.map((c) =>
      deriveEntryEnrichment(
        c,
        activityMap.get(String(c.activityId)),
        userMap.get(String(c.teamLeadId)),
        photosByEntry.get(String(c._id)) || [],
        checklistByEntry.get(String(c._id))
      )
    );

    // Apply compliance filters first so active/deleted counts stay accurate under compliance filters
    const complianceFiltered = enrichedAll.filter((r) => {
      if (gpsStatusFilter && r.gpsStatus !== gpsStatusFilter) return false;
      if (photoStatusFilter && r.photoStatus !== photoStatusFilter) return false;
      if (checklistStatusFilter && r.checklistStatus !== checklistStatusFilter) return false;
      return true;
    });

    const totalActive = complianceFiltered.filter((r) => !r.isDeleted).length;
    const totalDeleted = complianceFiltered.filter((r) => r.isDeleted).length;

    const scopedRecords = complianceFiltered.filter((r) => {
      if (recordScope === 'ACTIVE') return !r.isDeleted;
      if (recordScope === 'DELETED') return r.isDeleted;
      return true;
    });

    // Server-side dynamic sorting
    const allowedSortFields = new Set([
      'workDate',
      'fromChainageM',
      'plannedQty',
      'actualAchievedQty',
      'pendingQty',
      'achievementPercent',
      'status',
      'updatedAt',
      'createdAt',
    ]);
    const sortBy =
      typeof rawQuery.sortBy === 'string' && allowedSortFields.has(rawQuery.sortBy)
        ? rawQuery.sortBy
        : 'workDate';
    const sortOrder: 'asc' | 'desc' = rawQuery.sortOrder === 'asc' ? 'asc' : 'desc';
    const dir = sortOrder === 'asc' ? 1 : -1;

    scopedRecords.sort((a: any, b: any) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (typeof av === 'number' && typeof bv === 'number') {
        if (av !== bv) return (av - bv) * dir;
      } else {
        const as = av ? String(av) : '';
        const bs = bv ? String(bv) : '';
        const cmp = as.localeCompare(bs);
        if (cmp !== 0) return cmp * dir;
      }
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });

    const page = Math.max(1, Number(rawQuery.page) || 1);
    const limit = Math.min(5000, Math.max(1, Number(rawQuery.limit) || 25));
    const totalMatching = scopedRecords.length;
    const totalPages = Math.max(1, Math.ceil(totalMatching / limit));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * limit;
    const pagedRecords = scopedRecords.slice(startIdx, startIdx + limit);

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
        laneOptions: project.laneOptions,
      },
      records: pagedRecords,
      counts: {
        totalActive,
        totalDeleted,
        totalAll: complianceFiltered.length,
        totalMatching,
      },
      pagination: {
        page: safePage,
        limit,
        total: totalMatching,
        totalPages,
      },
      sorting: {
        sortBy,
        sortOrder,
      },
      recordScope,
      activitiesFilterOptions: activities.map((a) => ({
        _id: a._id.toString(),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        activityType: a.activityType,
        unit: a.unit,
      })),
      teamLeadsFilterOptions: activeTeamLeads.map((tl) => ({
        _id: tl._id.toString(),
        fullName: tl.fullName,
        username: tl.username,
      })),
      appliedFilters: {
        ...baseFilters,
        status: workStatusParam,
        gpsStatus: gpsStatusFilter,
        photoStatus: photoStatusFilter,
        checklistStatus: checklistStatusFilter,
        recordScope,
        search: searchParsed.textQuery || undefined,
      },
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Complete Work Entry Detail View for Admin:
   * Returns Basic Work Info, Separate Morning Planned & Evening Actual measurements,
   * Before/After Photos & GPS Verification, Quality Checklist items, and full Audit History.
   */
  public static async getChainageLogDetail(workEntryId: string) {
    if (!mongoose.Types.ObjectId.isValid(workEntryId)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(workEntryId)
      .populate('teamLeadId', 'fullName username email phone')
      .populate('createdById', 'fullName username email role')
      .populate('lastEditedById', 'fullName username email role')
      .populate('deletedById', 'fullName username email role')
      .populate('checklistLastRevisedById', 'fullName username email role')
      .lean();

    if (!entry) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    const [activity, photos, checklist, auditLogs] = await Promise.all([
      Activity.findById(entry.activityId).lean(),
      WorkPhoto.find({ workEntryId: entry._id })
        .populate('uploadedById', 'fullName username role')
        .sort({ photoType: 1, createdAt: 1 })
        .lean(),
      QualityInspectionChecklist.findOne({ workEntryId: entry._id }).lean(),
      WorkEntryAuditLog.find({ workEntryId: entry._id })
        .sort({ editedAt: -1 })
        .lean(),
    ]);

    const checklistTemplate = activity?.checklistTemplateKey
      ? await ChecklistTemplate.findOne({
          templateKey: activity.checklistTemplateKey.toUpperCase(),
        }).lean()
      : null;

    const beforeUploaded = photos.filter(
      (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED'
    );
    const afterUploaded = photos.filter(
      (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
    );
    const beforeUnavailable = photos.find(
      (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'NOT_AVAILABLE'
    );
    const afterUnavailable = photos.find(
      (p) => p.photoType === 'AFTER' && p.uploadStatus === 'NOT_AVAILABLE'
    );

    const summaryRow = deriveEntryEnrichment(
      entry,
      activity,
      entry.teamLeadId,
      photos,
      checklist
    );

    const tlPop = entry.teamLeadId as any;
    const editorPop = entry.lastEditedById as any;
    const deletedByPop = entry.deletedById as any;

    return {
      summary: summaryRow,
      basicInfo: {
        _id: String(entry._id),
        workDate: entry.workDate,
        boqSNo: entry.boqSNo,
        activityId: String(entry.activityId),
        activityName: activity?.shortName || entry.activityShortName,
        activityType: entry.activityType,
        boqDescription: activity?.boqDescription || entry.boqDescription,
        boqTargetQty: activity?.boqTargetQty ?? null,
        unit: entry.unit,
        measurementFormula: entry.measurementFormula,
        side: entry.side,
        lane: entry.lane,
        status: entry.status,
        entryStage: entry.entryStage,
        source: (entry as any).source || 'TEAM_LEAD_INPUT',
        dprActivityLabel: (entry as any).dprActivityLabel || null,
        thicknessMm: (entry as any).thicknessMm ?? null,
        sourceFileName: (entry as any).sourceFileName || null,
        sourceRowNumber: (entry as any).sourceRowNumber ?? null,
        teamLead: {
          _id: String(tlPop?._id || entry.teamLeadId),
          fullName:
            (entry as any).source === 'EXCEL_IMPORT'
              ? (entry as any).sourceTeamLeadLabel || 'Excel DPR Import'
              : tlPop?.fullName || 'Team Lead',
          username: (entry as any).source === 'EXCEL_IMPORT' ? 'excel.import' : tlPop?.username || '',
          email: (entry as any).source === 'EXCEL_IMPORT' ? '' : tlPop?.email || '',
        },
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        isDeleted: Boolean(entry.isDeleted),
        deletedAt: entry.deletedAt || null,
        deletedBy: deletedByPop
          ? {
              fullName: deletedByPop.fullName,
              username: deletedByPop.username,
              role: deletedByPop.role,
            }
          : null,
        deletionReason: entry.deletionReason || null,
        lastEditedAt: entry.lastEditedAt || null,
        lastEditedBy: editorPop
          ? {
              fullName: editorPop.fullName,
              username: editorPop.username,
              role: editorPop.role,
            }
          : null,
        editCount: entry.editCount || 0,
      },
      morningPlanned: {
        fromChainageM: entry.plannedFromChainageM,
        toChainageM: entry.plannedToChainageM,
        lengthM: entry.plannedLengthM,
        widthM: entry.plannedWidthM ?? null,
        depthM: entry.plannedDepthM ?? null,
        plannedQty: summaryRow.plannedQty,
        unit: entry.unit,
        remarks: entry.plannedRemarks || '',
        submittedAt: entry.plannedSubmittedAt || entry.createdAt,
      },
      eveningActual: {
        hasActualSubmission: entry.entryStage === 'COMPLETED' || Boolean(entry.actualSubmittedAt),
        fromChainageM: entry.actualFromChainageM ?? null,
        toChainageM: entry.actualToChainageM ?? null,
        lengthM: entry.actualLengthM ?? null,
        widthM: entry.actualWidthM ?? null,
        depthM: entry.actualDepthM ?? null,
        actualAchievedQty: summaryRow.actualAchievedQty,
        pendingQty: summaryRow.pendingQty,
        achievementPercent: summaryRow.achievementPercent,
        varianceQty: summaryRow.varianceQty,
        unit: entry.unit,
        remarks: entry.actualRemarks || '',
        submittedAt: entry.actualSubmittedAt || null,
      },
      photos: {
        before: {
          status: summaryRow.beforePhotoStatus,
          uploaded: beforeUploaded,
          unavailableReason: beforeUnavailable?.unavailableReason || null,
          unavailableNotes: beforeUnavailable?.unavailableNotes || '',
        },
        after: {
          status: summaryRow.afterPhotoStatus,
          uploaded: afterUploaded,
          unavailableReason: afterUnavailable?.unavailableReason || null,
          unavailableNotes: afterUnavailable?.unavailableNotes || '',
        },
      },
      gpsDetails: {
        status: summaryRow.gpsStatus,
        primaryGps: summaryRow.primaryGps,
        entryCoordinates: entry.hasGps ? entry.gpsCoordinates : null,
      },
      checklistDetails: {
        required: Boolean(activity?.checklistTemplateKey),
        templateKey: activity?.checklistTemplateKey || null,
        templateTitle: checklistTemplate?.title || null,
        confirmationStatus: activity?.checklistConfirmationStatus || 'NOT_CONFIGURED',
        status: summaryRow.checklistStatus,
        requiresQARecheck: Boolean(entry.requiresQARecheck),
        qaRecheckNotice: entry.qaRecheckNotice || null,
        submittedChecklist: checklist
          ? {
              _id: String(checklist._id),
              checklistType: checklist.checklistType,
              isCompleted: checklist.isCompleted,
              completedSections: checklist.completedSections || [],
              submittedByName: checklist.submittedByName,
              submittedByRole: checklist.submittedByRole,
              submittedAt: checklist.submittedAt,
              headerData: checklist.headerData,
              items: checklist.items || [],
              auditTrail: checklist.auditTrail || [],
            }
          : null,
      },
      auditHistory: auditLogs.map((log: any) => ({
        _id: String(log._id),
        editorName: log.editorName,
        editorRole: log.editorRole,
        editedAt: log.editedAt,
        changedFields: log.changedFields || [],
        previousValues: log.previousValues || {},
        newValues: log.newValues || {},
        editReason: log.editReason,
      })),
    };
  }

  /**
   * Daily Progress Report (Single-Day DPR & Overall / Cumulative DPR):
   * - Excludes soft-deleted records from operational totals (still reports deleted count separately).
   * - Never mixes Sqmt, Cum, and MT quantities.
   * - Keeps Daily Plan Balance separate from BOQ Remaining.
   * - Includes all active Team Leads even when submissions = 0.
   * - Returns explicit Missing Proof & Exception Tracking rows linked to entry IDs.
   */
  public static async getDprReport(rawQuery: Record<string, any>) {
    const filters = parseExecutiveFilters(rawQuery);
    const mode: 'SINGLE_DAY' | 'OVERALL' =
      rawQuery.mode === 'OVERALL' ? 'OVERALL' : 'SINGLE_DAY';

    const project = await WorkEntryService.resolveProject();
    const activities = await Activity.find({ isActive: true })
      .sort({ displayOrder: 1 })
      .lean();
    const activityMap = new Map(activities.map((a) => [a._id.toString(), a]));

    const activeTeamLeads = await User.find({ role: 'team_lead', status: 'active' })
      .select('fullName username email status')
      .sort({ fullName: 1 })
      .lean();
    const tlMap = new Map(activeTeamLeads.map((t) => [t._id.toString(), t]));

    // Discover available recorded workDates under current non-date filters
    const noDateActiveMatch: Record<string, any> = { isDeleted: { $ne: true } };
    if (filters.activityId) {
      noDateActiveMatch.activityId = new mongoose.Types.ObjectId(filters.activityId);
    } else if (filters.activityType) {
      noDateActiveMatch.activityType = filters.activityType;
    }
    if (filters.side) noDateActiveMatch.side = filters.side;
    if (filters.lane) noDateActiveMatch.lane = filters.lane;
    if (filters.teamLeadId) {
      noDateActiveMatch.teamLeadId = new mongoose.Types.ObjectId(filters.teamLeadId);
    }

    const availableDatesRaw = (await DailyWorkEntry.distinct(
      'workDate',
      noDateActiveMatch
    )) as string[];
    const availableDates = availableDatesRaw.slice().sort((a, b) => b.localeCompare(a));

    const requestedDate =
      typeof rawQuery.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.date)
        ? rawQuery.date
        : undefined;
    const selectedDate =
      requestedDate || availableDates[0] || getIndiaBusinessDateStr();

    const activeMatch: Record<string, any> = { ...noDateActiveMatch };
    if (mode === 'SINGLE_DAY') {
      activeMatch.workDate = selectedDate;
    } else if (filters.startDate || filters.endDate) {
      activeMatch.workDate = {};
      if (filters.startDate) activeMatch.workDate.$gte = filters.startDate;
      if (filters.endDate) activeMatch.workDate.$lte = filters.endDate;
    }

    const archivedCountMatch: Record<string, any> = {
      ...activeMatch,
      isDeleted: true,
    };

    const [activeEntries, archivedEntriesCount] = await Promise.all([
      DailyWorkEntry.find(activeMatch).sort({ workDate: -1, createdAt: -1 }).lean(),
      DailyWorkEntry.countDocuments(archivedCountMatch).exec(),
    ]);

    const entryIds = activeEntries.map((e) => e._id);
    const [photos, checklists] =
      entryIds.length > 0
        ? await Promise.all([
            WorkPhoto.find({ workEntryId: { $in: entryIds } }).lean(),
            QualityInspectionChecklist.find({ workEntryId: { $in: entryIds } })
              .select('workEntryId checklistType isCompleted')
              .lean(),
          ])
        : [[], []];

    const photosByEntry = new Map<string, any[]>();
    for (const p of photos) {
      const k = String(p.workEntryId);
      if (!photosByEntry.has(k)) photosByEntry.set(k, []);
      photosByEntry.get(k)!.push(p);
    }
    const checklistByEntry = new Map<string, any>();
    for (const c of checklists) {
      checklistByEntry.set(String(c.workEntryId), c);
    }

    const detailedRegister = activeEntries.map((e) =>
      deriveEntryEnrichment(
        e,
        activityMap.get(String(e.activityId)),
        tlMap.get(String(e.teamLeadId)),
        photosByEntry.get(String(e._id)) || [],
        checklistByEntry.get(String(e._id))
      )
    );

    // Side intervals for deduplicated linear stretches
    const sideIntervals: Record<string, { planned: Array<[number, number]>; executed: Array<[number, number]> }> = {
      LHS: { planned: [], executed: [] },
      RHS: { planned: [], executed: [] },
    };

    const unitAccum: Record<
      ActivityUnit,
      {
        boqTargetQty: number;
        plannedQty: number;
        achievedQty: number;
        dailyBalanceQty: number;
        entryCount: number;
      }
    > = {
      Sqmt: { boqTargetQty: 0, plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
      Cum: { boqTargetQty: 0, plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
      MT: { boqTargetQty: 0, plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
    };

    const sideUnitAccum: Record<
      'LHS' | 'RHS',
      Record<ActivityUnit, { plannedQty: number; achievedQty: number; dailyBalanceQty: number; entryCount: number }>
    > = {
      LHS: {
        Sqmt: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
        Cum: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
        MT: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
      },
      RHS: {
        Sqmt: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
        Cum: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
        MT: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0, entryCount: 0 },
      },
    };

    const actAccum = new Map<
      string,
      { plannedQty: number; achievedQty: number; dailyBalanceQty: number; entryCount: number; completedCount: number; partialCount: number; plannedOnlyCount: number }
    >();

    const tlAccum = new Map<
      string,
      {
        activityIds: Set<string>;
        submissionCount: number;
        completedCount: number;
        partialCount: number;
        plannedOnlyCount: number;
        units: Record<ActivityUnit, { plannedQty: number; achievedQty: number; dailyBalanceQty: number }>;
        photoComplete: number;
        photoPartial: number;
        photoMissing: number;
        gpsVerified: number;
        gpsPendingAlignment: number;
        gpsRejected: number;
        gpsUnavailable: number;
        checklistVerified: number;
        checklistPending: number;
      }
    >();

    for (const tl of activeTeamLeads) {
      tlAccum.set(tl._id.toString(), {
        activityIds: new Set(),
        submissionCount: 0,
        completedCount: 0,
        partialCount: 0,
        plannedOnlyCount: 0,
        units: {
          Sqmt: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0 },
          Cum: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0 },
          MT: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0 },
        },
        photoComplete: 0,
        photoPartial: 0,
        photoMissing: 0,
        gpsVerified: 0,
        gpsPendingAlignment: 0,
        gpsRejected: 0,
        gpsUnavailable: 0,
        checklistVerified: 0,
        checklistPending: 0,
      });
    }

    let totalBoqValueInr = 0;
    let applicableBoqValueInr = 0;
    let plannedValueInr = 0;
    let achievedValueInr = 0;

    for (const row of detailedRegister) {
      const act = activityMap.get(row.activityId);
      const rate = act?.unitRate || 0;
      plannedValueInr += row.plannedQty * rate;
      achievedValueInr += row.actualAchievedQty * rate;

      unitAccum[row.unit].plannedQty += row.plannedQty;
      unitAccum[row.unit].achievedQty += row.actualAchievedQty;
      unitAccum[row.unit].dailyBalanceQty += row.pendingQty;
      unitAccum[row.unit].entryCount += 1;

      if (row.side === 'LHS' || row.side === 'RHS') {
        const sideKey: 'LHS' | 'RHS' = row.side;
        sideUnitAccum[sideKey][row.unit].plannedQty += row.plannedQty;
        sideUnitAccum[sideKey][row.unit].achievedQty += row.actualAchievedQty;
        sideUnitAccum[sideKey][row.unit].dailyBalanceQty += row.pendingQty;
        sideUnitAccum[sideKey][row.unit].entryCount += 1;

        if (row.measurementFormula !== 'DIRECT_QTY') {
          if (row.plannedToChainageM > row.plannedFromChainageM) {
            sideIntervals[sideKey].planned.push([
              row.plannedFromChainageM,
              row.plannedToChainageM,
            ]);
          }
          if (row.entryStage === 'COMPLETED' && row.actualAchievedQty > 0 && row.toChainageM > row.fromChainageM) {
            sideIntervals[sideKey].executed.push([row.fromChainageM, row.toChainageM]);
          }
        }
      }

      if (!actAccum.has(row.activityId)) {
        actAccum.set(row.activityId, {
          plannedQty: 0,
          achievedQty: 0,
          dailyBalanceQty: 0,
          entryCount: 0,
          completedCount: 0,
          partialCount: 0,
          plannedOnlyCount: 0,
        });
      }
      const aa = actAccum.get(row.activityId)!;
      aa.plannedQty += row.plannedQty;
      aa.achievedQty += row.actualAchievedQty;
      aa.dailyBalanceQty += row.pendingQty;
      aa.entryCount += 1;
      if (row.status === 'COMPLETED') aa.completedCount += 1;
      else if (row.status === 'PARTIALLY_COMPLETED') aa.partialCount += 1;
      else aa.plannedOnlyCount += 1;

      if (!tlAccum.has(row.teamLeadId)) {
        tlAccum.set(row.teamLeadId, {
          activityIds: new Set(),
          submissionCount: 0,
          completedCount: 0,
          partialCount: 0,
          plannedOnlyCount: 0,
          units: {
            Sqmt: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0 },
            Cum: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0 },
            MT: { plannedQty: 0, achievedQty: 0, dailyBalanceQty: 0 },
          },
          photoComplete: 0,
          photoPartial: 0,
          photoMissing: 0,
          gpsVerified: 0,
          gpsPendingAlignment: 0,
          gpsRejected: 0,
          gpsUnavailable: 0,
          checklistVerified: 0,
          checklistPending: 0,
        });
      }
      const ta = tlAccum.get(row.teamLeadId)!;
      ta.activityIds.add(row.activityId);
      ta.submissionCount += 1;
      if (row.status === 'COMPLETED') ta.completedCount += 1;
      else if (row.status === 'PARTIALLY_COMPLETED') ta.partialCount += 1;
      else ta.plannedOnlyCount += 1;
      ta.units[row.unit].plannedQty += row.plannedQty;
      ta.units[row.unit].achievedQty += row.actualAchievedQty;
      ta.units[row.unit].dailyBalanceQty += row.pendingQty;

      if (row.photoStatus === 'COMPLETE') ta.photoComplete += 1;
      else if (row.photoStatus === 'PARTIAL') ta.photoPartial += 1;
      else ta.photoMissing += 1;

      if (row.gpsStatus === 'VERIFIED') ta.gpsVerified += 1;
      else if (row.gpsStatus === 'PENDING_ALIGNMENT') ta.gpsPendingAlignment += 1;
      else if (row.gpsStatus === 'REJECTED' || row.gpsStatus === 'OUT_OF_RANGE_TESTING_ONLY') ta.gpsRejected += 1;
      else ta.gpsUnavailable += 1;

      if (row.checklistStatus === 'VERIFIED') ta.checklistVerified += 1;
      else if (row.checklistStatus === 'PENDING') ta.checklistPending += 1;
    }

    const activityDpr = activities.map((act) => {
      const actId = act._id.toString();
      const prec = getPrecisionForUnit(act.unit);
      const isApplicable =
        (!filters.activityId || filters.activityId === actId) &&
        (!filters.activityType || filters.activityType === act.activityType);

      totalBoqValueInr += act.boqTargetQty * (act.unitRate || 0);
      if (isApplicable) {
        applicableBoqValueInr += act.boqTargetQty * (act.unitRate || 0);
        unitAccum[act.unit].boqTargetQty += act.boqTargetQty;
      }

      const aa = actAccum.get(actId);
      const plannedQty = roundToPrecision(aa?.plannedQty || 0, prec);
      const achievedQty = roundToPrecision(aa?.achievedQty || 0, prec);
      const dailyBalanceQty = roundToPrecision(aa?.dailyBalanceQty || 0, prec);
      const boqRemainingQty = roundToPrecision(Math.max(0, act.boqTargetQty - achievedQty), prec);
      const achievementPct =
        plannedQty > 0 ? roundToPrecision((achievedQty / plannedQty) * 100, 1) : 0;
      const boqProgressPct =
        act.boqTargetQty > 0
          ? roundToPrecision((achievedQty / act.boqTargetQty) * 100, 2)
          : 0;

      const status =
        !aa || aa.entryCount === 0
          ? 'Not Planned'
          : aa.completedCount === aa.entryCount
          ? 'Completed'
          : aa.achievedQty > 0 || aa.partialCount > 0
          ? 'Partially Completed'
          : 'Planned';

      return {
        activityId: actId,
        boqSNo: act.boqSNo,
        code: act.code,
        shortName: act.shortName,
        activityType: act.activityType,
        unit: act.unit,
        boqTargetQty: act.boqTargetQty,
        plannedQty,
        achievedQty,
        dailyBalanceQty,
        boqRemainingQty,
        achievementPct,
        boqProgressPct,
        entryCount: aa?.entryCount || 0,
        status,
        matchesFilter: isApplicable,
      };
    });

    const unitSummaries = ALL_UNITS.map((u) => {
      const m = unitAccum[u];
      const prec = getPrecisionForUnit(u);
      const boqTargetQty = roundToPrecision(m.boqTargetQty, prec);
      const plannedQty = roundToPrecision(m.plannedQty, prec);
      const achievedQty = roundToPrecision(m.achievedQty, prec);
      const dailyBalanceQty = roundToPrecision(m.dailyBalanceQty, prec);
      const boqRemainingQty = roundToPrecision(Math.max(0, boqTargetQty - achievedQty), prec);
      return {
        unit: u,
        boqTargetQty,
        plannedQty,
        achievedQty,
        dailyBalanceQty,
        boqRemainingQty,
        achievementPct:
          plannedQty > 0 ? roundToPrecision((achievedQty / plannedQty) * 100, 1) : 0,
        boqProgressPct:
          boqTargetQty > 0 ? roundToPrecision((achievedQty / boqTargetQty) * 100, 2) : 0,
        entryCount: m.entryCount,
      };
    });

    const sideSummary = (['LHS', 'RHS'] as const).map((sideKey) => ({
      side: sideKey,
      boqIntervalsCount: (project.workIntervals || []).filter((w) => w.side === sideKey).length,
      plannedDeduplicatedM: mergeIntervalsTotalLengthM(sideIntervals[sideKey].planned),
      executedDeduplicatedM: mergeIntervalsTotalLengthM(sideIntervals[sideKey].executed),
      units: ALL_UNITS.map((u) => {
        const prec = getPrecisionForUnit(u);
        const s = sideUnitAccum[sideKey][u];
        return {
          unit: u,
          plannedQty: roundToPrecision(s.plannedQty, prec),
          achievedQty: roundToPrecision(s.achievedQty, prec),
          dailyBalanceQty: roundToPrecision(s.dailyBalanceQty, prec),
          entryCount: s.entryCount,
        };
      }),
    }));

    const teamLeadDpr = activeTeamLeads.map((tl) => {
      const tid = tl._id.toString();
      const ta = tlAccum.get(tid)!;
      return {
        teamLeadId: tid,
        fullName: tl.fullName,
        username: tl.username,
        activitiesAssignedCount: ta.activityIds.size,
        submissionCount: ta.submissionCount,
        completedCount: ta.completedCount,
        partialCount: ta.partialCount,
        plannedOnlyCount: ta.plannedOnlyCount,
        units: {
          Sqmt: {
            plannedQty: roundToPrecision(ta.units.Sqmt.plannedQty, 2),
            achievedQty: roundToPrecision(ta.units.Sqmt.achievedQty, 2),
            dailyBalanceQty: roundToPrecision(ta.units.Sqmt.dailyBalanceQty, 2),
          },
          Cum: {
            plannedQty: roundToPrecision(ta.units.Cum.plannedQty, 3),
            achievedQty: roundToPrecision(ta.units.Cum.achievedQty, 3),
            dailyBalanceQty: roundToPrecision(ta.units.Cum.dailyBalanceQty, 3),
          },
          MT: {
            plannedQty: roundToPrecision(ta.units.MT.plannedQty, 3),
            achievedQty: roundToPrecision(ta.units.MT.achievedQty, 3),
            dailyBalanceQty: roundToPrecision(ta.units.MT.dailyBalanceQty, 3),
          },
        },
        photoStatus: {
          complete: ta.photoComplete,
          partial: ta.photoPartial,
          missing: ta.photoMissing,
        },
        gpsStatus: {
          verified: ta.gpsVerified,
          pendingAlignment: ta.gpsPendingAlignment,
          rejected: ta.gpsRejected,
          unavailable: ta.gpsUnavailable,
        },
        checklistStatus: {
          verified: ta.checklistVerified,
          pending: ta.checklistPending,
        },
      };
    });

    // Build Exception & Missing Proof items cleanly linked to entryId
    const exceptions: Array<{
      entryId: string;
      workDate: string;
      boqSNo: string;
      activityShortName: string;
      side: string;
      lane: string;
      fromChainageM: number;
      toChainageM: number;
      teamLeadName: string;
      exceptionType:
        | 'MISSING_BEFORE_PHOTO'
        | 'MISSING_AFTER_PHOTO'
        | 'PHOTO_NOT_AVAILABLE'
        | 'GPS_PENDING_ALIGNMENT'
        | 'GPS_REJECTED'
        | 'GPS_OUT_OF_RANGE_TESTING'
        | 'CHECKLIST_PENDING'
        | 'CHECKLIST_INCOMPLETE'
        | 'QA_RECHECK_REQUIRED';
      severity: 'HIGH' | 'MEDIUM';
      detail: string;
    }> = [];

    for (const row of detailedRegister) {
      if (row.beforePhotoStatus === 'MISSING') {
        exceptions.push({
          entryId: row._id,
          workDate: row.workDate,
          boqSNo: row.boqSNo,
          activityShortName: row.activityShortName,
          side: row.side,
          lane: row.lane,
          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          teamLeadName: row.teamLeadName,
          exceptionType: 'MISSING_BEFORE_PHOTO',
          severity: 'HIGH',
          detail: 'Before-work photo has not been uploaded.',
        });
      }
      if (row.afterPhotoStatus === 'MISSING') {
        exceptions.push({
          entryId: row._id,
          workDate: row.workDate,
          boqSNo: row.boqSNo,
          activityShortName: row.activityShortName,
          side: row.side,
          lane: row.lane,
          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          teamLeadName: row.teamLeadName,
          exceptionType: 'MISSING_AFTER_PHOTO',
          severity: row.entryStage === 'COMPLETED' ? 'HIGH' : 'MEDIUM',
          detail:
            row.entryStage === 'COMPLETED'
              ? 'Evening actual submitted without After-work photo.'
              : 'After-work photo pending evening actual submission.',
        });
      }
      if (row.beforePhotoStatus === 'NOT_AVAILABLE' || row.afterPhotoStatus === 'NOT_AVAILABLE') {
        const reasons = [
          row.beforeUnavailableReason ? `Before: ${row.beforeUnavailableReason}` : '',
          row.afterUnavailableReason ? `After: ${row.afterUnavailableReason}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        exceptions.push({
          entryId: row._id,
          workDate: row.workDate,
          boqSNo: row.boqSNo,
          activityShortName: row.activityShortName,
          side: row.side,
          lane: row.lane,
          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          teamLeadName: row.teamLeadName,
          exceptionType: 'PHOTO_NOT_AVAILABLE',
          severity: 'MEDIUM',
          detail: reasons || 'Photo marked Not Available with reason.',
        });
      }
      if (row.gpsStatus === 'PENDING_ALIGNMENT') {
        exceptions.push({
          entryId: row._id,
          workDate: row.workDate,
          boqSNo: row.boqSNo,
          activityShortName: row.activityShortName,
          side: row.side,
          lane: row.lane,
          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          teamLeadName: row.teamLeadName,
          exceptionType: 'GPS_PENDING_ALIGNMENT',
          severity: 'MEDIUM',
          detail: 'GPS coordinates captured; verification status is PENDING_ALIGNMENT.',
        });
      } else if (row.gpsStatus === 'OUT_OF_RANGE_TESTING_ONLY') {
        exceptions.push({
          entryId: row._id,
          workDate: row.workDate,
          boqSNo: row.boqSNo,
          activityShortName: row.activityShortName,
          side: row.side,
          lane: row.lane,
          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          teamLeadName: row.teamLeadName,
          exceptionType: 'GPS_OUT_OF_RANGE_TESTING',
          severity: 'MEDIUM',
          detail: 'OUT_OF_RANGE – TESTING ONLY: Photo uploaded outside 100 m range during dev/test phase.',
        });
      } else if (row.gpsStatus === 'REJECTED') {
        exceptions.push({
          entryId: row._id,
          workDate: row.workDate,
          boqSNo: row.boqSNo,
          activityShortName: row.activityShortName,
          side: row.side,
          lane: row.lane,
          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          teamLeadName: row.teamLeadName,
          exceptionType: 'GPS_REJECTED',
          severity: 'HIGH',
          detail: 'Photo GPS failed alignment proximity check.',
        });
      }
      if (row.checklistStatus === 'PENDING') {
        exceptions.push({
          entryId: row._id,
          workDate: row.workDate,
          boqSNo: row.boqSNo,
          activityShortName: row.activityShortName,
          side: row.side,
          lane: row.lane,
          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          teamLeadName: row.teamLeadName,
          exceptionType: row.checklistIsCompleted ? 'CHECKLIST_INCOMPLETE' : 'CHECKLIST_PENDING',
          severity: 'HIGH',
          detail: `Quality inspection checklist (${row.checklistTemplateKey}) is pending completion.`,
        });
      }
      if (row.requiresQARecheck) {
        exceptions.push({
          entryId: row._id,
          workDate: row.workDate,
          boqSNo: row.boqSNo,
          activityShortName: row.activityShortName,
          side: row.side,
          lane: row.lane,
          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          teamLeadName: row.teamLeadName,
          exceptionType: 'QA_RECHECK_REQUIRED',
          severity: 'HIGH',
          detail: 'Work parameters were modified after checklist completion; QA recheck required.',
        });
      }
    }

    const boqValueProgressPct =
      applicableBoqValueInr > 0
        ? roundToPrecision((achievedValueInr / applicableBoqValueInr) * 100, 2)
        : 0;

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
        dprNumber: null,
        gpsAlignmentRange: 'Ch. 191+700 to Ch. 202+500 (CSV)',
      },
      mode,
      selectedDate: mode === 'SINGLE_DAY' ? selectedDate : null,
      availableDates,
      summary: {
        totalEntries: detailedRegister.length,
        plannedEntries: detailedRegister.length,
        actualSubmissions: detailedRegister.filter((r) => r.entryStage === 'COMPLETED').length,
        completedCount: detailedRegister.filter((r) => r.status === 'COMPLETED').length,
        partialCount: detailedRegister.filter((r) => r.status === 'PARTIALLY_COMPLETED').length,
        awaitingActualCount: detailedRegister.filter((r) => r.status === 'PLANNED').length,
        archivedExcludedCount: archivedEntriesCount,
        activitiesPlannedCount: activityDpr.filter((a) => a.entryCount > 0).length,
        activitiesCompletedCount: activityDpr.filter((a) => a.status === 'Completed').length,
        activitiesPartialCount: activityDpr.filter((a) => a.status === 'Partially Completed')
          .length,
        activitiesNotPlannedCount: activityDpr.filter(
          (a) => a.matchesFilter && a.status === 'Not Planned'
        ).length,
        plannedDeduplicatedLinearM:
          mergeIntervalsTotalLengthM(sideIntervals.LHS.planned) +
          mergeIntervalsTotalLengthM(sideIntervals.RHS.planned),
        executedDeduplicatedLinearM:
          mergeIntervalsTotalLengthM(sideIntervals.LHS.executed) +
          mergeIntervalsTotalLengthM(sideIntervals.RHS.executed),
        totalBoqValueInr: roundToPrecision(totalBoqValueInr, 2),
        applicableBoqValueInr: roundToPrecision(applicableBoqValueInr, 2),
        plannedValueInr: roundToPrecision(plannedValueInr, 2),
        achievedValueInr: roundToPrecision(achievedValueInr, 2),
        boqValueProgressPct,
        photoCompliance: {
          complete: detailedRegister.filter((r) => r.photoStatus === 'COMPLETE').length,
          partial: detailedRegister.filter((r) => r.photoStatus === 'PARTIAL').length,
          missing: detailedRegister.filter((r) => r.photoStatus === 'MISSING').length,
          missingBeforeCount: detailedRegister.filter((r) => r.beforePhotoStatus === 'MISSING')
            .length,
          missingAfterCount: detailedRegister.filter((r) => r.afterPhotoStatus === 'MISSING')
            .length,
          unavailableReasonsCount: detailedRegister.filter(
            (r) =>
              r.beforePhotoStatus === 'NOT_AVAILABLE' ||
              r.afterPhotoStatus === 'NOT_AVAILABLE'
          ).length,
        },
        gpsSummary: {
          verifiedCount: detailedRegister.filter((r) => r.gpsStatus === 'VERIFIED').length,
          pendingAlignmentCount: detailedRegister.filter(
            (r) => r.gpsStatus === 'PENDING_ALIGNMENT'
          ).length,
          rejectedCount: detailedRegister.filter((r) => r.gpsStatus === 'REJECTED').length,
          notCapturedCount: detailedRegister.filter((r) => r.gpsStatus === 'UNAVAILABLE').length,
        },
        checklistSummary: {
          verifiedCount: detailedRegister.filter((r) => r.checklistStatus === 'VERIFIED').length,
          pendingCount: detailedRegister.filter((r) => r.checklistStatus === 'PENDING').length,
          notRequiredCount: detailedRegister.filter(
            (r) => r.checklistStatus === 'NOT_REQUIRED'
          ).length,
          recheckRequiredCount: detailedRegister.filter((r) => r.requiresQARecheck).length,
        },
      },
      unitSummaries,
      sideSummary,
      activityDpr,
      teamLeadDpr,
      detailedRegister,
      exceptions,
      teamLeadsFilterOptions: activeTeamLeads.map((tl) => ({
        _id: tl._id.toString(),
        fullName: tl.fullName,
        username: tl.username,
      })),
      appliedFilters: filters,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Unified WhatsApp Daily Progress Summary:
   * Mirrors the DPR workbook's 'WhatsApp Summary' sheet directly from unified MongoDB records
   * (Excel DPR imports + Team Lead field submissions), separating units and tack-coat breakdown.
   */
  public static async getWhatsAppSummary(rawQuery: Record<string, any>) {
    const project = await WorkEntryService.resolveProject();
    const [activities, allEntries] = await Promise.all([
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      DailyWorkEntry.find({ isDeleted: { $ne: true } })
        .populate('teamLeadId', 'fullName role')
        .sort({ workDate: 1, sourceRowNumber: 1, createdAt: 1 })
        .lean(),
    ]);

    const activityById = new Map(activities.map((a) => [String(a._id), a]));
    const activityByCode = new Map(activities.map((a) => [a.code, a]));

    const availableDates = Array.from(new Set(allEntries.map((e) => e.workDate))).sort();
    const reqDate =
      typeof rawQuery.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.date.trim())
        ? rawQuery.date.trim()
        : null;
    const reportDate =
      reqDate ||
      (availableDates.length > 0 ? availableDates[availableDates.length - 1] : getIndiaBusinessDateStr());

    const totalBoqValueInr = roundToPrecision(
      activities.reduce((s, a) => s + Number(a.boqTargetQty || 0) * Number(a.unitRate || 0), 0),
      2
    );

    const cumEntries = allEntries.filter((e) => e.workDate <= reportDate);
    const todayEntries = allEntries.filter((e) => e.workDate === reportDate);

    const calcValue = (list: any[]) =>
      list.reduce((s, e) => {
        const act = activityById.get(String(e.activityId));
        return s + Number(e.actualAchievedQty ?? e.achievedToday ?? 0) * Number(act?.unitRate || 0);
      }, 0);

    const todayValueInr = roundToPrecision(calcValue(todayEntries), 2);
    const cumulativeValueInr = roundToPrecision(calcValue(cumEntries), 2);
    const todayValueLakh = roundToPrecision(todayValueInr / 100000, 2);
    const cumulativeValueLakh = roundToPrecision(cumulativeValueInr / 100000, 2);
    const overallProgressPct =
      totalBoqValueInr > 0 ? roundToPrecision((cumulativeValueInr / totalBoqValueInr) * 100, 2) : 0;

    // Schedule elapsed calculation
    let scheduleInfo = {
      isConfigured: false,
      startDate: null as string | null,
      targetCompletionDate: null as string | null,
      timeElapsedPct: null as number | null,
      statusLabel: 'Schedule Not Configured',
    };
    if (project.schedule?.startDate && project.schedule?.targetCompletionDate) {
      const startMs = new Date(`${project.schedule.startDate}T00:00:00Z`).getTime();
      const endMs = new Date(`${project.schedule.targetCompletionDate}T00:00:00Z`).getTime();
      const repMs = new Date(`${reportDate}T00:00:00Z`).getTime();
      if (endMs >= startMs) {
        const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
        const elapsedDays = Math.max(0, Math.min(totalDays, Math.round((repMs - startMs) / 86400000) + 1));
        const timeElapsedPct = roundToPrecision((elapsedDays / totalDays) * 100, 1);
        const diff = overallProgressPct - timeElapsedPct;
        const statusLabel =
          diff >= 1 ? 'Ahead of schedule' : diff <= -1 ? 'Behind schedule' : 'On schedule';
        scheduleInfo = {
          isConfigured: true,
          startDate: project.schedule.startDate,
          targetCompletionDate: project.schedule.targetCompletionDate,
          timeElapsedPct,
          statusLabel,
        };
      }
    }

    // Build ordered activity rows matching DPR Activity List sequence (+ any other active BOQ items like 1A / Direct supply)
    const coveredCodes = new Set<string>();
    interface SummaryActivityRow {
      seq: number;
      label: string;
      boqSNo: string;
      unit: ActivityUnit;
      todayQty: number;
      cumulativeQty: number;
      boqTargetQty: number;
      percentDone: number;
      note?: string;
    }

    const activityRows: SummaryActivityRow[] = [];
    let seqNo = 1;

    for (const m of BFHL_DPR_ACTIVITY_MAPPINGS) {
      const act = activityByCode.get(m.boqCode);
      if (!act) continue;
      coveredCodes.add(act.code);
      const prec = getPrecisionForUnit(act.unit);

      const isSharedTack = act.code === 'TACK_COAT_RS1';
      const matchEntry = (e: any) => {
        if (String(e.activityId) !== String(act._id)) return false;
        if (!isSharedTack) return true;
        // Split Tack coat into Before DBM vs Before Wearing Course cleanly using dprActivityLabel when present
        const lbl = String(e.dprActivityLabel || '').toLowerCase();
        if (m.dprActivity.toLowerCase().includes('dbm')) {
          return lbl ? lbl.includes('dbm') : true;
        }
        return lbl.includes('wearing');
      };

      const todayQty = roundToPrecision(
        todayEntries
          .filter(matchEntry)
          .reduce((s, e) => s + Number(e.actualAchievedQty ?? e.achievedToday ?? 0), 0),
        prec
      );
      const cumulativeQty = roundToPrecision(
        cumEntries
          .filter(matchEntry)
          .reduce((s, e) => s + Number(e.actualAchievedQty ?? e.achievedToday ?? 0), 0),
        prec
      );
      const boqTargetQty = roundToPrecision(Number(act.boqTargetQty || 0), prec);
      const percentDone =
        boqTargetQty > 0 ? roundToPrecision((cumulativeQty / boqTargetQty) * 100, 2) : 0;

      activityRows.push({
        seq: seqNo++,
        label: m.dprActivity,
        boqSNo: act.boqSNo,
        unit: act.unit,
        todayQty,
        cumulativeQty,
        boqTargetQty,
        percentDone,
        note: m.note,
      });
    }

    // Also include remaining BOQ activities (1A – Milling: Up to 100 mm & direct supply items) so 100% of BOQ scope is visible
    for (const act of activities) {
      if (coveredCodes.has(act.code)) continue;
      const prec = getPrecisionForUnit(act.unit);
      const todayQty = roundToPrecision(
        todayEntries
          .filter((e) => String(e.activityId) === String(act._id))
          .reduce((s, e) => s + Number(e.actualAchievedQty ?? e.achievedToday ?? 0), 0),
        prec
      );
      const cumulativeQty = roundToPrecision(
        cumEntries
          .filter((e) => String(e.activityId) === String(act._id))
          .reduce((s, e) => s + Number(e.actualAchievedQty ?? e.achievedToday ?? 0), 0),
        prec
      );
      const boqTargetQty = roundToPrecision(Number(act.boqTargetQty || 0), prec);
      activityRows.push({
        seq: seqNo++,
        label: act.shortName,
        boqSNo: act.boqSNo,
        unit: act.unit,
        todayQty,
        cumulativeQty,
        boqTargetQty,
        percentDone: boqTargetQty > 0 ? roundToPrecision((cumulativeQty / boqTargetQty) * 100, 2) : 0,
      });
    }

    const todayWorkDetails = todayEntries.map((e: any, idx: number) => {
      const act = activityById.get(String(e.activityId));
      const unit = (act?.unit || e.unit || 'Sqmt') as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      return {
        sNo: idx + 1,
        workEntryId: String(e._id),
        boqSNo: act?.boqSNo || e.boqSNo || '',
        activityLabel: e.dprActivityLabel || act?.shortName || e.activityShortName || '',
        unit,
        side: e.side,
        lane: e.lane,
        fromChainageM: Number(e.fromChainageM || 0),
        toChainageM: Number(e.toChainageM || 0),
        fromChainageText: formatChainageKmText(Number(e.fromChainageM || 0)),
        toChainageText: formatChainageKmText(Number(e.toChainageM || 0)),
        lengthM: Number(e.lengthM || 0),
        avgWidthM: e.actualWidthM ?? e.widthM ?? null,
        thicknessMm: e.thicknessMm ?? null,
        qty: roundToPrecision(Number(e.actualAchievedQty ?? e.achievedToday ?? 0), prec),
        source: e.source || 'TEAM_LEAD_INPUT',
        teamLeadName:
          e.source === 'EXCEL_IMPORT'
            ? e.sourceTeamLeadLabel || 'Excel DPR Import'
            : e.teamLeadId?.fullName || 'Team Lead',
        remarks: e.actualRemarks || e.remarks || '',
      };
    });

    // Generate clean ready-to-share WhatsApp Daily Progress message
    const workedRows = activityRows.filter((r) => r.todayQty > 0 || r.cumulativeQty > 0);
    const waLines: string[] = [
      `*BFHL - Baharampore-Farakka Section (NH-12)*`,
      `*Daily Progress Summary (${reportDate})*`,
      `Today's Value: Rs ${todayValueLakh.toFixed(2)} Lakh | Cumulative: Rs ${cumulativeValueLakh.toFixed(2)} Lakh`,
      `Overall BOQ Value Progress: ${overallProgressPct.toFixed(2)}%${
        scheduleInfo.isConfigured
          ? ` | Time Elapsed: ${scheduleInfo.timeElapsedPct}% (${scheduleInfo.statusLabel})`
          : ''
      }`,
      ``,
      `*Today's Work Entries (${todayWorkDetails.length}):*`,
    ];

    if (todayWorkDetails.length === 0) {
      waLines.push(`- No executed work recorded on ${reportDate}.`);
    } else {
      for (const w of todayWorkDetails) {
        waLines.push(
          `${w.sNo}. [${w.boqSNo}] ${w.activityLabel} | ${w.side} (${w.lane}) | ${w.fromChainageText} to ${w.toChainageText} (${w.lengthM}m) = ${w.qty} ${w.unit}`
        );
      }
    }

    waLines.push(``);
    waLines.push(`*Cumulative Activity Progress:*`);
    for (const r of workedRows) {
      waLines.push(
        `- [${r.boqSNo}] ${r.label}: ${r.cumulativeQty} / ${r.boqTargetQty} ${r.unit} (${r.percentDone}%)`
      );
    }
    waLines.push(
      ``,
      `*Note: Both tack-coat activities share BOQ Item 14 (246,672 Sqmt); % shown is each activity's share.*`
    );

    return {
      reportDate,
      availableDates,
      project: {
        name: project.name,
        section: project.section,
        state: project.state,
        corridorText: `NH-12 (Km ${(project.corridor.startChainageM / 1000).toFixed(3)}–${(
          project.corridor.endChainageM / 1000
        ).toFixed(3)})`,
        schedule: scheduleInfo,
      },
      kpis: {
        todayEntriesCount: todayWorkDetails.length,
        todayValueInr,
        todayValueLakh,
        cumulativeValueInr,
        cumulativeValueLakh,
        totalBoqValueInr,
        overallProgressPct,
        totalExecutedEntriesToDate: cumEntries.length,
      },
      activityRows,
      todayWorkDetails,
      tackCoatSharedNote:
        '* Both tack-coat activities share BOQ item 14 (BOQ qty 246,672 Sqmt); % shown is each activity’s share.',
      whatsappText: waLines.join('\n'),
      generatedAt: new Date().toISOString(),
    };
  }
}
