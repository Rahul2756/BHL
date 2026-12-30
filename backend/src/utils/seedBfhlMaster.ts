import {
  Project,
  Activity,
  ChecklistTemplate,
  IChecklistTemplateItem,
} from '../models';
import {
  BFHL_PROJECT_CONFIG,
  BFHL_BOQ_ACTIVITIES,
  BFHL_RHS_WORK_INTERVALS,
  BFHL_LHS_WORK_INTERVALS,
} from '../data/bfhlBoqSeed';
import { config } from '../config/env';
import { loadBfhlAlignmentPoints } from './chainageGpsVerifier';

const PROVISIONAL_BC_ITEMS: IChecklistTemplateItem[] = [
  {
    itemCode: '1.1',
    section: 'LAYING',
    clauseReference: 'MoRTH Clause 503',
    questionText:
      'Is tack coat sprayed in accordance with Clause 503 of MoRTH standards after cleaning of the underlying layer? (Rate of application, bitumen grade and methodology shall comply.)',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '1.2',
    section: 'LAYING',
    clauseReference: 'MoRTH Clause 507',
    questionText: 'Is the paving BC material as per approved Job Mix Formula (JMF)?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '1.3',
    section: 'LAYING',
    clauseReference: 'MoRTH Table 500-2',
    questionText:
      'Is the required temperature maintained while laying, rolling and beginning compaction of the BC layer as per MoRTH specifications?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '1.4',
    section: 'LAYING',
    clauseReference: 'MoRTH Clause 507',
    questionText: 'Is the required loose thickness of the BC layer maintained?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '2.1',
    section: 'COMPACTION',
    clauseReference: 'Approved Pavement Design',
    questionText:
      'Is the required thickness of compacted BC layer maintained as per approved pavement design?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '2.2',
    section: 'COMPACTION',
    clauseReference: 'MoRTH Clause 507',
    questionText:
      'Are compaction requirements for BC achieved as per standards with required rolling passes?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '2.3',
    section: 'COMPACTION',
    clauseReference: 'Profile & Plan (P&P)',
    questionText:
      'Are the required levels and camber achieved after compaction/rolling on top of Bituminous Concrete?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '3.1',
    section: 'SAFETY',
    clauseReference: 'IRC:SP:55 / Workzone Safety',
    questionText: 'Are adequate workzone traffic safety precautions and signage in place?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
];

const PROVISIONAL_DBM_ITEMS: IChecklistTemplateItem[] = [
  {
    itemCode: '1.1',
    section: 'LAYING',
    clauseReference: 'MoRTH Clauses 502 & 503',
    questionText:
      'Is prime/tack coat sprayed after cleaning of the prepared surface as per MoRTH Clauses 502 and 503?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '1.2',
    section: 'LAYING',
    clauseReference: 'MoRTH Clause 505',
    questionText: 'Is the paving DBM material as per approved Job Mix Formula (JMF)?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '1.3',
    section: 'LAYING',
    clauseReference: 'MoRTH Table 500-2',
    questionText:
      'Is the required temperature maintained while laying, rolling and beginning compaction of the DBM layer?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '1.4',
    section: 'LAYING',
    clauseReference: 'MoRTH Clause 505',
    questionText: 'Is the required loose thickness of the DBM layer maintained?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '2.1',
    section: 'COMPACTION',
    clauseReference: 'MoRTH Clause 505',
    questionText: 'Is the DBM mat free of segregation before compaction?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '2.2',
    section: 'COMPACTION',
    clauseReference: 'Approved Pavement Design',
    questionText:
      'Is the required thickness of compacted layer maintained in each DBM layer as per approved design?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '2.3',
    section: 'COMPACTION',
    clauseReference: 'MoRTH Clause 505',
    questionText:
      'Are compaction requirements for DBM achieved as per standards with required rolling passes?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '2.4',
    section: 'COMPACTION',
    clauseReference: 'Profile & Plan (P&P)',
    questionText:
      'Are the required levels and camber achieved after compaction/rolling on top of DBM?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
  {
    itemCode: '3.1',
    section: 'SAFETY',
    clauseReference: 'IRC:SP:55 / Workzone Safety',
    questionText: 'Are adequate workzone traffic safety precautions and signage in place?',
    requireRemarksOnNo: true,
    requireRemarksOnNa: true,
    requirePhotoOnYes: false,
    requirePhotoOnNo: false,
  },
];

/**
 * Seeds ONLY official BFHL project master configuration, BOQ activities, and
 * provisional checklist templates.
 * NEVER creates fake users or fake production submissions.
 */
export async function ensureBfhlMasterData(): Promise<void> {
  const alignmentPoints = loadBfhlAlignmentPoints();

  await Project.findOneAndUpdate(
    { projectCode: BFHL_PROJECT_CONFIG.projectCode },
    {
      $setOnInsert: {
        projectCode: BFHL_PROJECT_CONFIG.projectCode,
        name: BFHL_PROJECT_CONFIG.name,
        section: BFHL_PROJECT_CONFIG.section,
        state: BFHL_PROJECT_CONFIG.state,
        corridor: BFHL_PROJECT_CONFIG.corridor,
        confirmedSides: BFHL_PROJECT_CONFIG.confirmedSides,
        laneOptions: BFHL_PROJECT_CONFIG.laneOptions,
        laneConfigConfirmed: BFHL_PROJECT_CONFIG.laneConfigConfirmed,
        laneConfigNote: BFHL_PROJECT_CONFIG.laneConfigNote,
        workIntervals: [...BFHL_RHS_WORK_INTERVALS, ...BFHL_LHS_WORK_INTERVALS],
        status: 'active',
      },
      $set: {
        gpsConfig: {
          alignmentAvailable: Array.isArray(alignmentPoints) && alignmentPoints.length > 0,
          maxDistanceM: config.gpsMaxDistanceM,
          maxAccuracyM: config.gpsMaxAccuracyM,
        },
      },
    },
    { upsert: true, new: true }
  );

  for (const act of BFHL_BOQ_ACTIVITIES) {
    await Activity.findOneAndUpdate(
      { code: act.code },
      {
        $setOnInsert: {
          boqRow: act.boqRow,
          boqSNo: act.boqSNo,
          code: act.code,
          shortName: act.shortName,
          rawExcelShortName: act.rawExcelShortName,
          activityType: act.activityType,
          rawExcelActivityType: act.rawExcelActivityType,
          boqParentDescription: act.boqParentDescription || '',
          boqDescription: act.boqDescription,
          unit: act.unit,
          boqTargetQty: act.boqTargetQty,
          unitRate: act.unitRate,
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
          displayOrder: act.displayOrder,
          isActive: true,
        },
      },
      { upsert: true, new: true }
    );
  }

  const defaultSections = [
    { key: 'LAYING' as const, title: 'Laying', subtitle: 'Surface preparation, mix & laying checks' },
    { key: 'COMPACTION' as const, title: 'Compaction', subtitle: 'Rolling passes, thickness & levels' },
    { key: 'SAFETY' as const, title: 'Safety Precautions', subtitle: 'Workzone safety & signage' },
  ];

  await ChecklistTemplate.findOneAndUpdate(
    { templateKey: 'BC' },
    {
      $setOnInsert: {
        templateKey: 'BC',
        title: 'Bituminous Concrete (BC) Quality Inspection Checklist',
        confirmationStatus: 'PROVISIONAL_PENDING_CONFIRMATION',
        confirmationNote:
          'Provisional BC template adapted from MoRTH/reference workflow. Confirm final BFHL BC RAP / BC PMB checklist items before production sign-off.',
        requiresLayerNumber: false,
        sections: defaultSections,
        items: PROVISIONAL_BC_ITEMS,
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );

  await ChecklistTemplate.findOneAndUpdate(
    { templateKey: 'DBM' },
    {
      $setOnInsert: {
        templateKey: 'DBM',
        title: 'Dense Bituminous Macadam (DBM) Quality Inspection Checklist',
        confirmationStatus: 'PROVISIONAL_PENDING_CONFIRMATION',
        confirmationNote:
          'Provisional DBM template adapted from MoRTH/reference workflow. Confirm final BFHL DBM RAP / DBM PMB checklist items before production sign-off.',
        requiresLayerNumber: true,
        sections: defaultSections,
        items: PROVISIONAL_DBM_ITEMS,
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );
}
