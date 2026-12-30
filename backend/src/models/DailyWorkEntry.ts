import mongoose, { Schema, Document, Model } from 'mongoose';
import { BFHL_PROJECT_CONFIG, ActivityTypeCategory, ActivityUnit, MeasurementFormula } from '../data/bfhlBoqSeed';
import { calculateActivityQuantity, formatChainageKmText, roundToPrecision, getPrecisionForUnit } from '../utils/quantityCalculator';

export const BFHL_CORRIDOR_MIN_CHAINAGE_M = BFHL_PROJECT_CONFIG.corridor.startChainageM; // 191700
export const BFHL_CORRIDOR_MAX_CHAINAGE_M = BFHL_PROJECT_CONFIG.corridor.endChainageM;   // 292300

export type WorkEntryStatus = 'PLANNED' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'PENDING';
export type WorkEntrySource = 'TEAM_LEAD_INPUT' | 'EXCEL_IMPORT' | 'ADMIN_CORRECTION';

export interface IGpsCoordinates {
  latitude: number;
  longitude: number;
}

export interface IDailyWorkEntry {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  teamLeadId: mongoose.Types.ObjectId;
  createdById: mongoose.Types.ObjectId;
  workDate: string; // YYYY-MM-DD (IST)
  source: WorkEntrySource;
  sourceTeamLeadLabel?: string | null;
  dprActivityLabel?: string | null;
  thicknessMm?: number | null;
  importBatchId?: mongoose.Types.ObjectId | null;
  sourceFileName?: string | null;
  sourceFileHash?: string | null;
  sourceSheetName?: string | null;
  sourceRowNumber?: number | null;
  importBusinessKey?: string | null;
  rfiId?: mongoose.Types.ObjectId | null;
  rfiNumber?: string | null;
  // Future Admin WBS placeholder only (never assigned in Team Lead workflow)
  wbsCode?: string | null;
  reconciliationStatus?: 'UNAMBIGUOUS' | 'OVERLAPS_TEAM_LEAD' | 'OVERLAPS_EXCEL' | 'RESOLVED_BY_ADMIN';
  quantityWarning?: string | null;
  activityId: mongoose.Types.ObjectId;
  activityType: ActivityTypeCategory;
  activityShortName: string;
  boqSNo: string;
  boqDescription: string;
  unit: ActivityUnit;
  measurementFormula: MeasurementFormula;
  side: string;
  lane: string;

  // Canonical location & execution fields
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  widthM?: number | null;
  depthM?: number | null;
  achievedToday: number;
  entryStage: 'BEFORE' | 'COMPLETED';
  status: WorkEntryStatus;

  // Morning Planned Work
  plannedFromChainageM: number;
  plannedToChainageM: number;
  plannedLengthM: number;
  plannedWidthM?: number | null;
  plannedDepthM?: number | null;
  plannedQty: number;
  plannedRemarks?: string;
  plannedSubmittedAt?: Date;

  // Evening Actual Work
  actualFromChainageM?: number | null;
  actualToChainageM?: number | null;
  actualLengthM?: number | null;
  actualWidthM?: number | null;
  actualDepthM?: number | null;
  actualAchievedQty?: number | null;
  actualRemarks?: string;
  actualSubmittedAt?: Date | null;

  // Computed Progress Metrics
  pendingQty: number;
  achievementPercent: number;
  calculatedQty?: number | null;
  varianceQty?: number | null;
  remarks?: string;

  // GPS Summary
  hasGps: boolean;
  gpsCoordinates?: IGpsCoordinates | null;

  // Checklist Integration
  hasCompletedChecklist: boolean;
  checklistId?: mongoose.Types.ObjectId | null;
  checklistRevisedAfterCompletion?: boolean;
  checklistLastRevisedAt?: Date | null;
  checklistLastRevisedById?: mongoose.Types.ObjectId | null;
  requiresQARecheck?: boolean;
  qaRecheckNotice?: string | null;

  // Audit & Soft Delete
  editCount: number;
  lastEditedById?: mongoose.Types.ObjectId | null;
  lastEditedAt?: Date | null;
  isDeleted: boolean;
  deletedAt?: Date | null;
  deletedById?: mongoose.Types.ObjectId | null;
  deletionReason?: string | null;

  createdAt: Date;
  updatedAt: Date;

  // Virtuals
  fromChainageText?: string;
  toChainageText?: string;
  plannedFromChainageText?: string;
  plannedToChainageText?: string;
  actualFromChainageText?: string;
  actualToChainageText?: string;
}

export interface DailyWorkEntryModel extends Model<IDailyWorkEntry> {
  getConflictingLanes(lane: string): string[];
  findOverlapConflict(params: {
    workDate: string;
    side: string;
    lane: string;
    activityId: mongoose.Types.ObjectId | string;
    fromChainageM: number;
    toChainageM: number;
    excludeId?: mongoose.Types.ObjectId | string;
  }): Promise<DailyWorkEntryDocument | null>;
}

export type DailyWorkEntryDocument = Document<unknown, object, IDailyWorkEntry> & IDailyWorkEntry;

const GpsCoordinatesSchema = new Schema<IGpsCoordinates>(
  {
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
  },
  { _id: false }
);

const DailyWorkEntrySchema = new Schema<IDailyWorkEntry, DailyWorkEntryModel>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    teamLeadId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    createdById: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    workDate: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Work date must follow YYYY-MM-DD'],
      index: true,
    },
    source: {
      type: String,
      enum: ['TEAM_LEAD_INPUT', 'EXCEL_IMPORT', 'ADMIN_CORRECTION'],
      default: 'TEAM_LEAD_INPUT',
      index: true,
    },
    sourceTeamLeadLabel: { type: String, default: null, trim: true },
    dprActivityLabel: { type: String, default: null, trim: true },
    thicknessMm: { type: Number, default: null },
    importBatchId: { type: Schema.Types.ObjectId, ref: 'ExcelImportBatch', default: null, index: true },
    sourceFileName: { type: String, default: null, trim: true },
    sourceFileHash: { type: String, default: null, trim: true },
    sourceSheetName: { type: String, default: null, trim: true },
    sourceRowNumber: { type: Number, default: null },
    importBusinessKey: { type: String, default: null, trim: true, index: true },
    rfiId: { type: Schema.Types.ObjectId, ref: 'Rfi', default: null, index: true },
    rfiNumber: { type: String, default: null, trim: true },
    wbsCode: { type: String, default: null, trim: true },
    reconciliationStatus: {
      type: String,
      enum: ['UNAMBIGUOUS', 'OVERLAPS_TEAM_LEAD', 'OVERLAPS_EXCEL', 'RESOLVED_BY_ADMIN'],
      default: 'UNAMBIGUOUS',
    },
    quantityWarning: { type: String, default: null, trim: true },
    activityId: { type: Schema.Types.ObjectId, ref: 'Activity', required: true, index: true },
    activityType: { type: String, required: true, enum: ['Main', 'Miscellaneous'] },
    activityShortName: { type: String, required: true, trim: true, index: true },
    boqSNo: { type: String, required: true, trim: true },
    boqDescription: { type: String, required: true },
    unit: { type: String, required: true, enum: ['Sqmt', 'Cum', 'MT'] },
    measurementFormula: {
      type: String,
      required: true,
      enum: ['AREA_L_W', 'VOLUME_L_W_D', 'DIRECT_QTY'],
    },
    side: { type: String, required: true, trim: true, index: true },
    lane: { type: String, required: true, trim: true },

    fromChainageM: {
      type: Number,
      required: true,
      validate: [
        { validator: Number.isInteger, message: 'From Chainage must be an integer metre value' },
        {
          validator: (v: number) =>
            v >= BFHL_CORRIDOR_MIN_CHAINAGE_M && v <= BFHL_CORRIDOR_MAX_CHAINAGE_M,
          message: `From Chainage ({VALUE}m) must be within BFHL NH-12 corridor (${BFHL_CORRIDOR_MIN_CHAINAGE_M}m to ${BFHL_CORRIDOR_MAX_CHAINAGE_M}m)`,
        },
      ],
    },
    toChainageM: {
      type: Number,
      required: true,
      validate: [
        { validator: Number.isInteger, message: 'To Chainage must be an integer metre value' },
        {
          validator: (v: number) =>
            v >= BFHL_CORRIDOR_MIN_CHAINAGE_M && v <= BFHL_CORRIDOR_MAX_CHAINAGE_M,
          message: `To Chainage ({VALUE}m) must be within BFHL NH-12 corridor (${BFHL_CORRIDOR_MIN_CHAINAGE_M}m to ${BFHL_CORRIDOR_MAX_CHAINAGE_M}m)`,
        },
        {
          validator: function (this: IDailyWorkEntry, v: number) {
            return v > this.fromChainageM;
          },
          message: 'To Chainage must be strictly greater than From Chainage',
        },
      ],
    },
    lengthM: { type: Number, min: [1, 'Work length must be at least 1 metre'] },
    widthM: { type: Number, default: null },
    depthM: { type: Number, default: null },
    achievedToday: { type: Number, default: 0, min: 0 },
    entryStage: { type: String, enum: ['BEFORE', 'COMPLETED'], default: 'BEFORE', index: true },
    status: {
      type: String,
      enum: ['PLANNED', 'PARTIALLY_COMPLETED', 'COMPLETED', 'PENDING'],
      default: 'PLANNED',
      index: true,
    },

    // Morning Planned
    plannedFromChainageM: { type: Number, required: true },
    plannedToChainageM: { type: Number, required: true },
    plannedLengthM: { type: Number, required: true },
    plannedWidthM: { type: Number, default: null },
    plannedDepthM: { type: Number, default: null },
    plannedQty: { type: Number, default: 0, min: 0 },
    plannedRemarks: { type: String, default: '', trim: true, maxlength: 500 },
    plannedSubmittedAt: { type: Date, default: Date.now },

    // Evening Actual
    actualFromChainageM: { type: Number, default: null },
    actualToChainageM: { type: Number, default: null },
    actualLengthM: { type: Number, default: null },
    actualWidthM: { type: Number, default: null },
    actualDepthM: { type: Number, default: null },
    actualAchievedQty: { type: Number, default: 0, min: 0 },
    actualRemarks: { type: String, default: '', trim: true, maxlength: 500 },
    actualSubmittedAt: { type: Date, default: null },

    // Computed Metrics
    pendingQty: { type: Number, default: 0 },
    achievementPercent: { type: Number, default: 0 },
    calculatedQty: { type: Number, default: null },
    varianceQty: { type: Number, default: null },
    remarks: { type: String, default: '', trim: true, maxlength: 500 },

    hasGps: { type: Boolean, default: false },
    gpsCoordinates: { type: GpsCoordinatesSchema, default: null },

    // Checklist
    hasCompletedChecklist: { type: Boolean, default: false, index: true },
    checklistId: { type: Schema.Types.ObjectId, ref: 'QualityInspectionChecklist', default: null },
    checklistRevisedAfterCompletion: { type: Boolean, default: false },
    checklistLastRevisedAt: { type: Date, default: null },
    checklistLastRevisedById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    requiresQARecheck: { type: Boolean, default: false },
    qaRecheckNotice: { type: String, default: null },

    // Audit & Soft Delete
    editCount: { type: Number, default: 0, min: 0 },
    lastEditedById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    lastEditedAt: { type: Date, default: null },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    deletionReason: { type: String, default: null, trim: true },
  },
  {
    timestamps: true,
    collection: 'daily_work_entries',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

DailyWorkEntrySchema.virtual('fromChainageText').get(function (this: IDailyWorkEntry) {
  return typeof this.fromChainageM === 'number' ? formatChainageKmText(this.fromChainageM) : '';
});
DailyWorkEntrySchema.virtual('toChainageText').get(function (this: IDailyWorkEntry) {
  return typeof this.toChainageM === 'number' ? formatChainageKmText(this.toChainageM) : '';
});
DailyWorkEntrySchema.virtual('plannedFromChainageText').get(function (this: IDailyWorkEntry) {
  return typeof this.plannedFromChainageM === 'number'
    ? formatChainageKmText(this.plannedFromChainageM)
    : '';
});
DailyWorkEntrySchema.virtual('plannedToChainageText').get(function (this: IDailyWorkEntry) {
  return typeof this.plannedToChainageM === 'number'
    ? formatChainageKmText(this.plannedToChainageM)
    : '';
});
DailyWorkEntrySchema.virtual('actualFromChainageText').get(function (this: IDailyWorkEntry) {
  return typeof this.actualFromChainageM === 'number'
    ? formatChainageKmText(this.actualFromChainageM)
    : '';
});
DailyWorkEntrySchema.virtual('actualToChainageText').get(function (this: IDailyWorkEntry) {
  return typeof this.actualToChainageM === 'number'
    ? formatChainageKmText(this.actualToChainageM)
    : '';
});

DailyWorkEntrySchema.methods.recalculateMetrics = function (this: IDailyWorkEntry) {
  const precision = getPrecisionForUnit(this.unit);

  if (typeof this.plannedFromChainageM === 'number' && typeof this.plannedToChainageM === 'number') {
    this.plannedLengthM = Math.max(0, this.plannedToChainageM - this.plannedFromChainageM);
  }

  if (
    typeof this.actualFromChainageM === 'number' &&
    typeof this.actualToChainageM === 'number' &&
    this.actualToChainageM > this.actualFromChainageM
  ) {
    this.actualLengthM = this.actualToChainageM - this.actualFromChainageM;
    this.fromChainageM = this.actualFromChainageM;
    this.toChainageM = this.actualToChainageM;
    this.lengthM = this.actualLengthM;
  } else {
    this.fromChainageM = this.plannedFromChainageM;
    this.toChainageM = this.plannedToChainageM;
    this.lengthM = this.plannedLengthM;
  }

  if (typeof this.actualWidthM === 'number' && this.actualWidthM > 0) {
    this.widthM = this.actualWidthM;
  } else if (typeof this.plannedWidthM === 'number' && this.plannedWidthM > 0) {
    this.widthM = this.plannedWidthM;
  }

  if (typeof this.actualDepthM === 'number' && this.actualDepthM > 0) {
    this.depthM = this.actualDepthM;
  } else if (typeof this.thicknessMm === 'number' && this.thicknessMm > 0) {
    this.depthM = Number((this.thicknessMm / 1000).toFixed(4));
  } else if (typeof this.plannedDepthM === 'number' && this.plannedDepthM > 0) {
    this.depthM = this.plannedDepthM;
  }

  if (this.source === 'EXCEL_IMPORT') {
    const excelCalc = calculateActivityQuantity({
      formula: this.measurementFormula,
      unit: this.unit,
      lengthM: this.actualLengthM ?? this.lengthM,
      widthM: this.actualWidthM ?? this.widthM,
      depthM:
        typeof this.thicknessMm === 'number' && this.thicknessMm > 0
          ? this.thicknessMm / 1000
          : this.actualDepthM ?? this.depthM,
      enteredQty: this.actualAchievedQty,
    });
    this.calculatedQty = excelCalc.quantity;

    let actual =
      typeof this.actualAchievedQty === 'number' && this.actualAchievedQty >= 0
        ? this.actualAchievedQty
        : typeof this.achievedToday === 'number'
        ? this.achievedToday
        : 0;
    if (actual === 0 && excelCalc.quantity !== null && excelCalc.quantity > 0) {
      actual = excelCalc.quantity;
    }

    actual = roundToPrecision(actual, precision);
    this.achievedToday = actual;
    this.actualAchievedQty = actual;
    this.entryStage = 'COMPLETED';
    // Historical DPR Excel imports do not invent Morning Planned entries unless explicitly provided
    const explicitPlan =
      typeof this.plannedQty === 'number' && this.plannedQty > 0
        ? roundToPrecision(this.plannedQty, precision)
        : 0;
    this.plannedQty = explicitPlan;
    this.pendingQty = explicitPlan > 0 ? roundToPrecision(Math.max(0, explicitPlan - actual), precision) : 0;
    this.achievementPercent = actual > 0 ? 100 : 0;
    this.status = 'COMPLETED';
    this.varianceQty =
      typeof this.calculatedQty === 'number'
        ? roundToPrecision(actual - this.calculatedQty, precision)
        : null;
    return;
  }

  const plannedCalc = calculateActivityQuantity({
    formula: this.measurementFormula,
    unit: this.unit,
    lengthM: this.plannedLengthM,
    widthM: this.plannedWidthM,
    depthM: this.plannedDepthM,
    enteredQty: this.plannedQty,
  });

  if (this.measurementFormula !== 'DIRECT_QTY' && plannedCalc.quantity !== null) {
    if (!this.plannedQty || this.plannedQty <= 0) {
      this.plannedQty = plannedCalc.quantity;
    } else {
      this.plannedQty = roundToPrecision(this.plannedQty, precision);
    }
  } else if (typeof this.plannedQty === 'number') {
    this.plannedQty = roundToPrecision(this.plannedQty, precision);
  }

  const actualCalc = calculateActivityQuantity({
    formula: this.measurementFormula,
    unit: this.unit,
    lengthM: this.actualLengthM ?? this.lengthM,
    widthM: this.actualWidthM ?? this.widthM,
    depthM: this.actualDepthM ?? this.depthM,
    enteredQty: this.actualAchievedQty,
  });
  this.calculatedQty = actualCalc.quantity;

  const isActualStage =
    this.entryStage === 'COMPLETED' ||
    this.actualSubmittedAt !== null ||
    this.status === 'COMPLETED' ||
    this.status === 'PARTIALLY_COMPLETED';

  if (isActualStage) {
    let actual =
      typeof this.actualAchievedQty === 'number' && this.actualAchievedQty >= 0
        ? this.actualAchievedQty
        : typeof this.achievedToday === 'number'
        ? this.achievedToday
        : 0;

    if (actual === 0 && actualCalc.quantity !== null && actualCalc.quantity > 0) {
      actual = actualCalc.quantity;
    }

    actual = roundToPrecision(actual, precision);
    this.achievedToday = actual;
    this.actualAchievedQty = actual;
    this.entryStage = 'COMPLETED';

    const planned = this.plannedQty > 0 ? this.plannedQty : actual;
    this.plannedQty = roundToPrecision(planned, precision);
    this.pendingQty = roundToPrecision(Math.max(0, planned - actual), precision);
    this.achievementPercent =
      planned > 0 ? Math.min(100, roundToPrecision((actual / planned) * 100, 2)) : actual > 0 ? 100 : 0;

    if (actual >= planned && planned > 0) {
      this.status = 'COMPLETED';
    } else if (actual > 0) {
      this.status = 'PARTIALLY_COMPLETED';
    } else {
      this.status = 'PENDING';
    }

    this.varianceQty =
      typeof this.calculatedQty === 'number'
        ? roundToPrecision(actual - this.calculatedQty, precision)
        : null;
  } else {
    this.entryStage = 'BEFORE';
    this.status = 'PLANNED';
    this.achievedToday = 0;
    this.actualAchievedQty = 0;
    this.pendingQty = this.plannedQty;
    this.achievementPercent = 0;
    this.varianceQty = null;
  }
};

DailyWorkEntrySchema.pre('validate', function () {
  (this as any).recalculateMetrics();
});

DailyWorkEntrySchema.pre('save', function () {
  (this as any).recalculateMetrics();
});

DailyWorkEntrySchema.statics.getConflictingLanes = function (lane: string): string[] {
  switch (lane) {
    case 'F/L':
      return ['F/L', 'F/L & S/L', 'Carriageway'];
    case 'S/L':
      return ['S/L', 'F/L & S/L', 'Carriageway'];
    case 'F/L & S/L':
    case 'Carriageway':
      return ['F/L', 'S/L', 'F/L & S/L', 'Carriageway'];
    default:
      return [lane];
  }
};

DailyWorkEntrySchema.statics.findOverlapConflict = async function (params: {
  workDate: string;
  side: string;
  lane: string;
  activityId: mongoose.Types.ObjectId | string;
  fromChainageM: number;
  toChainageM: number;
  excludeId?: mongoose.Types.ObjectId | string;
}): Promise<DailyWorkEntryDocument | null> {
  const conflictingLanes = (this as DailyWorkEntryModel).getConflictingLanes(params.lane);
  const query: Record<string, any> = {
    workDate: params.workDate,
    side: params.side,
    activityId: new mongoose.Types.ObjectId(String(params.activityId)),
    lane: { $in: conflictingLanes },
    fromChainageM: { $lt: params.toChainageM },
    toChainageM: { $gt: params.fromChainageM },
    isDeleted: { $ne: true },
  };
  if (params.excludeId) {
    query._id = { $ne: new mongoose.Types.ObjectId(String(params.excludeId)) };
  }
  return (this as Model<IDailyWorkEntry>).findOne(query).exec() as Promise<DailyWorkEntryDocument | null>;
};

DailyWorkEntrySchema.index({ workDate: -1, activityId: 1 });
DailyWorkEntrySchema.index({ teamLeadId: 1, workDate: -1 });
DailyWorkEntrySchema.index({ side: 1, fromChainageM: 1, toChainageM: 1 });
DailyWorkEntrySchema.index({ workDate: 1, side: 1, lane: 1, activityId: 1 });

export const DailyWorkEntry = (mongoose.models.DailyWorkEntry ||
  mongoose.model<IDailyWorkEntry, DailyWorkEntryModel>(
    'DailyWorkEntry',
    DailyWorkEntrySchema
  )) as DailyWorkEntryModel;
