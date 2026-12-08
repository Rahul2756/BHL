export type ActivityTypeCategory = 'Main' | 'Miscellaneous';
export type ActivityUnit = 'Sqmt' | 'Cum' | 'MT';
export type MeasurementFormula = 'AREA_L_W' | 'VOLUME_L_W_D' | 'DIRECT_QTY';
export type WorkEntryStatus = 'PLANNED' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'PENDING';

export interface UserProfile {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: 'admin' | 'team_lead';
  status: 'active' | 'inactive';
}

export interface WorkInterval {
  slNo: number;
  side: 'LHS' | 'RHS';
  fromChainageKm: number;
  toChainageKm: number;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
}

export interface BfhlProject {
  _id: string;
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
  workIntervals: WorkInterval[];
  gpsConfig: {
    alignmentAvailable: boolean;
    maxDistanceM: number;
    maxAccuracyM: number;
  };
}

export interface BfhlActivity {
  _id: string;
  boqRow: number;
  boqSNo: string;
  code: string;
  shortName: string;
  activityType: ActivityTypeCategory;
  boqParentDescription?: string;
  boqDescription: string;
  unit: ActivityUnit;
  boqTargetQty: number;
  unitRate: number;
  measurementFormula: MeasurementFormula;
  measurementRuleStatus: 'CONFIRMED_BY_BOQ' | 'PENDING_CONFIRMATION';
  measurementRuleNote: string;
  requiresWidth: boolean;
  requiresDepth: boolean;
  requiresDirectQty: boolean;
  hintWidthM?: number | null;
  hintDepthM?: number | null;
  checklistTemplateKey?: string | null;
  checklistConfirmationStatus: string;
  evidenceCategories: string[];
}

export interface PhotoSummary {
  beforeCount: number;
  beforeUnavailable: boolean;
  beforeSatisfied: boolean;
  afterCount: number;
  afterUnavailable: boolean;
  afterSatisfied: boolean;
  gpsVerifiedCount: number;
  gpsPendingAlignmentCount: number;
  overallStatus: 'COMPLETE' | 'PARTIAL' | 'MISSING';
}

export interface DailyWorkEntry {
  _id: string;
  workDate: string;
  activityId: string;
  activityType: ActivityTypeCategory;
  activityShortName: string;
  boqSNo: string;
  boqDescription: string;
  unit: ActivityUnit;
  measurementFormula: MeasurementFormula;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  fromChainageText: string;
  toChainageText: string;
  lengthM: number;
  widthM?: number | null;
  depthM?: number | null;
  entryStage: 'BEFORE' | 'COMPLETED';
  status: WorkEntryStatus;
  plannedFromChainageM: number;
  plannedToChainageM: number;
  plannedFromChainageText: string;
  plannedToChainageText: string;
  plannedLengthM: number;
  plannedWidthM?: number | null;
  plannedDepthM?: number | null;
  plannedQty: number;
  plannedRemarks?: string;
  plannedSubmittedAt?: string;
  actualFromChainageM?: number | null;
  actualToChainageM?: number | null;
  actualFromChainageText?: string;
  actualToChainageText?: string;
  actualLengthM?: number | null;
  actualWidthM?: number | null;
  actualDepthM?: number | null;
  actualAchievedQty?: number | null;
  actualRemarks?: string;
  actualSubmittedAt?: string | null;
  pendingQty: number;
  achievementPercent: number;
  calculatedQty?: number | null;
  hasCompletedChecklist: boolean;
  checklistId?: string | null;
  editCount: number;
  lastEditedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  photoSummary?: PhotoSummary;
}

export interface WorkPhoto {
  _id: string;
  workEntryId: string;
  photoType: 'BEFORE' | 'AFTER';
  uploadStatus: 'UPLOADED' | 'NOT_AVAILABLE';
  url?: string | null;
  storageKey?: string | null;
  originalFileName?: string | null;
  capturedAt?: string | null;
  gpsLocation?: {
    latitude: number;
    longitude: number;
    accuracyM?: number | null;
  } | null;
  gpsVerification?: {
    enteredFromChainageM: number;
    enteredToChainageM: number;
    matchedChainageM?: number | null;
    matchedChainageText?: string | null;
    workRangeText: string;
    distanceFromAlignmentM?: number | null;
    verificationResult: 'VERIFIED' | 'REJECTED' | 'PENDING_ALIGNMENT';
    verificationNote?: string;
    verifiedAt: string;
    captureSource: 'LIVE_CAMERA';
  } | null;
  evidenceCategory?: string | null;
  evidenceDescription?: string | null;
  unavailableReason?: string | null;
  unavailableNotes?: string;
}

export interface ChecklistTemplate {
  _id: string;
  templateKey: string;
  title: string;
  confirmationStatus: 'CONFIRMED' | 'PROVISIONAL_PENDING_CONFIRMATION';
  confirmationNote: string;
  requiresLayerNumber: boolean;
  sections: { key: 'LAYING' | 'COMPACTION' | 'SAFETY' | 'GENERAL'; title: string; subtitle: string }[];
  items: {
    itemCode: string;
    section: 'LAYING' | 'COMPACTION' | 'SAFETY' | 'GENERAL';
    clauseReference?: string;
    questionText: string;
    requireRemarksOnNo: boolean;
    requireRemarksOnNa: boolean;
  }[];
}

export interface WorkEntryAuditLog {
  _id: string;
  editorName: string;
  editorRole: string;
  editedAt: string;
  changedFields: string[];
  previousValues: Record<string, any>;
  newValues: Record<string, any>;
  editReason: string;
}

export interface PendingConfirmationItem {
  id: string;
  category: string;
  title: string;
  description: string;
  currentBehavior: string;
  impactedItems: string[];
}

export interface DashboardSummary {
  businessDate: string;
  morningStatus: 'NOT_STARTED' | 'SUBMITTED';
  eveningStatus: 'NO_PLAN_YET' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  counts: {
    todayPlanned: number;
    todayCompleted: number;
    todayPartial: number;
    todayAwaitingActual: number;
    totalSubmissions: number;
    pendingEntries: number;
  };
  pendingEntries: DailyWorkEntry[];
  recentSubmissions: DailyWorkEntry[];
}
