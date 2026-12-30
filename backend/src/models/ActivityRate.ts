import mongoose, { Schema, Document } from 'mongoose';
import { ActivityUnit } from '../data/bfhlBoqSeed';

export interface IActivityRate {
  _id: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  activityId: mongoose.Types.ObjectId;
  boqSNo: string;
  activityShortName: string;
  unit: ActivityUnit;
  rateInr: number;
  effectiveFromDate: string; // YYYY-MM-DD
  versionNumber: number;
  rateStatus: 'ACTIVE' | 'SUPERSEDED';
  changeReason: string | null;
  createdById: mongoose.Types.ObjectId;
  createdByName: string;
  updatedById: mongoose.Types.ObjectId;
  updatedByName: string;
  supersededAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ActivityRateDocument = Document<unknown, object, IActivityRate> & IActivityRate;

const ActivityRateSchema = new Schema<IActivityRate>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    activityId: { type: Schema.Types.ObjectId, ref: 'Activity', required: true, index: true },
    boqSNo: { type: String, required: true, trim: true },
    activityShortName: { type: String, required: true, trim: true },
    unit: { type: String, required: true, enum: ['Sqmt', 'Cum', 'MT'] },
    rateInr: { type: Number, required: true, min: 0 },
    effectiveFromDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      index: true,
    },
    versionNumber: { type: Number, required: true, min: 1 },
    rateStatus: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'SUPERSEDED'],
      default: 'ACTIVE',
      index: true,
    },
    changeReason: { type: String, default: null, trim: true, maxlength: 500 },
    createdById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true, trim: true },
    updatedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedByName: { type: String, required: true, trim: true },
    supersededAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'activity_rates',
  }
);

ActivityRateSchema.index({ activityId: 1, versionNumber: 1 }, { unique: true });
ActivityRateSchema.index({ activityId: 1, effectiveFromDate: -1, versionNumber: -1 });

export const ActivityRate = mongoose.model<IActivityRate>('ActivityRate', ActivityRateSchema);
