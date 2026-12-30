import mongoose, { ClientSession } from 'mongoose';
import {
  Activity,
  ActivityRate,
  BillingAuditLog,
  BillingStatement,
  DailyWorkEntry,
  IEResponseHistory,
  IESubmission,
  IESubmissionDocument,
  Project,
  QualityInspectionChecklist,
  RateHistory,
  User,
  WorkBillingRecord,
  WorkEntryAuditLog,
  WorkPhoto,
} from '../models';
import { ActivityUnit } from '../data/bfhlBoqSeed';
import { AuthUserPayload } from '../middleware/auth.middleware';
import { KeyedMutex } from '../utils/mutex';
import { loadApprovedBoqRatesFromWorkbooks } from '../utils/boqRateExtractor';
import { getPrecisionForUnit, roundToPrecision } from '../utils/quantityCalculator';
import { parseSmartChainageSearch } from './chainageDpr.service';
import { IESubmissionService } from './ieSubmission.service';
import { getIndiaBusinessDateStr, WorkEntryService } from './workEntry.service';

const ALL_UNITS: ActivityUnit[] = ['Sqmt', 'Cum', 'MT'];

function roundCurrency(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isReplicaSetConnected(): boolean {
  try {
    const client = mongoose.connection.getClient() as any;
    const topoType = client?.topology?.description?.type;
    return topoType === 'ReplicaSetWithPrimary' || topoType === 'ReplicaSetNoPrimary' || topoType === 'Sharded';
  } catch {
    return false;
  }
}

async function runWithOptionalTransaction<T>(
  work: (session: ClientSession | null) => Promise<T>
): Promise<T> {
  if (!isReplicaSetConnected()) {
    return work(null);
  }
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export class BillingService {
  /**
   * Resolves the rate version effective on a given YYYY-MM-DD workDate from Rate Master,
   * matched strictly by projectId, activityId, exact boqSNo, and unit.
   * Respects effectiveFromDate (<= workDate); falls back to the item's ACTIVE rate
   * for pre-effective historical submissions instead of ₹0 or stale v1 rates.
   * Never uses BOQ baseline rates or another BOQ item's rate.
   */
  public static async resolveRateForDate(
    activityId: mongoose.Types.ObjectId | string,
    unit: ActivityUnit,
    workDate: string,
    projectId?: mongoose.Types.ObjectId | string,
    boqSNo?: string
  ) {
    const query: Record<string, any> = {
      activityId: new mongoose.Types.ObjectId(String(activityId)),
      unit,
    };
    if (projectId) query.projectId = new mongoose.Types.ObjectId(String(projectId));
    if (boqSNo) query.boqSNo = boqSNo;

    const effectiveOnDate = await ActivityRate.findOne({
      ...query,
      effectiveFromDate: { $lte: workDate },
    })
      .sort({ effectiveFromDate: -1, versionNumber: -1 })
      .lean();

    if (effectiveOnDate) return effectiveOnDate;

    const activeFallback = await ActivityRate.findOne({
      ...query,
      rateStatus: 'ACTIVE',
    })
      .sort({ versionNumber: -1 })
      .lean();
    if (activeFallback) return activeFallback;

    return ActivityRate.findOne(query)
      .sort({ effectiveFromDate: 1, versionNumber: 1 })
      .lean();
  }

  /**
   * Automatically computes and saves/updates the billing snapshot when a Team Lead
   * submits Evening Actual Work or edits/corrects an actual work entry, or when Admin
   * updates Rate Master for unbilled/draft records.
   * - Uses actualAchievedQty ONLY (never plannedQty).
   * - Leaves Morning Planned Work (BEFORE stage) unbilled.
   * - Protects FINALIZED billing statements by never rewriting finalized rates/amounts.
   */
  public static async syncWorkEntryBilling(
    entry: any,
    actor: Pick<AuthUserPayload, 'id' | 'fullName' | 'role'>,
    options?: { isEdit?: boolean; forceRateRefresh?: boolean; reason?: string }
  ) {
    if (!entry || !entry._id) return null;
    const workEntryId = String(entry._id);

    return KeyedMutex.runExclusive(`billing:entry:${workEntryId}`, async () => {
      const activity = await Activity.findById(entry.activityId).lean();
      if (!activity) return null;

      const existing = await WorkBillingRecord.findOne({ workEntryId: entry._id }).exec();

      if (entry.isDeleted) {
        return this.handleWorkEntryArchivedInternal(entry, existing, actor, options?.reason || 'Entry archived');
      }

      const isActualStage =
        entry.entryStage === 'COMPLETED' ||
        entry.actualSubmittedAt !== null ||
        entry.status === 'COMPLETED' ||
        entry.status === 'PARTIALLY_COMPLETED';

      if (!isActualStage) {
        // Morning Planned work alone MUST NOT generate a billable amount.
        return null;
      }

      const unit = activity.unit as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      const billableQty = roundToPrecision(
        Math.max(0, Number(entry.actualAchievedQty || 0)),
        prec
      );

      // Historical snapshot protection for FINALIZED records; UNBILLED & DRAFT refresh cleanly to Rate Master
      let rateDoc: any = null;
      if (existing && existing.billingStatus === 'FINALIZED' && existing.appliedRateVersionId) {
        rateDoc = await ActivityRate.findById(existing.appliedRateVersionId).lean();
      } else {
        rateDoc = await this.resolveRateForDate(
          activity._id,
          unit,
          entry.workDate,
          entry.projectId,
          activity.boqSNo
        );
      }

      const rateStatusAtCalc: 'CONFIGURED' | 'RATE_NOT_CONFIGURED' =
        rateDoc && rateDoc.unit === unit ? 'CONFIGURED' : 'RATE_NOT_CONFIGURED';
      const appliedRateInr = rateStatusAtCalc === 'CONFIGURED' ? Number(rateDoc.rateInr) : null;
      const calculatedAmountInr =
        billableQty > 0 && appliedRateInr !== null
          ? roundCurrency(billableQty * appliedRateInr)
          : 0;

      // Case 1: Entry is already inside a FINALIZED statement -> freeze finalized bill & log adjustment
      if (existing && existing.billingStatus === 'FINALIZED') {
        const finQty = Number(existing.finalizedQty ?? 0);
        const finAmt = Number(existing.finalizedAmountInr ?? 0);
        const adjQty = roundToPrecision(billableQty - finQty, prec);
        const adjAmt = roundCurrency(calculatedAmountInr - finAmt);
        const hasAdj = Math.abs(adjQty) > 0.0001 || Math.abs(adjAmt) > 0.001;

        const prevSnap = {
          billableQty: existing.billableQty,
          calculatedAmountInr: existing.calculatedAmountInr,
          pendingAdjustmentQty: existing.pendingAdjustmentQty,
          pendingAdjustmentAmountInr: existing.pendingAdjustmentAmountInr,
        };

        existing.workDate = entry.workDate;
        existing.side = entry.side;
        existing.lane = entry.lane;
        existing.fromChainageM = Number(entry.fromChainageM || 0);
        existing.toChainageM = Number(entry.toChainageM || 0);
        existing.billableQty = billableQty;
        existing.appliedRateVersionId = rateDoc ? rateDoc._id : existing.appliedRateVersionId;
        existing.appliedRateInr = appliedRateInr;
        existing.rateEffectiveFromDate = rateDoc?.effectiveFromDate || existing.rateEffectiveFromDate;
        existing.rateStatusAtCalc = rateStatusAtCalc;
        existing.calculatedAmountInr = calculatedAmountInr;
        existing.hasAdjustment = hasAdj;
        existing.pendingAdjustmentQty = adjQty;
        existing.pendingAdjustmentAmountInr = adjAmt;
        existing.lastSyncedAt = new Date();
        await existing.save();

        if (hasAdj) {
          await BillingAuditLog.create({
            projectId: entry.projectId,
            entityType: 'WORK_BILLING',
            entityId: existing._id,
            workEntryId: entry._id,
            billingStatementId: existing.billingStatementId,
            action: 'POST_FINALIZATION_ADJUSTMENT',
            summary: `Actual entry edited after bill ${existing.billReferenceNo} finalization: ΔQty ${adjQty} ${unit}, ΔAmt ₹${adjAmt}`,
            previousValues: prevSnap,
            newValues: {
              billableQty,
              appliedRateInr,
              calculatedAmountInr,
              pendingAdjustmentQty: adjQty,
              pendingAdjustmentAmountInr: adjAmt,
            },
            reason: options?.reason || 'Work entry modified post-finalization',
            performedById: new mongoose.Types.ObjectId(actor.id),
            performedByName: actor.fullName,
            performedByRole: actor.role,
          });
        }
        return existing;
      }

      // Case 2: Unbilled / Draft / New calculation
      const prevValues = existing
        ? {
            billableQty: existing.billableQty,
            appliedRateInr: existing.appliedRateInr,
            calculatedAmountInr: existing.calculatedAmountInr,
            rateStatusAtCalc: existing.rateStatusAtCalc,
          }
        : {};

      const record = await WorkBillingRecord.findOneAndUpdate(
        { workEntryId: entry._id },
        {
          $set: {
            projectId: entry.projectId,
            activityId: activity._id,
            boqSNo: activity.boqSNo,
            activityShortName: activity.shortName,
            unit,
            teamLeadId: entry.teamLeadId,
            workDate: entry.workDate,
            side: entry.side,
            lane: entry.lane,
            fromChainageM: Number(entry.fromChainageM || 0),
            toChainageM: Number(entry.toChainageM || 0),
            billableQty,
            appliedRateVersionId: rateDoc ? rateDoc._id : null,
            appliedRateInr,
            appliedUnit: unit,
            rateEffectiveFromDate: rateDoc?.effectiveFromDate || null,
            rateStatusAtCalc,
            calculatedAmountInr,
            calculatedAt: new Date(),
            isVoided: false,
            lastSyncedAt: new Date(),
          },
          $setOnInsert: {
            workEntryId: entry._id,
            billingStatus: 'UNBILLED',
            billingStatementId: null,
            billReferenceNo: null,
            finalizedQty: null,
            finalizedRateInr: null,
            finalizedAmountInr: null,
            hasAdjustment: false,
            pendingAdjustmentQty: 0,
            pendingAdjustmentAmountInr: 0,
          },
        },
        { upsert: true, new: true }
      ).exec();

      // If entry is in a DRAFT statement, keep draft statement totals synced cleanly + record audit log on rate/amount change
      if (record.billingStatus === 'DRAFT' && record.billingStatementId) {
        await this.refreshDraftStatementTotals(record.billingStatementId);
        const rateOrAmtChanged =
          !existing ||
          existing.appliedRateInr !== appliedRateInr ||
          existing.calculatedAmountInr !== calculatedAmountInr;
        if (rateOrAmtChanged) {
          await BillingAuditLog.create({
            projectId: entry.projectId,
            entityType: 'BILLING_STATEMENT',
            entityId: record.billingStatementId,
            workEntryId: entry._id,
            billingStatementId: record.billingStatementId,
            action: 'DRAFT_STATEMENT_RATE_RECALCULATED',
            summary: `Draft statement recalculated for BOQ ${activity.boqSNo} (${activity.shortName}): Rate ${existing?.appliedRateInr ?? 'None'} -> ₹${appliedRateInr ?? 'None'}, Amt ₹${existing?.calculatedAmountInr ?? 0} -> ₹${calculatedAmountInr}`,
            previousValues: prevValues,
            newValues: {
              billableQty,
              appliedRateInr,
              calculatedAmountInr,
              rateStatusAtCalc,
            },
            reason: options?.reason || 'Draft statement recalculated after Rate Master update',
            performedById: new mongoose.Types.ObjectId(actor.id),
            performedByName: actor.fullName,
            performedByRole: actor.role,
          });
        }
      }

      const qtyOrAmtChanged =
        !existing ||
        existing.billableQty !== billableQty ||
        existing.calculatedAmountInr !== calculatedAmountInr ||
        existing.appliedRateInr !== appliedRateInr;

      if (qtyOrAmtChanged) {
        await BillingAuditLog.create({
          projectId: entry.projectId,
          entityType: 'WORK_BILLING',
          entityId: record._id,
          workEntryId: entry._id,
          billingStatementId: record.billingStatementId,
          action: existing
            ? options?.isEdit
              ? 'RECALCULATED_ON_ENTRY_EDIT'
              : 'BILLING_RATE_RESOLVED'
            : 'AUTO_CALCULATED_FROM_ACTUAL',
          summary: `${activity.shortName} (${billableQty} ${unit} × ${
            appliedRateInr !== null ? `₹${appliedRateInr}` : 'Rate Not Configured'
          } = ₹${calculatedAmountInr})`,
          previousValues: prevValues,
          newValues: {
            billableQty,
            appliedRateInr,
            calculatedAmountInr,
            rateStatusAtCalc,
          },
          reason:
            options?.reason ||
            (existing
              ? 'Recalculated billing value from updated work submission'
              : 'Automatic valuation on Team Lead actual work submission'),
          performedById: new mongoose.Types.ObjectId(actor.id),
          performedByName: actor.fullName,
          performedByRole: actor.role,
        });
      }

      return record;
    });
  }

  private static async handleWorkEntryArchivedInternal(
    entry: any,
    existing: any,
    actor: Pick<AuthUserPayload, 'id' | 'fullName' | 'role'>,
    reason: string
  ) {
    if (!existing) return null;

    if (existing.billingStatus === 'FINALIZED') {
      const finQty = Number(existing.finalizedQty ?? 0);
      const finAmt = Number(existing.finalizedAmountInr ?? 0);
      existing.hasAdjustment = true;
      existing.pendingAdjustmentQty = -finQty;
      existing.pendingAdjustmentAmountInr = -finAmt;
      existing.lastSyncedAt = new Date();
      await existing.save();

      await BillingAuditLog.create({
        projectId: entry.projectId,
        entityType: 'WORK_BILLING',
        entityId: existing._id,
        workEntryId: entry._id,
        billingStatementId: existing.billingStatementId,
        action: 'FINALIZED_ENTRY_ARCHIVED_ADJUSTMENT',
        summary: `Source entry archived after bill ${existing.billReferenceNo} finalization; recorded reversal adjustment ₹${-finAmt}`,
        previousValues: { isVoided: false, finalizedAmountInr: finAmt },
        newValues: { hasAdjustment: true, pendingAdjustmentAmountInr: -finAmt },
        reason,
        performedById: new mongoose.Types.ObjectId(actor.id),
        performedByName: actor.fullName,
        performedByRole: actor.role,
      });
      return existing;
    }

    const wasDraftStmtId = existing.billingStatementId;
    existing.isVoided = true;
    existing.billingStatus = 'UNBILLED';
    existing.billingStatementId = null;
    existing.billReferenceNo = null;
    existing.calculatedAmountInr = 0;
    existing.lastSyncedAt = new Date();
    await existing.save();

    if (wasDraftStmtId) {
      await this.refreshDraftStatementTotals(wasDraftStmtId);
    }

    await BillingAuditLog.create({
      projectId: entry.projectId,
      entityType: 'WORK_BILLING',
      entityId: existing._id,
      workEntryId: entry._id,
      action: 'BILLING_VOIDED_ENTRY_ARCHIVED',
      summary: `Excluded archived DailyWorkEntry (${entry.activityShortName}) from billing`,
      previousValues: { isVoided: false },
      newValues: { isVoided: true, calculatedAmountInr: 0 },
      reason,
      performedById: new mongoose.Types.ObjectId(actor.id),
      performedByName: actor.fullName,
      performedByRole: actor.role,
    });
    return existing;
  }

  public static async handleWorkEntryArchived(
    entry: any,
    actor: Pick<AuthUserPayload, 'id' | 'fullName' | 'role'>,
    reason: string
  ) {
    return KeyedMutex.runExclusive(`billing:entry:${String(entry._id)}`, async () => {
      const existing = await WorkBillingRecord.findOne({ workEntryId: entry._id }).exec();
      return this.handleWorkEntryArchivedInternal(entry, existing, actor, reason);
    });
  }

  /**
   * Immediately recalculates all non-finalized (UNBILLED & DRAFT) WorkBillingRecords
   * for a specific project + BOQ activity when its Rate Master changes.
   * Never alters historical FINALIZED billing statements.
   */
  public static async recalculateActivityBillingRecords(
    projectId: mongoose.Types.ObjectId | string,
    activityId: mongoose.Types.ObjectId | string,
    actor: Pick<AuthUserPayload, 'id' | 'fullName' | 'role'>,
    reason?: string
  ) {
    const entries = await DailyWorkEntry.find({
      projectId: new mongoose.Types.ObjectId(String(projectId)),
      activityId: new mongoose.Types.ObjectId(String(activityId)),
      isDeleted: { $ne: true },
      $or: [
        { entryStage: 'COMPLETED' },
        { status: { $in: ['PARTIALLY_COMPLETED', 'COMPLETED'] } },
      ],
    }).lean();

    if (entries.length === 0) return { recalculatedCount: 0 };

    const existingRecs = await WorkBillingRecord.find({
      workEntryId: { $in: entries.map((e) => e._id) },
    })
      .select('workEntryId billingStatus')
      .lean();
    const recMap = new Map(existingRecs.map((r) => [String(r.workEntryId), r]));

    let recalculatedCount = 0;
    for (const e of entries) {
      const rec = recMap.get(String(e._id));
      if (rec && rec.billingStatus === 'FINALIZED') {
        continue;
      }
      await this.syncWorkEntryBilling(e, actor, {
        forceRateRefresh: true,
        isEdit: false,
        reason: reason || 'Recalculated from Rate Master update',
      });
      recalculatedCount += 1;
    }

    return { recalculatedCount };
  }

  /**
   * Idempotently ensures every actual non-deleted DailyWorkEntry has a WorkBillingRecord
   * and synchronizes UNBILLED & DRAFT records whenever Rate Master changes,
   * without touching locked FINALIZED snapshots.
   */
  public static async reconcilePendingActualEntries(actor: AuthUserPayload) {
    const project = await WorkEntryService.resolveProject();
    const [completedEntries, activities, allProjectRates] = await Promise.all([
      DailyWorkEntry.find({
        projectId: project._id,
        isDeleted: { $ne: true },
        $or: [
          { entryStage: 'COMPLETED' },
          { status: { $in: ['PARTIALLY_COMPLETED', 'COMPLETED'] } },
        ],
      }).lean(),
      Activity.find({ isActive: true }).lean(),
      ActivityRate.find({ projectId: project._id })
        .sort({ effectiveFromDate: -1, versionNumber: -1 })
        .lean(),
    ]);

    if (completedEntries.length === 0) return;

    const actMap = new Map(activities.map((a) => [String(a._id), a]));
    const ratesByActAndSNo = new Map<string, any[]>();
    for (const r of allProjectRates) {
      const k = `${String(r.activityId)}|${String(r.boqSNo)}|${String(r.unit)}`;
      if (!ratesByActAndSNo.has(k)) ratesByActAndSNo.set(k, []);
      ratesByActAndSNo.get(k)!.push(r);
    }

    const resolveInMem = (act: any, workDate: string) => {
      const k = `${String(act._id)}|${String(act.boqSNo)}|${String(act.unit)}`;
      const list = ratesByActAndSNo.get(k) || [];
      if (list.length === 0) return null;
      const onDate = list.find((r) => r.effectiveFromDate <= workDate);
      if (onDate) return onDate;
      return list.find((r) => r.rateStatus === 'ACTIVE') || list[list.length - 1];
    };

    const existingRecs = await WorkBillingRecord.find({
      workEntryId: { $in: completedEntries.map((e) => e._id) },
    })
      .select('workEntryId rateStatusAtCalc appliedRateVersionId appliedRateInr billingStatus isVoided')
      .lean();
    const recByEntry = new Map(existingRecs.map((r) => [String(r.workEntryId), r]));

    for (const entry of completedEntries) {
      const rec = recByEntry.get(String(entry._id));
      if (rec && rec.billingStatus === 'FINALIZED' && !rec.isVoided) {
        continue;
      }
      const act = actMap.get(String(entry.activityId));
      const resolved = act ? resolveInMem(act, entry.workDate) : null;
      const resolvedId = resolved ? String(resolved._id) : null;
      const currentVerId = rec?.appliedRateVersionId ? String(rec.appliedRateVersionId) : null;
      const needsRateSync =
        !rec ||
        rec.isVoided ||
        rec.rateStatusAtCalc === 'RATE_NOT_CONFIGURED' ||
        currentVerId !== resolvedId ||
        Number(rec.appliedRateInr ?? null) !== Number(resolved?.rateInr ?? null);

      if (needsRateSync) {
        await this.syncWorkEntryBilling(entry, actor, {
          forceRateRefresh: true,
          isEdit: false,
          reason: 'Synchronized applicable Rate Master rate',
        });
      }
    }
  }

  // ===========================================================================
  // PHASE 2: RATE MASTER & RATE HISTORY
  // ===========================================================================

  public static async getRateMaster() {
    const project = await WorkEntryService.resolveProject();
    const [activities, allRates, historyActivityIds] = await Promise.all([
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      ActivityRate.find({ projectId: project._id }).sort({ versionNumber: -1 }).lean(),
      RateHistory.distinct('activityId', { projectId: project._id }).exec(),
    ]);

    const historySet = new Set(historyActivityIds.map((id) => String(id)));
    const ratesByActivityKey = new Map<string, any[]>();
    for (const r of allRates) {
      const k = `${String(r.activityId)}|${String(r.boqSNo)}`;
      const list = ratesByActivityKey.get(k) || [];
      list.push(r);
      ratesByActivityKey.set(k, list);
    }

    const items = activities.map((act) => {
      const versions =
        ratesByActivityKey.get(`${String(act._id)}|${String(act.boqSNo)}`) || [];
      const activeRate = versions.find((v) => v.rateStatus === 'ACTIVE') || null;
      const previousRate =
        versions.find((v) => !activeRate || String(v._id) !== String(activeRate._id)) || null;
      const hasRateHistory = versions.length > 0 || historySet.has(String(act._id));
      const boqContractRateInr =
        typeof act.unitRate === 'number' && act.unitRate > 0 ? Number(act.unitRate) : null;
      const boqRateDiffInr =
        activeRate && boqContractRateInr !== null
          ? roundCurrency(Number(activeRate.rateInr) - boqContractRateInr)
          : null;

      return {
        activityId: String(act._id),
        boqSNo: act.boqSNo,
        code: act.code,
        shortName: act.shortName,
        boqDescription: act.boqDescription,
        activityType: act.activityType,
        unit: act.unit as ActivityUnit,
        boqTargetQty: act.boqTargetQty,
        boqContractRateInr,
        boqRateDiffInr,
        isRateConfigured: Boolean(activeRate),
        hasRateHistory,
        rateStatusLabel: activeRate ? 'ACTIVE' : 'Rate Not Configured',
        activeRate: activeRate
          ? {
              _id: String(activeRate._id),
              rateInr: activeRate.rateInr,
              rateUnit: activeRate.unit,
              effectiveFromDate: activeRate.effectiveFromDate,
              versionNumber: activeRate.versionNumber,
              rateStatus: activeRate.rateStatus,
              changeReason: activeRate.changeReason,
              updatedByName: activeRate.updatedByName,
              updatedAt: activeRate.updatedAt,
            }
          : null,
        previousRate: previousRate
          ? {
              _id: String(previousRate._id),
              rateInr: previousRate.rateInr,
              effectiveFromDate: previousRate.effectiveFromDate,
              versionNumber: previousRate.versionNumber,
              supersededAt: previousRate.supersededAt,
            }
          : null,
        versionsCount: versions.length,
      };
    });

    const configuredCount = items.filter((i) => i.isRateConfigured).length;
    const manualOverrideCount = items.filter(
      (i) => i.isRateConfigured && i.boqRateDiffInr !== null && i.boqRateDiffInr !== 0
    ).length;
    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
      },
      summary: {
        totalActivities: items.length,
        configuredCount,
        unconfiguredCount: items.length - configuredCount,
        manualOverrideCount,
      },
      items,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Preview BOQ Rate Master synchronization using approved rates from UpdatedBOQ01.xlsx & DPR BOQ Master.
   * Never guesses unavailable rates and never overwrites manual rates without explicit Admin confirmation.
   */
  public static async previewBoqRateSync() {
    const [project, activities, activeRates, historyActivityIds] = await Promise.all([
      WorkEntryService.resolveProject(),
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      ActivityRate.find({ rateStatus: 'ACTIVE' }).lean(),
      RateHistory.distinct('activityId').exec(),
    ]);

    const workbookData = loadApprovedBoqRatesFromWorkbooks();
    const activeRateByAct = new Map(activeRates.map((r) => [String(r.activityId), r]));
    const historySet = new Set(historyActivityIds.map((id) => String(id)));
    const defaultEffectiveDate = project.schedule?.startDate || '2026-11-16';

    const items = activities.map((act) => {
      const aid = String(act._id);
      const normSNo = String(act.boqSNo || '').trim().toUpperCase();
      const wbEntry = workbookData.bySNo.get(normSNo);
      const actRate = activeRateByAct.get(aid) || null;
      const hasPreviousHistory = historySet.has(aid) || Boolean(actRate);

      let sourceRateInr: number | null = wbEntry?.rateInr ?? null;
      let sourceOrigin = wbEntry ? wbEntry.sourceSheet : 'Database BOQ Seed';
      if (sourceRateInr === null && typeof act.unitRate === 'number' && act.unitRate > 0) {
        sourceRateInr = Number(act.unitRate);
      }

      const unitMatches = !wbEntry?.unit || wbEntry.unit === act.unit;

      let syncStatus:
        | 'MATCHES_BOQ'
        | 'MISSING_IN_RATE_MASTER'
        | 'MANUAL_OVERRIDE_DIFF'
        | 'SOURCE_RATE_UNAVAILABLE';

      if (sourceRateInr === null || !unitMatches) {
        syncStatus = 'SOURCE_RATE_UNAVAILABLE';
      } else if (!actRate) {
        syncStatus = 'MISSING_IN_RATE_MASTER';
      } else if (Number(actRate.rateInr) === Number(sourceRateInr)) {
        syncStatus = 'MATCHES_BOQ';
      } else {
        syncStatus = 'MANUAL_OVERRIDE_DIFF';
      }

      return {
        activityId: aid,
        boqSNo: act.boqSNo,
        shortName: act.shortName,
        activityType: act.activityType,
        unit: act.unit as ActivityUnit,
        boqTargetQty: act.boqTargetQty,
        workbookRateInr: sourceRateInr,
        sourceOrigin,
        unitMatches,
        currentActiveRateInr: actRate ? Number(actRate.rateInr) : null,
        currentEffectiveFromDate: actRate ? actRate.effectiveFromDate : null,
        hasPreviousHistory,
        differenceInr:
          actRate && sourceRateInr !== null
            ? roundCurrency(Number(actRate.rateInr) - sourceRateInr)
            : null,
        syncStatus,
      };
    });

    return {
      defaultEffectiveDate,
      sourcesRead: workbookData.sourcesRead,
      discrepanciesBetweenWorkbooks: workbookData.discrepanciesBetweenWorkbooks,
      summary: {
        totalActivities: items.length,
        matchesBoqCount: items.filter((i) => i.syncStatus === 'MATCHES_BOQ').length,
        missingInRateMasterCount: items.filter((i) => i.syncStatus === 'MISSING_IN_RATE_MASTER')
          .length,
        manualOverrideCount: items.filter((i) => i.syncStatus === 'MANUAL_OVERRIDE_DIFF').length,
        unavailableInSourceCount: items.filter((i) => i.syncStatus === 'SOURCE_RATE_UNAVAILABLE')
          .length,
      },
      items,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Populates unconfigured BOQ items in Billing Rate Master from approved workbook rates,
   * and ONLY overwrites manually overridden active rates if explicitly confirmed in overwriteActivityIds.
   */
  public static async applyBoqRateSync(
    admin: AuthUserPayload,
    input: {
      populateMissing?: boolean;
      overwriteActivityIds?: string[];
      effectiveFromDate?: string;
      reason?: string | null;
    }
  ) {
    const preview = await this.previewBoqRateSync();
    const project = await WorkEntryService.resolveProject();
    const populateMissing = input.populateMissing !== false;
    const overwriteSet = new Set((input.overwriteActivityIds || []).map((id) => String(id).trim()));
    const effectiveFromDate =
      typeof input.effectiveFromDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(input.effectiveFromDate.trim())
        ? input.effectiveFromDate.trim()
        : preview.defaultEffectiveDate;

    const trimmedReason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (overwriteSet.size > 0 && trimmedReason.length < 3) {
      const err = new Error(
        'A confirmation reason (minimum 3 characters) is required when overwriting existing manually approved rates.'
      );
      (err as any).statusCode = 400;
      throw err;
    }

    const createdRates: Array<{ boqSNo: string; shortName: string; rateInr: number }> = [];
    const overwrittenRates: Array<{
      boqSNo: string;
      shortName: string;
      previousRateInr: number;
      newRateInr: number;
    }> = [];
    const preservedOverrides: Array<{
      boqSNo: string;
      shortName: string;
      keptRateInr: number;
      boqRateInr: number;
    }> = [];

    for (const item of preview.items) {
      if (item.syncStatus === 'SOURCE_RATE_UNAVAILABLE' || item.workbookRateInr === null) {
        continue;
      }

      if (item.syncStatus === 'MISSING_IN_RATE_MASTER' && populateMissing) {
        const res = await this.upsertActivityRate(admin, {
          activityId: item.activityId,
          unit: item.unit,
          rateInr: item.workbookRateInr,
          effectiveFromDate,
          reason:
            trimmedReason ||
            `Synced approved contractual BOQ rate (${item.sourceOrigin})`,
        });
        createdRates.push({
          boqSNo: item.boqSNo,
          shortName: item.shortName,
          rateInr: res.createdRate.rateInr,
        });
      } else if (item.syncStatus === 'MANUAL_OVERRIDE_DIFF') {
        if (overwriteSet.has(item.activityId)) {
          const prevRate = item.currentActiveRateInr!;
          const res = await this.upsertActivityRate(admin, {
            activityId: item.activityId,
            unit: item.unit,
            rateInr: item.workbookRateInr,
            effectiveFromDate,
            reason: trimmedReason,
          });
          overwrittenRates.push({
            boqSNo: item.boqSNo,
            shortName: item.shortName,
            previousRateInr: prevRate,
            newRateInr: res.createdRate.rateInr,
          });
        } else {
          preservedOverrides.push({
            boqSNo: item.boqSNo,
            shortName: item.shortName,
            keptRateInr: item.currentActiveRateInr!,
            boqRateInr: item.workbookRateInr,
          });
        }
      }
    }

    await this.reconcilePendingActualEntries(admin);

    await BillingAuditLog.create({
      projectId: project._id,
      entityType: 'RATE_MASTER',
      entityId: project._id,
      action: 'BOQ_RATE_MASTER_SYNC',
      summary: `BOQ Rate Sync: populated ${createdRates.length} unconfigured item(s), aligned ${overwrittenRates.length} confirmed override(s), preserved ${preservedOverrides.length} manual override(s).`,
      previousValues: {},
      newValues: {
        createdCount: createdRates.length,
        overwrittenCount: overwrittenRates.length,
        preservedCount: preservedOverrides.length,
        effectiveFromDate,
      },
      reason: trimmedReason || 'BOQ Master Rate Synchronization',
      performedById: new mongoose.Types.ObjectId(admin.id),
      performedByName: admin.fullName,
      performedByRole: admin.role,
    });

    const updatedMaster = await this.getRateMaster();
    return {
      createdRates,
      overwrittenRates,
      preservedOverrides,
      summary: updatedMaster.summary,
    };
  }

  public static async upsertActivityRate(
    admin: AuthUserPayload,
    input: {
      activityId: string;
      unit: string;
      rateInr: number;
      effectiveFromDate: string;
      reason?: string | null;
    }
  ) {
    if (!mongoose.Types.ObjectId.isValid(input.activityId)) {
      const err = new Error('Invalid activity ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const project = await WorkEntryService.resolveProject();
    const activity = await Activity.findById(input.activityId).lean();
    if (!activity || !activity.isActive) {
      const err = new Error('BFHL activity not found or inactive.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (input.unit !== activity.unit) {
      const err = new Error(
        `Unit mismatch: Billing rate unit (${input.unit}) must match BOQ activity unit (${activity.unit}) for ${activity.shortName}.`
      );
      (err as any).statusCode = 400;
      throw err;
    }

    const rateNum = Number(input.rateInr);
    if (!Number.isFinite(rateNum) || rateNum < 0) {
      const err = new Error('Billing rate must be a valid non-negative number (₹).');
      (err as any).statusCode = 400;
      throw err;
    }
    const cleanRate = roundCurrency(rateNum);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.effectiveFromDate || '').trim())) {
      const err = new Error('Effective From Date must be formatted as YYYY-MM-DD.');
      (err as any).statusCode = 400;
      throw err;
    }
    const effectiveFromDate = input.effectiveFromDate.trim();
    const trimmedReason = typeof input.reason === 'string' ? input.reason.trim() : '';

    const result = await KeyedMutex.runExclusive(`rate:${activity._id.toString()}`, async () => {
      const [prevActive, latestAny, existingHistory] = await Promise.all([
        ActivityRate.findOne({
          activityId: activity._id,
          rateStatus: 'ACTIVE',
        })
          .sort({ versionNumber: -1 })
          .exec(),
        ActivityRate.findOne({ activityId: activity._id })
          .sort({ versionNumber: -1 })
          .lean(),
        RateHistory.exists({ activityId: activity._id }),
      ]);

      const hasPreviousHistory = Boolean(latestAny || existingHistory);
      if (hasPreviousHistory && trimmedReason.length < 3) {
        const err = new Error(
          'A reason (minimum 3 characters) is required when changing a rate for an activity with previous rate history.'
        );
        (err as any).statusCode = 400;
        throw err;
      }

      const storedReason: string | null = trimmedReason.length > 0 ? trimmedReason : null;
      const nextVersion = latestAny ? Number(latestAny.versionNumber) + 1 : 1;

      await ActivityRate.updateMany(
        { activityId: activity._id, rateStatus: 'ACTIVE' },
        { $set: { rateStatus: 'SUPERSEDED', supersededAt: new Date() } }
      ).exec();

      const createdRate = await ActivityRate.create({
        projectId: project._id,
        activityId: activity._id,
        boqSNo: activity.boqSNo,
        activityShortName: activity.shortName,
        unit: activity.unit,
        rateInr: cleanRate,
        effectiveFromDate,
        versionNumber: nextVersion,
        rateStatus: 'ACTIVE',
        changeReason: storedReason,
        createdById: new mongoose.Types.ObjectId(admin.id),
        createdByName: admin.fullName,
        updatedById: new mongoose.Types.ObjectId(admin.id),
        updatedByName: admin.fullName,
        supersededAt: null,
      });

      const priorVersion = prevActive || latestAny;
      const history = await RateHistory.create({
        projectId: project._id,
        activityId: activity._id,
        boqSNo: activity.boqSNo,
        activityShortName: activity.shortName,
        unit: activity.unit,
        action: hasPreviousHistory ? 'UPDATED' : 'CREATED',
        previousRateInr: priorVersion ? priorVersion.rateInr : null,
        newRateInr: cleanRate,
        previousEffectiveDate: priorVersion ? priorVersion.effectiveFromDate : null,
        newEffectiveDate: effectiveFromDate,
        previousRateVersionId: priorVersion ? priorVersion._id : null,
        newRateVersionId: createdRate._id,
        changedById: new mongoose.Types.ObjectId(admin.id),
        changedByName: admin.fullName,
        changedByRole: admin.role,
        changedAt: new Date(),
        reason: storedReason,
      });

      return { createdRate, history };
    });

    // Immediately recalculate all UNBILLED & DRAFT billing records for this project + BOQ item (preserving FINALIZED statements!)
    await this.recalculateActivityBillingRecords(
      project._id,
      activity._id,
      admin,
      trimmedReason || `Rate configured/updated (${activity.boqSNo} ${activity.shortName}: ₹${cleanRate} effective ${effectiveFromDate})`
    );

    return result;
  }

  public static async getRateHistory(rawQuery: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (
      typeof rawQuery.activityId === 'string' &&
      mongoose.Types.ObjectId.isValid(rawQuery.activityId)
    ) {
      filter.activityId = new mongoose.Types.ObjectId(rawQuery.activityId);
    }
    if (typeof rawQuery.search === 'string' && rawQuery.search.trim()) {
      const rx = new RegExp(escapeRegex(rawQuery.search.trim()), 'i');
      filter.$or = [
        { activityShortName: rx },
        { boqSNo: rx },
        { changedByName: rx },
        { reason: rx },
      ];
    }

    const [history, activities] = await Promise.all([
      RateHistory.find(filter).sort({ changedAt: -1 }).limit(500).lean(),
      Activity.find({ isActive: true })
        .select('boqSNo shortName unit')
        .sort({ displayOrder: 1 })
        .lean(),
    ]);

    return {
      history,
      activitiesFilterOptions: activities.map((a) => ({
        _id: String(a._id),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        unit: a.unit,
      })),
    };
  }

  // ===========================================================================
  // PHASE 3 & 4: OVERVIEW, REGISTER & REPORTS
  // ===========================================================================

  private static async buildRegisterDataset(rawQuery: Record<string, any>, admin: AuthUserPayload) {
    await this.reconcilePendingActualEntries(admin);

    const project = await WorkEntryService.resolveProject();
    const [activities, teamLeads, activeRates, records, entries] = await Promise.all([
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      User.find({ role: 'team_lead', status: 'active' })
        .select('fullName username')
        .sort({ fullName: 1 })
        .lean(),
      ActivityRate.find({ projectId: project._id, rateStatus: 'ACTIVE' }).lean(),
      WorkBillingRecord.find({ projectId: project._id, isVoided: { $ne: true } }).lean(),
      DailyWorkEntry.find({ projectId: project._id, isDeleted: { $ne: true } }).lean(),
    ]);

    const actMap = new Map(activities.map((a) => [String(a._id), a]));
    const tlMap = new Map(teamLeads.map((u) => [String(u._id), u]));
    const activeRateByAct = new Map<string, any>();
    for (const r of activeRates) {
      const act = actMap.get(String(r.activityId));
      if (act && act.boqSNo === r.boqSNo && act.unit === r.unit) {
        activeRateByAct.set(`${String(act._id)}|${String(act.boqSNo)}`, r);
        activeRateByAct.set(String(act._id), r);
      }
    }
    const recByEntry = new Map(records.map((r) => [String(r.workEntryId), r]));

    // Build unified rows ONLY for actual submitted entries (never bill Morning Planned alone!)
    const allActualRows = entries
      .filter((e: any) => {
        const isActualStage =
          e.entryStage === 'COMPLETED' ||
          e.actualSubmittedAt !== null ||
          e.status === 'COMPLETED' ||
          e.status === 'PARTIALLY_COMPLETED';
        return isActualStage;
      })
      .map((e: any) => {
        const act = actMap.get(String(e.activityId));
        const tl = tlMap.get(String(e.teamLeadId));
        const rec = recByEntry.get(String(e._id));
        const unit = (act?.unit || e.unit || 'Sqmt') as ActivityUnit;
        const prec = getPrecisionForUnit(unit);
        const actualQty = roundToPrecision(Number(rec?.billableQty ?? e.actualAchievedQty ?? 0), prec);
        const appliedRateInr =
          rec?.rateStatusAtCalc === 'CONFIGURED' && rec.appliedRateInr !== null
            ? Number(rec.appliedRateInr)
            : null;
        const amountInr =
          appliedRateInr !== null ? Number(rec?.calculatedAmountInr ?? roundCurrency(actualQty * appliedRateInr)) : 0;

        return {
          _id: rec ? String(rec._id) : String(e._id),
          workBillingRecordId: rec ? String(rec._id) : null,
          workEntryId: String(e._id),
          workDate: e.workDate,
          source: (e as any).source || 'TEAM_LEAD_INPUT',
          sourceFileName: (e as any).sourceFileName || null,
          dprActivityLabel: (e as any).dprActivityLabel || null,
          thicknessMm: (e as any).thicknessMm ?? null,
          teamLeadId: String(e.teamLeadId),
          teamLeadName:
            (e as any).source === 'EXCEL_IMPORT'
              ? (e as any).sourceTeamLeadLabel || 'Excel DPR Import'
              : tl?.fullName || 'Unknown Team Lead',
          teamLeadUsername: (e as any).source === 'EXCEL_IMPORT' ? 'excel.import' : tl?.username || '',
          boqContractRateInr: Number(act?.unitRate || 0),
          activityId: String(e.activityId),
          boqSNo: act?.boqSNo || e.boqSNo || '',
          activityShortName: act?.shortName || e.activityShortName || '',
          activityDescription: act?.boqDescription || e.boqDescription || '',
          activityType: act?.activityType || e.activityType || 'Main',
          side: e.side,
          lane: e.lane,
          fromChainageM: Number(e.actualFromChainageM ?? e.fromChainageM ?? 0),
          toChainageM: Number(e.actualToChainageM ?? e.toChainageM ?? 0),
          lengthM: Number(e.actualLengthM ?? e.lengthM ?? 0),
          widthM:
            e.actualWidthM !== null && e.actualWidthM !== undefined
              ? Number(e.actualWidthM)
              : e.plannedWidthM !== null && e.plannedWidthM !== undefined
                ? Number(e.plannedWidthM)
                : null,
          depthM:
            e.actualDepthM !== null && e.actualDepthM !== undefined
              ? Number(e.actualDepthM)
              : e.plannedDepthM !== null && e.plannedDepthM !== undefined
                ? Number(e.plannedDepthM)
                : null,
          unit,
          plannedQty: roundToPrecision(Number(e.plannedQty || 0), prec),
          actualAchievedQty: actualQty,
          appliedRateInr,
          rateStatusAtCalc: (rec?.rateStatusAtCalc || 'RATE_NOT_CONFIGURED') as
            | 'CONFIGURED'
            | 'RATE_NOT_CONFIGURED',
          rateEffectiveFromDate: rec?.rateEffectiveFromDate || null,
          amountInr,
          billingStatus: (rec?.billingStatus || 'UNBILLED') as 'UNBILLED' | 'DRAFT' | 'FINALIZED',
          billingStatementId: rec?.billingStatementId ? String(rec.billingStatementId) : null,
          billReferenceNo: rec?.billReferenceNo || null,
          ieStatus: (rec?.ieStatus || 'NOT_SUBMITTED') as
            | 'NOT_SUBMITTED'
            | 'READY_FOR_SUBMISSION'
            | 'SUBMITTED_TO_IE'
            | 'ACKNOWLEDGED_BY_IE'
            | 'APPROVED'
            | 'QUERIED'
            | 'REJECTED'
            | 'RESUBMITTED',
          ieSubmissionId: rec?.ieSubmissionId ? String(rec.ieSubmissionId) : null,
          submissionReferenceNo: rec?.submissionReferenceNo || null,
          sharedDocumentId: rec?.sharedDocumentId ? String(rec.sharedDocumentId) : null,
          sharedDocumentFileName: rec?.sharedDocumentFileName || null,
          submittedToIeAt: rec?.submittedToIeAt ? new Date(rec.submittedToIeAt).toISOString() : null,
          submittedToIeByName: rec?.submittedToIeByName || null,
          finalizedQty: rec?.finalizedQty ?? null,
          finalizedRateInr: rec?.finalizedRateInr ?? null,
          finalizedAmountInr: rec?.finalizedAmountInr ?? null,
          hasAdjustment: Boolean(rec?.hasAdjustment),
          pendingAdjustmentQty: Number(rec?.pendingAdjustmentQty || 0),
          pendingAdjustmentAmountInr: Number(rec?.pendingAdjustmentAmountInr || 0),
          workStatus: e.status,
          updatedAt: e.updatedAt ? new Date(e.updatedAt).toISOString() : '',
        };
      });

    // Apply register filters
    const filtered = allActualRows.filter((row) => {
      if (
        typeof rawQuery.workDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.workDate.trim()) &&
        row.workDate !== rawQuery.workDate.trim()
      ) {
        return false;
      }
      if (
        typeof rawQuery.startDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.startDate.trim()) &&
        row.workDate < rawQuery.startDate.trim()
      ) {
        return false;
      }
      if (
        typeof rawQuery.endDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.endDate.trim()) &&
        row.workDate > rawQuery.endDate.trim()
      ) {
        return false;
      }
      if (
        typeof rawQuery.activityId === 'string' &&
        rawQuery.activityId !== 'ALL' &&
        row.activityId !== rawQuery.activityId
      ) {
        return false;
      }
      if (
        typeof rawQuery.boqSNo === 'string' &&
        rawQuery.boqSNo.trim() &&
        rawQuery.boqSNo !== 'ALL' &&
        row.boqSNo.toLowerCase() !== rawQuery.boqSNo.trim().toLowerCase()
      ) {
        return false;
      }
      if (
        typeof rawQuery.teamLeadId === 'string' &&
        rawQuery.teamLeadId !== 'ALL' &&
        row.teamLeadId !== rawQuery.teamLeadId
      ) {
        return false;
      }
      if (
        typeof rawQuery.side === 'string' &&
        rawQuery.side !== 'ALL' &&
        rawQuery.side !== 'BOTH' &&
        row.side !== rawQuery.side
      ) {
        return false;
      }
      if (
        typeof rawQuery.lane === 'string' &&
        rawQuery.lane !== 'ALL' &&
        row.lane !== rawQuery.lane
      ) {
        return false;
      }
      if (
        typeof rawQuery.billingStatus === 'string' &&
        ['UNBILLED', 'DRAFT', 'FINALIZED'].includes(rawQuery.billingStatus) &&
        row.billingStatus !== rawQuery.billingStatus
      ) {
        return false;
      }
      if (
        typeof rawQuery.rateConfigStatus === 'string' &&
        ['CONFIGURED', 'RATE_NOT_CONFIGURED'].includes(rawQuery.rateConfigStatus) &&
        row.rateStatusAtCalc !== rawQuery.rateConfigStatus
      ) {
        return false;
      }
      if (
        typeof rawQuery.ieStatus === 'string' &&
        rawQuery.ieStatus !== 'ALL' &&
        row.ieStatus !== rawQuery.ieStatus
      ) {
        return false;
      }
      if (
        typeof rawQuery.submissionReference === 'string' &&
        rawQuery.submissionReference.trim()
      ) {
        const srq = rawQuery.submissionReference.trim().toLowerCase();
        const hitRef =
          (row.submissionReferenceNo || '').toLowerCase().includes(srq) ||
          (row.billReferenceNo || '').toLowerCase().includes(srq);
        if (!hitRef) return false;
      }
      if (typeof rawQuery.search === 'string' && rawQuery.search.trim()) {
        const parsedSearch = parseSmartChainageSearch(rawQuery.search.trim());
        if (parsedSearch.metresPoint !== null) {
          const pt = parsedSearch.metresPoint;
          if (!(row.fromChainageM <= pt && row.toChainageM >= pt)) return false;
        } else if (parsedSearch.metresRange) {
          const [minM, maxM] = parsedSearch.metresRange;
          if (!(row.fromChainageM <= maxM && row.toChainageM >= minM)) return false;
        } else {
          const q = parsedSearch.textQuery.toLowerCase();
          const hit =
            row.activityShortName.toLowerCase().includes(q) ||
            row.boqSNo.toLowerCase().includes(q) ||
            row.teamLeadName.toLowerCase().includes(q) ||
            row.teamLeadUsername.toLowerCase().includes(q);
          if (!hit) return false;
        }
      }
      return true;
    });

    return {
      project,
      activities,
      teamLeads,
      activeRateByAct,
      allActualRows,
      filtered,
    };
  }

  public static async getOverview(admin: AuthUserPayload) {
    const { project, activities, activeRateByAct, allActualRows } =
      await this.buildRegisterDataset({}, admin);

    const ratedRows = allActualRows.filter(
      (r) => r.rateStatusAtCalc === 'CONFIGURED' && r.actualAchievedQty > 0
    );
    const unratedActualRows = allActualRows.filter(
      (r) => r.rateStatusAtCalc === 'RATE_NOT_CONFIGURED' && r.actualAchievedQty > 0
    );

    const totalActualWorkValueInr = roundCurrency(
      ratedRows.reduce((s, r) => s + r.amountInr, 0)
    );
    const totalUnbilledAmountInr = roundCurrency(
      ratedRows
        .filter((r) => r.billingStatus === 'UNBILLED')
        .reduce((s, r) => s + r.amountInr, 0)
    );
    const totalDraftAmountInr = roundCurrency(
      ratedRows
        .filter((r) => r.billingStatus === 'DRAFT')
        .reduce((s, r) => s + r.amountInr, 0)
    );
    const totalBilledAmountInr = roundCurrency(
      ratedRows
        .filter((r) => r.billingStatus === 'FINALIZED')
        .reduce((s, r) => s + Number(r.finalizedAmountInr ?? r.amountInr), 0)
    );

    const unitSummaries = ALL_UNITS.map((unit) => {
      const prec = getPrecisionForUnit(unit);
      const uRows = allActualRows.filter((r) => r.unit === unit);
      const qty = roundToPrecision(
        uRows.reduce((s, r) => s + r.actualAchievedQty, 0),
        prec
      );
      const amt = roundCurrency(uRows.reduce((s, r) => s + r.amountInr, 0));
      return {
        unit,
        actualQty: qty,
        calculatedValueInr: amt,
        entryCount: uRows.length,
        unratedCount: uRows.filter((r) => r.rateStatusAtCalc === 'RATE_NOT_CONFIGURED').length,
      };
    });

    const [recentAuditLogs, statements, ieSubmissions] = await Promise.all([
      BillingAuditLog.find({}).sort({ performedAt: -1 }).limit(10).lean(),
      BillingStatement.find({ status: { $in: ['DRAFT', 'FINALIZED'] } })
        .select('billReferenceNo status totalEntries totalAmountInr periodStartDate periodEndDate finalizedAt ieStatus submissionReferenceNo')
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean(),
      IESubmission.find({}).select('ieStatus totalAmountInr totalEntries').lean(),
    ]);

    const submittedBillsCount = ieSubmissions.length;
    const totalSubmittedAmountInr = roundCurrency(
      ieSubmissions.reduce((s, b) => s + Number(b.totalAmountInr || 0), 0)
    );
    const totalApprovedAmountInr = roundCurrency(
      ieSubmissions
        .filter((b) => b.ieStatus === 'APPROVED')
        .reduce((s, b) => s + Number(b.totalAmountInr || 0), 0)
    );
    const totalPendingIeAmountInr = roundCurrency(
      ieSubmissions
        .filter((b) => ['SUBMITTED_TO_IE', 'ACKNOWLEDGED_BY_IE', 'RESUBMITTED'].includes(b.ieStatus))
        .reduce((s, b) => s + Number(b.totalAmountInr || 0), 0)
    );

    const activitiesWithRatesCount = activities.filter((a) =>
      activeRateByAct.has(String(a._id))
    ).length;

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
      },
      kpis: {
        totalActualWorkValueInr,
        totalBillableAmountInr: totalActualWorkValueInr,
        totalUnbilledAmountInr,
        totalDraftAmountInr,
        totalBilledAmountInr,
        billableEntriesCount: ratedRows.length,
        unratedActualEntriesCount: unratedActualRows.length,
        totalActualEntriesCount: allActualRows.length,
        activitiesWithRatesCount,
        activitiesWithoutRatesCount: activities.length - activitiesWithRatesCount,
        totalBoqActivities: activities.length,
        submittedBillsCount,
        totalSubmittedAmountInr,
        totalApprovedAmountInr,
        totalPendingIeAmountInr,
      },
      unitSummaries,
      recentStatements: statements,
      recentAuditLogs,
      generatedAt: new Date().toISOString(),
    };
  }

  public static async getRegister(rawQuery: Record<string, any>, admin: AuthUserPayload) {
    const { project, activities, teamLeads, filtered } = await this.buildRegisterDataset(
      rawQuery,
      admin
    );

    const sortBy = typeof rawQuery.sortBy === 'string' ? rawQuery.sortBy : 'workDate';
    const sortOrder = rawQuery.sortOrder === 'asc' ? 1 : -1;

    filtered.sort((a: any, b: any) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * sortOrder;
      }
      return String(av ?? '').localeCompare(String(bv ?? '')) * sortOrder;
    });

    const page = Math.max(1, Number(rawQuery.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(rawQuery.limit) || 25));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const paged = filtered.slice((safePage - 1) * limit, safePage * limit);

    const allFilteredEligibleIds = filtered
      .filter(
        (r) =>
          r.billingStatus === 'UNBILLED' &&
          r.rateStatusAtCalc === 'CONFIGURED' &&
          r.appliedRateInr !== null &&
          r.actualAchievedQty > 0
      )
      .map((r) => r.workEntryId);

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        laneOptions: project.laneOptions,
      },
      summary: {
        matchingEntries: filtered.length,
        eligibleCount: allFilteredEligibleIds.length,
        totalAmountInr: roundCurrency(filtered.reduce((s, r) => s + r.amountInr, 0)),
        unbilledAmountInr: roundCurrency(
          filtered
            .filter((r) => r.billingStatus === 'UNBILLED')
            .reduce((s, r) => s + r.amountInr, 0)
        ),
        draftAmountInr: roundCurrency(
          filtered
            .filter((r) => r.billingStatus === 'DRAFT')
            .reduce((s, r) => s + r.amountInr, 0)
        ),
        finalizedAmountInr: roundCurrency(
          filtered
            .filter((r) => r.billingStatus === 'FINALIZED')
            .reduce((s, r) => s + Number(r.finalizedAmountInr ?? r.amountInr), 0)
        ),
      },
      allFilteredEligibleIds,
      records: paged,
      pagination: { page: safePage, limit, total, totalPages },
      activitiesFilterOptions: activities.map((a) => ({
        _id: String(a._id),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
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

  public static async getRegisterEntryDetail(workEntryId: string, admin: AuthUserPayload) {
    if (!mongoose.Types.ObjectId.isValid(workEntryId)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }
    const entry = await DailyWorkEntry.findById(workEntryId)
      .populate('teamLeadId', 'fullName username email')
      .lean();
    if (!entry) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    await this.reconcilePendingActualEntries(admin);

    const [
      activity,
      billingRecord,
      billingAudits,
      entryAudits,
      photosRaw,
      checklist,
      rateHistory,
    ] = await Promise.all([
      Activity.findById(entry.activityId).lean(),
      WorkBillingRecord.findOne({ workEntryId: entry._id }).lean(),
      BillingAuditLog.find({ workEntryId: entry._id }).sort({ performedAt: -1 }).lean(),
      WorkEntryAuditLog.find({ workEntryId: entry._id }).sort({ editedAt: -1 }).lean(),
      WorkPhoto.find({ workEntryId: entry._id }).sort({ photoType: 1, createdAt: 1 }).lean(),
      QualityInspectionChecklist.findOne({ workEntryId: entry._id }).lean(),
      RateHistory.find({ activityId: entry.activityId }).sort({ changedAt: -1 }).limit(10).lean(),
    ]);

    const [ieSubmission, sharedDocument, ieHistory] = billingRecord?.ieSubmissionId
      ? await Promise.all([
          IESubmission.findById(billingRecord.ieSubmissionId).lean(),
          billingRecord.sharedDocumentId
            ? IESubmissionDocument.findById(billingRecord.sharedDocumentId).lean()
            : Promise.resolve(null),
          IEResponseHistory.find({ ieSubmissionId: billingRecord.ieSubmissionId })
            .sort({ performedAt: -1 })
            .lean(),
        ])
      : [null, null, []];

    const beforePhotos = photosRaw.filter((p) => p.photoType === 'BEFORE');
    const afterPhotos = photosRaw.filter((p) => p.photoType === 'AFTER');

    return {
      entry,
      activity,
      billingRecord,
      billingAudits,
      entryAudits,
      photos: {
        before: beforePhotos,
        after: afterPhotos,
      },
      checklist,
      rateHistory,
      ieSubmission,
      sharedDocument,
      ieHistory,
    };
  }

  public static async getBillingReports(rawQuery: Record<string, any>, admin: AuthUserPayload) {
    const { project, activities, teamLeads, activeRateByAct, allActualRows, filtered } =
      await this.buildRegisterDataset(rawQuery, admin);

    const availableDates = Array.from(new Set(allActualRows.map((r) => r.workDate))).sort((a, b) =>
      b.localeCompare(a)
    );
    const dailyDate =
      typeof rawQuery.dailyDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.dailyDate.trim())
        ? rawQuery.dailyDate.trim()
        : availableDates[0] || getIndiaBusinessDateStr();

    const month =
      typeof rawQuery.month === 'string' && /^\d{4}-\d{2}$/.test(rawQuery.month.trim())
        ? rawQuery.month.trim()
        : dailyDate.slice(0, 7);

    // A. Daily Billing Report
    const dailyItems = filtered.filter((r) => r.workDate === dailyDate);
    const dailyTotalValueInr = roundCurrency(
      dailyItems.reduce((s, r) => s + r.amountInr, 0)
    );

    // B. Monthly Billing Report (uses custom startDate/endDate if set, otherwise month YYYY-MM)
    const hasCustomRange = Boolean(rawQuery.startDate || rawQuery.endDate);
    const monthlyRows = hasCustomRange
      ? filtered
      : filtered.filter((r) => r.workDate.startsWith(month));
    const monthlyActivityMap = new Map<
      string,
      {
        activityId: string;
        boqSNo: string;
        activityShortName: string;
        unit: ActivityUnit;
        totalQty: number;
        totalAmountInr: number;
        entryCount: number;
      }
    >();
    const monthlyTlMap = new Map<
      string,
      { teamLeadId: string; teamLeadName: string; totalAmountInr: number; entryCount: number }
    >();

    for (const r of monthlyRows) {
      const prec = getPrecisionForUnit(r.unit);
      const actCur = monthlyActivityMap.get(r.activityId) || {
        activityId: r.activityId,
        boqSNo: r.boqSNo,
        activityShortName: r.activityShortName,
        unit: r.unit,
        totalQty: 0,
        totalAmountInr: 0,
        entryCount: 0,
      };
      actCur.totalQty = roundToPrecision(actCur.totalQty + r.actualAchievedQty, prec);
      actCur.totalAmountInr = roundCurrency(actCur.totalAmountInr + r.amountInr);
      actCur.entryCount += 1;
      monthlyActivityMap.set(r.activityId, actCur);

      const tlCur = monthlyTlMap.get(r.teamLeadId) || {
        teamLeadId: r.teamLeadId,
        teamLeadName: r.teamLeadName,
        totalAmountInr: 0,
        entryCount: 0,
      };
      tlCur.totalAmountInr = roundCurrency(tlCur.totalAmountInr + r.amountInr);
      tlCur.entryCount += 1;
      monthlyTlMap.set(r.teamLeadId, tlCur);
    }

    // C. Activity-wise Billing Report (all 24 BOQ activities matched strictly by projectId + boqSNo + activityId)
    const activityReport = activities.map((a) => {
      const unit = a.unit as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      const matching = filtered.filter(
        (r) => r.activityId === String(a._id) && r.boqSNo === a.boqSNo
      );
      const actualAchievedQty = roundToPrecision(
        matching.reduce((s, r) => s + r.actualAchievedQty, 0),
        prec
      );
      const totalWorkValueInr = roundCurrency(matching.reduce((s, r) => s + r.amountInr, 0));
      const remainingBoqQty = roundToPrecision(
        Math.max(0, Number(a.boqTargetQty || 0) - actualAchievedQty),
        prec
      );
      const activeRate = activeRateByAct.get(`${String(a._id)}|${String(a.boqSNo)}`);
      const appliedRatesSet = Array.from(
        new Set(
          matching
            .filter((m) => m.rateStatusAtCalc === 'CONFIGURED' && m.appliedRateInr !== null)
            .map((m) => Number(m.appliedRateInr))
        )
      );
      const applicableRateInr =
        appliedRatesSet.length === 1
          ? appliedRatesSet[0]
          : activeRate
          ? Number(activeRate.rateInr)
          : null;

      return {
        activityId: String(a._id),
        boqSNo: a.boqSNo,
        shortName: a.shortName,
        activityType: a.activityType,
        unit,
        boqTargetQty: a.boqTargetQty,
        actualAchievedQty,
        applicableRateInr,
        totalWorkValueInr,
        remainingBoqQty,
        entryCount: matching.length,
        unratedEntryCount: matching.filter((m) => m.rateStatusAtCalc === 'RATE_NOT_CONFIGURED').length,
      };
    });

    // D. Team Lead-wise Billing Report (ALL active Team Leads including 0 billable submissions)
    const teamLeadReport = teamLeads.map((tl) => {
      const tlRows = filtered.filter((r) => r.teamLeadId === String(tl._id));
      const byActivityMap = new Map<
        string,
        { boqSNo: string; activityShortName: string; unit: ActivityUnit; qty: number; amountInr: number }
      >();

      for (const r of tlRows) {
        const prec = getPrecisionForUnit(r.unit);
        const cur = byActivityMap.get(r.activityId) || {
          boqSNo: r.boqSNo,
          activityShortName: r.activityShortName,
          unit: r.unit,
          qty: 0,
          amountInr: 0,
        };
        cur.qty = roundToPrecision(cur.qty + r.actualAchievedQty, prec);
        cur.amountInr = roundCurrency(cur.amountInr + r.amountInr);
        byActivityMap.set(r.activityId, cur);
      }

      return {
        teamLeadId: String(tl._id),
        fullName: tl.fullName,
        username: tl.username,
        actualSubmissionsCount: tlRows.length,
        totalWorkValueInr: roundCurrency(tlRows.reduce((s, r) => s + r.amountInr, 0)),
        activities: Array.from(byActivityMap.values()),
      };
    });

    // E. Overall / Cumulative Billing Report
    const overallCumulative = {
      totalWorkValueInr: roundCurrency(filtered.reduce((s, r) => s + r.amountInr, 0)),
      totalEntriesCount: filtered.length,
      statusBreakdown: {
        UNBILLED: {
          count: filtered.filter((r) => r.billingStatus === 'UNBILLED').length,
          amountInr: roundCurrency(
            filtered.filter((r) => r.billingStatus === 'UNBILLED').reduce((s, r) => s + r.amountInr, 0)
          ),
        },
        DRAFT: {
          count: filtered.filter((r) => r.billingStatus === 'DRAFT').length,
          amountInr: roundCurrency(
            filtered.filter((r) => r.billingStatus === 'DRAFT').reduce((s, r) => s + r.amountInr, 0)
          ),
        },
        FINALIZED: {
          count: filtered.filter((r) => r.billingStatus === 'FINALIZED').length,
          amountInr: roundCurrency(
            filtered
              .filter((r) => r.billingStatus === 'FINALIZED')
              .reduce((s, r) => s + Number(r.finalizedAmountInr ?? r.amountInr), 0)
          ),
        },
      },
      rateExceptions: filtered
        .filter((r) => r.rateStatusAtCalc === 'RATE_NOT_CONFIGURED' && r.actualAchievedQty > 0)
        .map((r) => ({
          workEntryId: r.workEntryId,
          workDate: r.workDate,
          boqSNo: r.boqSNo,
          activityShortName: r.activityShortName,
          actualAchievedQty: r.actualAchievedQty,
          unit: r.unit,
          teamLeadName: r.teamLeadName,
        })),
    };

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
      },
      dailyReport: {
        dailyDate,
        availableDates,
        items: dailyItems,
        dailyTotalValueInr,
      },
      monthlyReport: {
        month,
        hasCustomRange,
        entryCount: monthlyRows.length,
        totalWorkValueInr: roundCurrency(monthlyRows.reduce((s, r) => s + r.amountInr, 0)),
        byActivity: Array.from(monthlyActivityMap.values()),
        byTeamLead: Array.from(monthlyTlMap.values()),
      },
      activityReport,
      teamLeadReport,
      overallCumulative,
      generatedAt: new Date().toISOString(),
    };
  }

  // ===========================================================================
  // PHASE 5: BILLING PERIOD DRAFT & FINALIZATION STATEMENTS
  // ===========================================================================

  public static async previewBillingPeriod(
    input: {
      periodStartDate: string;
      periodEndDate: string;
      activityId?: string;
      side?: string;
    },
    admin: AuthUserPayload
  ) {
    const start = String(input.periodStartDate || '').trim();
    const end = String(input.periodEndDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) {
      const err = new Error('Select a valid billing period (Start Date <= End Date, YYYY-MM-DD).');
      (err as any).statusCode = 400;
      throw err;
    }

    await this.reconcilePendingActualEntries(admin);

    const entryFilter: Record<string, any> = {
      isDeleted: { $ne: true },
      workDate: { $gte: start, $lte: end },
    };
    if (input.activityId && input.activityId !== 'ALL' && mongoose.Types.ObjectId.isValid(input.activityId)) {
      entryFilter.activityId = new mongoose.Types.ObjectId(input.activityId);
    }
    if (input.side && ['LHS', 'RHS'].includes(input.side)) {
      entryFilter.side = input.side;
    }

    const [entries, activities, teamLeads] = await Promise.all([
      DailyWorkEntry.find(entryFilter).sort({ workDate: 1, createdAt: 1 }).lean(),
      Activity.find({ isActive: true }).lean(),
      User.find({ role: 'team_lead' }).select('fullName username').lean(),
    ]);

    const actMap = new Map(activities.map((a) => [String(a._id), a]));
    const tlMap = new Map(teamLeads.map((u) => [String(u._id), u]));

    const records = await WorkBillingRecord.find({
      workEntryId: { $in: entries.map((e) => e._id) },
    }).lean();
    const recMap = new Map(records.map((r) => [String(r.workEntryId), r]));

    const eligible: any[] = [];
    const excluded: any[] = [];

    for (const e of entries as any[]) {
      const act = actMap.get(String(e.activityId));
      const tl = tlMap.get(String(e.teamLeadId));
      const rec = recMap.get(String(e._id));
      const unit = (act?.unit || e.unit) as ActivityUnit;
      const base = {
        workEntryId: String(e._id),
        workBillingRecordId: rec ? String(rec._id) : null,
        workDate: e.workDate,
        boqSNo: act?.boqSNo || e.boqSNo,
        activityShortName: act?.shortName || e.activityShortName,
        side: e.side,
        lane: e.lane,
        fromChainageM: e.fromChainageM,
        toChainageM: e.toChainageM,
        unit,
        plannedQty: e.plannedQty,
        actualAchievedQty: e.actualAchievedQty,
        appliedRateInr: rec?.appliedRateInr ?? null,
        amountInr: rec?.calculatedAmountInr ?? 0,
        teamLeadName: tl?.fullName || 'Unknown Team Lead',
      };

      const isActualStage =
        e.entryStage === 'COMPLETED' ||
        e.actualSubmittedAt !== null ||
        e.status === 'COMPLETED' ||
        e.status === 'PARTIALLY_COMPLETED';

      if (!isActualStage || Number(e.actualAchievedQty || 0) <= 0) {
        excluded.push({
          ...base,
          exclusionReason: !isActualStage
            ? 'PLANNED_ONLY_NOT_BILLABLE'
            : 'ZERO_ACTUAL_QUANTITY',
        });
        continue;
      }

      if (!rec || rec.rateStatusAtCalc === 'RATE_NOT_CONFIGURED' || rec.appliedRateInr === null) {
        excluded.push({ ...base, exclusionReason: 'RATE_NOT_CONFIGURED' });
        continue;
      }

      if (rec.appliedUnit !== unit) {
        excluded.push({ ...base, exclusionReason: 'UNIT_MISMATCH' });
        continue;
      }

      if (rec.billingStatus === 'FINALIZED') {
        excluded.push({
          ...base,
          exclusionReason: `ALREADY_FINALIZED (${rec.billReferenceNo})`,
        });
        continue;
      }

      if (rec.billingStatus === 'DRAFT') {
        excluded.push({
          ...base,
          exclusionReason: `IN_ANOTHER_DRAFT (${rec.billReferenceNo})`,
        });
        continue;
      }

      eligible.push(base);
    }

    return {
      periodStartDate: start,
      periodEndDate: end,
      eligibleCount: eligible.length,
      eligibleAmountInr: roundCurrency(eligible.reduce((s, r) => s + r.amountInr, 0)),
      eligible,
      excludedCount: excluded.length,
      excluded,
    };
  }

  private static async refreshDraftStatementTotals(statementId: mongoose.Types.ObjectId) {
    const stmt = await BillingStatement.findById(statementId).exec();
    if (!stmt || stmt.status !== 'DRAFT') return;

    const recs = await WorkBillingRecord.find({
      billingStatementId: stmt._id,
      billingStatus: 'DRAFT',
      isVoided: { $ne: true },
    }).lean();

    const [activities, teamLeads] = await Promise.all([
      Activity.find({}).select('boqDescription unit').lean(),
      User.find({}).select('fullName').lean(),
    ]);
    const actMap = new Map(activities.map((a) => [String(a._id), a]));
    const tlMap = new Map(teamLeads.map((u) => [String(u._id), u]));

    const lineItems = recs
      .filter((r) => r.appliedRateVersionId && r.appliedRateInr !== null && r.billableQty > 0)
      .map((r) => ({
        workBillingRecordId: r._id,
        workEntryId: r.workEntryId,
        workDate: r.workDate,
        boqSNo: r.boqSNo,
        activityId: r.activityId,
        activityShortName: r.activityShortName,
        activityDescription: actMap.get(String(r.activityId))?.boqDescription || '',
        teamLeadId: r.teamLeadId,
        teamLeadName: tlMap.get(String(r.teamLeadId))?.fullName || 'Team Lead',
        side: r.side,
        lane: r.lane,
        fromChainageM: r.fromChainageM,
        toChainageM: r.toChainageM,
        unit: r.unit,
        quantity: r.billableQty,
        rateInr: Number(r.appliedRateInr),
        amountInr: r.calculatedAmountInr,
        rateVersionId: r.appliedRateVersionId!,
      }));

    const unitTotals = ALL_UNITS.map((u) => {
      const prec = getPrecisionForUnit(u);
      const uItems = lineItems.filter((li) => li.unit === u);
      return {
        unit: u,
        quantity: roundToPrecision(uItems.reduce((s, i) => s + i.quantity, 0), prec),
        amountInr: roundCurrency(uItems.reduce((s, i) => s + i.amountInr, 0)),
        entryCount: uItems.length,
      };
    });

    stmt.lineItems = lineItems as any;
    stmt.workEntryIds = lineItems.map((l) => l.workEntryId);
    stmt.billingRecordIds = lineItems.map((l) => l.workBillingRecordId);
    stmt.unitTotals = unitTotals;
    stmt.totalEntries = lineItems.length;
    stmt.totalAmountInr = roundCurrency(lineItems.reduce((s, i) => s + i.amountInr, 0));
    await stmt.save();
  }

  public static async createDraftStatement(
    admin: AuthUserPayload,
    input: {
      periodStartDate?: string;
      periodEndDate?: string;
      title?: string;
      notes?: string;
      workEntryIds?: string[];
    }
  ) {
    let start = String(input.periodStartDate || '').trim();
    let end = String(input.periodEndDate || '').trim();

    if ((!start || !end) && Array.isArray(input.workEntryIds) && input.workEntryIds.length > 0) {
      const selectedEntries = await DailyWorkEntry.find({
        _id: { $in: input.workEntryIds.filter((id) => mongoose.Types.ObjectId.isValid(id)) },
        isDeleted: { $ne: true },
      })
        .select('workDate')
        .lean();
      const dates = selectedEntries.map((e) => e.workDate).sort();
      if (dates.length > 0) {
        if (!start) start = dates[0];
        if (!end) end = dates[dates.length - 1];
      }
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) {
      const err = new Error('Select a valid billing period (Start Date <= End Date, YYYY-MM-DD).');
      (err as any).statusCode = 400;
      throw err;
    }

    return KeyedMutex.runExclusive('billing:statements', async () => {
      const preview = await this.previewBillingPeriod(
        { periodStartDate: start, periodEndDate: end },
        admin
      );

      let chosen = preview.eligible;
      if (Array.isArray(input.workEntryIds) && input.workEntryIds.length > 0) {
        const uniqueRequested = Array.from(new Set(input.workEntryIds.map(String)));
        const eligibleIds = new Set(preview.eligible.map((e) => e.workEntryId));
        for (const reqId of uniqueRequested) {
          if (!eligibleIds.has(reqId)) {
            const err = new Error(
              `Work entry ${reqId} is not eligible for billing in ${start} to ${end} (missing actual qty, missing rate, already drafted/finalized, or deleted).`
            );
            (err as any).statusCode = 409;
            throw err;
          }
        }
        chosen = preview.eligible.filter((e) => uniqueRequested.includes(e.workEntryId));
      }

      if (chosen.length === 0) {
        const err = new Error(
          `No eligible unbilled actual work entries with configured rates exist for ${start} to ${end}.`
        );
        (err as any).statusCode = 400;
        throw err;
      }

      const project = await WorkEntryService.resolveProject();
      const monthTag = start.slice(0, 7).replace('-', '');
      const draftSeq = (await BillingStatement.countDocuments({})) + 1;
      const billReferenceNo = `BFHL-DRAFT-${monthTag}-${String(draftSeq).padStart(3, '0')}`;

      const stmt = await BillingStatement.create({
        projectId: project._id,
        billReferenceNo,
        title: input.title?.trim() || `BFHL Work Valuation Statement (${start} to ${end})`,
        periodStartDate: start,
        periodEndDate: end,
        status: 'DRAFT',
        workEntryIds: chosen.map((c) => new mongoose.Types.ObjectId(c.workEntryId)),
        billingRecordIds: chosen.map((c) => new mongoose.Types.ObjectId(c.workBillingRecordId)),
        lineItems: [],
        unitTotals: [],
        totalEntries: 0,
        totalAmountInr: 0,
        notes: input.notes?.trim() || '',
        createdById: new mongoose.Types.ObjectId(admin.id),
        createdByName: admin.fullName,
        finalizedById: null,
        finalizedByName: null,
        finalizedAt: null,
      });

      const updateRes = await WorkBillingRecord.updateMany(
        {
          _id: { $in: stmt.billingRecordIds },
          billingStatus: 'UNBILLED',
          isVoided: { $ne: true },
        },
        {
          $set: {
            billingStatus: 'DRAFT',
            billingStatementId: stmt._id,
            billReferenceNo: stmt.billReferenceNo,
          },
        }
      ).exec();

      if (updateRes.modifiedCount !== chosen.length) {
        // Rollback lock if concurrent collision occurred
        await WorkBillingRecord.updateMany(
          { billingStatementId: stmt._id },
          { $set: { billingStatus: 'UNBILLED', billingStatementId: null, billReferenceNo: null } }
        ).exec();
        await BillingStatement.deleteOne({ _id: stmt._id }).exec();
        const err = new Error('Concurrent billing draft conflict detected. Refresh and try again.');
        (err as any).statusCode = 409;
        throw err;
      }

      await this.refreshDraftStatementTotals(stmt._id);
      const populated = await BillingStatement.findById(stmt._id).lean();

      await BillingAuditLog.create({
        projectId: project._id,
        entityType: 'BILLING_STATEMENT',
        entityId: stmt._id,
        billingStatementId: stmt._id,
        action: 'DRAFT_STATEMENT_CREATED',
        summary: `Created draft statement ${billReferenceNo} (${populated?.totalEntries} lines, ₹${populated?.totalAmountInr})`,
        previousValues: {},
        newValues: { status: 'DRAFT', totalEntries: populated?.totalEntries, totalAmountInr: populated?.totalAmountInr },
        reason: input.notes?.trim() || 'Draft billing statement generated',
        performedById: new mongoose.Types.ObjectId(admin.id),
        performedByName: admin.fullName,
        performedByRole: admin.role,
      });

      return populated;
    });
  }

  public static async finalizeStatement(admin: AuthUserPayload, statementId: string) {
    if (!mongoose.Types.ObjectId.isValid(statementId)) {
      const err = new Error('Invalid statement ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    return KeyedMutex.runExclusive('billing:statements', async () => {
      return runWithOptionalTransaction(async (session) => {
        const stmtQuery = BillingStatement.findById(statementId);
        if (session) stmtQuery.session(session);
        const stmt = await stmtQuery.exec();

        if (!stmt) {
          const err = new Error('Billing statement not found.');
          (err as any).statusCode = 404;
          throw err;
        }
        if (stmt.status === 'FINALIZED') {
          const err = new Error(`Statement ${stmt.billReferenceNo} is already finalized and locked.`);
          (err as any).statusCode = 409;
          throw err;
        }
        if (stmt.status !== 'DRAFT') {
          const err = new Error('Only DRAFT billing statements can be finalized.');
          (err as any).statusCode = 400;
          throw err;
        }

        // Strict duplicate & validation checks before finalizing
        const uniqueEntryIds = new Set(stmt.workEntryIds.map(String));
        if (uniqueEntryIds.size !== stmt.workEntryIds.length || stmt.workEntryIds.length === 0) {
          const err = new Error('Draft statement contains zero or duplicate work entries.');
          (err as any).statusCode = 400;
          throw err;
        }

        const [entries, recs, otherFinalized, activities, teamLeads] = await Promise.all([
          DailyWorkEntry.find({ _id: { $in: stmt.workEntryIds } }).session(session).lean(),
          WorkBillingRecord.find({ billingStatementId: stmt._id, billingStatus: 'DRAFT' }).session(session).exec(),
          BillingStatement.find({
            _id: { $ne: stmt._id },
            status: 'FINALIZED',
            workEntryIds: { $in: stmt.workEntryIds },
          })
            .session(session)
            .lean(),
          Activity.find({}).session(session).lean(),
          User.find({ role: 'team_lead' }).select('fullName').session(session).lean(),
        ]);

        if (otherFinalized.length > 0) {
          const err = new Error(
            `One or more work entries are already included in finalized bill ${otherFinalized[0].billReferenceNo}.`
          );
          (err as any).statusCode = 409;
          throw err;
        }

        const entryMap = new Map(entries.map((e: any) => [String(e._id), e]));
        const actMap = new Map(activities.map((a) => [String(a._id), a]));
        const tlMap = new Map(teamLeads.map((u) => [String(u._id), u]));

        if (recs.length === 0 || recs.length !== uniqueEntryIds.size) {
          const err = new Error('Billing records mismatch draft entries; refresh draft before finalizing.');
          (err as any).statusCode = 409;
          throw err;
        }

        const seenLineIds = new Set<string>();
        const frozenLineItems: any[] = [];

        for (const rec of recs) {
          const eid = String(rec.workEntryId);
          if (seenLineIds.has(eid)) {
            const err = new Error(`Duplicate billing line detected for work entry ${eid}.`);
            (err as any).statusCode = 409;
            throw err;
          }
          seenLineIds.add(eid);

          const e = entryMap.get(eid);
          const act = actMap.get(String(rec.activityId));
          if (!e || e.isDeleted) {
            const err = new Error(`Work entry ${eid} is archived/deleted and cannot be finalized.`);
            (err as any).statusCode = 400;
            throw err;
          }
          if (Number(e.actualAchievedQty || 0) <= 0 || e.entryStage !== 'COMPLETED') {
            const err = new Error(`Work entry ${rec.activityShortName} (${e.workDate}) has no submitted actual quantity.`);
            (err as any).statusCode = 400;
            throw err;
          }
          if (
            rec.rateStatusAtCalc !== 'CONFIGURED' ||
            rec.appliedRateInr === null ||
            !rec.appliedRateVersionId ||
            !act ||
            rec.appliedUnit !== act.unit
          ) {
            const err = new Error(
              `Missing or mismatched billing rate for ${rec.activityShortName} (${rec.workDate}). Configure rate first.`
            );
            (err as any).statusCode = 400;
            throw err;
          }

          const prec = getPrecisionForUnit(act.unit as ActivityUnit);
          const qty = roundToPrecision(Number(e.actualAchievedQty), prec);
          const rateInr = Number(rec.appliedRateInr);
          const amountInr = roundCurrency(qty * rateInr);

          frozenLineItems.push({
            workBillingRecordId: rec._id,
            workEntryId: e._id,
            workDate: e.workDate,
            boqSNo: act.boqSNo,
            activityId: act._id,
            activityShortName: act.shortName,
            activityDescription: act.boqDescription,
            teamLeadId: e.teamLeadId,
            teamLeadName: tlMap.get(String(e.teamLeadId))?.fullName || 'Team Lead',
            side: e.side,
            lane: e.lane,
            fromChainageM: Number(e.actualFromChainageM ?? e.fromChainageM),
            toChainageM: Number(e.actualToChainageM ?? e.toChainageM),
            unit: act.unit,
            quantity: qty,
            rateInr,
            amountInr,
            rateVersionId: rec.appliedRateVersionId,
          });
        }

        const finalizedCount = await BillingStatement.countDocuments({ status: 'FINALIZED' }).session(session);
        const monthTag = stmt.periodStartDate.slice(0, 7).replace('-', '');
        const finalRef = `BFHL-BILL-${monthTag}-${String(finalizedCount + 1).padStart(3, '0')}`;
        const finalizedAt = new Date();

        const unitTotals = ALL_UNITS.map((u) => {
          const prec = getPrecisionForUnit(u);
          const uItems = frozenLineItems.filter((li) => li.unit === u);
          return {
            unit: u,
            quantity: roundToPrecision(uItems.reduce((s, i) => s + i.quantity, 0), prec),
            amountInr: roundCurrency(uItems.reduce((s, i) => s + i.amountInr, 0)),
            entryCount: uItems.length,
          };
        });

        stmt.billReferenceNo = finalRef;
        stmt.status = 'FINALIZED';
        stmt.lineItems = frozenLineItems;
        stmt.unitTotals = unitTotals;
        stmt.totalEntries = frozenLineItems.length;
        stmt.totalAmountInr = roundCurrency(frozenLineItems.reduce((s, i) => s + i.amountInr, 0));
        stmt.finalizedById = new mongoose.Types.ObjectId(admin.id);
        stmt.finalizedByName = admin.fullName;
        stmt.finalizedAt = finalizedAt;
        await stmt.save({ session: session || undefined });

        for (const rec of recs) {
          const li = frozenLineItems.find((f) => String(f.workBillingRecordId) === String(rec._id))!;
          rec.billingStatus = 'FINALIZED';
          rec.billReferenceNo = finalRef;
          rec.billableQty = li.quantity;
          rec.calculatedAmountInr = li.amountInr;
          rec.finalizedQty = li.quantity;
          rec.finalizedRateInr = li.rateInr;
          rec.finalizedAmountInr = li.amountInr;
          await rec.save({ session: session || undefined });
        }

        await BillingAuditLog.create(
          [
            {
              projectId: stmt.projectId,
              entityType: 'BILLING_STATEMENT',
              entityId: stmt._id,
              billingStatementId: stmt._id,
              action: 'STATEMENT_FINALIZED',
              summary: `Finalized billing statement ${finalRef} (${stmt.totalEntries} lines, ₹${stmt.totalAmountInr})`,
              previousValues: { status: 'DRAFT' },
              newValues: { status: 'FINALIZED', billReferenceNo: finalRef, totalAmountInr: stmt.totalAmountInr },
              reason: `Period ${stmt.periodStartDate} to ${stmt.periodEndDate} finalized by ${admin.fullName}`,
              performedById: new mongoose.Types.ObjectId(admin.id),
              performedByName: admin.fullName,
              performedByRole: admin.role,
              performedAt: finalizedAt,
            },
          ],
          { session: session || undefined }
        );

        return stmt.toObject();
      });
    });
  }

  public static async cancelDraftStatement(admin: AuthUserPayload, statementId: string) {
    if (!mongoose.Types.ObjectId.isValid(statementId)) {
      const err = new Error('Invalid statement ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    return KeyedMutex.runExclusive('billing:statements', async () => {
      const stmt = await BillingStatement.findById(statementId).exec();
      if (!stmt) {
        const err = new Error('Billing statement not found.');
        (err as any).statusCode = 404;
        throw err;
      }
      if (stmt.status === 'FINALIZED') {
        const err = new Error('Cannot cancel or delete a FINALIZED billing statement.');
        (err as any).statusCode = 409;
        throw err;
      }
      if (stmt.status === 'CANCELLED') return stmt.toObject();

      await WorkBillingRecord.updateMany(
        { billingStatementId: stmt._id, billingStatus: 'DRAFT' },
        { $set: { billingStatus: 'UNBILLED', billingStatementId: null, billReferenceNo: null } }
      ).exec();

      stmt.status = 'CANCELLED';
      await stmt.save();

      await BillingAuditLog.create({
        projectId: stmt.projectId,
        entityType: 'BILLING_STATEMENT',
        entityId: stmt._id,
        billingStatementId: stmt._id,
        action: 'DRAFT_STATEMENT_CANCELLED',
        summary: `Cancelled draft statement ${stmt.billReferenceNo} and released entries back to UNBILLED`,
        previousValues: { status: 'DRAFT' },
        newValues: { status: 'CANCELLED' },
        reason: 'Draft cancelled by Admin',
        performedById: new mongoose.Types.ObjectId(admin.id),
        performedByName: admin.fullName,
        performedByRole: admin.role,
      });

      return stmt.toObject();
    });
  }

  public static async listStatements() {
    const [project, statements] = await Promise.all([
      WorkEntryService.resolveProject(),
      BillingStatement.find({ status: { $in: ['DRAFT', 'FINALIZED'] } })
        .sort({ createdAt: -1 })
        .lean(),
    ]);
    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
      },
      statements,
    };
  }

  public static async previewSelectedEntries(workEntryIds: string[], admin: AuthUserPayload) {
    const uniqueIds = Array.from(
      new Set((workEntryIds || []).map((id) => String(id).trim()).filter(Boolean))
    );
    if (uniqueIds.length === 0) {
      const err = new Error('Select at least one work entry to preview billing statement.');
      (err as any).statusCode = 400;
      throw err;
    }

    await this.reconcilePendingActualEntries(admin);

    const validObjectIds = uniqueIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const [entries, records, activities, teamLeads] = await Promise.all([
      DailyWorkEntry.find({ _id: { $in: validObjectIds } }).lean(),
      WorkBillingRecord.find({ workEntryId: { $in: validObjectIds } }).lean(),
      Activity.find({ isActive: true }).lean(),
      User.find({ role: 'team_lead' }).select('fullName username').lean(),
    ]);

    const entryMap = new Map(entries.map((e: any) => [String(e._id), e]));
    const recMap = new Map(records.map((r: any) => [String(r.workEntryId), r]));
    const actMap = new Map(activities.map((a) => [String(a._id), a]));
    const tlMap = new Map(teamLeads.map((u) => [String(u._id), u]));

    const eligible: any[] = [];
    const exceptions: { workEntryId: string; label: string; reason: string }[] = [];

    for (const reqId of uniqueIds) {
      const e: any = entryMap.get(reqId);
      if (!e) {
        exceptions.push({ workEntryId: reqId, label: reqId, reason: 'WORK_ENTRY_NOT_FOUND' });
        continue;
      }
      if (e.isDeleted) {
        exceptions.push({
          workEntryId: reqId,
          label: `${e.activityShortName} (${e.workDate})`,
          reason: 'ENTRY_DELETED',
        });
        continue;
      }
      const act = actMap.get(String(e.activityId));
      const tl = tlMap.get(String(e.teamLeadId));
      const rec = recMap.get(reqId);
      const isActualStage =
        e.entryStage === 'COMPLETED' ||
        e.actualSubmittedAt !== null ||
        e.status === 'COMPLETED' ||
        e.status === 'PARTIALLY_COMPLETED';

      if (!isActualStage || Number(e.actualAchievedQty || 0) <= 0) {
        exceptions.push({
          workEntryId: reqId,
          label: `${e.activityShortName} (${e.workDate})`,
          reason: !isActualStage ? 'PLANNED_ONLY_NOT_BILLABLE' : 'ZERO_ACTUAL_QUANTITY',
        });
        continue;
      }
      if (!act) {
        exceptions.push({
          workEntryId: reqId,
          label: `${e.activityShortName} (${e.workDate})`,
          reason: 'INACTIVE_OR_MISSING_ACTIVITY',
        });
        continue;
      }
      if (!rec || rec.rateStatusAtCalc === 'RATE_NOT_CONFIGURED' || rec.appliedRateInr === null) {
        exceptions.push({
          workEntryId: reqId,
          label: `#${act.boqSNo} ${act.shortName} (${e.workDate})`,
          reason: 'RATE_NOT_CONFIGURED',
        });
        continue;
      }
      if (rec.appliedUnit !== act.unit) {
        exceptions.push({
          workEntryId: reqId,
          label: `#${act.boqSNo} ${act.shortName} (${e.workDate})`,
          reason: 'UNIT_MISMATCH',
        });
        continue;
      }
      if (rec.billingStatus === 'FINALIZED') {
        exceptions.push({
          workEntryId: reqId,
          label: `#${act.boqSNo} ${act.shortName} (${e.workDate})`,
          reason: `ALREADY_FINALIZED (${rec.billReferenceNo})`,
        });
        continue;
      }
      if (rec.billingStatus === 'DRAFT') {
        exceptions.push({
          workEntryId: reqId,
          label: `#${act.boqSNo} ${act.shortName} (${e.workDate})`,
          reason: `ALREADY_IN_DRAFT (${rec.billReferenceNo})`,
        });
        continue;
      }

      const unit = act.unit as ActivityUnit;
      const prec = getPrecisionForUnit(unit);
      const qty = roundToPrecision(Number(rec.billableQty), prec);
      const rateInr = Number(rec.appliedRateInr);
      const amountInr = roundCurrency(qty * rateInr);

      eligible.push({
        workEntryId: reqId,
        workBillingRecordId: String(rec._id),
        workDate: e.workDate,
        activityId: String(act._id),
        boqSNo: act.boqSNo,
        activityShortName: act.shortName,
        activityDescription: act.boqDescription,
        teamLeadName: tl?.fullName || 'Team Lead',
        side: e.side,
        lane: e.lane,
        fromChainageM: Number(e.actualFromChainageM ?? e.fromChainageM ?? 0),
        toChainageM: Number(e.actualToChainageM ?? e.toChainageM ?? 0),
        unit,
        quantity: qty,
        actualAchievedQty: qty,
        appliedRateInr: rateInr,
        rateInr,
        amountInr,
      });
    }

    const dates = eligible.map((x) => x.workDate).sort();
    const startDate = dates[0] || getIndiaBusinessDateStr();
    const endDate = dates[dates.length - 1] || startDate;

    const unitTotals = ALL_UNITS.map((u) => {
      const prec = getPrecisionForUnit(u);
      const items = eligible.filter((i) => i.unit === u);
      return {
        unit: u,
        quantity: roundToPrecision(items.reduce((s, i) => s + i.quantity, 0), prec),
        amountInr: roundCurrency(items.reduce((s, i) => s + i.amountInr, 0)),
        entryCount: items.length,
      };
    });

    const detailedBoq = await IESubmissionService.buildDetailedBoqStatement({
      lineItemsOverride: eligible,
    });

    return {
      selectedCount: eligible.length,
      dateRange: { startDate, endDate },
      unitTotals,
      totalAmountInr: roundCurrency(eligible.reduce((s, i) => s + i.amountInr, 0)),
      eligible,
      exceptions,
      detailedBoq,
    };
  }

  public static async removeEntryFromDraft(
    admin: AuthUserPayload,
    statementId: string,
    workEntryId: string
  ) {
    if (!mongoose.Types.ObjectId.isValid(statementId) || !mongoose.Types.ObjectId.isValid(workEntryId)) {
      const err = new Error('Invalid statement or work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    return KeyedMutex.runExclusive('billing:statements', async () => {
      const stmt = await BillingStatement.findById(statementId).exec();
      if (!stmt) {
        const err = new Error('Billing statement not found.');
        (err as any).statusCode = 404;
        throw err;
      }
      if (stmt.status !== 'DRAFT') {
        const err = new Error('Entries can only be removed while statement is in DRAFT status.');
        (err as any).statusCode = 409;
        throw err;
      }
      if (stmt.workEntryIds.length <= 1) {
        const err = new Error('Cannot remove the last remaining entry. Cancel the Draft instead.');
        (err as any).statusCode = 400;
        throw err;
      }

      const targetOid = new mongoose.Types.ObjectId(workEntryId);
      await WorkBillingRecord.updateOne(
        { billingStatementId: stmt._id, workEntryId: targetOid, billingStatus: 'DRAFT' },
        { $set: { billingStatus: 'UNBILLED', billingStatementId: null, billReferenceNo: null } }
      ).exec();

      await this.refreshDraftStatementTotals(stmt._id);
      const updated = await BillingStatement.findById(stmt._id).lean();

      await BillingAuditLog.create({
        projectId: stmt.projectId,
        entityType: 'BILLING_STATEMENT',
        entityId: stmt._id,
        workEntryId: targetOid,
        billingStatementId: stmt._id,
        action: 'DRAFT_ENTRY_REMOVED',
        summary: `Removed work entry ${workEntryId} from draft ${stmt.billReferenceNo} before finalization`,
        previousValues: {},
        newValues: { remainingEntries: updated?.totalEntries || 0 },
        reason: 'Removed from draft by Admin prior to finalization',
        performedById: new mongoose.Types.ObjectId(admin.id),
        performedByName: admin.fullName,
        performedByRole: admin.role,
      });

      return this.getStatementById(statementId);
    });
  }

  public static async updateStatementBoqRemarks(
    admin: AuthUserPayload,
    statementId: string,
    boqRemarksByActivity: Record<string, string>
  ) {
    if (!mongoose.Types.ObjectId.isValid(statementId)) {
      const err = new Error('Invalid statement ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const stmt = await BillingStatement.findById(statementId).exec();
    if (!stmt) {
      const err = new Error('Billing statement not found.');
      (err as any).statusCode = 404;
      throw err;
    }
    if (stmt.status === 'FINALIZED' && stmt.ieSubmissionId) {
      const err = new Error('Submitted finalized statements are locked and cannot edit BOQ remarks.');
      (err as any).statusCode = 409;
      throw err;
    }

    const sanitized: Record<string, string> = {};
    for (const [k, v] of Object.entries(boqRemarksByActivity || {})) {
      if (typeof v === 'string' && v.trim()) {
        sanitized[k] = v.trim().slice(0, 300);
      }
    }
    stmt.boqRemarksByActivity = sanitized;
    await stmt.save();

    await BillingAuditLog.create({
      projectId: stmt.projectId,
      entityType: 'BILLING_STATEMENT',
      entityId: stmt._id,
      billingStatementId: stmt._id,
      action: 'STATEMENT_REMARKS_UPDATED',
      summary: `Updated BOQ remarks on statement ${stmt.billReferenceNo}`,
      previousValues: {},
      newValues: { updatedCount: Object.keys(sanitized).length },
      reason: 'BOQ statement remarks updated by Admin',
      performedById: new mongoose.Types.ObjectId(admin.id),
      performedByName: admin.fullName,
      performedByRole: admin.role,
    });

    return this.getStatementById(statementId);
  }

  public static async getStatementById(statementId: string) {
    if (!mongoose.Types.ObjectId.isValid(statementId)) {
      const err = new Error('Invalid statement ID.');
      (err as any).statusCode = 400;
      throw err;
    }
    const [project, statement] = await Promise.all([
      WorkEntryService.resolveProject(),
      BillingStatement.findById(statementId).lean(),
    ]);
    if (!statement) {
      const err = new Error('Billing statement not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    const [detailedBoq, ieBundle] = await Promise.all([
      IESubmissionService.buildDetailedBoqStatement({ statement }),
      statement.ieSubmissionId
        ? IESubmissionService.getSubmissionHistory(String(statement.ieSubmissionId))
        : Promise.resolve(null),
    ]);

    return {
      project: {
        projectCode: project.projectCode,
        name: project.name,
        section: project.section,
        state: project.state,
        corridor: project.corridor,
      },
      statement,
      detailedBoq,
      ieSubmission: ieBundle?.submission || null,
      ieHistory: ieBundle?.history || [],
      ieDocuments: ieBundle?.documents || [],
    };
  }
}
