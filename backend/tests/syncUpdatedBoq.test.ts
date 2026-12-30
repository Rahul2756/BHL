import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Activity, ActivityRate, Project, RateHistory, User } from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';
import { syncUpdatedBoqMaster } from '../src/utils/syncUpdatedBoq';

let mongod: MongoMemoryServer;

describe('BFHL UpdatedBOQ01 Idempotent Master Synchronization', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_boq_sync_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('SyncTest@2026');
    const admin = await User.create({
      fullName: 'Sync Admin',
      username: 'sync.admin',
      email: 'sync.admin@bfhl.test',
      passwordHash: pwHash,
      role: 'admin',
      status: 'active',
    });

    const project = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    const millingAct = await Activity.findOne({ code: 'MILLING_1' }).lean();
    const ctbGrid = await Activity.findOne({ code: 'CTB_FIBRE_GRID' });
    if (!project || !millingAct || !ctbGrid) throw new Error('Master seed missing');

    // Simulate pre-update description on CTB Fibre Grid & existing Billing Rate Master override
    ctbGrid.boqDescription = 'Old outdated CTB Fibre Grid description before UpdatedBOQ01..xlsx sync';
    await ctbGrid.save();

    const rateDoc = await ActivityRate.create({
      projectId: project._id,
      activityId: millingAct._id,
      boqSNo: millingAct.boqSNo,
      activityShortName: millingAct.shortName,
      unit: millingAct.unit,
      rateInr: 80,
      effectiveFromDate: '2026-12-17',
      versionNumber: 1,
      rateStatus: 'ACTIVE',
      createdById: admin._id,
      createdByName: admin.fullName,
      updatedById: admin._id,
      updatedByName: admin.fullName,
    });

    await RateHistory.create({
      projectId: project._id,
      activityId: millingAct._id,
      boqSNo: millingAct.boqSNo,
      activityShortName: millingAct.shortName,
      unit: millingAct.unit,
      action: 'CREATED',
      previousRateInr: null,
      newRateInr: 80,
      previousEffectiveDate: null,
      newEffectiveDate: '2026-12-17',
      previousRateVersionId: null,
      newRateVersionId: rateDoc._id,
      changedById: admin._id,
      changedByName: admin.fullName,
      changedByRole: 'admin',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('1. Synchronizes updated BOQ without duplicates and preserves existing Billing Rate Master & history', async () => {
    const first = await syncUpdatedBoqMaster();

    expect(first.projectsCount).toBe(1);
    expect(first.activeActivitiesCount).toBe(24);
    expect(first.deleted20dActiveCount).toBe(0);
    expect(first.duplicateActivityCodes).toHaveLength(0);
    expect(first.duplicateActivityBoqSNos).toHaveLength(0);
    expect(first.intervalsTotalCount).toBe(50);
    expect(first.rhsIntervalsCount).toBe(24);
    expect(first.rhsTotalLengthM).toBe(5700);
    expect(first.lhsIntervalsCount).toBe(26);
    expect(first.lhsTotalLengthM).toBe(1000);
    expect(first.combinedIntervalsLengthM).toBe(6700);
    expect(first.duplicateIntervalKeys).toHaveLength(0);
    expect(first.unitTargetTotals).toEqual({ Sqmt: 522594, Cum: 95181.75, MT: 9158 });
    expect(first.boqBaseTotalBeforeGstInr).toBe(293522024.25);

    expect(first.changedActivities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'CTB_FIBRE_GRID', changedFields: ['boqDescription'] }),
      ])
    );

    const allActs = await Activity.find({ isActive: true }).lean();
    expect(allActs.filter((a) => a.activityType === 'Main')).toHaveLength(16);
    expect(allActs.filter((a) => a.activityType === 'Miscellaneous')).toHaveLength(8);

    const act10 = allActs.find((a) => a.boqSNo === '10');
    expect(act10?.shortName).toBe('High-Performance Horizontal Drainage Geocomposite above GSB');
    expect(act10?.activityType).toBe('Main');
    expect(act10?.unit).toBe('Sqmt');
    expect(act10?.boqTargetQty).toBe(68400);
    expect(act10?.unitRate).toBe(100);

    const act11 = allActs.find((a) => a.boqSNo === '11');
    expect(act11?.shortName).toBe('CTB');
    expect(act11?.activityType).toBe('Main');
    expect(act11?.unit).toBe('Cum');
    expect(act11?.boqTargetQty).toBe(16416);
    expect(act11?.unitRate).toBe(2700);

    const act12 = allActs.find((a) => a.boqSNo === '12');
    expect(act12?.shortName).toBe('Glass Fibre Grid over CTB');
    expect(act12?.activityType).toBe('Main');
    expect(act12?.unit).toBe('Sqmt');
    expect(act12?.boqTargetQty).toBe(51300);
    expect(act12?.unitRate).toBe(115);

    const act16 = allActs.find((a) => a.boqSNo === '16');
    expect(act16?.shortName).toBe('DBM RAP');
    expect(act16?.activityType).toBe('Main');
    expect(act16?.unit).toBe('Cum');
    expect(act16?.boqTargetQty).toBe(6346.4);
    expect(act16?.unitRate).toBe(8800);

    const act17 = allActs.find((a) => a.boqSNo === '17');
    expect(act17?.shortName).toBe('DBM PMB');
    expect(act17?.activityType).toBe('Main');
    expect(act17?.unit).toBe('Cum');
    expect(act17?.boqTargetQty).toBe(1586.6);
    expect(act17?.unitRate).toBe(9300);
    expect(act16!.displayOrder).toBeLessThan(act17!.displayOrder);

    // Billing Rate Master rate (80) preserved and difference against BOQ rate (86) reported
    expect(first.billingRateMasterDifferences).toEqual([
      {
        boqSNo: '1A',
        shortName: '1A – Milling: Up to a depth of 100 mm',
        unit: 'Sqmt',
        boqContractRateInr: 86,
        billingRateMasterInr: 80,
        differenceInr: -6,
      },
    ]);

    const preservedRate = await ActivityRate.findOne({ boqSNo: '1A', rateStatus: 'ACTIVE' }).lean();
    expect(preservedRate?.rateInr).toBe(80);
    expect(await RateHistory.countDocuments({})).toBe(1);
  });

  it('2. Is strictly idempotent when executed multiple times', async () => {
    const second = await syncUpdatedBoqMaster();
    expect(second.projectsCount).toBe(1);
    expect(second.activeActivitiesCount).toBe(24);
    expect(second.intervalsTotalCount).toBe(50);
    expect(second.changedActivities).toHaveLength(0);
  });
});
