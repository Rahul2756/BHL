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
import { getIndiaBusinessDateStr, WorkEntryService } from './workEntry.service';
import {
  getAlignmentSlice,
  loadBfhlAlignmentPoints,
} from '../utils/chainageGpsVerifier';

const ALL_UNITS: ActivityUnit[] = ['Sqmt', 'Cum', 'MT'];

export class ReportsService {
  private static buildFilterMatch(rawQuery: Record<string, any>) {
    const parsed = parseExecutiveFilters(rawQuery);
    const match: Record<string, any> = { isDeleted: { $ne: true } };

    if (
      typeof rawQuery.workDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.workDate.trim())
    ) {
      match.workDate = rawQuery.workDate.trim();
    } else if (parsed.startDate || parsed.endDate) {
      match.workDate = {};
      if (parsed.startDate) match.workDate.$gte = parsed.startDate;
      if (parsed.endDate) match.workDate.$lte = parsed.endDate;
    }

    if (parsed.activityId && mongoose.Types.ObjectId.isValid(parsed.activityId)) {
      match.activityId = new mongoose.Types.ObjectId(parsed.activityId);
    } else if (parsed.activityType) {
      match.activityType = parsed.activityType;
    }

    if (parsed.side && parsed.side !== 'BOTH') {
      match.side = parsed.side;
    }

    if (
      typeof rawQuery.lane === 'string' &&
      rawQuery.lane.trim() &&
      rawQuery.lane !== 'ALL'
    ) {
      match.lane = rawQuery.lane.trim();
    }

    return { parsed, match };
  }

  public static async getSingleDayReport(rawQuery: Record<string, any>) {
    const project = await WorkEntryService.resolveProject();
    const [activities, teamLeads, availableDatesRaw] = await Promise.all([
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      User.find({ role: 'team_lead', status: 'active' })
        .select('fullName username email')
        .lean(),
      DailyWorkEntry.distinct('workDate', { isDeleted: { $ne: true } }),
    ]);

    const availableDates = (availableDatesRaw as string[]).sort((a, b) =>
      b.localeCompare(a)
    );

    const requestedDate =
      typeof rawQuery.workDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.workDate.trim())
        ? rawQuery.workDate.trim()
        : availableDates[0] || getIndiaBusinessDateStr();

    const { match } = this.buildFilterMatch({ ...rawQuery, workDate: requestedDate });

    const [rawEntries, historicalEntries] = await Promise.all([
      DailyWorkEntry.find(match).sort({ createdAt: 1 }).lean(),
      DailyWorkEntry.find({ isDeleted: { $ne: true } })
        .select('activityId workDate unit actualAchievedQty')
        .lean(),
    ]);

    const activityMap = new Map(activities.map((a) => [String(a._id), a]));
    const tlMap = new Map(teamLeads.map((u) => [String(u._id), u]));

    // Historical operational day averages per activity
    const actHistMap = new Map<string, { totalQty: number; dates: Set<string>; unit: ActivityUnit }>();
    const allOperationalDates = new Set<string>();
    const unitHistTotals: Record<ActivityUnit, number> = { Sqmt: 0, Cum: 0, MT: 0 };

    for (const h of historicalEntries as any[]) {
      allOperationalDates.add(h.workDate);
      const u = (activityMap.get(String(h.activityId))?.unit || h.unit || 'Sqmt') as ActivityUnit;
      const qty = Number(h.actualAchievedQty || 0);
      unitHistTotals[u] += qty;

      const key = String(h.activityId);
      const prev = actHistMap.get(key) || { totalQty: 0, dates: new Set<string>(), unit: u };
      prev.totalQty += qty;
      prev.dates.add(h.workDate);
      actHistMap.set(key, prev);
    }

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

    const alignmentPoints =
      loadBfhlAlignmentPoints(undefined, { allowDefaultCsvInTest: true }) || [];
    const covMinM = alignmentPoints.length > 0 ? alignmentPoints[0].chainageM : null;
    const covMaxM =
      alignmentPoints.length > 0
        ? alignmentPoints[alignmentPoints.length - 1].chainageM
        : null;

    const unitAcc: Record<
      ActivityUnit,
      { plannedQty: number; achievedQty: number; balanceQty: number; entryCount: number }
    > = {
      Sqmt: { plannedQty: 0, achievedQty: 0, balanceQty: 0, entryCount: 0 },
      Cum: { plannedQty: 0, achievedQty: 0, balanceQty: 0, entryCount: 0 },
      MT: { plannedQty: 0, achievedQty: 0, balanceQty: 0, entryCount: 0 },
    };

    const actDailyAcc = new Map<
      string,
      {
        activityId: string;
        boqSNo: string;
        shortName: string;
        activityType: 'Main' | 'Miscellaneous';
        unit: ActivityUnit;
        boqTargetQty: number;
        plannedQty: number;
        achievedQty: number;
        balanceQty: number;
        entryCount: number;
      }
    >();

    let beforeUploadedCount = 0;
    let afterUploadedCount = 0;
    let verifiedPhotoEntries = 0;
    let pendingPhotoEntries = 0;
    let checklistVerifiedCount = 0;
    let checklistPendingCount = 0;
    let checklistNotRequiredCount = 0;

    const entries = rawEntries.map((e: any) => {
      const act = activityMap.get(String(e.activityId));
      const tl = tlMap.get(String(e.teamLeadId));
      const entryPhotos = photosByEntry.get(String(e._id)) || [];
      const chkDoc = checklistByEntry.get(String(e._id)) || null;

      const unit = (act?.unit || e.unit || 'Sqmt') as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      const plannedQty = roundToPrecision(Number(e.plannedQty || 0), prec);
      const actualAchievedQty = roundToPrecision(Number(e.actualAchievedQty || 0), prec);
      const pendingQty = roundToPrecision(Math.max(0, plannedQty - actualAchievedQty), prec);
      const completionPct =
        plannedQty > 0
          ? Math.min(100, Math.round((actualAchievedQty / plannedQty) * 10000) / 100)
          : 0;

      unitAcc[unit].plannedQty += plannedQty;
      unitAcc[unit].achievedQty += actualAchievedQty;
      unitAcc[unit].balanceQty += pendingQty;
      unitAcc[unit].entryCount += 1;

      const actKey = String(e.activityId);
      const curAct = actDailyAcc.get(actKey) || {
        activityId: actKey,
        boqSNo: act?.boqSNo || e.boqSNo || '',
        shortName: act?.shortName || e.activityShortName || '',
        activityType: (act?.activityType || e.activityType || 'Main') as 'Main' | 'Miscellaneous',
        unit,
        boqTargetQty: Number(act?.boqTargetQty || 0),
        plannedQty: 0,
        achievedQty: 0,
        balanceQty: 0,
        entryCount: 0,
      };
      curAct.plannedQty += plannedQty;
      curAct.achievedQty += actualAchievedQty;
      curAct.balanceQty += pendingQty;
      curAct.entryCount += 1;
      actDailyAcc.set(actKey, curAct);

      const beforePhotos = entryPhotos.filter(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED'
      );
      const afterPhotos = entryPhotos.filter(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
      );
      const beforeUnavail = entryPhotos.find(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'NOT_AVAILABLE'
      );
      const afterUnavail = entryPhotos.find(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'NOT_AVAILABLE'
      );

      beforeUploadedCount += beforePhotos.length;
      afterUploadedCount += afterPhotos.length;

      const beforeSatisfied = beforePhotos.length > 0 || Boolean(beforeUnavail?.unavailableReason);
      const afterSatisfied = afterPhotos.length > 0 || Boolean(afterUnavail?.unavailableReason);
      const photoComplianceStatus: 'VERIFIED' | 'PHOTO_PENDING' =
        beforeSatisfied && afterSatisfied ? 'VERIFIED' : 'PHOTO_PENDING';

      if (photoComplianceStatus === 'VERIFIED') verifiedPhotoEntries += 1;
      else pendingPhotoEntries += 1;

      const uploadedAll = [...afterPhotos, ...beforePhotos];
      let gpsStatus:
        | 'VERIFIED'
        | 'PENDING_ALIGNMENT'
        | 'REJECTED'
        | 'OUT_OF_RANGE_TESTING_ONLY'
        | 'UNAVAILABLE' = 'UNAVAILABLE';
      if (uploadedAll.some((p) => p.gpsVerification?.verificationResult === 'REJECTED')) {
        gpsStatus = 'REJECTED';
      } else if (
        uploadedAll.some(
          (p) => p.gpsVerification?.verificationResult === 'OUT_OF_RANGE_TESTING_ONLY'
        )
      ) {
        gpsStatus = 'OUT_OF_RANGE_TESTING_ONLY';
      } else if (uploadedAll.some((p) => p.gpsVerification?.verificationResult === 'VERIFIED')) {
        gpsStatus = 'VERIFIED';
      } else if (
        uploadedAll.some((p) => p.gpsVerification?.verificationResult === 'PENDING_ALIGNMENT') ||
        e.hasGps
      ) {
        gpsStatus = 'PENDING_ALIGNMENT';
      }

      const templateKey = act?.checklistTemplateKey || null;
      const checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED' = !templateKey
        ? 'NOT_REQUIRED'
        : chkDoc?.isCompleted || e.hasCompletedChecklist
        ? 'VERIFIED'
        : 'PENDING';

      if (checklistStatus === 'VERIFIED') checklistVerifiedCount += 1;
      else if (checklistStatus === 'PENDING') checklistPendingCount += 1;
      else checklistNotRequiredCount += 1;

      const qcEvidencePhotos: any[] = [];
      for (const p of uploadedAll) {
        if (
          typeof p.evidenceCategory === 'string' &&
          p.evidenceCategory.toLowerCase().includes('quality')
        ) {
          qcEvidencePhotos.push({
            source: p.photoType,
            url: p.url,
            originalFileName: p.originalFileName,
            evidenceCategory: p.evidenceCategory,
            capturedAt: p.capturedAt,
            gpsLocation: p.gpsLocation,
            gpsVerification: p.gpsVerification,
          });
        }
      }
      if (chkDoc?.items) {
        for (const it of chkDoc.items) {
          for (const cp of it.photos || []) {
            qcEvidencePhotos.push({
              source: `CHECKLIST_${it.itemCode}`,
              url: cp.url,
              originalFileName: cp.originalFileName,
              evidenceCategory: `${it.section} (${it.itemCode})`,
              capturedAt: cp.uploadedAt,
              gpsLocation: null,
              gpsVerification: null,
            });
          }
        }
      }

      const fromChM = Number(e.fromChainageM || 0);
      const toChM = Number(e.toChainageM || 0);
      const withinAlignmentCoverage =
        covMinM !== null && covMaxM !== null && fromChM >= covMinM && toChM <= covMaxM;
      const alignmentSlicePoints = withinAlignmentCoverage
        ? getAlignmentSlice(fromChM, toChM, alignmentPoints)
        : [];
      const corridorContextPoints = withinAlignmentCoverage
        ? alignmentPoints.filter(
            (pt, idx) =>
              idx % 3 === 0 &&
              pt.chainageM >= Math.max(covMinM!, fromChM - 500) &&
              pt.chainageM <= Math.min(covMaxM!, toChM + 500)
          )
        : [];

      const gpsPhotoPins = uploadedAll
        .filter((p) => p.gpsLocation && Number.isFinite(p.gpsLocation.latitude))
        .map((p) => ({
          photoId: String(p._id),
          photoType: p.photoType,
          latitude: p.gpsLocation.latitude,
          longitude: p.gpsLocation.longitude,
          accuracyM: p.gpsLocation.accuracyM ?? null,
          matchedChainageText: p.gpsVerification?.matchedChainageText || null,
          distanceFromAlignmentM: p.gpsVerification?.distanceFromAlignmentM ?? null,
          verificationResult: p.gpsVerification?.verificationResult || 'PENDING_ALIGNMENT',
        }));

      const histStats = actHistMap.get(actKey);
      const avgDailyAchievedForActivity =
        histStats && histStats.dates.size > 0
          ? roundToPrecision(histStats.totalQty / histStats.dates.size, prec)
          : 0;

      const checklistCompliance = chkDoc?.items
        ? {
            yesCount: chkDoc.items.filter((x: any) => x.status === 'YES').length,
            noCount: chkDoc.items.filter((x: any) => x.status === 'NO').length,
            naCount: chkDoc.items.filter((x: any) => x.status === 'NA').length,
            totalCount: chkDoc.items.length,
          }
        : null;

      return {
        _id: String(e._id),
        workDate: e.workDate,
        boqSNo: act?.boqSNo || e.boqSNo || '',
        boqDescription: act?.boqDescription || e.boqDescription || '',
        boqTargetQty: Number(act?.boqTargetQty || 0),
        activityId: actKey,
        activityShortName: act?.shortName || e.activityShortName || '',
        activityType: act?.activityType || e.activityType || 'Main',
        unit,
        measurementFormula: act?.measurementFormula || e.measurementFormula,
        side: e.side,
        lane: e.lane,
        fromChainageM: fromChM,
        toChainageM: toChM,
        lengthM: Number(e.lengthM || 0),
        widthM: e.widthM ?? null,
        depthM: e.depthM ?? null,
        plannedFromChainageM: Number(e.plannedFromChainageM ?? fromChM),
        plannedToChainageM: Number(e.plannedToChainageM ?? toChM),
        plannedLengthM: Number(e.plannedLengthM ?? e.lengthM ?? 0),
        plannedWidthM: e.plannedWidthM ?? null,
        plannedDepthM: e.plannedDepthM ?? null,
        plannedQty,
        actualFromChainageM: e.actualFromChainageM ?? null,
        actualToChainageM: e.actualToChainageM ?? null,
        actualLengthM: e.actualLengthM ?? null,
        actualWidthM: e.actualWidthM ?? null,
        actualDepthM: e.actualDepthM ?? null,
        calculatedQty: e.calculatedQty ?? null,
        actualAchievedQty,
        pendingQty,
        completionPct,
        avgDailyAchievedForActivity,
        plannedRemarks: e.plannedRemarks || '',
        actualRemarks: e.actualRemarks || '',
        remarks: e.remarks || '',
        status: e.status,
        source: e.source || 'TEAM_LEAD_INPUT',
        dprActivityLabel: e.dprActivityLabel || null,
        thicknessMm: e.thicknessMm ?? null,
        teamLead: {
          _id: String(e.teamLeadId),
          fullName:
            e.source === 'EXCEL_IMPORT'
              ? e.sourceTeamLeadLabel || 'Excel DPR Import'
              : tl?.fullName || 'Unknown Team Lead',
          username: e.source === 'EXCEL_IMPORT' ? 'excel.import' : tl?.username || '',
          email: e.source === 'EXCEL_IMPORT' ? '' : tl?.email || '',
        },
        beforePhotos,
        afterPhotos,
        qcEvidencePhotos,
        beforeUnavailableReason: beforeUnavail?.unavailableReason || null,
        beforeUnavailableNotes: beforeUnavail?.unavailableNotes || '',
        afterUnavailableReason: afterUnavail?.unavailableReason || null,
        afterUnavailableNotes: afterUnavail?.unavailableNotes || '',
        photoComplianceStatus,
        gpsStatus,
        checklistStatus,
        checklistTemplateKey: templateKey,
        checklist: chkDoc
          ? {
              _id: String(chkDoc._id),
              checklistType: chkDoc.checklistType,
              isCompleted: Boolean(chkDoc.isCompleted),
              completedSections: chkDoc.completedSections || [],
              submittedByName: chkDoc.submittedByName,
              submittedByRole: chkDoc.submittedByRole,
              submittedAt: chkDoc.submittedAt
                ? new Date(chkDoc.submittedAt).toISOString()
                : null,
              headerData: chkDoc.headerData || {},
              items: chkDoc.items || [],
              auditTrail: chkDoc.auditTrail || [],
              complianceSummary: checklistCompliance,
            }
          : null,
        gisMap: {
          withinAlignmentCoverage,
          alignmentCoverageRange:
            covMinM !== null && covMaxM !== null
              ? { startChainageM: covMinM, endChainageM: covMaxM }
              : null,
          alignmentSlicePoints,
          corridorContextPoints,
          gpsPhotoPins,
        },
      };
    });

    const operationalDaysCount = Math.max(1, allOperationalDates.size);
    const unitSummaries = ALL_UNITS.map((unit) => {
      const prec = getPrecisionForUnit(unit);
      const u = unitAcc[unit];
      return {
        unit,
        plannedQty: roundToPrecision(u.plannedQty, prec),
        achievedQty: roundToPrecision(u.achievedQty, prec),
        balanceQty: roundToPrecision(u.balanceQty, prec),
        completionPct:
          u.plannedQty > 0
            ? Math.min(100, Math.round((u.achievedQty / u.plannedQty) * 10000) / 100)
            : 0,
        avgDailyAchievedProjectWide:
          allOperationalDates.size > 0
            ? roundToPrecision(unitHistTotals[unit] / operationalDaysCount, prec)
            : 0,
        entryCount: u.entryCount,
      };
    });

    const activitySummary = Array.from(actDailyAcc.values()).map((a) => {
      const prec = getPrecisionForUnit(a.unit);
      return {
        ...a,
        plannedQty: roundToPrecision(a.plannedQty, prec),
        achievedQty: roundToPrecision(a.achievedQty, prec),
        balanceQty: roundToPrecision(a.balanceQty, prec),
        completionPct:
          a.plannedQty > 0
            ? Math.min(100, Math.round((a.achievedQty / a.plannedQty) * 10000) / 100)
            : 0,
      };
    });

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
        laneOptions: project.laneOptions,
      },
      selectedDate: requestedDate,
      availableDates,
      dailySummary: {
        totalEntries: entries.length,
        totalActivities: activitySummary.length,
        unitSummaries,
        photoStats: {
          beforeUploadedCount,
          afterUploadedCount,
          verifiedPhotoEntries,
          pendingPhotoEntries,
        },
        checklistStats: {
          verified: checklistVerifiedCount,
          pending: checklistPendingCount,
          notRequired: checklistNotRequiredCount,
        },
      },
      activitySummary,
      entries,
      activitiesFilterOptions: activities.map((a) => ({
        _id: String(a._id),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        activityType: a.activityType,
        unit: a.unit,
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  public static async getOverallReport(rawQuery: Record<string, any>) {
    const project = await WorkEntryService.resolveProject();
    const { parsed, match } = this.buildFilterMatch(rawQuery);

    const [activities, teamLeads, rawEntries] = await Promise.all([
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      User.find({ role: 'team_lead', status: 'active' })
        .select('fullName username email')
        .lean(),
      DailyWorkEntry.find(match).sort({ workDate: 1, createdAt: 1 }).lean(),
    ]);

    const activityMap = new Map(activities.map((a) => [String(a._id), a]));
    const tlMap = new Map(teamLeads.map((u) => [String(u._id), u]));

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

    const boqTargetByUnit: Record<ActivityUnit, number> = { Sqmt: 0, Cum: 0, MT: 0 };
    const actAcc = new Map<
      string,
      {
        activityId: string;
        boqSNo: string;
        shortName: string;
        activityType: 'Main' | 'Miscellaneous';
        unit: ActivityUnit;
        boqTargetQty: number;
        unitRate: number;
        plannedQty: number;
        achievedQty: number;
        entryCount: number;
      }
    >();

    let totalBoqValueInr = 0;
    for (const a of activities) {
      const u = a.unit as ActivityUnit;
      const t = Number(a.boqTargetQty || 0);
      const rate = Number(a.unitRate || 0);
      boqTargetByUnit[u] += t;
      totalBoqValueInr += t * rate;
      actAcc.set(String(a._id), {
        activityId: String(a._id),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        activityType: a.activityType,
        unit: u,
        boqTargetQty: t,
        unitRate: rate,
        plannedQty: 0,
        achievedQty: 0,
        entryCount: 0,
      });
    }

    const unitAcc: Record<
      ActivityUnit,
      { plannedQty: number; achievedQty: number; balanceQty: number; entryCount: number }
    > = {
      Sqmt: { plannedQty: 0, achievedQty: 0, balanceQty: 0, entryCount: 0 },
      Cum: { plannedQty: 0, achievedQty: 0, balanceQty: 0, entryCount: 0 },
      MT: { plannedQty: 0, achievedQty: 0, balanceQty: 0, entryCount: 0 },
    };

    const dateBuckets = new Map<
      string,
      {
        workDate: string;
        entryCount: number;
        units: Record<ActivityUnit, { plannedQty: number; achievedQty: number }>;
      }
    >();

    let verifiedPhotoEntries = 0;
    let totalBeforeUploaded = 0;
    let totalAfterUploaded = 0;
    let gpsVerifiedPhotos = 0;
    let gpsPendingPhotos = 0;
    let gpsRejectedPhotos = 0;
    let checklistVerifiedCount = 0;
    let checklistPendingCount = 0;
    let checklistNotRequiredCount = 0;
    let achievedValueInr = 0;

    const evidenceGallery: any[] = [];
    const checklistAuditMatrix: any[] = [];

    const chainageRegister = rawEntries.map((e: any) => {
      const act = activityMap.get(String(e.activityId));
      const tl = tlMap.get(String(e.teamLeadId));
      const entryPhotos = photosByEntry.get(String(e._id)) || [];
      const chkDoc = checklistByEntry.get(String(e._id)) || null;

      const unit = (act?.unit || e.unit || 'Sqmt') as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      const plannedQty = roundToPrecision(Number(e.plannedQty || 0), prec);
      const actualAchievedQty = roundToPrecision(Number(e.actualAchievedQty || 0), prec);
      const balanceQty = roundToPrecision(Math.max(0, plannedQty - actualAchievedQty), prec);
      const completionPct =
        plannedQty > 0
          ? Math.min(100, Math.round((actualAchievedQty / plannedQty) * 10000) / 100)
          : 0;

      achievedValueInr += actualAchievedQty * Number(act?.unitRate || 0);

      unitAcc[unit].plannedQty += plannedQty;
      unitAcc[unit].achievedQty += actualAchievedQty;
      unitAcc[unit].balanceQty += balanceQty;
      unitAcc[unit].entryCount += 1;

      const actEntry = actAcc.get(String(e.activityId));
      if (actEntry) {
        actEntry.plannedQty += plannedQty;
        actEntry.achievedQty += actualAchievedQty;
        actEntry.entryCount += 1;
      }

      const dBucket = dateBuckets.get(e.workDate) || {
        workDate: e.workDate,
        entryCount: 0,
        units: {
          Sqmt: { plannedQty: 0, achievedQty: 0 },
          Cum: { plannedQty: 0, achievedQty: 0 },
          MT: { plannedQty: 0, achievedQty: 0 },
        },
      };
      dBucket.entryCount += 1;
      dBucket.units[unit].plannedQty += plannedQty;
      dBucket.units[unit].achievedQty += actualAchievedQty;
      dateBuckets.set(e.workDate, dBucket);

      const beforePhotos = entryPhotos.filter(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED'
      );
      const afterPhotos = entryPhotos.filter(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
      );
      const beforeUnavail = entryPhotos.find(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'NOT_AVAILABLE'
      );
      const afterUnavail = entryPhotos.find(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'NOT_AVAILABLE'
      );

      totalBeforeUploaded += beforePhotos.length;
      totalAfterUploaded += afterPhotos.length;

      for (const p of [...beforePhotos, ...afterPhotos]) {
        const res = p.gpsVerification?.verificationResult;
        if (res === 'VERIFIED') gpsVerifiedPhotos += 1;
        else if (res === 'REJECTED' || res === 'OUT_OF_RANGE_TESTING_ONLY') gpsRejectedPhotos += 1;
        else gpsPendingPhotos += 1;

        evidenceGallery.push({
          entryId: String(e._id),
          workDate: e.workDate,
          activityShortName: act?.shortName || e.activityShortName || '',
          side: e.side,
          lane: e.lane,
          fromChainageM: Number(e.fromChainageM || 0),
          toChainageM: Number(e.toChainageM || 0),
          photoId: String(p._id),
          photoType: p.photoType,
          url: p.url,
          originalFileName: p.originalFileName,
          evidenceCategory: p.evidenceCategory || 'Site Evidence',
          evidenceDescription: p.evidenceDescription || '',
          capturedAt: p.capturedAt ? new Date(p.capturedAt).toISOString() : null,
          gpsLocation: p.gpsLocation || null,
          gpsVerification: p.gpsVerification || null,
        });
      }

      const beforeSatisfied = beforePhotos.length > 0 || Boolean(beforeUnavail?.unavailableReason);
      const afterSatisfied = afterPhotos.length > 0 || Boolean(afterUnavail?.unavailableReason);
      const photoComplianceStatus: 'VERIFIED' | 'PHOTO_PENDING' =
        beforeSatisfied && afterSatisfied ? 'VERIFIED' : 'PHOTO_PENDING';
      if (photoComplianceStatus === 'VERIFIED') verifiedPhotoEntries += 1;

      const uploadedAll = [...afterPhotos, ...beforePhotos];
      let gpsStatus:
        | 'VERIFIED'
        | 'PENDING_ALIGNMENT'
        | 'REJECTED'
        | 'OUT_OF_RANGE_TESTING_ONLY'
        | 'UNAVAILABLE' = 'UNAVAILABLE';
      if (uploadedAll.some((p) => p.gpsVerification?.verificationResult === 'REJECTED')) {
        gpsStatus = 'REJECTED';
      } else if (
        uploadedAll.some(
          (p) => p.gpsVerification?.verificationResult === 'OUT_OF_RANGE_TESTING_ONLY'
        )
      ) {
        gpsStatus = 'OUT_OF_RANGE_TESTING_ONLY';
      } else if (uploadedAll.some((p) => p.gpsVerification?.verificationResult === 'VERIFIED')) {
        gpsStatus = 'VERIFIED';
      } else if (
        uploadedAll.some((p) => p.gpsVerification?.verificationResult === 'PENDING_ALIGNMENT') ||
        e.hasGps
      ) {
        gpsStatus = 'PENDING_ALIGNMENT';
      }

      const templateKey = act?.checklistTemplateKey || null;
      const checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED' = !templateKey
        ? 'NOT_REQUIRED'
        : chkDoc?.isCompleted || e.hasCompletedChecklist
        ? 'VERIFIED'
        : 'PENDING';
      if (checklistStatus === 'VERIFIED') checklistVerifiedCount += 1;
      else if (checklistStatus === 'PENDING') checklistPendingCount += 1;
      else checklistNotRequiredCount += 1;

      if (templateKey || chkDoc) {
        const items = chkDoc?.items || [];
        checklistAuditMatrix.push({
          entryId: String(e._id),
          workDate: e.workDate,
          activityShortName: act?.shortName || e.activityShortName || '',
          side: e.side,
          lane: e.lane,
          fromChainageM: Number(e.fromChainageM || 0),
          toChainageM: Number(e.toChainageM || 0),
          checklistType: chkDoc?.checklistType || templateKey,
          layerNumber: chkDoc?.headerData?.layerNumber || null,
          status: checklistStatus,
          yesCount: items.filter((i: any) => i.status === 'YES').length,
          noCount: items.filter((i: any) => i.status === 'NO').length,
          naCount: items.filter((i: any) => i.status === 'NA').length,
          totalItems: items.length,
          submittedByName: chkDoc?.submittedByName || null,
          submittedAt: chkDoc?.submittedAt
            ? new Date(chkDoc.submittedAt).toISOString()
            : null,
          revisionsCount: chkDoc?.auditTrail?.length || 0,
        });
      }

      return {
        _id: String(e._id),
        workDate: e.workDate,
        boqSNo: act?.boqSNo || e.boqSNo || '',
        activityShortName: act?.shortName || e.activityShortName || '',
        activityType: act?.activityType || e.activityType || 'Main',
        unit,
        side: e.side,
        lane: e.lane,
        fromChainageM: Number(e.fromChainageM || 0),
        toChainageM: Number(e.toChainageM || 0),
        lengthM: Number(e.lengthM || 0),
        widthM: e.widthM ?? null,
        depthM: e.depthM ?? null,
        plannedQty,
        actualAchievedQty,
        balanceQty,
        completionPct,
        status: e.status,
        source: e.source || 'TEAM_LEAD_INPUT',
        dprActivityLabel: e.dprActivityLabel || null,
        thicknessMm: e.thicknessMm ?? null,
        teamLeadName:
          e.source === 'EXCEL_IMPORT'
            ? e.sourceTeamLeadLabel || 'Excel DPR Import'
            : tl?.fullName || 'Unknown Team Lead',
        photoComplianceStatus,
        beforePhotoCount: beforePhotos.length,
        afterPhotoCount: afterPhotos.length,
        gpsStatus,
        checklistStatus,
      };
    });

    // Build chronological date timeline + cumulative sums + zero-output count
    const sortedDates = Array.from(dateBuckets.values()).sort((a, b) =>
      a.workDate.localeCompare(b.workDate)
    );
    const cumRunning: Record<ActivityUnit, { planned: number; achieved: number }> = {
      Sqmt: { planned: 0, achieved: 0 },
      Cum: { planned: 0, achieved: 0 },
      MT: { planned: 0, achieved: 0 },
    };

    let zeroOutputDaysCount = 0;
    const dateTimeline = sortedDates.map((d) => {
      const totalDayOutput =
        d.units.Sqmt.achievedQty + d.units.Cum.achievedQty + d.units.MT.achievedQty;
      const isZeroOutputDay = totalDayOutput <= 0;
      if (isZeroOutputDay) zeroOutputDaysCount += 1;

      const unitCols: Record<string, any> = {};
      for (const u of ALL_UNITS) {
        const prec = getPrecisionForUnit(u);
        cumRunning[u].planned += d.units[u].plannedQty;
        cumRunning[u].achieved += d.units[u].achievedQty;
        unitCols[u] = {
          dailyPlanned: roundToPrecision(d.units[u].plannedQty, prec),
          dailyAchieved: roundToPrecision(d.units[u].achievedQty, prec),
          cumulativePlanned: roundToPrecision(cumRunning[u].planned, prec),
          cumulativeAchieved: roundToPrecision(cumRunning[u].achieved, prec),
        };
      }
      return {
        workDate: d.workDate,
        entryCount: d.entryCount,
        isZeroOutputDay,
        units: unitCols,
      };
    });

    const operationalDaysCount = sortedDates.length;

    const unitSummaries = ALL_UNITS.map((u) => {
      const prec = getPrecisionForUnit(u);
      const plannedQty = roundToPrecision(unitAcc[u].plannedQty, prec);
      const achievedQty = roundToPrecision(unitAcc[u].achievedQty, prec);
      const balanceQty = roundToPrecision(unitAcc[u].balanceQty, prec);
      const boqTargetQty = roundToPrecision(boqTargetByUnit[u], prec);

      let peakDay: { workDate: string; achievedQty: number } | null = null;
      for (const d of sortedDates) {
        const dayQty = roundToPrecision(d.units[u].achievedQty, prec);
        if (dayQty > 0 && (!peakDay || dayQty > peakDay.achievedQty)) {
          peakDay = { workDate: d.workDate, achievedQty: dayQty };
        }
      }

      return {
        unit: u,
        boqTargetQty,
        plannedQty,
        achievedQty,
        balanceQty,
        completionPct:
          plannedQty > 0
            ? Math.min(100, Math.round((achievedQty / plannedQty) * 10000) / 100)
            : 0,
        boqProgressPct:
          boqTargetQty > 0
            ? Math.min(100, Math.round((achievedQty / boqTargetQty) * 10000) / 100)
            : 0,
        avgDailyOutput:
          operationalDaysCount > 0
            ? roundToPrecision(achievedQty / operationalDaysCount, prec)
            : 0,
        peakOutputDay: peakDay,
        entryCount: unitAcc[u].entryCount,
      };
    });

    const activityBreakdown = Array.from(actAcc.values()).map((a) => {
      const prec = getPrecisionForUnit(a.unit);
      const plannedQty = roundToPrecision(a.plannedQty, prec);
      const achievedQty = roundToPrecision(a.achievedQty, prec);
      const balanceQty = roundToPrecision(Math.max(0, plannedQty - achievedQty), prec);
      const boqRemainingQty = roundToPrecision(Math.max(0, a.boqTargetQty - achievedQty), prec);
      return {
        activityId: a.activityId,
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        activityType: a.activityType,
        unit: a.unit,
        boqTargetQty: roundToPrecision(a.boqTargetQty, prec),
        plannedQty,
        achievedQty,
        balanceQty,
        boqRemainingQty,
        completionPct:
          plannedQty > 0
            ? Math.min(100, Math.round((achievedQty / plannedQty) * 10000) / 100)
            : 0,
        boqProgressPct:
          a.boqTargetQty > 0
            ? Math.min(100, Math.round((achievedQty / a.boqTargetQty) * 10000) / 100)
            : 0,
        entryCount: a.entryCount,
      };
    });

    const boqValueProgressPct =
      totalBoqValueInr > 0
        ? Math.min(100, Math.round((achievedValueInr / totalBoqValueInr) * 10000) / 100)
        : 0;

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
        laneOptions: project.laneOptions,
      },
      appliedFilters: {
        startDate: parsed.startDate || null,
        endDate: parsed.endDate || null,
        activityId: parsed.activityId || null,
        activityType: parsed.activityType || null,
        side: parsed.side || 'BOTH',
        lane: rawQuery.lane && rawQuery.lane !== 'ALL' ? String(rawQuery.lane) : 'ALL',
      },
      executiveSummary: {
        totalEntries: chainageRegister.length,
        operationalDaysCount,
        zeroOutputDaysCount,
        totalBoqActivities: activities.length,
        totalBoqValueInr: Math.round(totalBoqValueInr * 100) / 100,
        achievedValueInr: Math.round(achievedValueInr * 100) / 100,
        boqValueProgressPct,
        verifiedPhotoEntries,
        totalBeforeUploaded,
        totalAfterUploaded,
        gpsStats: {
          verified: gpsVerifiedPhotos,
          pendingAlignment: gpsPendingPhotos,
          rejected: gpsRejectedPhotos,
        },
        checklistStats: {
          verified: checklistVerifiedCount,
          pending: checklistPendingCount,
          notRequired: checklistNotRequiredCount,
        },
        unitSummaries,
      },
      activityBreakdown,
      dateTimeline,
      chainageRegister,
      checklistAuditMatrix,
      evidenceGallery,
      activitiesFilterOptions: activities.map((a) => ({
        _id: String(a._id),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        activityType: a.activityType,
        unit: a.unit,
      })),
      generatedAt: new Date().toISOString(),
    };
  }
}
