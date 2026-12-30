import mongoose, { Schema, Document } from 'mongoose';

export const ALLOWED_RFI_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export const MAX_RFI_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB for multi-page scanned PDFs

export type RfiWorkflowStatus = 'SUBMITTED' | 'LINKED_TO_WORK' | 'WORK_COMPLETED';

export type RfiComparisonStatus =
  | 'RFI_DETAILS_MATCHED'
  | 'RFI_CHAINAGE_PARTIALLY_MATCHED'
  | 'RFI_CHAINAGE_MISMATCH'
  | 'RFI_SIDE_MISMATCH'
  | 'RFI_DETAILS_NEED_VERIFICATION'
  | 'NOT_APPLICABLE';

export type RfiChainageComparisonResult =
  | 'EXACT_MATCH'
  | 'COVERED_BY_RFI'
  | 'PARTIAL_OVERLAP'
  | 'OUTSIDE_RFI_RANGE'
  | 'NOT_COMPARABLE';

export type RfiSideComparisonResult =
  | 'MATCHED'
  | 'COVERED_BY_BOTH'
  | 'MISMATCH'
  | 'NOT_COMPARABLE';

export interface IRfiComparisonSummary {
  status: RfiComparisonStatus;
  chainageComparisonResult: RfiChainageComparisonResult;
  sideComparisonResult: RfiSideComparisonResult;
  activityMatched: boolean | null;
  mismatchConfirmed: boolean;
  mismatchConfirmationNote: string;
  comparedWorkEntrySnapshot?: {
    workEntryId: string;
    workDate: string;
    activityId: string;
    activityShortName: string;
    boqSNo: string;
    fromChainageM: number;
    toChainageM: number;
    fromChainageText: string;
    toChainageText: string;
    side: string;
    lane: string;
  } | null;
  comparedAt?: Date | null;
}

export interface IRfiAuditEntry {
  action: 'CREATED' | 'UPDATED' | 'LINKED_WORK_ENTRY' | 'UNLINKED_WORK_ENTRY';
  editedById: mongoose.Types.ObjectId;
  editedByName: string;
  editedByRole: 'admin' | 'team_lead';
  reason: string;
  changesSummary: string;
  previousValues?: Record<string, any> | null;
  newValues?: Record<string, any> | null;
  timestamp: Date;
}

export interface IRfi {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  teamLeadId: mongoose.Types.ObjectId;
  teamLeadName: string;
  createdById: mongoose.Types.ObjectId;

  rfiNumber: string;
  rfiNumberNormalized: string;
  /** Traceable original submitted RFI number (never overwritten by subsequent edits). */
  originalRfiNumber: string;
  /** Project WBS Reference = submitted RFI Number itself (no separate WBS code generated). */
  rfiWbsReference: string;
  submissionDate: string; // YYYY-MM-DD or normalized string
  inspectionDate?: string | null;
  requestForInspection: string;
  activityId?: mongoose.Types.ObjectId | null;
  activityShortName?: string;
  boqSNo?: string;
  descriptionOfWorks: string;
  fromChainageM?: number | null;
  toChainageM?: number | null;
  fromChainageText: string;
  toChainageText: string;
  side: 'LHS' | 'RHS' | 'BOTH' | '';

  // Never auto-marked APPROVED; tracks only upload & work-entry linkage lifecycle
  status: RfiWorkflowStatus;

  // Primary Daily Progress Submission linked during upload + any additional linked entries
  linkedWorkEntryId?: mongoose.Types.ObjectId | null;
  // Explicit confirmed/corrected values preserved separately from OCR snapshot
  correctedFields?: Record<string, any> | null;
  comparisonSummary?: IRfiComparisonSummary | null;
  // Future Admin WBS placeholder only (never generated or assigned in Team Lead workflow)
  wbsCode?: string | null;

  originalDocument: {
    storageProvider: 'GRIDFS';
    gridFsFileId: mongoose.Types.ObjectId;
    originalFileName: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
    pageCount: number;
    uploadedAt: Date;
  };

  previewImage: {
    storageProvider: 'GRIDFS';
    gridFsFileId?: mongoose.Types.ObjectId | null;
    mimeType?: string | null;
  };

  ocrMetadata: {
    extractionMethod: 'PDF_PAGE1_TEXT' | 'PDF_PAGE1_OCR' | 'IMAGE_OCR' | 'MANUAL_FALLBACK';
    processedPagesCount: number;
    totalPagesInDocument: number;
    rawTextPage1: string;
    overallConfidence: number;
    fieldConfidences: Record<string, number>;
    lowConfidenceFields: string[];
    warnings: string[];
    extractedFieldsSnapshot: Record<string, any>;
  };

  linkedWorkEntryIds: mongoose.Types.ObjectId[];
  auditHistory: IRfiAuditEntry[];
  isDeleted: boolean;
  submittedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type RfiDocument = Document<unknown, object, IRfi> & IRfi;

export function normalizeRfiNumber(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

const RfiAuditEntrySchema = new Schema<IRfiAuditEntry>(
  {
    action: {
      type: String,
      required: true,
      enum: ['CREATED', 'UPDATED', 'LINKED_WORK_ENTRY', 'UNLINKED_WORK_ENTRY'],
    },
    editedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    editedByName: { type: String, required: true, trim: true },
    editedByRole: { type: String, required: true, enum: ['admin', 'team_lead'] },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    changesSummary: { type: String, required: true, trim: true, maxlength: 1000 },
    previousValues: { type: Schema.Types.Mixed, default: null },
    newValues: { type: Schema.Types.Mixed, default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const RfiSchema = new Schema<IRfi>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    teamLeadId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teamLeadName: { type: String, required: true, trim: true },
    createdById: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },

    rfiNumber: { type: String, required: true, trim: true, maxlength: 120 },
    rfiNumberNormalized: { type: String, required: true, trim: true, index: true },
    originalRfiNumber: { type: String, default: '', trim: true, immutable: true },
    rfiWbsReference: { type: String, default: '', trim: true, index: true },
    submissionDate: { type: String, required: true, trim: true, index: true },
    inspectionDate: { type: String, default: null, trim: true },
    requestForInspection: { type: String, required: true, trim: true, maxlength: 500 },
    activityId: { type: Schema.Types.ObjectId, ref: 'Activity', default: null, index: true },
    activityShortName: { type: String, default: '', trim: true },
    boqSNo: { type: String, default: '', trim: true },
    descriptionOfWorks: { type: String, default: '', trim: true, maxlength: 2000 },
    fromChainageM: { type: Number, default: null },
    toChainageM: { type: Number, default: null },
    fromChainageText: { type: String, default: '', trim: true },
    toChainageText: { type: String, default: '', trim: true },
    side: { type: String, default: '', enum: ['LHS', 'RHS', 'BOTH', ''] },

    status: {
      type: String,
      required: true,
      enum: ['SUBMITTED', 'LINKED_TO_WORK', 'WORK_COMPLETED'],
      default: 'SUBMITTED',
      index: true,
    },

    originalDocument: {
      storageProvider: { type: String, required: true, enum: ['GRIDFS'], default: 'GRIDFS' },
      gridFsFileId: { type: Schema.Types.ObjectId, required: true },
      originalFileName: { type: String, required: true, trim: true },
      mimeType: { type: String, required: true, trim: true },
      fileSizeBytes: { type: Number, required: true, min: 1 },
      sha256Hash: { type: String, required: true, trim: true },
      pageCount: { type: Number, required: true, min: 1, default: 1 },
      uploadedAt: { type: Date, default: Date.now },
    },

    previewImage: {
      storageProvider: { type: String, enum: ['GRIDFS'], default: 'GRIDFS' },
      gridFsFileId: { type: Schema.Types.ObjectId, default: null },
      mimeType: { type: String, default: null },
    },

    ocrMetadata: {
      extractionMethod: {
        type: String,
        required: true,
        enum: ['PDF_PAGE1_TEXT', 'PDF_PAGE1_OCR', 'IMAGE_OCR', 'MANUAL_FALLBACK'],
      },
      processedPagesCount: { type: Number, required: true, default: 1 },
      totalPagesInDocument: { type: Number, required: true, default: 1 },
      rawTextPage1: { type: String, default: '' },
      overallConfidence: { type: Number, default: 0 },
      fieldConfidences: { type: Schema.Types.Mixed, default: {} },
      lowConfidenceFields: { type: [String], default: [] },
      warnings: { type: [String], default: [] },
      extractedFieldsSnapshot: { type: Schema.Types.Mixed, default: {} },
    },

    linkedWorkEntryIds: [{ type: Schema.Types.ObjectId, ref: 'DailyWorkEntry' }],
    linkedWorkEntryId: { type: Schema.Types.ObjectId, ref: 'DailyWorkEntry', default: null, index: true },
    correctedFields: { type: Schema.Types.Mixed, default: null },
    comparisonSummary: {
      type: new Schema(
        {
          status: {
            type: String,
            enum: [
              'RFI_DETAILS_MATCHED',
              'RFI_CHAINAGE_PARTIALLY_MATCHED',
              'RFI_CHAINAGE_MISMATCH',
              'RFI_SIDE_MISMATCH',
              'RFI_DETAILS_NEED_VERIFICATION',
              'NOT_APPLICABLE',
            ],
            default: 'NOT_APPLICABLE',
          },
          chainageComparisonResult: {
            type: String,
            enum: ['EXACT_MATCH', 'COVERED_BY_RFI', 'PARTIAL_OVERLAP', 'OUTSIDE_RFI_RANGE', 'NOT_COMPARABLE'],
            default: 'NOT_COMPARABLE',
          },
          sideComparisonResult: {
            type: String,
            enum: ['MATCHED', 'COVERED_BY_BOTH', 'MISMATCH', 'NOT_COMPARABLE'],
            default: 'NOT_COMPARABLE',
          },
          activityMatched: { type: Boolean, default: null },
          mismatchConfirmed: { type: Boolean, default: false },
          mismatchConfirmationNote: { type: String, default: '', trim: true },
          comparedWorkEntrySnapshot: { type: Schema.Types.Mixed, default: null },
          comparedAt: { type: Date, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
    wbsCode: { type: String, default: null, trim: true },
    auditHistory: { type: [RfiAuditEntrySchema], default: [] },
    isDeleted: { type: Boolean, default: false, index: true },
    submittedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    collection: 'rfis',
  }
);

RfiSchema.index(
  { projectId: 1, rfiNumberNormalized: 1 },
  {
    unique: true,
    partialFilterExpression: { isDeleted: false },
  }
);
RfiSchema.index({ projectId: 1, submissionDate: -1, createdAt: -1 });
RfiSchema.index({ projectId: 1, teamLeadId: 1, submissionDate: -1 });
RfiSchema.index({ projectId: 1, activityId: 1, submissionDate: -1 });
RfiSchema.index({ projectId: 1, status: 1, side: 1, submissionDate: -1 });

export const Rfi = mongoose.model<IRfi>('Rfi', RfiSchema);
