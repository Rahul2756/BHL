import mongoose from 'mongoose';
import {
  Activity,
  DailyWorkEntry,
  QualityInspectionChecklist,
  User,
  WorkPhoto,
} from '../models';
import { ActivityTypeCategory, ActivityUnit } from '../data/bfhlBoqSeed';
import { getIndiaBusinessDateStr, WorkEntryService } from './workEntry.service';
import { getPrecisionForUnit, roundToPrecision } from '../utils/quantityCalculator';

export interface ProjectScheduleSummary {
  isConfigured: boolean;
  startDate: string | null;
  targetCompletionDate: string | null;
  totalDays: number | null;
  daysElapsed: number | null;
  daysRemaining: number | null;
  elapsedPercent: number | null;
}

export function computeScheduleSummary(
  schedule?: { startDate?: string | null; targetCompletionDate?: string | null } | null
): ProjectScheduleSummary {
  const start = schedule?.startDate && DATE_REGEX.test(schedule.startDate) ? schedule.startDate : null;
  const target =
    schedule?.targetCompletionDate && DATE_REGEX.test(schedule.targetCompletionDate)
      ? schedule.targetCompletionDate
      : null;

  if (!start || !target || target <= start) {
    return {
      isConfigured: false,
      startDate: start,
      targetCompletionDate: target,
      totalDays: null,
      daysElapsed: null,
      daysRemaining: null,
      elapsedPercent: null,
    };
  }

  const startMs = Date.parse(`${start}T00:00:00Z`);
  const targetMs = Date.parse(`${target}T00:00:00Z`);
  const todayMs = Date.parse(`${getIndiaBusinessDateStr()}T00:00:00Z`);
  const dayMs = 86_400_000;

  const totalDays = Math.max(1, Math.round((targetMs - startMs) / dayMs));
  const rawElapsed = Math.round((todayMs - startMs) / dayMs);
  const daysElapsed = Math.min(totalDays, Math.max(0, rawElapsed));
  const daysRemaining = Math.max(0, totalDays - daysElapsed);
  const elapsedPercent = roundToPrecision((daysElapsed / totalDays) * 100, 1);

  return {
    isConfigured: true,
    startDate: start,
    targetCompletionDate: target,
    totalDays,
    daysElapsed,
    daysRemaining,
    elapsedPercent,
  };
}

export interface ExecutiveSummaryFilters {
  startDate?: string;
  endDate?: string;
  activityType?: ActivityTypeCategory;
  activityId?: string;
  side?: string;
  lane?: string;
  teamLeadId?: string;
}

export interface UnitQuantityMetrics {
  unit: ActivityUnit;
  boqTargetQty: number;
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  boqRemainingQty: number;
  overExecutionQty: number;
  boqProgressPct: number;
  entryCount: number;
}

export interface SideUnitBreakdown {
  unit: ActivityUnit;
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  entryCount: number;
}

export interface MainMiscSummaryItem {
  activityType: ActivityTypeCategory;
  activityCount: number;
  boqValueInr: number;
  applicableBoqValueInr: number;
  plannedValueInr: number;
  achievedValueInr: number;
  boqValueProgressPct: number;
  entryCount: number;
  units: Record<ActivityUnit, UnitQuantityMetrics>;
}

const ALL_UNITS: ActivityUnit[] = ['Sqmt', 'Cum', 'MT'];
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function createEmptyUnitMetrics(unit: ActivityUnit): UnitQuantityMetrics {
  return {
    unit,
    boqTargetQty: 0,
    plannedQty: 0,
    achievedQty: 0,
    dailyPendingQty: 0,
    boqRemainingQty: 0,
    overExecutionQty: 0,
    boqProgressPct: 0,
    entryCount: 0,
  };
}

function createEmptyUnitMap(): Record<ActivityUnit, UnitQuantityMetrics> {
  return {
    Sqmt: createEmptyUnitMetrics('Sqmt'),
    Cum: createEmptyUnitMetrics('Cum'),
    MT: createEmptyUnitMetrics('MT'),
  };
}

function finalizeUnitMetrics(m: UnitQuantityMetrics): UnitQuantityMetrics {
  const precision = getPrecisionForUnit(m.unit);
  const boqTarget = roundToPrecision(m.boqTargetQty, precision);
  const planned = roundToPrecision(m.plannedQty, precision);
  const achieved = roundToPrecision(m.achievedQty, precision);
  const dailyPending = roundToPrecision(m.dailyPendingQty, precision);
  const boqRemaining = roundToPrecision(Math.max(0, boqTarget - achieved), precision);
  const overExecution = roundToPrecision(Math.max(0, achieved - boqTarget), precision);
  const boqProgressPct =
    boqTarget > 0 ? roundToPrecision((achieved / boqTarget) * 100, 2) : 0;

  return {
    unit: m.unit,
    boqTargetQty: boqTarget,
    plannedQty: planned,
    achievedQty: achieved,
    dailyPendingQty: dailyPending,
    boqRemainingQty: boqRemaining,
    overExecutionQty: overExecution,
    boqProgressPct,
    entryCount: m.entryCount,
  };
}

/**
 * Computes union length (in metres) of potentially overlapping [from, to] intervals.
 * Prevents double-counting corridor length when sequential layers or repeat dates overlap.
 */
export function mergeIntervalsTotalLengthM(intervals: Array<[number, number]>): number {
  const valid = intervals
    .filter(([from, to]) => Number.isFinite(from) && Number.isFinite(to) && to > from)
    .sort((a, b) => a[0] - b[0]);

  if (valid.length === 0) return 0;

  let total = 0;
  let [curStart, curEnd] = valid[0];

  for (let i = 1; i < valid.length; i++) {
    const [nextStart, nextEnd] = valid[i];
    if (nextStart <= curEnd) {
      curEnd = Math.max(curEnd, nextEnd);
    } else {
      total += curEnd - curStart;
      curStart = nextStart;
      curEnd = nextEnd;
    }
  }
  total += curEnd - curStart;
  return total;
}

export function parseExecutiveFilters(query: Record<string, any>): ExecutiveSummaryFilters {
  const filters: ExecutiveSummaryFilters = {};

  if (typeof query.startDate === 'string' && query.startDate.trim()) {
    const v = query.startDate.trim();
    if (!DATE_REGEX.test(v)) {
      const err = new Error('Invalid startDate format. Expected YYYY-MM-DD.');
      (err as any).statusCode = 400;
      throw err;
    }
    filters.startDate = v;
  }

  if (typeof query.endDate === 'string' && query.endDate.trim()) {
    const v = query.endDate.trim();
    if (!DATE_REGEX.test(v)) {
      const err = new Error('Invalid endDate format. Expected YYYY-MM-DD.');
      (err as any).statusCode = 400;
      throw err;
    }
    filters.endDate = v;
  }

  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
    const err = new Error('startDate cannot be after endDate.');
    (err as any).statusCode = 400;
    throw err;
  }

  if (
    typeof query.activityType === 'string' &&
    ['Main', 'Miscellaneous'].includes(query.activityType.trim())
  ) {
    filters.activityType = query.activityType.trim() as ActivityTypeCategory;
  }

  if (typeof query.activityId === 'string' && query.activityId.trim()) {
    const id = query.activityId.trim();
    if (!mongoose.Types.ObjectId.isValid(id)) {
      const err = new Error('Invalid activityId filter.');
      (err as any).statusCode = 400;
      throw err;
    }
    filters.activityId = id;
  }

  if (typeof query.side === 'string' && query.side.trim() && query.side.trim() !== 'ALL') {
    filters.side = query.side.trim();
  }

  if (typeof query.lane === 'string' && query.lane.trim() && query.lane.trim() !== 'ALL') {
    filters.lane = query.lane.trim();
  }

  if (typeof query.teamLeadId === 'string' && query.teamLeadId.trim()) {
    const id = query.teamLeadId.trim();
    if (!mongoose.Types.ObjectId.isValid(id)) {
      const err = new Error('Invalid teamLeadId filter.');
      (err as any).statusCode = 400;
      throw err;
    }
    filters.teamLeadId = id;
  }

  return filters;
}

export class AdminDashboardService {
  /**
   * Computes project-wide Executive Summary metrics using MongoDB aggregations.
   * Rules enforced:
   * - Excludes isDeleted entries.
   * - Uses actualAchievedQty (never plannedQty or calculatedQty) for achieved progress.
   * - Never mixes Sqmt, Cum, and MT quantities.
   * - Includes all active Team Leads even if they have 0 submissions.
   * - Treats PENDING_ALIGNMENT GPS photos separately from VERIFIED photos.
   */
  public static async getExecutiveSummary(rawQuery: Record<string, any>) {
    const filters = parseExecutiveFilters(rawQuery);
    const project = await WorkEntryService.resolveProject();

    const activities = await Activity.find({ isActive: true })
      .sort({ displayOrder: 1 })
      .lean();
    const activityMap = new Map(activities.map((a) => [a._id.toString(), a]));

    // Validate explicit activityId if provided
    if (filters.activityId && !activityMap.has(filters.activityId)) {
      const err = new Error('Selected activity was not found or is inactive.');
      (err as any).statusCode = 404;
      throw err;
    }

    // Build MongoDB match stage excluding soft-deleted entries
    const entryMatch: Record<string, any> = {
      isDeleted: { $ne: true },
    };

    if (filters.startDate || filters.endDate) {
      entryMatch.workDate = {};
      if (filters.startDate) entryMatch.workDate.$gte = filters.startDate;
      if (filters.endDate) entryMatch.workDate.$lte = filters.endDate;
    }

    if (filters.activityId) {
      entryMatch.activityId = new mongoose.Types.ObjectId(filters.activityId);
    } else if (filters.activityType) {
      entryMatch.activityType = filters.activityType;
    }

    if (filters.side) {
      entryMatch.side = filters.side;
    }

    if (filters.teamLeadId) {
      entryMatch.teamLeadId = new mongoose.Types.ObjectId(filters.teamLeadId);
    }

    const activeTeamLeads = await User.find({ role: 'team_lead', status: 'active' })
      .select('fullName username email status lastLoginAt createdAt')
      .sort({ fullName: 1 })
      .lean();

    // Run core MongoDB aggregations in parallel
    const [
      activityAggRows,
      dailyAggRows,
      teamLeadActivityRows,
      matchedEntriesRaw,
    ] = await Promise.all([
      DailyWorkEntry.aggregate([
        { $match: entryMatch },
        {
          $group: {
            _id: '$activityId',
            plannedQty: { $sum: { $ifNull: ['$plannedQty', 0] } },
            achievedQty: { $sum: { $ifNull: ['$actualAchievedQty', 0] } },
            dailyPendingQty: { $sum: { $ifNull: ['$pendingQty', 0] } },
            entryCount: { $sum: 1 },
            plannedCount: { $sum: { $cond: [{ $eq: ['$status', 'PLANNED'] }, 1, 0] } },
            partialCount: {
              $sum: { $cond: [{ $eq: ['$status', 'PARTIALLY_COMPLETED'] }, 1, 0] },
            },
            completedCount: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
            pendingCount: { $sum: { $cond: [{ $eq: ['$status', 'PENDING'] }, 1, 0] } },
          },
        },
      ]),
      DailyWorkEntry.aggregate([
        { $match: entryMatch },
        {
          $group: {
            _id: { workDate: '$workDate', activityId: '$activityId' },
            plannedQty: { $sum: { $ifNull: ['$plannedQty', 0] } },
            achievedQty: { $sum: { $ifNull: ['$actualAchievedQty', 0] } },
            dailyPendingQty: { $sum: { $ifNull: ['$pendingQty', 0] } },
            entryCount: { $sum: 1 },
            plannedCount: { $sum: { $cond: [{ $eq: ['$status', 'PLANNED'] }, 1, 0] } },
            partialCount: {
              $sum: { $cond: [{ $eq: ['$status', 'PARTIALLY_COMPLETED'] }, 1, 0] },
            },
            completedCount: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
          },
        },
        { $sort: { '_id.workDate': 1 } },
      ]),
      DailyWorkEntry.aggregate([
        { $match: entryMatch },
        {
          $group: {
            _id: { teamLeadId: '$teamLeadId', activityId: '$activityId' },
            plannedQty: { $sum: { $ifNull: ['$plannedQty', 0] } },
            achievedQty: { $sum: { $ifNull: ['$actualAchievedQty', 0] } },
            dailyPendingQty: { $sum: { $ifNull: ['$pendingQty', 0] } },
            entryCount: { $sum: 1 },
            plannedCount: { $sum: { $cond: [{ $eq: ['$status', 'PLANNED'] }, 1, 0] } },
            partialCount: {
              $sum: { $cond: [{ $eq: ['$status', 'PARTIALLY_COMPLETED'] }, 1, 0] },
            },
            completedCount: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
            totalEdits: { $sum: { $ifNull: ['$editCount', 0] } },
            editedEntries: {
              $sum: { $cond: [{ $gt: [{ $ifNull: ['$editCount', 0] }, 0] }, 1, 0] },
            },
            entriesWithGps: { $sum: { $cond: [{ $eq: ['$hasGps', true] }, 1, 0] } },
            checklistCompletedEntries: {
              $sum: { $cond: [{ $eq: ['$hasCompletedChecklist', true] }, 1, 0] },
            },
            lastSubmittedAt: { $max: '$createdAt' },
          },
        },
      ]),
      DailyWorkEntry.find(entryMatch)
        .select(
          '_id teamLeadId activityId workDate unit measurementFormula side lane fromChainageM toChainageM lengthM plannedFromChainageM plannedToChainageM actualFromChainageM actualToChainageM actualLengthM entryStage status plannedQty actualAchievedQty pendingQty hasGps gpsCoordinates hasCompletedChecklist createdAt'
        )
        .sort({ workDate: -1, createdAt: -1 })
        .lean(),
    ]);

    const matchedIds = matchedEntriesRaw.map((e) => e._id);
    const [photoAggRows, checklistAggRows, allPhotosRaw] = await Promise.all([
      matchedIds.length > 0
        ? WorkPhoto.aggregate([
            { $match: { workEntryId: { $in: matchedIds } } },
            {
              $group: {
                _id: '$workEntryId',
                beforeUploaded: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$photoType', 'BEFORE'] },
                          { $eq: ['$uploadStatus', 'UPLOADED'] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                beforeUnavailable: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$photoType', 'BEFORE'] },
                          { $eq: ['$uploadStatus', 'NOT_AVAILABLE'] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                afterUploaded: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$photoType', 'AFTER'] },
                          { $eq: ['$uploadStatus', 'UPLOADED'] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                afterUnavailable: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$photoType', 'AFTER'] },
                          { $eq: ['$uploadStatus', 'NOT_AVAILABLE'] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                gpsVerified: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$uploadStatus', 'UPLOADED'] },
                          { $eq: ['$gpsVerification.verificationResult', 'VERIFIED'] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                gpsPendingAlignment: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$uploadStatus', 'UPLOADED'] },
                          { $eq: ['$gpsVerification.verificationResult', 'PENDING_ALIGNMENT'] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                gpsRejected: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$uploadStatus', 'UPLOADED'] },
                          {
                            $in: [
                              '$gpsVerification.verificationResult',
                              ['REJECTED', 'OUT_OF_RANGE_TESTING_ONLY'],
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ])
        : Promise.resolve([]),
      matchedIds.length > 0
        ? QualityInspectionChecklist.aggregate([
            { $match: { workEntryId: { $in: matchedIds }, isCompleted: true } },
            { $group: { _id: '$workEntryId', count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      matchedIds.length > 0
        ? WorkPhoto.find({ workEntryId: { $in: matchedIds } })
            .select(
              'workEntryId photoType uploadStatus url storageKey originalFileName capturedAt gpsLocation gpsVerification evidenceCategory evidenceDescription unavailableReason'
            )
            .sort({ createdAt: 1 })
            .lean()
        : Promise.resolve([]),
    ]);

    const activityAggMap = new Map(activityAggRows.map((r) => [String(r._id), r]));
    const photoAggMap = new Map(photoAggRows.map((r) => [String(r._id), r]));
    const checklistDoneSet = new Set(checklistAggRows.map((r) => String(r._id)));
    const photosByEntryMap = new Map<string, any[]>();
    for (const p of allPhotosRaw) {
      const key = String(p.workEntryId);
      const arr = photosByEntryMap.get(key) || [];
      arr.push(p);
      photosByEntryMap.set(key, arr);
    }

    // ------------------------------------------------------------------
    // 1. Project & Full BOQ Scope Metrics
    // ------------------------------------------------------------------
    const rhsIntervalLengthM = (project.workIntervals || [])
      .filter((iv) => iv.side === 'RHS')
      .reduce((s, iv) => s + iv.lengthM, 0);
    const lhsIntervalLengthM = (project.workIntervals || [])
      .filter((iv) => iv.side === 'LHS')
      .reduce((s, iv) => s + iv.lengthM, 0);
    const totalWorkIntervalLengthM = rhsIntervalLengthM + lhsIntervalLengthM;

    const mainCount = activities.filter((a) => a.activityType === 'Main').length;
    const miscCount = activities.filter((a) => a.activityType === 'Miscellaneous').length;

    const totalBoqValueInr = roundToPrecision(
      activities.reduce((s, a) => s + a.boqTargetQty * (a.unitRate || 0), 0),
      2
    );

    // Determine applicable activities for BOQ Value Progress / Unit cards
    // Rule: Date, Side, Team Lead filters NEVER shrink BOQ target scope.
    // Only Activity Type or Activity ID narrows applicable BOQ target.
    const applicableActivities = activities.filter((a) => {
      if (filters.activityId) return a._id.toString() === filters.activityId;
      if (filters.activityType) return a.activityType === filters.activityType;
      return true;
    });

    const applicableBoqValueInr = roundToPrecision(
      applicableActivities.reduce((s, a) => s + a.boqTargetQty * (a.unitRate || 0), 0),
      2
    );

    const overallUnitMap = createEmptyUnitMap();
    for (const act of applicableActivities) {
      overallUnitMap[act.unit].boqTargetQty += act.boqTargetQty;
    }

    const mainVsMiscState: Record<ActivityTypeCategory, MainMiscSummaryItem> = {
      Main: {
        activityType: 'Main',
        activityCount: mainCount,
        boqValueInr: roundToPrecision(
          activities
            .filter((a) => a.activityType === 'Main')
            .reduce((s, a) => s + a.boqTargetQty * (a.unitRate || 0), 0),
          2
        ),
        applicableBoqValueInr: roundToPrecision(
          applicableActivities
            .filter((a) => a.activityType === 'Main')
            .reduce((s, a) => s + a.boqTargetQty * (a.unitRate || 0), 0),
          2
        ),
        plannedValueInr: 0,
        achievedValueInr: 0,
        boqValueProgressPct: 0,
        entryCount: 0,
        units: createEmptyUnitMap(),
      },
      Miscellaneous: {
        activityType: 'Miscellaneous',
        activityCount: miscCount,
        boqValueInr: roundToPrecision(
          activities
            .filter((a) => a.activityType === 'Miscellaneous')
            .reduce((s, a) => s + a.boqTargetQty * (a.unitRate || 0), 0),
          2
        ),
        applicableBoqValueInr: roundToPrecision(
          applicableActivities
            .filter((a) => a.activityType === 'Miscellaneous')
            .reduce((s, a) => s + a.boqTargetQty * (a.unitRate || 0), 0),
          2
        ),
        plannedValueInr: 0,
        achievedValueInr: 0,
        boqValueProgressPct: 0,
        entryCount: 0,
        units: createEmptyUnitMap(),
      },
    };

    for (const act of applicableActivities) {
      mainVsMiscState[act.activityType].units[act.unit].boqTargetQty += act.boqTargetQty;
    }

    let filteredPlannedValueInr = 0;
    let filteredAchievedValueInr = 0;
    let totalSubmissionCount = 0;
    let plannedSubmissionCount = 0;
    let partialSubmissionCount = 0;
    let completedSubmissionCount = 0;
    let pendingSubmissionCount = 0;

    // ------------------------------------------------------------------
    // 2. All 24 BOQ Activities Progress Table (grouped strictly by activityId)
    // ------------------------------------------------------------------
    const activitiesProgress = activities.map((act) => {
      const agg = activityAggMap.get(act._id.toString());
      const precision = getPrecisionForUnit(act.unit);
      const plannedQty = roundToPrecision(agg?.plannedQty || 0, precision);
      const achievedQty = roundToPrecision(agg?.achievedQty || 0, precision);
      const dailyPendingQty = roundToPrecision(agg?.dailyPendingQty || 0, precision);
      const boqRemainingQty = roundToPrecision(Math.max(0, act.boqTargetQty - achievedQty), precision);
      const overExecutionQty = roundToPrecision(Math.max(0, achievedQty - act.boqTargetQty), precision);
      const boqProgressPct =
        act.boqTargetQty > 0
          ? roundToPrecision((achievedQty / act.boqTargetQty) * 100, 2)
          : 0;
      const boqAmountInr = roundToPrecision(act.boqTargetQty * (act.unitRate || 0), 2);
      const plannedValueInr = roundToPrecision(plannedQty * (act.unitRate || 0), 2);
      const achievedValueInr = roundToPrecision(achievedQty * (act.unitRate || 0), 2);
      const entryCount = agg?.entryCount || 0;

      const isApplicable =
        (!filters.activityId || filters.activityId === act._id.toString()) &&
        (!filters.activityType || filters.activityType === act.activityType);

      if (isApplicable) {
        overallUnitMap[act.unit].plannedQty += plannedQty;
        overallUnitMap[act.unit].achievedQty += achievedQty;
        overallUnitMap[act.unit].dailyPendingQty += dailyPendingQty;
        overallUnitMap[act.unit].entryCount += entryCount;

        const mm = mainVsMiscState[act.activityType];
        mm.plannedValueInr += plannedValueInr;
        mm.achievedValueInr += achievedValueInr;
        mm.entryCount += entryCount;
        mm.units[act.unit].plannedQty += plannedQty;
        mm.units[act.unit].achievedQty += achievedQty;
        mm.units[act.unit].dailyPendingQty += dailyPendingQty;
        mm.units[act.unit].entryCount += entryCount;

        filteredPlannedValueInr += plannedValueInr;
        filteredAchievedValueInr += achievedValueInr;
        totalSubmissionCount += entryCount;
        plannedSubmissionCount += agg?.plannedCount || 0;
        partialSubmissionCount += agg?.partialCount || 0;
        completedSubmissionCount += agg?.completedCount || 0;
        pendingSubmissionCount += agg?.pendingCount || 0;
      }

      return {
        activityId: act._id.toString(),
        boqSNo: act.boqSNo,
        code: act.code,
        shortName: act.shortName,
        boqDescription: act.boqDescription,
        activityType: act.activityType,
        unit: act.unit,
        unitRate: act.unitRate || 0,
        boqTargetQty: act.boqTargetQty,
        boqAmountInr,
        plannedQty,
        achievedQty,
        dailyPendingQty,
        boqRemainingQty,
        overExecutionQty,
        isOverExecuted: overExecutionQty > 0,
        boqProgressPct,
        plannedValueInr,
        achievedValueInr,
        measurementFormula: act.measurementFormula,
        measurementRuleStatus: act.measurementRuleStatus,
        checklistTemplateKey: act.checklistTemplateKey || null,
        entryCount,
        matchesFilter: isApplicable,
      };
    });

    filteredPlannedValueInr = roundToPrecision(filteredPlannedValueInr, 2);
    filteredAchievedValueInr = roundToPrecision(filteredAchievedValueInr, 2);
    const boqValueProgressPct =
      applicableBoqValueInr > 0
        ? roundToPrecision((filteredAchievedValueInr / applicableBoqValueInr) * 100, 2)
        : 0;

    const unitSummaries = ALL_UNITS.map((u) => finalizeUnitMetrics(overallUnitMap[u]));

    const mainVsMisc = (['Main', 'Miscellaneous'] as ActivityTypeCategory[]).map((t) => {
      const m = mainVsMiscState[t];
      const plannedVal = roundToPrecision(m.plannedValueInr, 2);
      const achievedVal = roundToPrecision(m.achievedValueInr, 2);
      const pct =
        m.applicableBoqValueInr > 0
          ? roundToPrecision((achievedVal / m.applicableBoqValueInr) * 100, 2)
          : 0;
      return {
        ...m,
        plannedValueInr: plannedVal,
        achievedValueInr: achievedVal,
        boqValueProgressPct: pct,
        units: {
          Sqmt: finalizeUnitMetrics(m.units.Sqmt),
          Cum: finalizeUnitMetrics(m.units.Cum),
          MT: finalizeUnitMetrics(m.units.MT),
        },
      };
    });

    // ------------------------------------------------------------------
    // 3. LHS vs RHS Progress (No invented side-wise BOQ targets!)
    //    Chainage coverage deduplicated per side using interval union.
    // ------------------------------------------------------------------
    const sideBuckets = new Map<
      string,
      {
        plannedIntervals: Array<[number, number]>;
        executedIntervals: Array<[number, number]>;
        entryCount: number;
        units: Record<ActivityUnit, SideUnitBreakdown>;
      }
    >();

    const initSideBucket = (side: string) => {
      if (!sideBuckets.has(side)) {
        sideBuckets.set(side, {
          plannedIntervals: [],
          executedIntervals: [],
          entryCount: 0,
          units: {
            Sqmt: { unit: 'Sqmt', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0, entryCount: 0 },
            Cum: { unit: 'Cum', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0, entryCount: 0 },
            MT: { unit: 'MT', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0, entryCount: 0 },
          },
        });
      }
      return sideBuckets.get(side)!;
    };

    for (const s of project.confirmedSides || ['LHS', 'RHS']) {
      initSideBucket(s);
    }

    let totalPhotosUploaded = 0;
    let totalUnavailableReasons = 0;
    let photoCompleteEntries = 0;
    let photoPartialEntries = 0;
    let photoMissingEntries = 0;
    let gpsVerifiedCount = 0;
    let gpsPendingAlignmentCount = 0;
    let gpsRejectedCount = 0;
    let checklistsCompleted = 0;
    let checklistsRequiredTotal = 0;

    for (const entry of matchedEntriesRaw) {
      const bucket = initSideBucket(entry.side);
      bucket.entryCount += 1;

      const u = entry.unit as ActivityUnit;
      const ub = bucket.units[u];
      ub.entryCount += 1;
      ub.plannedQty += entry.plannedQty || 0;
      ub.achievedQty += entry.actualAchievedQty || 0;
      ub.dailyPendingQty += entry.pendingQty || 0;

      // Exclude DIRECT_QTY material-delivery rows from linear carriageway coverage
      if (entry.measurementFormula !== 'DIRECT_QTY') {
        if (
          typeof entry.plannedFromChainageM === 'number' &&
          typeof entry.plannedToChainageM === 'number'
        ) {
          bucket.plannedIntervals.push([entry.plannedFromChainageM, entry.plannedToChainageM]);
        }
        if (entry.entryStage === 'COMPLETED' && (entry.actualAchievedQty || 0) > 0) {
          const exFrom = entry.actualFromChainageM ?? entry.plannedFromChainageM;
          const exTo = entry.actualToChainageM ?? entry.plannedToChainageM;
          if (typeof exFrom === 'number' && typeof exTo === 'number') {
            bucket.executedIntervals.push([exFrom, exTo]);
          }
        }
      }

      const photo = photoAggMap.get(entry._id.toString());
      if (photo) {
        totalPhotosUploaded += (photo.beforeUploaded || 0) + (photo.afterUploaded || 0);
        totalUnavailableReasons += (photo.beforeUnavailable || 0) + (photo.afterUnavailable || 0);
        gpsVerifiedCount += photo.gpsVerified || 0;
        gpsPendingAlignmentCount += photo.gpsPendingAlignment || 0;
        gpsRejectedCount += photo.gpsRejected || 0;
      }

      const beforeOk = ((photo?.beforeUploaded || 0) + (photo?.beforeUnavailable || 0)) > 0;
      const afterOk = ((photo?.afterUploaded || 0) + (photo?.afterUnavailable || 0)) > 0;
      if (beforeOk && afterOk) photoCompleteEntries += 1;
      else if (beforeOk || afterOk) photoPartialEntries += 1;
      else photoMissingEntries += 1;

      const act = activityMap.get(entry.activityId.toString());
      if (act?.checklistTemplateKey) {
        checklistsRequiredTotal += 1;
        if (entry.hasCompletedChecklist || checklistDoneSet.has(entry._id.toString())) {
          checklistsCompleted += 1;
        }
      }
    }

    const lhsVsRhs = Array.from(sideBuckets.entries()).map(([side, b]) => {
      const boqIntervalLengthM =
        side === 'RHS' ? rhsIntervalLengthM : side === 'LHS' ? lhsIntervalLengthM : 0;

      const formattedUnits = ALL_UNITS.map((u) => {
        const prec = getPrecisionForUnit(u);
        return {
          unit: u,
          plannedQty: roundToPrecision(b.units[u].plannedQty, prec),
          achievedQty: roundToPrecision(b.units[u].achievedQty, prec),
          dailyPendingQty: roundToPrecision(b.units[u].dailyPendingQty, prec),
          entryCount: b.units[u].entryCount,
        };
      });

      return {
        side,
        boqIntervalLengthM,
        plannedDeduplicatedLengthM: mergeIntervalsTotalLengthM(b.plannedIntervals),
        executedDeduplicatedLengthM: mergeIntervalsTotalLengthM(b.executedIntervals),
        entryCount: b.entryCount,
        units: formattedUnits,
      };
    });

    // ------------------------------------------------------------------
    // 4. Daily Work Progress Trend (sorted chronologically)
    // ------------------------------------------------------------------
    const dailyMap = new Map<
      string,
      {
        workDate: string;
        entryCount: number;
        plannedCount: number;
        partialCount: number;
        completedCount: number;
        plannedValueInr: number;
        achievedValueInr: number;
        units: Record<
          ActivityUnit,
          { unit: ActivityUnit; plannedQty: number; achievedQty: number; dailyPendingQty: number }
        >;
        activityBreakdown: Record<
          string,
          {
            activityId: string;
            boqSNo: string;
            shortName: string;
            activityType: ActivityTypeCategory;
            unit: ActivityUnit;
            plannedQty: number;
            achievedQty: number;
            balanceQty: number;
            entryCount: number;
            status: 'COMPLETED' | 'PARTIALLY_COMPLETED' | 'PLANNED' | 'NOT_PLANNED';
          }
        >;
      }
    >();

    for (const row of dailyAggRows) {
      const workDate = String(row._id.workDate);
      const act = activityMap.get(String(row._id.activityId));
      if (!act) continue;

      if (!dailyMap.has(workDate)) {
        dailyMap.set(workDate, {
          workDate,
          entryCount: 0,
          plannedCount: 0,
          partialCount: 0,
          completedCount: 0,
          plannedValueInr: 0,
          achievedValueInr: 0,
          units: {
            Sqmt: { unit: 'Sqmt', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0 },
            Cum: { unit: 'Cum', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0 },
            MT: { unit: 'MT', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0 },
          },
          activityBreakdown: {},
        });
      }

      const d = dailyMap.get(workDate)!;
      d.entryCount += row.entryCount || 0;
      d.plannedCount += row.plannedCount || 0;
      d.partialCount += row.partialCount || 0;
      d.completedCount += row.completedCount || 0;
      d.plannedValueInr += (row.plannedQty || 0) * (act.unitRate || 0);
      d.achievedValueInr += (row.achievedQty || 0) * (act.unitRate || 0);

      const u = act.unit;
      const prec = getPrecisionForUnit(u);
      const actPlanned = roundToPrecision(row.plannedQty || 0, prec);
      const actAchieved = roundToPrecision(row.achievedQty || 0, prec);
      const actBalance = roundToPrecision(Math.max(0, actPlanned - actAchieved), prec);
      const actStatus =
        actPlanned <= 0 && actAchieved <= 0
          ? 'NOT_PLANNED'
          : actAchieved >= actPlanned && actPlanned > 0
          ? 'COMPLETED'
          : actAchieved > 0
          ? 'PARTIALLY_COMPLETED'
          : 'PLANNED';

      d.activityBreakdown[act._id.toString()] = {
        activityId: act._id.toString(),
        boqSNo: act.boqSNo,
        shortName: act.shortName,
        activityType: act.activityType,
        unit: act.unit,
        plannedQty: actPlanned,
        achievedQty: actAchieved,
        balanceQty: actBalance,
        entryCount: row.entryCount || 0,
        status: actStatus,
      };

      d.units[u].plannedQty += row.plannedQty || 0;
      d.units[u].achievedQty += row.achievedQty || 0;
      d.units[u].dailyPendingQty += row.dailyPendingQty || 0;
    }

    // Deduplicated daily coverage per date (LHS/RHS union excluding DIRECT_QTY)
    const dailyIntervalsMap = new Map<string, Map<string, Array<[number, number]>>>();
    for (const entry of matchedEntriesRaw) {
      if (entry.measurementFormula === 'DIRECT_QTY') continue;
      const fromM = entry.actualFromChainageM ?? entry.plannedFromChainageM;
      const toM = entry.actualToChainageM ?? entry.plannedToChainageM;
      if (typeof fromM !== 'number' || typeof toM !== 'number' || toM <= fromM) continue;
      if (!dailyIntervalsMap.has(entry.workDate)) {
        dailyIntervalsMap.set(entry.workDate, new Map());
      }
      const sideMap = dailyIntervalsMap.get(entry.workDate)!;
      const list = sideMap.get(entry.side) || [];
      list.push([fromM, toM]);
      sideMap.set(entry.side, list);
    }

    const dailyTrend = Array.from(dailyMap.values())
      .sort((a, b) => a.workDate.localeCompare(b.workDate))
      .map((d) => {
        const sideMap = dailyIntervalsMap.get(d.workDate);
        let deduplicatedCoverageM = 0;
        if (sideMap) {
          for (const intervals of sideMap.values()) {
            deduplicatedCoverageM += mergeIntervalsTotalLengthM(intervals);
          }
        }
        return {
          workDate: d.workDate,
          entryCount: d.entryCount,
          plannedCount: d.plannedCount,
          partialCount: d.partialCount,
          completedCount: d.completedCount,
          plannedValueInr: roundToPrecision(d.plannedValueInr, 2),
          achievedValueInr: roundToPrecision(d.achievedValueInr, 2),
          deduplicatedCoverageM,
          activityBreakdown: Object.values(d.activityBreakdown),
          units: {
            Sqmt: {
              unit: 'Sqmt' as const,
              plannedQty: roundToPrecision(d.units.Sqmt.plannedQty, 2),
              achievedQty: roundToPrecision(d.units.Sqmt.achievedQty, 2),
              dailyPendingQty: roundToPrecision(d.units.Sqmt.dailyPendingQty, 2),
            },
            Cum: {
              unit: 'Cum' as const,
              plannedQty: roundToPrecision(d.units.Cum.plannedQty, 3),
              achievedQty: roundToPrecision(d.units.Cum.achievedQty, 3),
              dailyPendingQty: roundToPrecision(d.units.Cum.dailyPendingQty, 3),
            },
            MT: {
              unit: 'MT' as const,
              plannedQty: roundToPrecision(d.units.MT.plannedQty, 3),
              achievedQty: roundToPrecision(d.units.MT.achievedQty, 3),
              dailyPendingQty: roundToPrecision(d.units.MT.dailyPendingQty, 3),
            },
          },
        };
      });

    // ------------------------------------------------------------------
    // 5. Team Lead Performance (Include ALL active Team Leads, even with 0 entries)
    // ------------------------------------------------------------------
    const tlStateMap = new Map<
      string,
      {
        teamLeadId: string;
        fullName: string;
        username: string;
        email: string;
        status: string;
        lastLoginAt: Date | null;
        totalSubmissions: number;
        plannedEntries: number;
        partiallyCompletedEntries: number;
        completedEntries: number;
        pendingEntries: number;
        plannedValueInr: number;
        achievedValueInr: number;
        units: Record<
          ActivityUnit,
          { unit: ActivityUnit; plannedQty: number; achievedQty: number; dailyPendingQty: number }
        >;
        photoComplete: number;
        photoPartial: number;
        photoMissing: number;
        uploadedPhotos: number;
        unavailableReasons: number;
        gpsVerifiedCount: number;
        gpsPendingAlignmentCount: number;
        gpsRejectedCount: number;
        entriesWithGps: number;
        checklistCompleted: number;
        checklistRequired: number;
        totalEdits: number;
        editedEntries: number;
        lastSubmittedAt: Date | null;
      }
    >();

    for (const tl of activeTeamLeads) {
      const id = tl._id.toString();
      tlStateMap.set(id, {
        teamLeadId: id,
        fullName: tl.fullName,
        username: tl.username,
        email: tl.email,
        status: tl.status,
        lastLoginAt: tl.lastLoginAt || null,
        totalSubmissions: 0,
        plannedEntries: 0,
        partiallyCompletedEntries: 0,
        completedEntries: 0,
        pendingEntries: 0,
        plannedValueInr: 0,
        achievedValueInr: 0,
        units: {
          Sqmt: { unit: 'Sqmt', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0 },
          Cum: { unit: 'Cum', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0 },
          MT: { unit: 'MT', plannedQty: 0, achievedQty: 0, dailyPendingQty: 0 },
        },
        photoComplete: 0,
        photoPartial: 0,
        photoMissing: 0,
        uploadedPhotos: 0,
        unavailableReasons: 0,
        gpsVerifiedCount: 0,
        gpsPendingAlignmentCount: 0,
        gpsRejectedCount: 0,
        entriesWithGps: 0,
        checklistCompleted: 0,
        checklistRequired: 0,
        totalEdits: 0,
        editedEntries: 0,
        lastSubmittedAt: null,
      });
    }

    for (const row of teamLeadActivityRows) {
      const tlId = String(row._id.teamLeadId);
      const act = activityMap.get(String(row._id.activityId));
      const tlState = tlStateMap.get(tlId);
      if (!tlState || !act) continue;

      tlState.totalSubmissions += row.entryCount || 0;
      tlState.plannedEntries += row.plannedCount || 0;
      tlState.partiallyCompletedEntries += row.partialCount || 0;
      tlState.completedEntries += row.completedCount || 0;
      tlState.totalEdits += row.totalEdits || 0;
      tlState.editedEntries += row.editedEntries || 0;
      tlState.entriesWithGps += row.entriesWithGps || 0;
      tlState.plannedValueInr += (row.plannedQty || 0) * (act.unitRate || 0);
      tlState.achievedValueInr += (row.achievedQty || 0) * (act.unitRate || 0);

      if (row.lastSubmittedAt) {
        const dt = new Date(row.lastSubmittedAt);
        if (!tlState.lastSubmittedAt || dt > tlState.lastSubmittedAt) {
          tlState.lastSubmittedAt = dt;
        }
      }

      const u = act.unit;
      tlState.units[u].plannedQty += row.plannedQty || 0;
      tlState.units[u].achievedQty += row.achievedQty || 0;
      tlState.units[u].dailyPendingQty += row.dailyPendingQty || 0;
    }

    for (const entry of matchedEntriesRaw) {
      const tlState = tlStateMap.get(String(entry.teamLeadId));
      if (!tlState) continue;

      if (entry.status === 'PENDING') {
        tlState.pendingEntries += 1;
      }

      const photo = photoAggMap.get(entry._id.toString());
      if (photo) {
        tlState.uploadedPhotos += (photo.beforeUploaded || 0) + (photo.afterUploaded || 0);
        tlState.unavailableReasons += (photo.beforeUnavailable || 0) + (photo.afterUnavailable || 0);
        tlState.gpsVerifiedCount += photo.gpsVerified || 0;
        tlState.gpsPendingAlignmentCount += photo.gpsPendingAlignment || 0;
        tlState.gpsRejectedCount += photo.gpsRejected || 0;
      }

      const beforeOk = ((photo?.beforeUploaded || 0) + (photo?.beforeUnavailable || 0)) > 0;
      const afterOk = ((photo?.afterUploaded || 0) + (photo?.afterUnavailable || 0)) > 0;
      if (beforeOk && afterOk) tlState.photoComplete += 1;
      else if (beforeOk || afterOk) tlState.photoPartial += 1;
      else tlState.photoMissing += 1;

      const act = activityMap.get(entry.activityId.toString());
      if (act?.checklistTemplateKey) {
        tlState.checklistRequired += 1;
        if (entry.hasCompletedChecklist || checklistDoneSet.has(entry._id.toString())) {
          tlState.checklistCompleted += 1;
        }
      }
    }

    // If teamLeadId filter is applied, still honor "all active Team Leads"?
    // Keep teamLeadPerformance showing filtered leads if teamLeadId filter is set, or all active Team Leads if unfiltered.
    const teamLeadPerformance = Array.from(tlStateMap.values())
      .filter((tl) => !filters.teamLeadId || tl.teamLeadId === filters.teamLeadId)
      .map((tl) => ({
        teamLeadId: tl.teamLeadId,
        fullName: tl.fullName,
        username: tl.username,
        email: tl.email,
        status: tl.status,
        lastLoginAt: tl.lastLoginAt,
        totalSubmissions: tl.totalSubmissions,
        plannedEntries: tl.plannedEntries,
        partiallyCompletedEntries: tl.partiallyCompletedEntries,
        completedEntries: tl.completedEntries,
        pendingEntries: tl.pendingEntries,
        plannedValueInr: roundToPrecision(tl.plannedValueInr, 2),
        achievedValueInr: roundToPrecision(tl.achievedValueInr, 2),
        units: {
          Sqmt: {
            unit: 'Sqmt' as const,
            plannedQty: roundToPrecision(tl.units.Sqmt.plannedQty, 2),
            achievedQty: roundToPrecision(tl.units.Sqmt.achievedQty, 2),
            dailyPendingQty: roundToPrecision(tl.units.Sqmt.dailyPendingQty, 2),
          },
          Cum: {
            unit: 'Cum' as const,
            plannedQty: roundToPrecision(tl.units.Cum.plannedQty, 3),
            achievedQty: roundToPrecision(tl.units.Cum.achievedQty, 3),
            dailyPendingQty: roundToPrecision(tl.units.Cum.dailyPendingQty, 3),
          },
          MT: {
            unit: 'MT' as const,
            plannedQty: roundToPrecision(tl.units.MT.plannedQty, 3),
            achievedQty: roundToPrecision(tl.units.MT.achievedQty, 3),
            dailyPendingQty: roundToPrecision(tl.units.MT.dailyPendingQty, 3),
          },
        },
        photoCompliance: {
          complete: tl.photoComplete,
          partial: tl.photoPartial,
          missing: tl.photoMissing,
          uploadedPhotos: tl.uploadedPhotos,
          unavailableReasons: tl.unavailableReasons,
        },
        gpsStatus: {
          verifiedCount: tl.gpsVerifiedCount,
          pendingAlignmentCount: tl.gpsPendingAlignmentCount,
          rejectedCount: tl.gpsRejectedCount,
          entriesWithGps: tl.entriesWithGps,
        },
        checklistCompletion: {
          completedCount: tl.checklistCompleted,
          requiredCount: tl.checklistRequired,
        },
        auditStats: {
          totalEdits: tl.totalEdits,
          entriesEdited: tl.editedEntries,
          lastSubmittedAt: tl.lastSubmittedAt,
        },
      }));

    const teamLeadLookup = new Map(activeTeamLeads.map((tl) => [tl._id.toString(), tl]));

    // ------------------------------------------------------------------
    // 6. Enriched Submission Stretch & Photo Proof Records (Section 7 & 9)
    // ------------------------------------------------------------------
    const workEntries = matchedEntriesRaw.map((entry: any) => {
      const act = activityMap.get(String(entry.activityId));
      const tl = teamLeadLookup.get(String(entry.teamLeadId));
      const entryPhotos = photosByEntryMap.get(String(entry._id)) || [];

      const beforePhotos = entryPhotos.filter(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED'
      );
      const afterPhotos = entryPhotos.filter(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
      );
      const beforeUnavailable = entryPhotos.find(
        (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'NOT_AVAILABLE'
      );
      const afterUnavailable = entryPhotos.find(
        (p) => p.photoType === 'AFTER' && p.uploadStatus === 'NOT_AVAILABLE'
      );

      const uploadedPhotos = [...beforePhotos, ...afterPhotos];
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
      } else if (uploadedPhotos.some((p) => p.gpsVerification?.verificationResult === 'VERIFIED')) {
        gpsStatus = 'VERIFIED';
      } else if (
        uploadedPhotos.some((p) => p.gpsVerification?.verificationResult === 'PENDING_ALIGNMENT') ||
        (entry.hasGps && !project.gpsConfig?.alignmentAvailable)
      ) {
        gpsStatus = 'PENDING_ALIGNMENT';
      }

      const checklistRequired = Boolean(act?.checklistTemplateKey);
      const checklistDone =
        Boolean(entry.hasCompletedChecklist) || checklistDoneSet.has(String(entry._id));
      const checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED' = !checklistRequired
        ? 'NOT_REQUIRED'
        : checklistDone
        ? 'VERIFIED'
        : 'PENDING';

      const fromM = entry.actualFromChainageM ?? entry.plannedFromChainageM ?? entry.fromChainageM;
      const toM = entry.actualToChainageM ?? entry.plannedToChainageM ?? entry.toChainageM;
      const lengthM =
        typeof fromM === 'number' && typeof toM === 'number' && toM > fromM
          ? toM - fromM
          : entry.lengthM || 0;

      const u = entry.unit as ActivityUnit;
      const prec = getPrecisionForUnit(u);

      return {
        _id: String(entry._id),
        workDate: entry.workDate,
        activityId: String(entry.activityId),
        boqSNo: act?.boqSNo || '',
        activityShortName: act?.shortName || '',
        activityType: act?.activityType || 'Main',
        unit: u,
        measurementFormula: entry.measurementFormula,
        teamLeadId: String(entry.teamLeadId),
        teamLeadName:
          (entry as any).source === 'EXCEL_IMPORT'
            ? (entry as any).sourceTeamLeadLabel || 'Excel DPR Import'
            : tl?.fullName || 'Team Lead',
        teamLeadUsername: (entry as any).source === 'EXCEL_IMPORT' ? 'excel.import' : tl?.username || '',
        source: (entry as any).source || 'TEAM_LEAD_INPUT',
        dprActivityLabel: (entry as any).dprActivityLabel || null,
        thicknessMm: (entry as any).thicknessMm ?? null,
        reconciliationStatus: (entry as any).reconciliationStatus || 'UNAMBIGUOUS',
        side: entry.side,
        lane: entry.lane,
        fromChainageM: fromM,
        toChainageM: toM,
        lengthM,
        plannedQty: roundToPrecision(entry.plannedQty || 0, prec),
        achievedQty: roundToPrecision(entry.actualAchievedQty || 0, prec),
        dailyPendingQty: roundToPrecision(entry.pendingQty || 0, prec),
        entryStage: entry.entryStage,
        status: entry.status,
        gpsStatus,
        gpsCoordinates: entry.gpsCoordinates || null,
        checklistStatus,
        checklistTemplateKey: act?.checklistTemplateKey || null,
        beforePhotos,
        afterPhotos,
        beforeUnavailableReason: beforeUnavailable?.unavailableReason || null,
        afterUnavailableReason: afterUnavailable?.unavailableReason || null,
        totalUploadedPhotos: uploadedPhotos.length,
      };
    });

    const overallDeduplicatedCoverageM = lhsVsRhs.reduce(
      (s, item) => s + (item.executedDeduplicatedLengthM || 0),
      0
    );
    const overallPlannedCoverageM = lhsVsRhs.reduce(
      (s, item) => s + (item.plannedDeduplicatedLengthM || 0),
      0
    );

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
        confirmedSides: project.confirmedSides,
        workIntervalsSummary: {
          totalCount: project.workIntervals?.length || 0,
          rhsCount: (project.workIntervals || []).filter((i) => i.side === 'RHS').length,
          rhsLengthM: rhsIntervalLengthM,
          rhsLengthKm: roundToPrecision(rhsIntervalLengthM / 1000, 3),
          lhsCount: (project.workIntervals || []).filter((i) => i.side === 'LHS').length,
          lhsLengthM: lhsIntervalLengthM,
          lhsLengthKm: roundToPrecision(lhsIntervalLengthM / 1000, 3),
          totalLengthM: totalWorkIntervalLengthM,
          totalLengthKm: roundToPrecision(totalWorkIntervalLengthM / 1000, 3),
        },
        gpsConfig: project.gpsConfig,
        schedule: computeScheduleSummary(project.schedule),
      },
      coverageSummary: {
        plannedDeduplicatedLengthM: overallPlannedCoverageM,
        executedDeduplicatedLengthM: overallDeduplicatedCoverageM,
      },
      workEntries,
      boqOverview: {
        totalActivities: activities.length,
        mainCount,
        miscCount,
        totalBoqValueInr,
        applicableBoqValueInr,
        filteredPlannedValueInr,
        filteredAchievedValueInr,
        boqValueProgressPct,
      },
      unitSummaries,
      submissionCounts: {
        total: totalSubmissionCount,
        planned: plannedSubmissionCount,
        partiallyCompleted: partialSubmissionCount,
        completed: completedSubmissionCount,
        pending: pendingSubmissionCount,
      },
      complianceSummary: {
        totalPhotosUploaded,
        totalUnavailableReasons,
        photoCompleteEntries,
        photoPartialEntries,
        photoMissingEntries,
        gpsVerifiedCount,
        gpsPendingAlignmentCount,
        gpsRejectedCount,
        checklistsCompleted,
        checklistsRequiredTotal,
      },
      mainVsMisc,
      lhsVsRhs,
      dailyTrend,
      activitiesProgress,
      teamLeadPerformance,
      teamLeadsFilterOptions: activeTeamLeads.map((tl) => ({
        _id: tl._id.toString(),
        fullName: tl.fullName,
        username: tl.username,
      })),
      appliedFilters: filters,
      generatedAt: new Date().toISOString(),
    };
  }
}
