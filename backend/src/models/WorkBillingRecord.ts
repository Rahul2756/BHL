import mongoose, { Schema, Document } from 'mongoose';
import { ActivityUnit } from '../data/bfhlBoqSeed';

export type WorkBillingStatus = 'UNBILLED' | 'DRAFT' | 'FINALIZED';
export type WorkRecordIEStatus =
  | 'NOT_SUBMITTED'
  | 'READY_FOR_SUBMISSION'
  | 'SUBMITTED_TO_IE'
  | 'ACKNOWLEDGED_BY_IE'
  | 'APPROVED'
  | 'QUERIED'
  | 'REJECTED'
  | 'RESUBMITTED';

export interface IWorkBillingRecord {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  workEntryId: mongoose.Types.ObjectId;
  activityId: mongoose.Types.ObjectId;
  boqSNo: string;
  activityShortName: string;
  unit: ActivityUnit;
  teamLeadId: mongoose.Types.ObjectId;
  workDate: string;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  billableQty: number;
  appliedRateVersionId: mongoose.Types.ObjectId | null;
  appliedRateInr: number | null;
  appliedUnit: ActivityUnit;
  rateEffectiveFromDate: string | null;
  rateStatusAtCalc: 'CONFIGURED' | 'RATE_NOT_CONFIGURED';
  calculatedAmountInr: number;
  calculatedAt: Date;
  billingStatus: WorkBillingStatus;
  billingStatementId: mongoose.Types.ObjectId | null;
  billReferenceNo: string | null;
  ieStatus: WorkRecordIEStatus;
  ieSubmissionId: mongoose.Types.ObjectId | null;
  submissionReferenceNo: string | null;
  sharedDocumentId: mongoose.Types.ObjectId | null;
  sharedDocumentFileName: string | null;
  submittedToIeAt: Date | null;
  submittedToIeByName: string | null;
  finalizedQty: number | null;
  finalizedRateInr: number | null;
  finalizedAmountInr: number | null;
  hasAdjustment: boolean;
  pendingAdjustmentQty: number;
  pendingAdjustmentAmountInr: number;
  isVoided: boolean;
  lastSyncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type WorkBillingRecordDocument = Document<unknown, object, IWorkBillingRecord> &
  IWorkBillingRecord;

const WorkBillingRecordSchema = new Schema<IWorkBillingRecord>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    workEntryId: {
      type: Schema.Types.ObjectId,
      ref: 'DailyWorkEntry',
      required: true,
      unique: true,
    },
    activityId: { type: Schema.Types.ObjectId, ref: 'Activity', required: true, index: true },
    boqSNo: { type: String, required: true, trim: true },
    activityShortName: { type: String, required: true, trim: true },
    unit: { type: String, required: true, enum: ['Sqmt', 'Cum', 'MT'] },
    teamLeadId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    workDate: { type: String, required: true, index: true },
    side: { type: String, required: true },
    lane: { type: String, required: true },
    fromChainageM: { type: Number, required: true },
    toChainageM: { type: Number, required: true },
    billableQty: { type: Number, required: true, min: 0 },
    appliedRateVersionId: { type: Schema.Types.ObjectId, ref: 'ActivityRate', default: null },
    appliedRateInr: { type: Number, default: null },
    appliedUnit: { type: String, required: true, enum: ['Sqmt', 'Cum', 'MT'] },
    rateEffectiveFromDate: { type: String, default: null },
    rateStatusAtCalc: {
      type: String,
      required: true,
      enum: ['CONFIGURED', 'RATE_NOT_CONFIGURED'],
      index: true,
    },
    calculatedAmountInr: { type: Number, required: true, min: 0, default: 0 },
    calculatedAt: { type: Date, default: Date.now },
    billingStatus: {
      type: String,
      required: true,
      enum: ['UNBILLED', 'DRAFT', 'FINALIZED'],
      default: 'UNBILLED',
      index: true,
    },
    billingStatementId: { type: Schema.Types.ObjectId, ref: 'BillingStatement', default: null },
    billReferenceNo: { type: String, default: null },
    ieStatus: {
      type: String,
      required: true,
      enum: [
        'NOT_SUBMITTED',
        'READY_FOR_SUBMISSION',
        'SUBMITTED_TO_IE',
        'ACKNOWLEDGED_BY_IE',
        'APPROVED',
        'QUERIED',
        'REJECTED',
        'RESUBMITTED',
      ],
      default: 'NOT_SUBMITTED',
      index: true,
    },
    ieSubmissionId: { type: Schema.Types.ObjectId, ref: 'IESubmission', default: null, index: true },
    submissionReferenceNo: { type: String, default: null, trim: true },
    sharedDocumentId: { type: Schema.Types.ObjectId, ref: 'IESubmissionDocument', default: null },
    sharedDocumentFileName: { type: String, default: null, trim: true },
    submittedToIeAt: { type: Date, default: null },
    submittedToIeByName: { type: String, default: null, trim: true },
    finalizedQty: { type: Number, default: null },
    finalizedRateInr: { type: Number, default: null },
    finalizedAmountInr: { type: Number, default: null },
    hasAdjustment: { type: Boolean, default: false },
    pendingAdjustmentQty: { type: Number, default: 0 },
    pendingAdjustmentAmountInr: { type: Number, default: 0 },
    isVoided: { type: Boolean, default: false, index: true },
    lastSyncedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    collection: 'work_billing_records',
  }
);

WorkBillingRecordSchema.index({ billingStatus: 1, workDate: -1 });
WorkBillingRecordSchema.index({ billingStatementId: 1 });

export const WorkBillingRecord = mongoose.model<IWorkBillingRecord>(
  'WorkBillingRecord',
  WorkBillingRecordSchema
);
