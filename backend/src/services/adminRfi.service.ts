import mongoose from 'mongoose';
import {
  Activity,
  DailyWorkEntry,
  normalizeRfiNumber,
  Project,
  QualityInspectionChecklist,
  Rfi,
  User,
  WorkBillingRecord,
  WorkEntryAuditLog,
  WorkPhoto,
} from '../models';
import { ActivityUnit } from '../data/bfhlBoqSeed';
import { AuthUserPayload } from '../middleware/auth.middleware';
import { ensureBfhlMasterData } from '../utils/seedBfhlMaster';
import { parseChainageToMetres } from '../validators/workEntry.validator';
import { RfiService } from './rfi.service';

function formatChainagePlus(m: number | null | undefined): string {
  if (m === null || m === undefined || !Number.isFinite(m)) return '';
  const km = Math.floor(m / 1000);
  const rem = Math.round(m % 1000);
  return `${km}+${String(rem).padStart(3, '0')}`;
}

export class AdminRfiService {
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

  private static buildRfiBaseFilter(projectId: mongoose.Types.ObjectId, query: Record<string, any>) {
    const filter: Record<string, any> = {
      projectId,
      isDeleted: { $ne: true },
    };

    if (query.startDate || query.endDate) {
      filter.submissionDate = {};
      if (query.startDate && String(query.startDate).trim()) {
        filter.submissionDate.$gte = String(query.startDate).trim();
      }
      if (query.endDate && String(query.endDate).trim()) {
        filter.submissionDate.$lte = String(query.endDate).trim();
      }
      if (Object.keys(filter.submissionDate).length === 0) delete filter.submissionDate;
    }

    if (query.activityId && mongoose.Types.ObjectId.isValid(String(query.activityId))) {
      filter.activityId = new mongoose.Types.ObjectId(String(query.activityId));
    }

    if (query.side && ['LHS', 'RHS', 'BOTH'].includes(String(query.side).toUpperCase())) {
      filter.side = String(query.side).toUpperCase();
    }

    if (query.teamLeadId && mongoose.Types.ObjectId.isValid(String(query.teamLeadId))) {
      filter.teamLeadId = new mongoose.Types.ObjectId(String(query.teamLeadId));
    }

    if (
      query.status &&
      ['SUBMITTED', 'LINKED_TO_WORK', 'WORK_COMPLETED'].includes(String(query.status))
    ) {
      filter.status = String(query.status);
    }

    const vFilter = String(query.verificationFilter || 'ALL').toUpperCase();
    if (vFilter === 'MISMATCH') {
      filter['comparisonSummary.status'] = {
        $in: ['RFI_CHAINAGE_MISMATCH', 'RFI_CHAINAGE_PARTIALLY_MATCHED', 'RFI_SIDE_MISMATCH'],
      };
    } else if (vFilter === 'NEEDS_VERIFICATION') {
      filter.$or = [
        {
          'comparisonSummary.status': {
            $in: [
              'RFI_DETAILS_NEED_VERIFICATION',
              'RFI_CHAINAGE_PARTIALLY_MATCHED',
              'RFI_CHAINAGE_MISMATCH',
              'RFI_SIDE_MISMATCH',
            ],
          },
        },
        { 'ocrMetadata.lowConfidenceFields.0': { $exists: true } },
        { fromChainageM: null },
        { toChainageM: null },
        { side: '' },
      ];
    } else if (vFilter === 'MATCHED') {
      filter['comparisonSummary.status'] = 'RFI_DETAILS_MATCHED';
    }

    return filter;
  }

  public static async listAdminRfis(query: Record<string, any>) {
    const project = await this.resolveProject(query.projectId);
    const baseFilter = this.buildRfiBaseFilter(project._id, query);

    const rawSearch = String(query.search || '').trim();
    let searchFilter: Record<string, any> = { ...baseFilter };
    let exactMatchFound = false;

    if (rawSearch) {
      const normSearch = normalizeRfiNumber(rawSearch);
      if (normSearch.length >= 2) {
        const exactCount = await Rfi.countDocuments({
          ...baseFilter,
          rfiNumberNormalized: normSearch,
        });
        if (exactCount > 0) {
          exactMatchFound = true;
          searchFilter = {
            ...baseFilter,
            rfiNumberNormalized: normSearch,
          };
        }
      }

      if (!exactMatchFound) {
        const rx = new RegExp(rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const chM = parseChainageToMetres(rawSearch);

        // Include RFIs whose linked active DailyWorkEntry matches activity or chainage
        const linkedEntryOr: any[] = [
          { activityShortName: rx },
          { boqSNo: rx },
          { rfiNumber: rx },
          { fromChainageText: rx },
          { toChainageText: rx },
        ];
        if (chM !== null) {
          linkedEntryOr.push({
            $and: [{ fromChainageM: { $lte: chM } }, { toChainageM: { $gte: chM } }],
          });
        }

        const matchedLinkedEntries = await DailyWorkEntry.find({
          projectId: project._id,
          isDeleted: { $ne: true },
          rfiId: { $ne: null },
          $or: linkedEntryOr,
        })
          .select('rfiId')
          .lean();
        const matchedRfiIds = Array.from(
          new Set(matchedLinkedEntries.map((e) => e.rfiId).filter(Boolean))
        );

        const orClauses: any[] = [
          { rfiNumber: rx },
          { rfiNumberNormalized: rx },
          { originalRfiNumber: rx },
          { rfiWbsReference: rx },
          { requestForInspection: rx },
          { activityShortName: rx },
          { boqSNo: rx },
          { descriptionOfWorks: rx },
          { teamLeadName: rx },
          { fromChainageText: rx },
          { toChainageText: rx },
        ];
        if (chM !== null) {
          orClauses.push({
            $and: [{ fromChainageM: { $lte: chM } }, { toChainageM: { $gte: chM } }],
          });
        }
        if (matchedRfiIds.length > 0) {
          orClauses.push({ _id: { $in: matchedRfiIds } });
        }

        if (searchFilter.$or) {
          searchFilter = {
            $and: [baseFilter, { $or: orClauses }],
          };
        } else {
          searchFilter.$or = orClauses;
        }
      }
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const sortDir = String(query.sortDir || 'desc').toLowerCase() === 'asc' ? 1 : -1;
    const sortBy = String(query.sortBy || 'submissionDate');

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      submissionDate: { submissionDate: sortDir, createdAt: sortDir },
      rfiNumber: { rfiNumberNormalized: sortDir, submissionDate: -1 },
      fromChainageM: { fromChainageM: sortDir, submissionDate: -1 },
      status: { status: sortDir, submissionDate: -1 },
      createdAt: { createdAt: sortDir },
    };

    const [
      total,
      rawRfis,
      allMatchingForKpi,
      teamLeads,
      activities,
    ] = await Promise.all([
      Rfi.countDocuments(searchFilter),
      sortBy === 'linkedCount'
        ? Rfi.aggregate([
            { $match: searchFilter },
            {
              $addFields: {
                _linkedCountSort: { $size: { $ifNull: ['$linkedWorkEntryIds', []] } },
              },
            },
            { $sort: { _linkedCountSort: sortDir, submissionDate: -1 } },
            { $skip: skip },
            { $limit: limit },
            { $project: { 'ocrMetadata.rawTextPage1': 0, _linkedCountSort: 0 } },
          ])
        : Rfi.find(searchFilter)
            .select('-ocrMetadata.rawTextPage1')
            .sort(sortMap[sortBy] || sortMap.submissionDate)
            .skip(skip)
            .limit(limit)
            .lean(),
      Rfi.find(searchFilter)
        .select('_id linkedWorkEntryIds comparisonSummary.status ocrMetadata.lowConfidenceFields fromChainageM toChainageM side')
        .lean(),
      User.find({ role: 'team_lead', status: 'active' })
        .select('_id fullName username')
        .sort({ fullName: 1 })
        .lean(),
      Activity.find({ isActive: true })
        .select('_id boqSNo shortName activityType unit displayOrder')
        .sort({ displayOrder: 1 })
        .lean(),
    ]);

    const items = await RfiService.attachLinkedEntries(rawRfis);

    // Accurate DB counts (excluding soft-deleted work entries)
    const rfiIds = allMatchingForKpi.map((r) => r._id);
    const activeLinkedCount =
      rfiIds.length > 0
        ? await DailyWorkEntry.countDocuments({
            projectId: project._id,
            isDeleted: { $ne: true },
            $or: [
              { rfiId: { $in: rfiIds } },
              {
                _id: {
                  $in: Array.from(
                    new Set(
                      allMatchingForKpi.flatMap((r) =>
                        (r.linkedWorkEntryIds || []).map((id: any) => id)
                      )
                    )
                  ),
                },
              },
            ],
          })
        : 0;

    let rfisRequiringVerification = 0;
    let chainageOrSideMismatchCount = 0;

    for (const r of allMatchingForKpi as any[]) {
      const compStatus = r.comparisonSummary?.status;
      const isMismatch =
        compStatus === 'RFI_CHAINAGE_MISMATCH' ||
        compStatus === 'RFI_CHAINAGE_PARTIALLY_MATCHED' ||
        compStatus === 'RFI_SIDE_MISMATCH';
      if (isMismatch) {
        chainageOrSideMismatchCount += 1;
      }

      const needsVer =
        isMismatch ||
        compStatus === 'RFI_DETAILS_NEED_VERIFICATION' ||
        (Array.isArray(r.ocrMetadata?.lowConfidenceFields) &&
          r.ocrMetadata.lowConfidenceFields.length > 0) ||
        r.fromChainageM === null ||
        r.fromChainageM === undefined ||
        r.toChainageM === null ||
        r.toChainageM === undefined ||
        !r.side;
      if (needsVer) {
        rfisRequiringVerification += 1;
      }
    }

    return {
      overview: {
        totalSubmittedRfis: allMatchingForKpi.length,
        totalLinkedWorkEntries: activeLinkedCount,
        rfisRequiringVerification,
        chainageOrSideMismatchCount,
        teamLeads,
        activities,
      },
      rfis: items,
      exactMatchFound,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  public static async getAdminRfiDetail(user: AuthUserPayload, rfiId: string) {
    const rfiDoc = await RfiService.getAuthorizedRfiDoc(user, rfiId);
    const rfiObj = rfiDoc.toObject();
    const rfiWbsReference = rfiObj.rfiWbsReference || rfiObj.rfiNumber;
    const originalRfiNumber = rfiObj.originalRfiNumber || rfiObj.rfiNumber;

    const candidateEntryIds = Array.from(
      new Set([
        ...(rfiObj.linkedWorkEntryIds || []).map((id: any) => String(id)),
        ...(rfiObj.linkedWorkEntryId ? [String(rfiObj.linkedWorkEntryId)] : []),
      ])
    )
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const allLinkedEntries = await DailyWorkEntry.find({
      projectId: rfiObj.projectId,
      $or: [{ rfiId: rfiObj._id }, ...(candidateEntryIds.length > 0 ? [{ _id: { $in: candidateEntryIds } }] : [])],
    })
      .populate('teamLeadId', 'fullName username')
      .sort({ workDate: -1, createdAt: -1 })
      .lean();

    const activeEntriesRaw = allLinkedEntries.filter((e: any) => !e.isDeleted);
    const deletedEntriesRaw = allLinkedEntries.filter((e: any) => Boolean(e.isDeleted));
    const activeEntryIds = activeEntriesRaw.map((e: any) => e._id);
    const allEntryIdsForAudit = allLinkedEntries.map((e: any) => e._id);

    const [photosRaw, checklistsRaw, auditLogsRaw, billingRecordsRaw] = await Promise.all([
      activeEntryIds.length > 0
        ? WorkPhoto.find({ workEntryId: { $in: activeEntryIds } })
            .populate('uploadedById', 'fullName username role')
            .sort({ photoType: 1, createdAt: 1 })
            .lean()
        : Promise.resolve([]),
      activeEntryIds.length > 0
        ? QualityInspectionChecklist.find({ workEntryId: { $in: activeEntryIds } }).lean()
        : Promise.resolve([]),
      allEntryIdsForAudit.length > 0
        ? WorkEntryAuditLog.find({ workEntryId: { $in: allEntryIdsForAudit } })
            .sort({ timestamp: -1 })
            .lean()
        : Promise.resolve([]),
      activeEntryIds.length > 0
        ? WorkBillingRecord.find({
            projectId: rfiObj.projectId,
            workEntryId: { $in: activeEntryIds },
            isVoided: { $ne: true },
          })
            .select(
              'workEntryId workDate activityShortName boqSNo billableQty unit calculatedAmountInr billingStatus billReferenceNo ieStatus submissionReferenceNo'
            )
            .sort({ workDate: -1 })
            .lean()
        : Promise.resolve([]),
    ]);

    const entryMap = new Map<string, any>();
    for (const e of activeEntriesRaw as any[]) {
      entryMap.set(String(e._id), e);
    }

    // Separate unit totals (Sqmt, Cum, MT) strictly from active non-deleted work entries
    const unitBuckets = new Map<
      ActivityUnit,
      { unit: ActivityUnit; plannedQty: number; actualAchievedQty: number; pendingQty: number; activeEntryCount: number }
    >();
    const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

    for (const e of activeEntriesRaw as any[]) {
      const unit = e.unit as ActivityUnit;
      if (!unit) continue;
      const bucket = unitBuckets.get(unit) || {
        unit,
        plannedQty: 0,
        actualAchievedQty: 0,
        pendingQty: 0,
        activeEntryCount: 0,
      };
      bucket.plannedQty = round3(bucket.plannedQty + (Number(e.plannedQty) || 0));
      bucket.actualAchievedQty = round3(
        bucket.actualAchievedQty + (Number(e.actualAchievedQty) || 0)
      );
      bucket.pendingQty = round3(bucket.pendingQty + (Number(e.pendingQty) || 0));
      bucket.activeEntryCount += 1;
      unitBuckets.set(unit, bucket);
    }

    const workProgressSummary = (['Sqmt', 'Cum', 'MT'] as ActivityUnit[])
      .map((u) => unitBuckets.get(u))
      .filter((b): b is NonNullable<typeof b> => Boolean(b));

    const photosByEntry = new Map<string, any[]>();
    for (const p of photosRaw as any[]) {
      const k = String(p.workEntryId);
      const list = photosByEntry.get(k) || [];
      list.push(p);
      photosByEntry.set(k, list);
    }

    const checklistByEntry = new Map<string, any>();
    for (const c of checklistsRaw as any[]) {
      checklistByEntry.set(String(c.workEntryId), c);
    }

    const linkedEntries = (activeEntriesRaw as any[]).map((e) => {
      const ePhotos = photosByEntry.get(String(e._id)) || [];
      const uploadedPhotos = ePhotos.filter((p) => p.uploadStatus === 'UPLOADED');
      const verifiedPhotos = uploadedPhotos.filter(
        (p) => p.gpsVerification?.verificationResult === 'VERIFIED'
      );
      const chk = checklistByEntry.get(String(e._id));
      const tl = e.teamLeadId && typeof e.teamLeadId === 'object' ? e.teamLeadId : null;
      return {
        ...e,
        teamLeadId: tl ? String(tl._id) : String(e.teamLeadId),
        teamLead: tl
          ? { _id: String(tl._id), fullName: tl.fullName, username: tl.username }
          : null,
        fromChainageText: formatChainagePlus(e.fromChainageM),
        toChainageText: formatChainagePlus(e.toChainageM),
        photosCount: uploadedPhotos.length,
        verifiedPhotosCount: verifiedPhotos.length,
        checklistCompleted: chk ? Boolean(chk.isCompleted) : null,
      };
    });

    const deletedLinkedEntries = (deletedEntriesRaw as any[]).map((e) => ({
      ...e,
      fromChainageText: formatChainagePlus(e.fromChainageM),
      toChainageText: formatChainagePlus(e.toChainageM),
    }));

    // Enrich photos with their parent work entry context; NEVER count PENDING_ALIGNMENT as VERIFIED
    let verifiedCount = 0;
    let pendingAlignmentCount = 0;
    let rejectedCount = 0;
    let outOfRangeTestingCount = 0;
    const accuracies: number[] = [];

    const photos = (photosRaw as any[]).map((p) => {
      const parent = entryMap.get(String(p.workEntryId));
      if (p.uploadStatus === 'UPLOADED') {
        const res = p.gpsVerification?.verificationResult;
        if (res === 'VERIFIED') verifiedCount += 1;
        else if (res === 'PENDING_ALIGNMENT') pendingAlignmentCount += 1;
        else if (res === 'OUT_OF_RANGE_TESTING_ONLY') outOfRangeTestingCount += 1;
        else if (res === 'REJECTED') rejectedCount += 1;

        if (typeof p.gpsLocation?.accuracyM === 'number' && Number.isFinite(p.gpsLocation.accuracyM)) {
          accuracies.push(p.gpsLocation.accuracyM);
        }
      }
      return {
        ...p,
        workEntryContext: parent
          ? {
              _id: String(parent._id),
              workDate: parent.workDate,
              activityShortName: parent.activityShortName,
              boqSNo: parent.boqSNo,
              side: parent.side,
              lane: parent.lane,
              fromChainageM: parent.fromChainageM,
              toChainageM: parent.toChainageM,
            }
          : null,
      };
    });

    const checklists = (checklistsRaw as any[]).map((c) => {
      const parent = entryMap.get(String(c.workEntryId));
      return {
        _id: String(c._id),
        workEntryId: String(c.workEntryId),
        workDate: parent?.workDate || c.headerData?.workDate || '',
        activityShortName: parent?.activityShortName || '',
        templateKey: c.checklistType || '',
        templateName: c.headerData?.descriptionOfWork || `${c.checklistType || 'Quality'} Inspection Checklist`,
        isCompleted: Boolean(c.isCompleted),
        completedAt: c.submittedAt || c.updatedAt || null,
        completedByName: c.submittedByName || null,
        items: Array.isArray(c.items)
          ? c.items.map((it: any) => ({
              itemKey: it.itemCode || it.itemKey || '',
              label: it.questionText || it.label || '',
              status: it.status || 'NA',
              remarks: it.remarks || '',
            }))
          : [],
      };
    });

    const timelineAuditEvents = [
      ...(rfiObj.auditHistory || []).map((a: any, idx: number) => ({
        id: `rfi-${idx}-${new Date(a.timestamp).getTime()}`,
        source: 'RFI' as const,
        action: a.action,
        actorName: a.editedByName || rfiObj.teamLeadName,
        actorRole: a.editedByRole || 'team_lead',
        reason: a.reason || '',
        summary: a.changesSummary || '',
        timestamp: new Date(a.timestamp).toISOString(),
      })),
      ...(auditLogsRaw as any[]).map((l: any) => ({
        id: `we-${String(l._id)}`,
        source: 'WORK_ENTRY' as const,
        action: `WORK_ENTRY_${l.action}`,
        actorName: l.editedByName || 'Unknown',
        actorRole: l.editedByRole || 'team_lead',
        reason: l.reason || '',
        summary:
          Array.isArray(l.changedFields) && l.changedFields.length > 0
            ? `Updated work entry fields: ${l.changedFields.join(', ')}`
            : `Work entry ${String(l.action || 'UPDATED').toLowerCase()}`,
        timestamp: new Date(l.timestamp).toISOString(),
        workEntryId: String(l.workEntryId),
      })),
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return {
      rfi: {
        ...rfiObj,
        rfiWbsReference,
        originalRfiNumber,
        linkedEntries,
        linkedEntriesCount: linkedEntries.length,
      },
      linkedEntries,
      deletedLinkedEntries,
      workProgressSummary,
      photos,
      checklists,
      gpsSummary: {
        totalPhotos: photosRaw.filter((p: any) => p.uploadStatus === 'UPLOADED').length,
        verifiedCount,
        pendingAlignmentCount,
        rejectedCount,
        outOfRangeTestingCount,
        minAccuracyM: accuracies.length > 0 ? Math.min(...accuracies) : null,
        maxAccuracyM: accuracies.length > 0 ? Math.max(...accuracies) : null,
      },
      timelineAuditEvents,
      relatedBillingReferences: (billingRecordsRaw as any[]).map((b) => ({
        workEntryId: String(b.workEntryId),
        workDate: b.workDate,
        activityShortName: b.activityShortName,
        boqSNo: b.boqSNo,
        billableQty: b.billableQty,
        unit: b.unit,
        calculatedAmountInr: b.calculatedAmountInr,
        billingStatus: b.billingStatus,
        billReferenceNo: b.billReferenceNo || null,
        ieStatus: b.ieStatus,
        submissionReferenceNo: b.submissionReferenceNo || null,
      })),
    };
  }
}
