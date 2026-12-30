import mongoose, { Schema, Document } from 'mongoose';

export const ALLOWED_IE_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export const MAX_IE_DOCUMENT_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export type IEDocumentCategory =
  | 'CONSOLIDATED_BILL'
  | 'INDIVIDUAL_BILL'
  | 'IE_RESPONSE'
  | 'RESUBMISSION';

export interface IIESubmissionDocument {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  documentCategory: IEDocumentCategory;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
  storageProvider: 'LOCAL';
  storageKey: string;
  uploadedById: mongoose.Types.ObjectId;
  uploadedByName: string;
  uploadedAt: Date;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

export type IESubmissionDocumentDoc = Document<unknown, object, IIESubmissionDocument> &
  IIESubmissionDocument;

const IESubmissionDocumentSchema = new Schema<IIESubmissionDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    documentCategory: {
      type: String,
      required: true,
      enum: ['CONSOLIDATED_BILL', 'INDIVIDUAL_BILL', 'IE_RESPONSE', 'RESUBMISSION'],
      default: 'CONSOLIDATED_BILL',
    },
    originalFileName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    fileSizeBytes: { type: Number, required: true, min: 1 },
    sha256Hash: { type: String, required: true, trim: true },
    storageProvider: { type: String, required: true, enum: ['LOCAL'], default: 'LOCAL' },
    storageKey: { type: String, required: true, trim: true },
    uploadedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByName: { type: String, required: true, trim: true },
    uploadedAt: { type: Date, default: Date.now },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
  },
  {
    timestamps: true,
    collection: 'ie_submission_documents',
  }
);

export const IESubmissionDocument = mongoose.model<IIESubmissionDocument>(
  'IESubmissionDocument',
  IESubmissionDocumentSchema
);
