import mongoose from 'mongoose';
import {
  DailyWorkEntry,
  DailyWorkEntryDocument,
  IDailyWorkEntry,
  Activity,
  IActivity,
  Project,
  IProject,
  Rfi,
  WorkEntryAuditLog,
  WorkPhoto,
  QualityInspectionChecklist,
} from '../models';
import { AuthUserPayload } from '../middleware/auth.middleware';
import { CreateWorkEntryInput, UpdateWorkEntryInput } from '../validators/workEntry.validator';
import { KeyedMutex } from '../utils/mutex';
import { ensureBfhlMasterData } from '../utils/seedBfhlMaster';
import { calculateActivityQuantity, formatChainageKmText } from '../utils/quantityCalculator';
import { BillingService } from './billing.service';
import { PhotoService } from './photo.service';
import { RfiService } from './rfi.service';

export function getIndiaBusinessDateStr(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

export class WorkEntryService {
  public static async resolveProject(projectId?: string): Promise<IProject> {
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

  public static async resolveActivity(activityId: string): Promise<IActivity> {
    const activity = await Activity.findById(activityId).exec();
    if (!activity || !activity.isActive) {
      const err = new Error('Selected BFHL activity was not found or is inactive.');
      (err as any).statusCode = 404;
      throw err;
    }
    return activity;
  }

  public static validateSideAndLane(project: IProject, side: string, lane: string): void {
    const validSides = project.confirmedSides?.length ? project.confirmedSides : ['LHS', 'RHS'];
    if (!validSides.includes(side)) {
      const err = new Error(`Select a valid side (${validSides.join(', ')}).`);
      (err as any).statusCode = 400;
      throw err;
    }
    const validLanes = project.laneOptions?.length ? project.laneOptions : ['F/L', 'S/L', 'F/L & S/L'];
    if (!validLanes.includes(lane)) {
      const err = new Error(`Select a valid lane (${validLanes.join(', ')}).`);
      (err as any).statusCode = 400;
      throw err;
    }
  }

  public static validateActivityMeasurements(
    activity: IActivity,
    lengthM: number,
    widthM: number | null | undefined,
    depthM: number | null | undefined,
    enteredQty: number | null | undefined,
    stage: 'BEFORE' | 'COMPLETED'
  ): number {
    if (!Number.isFinite(lengthM) || lengthM <= 0) {
      throw new Error('Calculated length must be greater than 0 metres.');
    }

    if (activity.measurementFormula === 'DIRECT_QTY') {
      if (typeof enteredQty !== 'number' || !Number.isFinite(enteredQty) || (stage === 'BEFORE' ? enteredQty <= 0 : enteredQty < 0)) {
        throw new Error(
          `Direct quantity (${activity.unit}) is required for ${activity.shortName}.`
        );
      }
      return enteredQty;
    }

    // For VOLUME_L_W_D whose BOQ rule is still PENDING_CONFIRMATION, accept explicit verified enteredQty
    // without inventing missing width/depth, while computing L x W x D if all dimensions are supplied.
    if (
      activity.measurementRuleStatus === 'PENDING_CONFIRMATION' &&
      activity.measurementFormula === 'VOLUME_L_W_D' &&
      (widthM === null || widthM === undefined || depthM === null || depthM === undefined)
    ) {
      if (
        typeof enteredQty === 'number' &&
        Number.isFinite(enteredQty) &&
        (stage === 'BEFORE' ? enteredQty > 0 : enteredQty >= 0)
      ) {
        return enteredQty;
      }
      throw new Error(
        `${activity.shortName} measurement rule is pending BOQ confirmation. Enter verified quantity (${activity.unit}) or provide both width and depth.`
      );
    }

    if (activity.requiresWidth && (typeof widthM !== 'number' || !Number.isFinite(widthM) || widthM <= 0)) {
      throw new Error(`Width (m) is required and must be greater than 0 for ${activity.shortName} (${activity.unit}).`);
    }

    if (activity.requiresDepth && (typeof depthM !== 'number' || !Number.isFinite(depthM) || depthM <= 0)) {
      throw new Error(`Depth (m) is required and must be greater than 0 for ${activity.shortName} (${activity.unit}).`);
    }

    const calc = calculateActivityQuantity({
      formula: activity.measurementFormula,
      unit: activity.unit,
      lengthM,
      widthM,
      depthM,
      enteredQty,
    });

    if (calc.quantity === null || calc.quantity <= 0) {
      throw new Error(`Could not compute valid quantity for ${activity.shortName}. Check dimensions.`);
    }

    if (typeof enteredQty === 'number' && Number.isFinite(enteredQty) && enteredQty >= 0) {
      return enteredQty;
    }

    return calc.quantity;
  }

  public static async createWorkEntry(
    author: AuthUserPayload,
    input: CreateWorkEntryInput
  ): Promise<{ entry: DailyWorkEntryDocument }> {
    const project = await this.resolveProject(input.projectId);
    const activity = await this.resolveActivity(input.activityId);
    this.validateSideAndLane(project, input.side, input.lane);

    let linkedRfi: { _id: mongoose.Types.ObjectId; rfiNumber: string } | null = null;
    if (input.rfiId) {
      const rfiDoc = await Rfi.findOne({ _id: input.rfiId, isDeleted: { $ne: true } }).lean();
      if (!rfiDoc) {
        const err = new Error('Linked RFI record was not found.');
        (err as any).statusCode = 404;
        throw err;
      }
      if (rfiDoc.projectId.toString() !== project._id.toString()) {
        const err = new Error('Linked RFI belongs to a different project.');
        (err as any).statusCode = 403;
        throw err;
      }
      if (author.role === 'team_lead' && rfiDoc.teamLeadId.toString() !== author.id) {
        const err = new Error('Forbidden: You can only link daily work entries to your own RFI.');
        (err as any).statusCode = 403;
        throw err;
      }
      linkedRfi = { _id: rfiDoc._id, rfiNumber: rfiDoc.rfiNumber };
    }

    const plannedLenM = input.toChainageM - input.fromChainageM;
    const computedPlannedQty = this.validateActivityMeasurements(
      activity,
      plannedLenM,
      input.widthM,
      input.depthM,
      input.plannedQty,
      'BEFORE'
    );

    const lockKey = `${project._id.toString()}:${input.workDate}:${input.side}:${activity._id.toString()}`;

    return KeyedMutex.runExclusive(lockKey, async () => {
      const conflict = await DailyWorkEntry.findOverlapConflict({
        workDate: input.workDate,
        side: input.side,
        lane: input.lane,
        activityId: activity._id,
        fromChainageM: input.fromChainageM,
        toChainageM: input.toChainageM,
      });

      if (conflict) {
        const error = new Error(
          `Overlapping work already exists on ${input.workDate} (${input.side}, ${input.lane}) for ${activity.shortName}. ` +
            `Existing entry ${conflict.fromChainageText} to ${conflict.toChainageText} conflicts with ${formatChainageKmText(input.fromChainageM)} to ${formatChainageKmText(input.toChainageM)}.`
        );
        (error as any).statusCode = 409;
        (error as any).conflictEntry = {
          _id: conflict._id,
          workDate: conflict.workDate,
          activityShortName: conflict.activityShortName,
          side: conflict.side,
          lane: conflict.lane,
          fromChainageM: conflict.fromChainageM,
          toChainageM: conflict.toChainageM,
          fromChainageText: conflict.fromChainageText,
          toChainageText: conflict.toChainageText,
          plannedQty: conflict.plannedQty,
          unit: conflict.unit,
          status: conflict.status,
        };
        throw error;
      }

      const isMorningPlan =
        (input.status === 'PLANNED' || !input.status) &&
        (input.entryStage === 'BEFORE' || !input.entryStage);
      if (!isMorningPlan) {
        const err = new Error(
          'BEFORE WORK PHOTO REQUIRED: New entries must start with Morning Plan + Before Work live camera photo before submitting Evening Actual Work.'
        );
        (err as any).statusCode = 422;
        (err as any).code = 'BEFORE_WORK_PHOTO_REQUIRED';
        throw err;
      }

      const entryData: Partial<IDailyWorkEntry> = {
        projectId: project._id,
        teamLeadId: new mongoose.Types.ObjectId(author.id),
        createdById: new mongoose.Types.ObjectId(author.id),
        workDate: input.workDate,
        rfiId: linkedRfi ? linkedRfi._id : null,
        rfiNumber: linkedRfi ? linkedRfi.rfiNumber : null,
        activityId: activity._id,
        activityType: activity.activityType,
        activityShortName: activity.shortName,
        boqSNo: activity.boqSNo,
        boqDescription: activity.boqDescription,
        unit: activity.unit,
        measurementFormula: activity.measurementFormula,
        side: input.side,
        lane: input.lane,
        fromChainageM: input.fromChainageM,
        toChainageM: input.toChainageM,
        lengthM: plannedLenM,
        widthM: input.widthM ?? null,
        depthM: input.depthM ?? null,
        plannedFromChainageM: input.fromChainageM,
        plannedToChainageM: input.toChainageM,
        plannedLengthM: plannedLenM,
        plannedWidthM: input.widthM ?? null,
        plannedDepthM: input.depthM ?? null,
        plannedQty: computedPlannedQty,
        plannedRemarks: input.plannedRemarks || input.remarks || '',
        plannedSubmittedAt: new Date(),
        achievedToday: isMorningPlan ? 0 : (input.achievedToday ?? computedPlannedQty),
        actualAchievedQty: isMorningPlan ? 0 : (input.actualAchievedQty ?? computedPlannedQty),
        actualSubmittedAt: isMorningPlan ? null : new Date(),
        entryStage: isMorningPlan ? 'BEFORE' : 'COMPLETED',
        status: isMorningPlan ? 'PLANNED' : (input.status || 'COMPLETED'),
        remarks: input.remarks || '',
        hasGps: !!input.gpsCoordinates,
        gpsCoordinates: input.gpsCoordinates || null,
        editCount: 0,
      };

      const entry = new DailyWorkEntry(entryData);
      await entry.save();
      if (linkedRfi) {
        await RfiService.linkWorkEntryToRfi({
          rfiId: linkedRfi._id,
          workEntryId: entry._id,
          workDate: entry.workDate,
          activityShortName: entry.activityShortName,
          fromChainageText: formatChainageKmText(entry.fromChainageM),
          toChainageText: formatChainageKmText(entry.toChainageM),
          actor: author,
        });
      }
      if (entry.entryStage === 'COMPLETED') {
        await BillingService.syncWorkEntryBilling(entry, author, { isEdit: false });
      }
      return { entry };
    });
  }

  public static async attachPhotoSummaries(entries: any[]): Promise<any[]> {
    if (entries.length === 0) return entries;
    const ids = entries.map((e) => e._id);
    const rfiIds = Array.from(
      new Set(entries.map((e) => e.rfiId).filter(Boolean).map((id) => String(id)))
    );
    const [photos, linkedRfis] = await Promise.all([
      WorkPhoto.find({ workEntryId: { $in: ids } })
        .select('workEntryId photoType uploadStatus unavailableReason gpsVerification')
        .lean(),
      rfiIds.length > 0
        ? Rfi.find({ _id: { $in: rfiIds }, isDeleted: { $ne: true } })
            .select('_id rfiNumber status submissionDate comparisonSummary originalDocument.originalFileName')
            .lean()
        : Promise.resolve([]),
    ]);

    const rfiMap = new Map<string, any>();
    for (const r of linkedRfis as any[]) {
      rfiMap.set(String(r._id), {
        _id: String(r._id),
        rfiNumber: r.rfiNumber,
        status: r.status,
        submissionDate: r.submissionDate,
        comparisonStatus: r.comparisonSummary?.status || 'NOT_APPLICABLE',
        originalFileName: r.originalDocument?.originalFileName || '',
      });
    }

    const byEntry = new Map<string, any[]>();
    for (const p of photos) {
      const k = String(p.workEntryId);
      const list = byEntry.get(k) || [];
      list.push(p);
      byEntry.set(k, list);
    }

    return entries.map((e) => {
      const list = byEntry.get(String(e._id)) || [];
      const beforeUploaded = list.filter((p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED');
      const beforeUnavailable = list.find((p) => p.photoType === 'BEFORE' && p.uploadStatus === 'NOT_AVAILABLE');
      const afterUploaded = list.filter((p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED');
      const afterUnavailable = list.find((p) => p.photoType === 'AFTER' && p.uploadStatus === 'NOT_AVAILABLE');

      const gpsVerifiedCount = list.filter(
        (p) => p.uploadStatus === 'UPLOADED' && p.gpsVerification?.verificationResult === 'VERIFIED'
      ).length;
      const gpsPendingAlignmentCount = list.filter(
        (p) => p.uploadStatus === 'UPLOADED' && p.gpsVerification?.verificationResult === 'PENDING_ALIGNMENT'
      ).length;
      const gpsOutOfRangeTestingCount = list.filter(
        (p) =>
          p.uploadStatus === 'UPLOADED' &&
          p.gpsVerification?.verificationResult === 'OUT_OF_RANGE_TESTING_ONLY'
      ).length;

      const beforeVerifiedCount = beforeUploaded.filter(
        (p) => p.gpsVerification?.verificationResult === 'VERIFIED'
      ).length;
      const afterVerifiedCount = afterUploaded.filter(
        (p) => p.gpsVerification?.verificationResult === 'VERIFIED'
      ).length;
      const beforeSatisfied = beforeVerifiedCount > 0;
      const afterSatisfied = afterVerifiedCount > 0;

      const plain = typeof e.toObject === 'function' ? e.toObject({ virtuals: true }) : e;
      const rfiSummary = plain.rfiId ? rfiMap.get(String(plain.rfiId)) || null : null;

      return {
        ...plain,
        rfiSummary,
        photoSummary: {
          beforeCount: beforeUploaded.length,
          beforeUnavailable: !!beforeUnavailable,
          beforeSatisfied,
          afterCount: afterUploaded.length,
          afterUnavailable: !!afterUnavailable,
          afterSatisfied,
          gpsVerifiedCount,
          gpsPendingAlignmentCount,
          gpsOutOfRangeTestingCount,
          overallStatus:
            beforeSatisfied && afterSatisfied
              ? 'COMPLETE'
              : beforeSatisfied || afterSatisfied
              ? 'PARTIAL'
              : 'MISSING',
        },
      };
    });
  }

  public static async listWorkEntries(
    user: AuthUserPayload,
    queryParams: Record<string, any>
  ) {
    const filter: Record<string, any> = { isDeleted: { $ne: true } };

    if (user.role === 'team_lead') {
      filter.teamLeadId = new mongoose.Types.ObjectId(user.id);
    } else if (queryParams.teamLeadId && mongoose.Types.ObjectId.isValid(queryParams.teamLeadId)) {
      filter.teamLeadId = new mongoose.Types.ObjectId(queryParams.teamLeadId);
    }

    if (queryParams.workDate) {
      filter.workDate = String(queryParams.workDate);
    } else if (queryParams.startDate || queryParams.endDate) {
      filter.workDate = {};
      if (queryParams.startDate) filter.workDate.$gte = String(queryParams.startDate);
      if (queryParams.endDate) filter.workDate.$lte = String(queryParams.endDate);
    }

    if (queryParams.activityId && mongoose.Types.ObjectId.isValid(queryParams.activityId)) {
      filter.activityId = new mongoose.Types.ObjectId(queryParams.activityId);
    } else if (queryParams.activityType && ['Main', 'Miscellaneous'].includes(queryParams.activityType)) {
      filter.activityType = queryParams.activityType;
    }

    if (queryParams.side) {
      filter.side = String(queryParams.side);
    }

    if (queryParams.status && ['PLANNED', 'PARTIALLY_COMPLETED', 'COMPLETED', 'PENDING'].includes(queryParams.status)) {
      filter.status = queryParams.status;
    }

    if (queryParams.search && String(queryParams.search).trim()) {
      const rx = new RegExp(String(queryParams.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { activityShortName: rx },
        { boqDescription: rx },
        { boqSNo: rx },
        { plannedRemarks: rx },
        { actualRemarks: rx },
      ];
    }

    const page = Math.max(1, Number(queryParams.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(queryParams.limit) || 30));
    const skip = (page - 1) * limit;

    const [rawEntries, total] = await Promise.all([
      DailyWorkEntry.find(filter)
        .populate('teamLeadId', 'fullName username email')
        .sort({ workDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      DailyWorkEntry.countDocuments(filter).exec(),
    ]);

    const entries = await this.attachPhotoSummaries(rawEntries);

    return {
      entries,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  public static async getDashboardSummary(user: AuthUserPayload, businessDate?: string) {
    const today = businessDate && /^\d{4}-\d{2}-\d{2}$/.test(businessDate)
      ? businessDate
      : getIndiaBusinessDateStr();

    const baseFilter: Record<string, any> = {
      isDeleted: { $ne: true },
    };
    if (user.role === 'team_lead') {
      baseFilter.teamLeadId = new mongoose.Types.ObjectId(user.id);
    }

    const [todayEntries, allCount, pendingEntriesRaw, recentEntriesRaw] = await Promise.all([
      DailyWorkEntry.find({ ...baseFilter, workDate: today }).sort({ createdAt: -1 }).exec(),
      DailyWorkEntry.countDocuments(baseFilter).exec(),
      DailyWorkEntry.find({
        ...baseFilter,
        status: { $in: ['PLANNED', 'PARTIALLY_COMPLETED', 'PENDING'] },
      })
        .sort({ workDate: -1, createdAt: -1 })
        .limit(20)
        .exec(),
      DailyWorkEntry.find(baseFilter).sort({ workDate: -1, createdAt: -1 }).limit(8).exec(),
    ]);

    const todayPlannedCount = todayEntries.length;
    const todayCompletedCount = todayEntries.filter((e) => e.status === 'COMPLETED').length;
    const todayPartialCount = todayEntries.filter((e) => e.status === 'PARTIALLY_COMPLETED').length;
    const todayAwaitingActualCount = todayEntries.filter((e) => e.status === 'PLANNED').length;

    const morningStatus =
      todayPlannedCount === 0
        ? 'NOT_STARTED'
        : 'SUBMITTED';

    const eveningStatus =
      todayPlannedCount === 0
        ? 'NO_PLAN_YET'
        : todayAwaitingActualCount === 0 && todayPartialCount === 0
        ? 'COMPLETED'
        : todayCompletedCount > 0 || todayPartialCount > 0
        ? 'IN_PROGRESS'
        : 'PENDING';

    const [pendingEntries, recentSubmissions] = await Promise.all([
      this.attachPhotoSummaries(pendingEntriesRaw),
      this.attachPhotoSummaries(recentEntriesRaw),
    ]);

    return {
      businessDate: today,
      morningStatus,
      eveningStatus,
      counts: {
        todayPlanned: todayPlannedCount,
        todayCompleted: todayCompletedCount,
        todayPartial: todayPartialCount,
        todayAwaitingActual: todayAwaitingActualCount,
        totalSubmissions: allCount,
        pendingEntries: pendingEntries.length,
      },
      pendingEntries,
      recentSubmissions,
    };
  }

  public static async getWorkEntryById(user: AuthUserPayload, id: string) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(id)
      .populate('teamLeadId', 'fullName username email')
      .populate('lastEditedById', 'fullName username email role')
      .exec();

    if (!entry || (entry.isDeleted && user.role !== 'admin')) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    const ownerId = (entry.teamLeadId as any)?._id
      ? (entry.teamLeadId as any)._id.toString()
      : entry.teamLeadId?.toString();

    if (user.role === 'team_lead' && ownerId !== user.id) {
      const err = new Error('Forbidden: You can only view your own submissions.');
      (err as any).statusCode = 403;
      throw err;
    }

    const [enriched] = await this.attachPhotoSummaries([entry]);
    return enriched;
  }

  public static async updateWorkEntry(
    editor: AuthUserPayload,
    id: string,
    input: UpdateWorkEntryInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(id).exec();
    if (!entry || entry.isDeleted) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (editor.role === 'team_lead' && entry.teamLeadId.toString() !== editor.id) {
      const err = new Error('Forbidden: Team Leads can only edit their own work entries.');
      (err as any).statusCode = 403;
      throw err;
    }

    const project = await this.resolveProject(entry.projectId.toString());
    const activity = await this.resolveActivity(input.activityId || entry.activityId.toString());

    const targetWorkDate = input.workDate ?? entry.workDate;
    const targetSide = input.side ?? entry.side;
    const targetLane = input.lane ?? entry.lane;
    this.validateSideAndLane(project, targetSide, targetLane);

    const targetStage = input.entryStage ?? entry.entryStage;
    const isActualSubmission =
      targetStage === 'COMPLETED' ||
      input.actualAchievedQty !== undefined ||
      input.actualFromChainageM !== undefined ||
      input.actualToChainageM !== undefined;

    const targetFromCh =
      input.actualFromChainageM ??
      input.fromChainageM ??
      input.plannedFromChainageM ??
      entry.fromChainageM;
    const targetToCh =
      input.actualToChainageM ??
      input.toChainageM ??
      input.plannedToChainageM ??
      entry.toChainageM;

    if (targetToCh <= targetFromCh) {
      const err = new Error(
        `Invalid chainage range: To Chainage (${formatChainageKmText(targetToCh)}) must be strictly greater than From Chainage (${formatChainageKmText(targetFromCh)}).`
      );
      (err as any).statusCode = 400;
      throw err;
    }

    // Validate dimensions & quantity
    if (isActualSubmission) {
      const actualLen = targetToCh - targetFromCh;
      const actualW = input.actualWidthM !== undefined ? input.actualWidthM : (input.widthM !== undefined ? input.widthM : entry.actualWidthM ?? entry.plannedWidthM);
      const actualD = input.actualDepthM !== undefined ? input.actualDepthM : (input.depthM !== undefined ? input.depthM : entry.actualDepthM ?? entry.plannedDepthM);
      const actualQty = input.actualAchievedQty ?? input.achievedToday ?? entry.actualAchievedQty;
      this.validateActivityMeasurements(activity, actualLen, actualW, actualD, actualQty, 'COMPLETED');
    } else {
      const plannedLen = targetToCh - targetFromCh;
      const plannedW = input.plannedWidthM !== undefined ? input.plannedWidthM : (input.widthM !== undefined ? input.widthM : entry.plannedWidthM);
      const plannedD = input.plannedDepthM !== undefined ? input.plannedDepthM : (input.depthM !== undefined ? input.depthM : entry.plannedDepthM);
      const plannedQ = input.plannedQty ?? entry.plannedQty;
      this.validateActivityMeasurements(activity, plannedLen, plannedW, plannedD, plannedQ, 'BEFORE');
    }

    // Mandatory live camera + strict 100 m GPS verification before finalizing actual work submission
    if (isActualSubmission) {
      await PhotoService.assertStrictPhotosForCompletion(entry, targetFromCh, targetToCh);
    }

    // Quality Inspection Checklist gate (only if configured on the Activity Master)
    if (activity.checklistTemplateKey && isActualSubmission) {
      const checklist = await QualityInspectionChecklist.findOne({ workEntryId: entry._id }).lean();
      if (!checklist) {
        const err = new Error(
          `Cannot submit Evening Actual Work for ${activity.shortName}: Complete the ${activity.checklistTemplateKey} Quality Inspection Checklist first.`
        );
        (err as any).statusCode = 422;
        (err as any).code = 'CHECKLIST_REQUIRED';
        throw err;
      }
      if (!checklist.isCompleted) {
        const err = new Error(
          `The ${activity.checklistTemplateKey} Quality Inspection Checklist is incomplete. Complete all items first.`
        );
        (err as any).statusCode = 422;
        (err as any).code = 'CHECKLIST_INCOMPLETE';
        throw err;
      }
    }

    const lockKey = `${project._id.toString()}:${targetWorkDate}:${targetSide}:${activity._id.toString()}`;

    return KeyedMutex.runExclusive(lockKey, async () => {
      const conflict = await DailyWorkEntry.findOverlapConflict({
        workDate: targetWorkDate,
        side: targetSide,
        lane: targetLane,
        activityId: activity._id,
        fromChainageM: targetFromCh,
        toChainageM: targetToCh,
        excludeId: entry._id,
      });

      if (conflict) {
        const error = new Error(
          `Overlapping work already exists on ${targetWorkDate} (${targetSide}, ${targetLane}) for ${activity.shortName}. ` +
            `Existing entry ${conflict.fromChainageText} to ${conflict.toChainageText} conflicts with ${formatChainageKmText(targetFromCh)} to ${formatChainageKmText(targetToCh)}.`
        );
        (error as any).statusCode = 409;
        (error as any).conflictEntry = {
          _id: conflict._id,
          workDate: conflict.workDate,
          activityShortName: conflict.activityShortName,
          side: conflict.side,
          lane: conflict.lane,
          fromChainageText: conflict.fromChainageText,
          toChainageText: conflict.toChainageText,
          status: conflict.status,
        };
        throw error;
      }

      const changedFields: string[] = [];
      const previousValues: Record<string, unknown> = {};
      const newValues: Record<string, unknown> = {};

      const track = (field: string, nextVal: any, prevVal: any) => {
        if (nextVal !== undefined && JSON.stringify(nextVal) !== JSON.stringify(prevVal)) {
          changedFields.push(field);
          previousValues[field] = prevVal;
          newValues[field] = nextVal;
        }
      };

      track('workDate', input.workDate, entry.workDate);
      if (input.activityId && activity._id.toString() !== entry.activityId.toString()) {
        track('activityId', activity._id.toString(), entry.activityId.toString());
        track('activityShortName', activity.shortName, entry.activityShortName);
      }
      track('side', input.side, entry.side);
      track('lane', input.lane, entry.lane);
      track('plannedFromChainageM', input.plannedFromChainageM ?? input.fromChainageM, entry.plannedFromChainageM);
      track('plannedToChainageM', input.plannedToChainageM ?? input.toChainageM, entry.plannedToChainageM);
      track('plannedWidthM', input.plannedWidthM ?? input.widthM, entry.plannedWidthM);
      track('plannedDepthM', input.plannedDepthM ?? input.depthM, entry.plannedDepthM);
      track('plannedQty', input.plannedQty, entry.plannedQty);
      track('plannedRemarks', input.plannedRemarks, entry.plannedRemarks);
      track('actualFromChainageM', input.actualFromChainageM, entry.actualFromChainageM);
      track('actualToChainageM', input.actualToChainageM, entry.actualToChainageM);
      track('actualWidthM', input.actualWidthM, entry.actualWidthM);
      track('actualDepthM', input.actualDepthM, entry.actualDepthM);
      track('actualAchievedQty', input.actualAchievedQty, entry.actualAchievedQty);
      track('actualRemarks', input.actualRemarks, entry.actualRemarks);
      track('entryStage', input.entryStage, entry.entryStage);
      track('status', input.status, entry.status);
      track('remarks', input.remarks, entry.remarks);

      if (changedFields.length === 0) {
        const err = new Error('No fields were modified in this update.');
        (err as any).statusCode = 400;
        throw err;
      }

      if (input.workDate !== undefined) entry.workDate = input.workDate;
      if (input.activityId) {
        entry.activityId = activity._id;
        entry.activityType = activity.activityType;
        entry.activityShortName = activity.shortName;
        entry.boqSNo = activity.boqSNo;
        entry.boqDescription = activity.boqDescription;
        entry.unit = activity.unit;
        entry.measurementFormula = activity.measurementFormula;
      }
      if (input.side !== undefined) entry.side = input.side;
      if (input.lane !== undefined) entry.lane = input.lane;

      if (input.plannedFromChainageM !== undefined) entry.plannedFromChainageM = input.plannedFromChainageM;
      else if (input.fromChainageM !== undefined && !isActualSubmission) entry.plannedFromChainageM = input.fromChainageM;

      if (input.plannedToChainageM !== undefined) entry.plannedToChainageM = input.plannedToChainageM;
      else if (input.toChainageM !== undefined && !isActualSubmission) entry.plannedToChainageM = input.toChainageM;

      if (input.plannedWidthM !== undefined) entry.plannedWidthM = input.plannedWidthM;
      else if (input.widthM !== undefined && !isActualSubmission) entry.plannedWidthM = input.widthM;

      if (input.plannedDepthM !== undefined) entry.plannedDepthM = input.plannedDepthM;
      else if (input.depthM !== undefined && !isActualSubmission) entry.plannedDepthM = input.depthM;

      if (input.plannedQty !== undefined) entry.plannedQty = input.plannedQty;
      if (input.plannedRemarks !== undefined) entry.plannedRemarks = input.plannedRemarks;

      if (input.actualFromChainageM !== undefined) entry.actualFromChainageM = input.actualFromChainageM;
      if (input.actualToChainageM !== undefined) entry.actualToChainageM = input.actualToChainageM;
      if (input.actualWidthM !== undefined) entry.actualWidthM = input.actualWidthM;
      if (input.actualDepthM !== undefined) entry.actualDepthM = input.actualDepthM;
      if (input.actualAchievedQty !== undefined) {
        entry.actualAchievedQty = input.actualAchievedQty;
        entry.achievedToday = input.actualAchievedQty ?? 0;
        entry.actualSubmittedAt = new Date();
      } else if (input.achievedToday !== undefined) {
        entry.achievedToday = input.achievedToday;
        entry.actualAchievedQty = input.achievedToday;
        entry.actualSubmittedAt = new Date();
      }
      if (input.actualRemarks !== undefined) entry.actualRemarks = input.actualRemarks;
      if (input.remarks !== undefined) entry.remarks = input.remarks;
      if (input.entryStage !== undefined) entry.entryStage = input.entryStage;
      if (input.status !== undefined) entry.status = input.status;

      entry.editCount += 1;
      entry.lastEditedById = new mongoose.Types.ObjectId(editor.id);
      entry.lastEditedAt = new Date();

      const auditLog = new WorkEntryAuditLog({
        workEntryId: entry._id,
        editedById: new mongoose.Types.ObjectId(editor.id),
        editorName: editor.fullName,
        editorRole: editor.role,
        editedAt: new Date(),
        changedFields,
        previousValues,
        newValues,
        editReason: input.editReason,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
      });

      await entry.save();
      await auditLog.save();
      await BillingService.syncWorkEntryBilling(entry, editor, {
        isEdit: Boolean(input.editReason && input.editReason.trim().length > 0),
        reason: input.editReason,
      });
      await RfiService.syncRfiStatusForEntry(entry.rfiId);

      const [enriched] = await this.attachPhotoSummaries([entry]);
      return { entry: enriched, auditLogId: auditLog._id.toString() };
    });
  }

  public static async getAuditLogs(user: AuthUserPayload, workEntryId: string) {
    if (!mongoose.Types.ObjectId.isValid(workEntryId)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(workEntryId).lean();
    if (!entry) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (user.role === 'team_lead' && entry.teamLeadId.toString() !== user.id) {
      const err = new Error('Forbidden: You can only view audit history for your own entries.');
      (err as any).statusCode = 403;
      throw err;
    }

    return WorkEntryAuditLog.find({ workEntryId: entry._id })
      .sort({ editedAt: -1 })
      .lean();
  }

  /**
   * Soft delete only (never permanently deletes records)
   */
  public static async softDeleteWorkEntry(
    user: AuthUserPayload,
    id: string,
    deletionReason: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    if (!deletionReason || deletionReason.trim().length < 5) {
      const err = new Error('A valid reason (minimum 5 characters) is required to archive an entry.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(id).exec();
    if (!entry || entry.isDeleted) {
      const err = new Error('Work entry not found or already archived.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (user.role === 'team_lead' && entry.teamLeadId.toString() !== user.id) {
      const err = new Error('Forbidden: Team Leads can only archive their own entries.');
      (err as any).statusCode = 403;
      throw err;
    }

    const auditLog = new WorkEntryAuditLog({
      workEntryId: entry._id,
      editedById: new mongoose.Types.ObjectId(user.id),
      editorName: user.fullName,
      editorRole: user.role,
      editedAt: new Date(),
      changedFields: ['isDeleted', 'deletionReason'],
      previousValues: { isDeleted: false, deletionReason: null },
      newValues: { isDeleted: true, deletionReason: deletionReason.trim() },
      editReason: deletionReason.trim(),
      ipAddress: ipAddress || null,
      userAgent: userAgent || null,
    });

    entry.isDeleted = true;
    entry.deletedAt = new Date();
    entry.deletedById = new mongoose.Types.ObjectId(user.id);
    entry.deletionReason = deletionReason.trim();

    await entry.save();
    await auditLog.save();
    await BillingService.handleWorkEntryArchived(entry, user, deletionReason.trim());
    await RfiService.syncRfiStatusForEntry(entry.rfiId);

    return { entry, auditLogId: auditLog._id.toString() };
  }
}
