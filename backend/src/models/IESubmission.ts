import mongoose, { Schema, Document } from 'mongoose';
import { ActivityUnit } from '../data/bfhlBoqSeed';

export type IESubmissionStatus =
  | 'DRAFT'
  | 'READY_FOR_SUBMISSION'
  | 'SUBMITTED_TO_IE'
  | 'ACKNOWLEDGED_BY_IE'
  | 'APPROVED'
  | 'QUERIED'
  | 'REJECTED'
  | 'RESUBMITTED';

export interface IIESubmission {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  submissionReferenceNo: string;
  submissionMode: 'BULK_CONSOLIDATED' | 'INDIVIDUAL';
  billingStatementId: mongoose.Types.ObjectId;
  billReferenceNo: string;
  title: string;
  periodStartDate: string;
  periodEndDate: string;
  workEntryIds: mongoose.Types.ObjectId[];
  workBillingRecordIds: mongoose.Types.ObjectId[];
  activitiesSummary: string[];
  unitTotals: {
    unit: ActivityUnit;
    quantity: number;
    amountInr: number;
    entryCount: number;
  }[];
  totalEntries: number;
  totalAmountInr: number;
  documentId: mongoose.Types.ObjectId;
  documentFileName: string;
  documentMimeType: string;
  documentFileSizeBytes: number;
  ieStatus: IESubmissionStatus;
  submittedById: mongoose.Types.ObjectId;
  submittedByName: string;
  submittedAt: Date;
  submissionNotes: string;
  ieResponseDate: string | null;
  ieReferenceNo: string | null;
  ieRemarks: string;
  responseDocumentId: mongoose.Types.ObjectId | null;
  responseDocumentFileName: string | null;
  resubmissionCount: number;
  attachedDocumentIds: mongoose.Types.ObjectId[];
  lastUpdatedById: mongoose.Types.ObjectId;
  lastUpdatedByName: string;
  lastUpdatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type IESubmissionDocumentType = Document<unknown, object, IIESubmission> & IIESubmission;

const IESubmissionSchema = new Schema<IIESubmission>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    submissionReferenceNo: { type: String, required: true, unique: true, trim: true },
    submissionMode: {
      type: String,
      required: true,
      enum: ['BULK_CONSOLIDATED', 'INDIVIDUAL'],
      default: 'BULK_CONSOLIDATED',
    },
    billingStatementId: {
      type: Schema.Types.ObjectId,
      ref: 'BillingStatement',
      required: true,
      index: true,
    },
    billReferenceNo: { type: String, required: true, trim: true, index: true },
    title: { type: String, required: true, trim: true },
    periodStartDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    periodEndDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    workEntryIds: [{ type: Schema.Types.ObjectId, ref: 'DailyWorkEntry' }],
    workBillingRecordIds: [{ type: Schema.Types.ObjectId, ref: 'WorkBillingRecord' }],
    activitiesSummary: { type: [String], default: [] },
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
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'IESubmissionDocument',
      required: true,
    },
    documentFileName: { type: String, required: true, trim: true },
    documentMimeType: { type: String, required: true, trim: true },
    documentFileSizeBytes: { type: Number, required: true },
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
      default: 'SUBMITTED_TO_IE',
      index: true,
    },
    submittedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    submittedByName: { type: String, required: true, trim: true },
    submittedAt: { type: Date, default: Date.now, index: true },
    submissionNotes: { type: String, default: '', trim: true, maxlength: 1500 },
    ieResponseDate: { type: String, default: null },
    ieReferenceNo: { type: String, default: null, trim: true },
    ieRemarks: { type: String, default: '', trim: true, maxlength: 1500 },
    responseDocumentId: {
      type: Schema.Types.ObjectId,
      ref: 'IESubmissionDocument',
      default: null,
    },
    responseDocumentFileName: { type: String, default: null },
    resubmissionCount: { type: Number, default: 0 },
    attachedDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'IESubmissionDocument' }],
    lastUpdatedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lastUpdatedByName: { type: String, required: true, trim: true },
    lastUpdatedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    collection: 'ie_submissions',
  }
);

IESubmissionSchema.index({ workEntryIds: 1 });
IESubmissionSchema.index({ submittedAt: -1 });

export const IESubmission = mongoose.model<IIESubmission>('IESubmission', IESubmissionSchema);
