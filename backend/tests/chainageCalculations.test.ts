import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import path from 'path';
import { createApp } from '../src/app';
import { Activity, DailyWorkEntry, User } from '../src/models';
import { AuthService } from '../src/services/auth.service';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';
import { parseChainageToMetres } from '../src/validators/workEntry.validator';
import {
  DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH,
  getCoordinatesAtChainage,
  loadBfhlAlignmentPoints,
} from '../src/utils/chainageGpsVerifier';
import {
  computeWorkEntryQuantity,
  evaluateChainageRange,
  getDefaultDepthStrForActivity,
  getDefaultWidthStrForActivity,
  parseChainageInputToMetres,
} from '../../frontend/src/utils/workEntryCalculations';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let tlToken = '';
let prevAlignmentEnv: string | undefined;

describe('BFHL Team Lead Chainage Length, Default Width & Quantity Calculation Suite (Tests A–I)', () => {
  beforeAll(async () => {
    prevAlignmentEnv = process.env.BFHL_ALIGNMENT_FILE_PATH;
    process.env.NODE_ENV = 'test';
    process.env.BFHL_ALIGNMENT_FILE_PATH = path.resolve(
      __dirname,
      '../..',
      DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH
    );
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri('bfhl_chainage_calc_test'));
    await ensureBfhlMasterData();

    const pwHash = await AuthService.hashPassword('CalcTest@2026');
    await User.create({
      fullName: 'Calculation Test Lead',
      username: 'calc.lead',
      email: 'calc.lead@bfhl.test',
      passwordHash: pwHash,
      role: 'team_lead',
      status: 'active',
    });

    app = createApp();
    tlToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ usernameOrEmail: 'calc.lead', password: 'CalcTest@2026' })
    ).body.data.token;
  });

  afterAll(async () => {
    if (prevAlignmentEnv === undefined) delete process.env.BFHL_ALIGNMENT_FILE_PATH;
    else process.env.BFHL_ALIGNMENT_FILE_PATH = prevAlignmentEnv;
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('Test A: Parses 192000 & 193000 as canonical metres (1000 m), rejects out-of-corridor & zero/negative lengths', () => {
    expect(parseChainageInputToMetres('192000')).toBe(192000);
    expect(parseChainageInputToMetres('193000')).toBe(193000);
    expect(parseChainageInputToMetres('192+000')).toBe(192000);
    expect(parseChainageInputToMetres('Ch. 193+000')).toBe(193000);
    expect(parseChainageToMetres('192000')).toBe(192000);
    expect(parseChainageToMetres('193000')).toBe(193000);

    const evalForward = evaluateChainageRange('192000', '193000', 191700, 292300);
    expect(evalForward.fromM).toBe(192000);
    expect(evalForward.toM).toBe(193000);
    expect(evalForward.absLengthM).toBe(1000);
    expect(evalForward.fromFormatted).toBe('Ch. 192+000');
    expect(evalForward.toFormatted).toBe('Ch. 193+000');
    expect(evalForward.isValidRange).toBe(true);
    expect(evalForward.errorMessage).toBeNull();

    // Reverse / negative direction rejected
    const evalReverse = evaluateChainageRange('193000', '192000', 191700, 292300);
    expect(evalReverse.isValidRange).toBe(false);
    expect(evalReverse.isZeroOrNegativeLength).toBe(true);

    // Zero-length rejected
    const evalZero = evaluateChainageRange('192000', '192000', 191700, 292300);
    expect(evalZero.isValidRange).toBe(false);

    // Out-of-corridor rejected
    const evalOut = evaluateChainageRange('190000', '193000', 191700, 292300);
    expect(evalOut.isValidRange).toBe(false);
    expect(evalOut.isOutOfCorridor).toBe(true);
  });

  it('Test B & Test C: AREA_L_W defaults width to 3.5 m -> 3500 Sqmt, and updating width to 4 m -> 4000 Sqmt', async () => {
    const millingAct: any = await Activity.findOne({ code: 'MILLING_1' }).lean();
    expect(millingAct).toBeTruthy();
    expect(getDefaultWidthStrForActivity(millingAct)).toBe('3.5');

    const res35 = computeWorkEntryQuantity(millingAct, {
      lengthM: 1000,
      widthM: Number(getDefaultWidthStrForActivity(millingAct)),
    });
    expect(res35.quantity).toBe(3500);
    expect(res35.isAutoFormulaApplied).toBe(true);

    const res40 = computeWorkEntryQuantity(millingAct, {
      lengthM: 1000,
      widthM: 4,
    });
    expect(res40.quantity).toBe(4000);
  });

  it('Test F, G & H: Enforces confirmed VOLUME_L_W_D, preserves DIRECT_QTY, and avoids invented formulas on PENDING_CONFIRMATION', async () => {
    const bcPmb: any = await Activity.findOne({ shortName: 'BC PMB' }).lean();
    const dbmPending: any = await Activity.findOne({ code: 'DBM' }).lean();
    const subgradePending: any = await Activity.findOne({
      shortName: 'Construction of Subgrade and Earthen Shoulders',
    }).lean();
    const cementDirect: any = await Activity.findOne({ shortName: 'Cement' }).lean();

    // Test F: Confirmed VOLUME_L_W_D (BC PMB) uses Length x Width x Depth
    expect(bcPmb.measurementRuleStatus).toBe('CONFIRMED_BY_BOQ');
    expect(getDefaultDepthStrForActivity(bcPmb)).toBe('0.03');
    expect(getDefaultWidthStrForActivity(bcPmb)).toBe(''); // Does not force 3.5 on VOLUME_L_W_D
    const bcCalc = computeWorkEntryQuantity(bcPmb, {
      lengthM: 1000,
      widthM: 7,
      depthM: 0.03,
    });
    expect(bcCalc.quantity).toBe(210);
    expect(bcCalc.isAutoFormulaApplied).toBe(true);
    expect(bcCalc.isPendingRuleWarning).toBe(false);

    // Test H: PENDING_CONFIRMATION activity does NOT invent width/depth or assume automatic formula
    expect(dbmPending.measurementRuleStatus).toBe('PENDING_CONFIRMATION');
    expect(getDefaultWidthStrForActivity(subgradePending)).toBe('');
    expect(getDefaultDepthStrForActivity(dbmPending)).toBe('');
    const pendingNoDims = computeWorkEntryQuantity(dbmPending, { lengthM: 1000 });
    expect(pendingNoDims.isPendingRuleWarning).toBe(true);
    expect(pendingNoDims.isAutoFormulaApplied).toBe(false);
    expect(pendingNoDims.quantity).toBeNull();

    // Test G: DIRECT_QTY (Cement) retains manual quantity workflow
    expect(getDefaultWidthStrForActivity(cementDirect)).toBe('');
    const directRes = computeWorkEntryQuantity(cementDirect, {
      lengthM: 1000,
      enteredQty: 42.5,
    });
    expect(directRes.usesManualEntry).toBe(true);
    expect(directRes.quantity).toBe(42.5);
  });

  it('Test I: Backend persists Morning Planned (192000->193000, 1000m x 3.5m = 3500 Sqmt) and Evening Actual (800m x 4m = 3200 Sqmt)', async () => {
    const millingAct: any = await Activity.findOne({ code: 'MILLING_1' }).lean();

    const createRes = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-17',
        activityId: millingAct._id.toString(),
        side: 'LHS',
        lane: 'F/L',
        fromChainageM: '192000',
        toChainageM: '193000',
        plannedWidthM: 3.5,
        plannedQty: 3500,
        entryStage: 'BEFORE',
        status: 'PLANNED',
      });
    expect(createRes.status).toBe(201);
    const created = createRes.body.data.entry;
    expect(created.plannedFromChainageM).toBe(192000);
    expect(created.plannedToChainageM).toBe(193000);
    expect(created.plannedLengthM).toBe(1000);
    expect(created.plannedWidthM).toBe(3.5);
    expect(created.plannedQty).toBe(3500);

    // Reject zero/negative length or out-of-corridor at API level
    const invalidLen = await request(app)
      .post('/api/work-entries')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        workDate: '2026-12-17',
        activityId: millingAct._id.toString(),
        side: 'RHS',
        lane: 'F/L',
        fromChainageM: 193000,
        toChainageM: 192000,
        plannedWidthM: 3.5,
        plannedQty: 3500,
      });
    expect(invalidLen.status).toBe(400);

    // Attach verified live BEFORE & AFTER photos using CSV alignment coordinates for 192+000 -> 192+800
    const pts = loadBfhlAlignmentPoints(process.env.BFHL_ALIGNMENT_FILE_PATH, { allowDefaultCsvInTest: true })!;
    const photoPt = getCoordinatesAtChainage(192400, pts)!;
    const bUp = await request(app)
      .post(`/api/work-entries/${created._id}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'BEFORE')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Milling Width')
      .field('latitude', String(photoPt.lat))
      .field('longitude', String(photoPt.lon))
      .field('accuracyM', '15')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'calc_before.jpg');
    expect(bUp.status).toBe(201);

    const aUp = await request(app)
      .post(`/api/work-entries/${created._id}/photos`)
      .set('Authorization', `Bearer ${tlToken}`)
      .field('photoType', 'AFTER')
      .field('captureSource', 'LIVE_CAMERA')
      .field('evidenceCategory', 'Surface Condition')
      .field('latitude', String(photoPt.lat))
      .field('longitude', String(photoPt.lon))
      .field('accuracyM', '15')
      .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 3, 4]), 'calc_after.jpg');
    expect(aUp.status).toBe(201);

    // Submit Evening Actual: 192000 -> 192800 (800 m) x 4 m = 3200 Sqmt (does NOT copy morning 3500)
    const updateRes = await request(app)
      .put(`/api/work-entries/${created._id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({
        entryStage: 'COMPLETED',
        actualFromChainageM: '192000',
        actualToChainageM: '192800',
        actualWidthM: 4,
        actualAchievedQty: 3200,
      });
    expect(updateRes.status).toBe(200);
    const updated = await DailyWorkEntry.findById(created._id).lean();
    expect(updated?.actualFromChainageM).toBe(192000);
    expect(updated?.actualToChainageM).toBe(192800);
    expect(updated?.actualLengthM).toBe(800);
    expect(updated?.actualWidthM).toBe(4);
    expect(updated?.actualAchievedQty).toBe(3200);
    expect(updated?.pendingQty).toBe(300); // 3500 planned - 3200 actual
  });
});
