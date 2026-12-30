import mongoose, { Schema, Document } from 'mongoose';

export interface IBillingAuditLog {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  entityType: 'WORK_BILLING' | 'BILLING_STATEMENT' | 'RATE_MASTER';
  entityId: mongoose.Types.ObjectId;
  workEntryId?: mongoose.Types.ObjectId | null;
  billingStatementId?: mongoose.Types.ObjectId | null;
  action: string;
  summary: string;
  previousValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  reason: string;
  performedById: mongoose.Types.ObjectId;
  performedByName: string;
  performedByRole: string;
  performedAt: Date;
}

export type BillingAuditLogDocument = Document<unknown, object, IBillingAuditLog> &
  IBillingAuditLog;

const BillingAuditLogSchema = new Schema<IBillingAuditLog>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    entityType: {
      type: String,
      required: true,
      enum: ['WORK_BILLING', 'BILLING_STATEMENT', 'RATE_MASTER'],
      index: true,
    },
    entityId: { type: Schema.Types.ObjectId, required: true, index: true },
    workEntryId: { type: Schema.Types.ObjectId, ref: 'DailyWorkEntry', default: null, index: true },
    billingStatementId: { type: Schema.Types.ObjectId, ref: 'BillingStatement', default: null },
    action: { type: String, required: true, trim: true },
    summary: { type: String, required: true, trim: true },
    previousValues: { type: Schema.Types.Mixed, default: {} },
    newValues: { type: Schema.Types.Mixed, default: {} },
    reason: { type: String, default: '', trim: true },
    performedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    performedByName: { type: String, required: true },
    performedByRole: { type: String, required: true },
    performedAt: { type: Date, default: Date.now, index: true },
  },
  {
    timestamps: false,
    collection: 'billing_audit_logs',
  }
);

export const BillingAuditLog = mongoose.model<IBillingAuditLog>(
  'BillingAuditLog',
  BillingAuditLogSchema
);
