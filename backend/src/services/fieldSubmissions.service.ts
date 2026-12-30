import mongoose from 'mongoose';
import {
  Activity,
  DailyWorkEntry,
  QualityInspectionChecklist,
  User,
  WorkPhoto,
} from '../models';
import { ActivityUnit } from '../data/bfhlBoqSeed';
import { getPrecisionForUnit, roundToPrecision } from '../utils/quantityCalculator';
import { parseExecutiveFilters } from './adminDashboard.service';
import { parseSmartChainageSearch } from './chainageDpr.service';
import { WorkEntryService } from './workEntry.service';

export type FieldPhotoStageStatusLabel =
  | 'Photos Uploaded'
  | 'Photos Unavailable – Reason Recorded'
  | 'Photos Pending';

export interface FieldSubmissionStagePayload {
  stageStatus: FieldPhotoStageStatusLabel;
  isSatisfied: boolean;
  uploadedCount: number;
  photos: any[];
  unavailableReason: string | null;
  unavailableNotes: string;
}

export interface FieldSubmissionCardItem {
  _id: string;
  workDate: string;
  boqSNo: string;
  activityId: string;
  activityShortName: string;
  activityType: 'Main' | 'Miscellaneous';
  unit: ActivityUnit;
  measurementFormula: string;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  teamLeadId: string;
  teamLeadName: string;
  teamLeadUsername: string;
  plannedFromChainageM: number;
  plannedToChainageM: number;
  plannedLengthM: number;
  plannedWidthM: number | null;
  plannedDepthM: number | null;
  plannedQty: number;
  plannedRemarks: string;
  plannedSubmittedAt: string | null;
  actualFromChainageM: number | null;
  actualToChainageM: number | null;
  actualLengthM: number | null;
  actualWidthM: number | null;
  actualDepthM: number | null;
  calculatedQty: number | null;
  actualAchievedQty: number;
  pendingQty: number;
  achievementPercent: number;
  actualRemarks: string;
  actualSubmittedAt: string | null;
  remarks: string;
  entryStage: 'BEFORE' | 'COMPLETED';
  status: string;
  photoComplianceStatus: 'VERIFIED' | 'PHOTO_PENDING';
  photoSummaryStatus: 'COMPLETE' | 'PARTIAL' | 'MISSING';
  gpsStatus:
    | 'VERIFIED'
    | 'PENDING_ALIGNMENT'
    | 'REJECTED'
    | 'OUT_OF_RANGE_TESTING_ONLY'
    | 'UNAVAILABLE';
  checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
  checklistTemplateKey: string | null;
  before: FieldSubmissionStagePayload;
  after: FieldSubmissionStagePayload;
  checklist: {
    required: boolean;
    templateKey: string | null;
    confirmationStatus: string;
    status: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
    requiresQARecheck: boolean;
    qaRecheckNotice: string | null;
    submittedChecklist: any | null;
  };
  editCount: number;
  createdAt: string;
  updatedAt: string;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class FieldSubmissionsService {
  public static async listFieldSubmissions(queryParams: Record<string, any>) {
    const project = await WorkEntryService.resolveProject();
    const parsed = parseExecutiveFilters(queryParams);

    const [activities, teamLeads, allAvailableDates] = await Promise.all([
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      User.find({ role: 'team_lead', status: 'active' })
        .select('fullName username')
        .sort({ fullName: 1 })
        .lean(),
      DailyWorkEntry.distinct('workDate', { isDeleted: { $ne: true } }),
    ]);

    const activityById = new Map(activities.map((a) => [String(a._id), a]));
    const tlById = new Map(teamLeads.map((u) => [String(u._id), u]));

    const entryFilter: Record<string, any> = { isDeleted: { $ne: true } };

    if (typeof queryParams.workDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(queryParams.workDate.trim())) {
      entryFilter.workDate = queryParams.workDate.trim();
    } else if (parsed.startDate || parsed.endDate) {
      entryFilter.workDate = {};
      if (parsed.startDate) entryFilter.workDate.$gte = parsed.startDate;
      if (parsed.endDate) entryFilter.workDate.$lte = parsed.endDate;
    }

    if (parsed.activityId && mongoose.Types.ObjectId.isValid(parsed.activityId)) {
      entryFilter.activityId = new mongoose.Types.ObjectId(parsed.activityId);
    } else if (parsed.activityType) {
      entryFilter.activityType = parsed.activityType;
    }

    if (parsed.side && parsed.side !== 'BOTH') {
      entryFilter.side = parsed.side;
    }

    if (typeof queryParams.lane === 'string' && queryParams.lane.trim() && queryParams.lane !== 'ALL') {
      entryFilter.lane = queryParams.lane.trim();
    }

    if (parsed.teamLeadId && mongoose.Types.ObjectId.isValid(parsed.teamLeadId)) {
      entryFilter.teamLeadId = new mongoose.Types.ObjectId(parsed.teamLeadId);
    }

    if (
      typeof queryParams.status === 'string' &&
      ['PLANNED', 'PARTIALLY_COMPLETED', 'COMPLETED'].includes(queryParams.status)
    ) {
      entryFilter.status = queryParams.status;
    }

    if (
      typeof queryParams.source === 'string' &&
      ['TEAM_LEAD_INPUT', 'EXCEL_IMPORT', 'ADMIN_CORRECTION'].includes(queryParams.source.trim())
    ) {
      entryFilter.source = queryParams.source.trim();
    }

    const searchRaw = typeof queryParams.search === 'string' ? queryParams.search.trim() : '';
    const smartSearch = parseSmartChainageSearch(searchRaw);

    if (smartSearch.metresRange) {
      const [minM, maxM] = smartSearch.metresRange;
      entryFilter.fromChainageM = { $lte: maxM };
      entryFilter.toChainageM = { $gte: minM };
    } else if (smartSearch.metresPoint !== null) {
      entryFilter.fromChainageM = { $lte: smartSearch.metresPoint };
      entryFilter.toChainageM = { $gte: smartSearch.metresPoint };
    } else if (smartSearch.textQuery) {
      const rx = new RegExp(escapeRegex(smartSearch.textQuery), 'i');
      const matchedTlIds = teamLeads
        .filter((u) => rx.test(u.fullName) || rx.test(u.username))
        .map((u) => u._id);

      const orConds: any[] = [
        { activityShortName: rx },
        { boqSNo: rx },
        { remarks: rx },
        { plannedRemarks: rx },
        { actualRemarks: rx },
      ];
      if (matchedTlIds.length > 0) {
        orConds.push({ teamLeadId: { $in: matchedTlIds } });
      }
      entryFilter.$or = orConds;
    }

    const rawEntries = await DailyWorkEntry.find(entryFilter)
      .sort({ workDate: -1, updatedAt: -1 })
      .lean();

    const entryIds = rawEntries.map((e) => e._id);
    const [photos, checklists] = await Promise.all([
      entryIds.length > 0
        ? WorkPhoto.find({ workEntryId: { $in: entryIds } })
            .sort({ capturedAt: 1, createdAt: 1 })
            .lean()
        : Promise.resolve([]),
      entryIds.length > 0
        ? QualityInspectionChecklist.find({ workEntryId: { $in: entryIds } }).lean()
        : Promise.resolve([]),
    ]);

    const photosByEntry = new Map<string, any[]>();
    for (const p of photos) {
      const k = String(p.workEntryId);
      const list = photosByEntry.get(k) || [];
      list.push(p);
      photosByEntry.set(k, list);
    }

    const checklistByEntry = new Map<string, any>();
    for (const c of checklists) {
      checklistByEntry.set(String(c.workEntryId), c);
    }

    const enrichedAll: FieldSubmissionCardItem[] = rawEntries.map((e: any) => {
      const act = activityById.get(String(e.activityId));
      const tl = tlById.get(String(e.teamLeadId));
      const entryPhotos = photosByEntry.get(String(e._id)) || [];
      const checklistDoc = checklistByEntry.get(String(e._id)) || null;

      const unit = (act?.unit || e.unit || 'Sqmt') as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      const plannedQty = roundToPrecision(Number(e.plannedQty || 0), prec);
      const actualAchievedQty = roundToPrecision(Number(e.actualAchievedQty || 0), prec);
      const pendingQty = roundToPrecision(Math.max(0, plannedQty - actualAchievedQty), prec);
      const achievementPercent =
        plannedQty > 0
          ? Math.min(100, Math.round((actualAchievedQty / plannedQty) * 10000) / 100)
          : 0;

      const beforeUploaded = entryPhotos.filter(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED'
      );
      const beforeUnavail = entryPhotos.find(
        (p) =>
          p.photoType === 'BEFORE' &&
          p.uploadStatus === 'NOT_AVAILABLE' &&
          typeof p.unavailableReason === 'string' &&
          p.unavailableReason.trim().length >= 3
      );
      const afterUploaded = entryPhotos.filter(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
      );
      const afterUnavail = entryPhotos.find(
        (p) =>
          p.photoType === 'AFTER' &&
          p.uploadStatus === 'NOT_AVAILABLE' &&
          typeof p.unavailableReason === 'string' &&
          p.unavailableReason.trim().length >= 3
      );

      const beforeSatisfied = beforeUploaded.length > 0 || Boolean(beforeUnavail);
      const afterSatisfied = afterUploaded.length > 0 || Boolean(afterUnavail);

      const beforeStageStatus: FieldPhotoStageStatusLabel =
        beforeUploaded.length > 0
          ? 'Photos Uploaded'
          : beforeUnavail
          ? 'Photos Unavailable – Reason Recorded'
          : 'Photos Pending';
      const afterStageStatus: FieldPhotoStageStatusLabel =
        afterUploaded.length > 0
          ? 'Photos Uploaded'
          : afterUnavail
          ? 'Photos Unavailable – Reason Recorded'
          : 'Photos Pending';

      const photoComplianceStatus: 'VERIFIED' | 'PHOTO_PENDING' =
        beforeSatisfied && afterSatisfied ? 'VERIFIED' : 'PHOTO_PENDING';
      const photoSummaryStatus: 'COMPLETE' | 'PARTIAL' | 'MISSING' =
        beforeSatisfied && afterSatisfied
          ? 'COMPLETE'
          : beforeSatisfied || afterSatisfied
          ? 'PARTIAL'
          : 'MISSING';

      const allUploaded = [...afterUploaded, ...beforeUploaded];
      let gpsStatus:
        | 'VERIFIED'
        | 'PENDING_ALIGNMENT'
        | 'REJECTED'
        | 'OUT_OF_RANGE_TESTING_ONLY'
        | 'UNAVAILABLE' = 'UNAVAILABLE';
      if (allUploaded.some((p) => p.gpsVerification?.verificationResult === 'REJECTED')) {
        gpsStatus = 'REJECTED';
      } else if (
        allUploaded.some(
          (p) => p.gpsVerification?.verificationResult === 'OUT_OF_RANGE_TESTING_ONLY'
        )
      ) {
        gpsStatus = 'OUT_OF_RANGE_TESTING_ONLY';
      } else if (
        allUploaded.some((p) => p.gpsVerification?.verificationResult === 'VERIFIED')
      ) {
        gpsStatus = 'VERIFIED';
      } else if (
        allUploaded.some((p) => p.gpsVerification?.verificationResult === 'PENDING_ALIGNMENT') ||
        e.hasGps
      ) {
        gpsStatus = 'PENDING_ALIGNMENT';
      }

      const templateKey = act?.checklistTemplateKey || null;
      const checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED' = !templateKey
        ? 'NOT_REQUIRED'
        : checklistDoc?.isCompleted || e.hasCompletedChecklist
        ? 'VERIFIED'
        : 'PENDING';

      return {
        _id: String(e._id),
        workDate: e.workDate,
        boqSNo: act?.boqSNo || e.boqSNo || '',
        activityId: String(e.activityId),
        activityShortName: act?.shortName || e.activityShortName || '',
        activityType: act?.activityType || e.activityType || 'Main',
        unit,
        measurementFormula: act?.measurementFormula || e.measurementFormula,
        side: e.side,
        lane: e.lane,
        fromChainageM: Number(e.fromChainageM || 0),
        toChainageM: Number(e.toChainageM || 0),
        lengthM: Number(e.lengthM || 0),
        source: e.source || 'TEAM_LEAD_INPUT',
        dprActivityLabel: e.dprActivityLabel || null,
        thicknessMm: e.thicknessMm ?? null,
        reconciliationStatus: e.reconciliationStatus || 'UNAMBIGUOUS',
        isHistoricalExcelImport: e.source === 'EXCEL_IMPORT',
        teamLeadId: String(e.teamLeadId),
        teamLeadName:
          e.source === 'EXCEL_IMPORT'
            ? e.sourceTeamLeadLabel || 'Excel DPR Import'
            : tl?.fullName || 'Unknown Team Lead',
        teamLeadUsername: e.source === 'EXCEL_IMPORT' ? 'excel.import' : tl?.username || '',
        plannedFromChainageM: Number(e.plannedFromChainageM ?? e.fromChainageM ?? 0),
        plannedToChainageM: Number(e.plannedToChainageM ?? e.toChainageM ?? 0),
        plannedLengthM: Number(e.plannedLengthM ?? e.lengthM ?? 0),
        plannedWidthM: e.plannedWidthM ?? null,
        plannedDepthM: e.plannedDepthM ?? null,
        plannedQty,
        plannedRemarks: e.plannedRemarks || '',
        plannedSubmittedAt: e.plannedSubmittedAt
          ? new Date(e.plannedSubmittedAt).toISOString()
          : null,
        actualFromChainageM: e.actualFromChainageM ?? null,
        actualToChainageM: e.actualToChainageM ?? null,
        actualLengthM: e.actualLengthM ?? null,
        actualWidthM: e.actualWidthM ?? null,
        actualDepthM: e.actualDepthM ?? null,
        calculatedQty: e.calculatedQty ?? null,
        actualAchievedQty,
        pendingQty,
        achievementPercent,
        actualRemarks: e.actualRemarks || '',
        actualSubmittedAt: e.actualSubmittedAt
          ? new Date(e.actualSubmittedAt).toISOString()
          : null,
        remarks: e.remarks || '',
        entryStage: e.entryStage || 'BEFORE',
        status: e.status,
        photoComplianceStatus,
        photoSummaryStatus,
        gpsStatus,
        checklistStatus,
        checklistTemplateKey: templateKey,
        before: {
          stageStatus: beforeStageStatus,
          isSatisfied: beforeSatisfied,
          uploadedCount: beforeUploaded.length,
          photos: beforeUploaded,
          unavailableReason: beforeUnavail?.unavailableReason || null,
          unavailableNotes: beforeUnavail?.unavailableNotes || '',
        },
        after: {
          stageStatus: afterStageStatus,
          isSatisfied: afterSatisfied,
          uploadedCount: afterUploaded.length,
          photos: afterUploaded,
          unavailableReason: afterUnavail?.unavailableReason || null,
          unavailableNotes: afterUnavail?.unavailableNotes || '',
        },
        checklist: {
          required: Boolean(templateKey),
          templateKey,
          confirmationStatus:
            act?.checklistConfirmationStatus || 'NOT_CONFIGURED',
          status: checklistStatus,
          requiresQARecheck: Boolean(e.requiresQARecheck),
          qaRecheckNotice: e.qaRecheckNotice || null,
          submittedChecklist: checklistDoc
            ? {
                _id: String(checklistDoc._id),
                checklistType: checklistDoc.checklistType,
                isCompleted: Boolean(checklistDoc.isCompleted),
                completedSections: checklistDoc.completedSections || [],
                submittedByName: checklistDoc.submittedByName,
                submittedByRole: checklistDoc.submittedByRole,
                submittedAt: checklistDoc.submittedAt
                  ? new Date(checklistDoc.submittedAt).toISOString()
                  : null,
                headerData: checklistDoc.headerData || {},
                items: checklistDoc.items || [],
                auditTrail: checklistDoc.auditTrail || [],
              }
            : null,
        },
        editCount: Number(e.editCount || 0),
        createdAt: e.createdAt ? new Date(e.createdAt).toISOString() : '',
        updatedAt: e.updatedAt ? new Date(e.updatedAt).toISOString() : '',
      };
    });

    const photoFilter =
      typeof queryParams.photoStatus === 'string'
        ? queryParams.photoStatus.trim().toUpperCase()
        : 'ALL';

    const filtered = enrichedAll.filter((item) => {
      if (photoFilter === 'VERIFIED') return item.photoComplianceStatus === 'VERIFIED';
      if (photoFilter === 'PHOTO_PENDING') return item.photoComplianceStatus === 'PHOTO_PENDING';
      if (photoFilter === 'PARTIAL') return item.photoSummaryStatus === 'PARTIAL';
      if (photoFilter === 'MISSING') return item.photoSummaryStatus === 'MISSING';
      return true;
    });

    const summary = {
      totalSubmissions: filtered.length,
      plannedCount: filtered.filter((i) => i.status === 'PLANNED').length,
      partialCount: filtered.filter((i) => i.status === 'PARTIALLY_COMPLETED').length,
      completedCount: filtered.filter((i) => i.status === 'COMPLETED').length,
      photoVerifiedCount: filtered.filter((i) => i.photoComplianceStatus === 'VERIFIED').length,
      photoPendingCount: filtered.filter((i) => i.photoComplianceStatus === 'PHOTO_PENDING').length,
      gpsVerifiedCount: filtered.filter((i) => i.gpsStatus === 'VERIFIED').length,
      gpsPendingAlignmentCount: filtered.filter((i) => i.gpsStatus === 'PENDING_ALIGNMENT').length,
      gpsRejectedCount: filtered.filter(
        (i) => i.gpsStatus === 'REJECTED' || i.gpsStatus === 'OUT_OF_RANGE_TESTING_ONLY'
      ).length,
      gpsOutOfRangeTestingCount: filtered.filter(
        (i) => i.gpsStatus === 'OUT_OF_RANGE_TESTING_ONLY'
      ).length,
      gpsUnavailableCount: filtered.filter((i) => i.gpsStatus === 'UNAVAILABLE').length,
      checklistVerifiedCount: filtered.filter((i) => i.checklistStatus === 'VERIFIED').length,
      checklistPendingCount: filtered.filter((i) => i.checklistStatus === 'PENDING').length,
      checklistNotRequiredCount: filtered.filter((i) => i.checklistStatus === 'NOT_REQUIRED').length,
    };

    const page = Math.max(1, Number(queryParams.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(queryParams.limit) || 20));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const paged = filtered.slice((safePage - 1) * limit, safePage * limit);

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
        laneOptions: project.laneOptions,
      },
      summary,
      submissions: paged,
      pagination: {
        page: safePage,
        limit,
        total,
        totalPages,
      },
      availableDates: (allAvailableDates as string[]).sort((a, b) => b.localeCompare(a)),
      activitiesFilterOptions: activities.map((a) => ({
        _id: String(a._id),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        activityType: a.activityType,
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
}
