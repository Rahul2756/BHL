import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IWorkInterval {
  slNo: number;
  side: 'LHS' | 'RHS';
  fromChainageKm: number;
  toChainageKm: number;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
}

export interface IProject {
  _id: mongoose.Types.ObjectId;
  projectCode: string;
  name: string;
  section: string;
  state: string;
  corridor: {
    startChainageKm: number;
    endChainageKm: number;
    startChainageM: number;
    endChainageM: number;
    totalLengthKm: number;
    totalLengthM: number;
  };
  confirmedSides: string[];
  laneOptions: string[];
  laneConfigConfirmed: boolean;
  laneConfigNote: string;
  workIntervals: IWorkInterval[];
  gpsConfig: {
    alignmentAvailable: boolean;
    maxDistanceM: number;
    maxAccuracyM: number;
  };
  schedule?: {
    startDate?: string | null;
    targetCompletionDate?: string | null;
  };
  status: 'active' | 'completed' | 'on_hold';
  createdAt: Date;
  updatedAt: Date;
}

export type ProjectDocument = Document<unknown, object, IProject> & IProject;

const WorkIntervalSchema = new Schema<IWorkInterval>(
  {
    slNo: { type: Number, required: true },
    side: { type: String, required: true, enum: ['LHS', 'RHS'] },
    fromChainageKm: { type: Number, required: true },
    toChainageKm: { type: Number, required: true },
    fromChainageM: { type: Number, required: true },
    toChainageM: { type: Number, required: true },
    lengthM: { type: Number, required: true },
  },
  { _id: false }
);

const ProjectSchema = new Schema<IProject>(
  {
    projectCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      default: 'BFHL-NH12',
    },
    name: {
      type: String,
      required: true,
      trim: true,
      default: 'BFHL Highway Maintenance Project',
    },
    section: {
      type: String,
      required: true,
      trim: true,
      default: 'Baharampore–Farakka Section – NH-12',
    },
    state: {
      type: String,
      required: true,
      trim: true,
      default: 'West Bengal',
    },
    corridor: {
      startChainageKm: { type: Number, required: true, default: 191.7 },
      endChainageKm: { type: Number, required: true, default: 292.3 },
      startChainageM: { type: Number, required: true, default: 191700 },
      endChainageM: { type: Number, required: true, default: 292300 },
      totalLengthKm: { type: Number, required: true, default: 100.6 },
      totalLengthM: { type: Number, required: true, default: 100600 },
    },
    confirmedSides: {
      type: [String],
      default: ['LHS', 'RHS'],
    },
    laneOptions: {
      type: [String],
      default: ['F/L', 'S/L', 'F/L & S/L'],
    },
    laneConfigConfirmed: {
      type: Boolean,
      default: false,
    },
    laneConfigNote: {
      type: String,
      default: '',
    },
    workIntervals: {
      type: [WorkIntervalSchema],
      default: [],
    },
    gpsConfig: {
      alignmentAvailable: { type: Boolean, default: false },
      maxDistanceM: { type: Number, default: 100 },
      maxAccuracyM: { type: Number, default: 150 },
    },
    schedule: {
      startDate: { type: String, default: null },
      targetCompletionDate: { type: String, default: null },
    },
    status: {
      type: String,
      required: true,
      enum: ['active', 'completed', 'on_hold'],
      default: 'active',
    },
  },
  {
    timestamps: true,
    collection: 'projects',
  }
);

export const Project: Model<IProject> =
  mongoose.models.Project || mongoose.model<IProject>('Project', ProjectSchema);
