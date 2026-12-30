import mongoose from 'mongoose';
import {
  Activity,
  DailyWorkEntry,
  QualityInspectionChecklist,
  User,
  WorkPhoto,
} from '../models';
import { ActivityUnit } from '../data/bfhlBoqSeed';
import { WorkEntryService } from './workEntry.service';
import {
  mergeIntervalsTotalLengthM,
  parseExecutiveFilters,
} from './adminDashboard.service';
import { getPrecisionForUnit, roundToPrecision } from '../utils/quantityCalculator';
import {
  DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
  loadBfhlAlignmentPoints,
} from '../utils/chainageGpsVerifier';

function mergeIntervalsList(intervals: Array<[number, number]>): Array<[number, number]> {
  const valid = intervals
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((a, b) => a[0] - b[0]);
  if (valid.length === 0) return [];
  const merged: Array<[number, number]> = [[valid[0][0], valid[0][1]]];
  for (let i = 1; i < valid.length; i++) {
    const [curStart, curEnd] = valid[i];
    const last = merged[merged.length - 1];
    if (curStart <= last[1]) {
      last[1] = Math.max(last[1], curEnd);
    } else {
      merged.push([curStart, curEnd]);
    }
  }
  return merged;
}

export class SpatialAlignmentService {
  /**
   * Computes read-only Module 03 Spatial / Strip Chart & 2D GIS Map payload.
   * Strict BFHL Data Rules:
   * - Excludes isDeleted entries.
   * - Achieved quantity = actualAchievedQty; Planned = plannedQty.
   * - Never mixes Sqmt, Cum, MT quantities.
   * - DIRECT_QTY (MT) items are excluded from linear stretch geometry.
   * - Uses Data/BFHL 191.7 to 202.5.csv (1,081 points) strictly within [191700, 202500] — never clamps > 202500.
   * - Real GPS markers follow AFTER photo -> BEFORE photo -> DailyWorkEntry.hasGps priority (no guessed pins).
   * - Preserves all 50 official BOQ work intervals separately from actual executed submissions.
   */
  public static async getSpatialAlignment(rawQuery: Record<string, any>) {
    const filters = parseExecutiveFilters(rawQuery);
    const project = await WorkEntryService.resolveProject();

    const alignmentPoints =
      loadBfhlAlignmentPoints(undefined, { allowDefaultCsvInTest: true }) || [];
    const covStartM = alignmentPoints.length > 0 ? alignmentPoints[0].chainageM : null;
    const covEndM =
      alignmentPoints.length > 0 ? alignmentPoints[alignmentPoints.length - 1].chainageM : null;
    const covLengthM =
      covStartM !== null && covEndM !== null ? Math.max(0, covEndM - covStartM) : 0;

    const corridorStartM = project.corridor.startChainageM;
    const corridorEndM = project.corridor.endChainageM;

    const activities = await Activity.find({ isActive: true })
      .sort({ displayOrder: 1 })
      .lean();
    const activityMap = new Map(activities.map((a) => [a._id.toString(), a]));

    if (filters.activityId && !activityMap.has(filters.activityId)) {
      const err = new Error('Selected activity was not found or is inactive.');
      (err as any).statusCode = 404;
      throw err;
    }

    const baseMatchNoDate: Record<string, any> = { isDeleted: { $ne: true } };
    if (filters.activityId) {
      baseMatchNoDate.activityId = new mongoose.Types.ObjectId(filters.activityId);
    } else if (filters.activityType) {
      baseMatchNoDate.activityType = filters.activityType;
    }
    if (filters.side) baseMatchNoDate.side = filters.side;
    if (filters.lane) baseMatchNoDate.lane = filters.lane;
    if (filters.teamLeadId) {
      baseMatchNoDate.teamLeadId = new mongoose.Types.ObjectId(filters.teamLeadId);
    }

    const entryMatch: Record<string, any> = { ...baseMatchNoDate };
    if (filters.startDate || filters.endDate) {
      entryMatch.workDate = {};
      if (filters.startDate) entryMatch.workDate.$gte = filters.startDate;
      if (filters.endDate) entryMatch.workDate.$lte = filters.endDate;
    }

    const [rawEntries, availableDatesRaw, activeTeamLeads] = await Promise.all([
      DailyWorkEntry.find(entryMatch)
        .populate('teamLeadId', 'fullName username email')
        .sort({ workDate: -1, createdAt: -1 })
        .lean(),
      DailyWorkEntry.distinct('workDate', baseMatchNoDate),
      User.find({ role: 'team_lead', status: 'active' })
        .select('fullName username email status')
        .sort({ fullName: 1 })
        .lean(),
    ]);

    const entryIds = rawEntries.map((e) => e._id);
    const [allPhotos, allChecklists] =
      entryIds.length > 0
        ? await Promise.all([
            WorkPhoto.find({ workEntryId: { $in: entryIds } })
              .sort({ capturedAt: 1, createdAt: 1 })
              .lean(),
            QualityInspectionChecklist.find({ workEntryId: { $in: entryIds } })
              .select('workEntryId checklistType isCompleted items submittedAt')
              .lean(),
          ])
        : [[], []];

    const photosByEntry = new Map<string, typeof allPhotos>();
    for (const p of allPhotos) {
      const key = p.workEntryId.toString();
      if (!photosByEntry.has(key)) photosByEntry.set(key, []);
      photosByEntry.get(key)!.push(p);
    }

    const checklistByEntry = new Map<string, (typeof allChecklists)[0]>();
    for (const c of allChecklists) {
      checklistByEntry.set(c.workEntryId.toString(), c);
    }

    // Track intervals per (activityId -> side -> status bucket) & overall linear side union
    const activitySideIntervals = new Map<
      string,
      Record<
        string,
        {
          plannedOnly: Array<[number, number]>;
          partial: Array<[number, number]>;
          completed: Array<[number, number]>;
          allPlanned: Array<[number, number]>;
          allExecuted: Array<[number, number]>;
        }
      >
    >();
    const activityQtyAccum = new Map<
      string,
      { plannedQty: number; achievedQty: number; dailyPendingQty: number; entryCount: number }
    >();
    const overallSideUnion: Record<
      string,
      { planned: Array<[number, number]>; executed: Array<[number, number]> }
    > = {
      LHS: { planned: [], executed: [] },
      RHS: { planned: [], executed: [] },
    };

    const gpsMarkerStats = {
      totalEntriesWithRealGps: 0,
      fromAfterPhotos: 0,
      fromBeforePhotos: 0,
      fromEntryCoordinates: 0,
      verifiedCount: 0,
      pendingAlignmentCount: 0,
      rejectedCount: 0,
    };

    const enrichedEntries = rawEntries.map((e) => {
      const id = e._id.toString();
      const actId = e.activityId.toString();
      const act = activityMap.get(actId);
      const unit: ActivityUnit = (act?.unit || e.unit || 'Sqmt') as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      const isLinear = e.measurementFormula !== 'DIRECT_QTY';

      const plannedQty = roundToPrecision(e.plannedQty || 0, prec);
      const achievedQty = roundToPrecision(e.actualAchievedQty || 0, prec);
      const pendingQty = roundToPrecision(e.pendingQty || 0, prec);

      const isCompleted = e.entryStage === 'COMPLETED' && e.status === 'COMPLETED';
      const isPartial =
        e.entryStage === 'COMPLETED' &&
        (e.status === 'PARTIALLY_COMPLETED' || (achievedQty > 0 && pendingQty > 0));
      const isExecuted = e.entryStage === 'COMPLETED' && achievedQty > 0;

      const dispFromM =
        isExecuted && typeof e.actualFromChainageM === 'number'
          ? e.actualFromChainageM
          : e.plannedFromChainageM ?? e.fromChainageM;
      const dispToM =
        isExecuted && typeof e.actualToChainageM === 'number'
          ? e.actualToChainageM
          : e.plannedToChainageM ?? e.toChainageM;
      const dispLengthM = Math.max(0, dispToM - dispFromM);

      const stripState: 'COMPLETED' | 'PARTIAL' | 'PLANNED' = isCompleted
        ? 'COMPLETED'
        : isPartial
        ? 'PARTIAL'
        : 'PLANNED';

      // Accumulate activity quantities & linear unions
      if (!activityQtyAccum.has(actId)) {
        activityQtyAccum.set(actId, {
          plannedQty: 0,
          achievedQty: 0,
          dailyPendingQty: 0,
          entryCount: 0,
        });
      }
      const qAcc = activityQtyAccum.get(actId)!;
      qAcc.plannedQty += plannedQty;
      qAcc.achievedQty += achievedQty;
      qAcc.dailyPendingQty += pendingQty;
      qAcc.entryCount += 1;

      if (isLinear && dispToM > dispFromM) {
        if (!activitySideIntervals.has(actId)) activitySideIntervals.set(actId, {});
        const perActSides = activitySideIntervals.get(actId)!;
        if (!perActSides[e.side]) {
          perActSides[e.side] = {
            plannedOnly: [],
            partial: [],
            completed: [],
            allPlanned: [],
            allExecuted: [],
          };
        }
        if (!overallSideUnion[e.side]) {
          overallSideUnion[e.side] = { planned: [], executed: [] };
        }

        const pFrom = e.plannedFromChainageM ?? e.fromChainageM;
        const pTo = e.plannedToChainageM ?? e.toChainageM;
        if (typeof pFrom === 'number' && typeof pTo === 'number' && pTo > pFrom) {
          perActSides[e.side].allPlanned.push([pFrom, pTo]);
          overallSideUnion[e.side].planned.push([pFrom, pTo]);
        }

        if (isExecuted) {
          perActSides[e.side].allExecuted.push([dispFromM, dispToM]);
          overallSideUnion[e.side].executed.push([dispFromM, dispToM]);
          if (stripState === 'COMPLETED') {
            perActSides[e.side].completed.push([dispFromM, dispToM]);
          } else {
            perActSides[e.side].partial.push([dispFromM, dispToM]);
          }
        } else if (typeof pFrom === 'number' && typeof pTo === 'number' && pTo > pFrom) {
          perActSides[e.side].plannedOnly.push([pFrom, pTo]);
        }
      }

      // Enrich photos & real GPS marker priority: AFTER -> BEFORE -> DailyWorkEntry.hasGps
      const entryPhotos = photosByEntry.get(id) || [];
      const beforeUploaded = entryPhotos.filter(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED'
      );
      const afterUploaded = entryPhotos.filter(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
      );
      const beforeUnavail = entryPhotos.find(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'NOT_AVAILABLE'
      );
      const afterUnavail = entryPhotos.find(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'NOT_AVAILABLE'
      );

      let gpsStatus:
        | 'VERIFIED'
        | 'PENDING_ALIGNMENT'
        | 'REJECTED'
        | 'OUT_OF_RANGE_TESTING_ONLY'
        | 'UNAVAILABLE' = 'UNAVAILABLE';
      const uploadedWithVer = [...afterUploaded, ...beforeUploaded];
      for (const ph of uploadedWithVer) {
        const res = ph.gpsVerification?.verificationResult;
        if (res === 'VERIFIED') gpsMarkerStats.verifiedCount += 1;
        else if (res === 'PENDING_ALIGNMENT') gpsMarkerStats.pendingAlignmentCount += 1;
        else if (res === 'REJECTED' || res === 'OUT_OF_RANGE_TESTING_ONLY') {
          gpsMarkerStats.rejectedCount += 1;
        }
      }

      if (uploadedWithVer.some((p) => p.gpsVerification?.verificationResult === 'REJECTED')) {
        gpsStatus = 'REJECTED';
      } else if (
        uploadedWithVer.some(
          (p) => p.gpsVerification?.verificationResult === 'OUT_OF_RANGE_TESTING_ONLY'
        )
      ) {
        gpsStatus = 'OUT_OF_RANGE_TESTING_ONLY';
      } else if (
        uploadedWithVer.some((p) => p.gpsVerification?.verificationResult === 'VERIFIED')
      ) {
        gpsStatus = 'VERIFIED';
      } else if (
        uploadedWithVer.some(
          (p) => p.gpsVerification?.verificationResult === 'PENDING_ALIGNMENT'
        )
      ) {
        gpsStatus = 'PENDING_ALIGNMENT';
      }

      let realGpsMarker: {
        latitude: number;
        longitude: number;
        accuracyM: number | null;
        source: 'AFTER_PHOTO' | 'BEFORE_PHOTO' | 'ENTRY_GPS';
        verificationResult: string;
        matchedChainageM: number | null;
        distanceFromAlignmentM: number | null;
        capturedAt: Date | null;
      } | null = null;

      const afterGpsPhoto = afterUploaded.find(
        (p) =>
          typeof p.gpsLocation?.latitude === 'number' &&
          typeof p.gpsLocation?.longitude === 'number'
      );
      const beforeGpsPhoto = beforeUploaded.find(
        (p) =>
          typeof p.gpsLocation?.latitude === 'number' &&
          typeof p.gpsLocation?.longitude === 'number'
      );

      if (afterGpsPhoto && afterGpsPhoto.gpsLocation) {
        gpsMarkerStats.totalEntriesWithRealGps += 1;
        gpsMarkerStats.fromAfterPhotos += 1;
        realGpsMarker = {
          latitude: afterGpsPhoto.gpsLocation.latitude,
          longitude: afterGpsPhoto.gpsLocation.longitude,
          accuracyM: afterGpsPhoto.gpsLocation.accuracyM ?? null,
          source: 'AFTER_PHOTO',
          verificationResult:
            afterGpsPhoto.gpsVerification?.verificationResult || 'PENDING_ALIGNMENT',
          matchedChainageM: afterGpsPhoto.gpsVerification?.matchedChainageM ?? null,
          distanceFromAlignmentM:
            afterGpsPhoto.gpsVerification?.distanceFromAlignmentM ?? null,
          capturedAt: afterGpsPhoto.capturedAt ?? null,
        };
      } else if (beforeGpsPhoto && beforeGpsPhoto.gpsLocation) {
        gpsMarkerStats.totalEntriesWithRealGps += 1;
        gpsMarkerStats.fromBeforePhotos += 1;
        realGpsMarker = {
          latitude: beforeGpsPhoto.gpsLocation.latitude,
          longitude: beforeGpsPhoto.gpsLocation.longitude,
          accuracyM: beforeGpsPhoto.gpsLocation.accuracyM ?? null,
          source: 'BEFORE_PHOTO',
          verificationResult:
            beforeGpsPhoto.gpsVerification?.verificationResult || 'PENDING_ALIGNMENT',
          matchedChainageM: beforeGpsPhoto.gpsVerification?.matchedChainageM ?? null,
          distanceFromAlignmentM:
            beforeGpsPhoto.gpsVerification?.distanceFromAlignmentM ?? null,
          capturedAt: beforeGpsPhoto.capturedAt ?? null,
        };
      } else if (
        e.hasGps === true &&
        typeof e.gpsCoordinates?.latitude === 'number' &&
        typeof e.gpsCoordinates?.longitude === 'number'
      ) {
        gpsMarkerStats.totalEntriesWithRealGps += 1;
        gpsMarkerStats.fromEntryCoordinates += 1;
        realGpsMarker = {
          latitude: e.gpsCoordinates.latitude,
          longitude: e.gpsCoordinates.longitude,
          accuracyM: null,
          source: 'ENTRY_GPS',
          verificationResult: gpsStatus === 'UNAVAILABLE' ? 'PENDING_ALIGNMENT' : gpsStatus,
          matchedChainageM: null,
          distanceFromAlignmentM: null,
          capturedAt: e.actualSubmittedAt || e.plannedSubmittedAt || e.createdAt,
        };
      }

      const checklistDoc = checklistByEntry.get(id);
      const isChecklistDone = Boolean(
        checklistDoc ? checklistDoc.isCompleted : e.hasCompletedChecklist
      );
      const checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED' = isChecklistDone
        ? 'VERIFIED'
        : act?.checklistTemplateKey
        ? 'PENDING'
        : 'NOT_REQUIRED';
      const checklistHasFail = Boolean(
        checklistDoc?.items?.some((it) => it.status === 'NO')
      );
      const checklistResult = checklistDoc
        ? checklistHasFail
          ? 'HAS_NO_REMARKS'
          : isChecklistDone
          ? 'COMPLIANT'
          : 'PENDING'
        : null;

      const withinAlignmentCoverage =
        isLinear &&
        covStartM !== null &&
        covEndM !== null &&
        dispFromM >= covStartM &&
        dispToM <= covEndM;

      const tlPop = e.teamLeadId as any;
      return {
        _id: id,
        workDate: e.workDate,
        activityId: actId,
        boqSNo: e.boqSNo || act?.boqSNo || '',
        activityShortName: act?.shortName || e.activityShortName,
        activityType: e.activityType,
        unit,
        measurementFormula: e.measurementFormula,
        isLinearApplicable: isLinear,
        side: e.side,
        lane: e.lane,
        plannedFromChainageM: e.plannedFromChainageM ?? e.fromChainageM,
        plannedToChainageM: e.plannedToChainageM ?? e.toChainageM,
        actualFromChainageM: e.actualFromChainageM ?? null,
        actualToChainageM: e.actualToChainageM ?? null,
        fromChainageM: dispFromM,
        toChainageM: dispToM,
        lengthM: dispLengthM,
        withinAlignmentCoverage,
        plannedQty,
        achievedQty,
        dailyPendingQty: pendingQty,
        entryStage: e.entryStage,
        status: e.status,
        stripState,
        remarks: e.actualRemarks || e.plannedRemarks || e.remarks || '',
        teamLeadId: tlPop?._id ? tlPop._id.toString() : String(e.teamLeadId),
        teamLeadName:
          (e as any).source === 'EXCEL_IMPORT'
            ? (e as any).sourceTeamLeadLabel || 'Excel DPR Import'
            : tlPop?.fullName || 'Unknown Team Lead',
        teamLeadUsername: (e as any).source === 'EXCEL_IMPORT' ? 'excel.import' : tlPop?.username || '',
        source: (e as any).source || 'TEAM_LEAD_INPUT',
        dprActivityLabel: (e as any).dprActivityLabel || null,
        thicknessMm: (e as any).thicknessMm ?? null,
        reconciliationStatus: (e as any).reconciliationStatus || 'UNAMBIGUOUS',
        gpsStatus,
        realGpsMarker,
        beforePhotos: beforeUploaded.map((p) => ({
          _id: p._id.toString(),
          photoType: p.photoType,
          uploadStatus: p.uploadStatus,
          storageKey: p.storageKey || null,
          url: p.url || null,
          capturedAt: p.capturedAt || null,
          gpsLocation: p.gpsLocation || null,
          gpsVerification: p.gpsVerification || null,
          evidenceCategory: p.evidenceCategory || null,
          evidenceDescription: p.evidenceDescription || null,
        })),
        afterPhotos: afterUploaded.map((p) => ({
          _id: p._id.toString(),
          photoType: p.photoType,
          uploadStatus: p.uploadStatus,
          storageKey: p.storageKey || null,
          url: p.url || null,
          capturedAt: p.capturedAt || null,
          gpsLocation: p.gpsLocation || null,
          gpsVerification: p.gpsVerification || null,
          evidenceCategory: p.evidenceCategory || null,
          evidenceDescription: p.evidenceDescription || null,
        })),
        beforeUnavailableReason: beforeUnavail?.unavailableReason || null,
        afterUnavailableReason: afterUnavail?.unavailableReason || null,
        totalUploadedPhotos: beforeUploaded.length + afterUploaded.length,
        checklistStatus,
        checklistTemplateKey: act?.checklistTemplateKey || null,
        checklistResult,
      };
    });

    // Build all 24 active BOQ activities with clean side-level deduplicated segments
    const spatialActivities = activities.map((act) => {
      const actId = act._id.toString();
      const prec = getPrecisionForUnit(act.unit);
      const isApplicable =
        (!filters.activityId || filters.activityId === actId) &&
        (!filters.activityType || filters.activityType === act.activityType);
      const isLinearApplicable = act.measurementFormula !== 'DIRECT_QTY';
      const qAcc = activityQtyAccum.get(actId);
      const plannedQty = roundToPrecision(qAcc?.plannedQty || 0, prec);
      const achievedQty = roundToPrecision(qAcc?.achievedQty || 0, prec);
      const dailyPendingQty = roundToPrecision(qAcc?.dailyPendingQty || 0, prec);
      const boqRemainingQty = roundToPrecision(Math.max(0, act.boqTargetQty - achievedQty), prec);
      const boqProgressPct =
        act.boqTargetQty > 0 ? roundToPrecision((achievedQty / act.boqTargetQty) * 100, 2) : 0;

      const sideIvs = activitySideIntervals.get(actId) || {};
      const buildSide = (sideKey: 'LHS' | 'RHS') => {
        const iv = sideIvs[sideKey];
        if (!isLinearApplicable || !iv) {
          return {
            plannedLinearM: isLinearApplicable ? 0 : null,
            executedLinearM: isLinearApplicable ? 0 : null,
            completedLinearM: isLinearApplicable ? 0 : null,
            partialLinearM: isLinearApplicable ? 0 : null,
            plannedOnlySegments: [] as Array<[number, number]>,
            partialSegments: [] as Array<[number, number]>,
            completedSegments: [] as Array<[number, number]>,
          };
        }
        return {
          plannedLinearM: mergeIntervalsTotalLengthM(iv.allPlanned),
          executedLinearM: mergeIntervalsTotalLengthM(iv.allExecuted),
          completedLinearM: mergeIntervalsTotalLengthM(iv.completed),
          partialLinearM: mergeIntervalsTotalLengthM(iv.partial),
          plannedOnlySegments: mergeIntervalsList(iv.plannedOnly),
          partialSegments: mergeIntervalsList(iv.partial),
          completedSegments: mergeIntervalsList(iv.completed),
        };
      };

      const lhs = buildSide('LHS');
      const rhs = buildSide('RHS');

      return {
        activityId: actId,
        boqSNo: act.boqSNo,
        code: act.code,
        shortName: act.shortName,
        activityType: act.activityType,
        unit: act.unit,
        measurementFormula: act.measurementFormula,
        isLinearApplicable,
        boqTargetQty: act.boqTargetQty,
        plannedQty,
        achievedQty,
        dailyPendingQty,
        boqRemainingQty,
        boqProgressPct,
        entryCount: qAcc?.entryCount || 0,
        plannedLinearM: isLinearApplicable
          ? (lhs.plannedLinearM || 0) + (rhs.plannedLinearM || 0)
          : null,
        executedLinearM: isLinearApplicable
          ? (lhs.executedLinearM || 0) + (rhs.executedLinearM || 0)
          : null,
        lhs,
        rhs,
        matchesFilter: isApplicable,
      };
    });

    // Official 50 BOQ work intervals separated cleanly from actual submissions
    const workIntervals = (project.workIntervals || []).map((iv) => {
      const withinCov =
        covStartM !== null &&
        covEndM !== null &&
        iv.fromChainageM >= covStartM &&
        iv.toChainageM <= covEndM;
      const matchesSide = !filters.side || filters.side === iv.side;
      return {
        slNo: iv.slNo,
        side: iv.side,
        fromChainageKm: iv.fromChainageKm,
        toChainageKm: iv.toChainageKm,
        fromChainageM: iv.fromChainageM,
        toChainageM: iv.toChainageM,
        lengthM: iv.lengthM,
        withinAlignmentCoverage: withinCov,
        matchesSide,
      };
    });

    const overallPlannedLinearM =
      mergeIntervalsTotalLengthM(overallSideUnion.LHS.planned) +
      mergeIntervalsTotalLengthM(overallSideUnion.RHS.planned);
    const overallExecutedLinearM =
      mergeIntervalsTotalLengthM(overallSideUnion.LHS.executed) +
      mergeIntervalsTotalLengthM(overallSideUnion.RHS.executed);

    const tlEntryCounts = new Map<string, number>();
    for (const e of enrichedEntries) {
      tlEntryCounts.set(e.teamLeadId, (tlEntryCounts.get(e.teamLeadId) || 0) + 1);
    }

    let applicableBoqValueInr = 0;
    let filteredAchievedValueInr = 0;
    for (const act of activities) {
      const actId = act._id.toString();
      const isApplicable =
        (!filters.activityId || filters.activityId === actId) &&
        (!filters.activityType || filters.activityType === act.activityType);
      if (!isApplicable) continue;
      applicableBoqValueInr += act.boqTargetQty * (act.unitRate || 0);
      const qAcc = activityQtyAccum.get(actId);
      filteredAchievedValueInr += (qAcc?.achievedQty || 0) * (act.unitRate || 0);
    }
    const boqValueProgressPct =
      applicableBoqValueInr > 0
        ? roundToPrecision((filteredAchievedValueInr / applicableBoqValueInr) * 100, 2)
        : 0;

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
        confirmedSides: project.confirmedSides,
        laneOptions: project.laneOptions,
      },
      alignmentCoverage: {
        available: alignmentPoints.length > 0,
        sourceFile: alignmentPoints.length > 0 ? DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH : null,
        startChainageM: covStartM,
        endChainageM: covEndM,
        coverageLengthM: covLengthM,
        pointsCount: alignmentPoints.length,
        corridorTotalLengthM: project.corridor.totalLengthM,
        unalignedFromM: covEndM ?? corridorStartM,
        unalignedToM: corridorEndM,
        unalignedLengthM:
          covEndM !== null
            ? Math.max(0, corridorEndM - covEndM)
            : project.corridor.totalLengthM,
      },
      alignmentPoints,
      boqIntervalsSummary: {
        totalIntervals: workIntervals.length,
        rhsIntervalsCount: workIntervals.filter((w) => w.side === 'RHS').length,
        rhsTotalLengthM: workIntervals
          .filter((w) => w.side === 'RHS')
          .reduce((s, w) => s + w.lengthM, 0),
        lhsIntervalsCount: workIntervals.filter((w) => w.side === 'LHS').length,
        lhsTotalLengthM: workIntervals
          .filter((w) => w.side === 'LHS')
          .reduce((s, w) => s + w.lengthM, 0),
        withinAlignmentCount: workIntervals.filter((w) => w.withinAlignmentCoverage).length,
      },
      workIntervals,
      activities: spatialActivities,
      entries: enrichedEntries,
      overview: {
        totalFilteredEntries: enrichedEntries.length,
        linearEntriesCount: enrichedEntries.filter((e) => e.isLinearApplicable).length,
        directQtyEntriesCount: enrichedEntries.filter((e) => !e.isLinearApplicable).length,
        completedEntriesCount: enrichedEntries.filter((e) => e.stripState === 'COMPLETED').length,
        partialEntriesCount: enrichedEntries.filter((e) => e.stripState === 'PARTIAL').length,
        plannedEntriesCount: enrichedEntries.filter((e) => e.stripState === 'PLANNED').length,
        outsideAlignmentEntriesCount: enrichedEntries.filter(
          (e) => e.isLinearApplicable && !e.withinAlignmentCoverage
        ).length,
        plannedLinearDeduplicatedM: overallPlannedLinearM,
        executedLinearDeduplicatedM: overallExecutedLinearM,
        boqValueProgressPct,
        gpsMarkerStats,
      },
      availableWorkDates: (availableDatesRaw as string[]).slice().sort(),
      teamLeadsFilterOptions: activeTeamLeads.map((tl) => ({
        _id: tl._id.toString(),
        fullName: tl.fullName,
        username: tl.username,
        entryCount: tlEntryCounts.get(tl._id.toString()) || 0,
      })),
      appliedFilters: filters,
      generatedAt: new Date().toISOString(),
    };
  }
}
