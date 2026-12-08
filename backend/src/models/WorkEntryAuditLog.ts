import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IWorkEntryAuditLog {
  _id: mongoose.Types.ObjectId;
  workEntryId: mongoose.Types.ObjectId;
  editedById: mongoose.Types.ObjectId;
  editorName: string;
  editorRole: 'admin' | 'team_lead';
  editedAt: Date;
  changedFields: string[];
  previousValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  editReason: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: Date;
}

export type WorkEntryAuditLogDocument = Document<unknown, object, IWorkEntryAuditLog> &
  IWorkEntryAuditLog;

const WorkEntryAuditLogSchema = new Schema<IWorkEntryAuditLog>(
  {
    workEntryId: { type: Schema.Types.ObjectId, ref: 'DailyWorkEntry', required: true, index: true },
    editedById: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    editorName: { type: String, required: true, trim: true },
    editorRole: { type: String, required: true, enum: ['admin', 'team_lead'] },
    editedAt: { type: Date, default: Date.now, required: true },
    changedFields: {
      type: [String],
      required: true,
      validate: {
        validator: (v: string[]) => Array.isArray(v) && v.length > 0,
        message: 'Audit log must specify at least one modified field',
      },
    },
    previousValues: { type: Schema.Types.Mixed, required: true },
    newValues: { type: Schema.Types.Mixed, required: true },
    editReason: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 500,
    },
    ipAddress: { type: String, default: null, trim: true },
    userAgent: { type: String, default: null, trim: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'work_entry_audit_logs',
  }
);

WorkEntryAuditLogSchema.index({ workEntryId: 1, editedAt: -1 });
WorkEntryAuditLogSchema.index({ editedById: 1, editedAt: -1 });

export const WorkEntryAuditLog: Model<IWorkEntryAuditLog> =
  mongoose.models.WorkEntryAuditLog ||
  mongoose.model<IWorkEntryAuditLog>('WorkEntryAuditLog', WorkEntryAuditLogSchema);
