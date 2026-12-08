import mongoose, { Schema, Document, Model } from 'mongoose';
import { ChecklistSection } from './ChecklistTemplate';

export type ItemStatus = 'YES' | 'NO' | 'NA';

export interface IChecklistPhotoEvidence {
  _id?: mongoose.Types.ObjectId;
  storageProvider: 'LOCAL' | 'S3' | 'GCS' | 'AZURE';
  storageKey: string;
  url: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadedById: mongoose.Types.ObjectId;
  uploadedByName: string;
  uploadedAt: Date;
}

export interface IChecklistItem {
  itemCode: string;
  section: ChecklistSection;
  clauseReference?: string;
  questionText: string;
  status: ItemStatus;
  remarks?: string;
  photos: IChecklistPhotoEvidence[];
}

export interface IChecklistHeaderData {
  descriptionOfWork: string;
  workDate: string;
  activityTypes: string[];
  layerNumber?: string;
  location: string;
  fromChainageM: number;
  toChainageM: number;
  chainageText: string;
  side: string;
  lane: string;
}

export interface IChecklistAuditEntry {
  revisionNumber: number;
  editedById: mongoose.Types.ObjectId;
  editedByName: string;
  editedByRole: string;
  editedAt: Date;
  editReason: string;
  previousHeader?: IChecklistHeaderData;
  previousItems: IChecklistItem[];
  ipAddress?: string;
  userAgent?: string;
}

export interface IQualityInspectionChecklist {
  _id: mongoose.Types.ObjectId;
  workEntryId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  checklistType: string;
  headerData: IChecklistHeaderData;
  items: IChecklistItem[];
  submittedById: mongoose.Types.ObjectId;
  submittedByName: string;
  submittedByRole: string;
  submittedAt: Date;
  isCompleted: boolean;
  completedSections?: ChecklistSection[];
  auditTrail: IChecklistAuditEntry[];
  createdAt: Date;
  updatedAt: Date;
}

export type QualityInspectionChecklistDocument = Document<unknown, object, IQualityInspectionChecklist> &
  IQualityInspectionChecklist;

const ChecklistPhotoEvidenceSchema = new Schema<IChecklistPhotoEvidence>(
  {
    storageProvider: { type: String, enum: ['LOCAL', 'S3', 'GCS', 'AZURE'], default: 'LOCAL', required: true },
    storageKey: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    originalFileName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, enum: ['image/jpeg', 'image/png', 'image/webp'] },
    fileSizeBytes: { type: Number, required: true, min: 1024, max: 15728640 },
    uploadedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByName: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const ChecklistItemSchema = new Schema<IChecklistItem>(
  {
    itemCode: { type: String, required: true },
    section: { type: String, required: true, enum: ['LAYING', 'COMPACTION', 'SAFETY', 'GENERAL'] },
    clauseReference: { type: String, default: '' },
    questionText: { type: String, required: true },
    status: { type: String, required: true, enum: ['YES', 'NO', 'NA'] },
    remarks: { type: String, default: '' },
    photos: { type: [ChecklistPhotoEvidenceSchema], default: [] },
  },
  { _id: false }
);

const ChecklistHeaderSchema = new Schema<IChecklistHeaderData>(
  {
    descriptionOfWork: { type: String, required: true },
    workDate: { type: String, required: true },
    activityTypes: [{ type: String }],
    layerNumber: { type: String, default: '' },
    location: { type: String, required: true },
    fromChainageM: { type: Number, required: true },
    toChainageM: { type: Number, required: true },
    chainageText: { type: String, required: true },
    side: { type: String, required: true },
    lane: { type: String, required: true },
  },
  { _id: false }
);

const ChecklistAuditEntrySchema = new Schema<IChecklistAuditEntry>(
  {
    revisionNumber: { type: Number, required: true },
    editedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    editedByName: { type: String, required: true },
    editedByRole: { type: String, required: true },
    editedAt: { type: Date, default: Date.now },
    editReason: { type: String, required: true },
    previousHeader: { type: ChecklistHeaderSchema },
    previousItems: [ChecklistItemSchema],
    ipAddress: { type: String },
    userAgent: { type: String },
  },
  { _id: false }
);

const QualityInspectionChecklistSchema = new Schema<IQualityInspectionChecklist>(
  {
    workEntryId: {
      type: Schema.Types.ObjectId,
      ref: 'DailyWorkEntry',
      required: true,
      unique: true,
      index: true,
    },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    checklistType: { type: String, required: true, uppercase: true, trim: true, index: true },
    headerData: { type: ChecklistHeaderSchema, required: true },
    items: { type: [ChecklistItemSchema], required: true },
    submittedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    submittedByName: { type: String, required: true },
    submittedByRole: { type: String, required: true },
    submittedAt: { type: Date, default: Date.now },
    isCompleted: { type: Boolean, default: false, index: true },
    completedSections: {
      type: [String],
      enum: ['LAYING', 'COMPACTION', 'SAFETY', 'GENERAL'],
      default: [],
    },
    auditTrail: { type: [ChecklistAuditEntrySchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'quality_inspection_checklists',
  }
);

export const QualityInspectionChecklist: Model<IQualityInspectionChecklist> =
  mongoose.models.QualityInspectionChecklist ||
  mongoose.model<IQualityInspectionChecklist>(
    'QualityInspectionChecklist',
    QualityInspectionChecklistSchema
  );
