export type ActivityTypeCategory = 'Main' | 'Miscellaneous';
export type ActivityUnit = 'Sqmt' | 'Cum' | 'MT';
export type MeasurementFormula = 'AREA_L_W' | 'VOLUME_L_W_D' | 'DIRECT_QTY';
export type MeasurementRuleStatus = 'CONFIRMED_BY_BOQ' | 'PENDING_CONFIRMATION';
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

export interface ExecutiveUnitMetrics {
  unit: ActivityUnit;
  boqTargetQty: number;
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  boqRemainingQty: number;
  overExecutionQty: number;
  boqProgressPct: number;
  entryCount: number;
}

export interface ExecutiveMainMiscItem {
  activityType: ActivityTypeCategory;
  activityCount: number;
  boqValueInr: number;
  applicableBoqValueInr: number;
  plannedValueInr: number;
  achievedValueInr: number;
  boqValueProgressPct: number;
  entryCount: number;
  units: Record<ActivityUnit, ExecutiveUnitMetrics>;
}

export interface ExecutiveSideItem {
  side: string;
  boqIntervalLengthM: number;
  plannedDeduplicatedLengthM: number;
  executedDeduplicatedLengthM: number;
  entryCount: number;
  units: {
    unit: ActivityUnit;
    plannedQty: number;
    achievedQty: number;
    dailyPendingQty: number;
    entryCount: number;
  }[];
}

export interface ExecutiveDailyActivityItem {
  activityId: string;
  boqSNo: string;
  shortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  plannedQty: number;
  achievedQty: number;
  balanceQty: number;
  entryCount: number;
  status: 'COMPLETED' | 'PARTIALLY_COMPLETED' | 'PLANNED' | 'NOT_PLANNED';
}

export interface ExecutiveDailyTrendItem {
  workDate: string;
  entryCount: number;
  plannedCount: number;
  partialCount: number;
  completedCount: number;
  plannedValueInr: number;
  achievedValueInr: number;
  deduplicatedCoverageM: number;
  activityBreakdown: ExecutiveDailyActivityItem[];
  units: Record<
    ActivityUnit,
    { unit: ActivityUnit; plannedQty: number; achievedQty: number; dailyPendingQty: number }
  >;
}

export interface ExecutiveWorkEntryItem {
  _id: string;
  workDate: string;
  activityId: string;
  boqSNo: string;
  activityShortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  measurementFormula: MeasurementFormula;
  teamLeadId: string;
  teamLeadName: string;
  teamLeadUsername: string;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  entryStage: 'BEFORE' | 'COMPLETED';
  status: WorkEntryStatus;
  gpsStatus: 'VERIFIED' | 'PENDING_ALIGNMENT' | 'REJECTED' | 'UNAVAILABLE';
  gpsCoordinates?: { latitude: number; longitude: number } | null;
  checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
  checklistTemplateKey?: string | null;
  beforePhotos: WorkPhoto[];
  afterPhotos: WorkPhoto[];
  beforeUnavailableReason?: string | null;
  afterUnavailableReason?: string | null;
  totalUploadedPhotos: number;
}

export interface ProjectScheduleSummary {
  isConfigured: boolean;
  startDate: string | null;
  targetCompletionDate: string | null;
  totalDays: number | null;
  daysElapsed: number | null;
  daysRemaining: number | null;
  elapsedPercent: number | null;
}

export interface ExecutiveActivityProgressItem {
  activityId: string;
  boqSNo: string;
  code: string;
  shortName: string;
  boqDescription: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  unitRate: number;
  boqTargetQty: number;
  boqAmountInr: number;
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  boqRemainingQty: number;
  overExecutionQty: number;
  isOverExecuted: boolean;
  boqProgressPct: number;
  plannedValueInr: number;
  achievedValueInr: number;
  measurementFormula: MeasurementFormula;
  measurementRuleStatus: MeasurementRuleStatus;
  checklistTemplateKey: string | null;
  entryCount: number;
  matchesFilter: boolean;
}

export interface ExecutiveTeamLeadItem {
  teamLeadId: string;
  fullName: string;
  username: string;
  email: string;
  status: string;
  lastLoginAt: string | null;
  totalSubmissions: number;
  plannedEntries: number;
  partiallyCompletedEntries: number;
  completedEntries: number;
  pendingEntries: number;
  plannedValueInr: number;
  achievedValueInr: number;
  units: Record<
    ActivityUnit,
    { unit: ActivityUnit; plannedQty: number; achievedQty: number; dailyPendingQty: number }
  >;
  photoCompliance: {
    complete: number;
    partial: number;
    missing: number;
    uploadedPhotos: number;
    unavailableReasons: number;
  };
  gpsStatus: {
    verifiedCount: number;
    pendingAlignmentCount: number;
    rejectedCount: number;
    entriesWithGps: number;
  };
  checklistCompletion: {
    completedCount: number;
    requiredCount: number;
  };
  auditStats: {
    totalEdits: number;
    entriesEdited: number;
    lastSubmittedAt: string | null;
  };
}

export interface ExecutiveSummaryData {
  project: {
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
    workIntervalsSummary: {
      totalCount: number;
      rhsCount: number;
      rhsLengthM: number;
      rhsLengthKm: number;
      lhsCount: number;
      lhsLengthM: number;
      lhsLengthKm: number;
      totalLengthM: number;
      totalLengthKm: number;
    };
    gpsConfig: {
      alignmentAvailable: boolean;
      maxDistanceM: number;
      maxAccuracyM: number;
    };
    schedule: ProjectScheduleSummary;
  };
  coverageSummary: {
    plannedDeduplicatedLengthM: number;
    executedDeduplicatedLengthM: number;
  };
  workEntries: ExecutiveWorkEntryItem[];
  boqOverview: {
    totalActivities: number;
    mainCount: number;
    miscCount: number;
    totalBoqValueInr: number;
    applicableBoqValueInr: number;
    filteredPlannedValueInr: number;
    filteredAchievedValueInr: number;
    boqValueProgressPct: number;
  };
  unitSummaries: ExecutiveUnitMetrics[];
  submissionCounts: {
    total: number;
    planned: number;
    partiallyCompleted: number;
    completed: number;
    pending: number;
  };
  complianceSummary: {
    totalPhotosUploaded: number;
    totalUnavailableReasons: number;
    photoCompleteEntries: number;
    photoPartialEntries: number;
    photoMissingEntries: number;
    gpsVerifiedCount: number;
    gpsPendingAlignmentCount: number;
    gpsRejectedCount: number;
    checklistsCompleted: number;
    checklistsRequiredTotal: number;
  };
  mainVsMisc: ExecutiveMainMiscItem[];
  lhsVsRhs: ExecutiveSideItem[];
  dailyTrend: ExecutiveDailyTrendItem[];
  activitiesProgress: ExecutiveActivityProgressItem[];
  teamLeadPerformance: ExecutiveTeamLeadItem[];
  teamLeadsFilterOptions: {
    _id: string;
    fullName: string;
    username: string;
  }[];
  appliedFilters: {
    startDate?: string;
    endDate?: string;
    activityType?: ActivityTypeCategory;
    activityId?: string;
    side?: string;
    lane?: string;
    teamLeadId?: string;
  };
  generatedAt: string;
}

export interface DailyAnalyticsSideQty {
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  entryCount: number;
  plannedLinearM: number | null;
  executedLinearM: number | null;
}

export interface DailyAnalyticsChainageRecord {
  entryId: string;
  workDate: string;
  side: string;
  lane: string;
  entryStage: 'BEFORE' | 'COMPLETED' | string;
  status: string;
  fromChainageM: number | null;
  toChainageM: number | null;
  lengthM: number | null;
  plannedQty: number;
  achievedQty: number;
  pendingQty: number;
  isExecuted: boolean;
}

export interface DailyAnalyticsActivityItem {
  activityId: string;
  boqSNo: string;
  code: string;
  shortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  unitRate: number;
  measurementFormula: MeasurementFormula;
  isLinearApplicable: boolean;
  boqTargetQty: number;
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  boqRemainingQty: number;
  overExecutionQty: number;
  boqProgressPct: number;
  planAdherencePct: number | null;
  entryCount: number;
  plannedLinearM: number | null;
  executedLinearM: number | null;
  lhs: DailyAnalyticsSideQty;
  rhs: DailyAnalyticsSideQty;
  activeDays: number;
  currentPaceQtyPerDay: number;
  currentPacePctPerDay: number;
  plannedPacePctPerDay: number;
  scheduleRequiredPacePctPerDay: number | null;
  scheduleExpectedElapsedPct: number | null;
  scheduleLagPct: number | null;
  forecastedFinishDate: string | null;
  chainageRecords?: DailyAnalyticsChainageRecord[];
  matchesFilter: boolean;
}

export interface DailyAnalyticsSeriesUnit {
  plannedQty: number;
  achievedQty: number;
  balanceQty: number;
  cumPlannedQty: number;
  cumAchievedQty: number;
  cumBoqPlannedPct: number;
  cumBoqAchievedPct: number;
}

export interface DailyAnalyticsSeriesPoint {
  workDate: string;
  entryCount: number;
  plannedValueInr: number;
  achievedValueInr: number;
  cumPlannedValueInr: number;
  cumAchievedValueInr: number;
  boqCumPlannedPct: number;
  boqCumAchievedPct: number;
  units: Record<ActivityUnit, DailyAnalyticsSeriesUnit>;
  byActivity: Record<
    string,
    {
      plannedQty: number;
      achievedQty: number;
      balanceQty: number;
      cumPlannedQty: number;
      cumAchievedQty: number;
      cumPlannedPct: number;
      cumAchievedPct: number;
    }
  >;
}

export interface DailyAnalyticsData {
  project: {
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
    schedule: ProjectScheduleSummary;
  };
  overview: {
    totalActivities: number;
    mainCount: number;
    miscCount: number;
    totalBoqValueInr: number;
    applicableBoqValueInr: number;
    filteredPlannedValueInr: number;
    filteredAchievedValueInr: number;
    boqValueProgressPct: number;
    planAdherencePct: number | null;
    activeDaysCount: number;
    totalEntriesCount: number;
    plannedLinearDeduplicatedM: number;
    executedLinearDeduplicatedM: number;
    gpsSummary: {
      verifiedCount: number;
      pendingAlignmentCount: number;
      rejectedCount: number;
    };
  };
  unitSummaries: ExecutiveUnitMetrics[];
  activities: DailyAnalyticsActivityItem[];
  dailySeries: DailyAnalyticsSeriesPoint[];
  teamLeadsFilterOptions: {
    _id: string;
    fullName: string;
    username: string;
    entryCount: number;
  }[];
  appliedFilters: {
    startDate?: string;
    endDate?: string;
    activityType?: ActivityTypeCategory;
    activityId?: string;
    side?: string;
    lane?: string;
    teamLeadId?: string;
  };
  generatedAt: string;
}
