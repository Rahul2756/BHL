import mongoose, { Schema, Document, Model } from 'mongoose';
import {
  ActivityTypeCategory,
  ActivityUnit,
  MeasurementFormula,
  MeasurementRuleStatus,
} from '../data/bfhlBoqSeed';

export interface IActivity {
  _id: mongoose.Types.ObjectId;
  boqRow: number;
  boqSNo: string;
  code: string;
  shortName: string;
  rawExcelShortName: string;
  activityType: ActivityTypeCategory;
  rawExcelActivityType: string;
  boqParentDescription?: string;
  boqDescription: string;
  unit: ActivityUnit;
  boqTargetQty: number;
  unitRate: number;
  measurementFormula: MeasurementFormula;
  measurementRuleStatus: MeasurementRuleStatus;
  measurementRuleNote: string;
  requiresWidth: boolean;
  requiresDepth: boolean;
  requiresDirectQty: boolean;
  hintWidthM?: number | null;
  hintDepthM?: number | null;
  allowedDepthsMm: number[];
  checklistTemplateKey?: string | null;
  checklistConfirmationStatus: string;
  evidenceCategories: string[];
  photoRequired: boolean;
  displayOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type ActivityDocument = Document<unknown, object, IActivity> & IActivity;

const ActivitySchema = new Schema<IActivity>(
  {
    boqRow: { type: Number, required: true },
    boqSNo: { type: String, required: true, trim: true },
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    shortName: {
      type: String,
      required: true,
      trim: true,
    },
    rawExcelShortName: {
      type: String,
      required: true,
    },
    activityType: {
      type: String,
      required: true,
      enum: ['Main', 'Miscellaneous'],
      index: true,
    },
    rawExcelActivityType: {
      type: String,
      required: true,
    },
    boqParentDescription: {
      type: String,
      default: '',
    },
    boqDescription: {
      type: String,
      required: true,
    },
    unit: {
      type: String,
      required: true,
      enum: ['Sqmt', 'Cum', 'MT'],
    },
    boqTargetQty: {
      type: Number,
      required: true,
      min: 0,
    },
    unitRate: {
      type: Number,
      required: true,
      min: 0,
    },
    measurementFormula: {
      type: String,
      required: true,
      enum: ['AREA_L_W', 'VOLUME_L_W_D', 'DIRECT_QTY'],
    },
    measurementRuleStatus: {
      type: String,
      required: true,
      enum: ['CONFIRMED_BY_BOQ', 'PENDING_CONFIRMATION'],
      default: 'PENDING_CONFIRMATION',
    },
    measurementRuleNote: {
      type: String,
      default: '',
    },
    requiresWidth: { type: Boolean, required: true, default: false },
    requiresDepth: { type: Boolean, required: true, default: false },
    requiresDirectQty: { type: Boolean, required: true, default: false },
    hintWidthM: { type: Number, default: null },
    hintDepthM: { type: Number, default: null },
    allowedDepthsMm: { type: [Number], default: [] },
    checklistTemplateKey: { type: String, default: null },
    checklistConfirmationStatus: { type: String, default: 'NOT_CONFIGURED' },
    evidenceCategories: {
      type: [String],
      default: ['Work Execution', 'Quality Checking', 'Other'],
    },
    photoRequired: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    collection: 'activities',
  }
);

ActivitySchema.index({ isActive: 1, activityType: 1, displayOrder: 1 });

export const Activity: Model<IActivity> =
  mongoose.models.Activity || mongoose.model<IActivity>('Activity', ActivitySchema);
