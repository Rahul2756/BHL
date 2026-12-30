import mongoose, { Document, Model, Schema } from 'mongoose';

export type ExcelImportStatus = 'COMPLETED' | 'COMPLETED_WITH_WARNINGS' | 'FAILED';

export interface IExcelImportBatch {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  batchCode: string;
  fileName: string;
  fileHash: string;
  fileSizeBytes: number;
  sheetNames: string[];
  scheduleUpdated: boolean;
  uploadedById: mongoose.Types.ObjectId;
  uploadedByName: string;
  uploadedAt: Date;
  totalRowsScanned: number;
  importedCount: number;
  updatedCount: number;
  skippedDuplicateCount: number;
  conflictCount: number;
  invalidCount: number;
  unmappedCount: number;
  unitTotals: {
    Sqmt: number;
    Cum: number;
    MT: number;
  };
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  activityMappingsUsed: Array<{
    dprActivity: string;
    boqSNo: string;
    activityCode: string;
    mappingSource: 'ACTIVITY_LIST_SHEET' | 'SEED_DICTIONARY' | 'ADMIN_OVERRIDE';
  }>;
  crossSourceOverlaps: Array<{
    businessKey: string;
    workDate: string;
    boqSNo: string;
    side: string;
    fromChainageM: number;
    toChainageM: number;
    teamLeadEntryId: string;
    resolution: 'SKIPPED_IMPORT' | 'IMPORTED_MARKED_OVERLAP';
  }>;
  rowErrors: Array<{
    rowNumber: number;
    workDate: string;
    activity: string;
    reason: string;
  }>;
  status: ExcelImportStatus;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ExcelImportBatchDocument = Document<unknown, object, IExcelImportBatch> &
  IExcelImportBatch;

const ExcelImportBatchSchema = new Schema<IExcelImportBatch>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    batchCode: { type: String, required: true, unique: true, trim: true },
    fileName: { type: String, required: true, trim: true },
    fileHash: { type: String, required: true, trim: true, index: true },
    fileSizeBytes: { type: Number, required: true, min: 0 },
    sheetNames: { type: [String], default: [] },
    scheduleUpdated: { type: Boolean, default: false },
    uploadedById: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    uploadedByName: { type: String, required: true, trim: true },
    uploadedAt: { type: Date, default: Date.now, index: true },
    totalRowsScanned: { type: Number, default: 0 },
    importedCount: { type: Number, default: 0 },
    updatedCount: { type: Number, default: 0 },
    skippedDuplicateCount: { type: Number, default: 0 },
    conflictCount: { type: Number, default: 0 },
    invalidCount: { type: Number, default: 0 },
    unmappedCount: { type: Number, default: 0 },
    unitTotals: {
      Sqmt: { type: Number, default: 0 },
      Cum: { type: Number, default: 0 },
      MT: { type: Number, default: 0 },
    },
    dateRangeStart: { type: String, default: null },
    dateRangeEnd: { type: String, default: null },
    activityMappingsUsed: [
      {
        _id: false,
        dprActivity: { type: String, required: true },
        boqSNo: { type: String, required: true },
        activityCode: { type: String, required: true },
        mappingSource: {
          type: String,
          enum: ['ACTIVITY_LIST_SHEET', 'SEED_DICTIONARY', 'ADMIN_OVERRIDE'],
          required: true,
        },
      },
    ],
    crossSourceOverlaps: [
      {
        _id: false,
        businessKey: { type: String, required: true },
        workDate: { type: String, required: true },
        boqSNo: { type: String, required: true },
        side: { type: String, required: true },
        fromChainageM: { type: Number, required: true },
        toChainageM: { type: Number, required: true },
        teamLeadEntryId: { type: String, required: true },
        resolution: {
          type: String,
          enum: ['SKIPPED_IMPORT', 'IMPORTED_MARKED_OVERLAP'],
          required: true,
        },
      },
    ],
    rowErrors: [
      {
        _id: false,
        rowNumber: { type: Number, required: true },
        workDate: { type: String, default: '' },
        activity: { type: String, default: '' },
        reason: { type: String, required: true },
      },
    ],
    status: {
      type: String,
      enum: ['COMPLETED', 'COMPLETED_WITH_WARNINGS', 'FAILED'],
      default: 'COMPLETED',
    },
    notes: { type: String, default: '', trim: true },
  },
  {
    timestamps: true,
    collection: 'excel_import_batches',
  }
);

ExcelImportBatchSchema.index({ projectId: 1, uploadedAt: -1 });

export const ExcelImportBatch: Model<IExcelImportBatch> =
  mongoose.models.ExcelImportBatch ||
  mongoose.model<IExcelImportBatch>('ExcelImportBatch', ExcelImportBatchSchema);
