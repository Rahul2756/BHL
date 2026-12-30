import mongoose, { Schema, Document } from 'mongoose';
import { IESubmissionStatus } from './IESubmission';

export interface IIEResponseHistory {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  ieSubmissionId: mongoose.Types.ObjectId;
  billingStatementId: mongoose.Types.ObjectId;
  submissionReferenceNo: string;
  action:
    | 'SUBMITTED_TO_IE'
    | 'ACKNOWLEDGED_BY_IE'
    | 'APPROVED'
    | 'QUERIED'
    | 'REJECTED'
    | 'RESUBMITTED'
    | 'STATUS_UPDATED';
  previousStatus: IESubmissionStatus | null;
  newStatus: IESubmissionStatus;
  ieResponseDate: string | null;
  ieReferenceNo: string | null;
  remarks: string;
  documentId: mongoose.Types.ObjectId | null;
  documentFileName: string | null;
  performedById: mongoose.Types.ObjectId;
  performedByName: string;
  performedByRole: string;
  performedAt: Date;
}

export type IEResponseHistoryDocument = Document<unknown, object, IIEResponseHistory> &
  IIEResponseHistory;

const IEResponseHistorySchema = new Schema<IIEResponseHistory>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    ieSubmissionId: {
      type: Schema.Types.ObjectId,
      ref: 'IESubmission',
      required: true,
      index: true,
    },
    billingStatementId: {
      type: Schema.Types.ObjectId,
      ref: 'BillingStatement',
      required: true,
      index: true,
    },
    submissionReferenceNo: { type: String, required: true, trim: true },
    action: {
      type: String,
      required: true,
      enum: [
        'SUBMITTED_TO_IE',
        'ACKNOWLEDGED_BY_IE',
        'APPROVED',
        'QUERIED',
        'REJECTED',
        'RESUBMITTED',
        'STATUS_UPDATED',
      ],
    },
    previousStatus: { type: String, default: null },
    newStatus: { type: String, required: true },
    ieResponseDate: { type: String, default: null },
    ieReferenceNo: { type: String, default: null, trim: true },
    remarks: { type: String, default: '', trim: true, maxlength: 1500 },
    documentId: { type: Schema.Types.ObjectId, ref: 'IESubmissionDocument', default: null },
    documentFileName: { type: String, default: null },
    performedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    performedByName: { type: String, required: true, trim: true },
    performedByRole: { type: String, required: true, trim: true },
    performedAt: { type: Date, default: Date.now, index: true },
  },
  {
    timestamps: false,
    collection: 'ie_response_histories',
  }
);

export const IEResponseHistory = mongoose.model<IIEResponseHistory>(
  'IEResponseHistory',
  IEResponseHistorySchema
);
