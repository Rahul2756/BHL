import mongoose, { Schema, Document } from 'mongoose';
import { ActivityUnit } from '../data/bfhlBoqSeed';

export interface IRateHistory {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  activityId: mongoose.Types.ObjectId;
  boqSNo: string;
  activityShortName: string;
  unit: ActivityUnit;
  action: 'CREATED' | 'UPDATED';
  previousRateInr: number | null;
  newRateInr: number;
  previousEffectiveDate: string | null;
  newEffectiveDate: string;
  previousRateVersionId: mongoose.Types.ObjectId | null;
  newRateVersionId: mongoose.Types.ObjectId;
  changedById: mongoose.Types.ObjectId;
  changedByName: string;
  changedByRole: string;
  changedAt: Date;
  reason: string | null;
}

export type RateHistoryDocument = Document<unknown, object, IRateHistory> & IRateHistory;

const RateHistorySchema = new Schema<IRateHistory>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    activityId: { type: Schema.Types.ObjectId, ref: 'Activity', required: true, index: true },
    boqSNo: { type: String, required: true, trim: true },
    activityShortName: { type: String, required: true, trim: true },
    unit: { type: String, required: true, enum: ['Sqmt', 'Cum', 'MT'] },
    action: { type: String, required: true, enum: ['CREATED', 'UPDATED'] },
    previousRateInr: { type: Number, default: null },
    newRateInr: { type: Number, required: true, min: 0 },
    previousEffectiveDate: { type: String, default: null },
    newEffectiveDate: { type: String, required: true },
    previousRateVersionId: { type: Schema.Types.ObjectId, ref: 'ActivityRate', default: null },
    newRateVersionId: { type: Schema.Types.ObjectId, ref: 'ActivityRate', required: true },
    changedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    changedByName: { type: String, required: true, trim: true },
    changedByRole: { type: String, required: true, trim: true },
    changedAt: { type: Date, default: Date.now, index: true },
    reason: { type: String, default: null, trim: true, maxlength: 500 },
  },
  {
    timestamps: false,
    collection: 'rate_histories',
  }
);

RateHistorySchema.index({ activityId: 1, changedAt: -1 });

export const RateHistory = mongoose.model<IRateHistory>('RateHistory', RateHistorySchema);
