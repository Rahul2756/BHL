import mongoose, { Schema, Document } from 'mongoose';
import { ActivityUnit } from '../data/bfhlBoqSeed';

export interface IBillingStatementLineItem {
  workBillingRecordId: mongoose.Types.ObjectId;
  workEntryId: mongoose.Types.ObjectId;
  workDate: string;
  boqSNo: string;
  activityId: mongoose.Types.ObjectId;
  activityShortName: string;
  activityDescription: string;
  teamLeadId: mongoose.Types.ObjectId;
  teamLeadName: string;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  unit: ActivityUnit;
  quantity: number;
  rateInr: number;
  amountInr: number;
  rateVersionId: mongoose.Types.ObjectId;
}

export interface IBillingStatement {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  billReferenceNo: string;
  title: string;
  periodStartDate: string;
  periodEndDate: string;
  status: 'DRAFT' | 'FINALIZED' | 'CANCELLED';
  workEntryIds: mongoose.Types.ObjectId[];
  billingRecordIds: mongoose.Types.ObjectId[];
  lineItems: IBillingStatementLineItem[];
  unitTotals: {
    unit: ActivityUnit;
    quantity: number;
    amountInr: number;
    entryCount: number;
  }[];
  totalEntries: number;
  totalAmountInr: number;
  notes: string;
  createdById: mongoose.Types.ObjectId;
  createdByName: string;
  finalizedById: mongoose.Types.ObjectId | null;
  finalizedByName: string | null;
  finalizedAt: Date | null;
  ieStatus:
    | 'DRAFT'
    | 'READY_FOR_SUBMISSION'
    | 'SUBMITTED_TO_IE'
    | 'ACKNOWLEDGED_BY_IE'
    | 'APPROVED'
    | 'QUERIED'
    | 'REJECTED'
    | 'RESUBMITTED';
  ieSubmissionId: mongoose.Types.ObjectId | null;
  submissionReferenceNo: string | null;
  primaryDocumentId: mongoose.Types.ObjectId | null;
  primaryDocumentFileName: string | null;
  submittedAt: Date | null;
  submittedByName: string | null;
  boqRemarksByActivity: Record<string, string>;
  createdAt: Date;
  updatedAt: Date;
}

export type BillingStatementDocument = Document<unknown, object, IBillingStatement> &
  IBillingStatement;

const LineItemSchema = new Schema<IBillingStatementLineItem>(
  {
    workBillingRecordId: { type: Schema.Types.ObjectId, ref: 'WorkBillingRecord', required: true },
    workEntryId: { type: Schema.Types.ObjectId, ref: 'DailyWorkEntry', required: true },
    workDate: { type: String, required: true },
    boqSNo: { type: String, required: true },
    activityId: { type: Schema.Types.ObjectId, ref: 'Activity', required: true },
    activityShortName: { type: String, required: true },
    activityDescription: { type: String, default: '' },
    teamLeadId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    teamLeadName: { type: String, required: true },
    side: { type: String, required: true },
    lane: { type: String, required: true },
    fromChainageM: { type: Number, required: true },
    toChainageM: { type: Number, required: true },
    unit: { type: String, required: true, enum: ['Sqmt', 'Cum', 'MT'] },
    quantity: { type: Number, required: true, min: 0 },
    rateInr: { type: Number, required: true, min: 0 },
    amountInr: { type: Number, required: true, min: 0 },
    rateVersionId: { type: Schema.Types.ObjectId, ref: 'ActivityRate', required: true },
  },
  { _id: false }
);

const BillingStatementSchema = new Schema<IBillingStatement>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    billReferenceNo: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true, trim: true },
    periodStartDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    periodEndDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: {
      type: String,
      required: true,
      enum: ['DRAFT', 'FINALIZED', 'CANCELLED'],
      default: 'DRAFT',
      index: true,
    },
    workEntryIds: [{ type: Schema.Types.ObjectId, ref: 'DailyWorkEntry' }],
    billingRecordIds: [{ type: Schema.Types.ObjectId, ref: 'WorkBillingRecord' }],
    lineItems: { type: [LineItemSchema], default: [] },
    unitTotals: {
      type: [
        {
          unit: { type: String, enum: ['Sqmt', 'Cum', 'MT'], required: true },
          quantity: { type: Number, required: true },
          amountInr: { type: Number, required: true },
          entryCount: { type: Number, required: true },
        },
      ],
      default: [],
    },
    totalEntries: { type: Number, required: true, default: 0 },
    totalAmountInr: { type: Number, required: true, default: 0 },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    createdById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true },
    finalizedById: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    finalizedByName: { type: String, default: null },
    finalizedAt: { type: Date, default: null },
    ieStatus: {
      type: String,
      required: true,
      enum: [
        'DRAFT',
        'READY_FOR_SUBMISSION',
        'SUBMITTED_TO_IE',
        'ACKNOWLEDGED_BY_IE',
        'APPROVED',
        'QUERIED',
        'REJECTED',
        'RESUBMITTED',
      ],
      default: 'DRAFT',
      index: true,
    },
    ieSubmissionId: { type: Schema.Types.ObjectId, ref: 'IESubmission', default: null },
    submissionReferenceNo: { type: String, default: null, trim: true },
    primaryDocumentId: { type: Schema.Types.ObjectId, ref: 'IESubmissionDocument', default: null },
    primaryDocumentFileName: { type: String, default: null, trim: true },
    submittedAt: { type: Date, default: null },
    submittedByName: { type: String, default: null, trim: true },
    boqRemarksByActivity: { type: Schema.Types.Mixed, default: {} },
  },
  {
    timestamps: true,
    collection: 'billing_statements',
  }
);

BillingStatementSchema.index({ periodStartDate: 1, periodEndDate: 1, status: 1 });

export const BillingStatement = mongoose.model<IBillingStatement>(
  'BillingStatement',
  BillingStatementSchema
);
