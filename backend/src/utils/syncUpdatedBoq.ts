import {
  BFHL_BOQ_ACTIVITIES,
  BFHL_DPR_SCHEDULE_CONFIG,
  BFHL_LHS_WORK_INTERVALS,
  BFHL_PROJECT_CONFIG,
  BFHL_RHS_WORK_INTERVALS,
} from '../data/bfhlBoqSeed';
import { config } from '../config/env';
import {
  Activity,
  ActivityRate,
  DailyWorkEntry,
  Project,
  RateHistory,
  WorkBillingRecord,
} from '../models';
import { loadBfhlAlignmentPoints } from './chainageGpsVerifier';
import { ensureBfhlMasterData } from './seedBfhlMaster';

export interface SyncUpdatedBoqOptions {
  applySchedule?: boolean;
}

export interface BoqSyncVerificationReport {
  projectCode: string;
  projectsCount: number;
  activeActivitiesCount: number;
  deleted20dActiveCount: number;
  duplicateActivityCodes: string[];
  duplicateActivityBoqSNos: string[];
  intervalsTotalCount: number;
  rhsIntervalsCount: number;
  rhsTotalLengthM: number;
  lhsIntervalsCount: number;
  lhsTotalLengthM: number;
  combinedIntervalsLengthM: number;
  duplicateIntervalKeys: string[];
  unitTargetTotals: {
    Sqmt: number;
    Cum: number;
    MT: number;
  };
  boqBaseTotalBeforeGstInr: number;
  changedActivities: Array<{
    code: string;
    boqSNo: string;
    shortName: string;
    changedFields: string[];
  }>;
  billingRateMasterDifferences: Array<{
    boqSNo: string;
    shortName: string;
    unit: string;
    boqContractRateInr: number;
    billingRateMasterInr: number;
    differenceInr: number;
  }>;
}

/**
 * Idempotent one-time / repeatable master sync from UpdatedBOQ01..xlsx seed definitions.
 * Updates existing BFHL-NH12 project work intervals & BOQ contract metadata without
 * duplicating records or overwriting effective-dated Billing Rate Master / audit history.
 */
export async function syncUpdatedBoqMaster(
  options: SyncUpdatedBoqOptions = {}
): Promise<BoqSyncVerificationReport> {
  // Ensure base project, activities, and provisional checklist templates exist
  await ensureBfhlMasterData();

  const alignmentPoints = loadBfhlAlignmentPoints();
  const combinedIntervals = [...BFHL_RHS_WORK_INTERVALS, ...BFHL_LHS_WORK_INTERVALS];

  const projectSet: Record<string, any> = {
    name: BFHL_PROJECT_CONFIG.name,
    section: BFHL_PROJECT_CONFIG.section,
    state: BFHL_PROJECT_CONFIG.state,
    corridor: BFHL_PROJECT_CONFIG.corridor,
    workIntervals: combinedIntervals,
    gpsConfig: {
      alignmentAvailable: Array.isArray(alignmentPoints) && alignmentPoints.length > 0,
      maxDistanceM: config.gpsMaxDistanceM,
      maxAccuracyM: config.gpsMaxAccuracyM,
    },
  };

  if (options.applySchedule) {
    projectSet.schedule = {
      startDate: BFHL_DPR_SCHEDULE_CONFIG.startDate,
      targetCompletionDate: BFHL_DPR_SCHEDULE_CONFIG.targetCompletionDate,
      sourceNote: BFHL_DPR_SCHEDULE_CONFIG.sourceNote,
    };
  }

  // Update existing BFHL-NH12 project configuration & work intervals in place
  const updatedProject = await Project.findOneAndUpdate(
    { projectCode: BFHL_PROJECT_CONFIG.projectCode },
    {
      $set: projectSet,
    },
    { upsert: true, new: true }
  );

  if (!updatedProject) {
    throw new Error('Failed to synchronize BFHL-NH12 project master.');
  }

  // Explicitly ensure deleted Item 20d is never active
  await Activity.updateMany(
    { boqSNo: { $in: ['20d', '20D', 'd'] } },
    { $set: { isActive: false } }
  );

  const changedActivities: BoqSyncVerificationReport['changedActivities'] = [];

  for (const act of BFHL_BOQ_ACTIVITIES) {
    const existing = await Activity.findOne({ code: act.code }).lean();
    const changedFields: string[] = [];

    if (existing) {
      if (existing.boqRow !== act.boqRow) changedFields.push('boqRow');
      if (existing.boqSNo !== act.boqSNo) changedFields.push('boqSNo');
      if (existing.shortName !== act.shortName) changedFields.push('shortName');
      if (existing.rawExcelShortName !== act.rawExcelShortName) changedFields.push('rawExcelShortName');
      if (existing.activityType !== act.activityType) changedFields.push('activityType');
      if (existing.rawExcelActivityType !== act.rawExcelActivityType) changedFields.push('rawExcelActivityType');
      if ((existing.boqParentDescription || '') !== (act.boqParentDescription || '')) {
        changedFields.push('boqParentDescription');
      }
      if (existing.boqDescription !== act.boqDescription) changedFields.push('boqDescription');
      if (existing.unit !== act.unit) changedFields.push('unit');
      if (Number(existing.boqTargetQty) !== Number(act.boqTargetQty)) changedFields.push('boqTargetQty');
      if (Number(existing.unitRate) !== Number(act.unitRate)) changedFields.push('unitRate');
      if (existing.displayOrder !== act.displayOrder) changedFields.push('displayOrder');
      if (!existing.isActive) changedFields.push('isActive');
    } else {
      changedFields.push('INSERTED');
    }

    const savedActivity = await Activity.findOneAndUpdate(
      { code: act.code },
      {
        $set: {
          boqRow: act.boqRow,
          boqSNo: act.boqSNo,
          shortName: act.shortName,
          rawExcelShortName: act.rawExcelShortName,
          activityType: act.activityType,
          rawExcelActivityType: act.rawExcelActivityType,
          boqParentDescription: act.boqParentDescription || '',
          boqDescription: act.boqDescription,
          unit: act.unit,
          boqTargetQty: act.boqTargetQty,
          unitRate: act.unitRate,
          displayOrder: act.displayOrder,
          isActive: true,
        },
        $setOnInsert: {
          code: act.code,
          measurementFormula: act.measurementFormula,
          measurementRuleStatus: act.measurementRuleStatus,
          measurementRuleNote: act.measurementRuleNote,
          requiresWidth: act.requiresWidth,
          requiresDepth: act.requiresDepth,
          requiresDirectQty: act.requiresDirectQty,
          hintWidthM: act.hintWidthM ?? null,
          hintDepthM: act.hintDepthM ?? null,
          allowedDepthsMm: [],
          checklistTemplateKey: act.checklistTemplateKey ?? null,
          checklistConfirmationStatus: act.checklistConfirmationStatus,
          evidenceCategories: act.evidenceCategories,
          photoRequired: true,
        },
      },
      { upsert: true, new: true }
    );

    // Cascade denormalized BOQ S.No, short name, category & description safely without touching historical rates or amounts
    if (
      savedActivity &&
      (changedFields.includes('boqSNo') ||
        changedFields.includes('shortName') ||
        changedFields.includes('activityType') ||
        changedFields.includes('boqDescription'))
    ) {
      await Promise.all([
        ActivityRate.updateMany(
          { activityId: savedActivity._id },
          { $set: { boqSNo: act.boqSNo, activityShortName: act.shortName } }
        ),
        RateHistory.updateMany(
          { activityId: savedActivity._id },
          { $set: { boqSNo: act.boqSNo, activityShortName: act.shortName } }
        ),
        DailyWorkEntry.updateMany(
          { activityId: savedActivity._id },
          {
            $set: {
              boqSNo: act.boqSNo,
              activityShortName: act.shortName,
              activityType: act.activityType,
              boqDescription: act.boqDescription,
            },
          }
        ),
        WorkBillingRecord.updateMany(
          { activityId: savedActivity._id },
          { $set: { boqSNo: act.boqSNo, activityShortName: act.shortName } }
        ),
      ]);
    }

    if (changedFields.length > 0) {
      changedActivities.push({
        code: act.code,
        boqSNo: act.boqSNo,
        shortName: act.shortName,
        changedFields,
      });
    }
  }

  return verifyBfhlBoqMasterIntegrity(changedActivities);
}

export async function verifyBfhlBoqMasterIntegrity(
  changedActivities: BoqSyncVerificationReport['changedActivities'] = []
): Promise<BoqSyncVerificationReport> {
  const [projects, activeActivities, deleted20dActiveCount, activeRates] = await Promise.all([
    Project.find({ projectCode: BFHL_PROJECT_CONFIG.projectCode }).lean(),
    Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
    Activity.countDocuments({ boqSNo: { $in: ['20d', '20D', 'd'] }, isActive: true }),
    ActivityRate.find({ rateStatus: 'ACTIVE' }).lean(),
  ]);

  const seenCodes = new Set<string>();
  const duplicateActivityCodes: string[] = [];
  const seenSNos = new Set<string>();
  const duplicateActivityBoqSNos: string[] = [];

  for (const a of activeActivities) {
    if (seenCodes.has(a.code)) duplicateActivityCodes.push(a.code);
    seenCodes.add(a.code);
    if (seenSNos.has(a.boqSNo)) duplicateActivityBoqSNos.push(a.boqSNo);
    seenSNos.add(a.boqSNo);
  }

  const project = projects[0];
  const intervals = project?.workIntervals || [];
  const rhs = intervals.filter((i: any) => i.side === 'RHS');
  const lhs = intervals.filter((i: any) => i.side === 'LHS');

  const seenIntervals = new Set<string>();
  const duplicateIntervalKeys: string[] = [];
  for (const iv of intervals) {
    const k = `${iv.side}:${iv.slNo}:${iv.fromChainageM}:${iv.toChainageM}`;
    if (seenIntervals.has(k)) duplicateIntervalKeys.push(k);
    seenIntervals.add(k);
  }

  const round2 = (n: number) => Number(n.toFixed(2));
  const unitTargetTotals = {
    Sqmt: round2(activeActivities.filter((a) => a.unit === 'Sqmt').reduce((s, a) => s + Number(a.boqTargetQty), 0)),
    Cum: round2(activeActivities.filter((a) => a.unit === 'Cum').reduce((s, a) => s + Number(a.boqTargetQty), 0)),
    MT: round2(activeActivities.filter((a) => a.unit === 'MT').reduce((s, a) => s + Number(a.boqTargetQty), 0)),
  };

  const boqBaseTotalBeforeGstInr = round2(
    activeActivities.reduce((s, a) => s + Number(a.boqTargetQty) * Number(a.unitRate), 0)
  );

  const activeRateByActivity = new Map(activeRates.map((r) => [String(r.activityId), Number(r.rateInr)]));
  const billingRateMasterDifferences: BoqSyncVerificationReport['billingRateMasterDifferences'] = [];
  for (const a of activeActivities) {
    const aid = String(a._id);
    if (activeRateByActivity.has(aid)) {
      const masterRate = activeRateByActivity.get(aid)!;
      if (masterRate !== Number(a.unitRate)) {
        billingRateMasterDifferences.push({
          boqSNo: a.boqSNo,
          shortName: a.shortName,
          unit: a.unit,
          boqContractRateInr: Number(a.unitRate),
          billingRateMasterInr: masterRate,
          differenceInr: round2(masterRate - Number(a.unitRate)),
        });
      }
    }
  }

  const rhsTotalLengthM = rhs.reduce((s: number, i: any) => s + Number(i.lengthM), 0);
  const lhsTotalLengthM = lhs.reduce((s: number, i: any) => s + Number(i.lengthM), 0);

  return {
    projectCode: project?.projectCode || '',
    projectsCount: projects.length,
    activeActivitiesCount: activeActivities.length,
    deleted20dActiveCount,
    duplicateActivityCodes,
    duplicateActivityBoqSNos,
    intervalsTotalCount: intervals.length,
    rhsIntervalsCount: rhs.length,
    rhsTotalLengthM,
    lhsIntervalsCount: lhs.length,
    lhsTotalLengthM,
    combinedIntervalsLengthM: rhsTotalLengthM + lhsTotalLengthM,
    duplicateIntervalKeys,
    unitTargetTotals,
    boqBaseTotalBeforeGstInr,
    changedActivities,
    billingRateMasterDifferences,
  };
}
