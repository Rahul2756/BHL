import mongoose, { Schema, Document, Model } from 'mongoose';

export type ChecklistSection = 'LAYING' | 'COMPACTION' | 'SAFETY' | 'GENERAL';

export interface IChecklistTemplateItem {
  itemCode: string;
  section: ChecklistSection;
  clauseReference?: string;
  questionText: string;
  requireRemarksOnNo: boolean;
  requireRemarksOnNa: boolean;
  requirePhotoOnYes: boolean;
  requirePhotoOnNo: boolean;
}

export interface IChecklistTemplate {
  _id: mongoose.Types.ObjectId;
  templateKey: string;
  title: string;
  confirmationStatus: 'CONFIRMED' | 'PROVISIONAL_PENDING_CONFIRMATION';
  confirmationNote: string;
  requiresLayerNumber: boolean;
  sections: { key: ChecklistSection; title: string; subtitle: string }[];
  items: IChecklistTemplateItem[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type ChecklistTemplateDocument = Document<unknown, object, IChecklistTemplate> &
  IChecklistTemplate;

const ChecklistTemplateItemSchema = new Schema<IChecklistTemplateItem>(
  {
    itemCode: { type: String, required: true },
    section: { type: String, required: true, enum: ['LAYING', 'COMPACTION', 'SAFETY', 'GENERAL'] },
    clauseReference: { type: String, default: '' },
    questionText: { type: String, required: true },
    requireRemarksOnNo: { type: Boolean, default: true },
    requireRemarksOnNa: { type: Boolean, default: true },
    requirePhotoOnYes: { type: Boolean, default: false },
    requirePhotoOnNo: { type: Boolean, default: false },
  },
  { _id: false }
);

const ChecklistTemplateSchema = new Schema<IChecklistTemplate>(
  {
    templateKey: { type: String, required: true, unique: true, uppercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    confirmationStatus: {
      type: String,
      required: true,
      enum: ['CONFIRMED', 'PROVISIONAL_PENDING_CONFIRMATION'],
      default: 'PROVISIONAL_PENDING_CONFIRMATION',
    },
    confirmationNote: { type: String, default: '' },
    requiresLayerNumber: { type: Boolean, default: false },
    sections: [
      {
        key: { type: String, required: true, enum: ['LAYING', 'COMPACTION', 'SAFETY', 'GENERAL'] },
        title: { type: String, required: true },
        subtitle: { type: String, default: '' },
      },
    ],
    items: { type: [ChecklistTemplateItemSchema], required: true },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    collection: 'checklist_templates',
  }
);

export const ChecklistTemplate: Model<IChecklistTemplate> =
  mongoose.models.ChecklistTemplate ||
  mongoose.model<IChecklistTemplate>('ChecklistTemplate', ChecklistTemplateSchema);
