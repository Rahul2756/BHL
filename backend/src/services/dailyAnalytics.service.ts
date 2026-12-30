import mongoose from 'mongoose';
import { Activity, DailyWorkEntry, User, WorkPhoto } from '../models';
import { ActivityTypeCategory, ActivityUnit } from '../data/bfhlBoqSeed';
import { WorkEntryService } from './workEntry.service';
import {
  computeScheduleSummary,
  mergeIntervalsTotalLengthM,
  parseExecutiveFilters,
} from './adminDashboard.service';
import { getPrecisionForUnit, roundToPrecision } from '../utils/quantityCalculator';

const ALL_UNITS: ActivityUnit[] = ['Sqmt', 'Cum', 'MT'];

function addDaysToIsoDate(isoDate: string, days: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || !Number.isFinite(days)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + Math.max(0, Math.round(days)));
  return dt.toISOString().slice(0, 10);
}

export class DailyAnalyticsService {
  /**
   * Computes Module 02 – Daily Analytics & Predictive Volumetrics using MongoDB aggregations.
   * Rules enforced:
   * - Excludes isDeleted entries.
   * - Uses actualAchievedQty for achieved metrics & plannedQty for planned metrics.
   * - Never mixes Sqmt, Cum, and MT quantities.
   * - Separates Daily Plan Pending from BOQ Remaining.
   * - Never invents side-specific BOQ targets or project schedule dates.
   * - Linear coverage excludes DIRECT_QTY (MT) material deliveries and deduplicates via interval union.
   * - Never promotes PENDING_ALIGNMENT GPS photos to VERIFIED.
   * - Includes all active Team Leads even when they have 0 submissions.
   */
  public static async getDailyAnalytics(rawQuery: Record<string, any>) {
    const filters = parseExecutiveFilters(rawQuery);
    const project = await WorkEntryService.resolveProject();

    const activities = await Activity.find({ isActive: true })
      .sort({ displayOrder: 1 })
      .lean();
    const activityMap = new Map(activities.map((a) => [a._id.toString(), a]));

    if (filters.activityId && !activityMap.has(filters.activityId)) {
      const err = new Error('Selected activity was not found or is inactive.');
      (err as any).statusCode = 404;
      throw err;
    }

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

    if (filters.lane) {
      entryMatch.lane = filters.lane;
    }

    if (filters.teamLeadId) {
      entryMatch.teamLeadId = new mongoose.Types.ObjectId(filters.teamLeadId);
    }

    const activeTeamLeads = await User.find({ role: 'team_lead', status: 'active' })
      .select('fullName username email status')
      .sort({ fullName: 1 })
      .lean();

    const [
      activitySideAggRows,
      dailyActivityAggRows,
      linearEntriesRaw,
    ] = await Promise.all([
      DailyWorkEntry.aggregate([
        { $match: entryMatch },
        {
          $group: {
            _id: { activityId: '$activityId', side: '$side' },
            plannedQty: { $sum: { $ifNull: ['$plannedQty', 0] } },
            achievedQty: { $sum: { $ifNull: ['$actualAchievedQty', 0] } },
            dailyPendingQty: { $sum: { $ifNull: ['$pendingQty', 0] } },
            entryCount: { $sum: 1 },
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
          },
        },
        { $sort: { '_id.workDate': 1 } },
      ]),
      DailyWorkEntry.find(entryMatch)
        .select(
          '_id activityId side lane measurementFormula entryStage status actualAchievedQty plannedQty pendingQty plannedFromChainageM plannedToChainageM plannedLengthM actualFromChainageM actualToChainageM actualLengthM lengthM workDate createdAt teamLeadId'
        )
        .sort({ workDate: -1, createdAt: -1 })
        .lean(),
    ]);

    const matchedIds = linearEntriesRaw.map((e) => e._id);
    const photoGpsAgg =
      matchedIds.length > 0
        ? await WorkPhoto.aggregate([
            { $match: { workEntryId: { $in: matchedIds }, uploadStatus: 'UPLOADED' } },
            {
              $group: {
                _id: '$gpsVerification.verificationResult',
                count: { $sum: 1 },
              },
            },
          ])
        : [];

    const gpsSummary = {
      verifiedCount: photoGpsAgg.find((r) => r._id === 'VERIFIED')?.count || 0,
      pendingAlignmentCount:
        photoGpsAgg.find((r) => r._id === 'PENDING_ALIGNMENT')?.count || 0,
      rejectedCount:
        (photoGpsAgg.find((r) => r._id === 'REJECTED')?.count || 0) +
        (photoGpsAgg.find((r) => r._id === 'OUT_OF_RANGE_TESTING_ONLY')?.count || 0),
    };

    // Team lead submission counts (keeping ALL active Team Leads visible)
    const tlCountMap = new Map<string, number>();
    for (const e of linearEntriesRaw) {
      const k = String(e.teamLeadId);
      tlCountMap.set(k, (tlCountMap.get(k) || 0) + 1);
    }

    // Group linear intervals per (activityId -> side) and overall per side
    const activitySideIntervals = new Map<
      string,
      Record<string, { planned: Array<[number, number]>; executed: Array<[number, number]> }>
    >();
    const overallSideIntervals: Record<
      string,
      { planned: Array<[number, number]>; executed: Array<[number, number]> }
    > = {
      LHS: { planned: [], executed: [] },
      RHS: { planned: [], executed: [] },
    };
    const activityActiveDates = new Map<string, Set<string>>();
    const allActiveDates = new Set<string>();
    const activityRecordsMap = new Map<
      string,
      Array<{
        entryId: string;
        workDate: string;
        side: string;
        lane: string;
        entryStage: string;
        status: string;
        fromChainageM: number | null;
        toChainageM: number | null;
        lengthM: number | null;
        plannedQty: number;
        achievedQty: number;
        pendingQty: number;
        isExecuted: boolean;
      }>
    >();

    for (const e of linearEntriesRaw) {
      const actId = String(e.activityId);
      allActiveDates.add(e.workDate);
      if (!activityActiveDates.has(actId)) activityActiveDates.set(actId, new Set());
      activityActiveDates.get(actId)!.add(e.workDate);

      if (!activityRecordsMap.has(actId)) activityRecordsMap.set(actId, []);
      const isExecuted = e.entryStage === 'COMPLETED' && (e.actualAchievedQty || 0) > 0;
      const isLinear = e.measurementFormula !== 'DIRECT_QTY';
      const recFrom = isExecuted
        ? e.actualFromChainageM ?? e.plannedFromChainageM ?? null
        : e.plannedFromChainageM ?? null;
      const recTo = isExecuted
        ? e.actualToChainageM ?? e.plannedToChainageM ?? null
        : e.plannedToChainageM ?? null;
      const recLen =
        isLinear && recFrom !== null && recTo !== null && recTo >= recFrom
          ? recTo - recFrom
          : isLinear
          ? e.actualLengthM ?? e.plannedLengthM ?? e.lengthM ?? null
          : null;

      if (activityRecordsMap.get(actId)!.length < 250) {
        activityRecordsMap.get(actId)!.push({
          entryId: String(e._id),
          workDate: e.workDate,
          side: e.side,
          lane: e.lane,
          entryStage: e.entryStage,
          status: e.status,
          fromChainageM: isLinear ? recFrom : null,
          toChainageM: isLinear ? recTo : null,
          lengthM: recLen,
          plannedQty: e.plannedQty || 0,
          achievedQty: e.actualAchievedQty || 0,
          pendingQty: e.pendingQty || 0,
          isExecuted,
        });
      }

      if (e.measurementFormula === 'DIRECT_QTY') continue;

      if (!activitySideIntervals.has(actId)) {
        activitySideIntervals.set(actId, {});
      }
      const perActSides = activitySideIntervals.get(actId)!;
      if (!perActSides[e.side]) {
        perActSides[e.side] = { planned: [], executed: [] };
      }
      if (!overallSideIntervals[e.side]) {
        overallSideIntervals[e.side] = { planned: [], executed: [] };
      }

      if (
        typeof e.plannedFromChainageM === 'number' &&
        typeof e.plannedToChainageM === 'number' &&
        e.plannedToChainageM > e.plannedFromChainageM
      ) {
        perActSides[e.side].planned.push([e.plannedFromChainageM, e.plannedToChainageM]);
        overallSideIntervals[e.side].planned.push([e.plannedFromChainageM, e.plannedToChainageM]);
      }

      if (e.entryStage === 'COMPLETED' && (e.actualAchievedQty || 0) > 0) {
        const exFrom = e.actualFromChainageM ?? e.plannedFromChainageM;
        const exTo = e.actualToChainageM ?? e.plannedToChainageM;
        if (typeof exFrom === 'number' && typeof exTo === 'number' && exTo > exFrom) {
          perActSides[e.side].executed.push([exFrom, exTo]);
          overallSideIntervals[e.side].executed.push([exFrom, exTo]);
        }
      }
    }

    // Compute overall linear deduplicated coverage across selected sides
    let overallPlannedLinearM = 0;
    let overallExecutedLinearM = 0;
    for (const s of Object.values(overallSideIntervals)) {
      overallPlannedLinearM += mergeIntervalsTotalLengthM(s.planned);
      overallExecutedLinearM += mergeIntervalsTotalLengthM(s.executed);
    }

    // Aggregate per activityId + side quantities
    const actQtyBySide = new Map<
      string,
      Record<string, { plannedQty: number; achievedQty: number; dailyPendingQty: number; entryCount: number }>
    >();
    for (const row of activitySideAggRows) {
      const actId = String(row._id.activityId);
      const side = String(row._id.side);
      if (!actQtyBySide.has(actId)) actQtyBySide.set(actId, {});
      actQtyBySide.get(actId)![side] = {
        plannedQty: row.plannedQty || 0,
        achievedQty: row.achievedQty || 0,
        dailyPendingQty: row.dailyPendingQty || 0,
        entryCount: row.entryCount || 0,
      };
    }

    const schedule = computeScheduleSummary(project.schedule);
    const activeDatesList = Array.from(allActiveDates).sort();
    const latestWorkDate = activeDatesList.length > 0 ? activeDatesList[activeDatesList.length - 1] : null;
    const activeDaysCount = activeDatesList.length;

    const unitAccum: Record<
      ActivityUnit,
      {
        unit: ActivityUnit;
        boqTargetQty: number;
        plannedQty: number;
        achievedQty: number;
        dailyPendingQty: number;
        entryCount: number;
      }
    > = {
      Sqmt: { unit: 'Sqmt', boqTargetQty: 0, plannedQty: 0, achievedQty: 0, dailyPendingQty: 0, entryCount: 0 },
      Cum: { unit: 'Cum', boqTargetQty: 0, plannedQty: 0, achievedQty: 0, dailyPendingQty: 0, entryCount: 0 },
      MT: { unit: 'MT', boqTargetQty: 0, plannedQty: 0, achievedQty: 0, dailyPendingQty: 0, entryCount: 0 },
    };

    let totalBoqValueInr = 0;
    let applicableBoqValueInr = 0;
    let filteredPlannedValueInr = 0;
    let filteredAchievedValueInr = 0;

    const activityAnalytics = activities.map((act) => {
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

      const sideQty = actQtyBySide.get(actId) || {};
      const sideIvs = activitySideIntervals.get(actId) || {};
      const isLinearApplicable = act.measurementFormula !== 'DIRECT_QTY';

      const buildSideMetric = (sideKey: 'LHS' | 'RHS') => {
        const q = sideQty[sideKey];
        const iv = sideIvs[sideKey];
        return {
          plannedQty: roundToPrecision(q?.plannedQty || 0, prec),
          achievedQty: roundToPrecision(q?.achievedQty || 0, prec),
          dailyPendingQty: roundToPrecision(q?.dailyPendingQty || 0, prec),
          entryCount: q?.entryCount || 0,
          plannedLinearM: isLinearApplicable ? mergeIntervalsTotalLengthM(iv?.planned || []) : null,
          executedLinearM: isLinearApplicable ? mergeIntervalsTotalLengthM(iv?.executed || []) : null,
        };
      };

      const lhs = buildSideMetric('LHS');
      const rhs = buildSideMetric('RHS');

      const rawPlanned = Object.values(sideQty).reduce((s, q) => s + q.plannedQty, 0);
      const rawAchieved = Object.values(sideQty).reduce((s, q) => s + q.achievedQty, 0);
      const rawPending = Object.values(sideQty).reduce((s, q) => s + q.dailyPendingQty, 0);
      const totalEntries = Object.values(sideQty).reduce((s, q) => s + q.entryCount, 0);

      const plannedQty = roundToPrecision(rawPlanned, prec);
      const achievedQty = roundToPrecision(rawAchieved, prec);
      const dailyPendingQty = roundToPrecision(rawPending, prec);
      const boqRemainingQty = roundToPrecision(Math.max(0, act.boqTargetQty - achievedQty), prec);
      const overExecutionQty = roundToPrecision(Math.max(0, achievedQty - act.boqTargetQty), prec);
      const boqProgressPct =
        act.boqTargetQty > 0 ? roundToPrecision((achievedQty / act.boqTargetQty) * 100, 2) : 0;
      const planAdherencePct =
        plannedQty > 0 ? roundToPrecision((achievedQty / plannedQty) * 100, 2) : null;

      let totalPlannedLinearM = 0;
      let totalExecutedLinearM = 0;
      if (isLinearApplicable) {
        for (const iv of Object.values(sideIvs)) {
          totalPlannedLinearM += mergeIntervalsTotalLengthM(iv.planned);
          totalExecutedLinearM += mergeIntervalsTotalLengthM(iv.executed);
        }
      }

      if (isApplicable) {
        unitAccum[act.unit].plannedQty += plannedQty;
        unitAccum[act.unit].achievedQty += achievedQty;
        unitAccum[act.unit].dailyPendingQty += dailyPendingQty;
        unitAccum[act.unit].entryCount += totalEntries;

        filteredPlannedValueInr += plannedQty * (act.unitRate || 0);
        filteredAchievedValueInr += achievedQty * (act.unitRate || 0);
      }

      const actDays = activityActiveDates.get(actId)?.size || 0;
      const paceQtyPerDay =
        actDays > 0 ? roundToPrecision(achievedQty / actDays, prec) : 0;
      const currentPacePctPerDay =
        actDays > 0 && act.boqTargetQty > 0
          ? roundToPrecision(boqProgressPct / actDays, 2)
          : 0;
      const plannedPacePctPerDay =
        actDays > 0 && act.boqTargetQty > 0
          ? roundToPrecision(((plannedQty / act.boqTargetQty) * 100) / actDays, 2)
          : 0;

      // Schedule-based fields remain null when project schedule is Not Configured
      let scheduleRequiredPacePctPerDay: number | null = null;
      let scheduleExpectedElapsedPct: number | null = null;
      let scheduleLagPct: number | null = null;
      if (schedule.isConfigured && schedule.totalDays && schedule.elapsedPercent !== null) {
        scheduleExpectedElapsedPct = schedule.elapsedPercent;
        const remPct = Math.max(0, 100 - boqProgressPct);
        const remDays = Math.max(1, schedule.daysRemaining ?? schedule.totalDays);
        scheduleRequiredPacePctPerDay = roundToPrecision(remPct / remDays, 2);
        scheduleLagPct = roundToPrecision(schedule.elapsedPercent - boqProgressPct, 2);
      }

      let forecastedFinishDate: string | null = null;
      if (paceQtyPerDay > 0 && boqRemainingQty > 0 && latestWorkDate) {
        const daysNeeded = Math.ceil(boqRemainingQty / paceQtyPerDay);
        forecastedFinishDate = addDaysToIsoDate(latestWorkDate, daysNeeded);
      }

      return {
        activityId: actId,
        boqSNo: act.boqSNo,
        code: act.code,
        shortName: act.shortName,
        activityType: act.activityType,
        unit: act.unit,
        unitRate: act.unitRate || 0,
        measurementFormula: act.measurementFormula,
        isLinearApplicable,
        boqTargetQty: act.boqTargetQty,
        plannedQty,
        achievedQty,
        dailyPendingQty,
        boqRemainingQty,
        overExecutionQty,
        boqProgressPct,
        planAdherencePct,
        entryCount: totalEntries,
        plannedLinearM: isLinearApplicable ? totalPlannedLinearM : null,
        executedLinearM: isLinearApplicable ? totalExecutedLinearM : null,
        lhs,
        rhs,
        activeDays: actDays,
        currentPaceQtyPerDay: paceQtyPerDay,
        currentPacePctPerDay,
        plannedPacePctPerDay,
        scheduleRequiredPacePctPerDay,
        scheduleExpectedElapsedPct,
        scheduleLagPct,
        forecastedFinishDate,
        chainageRecords: (activityRecordsMap.get(actId) || []).map((r) => ({
          ...r,
          plannedQty: roundToPrecision(r.plannedQty, prec),
          achievedQty: roundToPrecision(r.achievedQty, prec),
          pendingQty: roundToPrecision(r.pendingQty, prec),
        })),
        matchesFilter: isApplicable,
      };
    });

    totalBoqValueInr = roundToPrecision(totalBoqValueInr, 2);
    applicableBoqValueInr = roundToPrecision(applicableBoqValueInr, 2);
    filteredPlannedValueInr = roundToPrecision(filteredPlannedValueInr, 2);
    filteredAchievedValueInr = roundToPrecision(filteredAchievedValueInr, 2);

    const boqValueProgressPct =
      applicableBoqValueInr > 0
        ? roundToPrecision((filteredAchievedValueInr / applicableBoqValueInr) * 100, 2)
        : 0;
    const planAdherencePct =
      filteredPlannedValueInr > 0
        ? roundToPrecision((filteredAchievedValueInr / filteredPlannedValueInr) * 100, 2)
        : null;

    const unitSummaries = ALL_UNITS.map((u) => {
      const m = unitAccum[u];
      const prec = getPrecisionForUnit(u);
      const boqTargetQty = roundToPrecision(m.boqTargetQty, prec);
      const plannedQty = roundToPrecision(m.plannedQty, prec);
      const achievedQty = roundToPrecision(m.achievedQty, prec);
      const dailyPendingQty = roundToPrecision(m.dailyPendingQty, prec);
      const boqRemainingQty = roundToPrecision(Math.max(0, boqTargetQty - achievedQty), prec);
      const overExecutionQty = roundToPrecision(Math.max(0, achievedQty - boqTargetQty), prec);
      const boqProgressPct =
        boqTargetQty > 0 ? roundToPrecision((achievedQty / boqTargetQty) * 100, 2) : 0;

      return {
        unit: u,
        boqTargetQty,
        plannedQty,
        achievedQty,
        dailyPendingQty,
        boqRemainingQty,
        overExecutionQty,
        boqProgressPct,
        entryCount: m.entryCount,
      };
    });

    // Build chronological Daily Series with cumulative S-Curve tracking (per unit & per activity)
    const rawDailyByDate = new Map<
      string,
      {
        entryCount: number;
        plannedValueInr: number;
        achievedValueInr: number;
        units: Record<ActivityUnit, { plannedQty: number; achievedQty: number; balanceQty: number }>;
        byActivity: Record<string, { plannedQty: number; achievedQty: number; balanceQty: number }>;
      }
    >();

    for (const row of dailyActivityAggRows) {
      const workDate = String(row._id.workDate);
      const act = activityMap.get(String(row._id.activityId));
      if (!act) continue;
      const actId = act._id.toString();

      if (!rawDailyByDate.has(workDate)) {
        rawDailyByDate.set(workDate, {
          entryCount: 0,
          plannedValueInr: 0,
          achievedValueInr: 0,
          units: {
            Sqmt: { plannedQty: 0, achievedQty: 0, balanceQty: 0 },
            Cum: { plannedQty: 0, achievedQty: 0, balanceQty: 0 },
            MT: { plannedQty: 0, achievedQty: 0, balanceQty: 0 },
          },
          byActivity: {},
        });
      }

      const d = rawDailyByDate.get(workDate)!;
      const pQty = row.plannedQty || 0;
      const aQty = row.achievedQty || 0;
      const bQty = row.dailyPendingQty || 0;

      d.entryCount += row.entryCount || 0;
      d.plannedValueInr += pQty * (act.unitRate || 0);
      d.achievedValueInr += aQty * (act.unitRate || 0);
      d.units[act.unit].plannedQty += pQty;
      d.units[act.unit].achievedQty += aQty;
      d.units[act.unit].balanceQty += bQty;

      d.byActivity[actId] = {
        plannedQty: pQty,
        achievedQty: aQty,
        balanceQty: bQty,
      };
    }

    let cumPlannedValueInr = 0;
    let cumAchievedValueInr = 0;
    const cumByUnit: Record<ActivityUnit, { planned: number; achieved: number }> = {
      Sqmt: { planned: 0, achieved: 0 },
      Cum: { planned: 0, achieved: 0 },
      MT: { planned: 0, achieved: 0 },
    };
    const cumByAct = new Map<string, { planned: number; achieved: number }>();

    const unitBoqTargetsMap = {
      Sqmt: unitSummaries.find((u) => u.unit === 'Sqmt')?.boqTargetQty || 0,
      Cum: unitSummaries.find((u) => u.unit === 'Cum')?.boqTargetQty || 0,
      MT: unitSummaries.find((u) => u.unit === 'MT')?.boqTargetQty || 0,
    };

    const dailySeries = Array.from(rawDailyByDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([workDate, d]) => {
        cumPlannedValueInr += d.plannedValueInr;
        cumAchievedValueInr += d.achievedValueInr;

        for (const u of ALL_UNITS) {
          cumByUnit[u].planned += d.units[u].plannedQty;
          cumByUnit[u].achieved += d.units[u].achievedQty;
        }

        const byActivityOut: Record<
          string,
          {
            plannedQty: number;
            achievedQty: number;
            balanceQty: number;
            cumPlannedQty: number;
            cumAchievedQty: number;
            cumPlannedPct: number;
            cumAchievedPct: number;
          }
        > = {};

        for (const act of activities) {
          const actId = act._id.toString();
          const prec = getPrecisionForUnit(act.unit);
          const dayAct = d.byActivity[actId] || { plannedQty: 0, achievedQty: 0, balanceQty: 0 };
          const prevCum = cumByAct.get(actId) || { planned: 0, achieved: 0 };
          const nextCumP = prevCum.planned + dayAct.plannedQty;
          const nextCumA = prevCum.achieved + dayAct.achievedQty;
          cumByAct.set(actId, { planned: nextCumP, achieved: nextCumA });

          if (dayAct.plannedQty > 0 || dayAct.achievedQty > 0 || nextCumP > 0 || nextCumA > 0) {
            byActivityOut[actId] = {
              plannedQty: roundToPrecision(dayAct.plannedQty, prec),
              achievedQty: roundToPrecision(dayAct.achievedQty, prec),
              balanceQty: roundToPrecision(dayAct.balanceQty, prec),
              cumPlannedQty: roundToPrecision(nextCumP, prec),
              cumAchievedQty: roundToPrecision(nextCumA, prec),
              cumPlannedPct:
                act.boqTargetQty > 0
                  ? roundToPrecision((nextCumP / act.boqTargetQty) * 100, 2)
                  : 0,
              cumAchievedPct:
                act.boqTargetQty > 0
                  ? roundToPrecision((nextCumA / act.boqTargetQty) * 100, 2)
                  : 0,
            };
          }
        }

        const formatUnitSeries = (u: ActivityUnit) => {
          const prec = getPrecisionForUnit(u);
          const target = unitBoqTargetsMap[u];
          const cumP = roundToPrecision(cumByUnit[u].planned, prec);
          const cumA = roundToPrecision(cumByUnit[u].achieved, prec);
          return {
            plannedQty: roundToPrecision(d.units[u].plannedQty, prec),
            achievedQty: roundToPrecision(d.units[u].achievedQty, prec),
            balanceQty: roundToPrecision(d.units[u].balanceQty, prec),
            cumPlannedQty: cumP,
            cumAchievedQty: cumA,
            cumBoqPlannedPct: target > 0 ? roundToPrecision((cumP / target) * 100, 2) : 0,
            cumBoqAchievedPct: target > 0 ? roundToPrecision((cumA / target) * 100, 2) : 0,
          };
        };

        return {
          workDate,
          entryCount: d.entryCount,
          plannedValueInr: roundToPrecision(d.plannedValueInr, 2),
          achievedValueInr: roundToPrecision(d.achievedValueInr, 2),
          cumPlannedValueInr: roundToPrecision(cumPlannedValueInr, 2),
          cumAchievedValueInr: roundToPrecision(cumAchievedValueInr, 2),
          boqCumPlannedPct:
            applicableBoqValueInr > 0
              ? roundToPrecision((cumPlannedValueInr / applicableBoqValueInr) * 100, 2)
              : 0,
          boqCumAchievedPct:
            applicableBoqValueInr > 0
              ? roundToPrecision((cumAchievedValueInr / applicableBoqValueInr) * 100, 2)
              : 0,
          units: {
            Sqmt: formatUnitSeries('Sqmt'),
            Cum: formatUnitSeries('Cum'),
            MT: formatUnitSeries('MT'),
          },
          byActivity: byActivityOut,
        };
      });

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
        confirmedSides: project.confirmedSides,
        laneOptions: project.laneOptions,
        schedule,
      },
      overview: {
        totalActivities: activities.length,
        mainCount: activities.filter((a) => a.activityType === 'Main').length,
        miscCount: activities.filter((a) => a.activityType === 'Miscellaneous').length,
        totalBoqValueInr,
        applicableBoqValueInr,
        filteredPlannedValueInr,
        filteredAchievedValueInr,
        boqValueProgressPct,
        planAdherencePct,
        activeDaysCount,
        totalEntriesCount: linearEntriesRaw.length,
        plannedLinearDeduplicatedM: overallPlannedLinearM,
        executedLinearDeduplicatedM: overallExecutedLinearM,
        gpsSummary,
      },
      unitSummaries,
      activities: activityAnalytics,
      dailySeries,
      teamLeadsFilterOptions: activeTeamLeads.map((tl) => ({
        _id: tl._id.toString(),
        fullName: tl.fullName,
        username: tl.username,
        entryCount: tlCountMap.get(tl._id.toString()) || 0,
      })),
      appliedFilters: filters,
      generatedAt: new Date().toISOString(),
    };
  }
}
