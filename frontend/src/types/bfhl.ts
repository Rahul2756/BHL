export type ActivityTypeCategory = 'Main' | 'Miscellaneous';
export type ActivityUnit = 'Sqmt' | 'Cum' | 'MT';
export type MeasurementFormula = 'AREA_L_W' | 'VOLUME_L_W_D' | 'DIRECT_QTY';
export type MeasurementRuleStatus = 'CONFIRMED_BY_BOQ' | 'PENDING_CONFIRMATION';
export type WorkEntryStatus = 'PLANNED' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'PENDING';
export type WorkEntrySource = 'TEAM_LEAD_INPUT' | 'EXCEL_IMPORT' | 'ADMIN_CORRECTION';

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
    alignmentMinChainageM?: number | null;
    alignmentMaxChainageM?: number | null;
    maxDistanceM: number;
    maxAccuracyM: number;
    gpsTestingModeEnabled?: boolean;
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
  gpsOutOfRangeTestingCount?: number;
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
  rfiId?: string | null;
  rfiNumber?: string | null;
  rfiSummary?: {
    _id: string;
    rfiNumber: string;
    rfiWbsReference?: string;
    status: RfiWorkflowStatus;
    comparisonStatus: RfiComparisonStatus;
    submissionDate: string;
    originalFileName: string;
  } | null;
  wbsCode?: string | null;
  createdAt: string;
  updatedAt: string;
  photoSummary?: PhotoSummary;
}

export interface WorkPhoto {
  _id: string;
  projectId?: string | null;
  workEntryId: string;
  photoType: 'BEFORE' | 'AFTER';
  uploadStatus: 'UPLOADED' | 'NOT_AVAILABLE';
  storageProvider?: 'LOCAL' | 'CLOUDINARY' | 'S3' | 'GCS' | 'AZURE' | null;
  url?: string | null;
  storageKey?: string | null;
  cloudinaryPublicId?: string | null;
  cloudinaryFormat?: string | null;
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
    alignmentDistanceM?: number | null;
    detectedChainageM?: number | null;
    detectedChainageText?: string | null;
    chainageDifferenceM?: number | null;
    chainageDifferenceDirection?: 'INSIDE_STRETCH' | 'BEFORE_START' | 'AFTER_END' | null;
    stretchDistanceM?: number | null;
    belongsToAssignedAlignment?: boolean | null;
    withinSelectedStretch?: boolean | null;
    verificationResult:
      | 'VERIFIED'
      | 'REJECTED'
      | 'PENDING_ALIGNMENT'
      | 'OUT_OF_RANGE_TESTING_ONLY';
    verificationNote?: string;
    verifiedAt: string;
    captureSource: 'LIVE_CAMERA';
    isTestingBypass?: boolean;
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
  gpsStatus:
    | 'VERIFIED'
    | 'PENDING_ALIGNMENT'
    | 'REJECTED'
    | 'OUT_OF_RANGE_TESTING_ONLY'
    | 'UNAVAILABLE';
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

export interface SpatialAlignmentPoint {
  chainageM: number;
  lat: number;
  lon: number;
}

export interface SpatialWorkInterval {
  slNo: number;
  side: 'LHS' | 'RHS';
  fromChainageKm: number;
  toChainageKm: number;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  withinAlignmentCoverage: boolean;
  matchesSide: boolean;
}

export interface SpatialActivitySideSegments {
  plannedLinearM: number | null;
  executedLinearM: number | null;
  completedLinearM: number | null;
  partialLinearM: number | null;
  plannedOnlySegments: Array<[number, number]>;
  partialSegments: Array<[number, number]>;
  completedSegments: Array<[number, number]>;
}

export interface SpatialActivityItem {
  activityId: string;
  boqSNo: string;
  code: string;
  shortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  measurementFormula: MeasurementFormula;
  isLinearApplicable: boolean;
  boqTargetQty: number;
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  boqRemainingQty: number;
  boqProgressPct: number;
  entryCount: number;
  plannedLinearM: number | null;
  executedLinearM: number | null;
  lhs: SpatialActivitySideSegments;
  rhs: SpatialActivitySideSegments;
  matchesFilter: boolean;
}

export interface SpatialRealGpsMarker {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  source: 'AFTER_PHOTO' | 'BEFORE_PHOTO' | 'ENTRY_GPS';
  verificationResult: 'VERIFIED' | 'PENDING_ALIGNMENT' | 'REJECTED' | string;
  matchedChainageM: number | null;
  distanceFromAlignmentM: number | null;
  capturedAt: string | null;
}

export interface SpatialWorkEntryItem {
  _id: string;
  workDate: string;
  activityId: string;
  boqSNo: string;
  activityShortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  measurementFormula: MeasurementFormula;
  isLinearApplicable: boolean;
  side: string;
  lane: string;
  plannedFromChainageM: number;
  plannedToChainageM: number;
  actualFromChainageM: number | null;
  actualToChainageM: number | null;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  withinAlignmentCoverage: boolean;
  plannedQty: number;
  achievedQty: number;
  dailyPendingQty: number;
  entryStage: 'BEFORE' | 'COMPLETED';
  status: WorkEntryStatus;
  stripState: 'COMPLETED' | 'PARTIAL' | 'PLANNED';
  remarks: string;
  teamLeadId: string;
  teamLeadName: string;
  teamLeadUsername: string;
  gpsStatus:
    | 'VERIFIED'
    | 'PENDING_ALIGNMENT'
    | 'REJECTED'
    | 'OUT_OF_RANGE_TESTING_ONLY'
    | 'UNAVAILABLE';
  realGpsMarker: SpatialRealGpsMarker | null;
  beforePhotos: WorkPhoto[];
  afterPhotos: WorkPhoto[];
  beforeUnavailableReason: string | null;
  afterUnavailableReason: string | null;
  totalUploadedPhotos: number;
  checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
  checklistTemplateKey: string | null;
  checklistResult: string | null;
}

export interface SpatialAlignmentData {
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
  };
  alignmentCoverage: {
    available: boolean;
    sourceFile: string | null;
    startChainageM: number | null;
    endChainageM: number | null;
    coverageLengthM: number;
    pointsCount: number;
    corridorTotalLengthM: number;
    unalignedFromM: number;
    unalignedToM: number;
    unalignedLengthM: number;
  };
  alignmentPoints: SpatialAlignmentPoint[];
  boqIntervalsSummary: {
    totalIntervals: number;
    rhsIntervalsCount: number;
    rhsTotalLengthM: number;
    lhsIntervalsCount: number;
    lhsTotalLengthM: number;
    withinAlignmentCount: number;
  };
  workIntervals: SpatialWorkInterval[];
  activities: SpatialActivityItem[];
  entries: SpatialWorkEntryItem[];
  overview: {
    totalFilteredEntries: number;
    linearEntriesCount: number;
    directQtyEntriesCount: number;
    completedEntriesCount: number;
    partialEntriesCount: number;
    plannedEntriesCount: number;
    outsideAlignmentEntriesCount: number;
    plannedLinearDeduplicatedM: number;
    executedLinearDeduplicatedM: number;
    boqValueProgressPct?: number;
    gpsMarkerStats: {
      totalEntriesWithRealGps: number;
      fromAfterPhotos: number;
      fromBeforePhotos: number;
      fromEntryCoordinates: number;
      verifiedCount: number;
      pendingAlignmentCount: number;
      rejectedCount: number;
    };
  };
  availableWorkDates: string[];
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

export type SpatialSelection =
  | { kind: 'ENTRY'; entry: SpatialWorkEntryItem; clusterEntries?: SpatialWorkEntryItem[] }
  | {
      kind: 'INTERVAL';
      interval: SpatialWorkInterval;
      overlappingEntries: SpatialWorkEntryItem[];
      focusedActivity?: SpatialActivityItem | null;
      allActivities?: SpatialActivityItem[];
    }
  | {
      kind: 'ACTIVITY_SEGMENT';
      activity: SpatialActivityItem;
      side: 'LHS' | 'RHS';
      state: 'COMPLETED' | 'PARTIAL' | 'PLANNED';
      fromChainageM: number;
      toChainageM: number;
      matchingEntries: SpatialWorkEntryItem[];
    };

export interface ChainageLogPrimaryGps {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  source: 'AFTER_PHOTO' | 'BEFORE_PHOTO' | 'ENTRY_GPS';
  matchedChainageM: number | null;
  matchedChainageText: string | null;
  distanceFromAlignmentM: number | null;
  verificationResult: 'VERIFIED' | 'PENDING_ALIGNMENT' | 'REJECTED' | string;
  verificationNote: string;
}

export interface ChainageLogRecord {
  _id: string;
  workDate: string;
  boqSNo: string;
  activityId: string;
  activityShortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  measurementFormula: MeasurementFormula;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  widthM: number | null;
  depthM: number | null;
  plannedFromChainageM: number;
  plannedToChainageM: number;
  plannedLengthM: number;
  plannedWidthM: number | null;
  plannedDepthM: number | null;
  plannedQty: number;
  plannedRemarks: string;
  plannedSubmittedAt: string | null;
  actualFromChainageM: number | null;
  actualToChainageM: number | null;
  actualLengthM: number | null;
  actualWidthM: number | null;
  actualDepthM: number | null;
  actualAchievedQty: number;
  actualRemarks: string;
  actualSubmittedAt: string | null;
  pendingQty: number;
  achievementPercent: number;
  varianceQty: number | null;
  remarks: string;
  entryStage: 'BEFORE' | 'COMPLETED';
  status: WorkEntryStatus;
  source?: WorkEntrySource;
  dprActivityLabel?: string | null;
  thicknessMm?: number | null;
  sourceFileName?: string | null;
  sourceRowNumber?: number | null;
  reconciliationStatus?: string;
  isHistoricalExcelImport?: boolean;
  teamLeadId: string;
  teamLeadName: string;
  teamLeadUsername: string;
  gpsStatus:
    | 'VERIFIED'
    | 'PENDING_ALIGNMENT'
    | 'REJECTED'
    | 'OUT_OF_RANGE_TESTING_ONLY'
    | 'UNAVAILABLE';
  primaryGps: ChainageLogPrimaryGps | null;
  photoStatus: 'COMPLETE' | 'PARTIAL' | 'MISSING';
  beforePhotoStatus: 'UPLOADED' | 'NOT_AVAILABLE' | 'MISSING';
  afterPhotoStatus: 'UPLOADED' | 'NOT_AVAILABLE' | 'MISSING';
  beforePhotoCount: number;
  afterPhotoCount: number;
  totalUploadedPhotos: number;
  beforeUnavailableReason: string | null;
  afterUnavailableReason: string | null;
  checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
  checklistTemplateKey: string | null;
  checklistIsCompleted: boolean;
  requiresQARecheck: boolean;
  editCount: number;
  isDeleted: boolean;
  deletedAt: string | null;
  deletionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChainageLogsResponse {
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
    laneOptions: string[];
  };
  records: ChainageLogRecord[];
  counts: {
    totalActive: number;
    totalDeleted: number;
    totalAll: number;
    totalMatching: number;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  sorting: {
    sortBy: string;
    sortOrder: 'asc' | 'desc';
  };
  recordScope: 'ACTIVE' | 'DELETED' | 'ALL';
  activitiesFilterOptions: {
    _id: string;
    boqSNo: string;
    shortName: string;
    activityType: ActivityTypeCategory;
    unit: ActivityUnit;
  }[];
  teamLeadsFilterOptions: {
    _id: string;
    fullName: string;
    username: string;
  }[];
  generatedAt: string;
}

export interface ChainageLogDetailResponse {
  summary: ChainageLogRecord;
  basicInfo: {
    _id: string;
    workDate: string;
    boqSNo: string;
    activityId: string;
    activityName: string;
    activityType: ActivityTypeCategory;
    boqDescription: string;
    boqTargetQty: number | null;
    unit: ActivityUnit;
    measurementFormula: MeasurementFormula;
    side: string;
    lane: string;
    status: WorkEntryStatus;
    entryStage: 'BEFORE' | 'COMPLETED';
    teamLead: {
      _id: string;
      fullName: string;
      username: string;
      email: string;
    };
    createdAt: string;
    updatedAt: string;
    isDeleted: boolean;
    deletedAt: string | null;
    deletedBy: { fullName: string; username: string; role: string } | null;
    deletionReason: string | null;
    lastEditedAt: string | null;
    lastEditedBy: { fullName: string; username: string; role: string } | null;
    editCount: number;
  };
  morningPlanned: {
    fromChainageM: number;
    toChainageM: number;
    lengthM: number;
    widthM: number | null;
    depthM: number | null;
    plannedQty: number;
    unit: ActivityUnit;
    remarks: string;
    submittedAt: string | null;
  };
  eveningActual: {
    hasActualSubmission: boolean;
    fromChainageM: number | null;
    toChainageM: number | null;
    lengthM: number | null;
    widthM: number | null;
    depthM: number | null;
    actualAchievedQty: number;
    pendingQty: number;
    achievementPercent: number;
    varianceQty: number | null;
    unit: ActivityUnit;
    remarks: string;
    submittedAt: string | null;
  };
  photos: {
    before: {
      status: 'UPLOADED' | 'NOT_AVAILABLE' | 'MISSING';
      uploaded: WorkPhoto[];
      unavailableReason: string | null;
      unavailableNotes: string;
    };
    after: {
      status: 'UPLOADED' | 'NOT_AVAILABLE' | 'MISSING';
      uploaded: WorkPhoto[];
      unavailableReason: string | null;
      unavailableNotes: string;
    };
  };
  gpsDetails: {
    status:
      | 'VERIFIED'
      | 'PENDING_ALIGNMENT'
      | 'REJECTED'
      | 'OUT_OF_RANGE_TESTING_ONLY'
      | 'UNAVAILABLE';
    primaryGps: ChainageLogPrimaryGps | null;
    entryCoordinates: { latitude: number; longitude: number } | null;
  };
  checklistDetails: {
    required: boolean;
    templateKey: string | null;
    templateTitle: string | null;
    confirmationStatus: string;
    status: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
    requiresQARecheck: boolean;
    qaRecheckNotice: string | null;
    submittedChecklist: {
      _id: string;
      checklistType: string;
      isCompleted: boolean;
      completedSections: string[];
      submittedByName: string;
      submittedByRole: string;
      submittedAt: string;
      headerData: Record<string, any>;
      items: {
        itemCode: string;
        section: string;
        clauseReference?: string;
        questionText: string;
        status: 'YES' | 'NO' | 'NA';
        remarks?: string;
        photos: {
          _id?: string;
          storageKey: string;
          url: string;
          originalFileName: string;
          uploadedAt: string;
        }[];
      }[];
      auditTrail: {
        revisionNumber: number;
        editedByName: string;
        editedByRole: string;
        editedAt: string;
        editReason: string;
      }[];
    } | null;
  };
  auditHistory: {
    _id: string;
    editorName: string;
    editorRole: string;
    editedAt: string;
    changedFields: string[];
    previousValues: Record<string, unknown>;
    newValues: Record<string, unknown>;
    editReason: string;
  }[];
}

export interface DprUnitSummaryItem {
  unit: ActivityUnit;
  boqTargetQty: number;
  plannedQty: number;
  achievedQty: number;
  dailyBalanceQty: number;
  boqRemainingQty: number;
  achievementPct: number;
  boqProgressPct: number;
  entryCount: number;
}

export interface DprActivityItem {
  activityId: string;
  boqSNo: string;
  code: string;
  shortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  boqTargetQty: number;
  plannedQty: number;
  achievedQty: number;
  dailyBalanceQty: number;
  boqRemainingQty: number;
  achievementPct: number;
  boqProgressPct: number;
  entryCount: number;
  status: 'Completed' | 'Partially Completed' | 'Planned' | 'Not Planned';
  matchesFilter: boolean;
}

export interface DprTeamLeadItem {
  teamLeadId: string;
  fullName: string;
  username: string;
  activitiesAssignedCount: number;
  submissionCount: number;
  completedCount: number;
  partialCount: number;
  plannedOnlyCount: number;
  units: Record<
    ActivityUnit,
    { plannedQty: number; achievedQty: number; dailyBalanceQty: number }
  >;
  photoStatus: { complete: number; partial: number; missing: number };
  gpsStatus: {
    verified: number;
    pendingAlignment: number;
    rejected: number;
    unavailable: number;
  };
  checklistStatus: { verified: number; pending: number };
}

export interface DprExceptionItem {
  entryId: string;
  workDate: string;
  boqSNo: string;
  activityShortName: string;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  teamLeadName: string;
  exceptionType:
    | 'MISSING_BEFORE_PHOTO'
    | 'MISSING_AFTER_PHOTO'
    | 'PHOTO_NOT_AVAILABLE'
    | 'GPS_PENDING_ALIGNMENT'
    | 'GPS_REJECTED'
    | 'CHECKLIST_PENDING'
    | 'CHECKLIST_INCOMPLETE'
    | 'QA_RECHECK_REQUIRED';
  severity: 'HIGH' | 'MEDIUM';
  detail: string;
}

export interface DprReportResponse {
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
    dprNumber: string | null;
    gpsAlignmentRange: string;
  };
  mode: 'SINGLE_DAY' | 'OVERALL';
  selectedDate: string | null;
  availableDates: string[];
  summary: {
    totalEntries: number;
    plannedEntries: number;
    actualSubmissions: number;
    completedCount: number;
    partialCount: number;
    awaitingActualCount: number;
    archivedExcludedCount: number;
    activitiesPlannedCount: number;
    activitiesCompletedCount: number;
    activitiesPartialCount: number;
    activitiesNotPlannedCount: number;
    plannedDeduplicatedLinearM: number;
    executedDeduplicatedLinearM: number;
    totalBoqValueInr: number;
    applicableBoqValueInr: number;
    plannedValueInr: number;
    achievedValueInr: number;
    boqValueProgressPct: number;
    photoCompliance: {
      complete: number;
      partial: number;
      missing: number;
      missingBeforeCount: number;
      missingAfterCount: number;
      unavailableReasonsCount: number;
    };
    gpsSummary: {
      verifiedCount: number;
      pendingAlignmentCount: number;
      rejectedCount: number;
      notCapturedCount: number;
    };
    checklistSummary: {
      verifiedCount: number;
      pendingCount: number;
      notRequiredCount: number;
      recheckRequiredCount: number;
    };
  };
  unitSummaries: DprUnitSummaryItem[];
  sideSummary: {
    side: 'LHS' | 'RHS';
    boqIntervalsCount: number;
    plannedDeduplicatedM: number;
    executedDeduplicatedM: number;
    units: {
      unit: ActivityUnit;
      plannedQty: number;
      achievedQty: number;
      dailyBalanceQty: number;
      entryCount: number;
    }[];
  }[];
  activityDpr: DprActivityItem[];
  teamLeadDpr: DprTeamLeadItem[];
  detailedRegister: ChainageLogRecord[];
  exceptions: DprExceptionItem[];
  teamLeadsFilterOptions: {
    _id: string;
    fullName: string;
    username: string;
  }[];
  generatedAt: string;
}

export type FieldPhotoStageStatusLabel =
  | 'Photos Uploaded'
  | 'Photos Unavailable – Reason Recorded'
  | 'Photos Pending';

export interface FieldSubmissionStagePayload {
  stageStatus: FieldPhotoStageStatusLabel;
  isSatisfied: boolean;
  uploadedCount: number;
  photos: WorkPhoto[];
  unavailableReason: string | null;
  unavailableNotes: string;
}

export interface FieldSubmissionCardItem {
  _id: string;
  workDate: string;
  boqSNo: string;
  activityId: string;
  activityShortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  measurementFormula: MeasurementFormula;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  teamLeadId: string;
  teamLeadName: string;
  teamLeadUsername: string;
  plannedFromChainageM: number;
  plannedToChainageM: number;
  plannedLengthM: number;
  plannedWidthM: number | null;
  plannedDepthM: number | null;
  plannedQty: number;
  plannedRemarks: string;
  plannedSubmittedAt: string | null;
  actualFromChainageM: number | null;
  actualToChainageM: number | null;
  actualLengthM: number | null;
  actualWidthM: number | null;
  actualDepthM: number | null;
  calculatedQty: number | null;
  actualAchievedQty: number;
  pendingQty: number;
  achievementPercent: number;
  actualRemarks: string;
  actualSubmittedAt: string | null;
  remarks: string;
  entryStage: 'BEFORE' | 'COMPLETED';
  status: WorkEntryStatus;
  source?: WorkEntrySource;
  dprActivityLabel?: string | null;
  thicknessMm?: number | null;
  reconciliationStatus?: string;
  isHistoricalExcelImport?: boolean;
  photoComplianceStatus: 'VERIFIED' | 'PHOTO_PENDING';
  photoSummaryStatus: 'COMPLETE' | 'PARTIAL' | 'MISSING';
  gpsStatus:
    | 'VERIFIED'
    | 'PENDING_ALIGNMENT'
    | 'REJECTED'
    | 'OUT_OF_RANGE_TESTING_ONLY'
    | 'UNAVAILABLE';
  checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
  checklistTemplateKey: string | null;
  before: FieldSubmissionStagePayload;
  after: FieldSubmissionStagePayload;
  checklist: {
    required: boolean;
    templateKey: string | null;
    confirmationStatus: string;
    status: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
    requiresQARecheck: boolean;
    qaRecheckNotice: string | null;
    submittedChecklist: {
      _id: string;
      checklistType: string;
      isCompleted: boolean;
      completedSections: string[];
      submittedByName: string;
      submittedByRole: string;
      submittedAt: string | null;
      headerData: Record<string, any>;
      items: {
        itemCode: string;
        section: string;
        clauseReference?: string;
        questionText: string;
        status: 'YES' | 'NO' | 'NA';
        remarks?: string;
        photos: {
          _id?: string;
          storageKey: string;
          url: string;
          originalFileName: string;
          uploadedAt: string;
        }[];
      }[];
      auditTrail: {
        revisionNumber: number;
        editedByName: string;
        editedByRole: string;
        editedAt: string;
        editReason: string;
      }[];
    } | null;
  };
  editCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FieldSubmissionsResponse {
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
    laneOptions: string[];
  };
  summary: {
    totalSubmissions: number;
    plannedCount: number;
    partialCount: number;
    completedCount: number;
    photoVerifiedCount: number;
    photoPendingCount: number;
    gpsVerifiedCount: number;
    gpsPendingAlignmentCount: number;
    gpsRejectedCount: number;
    gpsUnavailableCount: number;
    checklistVerifiedCount: number;
    checklistPendingCount: number;
    checklistNotRequiredCount: number;
  };
  submissions: FieldSubmissionCardItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  availableDates: string[];
  activitiesFilterOptions: {
    _id: string;
    boqSNo: string;
    shortName: string;
    activityType: ActivityTypeCategory;
    unit: ActivityUnit;
  }[];
  teamLeadsFilterOptions: {
    _id: string;
    fullName: string;
    username: string;
  }[];
  generatedAt: string;
}

export interface ReportGisAlignmentPoint {
  chainageM: number;
  lat: number;
  lon: number;
}

export interface ReportGpsPhotoPin {
  photoId: string;
  photoType: 'BEFORE' | 'AFTER';
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  matchedChainageText: string | null;
  distanceFromAlignmentM: number | null;
  verificationResult: 'VERIFIED' | 'PENDING_ALIGNMENT' | 'REJECTED' | string;
}

export interface ReportQcEvidenceItem {
  source: string;
  url: string;
  originalFileName: string;
  evidenceCategory: string;
  capturedAt: string | null;
  gpsLocation: WorkPhoto['gpsLocation'];
  gpsVerification: WorkPhoto['gpsVerification'];
}

export interface SingleDayReportEntry {
  _id: string;
  workDate: string;
  boqSNo: string;
  boqDescription: string;
  boqTargetQty: number;
  activityId: string;
  activityShortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  measurementFormula: MeasurementFormula;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  widthM: number | null;
  depthM: number | null;
  plannedFromChainageM: number;
  plannedToChainageM: number;
  plannedLengthM: number;
  plannedWidthM: number | null;
  plannedDepthM: number | null;
  plannedQty: number;
  actualFromChainageM: number | null;
  actualToChainageM: number | null;
  actualLengthM: number | null;
  actualWidthM: number | null;
  actualDepthM: number | null;
  calculatedQty: number | null;
  actualAchievedQty: number;
  pendingQty: number;
  completionPct: number;
  avgDailyAchievedForActivity: number;
  plannedRemarks: string;
  actualRemarks: string;
  remarks: string;
  status: WorkEntryStatus;
  teamLead: {
    _id: string;
    fullName: string;
    username: string;
    email: string;
  };
  beforePhotos: WorkPhoto[];
  afterPhotos: WorkPhoto[];
  qcEvidencePhotos: ReportQcEvidenceItem[];
  beforeUnavailableReason: string | null;
  beforeUnavailableNotes: string;
  afterUnavailableReason: string | null;
  afterUnavailableNotes: string;
  photoComplianceStatus: 'VERIFIED' | 'PHOTO_PENDING';
  gpsStatus:
    | 'VERIFIED'
    | 'PENDING_ALIGNMENT'
    | 'REJECTED'
    | 'OUT_OF_RANGE_TESTING_ONLY'
    | 'UNAVAILABLE';
  checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
  checklistTemplateKey: string | null;
  checklist: {
    _id: string;
    checklistType: string;
    isCompleted: boolean;
    completedSections: string[];
    submittedByName: string;
    submittedByRole: string;
    submittedAt: string | null;
    headerData: Record<string, any>;
    items: {
      itemCode: string;
      section: string;
      clauseReference?: string;
      questionText: string;
      status: 'YES' | 'NO' | 'NA';
      remarks?: string;
      photos: {
        _id?: string;
        storageKey: string;
        url: string;
        originalFileName: string;
        uploadedAt: string;
      }[];
    }[];
    auditTrail: {
      revisionNumber: number;
      editedByName: string;
      editedByRole: string;
      editedAt: string;
      editReason: string;
    }[];
    complianceSummary: {
      yesCount: number;
      noCount: number;
      naCount: number;
      totalCount: number;
    } | null;
  } | null;
  gisMap: {
    withinAlignmentCoverage: boolean;
    alignmentCoverageRange: { startChainageM: number; endChainageM: number } | null;
    alignmentSlicePoints: ReportGisAlignmentPoint[];
    corridorContextPoints: ReportGisAlignmentPoint[];
    gpsPhotoPins: ReportGpsPhotoPin[];
  };
}

export interface SingleDayReportResponse {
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
    laneOptions: string[];
  };
  selectedDate: string;
  availableDates: string[];
  dailySummary: {
    totalEntries: number;
    totalActivities: number;
    unitSummaries: {
      unit: ActivityUnit;
      plannedQty: number;
      achievedQty: number;
      balanceQty: number;
      completionPct: number;
      avgDailyAchievedProjectWide: number;
      entryCount: number;
    }[];
    photoStats: {
      beforeUploadedCount: number;
      afterUploadedCount: number;
      verifiedPhotoEntries: number;
      pendingPhotoEntries: number;
    };
    checklistStats: {
      verified: number;
      pending: number;
      notRequired: number;
    };
  };
  activitySummary: {
    activityId: string;
    boqSNo: string;
    shortName: string;
    activityType: ActivityTypeCategory;
    unit: ActivityUnit;
    boqTargetQty: number;
    plannedQty: number;
    achievedQty: number;
    balanceQty: number;
    completionPct: number;
    entryCount: number;
  }[];
  entries: SingleDayReportEntry[];
  activitiesFilterOptions: {
    _id: string;
    boqSNo: string;
    shortName: string;
    activityType: ActivityTypeCategory;
    unit: ActivityUnit;
  }[];
  generatedAt: string;
}

export interface OverallReportUnitSummary {
  unit: ActivityUnit;
  boqTargetQty: number;
  plannedQty: number;
  achievedQty: number;
  balanceQty: number;
  completionPct: number;
  boqProgressPct: number;
  avgDailyOutput: number;
  peakOutputDay: { workDate: string; achievedQty: number } | null;
  entryCount: number;
}

export interface OverallReportActivityItem {
  activityId: string;
  boqSNo: string;
  shortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  boqTargetQty: number;
  plannedQty: number;
  achievedQty: number;
  balanceQty: number;
  boqRemainingQty: number;
  completionPct: number;
  boqProgressPct: number;
  entryCount: number;
}

export interface OverallReportDateRow {
  workDate: string;
  entryCount: number;
  isZeroOutputDay: boolean;
  units: Record<
    ActivityUnit,
    {
      dailyPlanned: number;
      dailyAchieved: number;
      cumulativePlanned: number;
      cumulativeAchieved: number;
    }
  >;
}

export interface OverallReportRegisterRow {
  _id: string;
  workDate: string;
  boqSNo: string;
  activityShortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  widthM: number | null;
  depthM: number | null;
  plannedQty: number;
  actualAchievedQty: number;
  balanceQty: number;
  completionPct: number;
  status: WorkEntryStatus;
  teamLeadName: string;
  photoComplianceStatus: 'VERIFIED' | 'PHOTO_PENDING';
  beforePhotoCount: number;
  afterPhotoCount: number;
  gpsStatus:
    | 'VERIFIED'
    | 'PENDING_ALIGNMENT'
    | 'REJECTED'
    | 'OUT_OF_RANGE_TESTING_ONLY'
    | 'UNAVAILABLE';
  checklistStatus: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
}

export interface OverallReportChecklistMatrixRow {
  entryId: string;
  workDate: string;
  activityShortName: string;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  checklistType: string;
  layerNumber: string | null;
  status: 'VERIFIED' | 'PENDING' | 'NOT_REQUIRED';
  yesCount: number;
  noCount: number;
  naCount: number;
  totalItems: number;
  submittedByName: string | null;
  submittedAt: string | null;
  revisionsCount: number;
}

export interface OverallReportEvidenceItem {
  entryId: string;
  workDate: string;
  activityShortName: string;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  photoId: string;
  photoType: 'BEFORE' | 'AFTER';
  url: string;
  originalFileName: string;
  evidenceCategory: string;
  evidenceDescription: string;
  capturedAt: string | null;
  gpsLocation: WorkPhoto['gpsLocation'];
  gpsVerification: WorkPhoto['gpsVerification'];
}

export interface OverallReportResponse {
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
    laneOptions: string[];
  };
  appliedFilters: {
    startDate: string | null;
    endDate: string | null;
    activityId: string | null;
    activityType: ActivityTypeCategory | null;
    side: string;
    lane: string;
  };
  executiveSummary: {
    totalEntries: number;
    operationalDaysCount: number;
    zeroOutputDaysCount: number;
    totalBoqActivities: number;
    totalBoqValueInr: number;
    achievedValueInr: number;
    boqValueProgressPct: number;
    verifiedPhotoEntries: number;
    totalBeforeUploaded: number;
    totalAfterUploaded: number;
    gpsStats: {
      verified: number;
      pendingAlignment: number;
      rejected: number;
    };
    checklistStats: {
      verified: number;
      pending: number;
      notRequired: number;
    };
    unitSummaries: OverallReportUnitSummary[];
  };
  activityBreakdown: OverallReportActivityItem[];
  dateTimeline: OverallReportDateRow[];
  chainageRegister: OverallReportRegisterRow[];
  checklistAuditMatrix: OverallReportChecklistMatrixRow[];
  evidenceGallery: OverallReportEvidenceItem[];
  activitiesFilterOptions: {
    _id: string;
    boqSNo: string;
    shortName: string;
    activityType: ActivityTypeCategory;
    unit: ActivityUnit;
  }[];
  generatedAt: string;
}

export interface BillingRateItem {
  activityId: string;
  boqSNo: string;
  code: string;
  shortName: string;
  boqDescription: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  boqTargetQty: number;
  boqContractRateInr?: number | null;
  boqRateDiffInr?: number | null;
  isRateConfigured: boolean;
  hasRateHistory: boolean;
  rateStatusLabel: 'ACTIVE' | 'Rate Not Configured';
  activeRate: {
    _id: string;
    rateInr: number;
    rateUnit: ActivityUnit;
    effectiveFromDate: string;
    versionNumber: number;
    rateStatus: 'ACTIVE' | 'SUPERSEDED';
    changeReason: string | null;
    updatedByName: string;
    updatedAt: string;
  } | null;
  previousRate: {
    _id: string;
    rateInr: number;
    effectiveFromDate: string;
    versionNumber: number;
    supersededAt: string | null;
  } | null;
  versionsCount: number;
}

export interface BillingRateMasterResponse {
  project: { projectCode: string; name: string; section: string };
  summary: {
    totalActivities: number;
    configuredCount: number;
    unconfiguredCount: number;
    manualOverrideCount?: number;
  };
  items: BillingRateItem[];
  generatedAt: string;
}

export interface BoqRateSyncPreviewItem {
  activityId: string;
  boqSNo: string;
  shortName: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  boqTargetQty: number;
  workbookRateInr: number | null;
  sourceOrigin: string;
  unitMatches: boolean;
  currentActiveRateInr: number | null;
  currentEffectiveFromDate: string | null;
  hasPreviousHistory: boolean;
  differenceInr: number | null;
  syncStatus:
    | 'MATCHES_BOQ'
    | 'MISSING_IN_RATE_MASTER'
    | 'MANUAL_OVERRIDE_DIFF'
    | 'SOURCE_RATE_UNAVAILABLE';
}

export interface BoqRateSyncPreviewResponse {
  defaultEffectiveDate: string;
  sourcesRead: string[];
  discrepanciesBetweenWorkbooks: string[];
  summary: {
    totalActivities: number;
    matchesBoqCount: number;
    missingInRateMasterCount: number;
    manualOverrideCount: number;
    unavailableInSourceCount: number;
  };
  items: BoqRateSyncPreviewItem[];
  generatedAt: string;
}

export interface BillingRateHistoryItem {
  _id: string;
  activityId: string;
  boqSNo: string;
  activityShortName: string;
  unit: ActivityUnit;
  action: 'CREATED' | 'UPDATED';
  previousRateInr: number | null;
  newRateInr: number;
  previousEffectiveDate: string | null;
  newEffectiveDate: string;
  changedByName: string;
  changedByRole: string;
  changedAt: string;
  reason: string | null;
}

export type WorkRecordIEStatus =
  | 'NOT_SUBMITTED'
  | 'SUBMITTED_TO_IE'
  | 'ACKNOWLEDGED_BY_IE'
  | 'QUERIED'
  | 'APPROVED'
  | 'REJECTED'
  | 'RESUBMITTED';

export type IEBillStatus =
  | 'DRAFT'
  | 'READY_FOR_SUBMISSION'
  | 'SUBMITTED_TO_IE'
  | 'ACKNOWLEDGED_BY_IE'
  | 'APPROVED'
  | 'QUERIED'
  | 'REJECTED'
  | 'RESUBMITTED';

export interface BillingRegisterRow {
  _id: string;
  workBillingRecordId: string | null;
  workEntryId: string;
  workDate: string;
  source?: WorkEntrySource;
  sourceFileName?: string | null;
  dprActivityLabel?: string | null;
  thicknessMm?: number | null;
  boqContractRateInr?: number;
  teamLeadId: string;
  teamLeadName: string;
  teamLeadUsername: string;
  activityId: string;
  boqSNo: string;
  activityShortName: string;
  activityDescription: string;
  activityType: ActivityTypeCategory;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  lengthM: number;
  widthM?: number | null;
  depthM?: number | null;
  unit: ActivityUnit;
  plannedQty: number;
  actualAchievedQty: number;
  appliedRateInr: number | null;
  rateStatusAtCalc: 'CONFIGURED' | 'RATE_NOT_CONFIGURED';
  rateEffectiveFromDate: string | null;
  amountInr: number;
  billingStatus: 'UNBILLED' | 'DRAFT' | 'FINALIZED';
  billingStatementId: string | null;
  billReferenceNo: string | null;
  ieStatus: WorkRecordIEStatus;
  ieSubmissionId: string | null;
  submissionReferenceNo: string | null;
  sharedDocumentId: string | null;
  sharedDocumentFileName: string | null;
  submittedToIeAt: string | null;
  submittedToIeByName: string | null;
  finalizedQty: number | null;
  finalizedRateInr: number | null;
  finalizedAmountInr: number | null;
  hasAdjustment: boolean;
  pendingAdjustmentQty: number;
  pendingAdjustmentAmountInr: number;
  workStatus: WorkEntryStatus;
  updatedAt: string;
}

export interface BillingRegisterResponse {
  project: { projectCode: string; name: string; section: string; laneOptions: string[] };
  summary: {
    matchingEntries: number;
    eligibleCount?: number;
    totalAmountInr: number;
    unbilledAmountInr: number;
    draftAmountInr: number;
    finalizedAmountInr: number;
  };
  allFilteredEligibleIds?: string[];
  records: BillingRegisterRow[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  activitiesFilterOptions: { _id: string; boqSNo: string; shortName: string; unit: ActivityUnit }[];
  teamLeadsFilterOptions: { _id: string; fullName: string; username: string }[];
  generatedAt: string;
}

export interface BillingStatementItem {
  _id: string;
  billReferenceNo: string;
  title: string;
  periodStartDate: string;
  periodEndDate: string;
  status: 'DRAFT' | 'FINALIZED' | 'CANCELLED';
  ieStatus?: IEBillStatus;
  ieSubmissionId?: string | null;
  submissionReferenceNo?: string | null;
  primaryDocumentId?: string | null;
  primaryDocumentFileName?: string | null;
  submittedAt?: string | null;
  submittedByName?: string | null;
  boqRemarksByActivity?: Record<string, string>;
  unitTotals: { unit: ActivityUnit; quantity: number; amountInr: number; entryCount: number }[];
  lineItems: {
    workBillingRecordId: string;
    workEntryId: string;
    workDate: string;
    activityId?: string;
    boqSNo: string;
    activityShortName: string;
    activityDescription: string;
    teamLeadName: string;
    side: string;
    lane: string;
    fromChainageM: number;
    toChainageM: number;
    unit: ActivityUnit;
    quantity: number;
    rateInr: number;
    amountInr: number;
  }[];
  totalEntries: number;
  totalAmountInr: number;
  notes: string;
  createdByName: string;
  finalizedByName: string | null;
  finalizedAt: string | null;
  createdAt: string;
}

export interface BillingOverviewResponse {
  project: {
    projectCode: string;
    name: string;
    section: string;
    state: string;
    corridor: { startChainageKm: number; endChainageKm: number; startChainageM: number; endChainageM: number; totalLengthKm: number; totalLengthM: number };
  };
  kpis: {
    totalActualWorkValueInr: number;
    totalBillableAmountInr: number;
    totalUnbilledAmountInr: number;
    totalDraftAmountInr: number;
    totalBilledAmountInr: number;
    billableEntriesCount: number;
    unratedActualEntriesCount: number;
    totalActualEntriesCount: number;
    activitiesWithRatesCount: number;
    activitiesWithoutRatesCount: number;
    totalBoqActivities: number;
    submittedBillsCount: number;
    totalSubmittedAmountInr: number;
    totalApprovedAmountInr: number;
    totalPendingIeAmountInr: number;
  };
  unitSummaries: {
    unit: ActivityUnit;
    actualQty: number;
    calculatedValueInr: number;
    entryCount: number;
    unratedCount: number;
  }[];
  recentStatements: BillingStatementItem[];
  recentAuditLogs: {
    _id: string;
    action: string;
    summary: string;
    reason: string;
    performedByName: string;
    performedAt: string;
  }[];
  generatedAt: string;
}

export interface BillingReportsResponse {
  project: { projectCode: string; name: string; section: string };
  dailyReport: {
    dailyDate: string;
    availableDates: string[];
    items: BillingRegisterRow[];
    dailyTotalValueInr: number;
  };
  monthlyReport: {
    month: string;
    hasCustomRange: boolean;
    entryCount: number;
    totalWorkValueInr: number;
    byActivity: {
      activityId: string;
      boqSNo: string;
      activityShortName: string;
      unit: ActivityUnit;
      totalQty: number;
      totalAmountInr: number;
      entryCount: number;
    }[];
    byTeamLead: {
      teamLeadId: string;
      teamLeadName: string;
      totalAmountInr: number;
      entryCount: number;
    }[];
  };
  activityReport: {
    activityId: string;
    boqSNo: string;
    shortName: string;
    activityType: ActivityTypeCategory;
    unit: ActivityUnit;
    boqTargetQty: number;
    actualAchievedQty: number;
    applicableRateInr: number | null;
    totalWorkValueInr: number;
    remainingBoqQty: number;
    entryCount: number;
    unratedEntryCount: number;
  }[];
  teamLeadReport: {
    teamLeadId: string;
    fullName: string;
    username: string;
    actualSubmissionsCount: number;
    totalWorkValueInr: number;
    activities: {
      boqSNo: string;
      activityShortName: string;
      unit: ActivityUnit;
      qty: number;
      amountInr: number;
    }[];
  }[];
  overallCumulative: {
    totalWorkValueInr: number;
    totalEntriesCount: number;
    statusBreakdown: Record<'UNBILLED' | 'DRAFT' | 'FINALIZED', { count: number; amountInr: number }>;
    rateExceptions: {
      workEntryId: string;
      workDate: string;
      boqSNo: string;
      activityShortName: string;
      actualAchievedQty: number;
      unit: ActivityUnit;
      teamLeadName: string;
    }[];
  };
  generatedAt: string;
}

export interface DetailedBoqBillingRow {
  activityId: string;
  boqSNo: string;
  shortName: string;
  boqDescription: string;
  activityType: ActivityTypeCategory;
  unit: ActivityUnit;
  boqTargetQty: number;
  boqContractRateInr?: number;
  applicableRateInr: number | null;
  rateStatus: 'CONFIGURED' | 'RATE_NOT_CONFIGURED';
  boqAmountInr: number | null;
  uptoPrevQty: number;
  thisBillQty: number;
  uptoDateQty: number;
  balanceBoqQty?: number;
  executionPercent?: number;
  uptoPrevAmountInr: number;
  thisBillAmountInr: number;
  uptoDateAmountInr: number;
  exceedsBoqTarget: boolean;
  excessQty: number;
  remarks: string;
}

export interface DetailedBoqBillingPayload {
  rows: DetailedBoqBillingRow[];
  unitTotals: {
    unit: ActivityUnit;
    boqTargetQty: number;
    boqAmountInr: number;
    uptoPrevQty: number;
    uptoPrevAmountInr: number;
    thisBillQty: number;
    thisBillAmountInr: number;
    uptoDateQty: number;
    uptoDateAmountInr: number;
  }[];
  financialTotals: {
    boqTotalConfiguredAmountInr: number;
    uptoPrevAmountInr: number;
    thisBillAmountInr: number;
    uptoDateAmountInr: number;
    boqOverrunActivitiesCount: number;
    unconfiguredRateActivitiesCount: number;
  };
  previousBillsComparison: {
    statementId: string;
    billReferenceNo: string;
    title: string;
    periodStartDate?: string;
    periodEndDate?: string;
    finalizedAt: string | null;
    ieStatus: string;
    totalEntries: number;
    totalAmountInr: number;
  }[];
}

export interface IESubmissionDocumentItem {
  _id: string;
  documentCategory: 'CONSOLIDATED_BILL' | 'INDIVIDUAL_BILL' | 'IE_RESPONSE' | 'RESUBMISSION';
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
  uploadedByName: string;
  uploadedAt: string;
  notes?: string;
}

export interface IEResponseHistoryItem {
  _id: string;
  ieSubmissionId: string;
  action?: string;
  previousStatus: IEBillStatus | null;
  newStatus: IEBillStatus;
  ieResponseDate: string | null;
  ieReferenceNo: string | null;
  remarks: string;
  documentId: string | null;
  documentFileName: string | null;
  performedByName: string;
  performedByRole: string;
  performedAt: string;
}

export interface IESubmissionItem {
  _id: string;
  submissionReferenceNo: string;
  submissionMode: 'BULK_CONSOLIDATED' | 'INDIVIDUAL';
  billingStatementId: string;
  billReferenceNo: string;
  title: string;
  periodStartDate: string;
  periodEndDate: string;
  totalEntries: number;
  workEntryIds: string[];
  workBillingRecordIds: string[];
  activitiesSummary: string[];
  unitTotals: { unit: ActivityUnit; quantity: number; amountInr: number; entryCount: number }[];
  totalAmountInr: number;
  ieStatus: IEBillStatus;
  documentId: string;
  documentFileName: string;
  documentMimeType: string;
  documentFileSizeBytes: number;
  attachedDocumentIds: string[];
  submittedAt: string;
  submittedByName: string;
  submissionNotes: string;
  ieResponseDate: string | null;
  ieReferenceNo: string | null;
  ieRemarks: string;
  responseDocumentId?: string | null;
  responseDocumentFileName?: string | null;
  resubmissionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BillingStatementDetailResponse {
  project: { projectCode: string; name: string; section: string; state: string };
  statement: BillingStatementItem;
  detailedBoq: DetailedBoqBillingPayload;
  ieSubmission: IESubmissionItem | null;
  ieHistory: IEResponseHistoryItem[];
  ieDocuments: IESubmissionDocumentItem[];
}

export interface SelectionPreviewResponse {
  selectedCount: number;
  dateRange: { startDate: string | null; endDate: string | null };
  unitTotals: { unit: ActivityUnit; quantity: number; amountInr: number; entryCount: number }[];
  totalAmountInr: number;
  eligible: BillingRegisterRow[];
  exceptions: {
    workEntryId: string;
    workDate: string;
    boqSNo: string;
    activityShortName: string;
    actualAchievedQty: number;
    unit: ActivityUnit;
    teamLeadName: string;
    reason: string;
  }[];
  detailedBoq: DetailedBoqBillingPayload;
}

export interface BillingRegisterDetailResponse {
  entry: DailyWorkEntry & {
    teamLeadId?: { _id?: string; fullName?: string; username?: string; email?: string };
    actualAchievedQty: number;
  };
  activity: BfhlActivity;
  billingRecord: {
    _id: string;
    workEntryId: string;
    billableQty: number;
    appliedRateInr: number | null;
    rateStatusAtCalc: 'CONFIGURED' | 'RATE_NOT_CONFIGURED';
    rateEffectiveFromDate: string | null;
    calculatedAmountInr: number;
    billingStatus: 'UNBILLED' | 'DRAFT' | 'FINALIZED';
    billingStatementId: string | null;
    billReferenceNo: string | null;
    ieStatus: WorkRecordIEStatus;
    ieSubmissionId: string | null;
    submissionReferenceNo: string | null;
    sharedDocumentId: string | null;
    sharedDocumentFileName: string | null;
    submittedToIeAt: string | null;
    submittedToIeByName: string | null;
    finalizedQty: number | null;
    finalizedRateInr: number | null;
    finalizedAmountInr: number | null;
    unit: ActivityUnit;
  } | null;
  billingAudits: {
    _id: string;
    action: string;
    summary: string;
    reason: string;
    performedByName: string;
    performedByRole: string;
    performedAt: string;
    previousValue?: unknown;
    newValue?: unknown;
  }[];
  entryAudits: WorkEntryAuditLog[];
  photos: {
    before: WorkPhoto[];
    after: WorkPhoto[];
  };
  checklist: {
    _id: string;
    templateKey: string;
    status: string;
    responses: {
      itemCode: string;
      questionText: string;
      response: string;
      remarks?: string;
    }[];
  } | null;
  rateHistory: BillingRateHistoryItem[];
  ieSubmission: IESubmissionItem | null;
  sharedDocument: IESubmissionDocumentItem | null;
  ieHistory: IEResponseHistoryItem[];
}

export interface SubmittedBillsResponse {
  project: { projectCode: string; name: string; section: string; laneOptions: string[] };
  summary: {
    totalSubmittedBills: number;
    totalSubmittedAmountInr: number;
    totalSubmittedEntries: number;
    pendingIeResponseCount: number;
    pendingIeResponseAmountInr: number;
    approvedCount: number;
    approvedAmountInr: number;
    queriedOrRejectedCount: number;
    queriedOrRejectedAmountInr: number;
  };
  submissions: IESubmissionItem[];
  activitiesFilterOptions: { _id: string; boqSNo: string; shortName: string; unit: ActivityUnit }[];
  teamLeadsFilterOptions: { _id: string; fullName: string; username: string }[];
  generatedAt: string;
}

export type DprPreviewRowCategory =
  | 'VALID_NEW'
  | 'UNCHANGED_DUPLICATE'
  | 'CHANGED_ROW'
  | 'CROSS_SOURCE_CONFLICT'
  | 'UNMAPPED_ACTIVITY'
  | 'INVALID_ROW';

export interface DprParsedPreviewRow {
  rowNumber: number;
  excelSNo: string | number | null;
  workDate: string;
  dprActivityLabel: string;
  uomRaw: string;
  side: string;
  fromChainageM: number | null;
  toChainageM: number | null;
  fromChainageText: string;
  toChainageText: string;
  lengthM: number | null;
  avgWidthM: number | null;
  thicknessMm: number | null;
  depthM: number | null;
  qty: number | null;
  calculatedFormulaQty: number | null;
  remarks: string;
  businessKey: string;
  category: DprPreviewRowCategory;
  errors: string[];
  warnings: string[];
  mappedActivity: {
    activityId: string;
    boqSNo: string;
    code: string;
    shortName: string;
    unit: ActivityUnit;
    boqRateInr: number;
    measurementRuleStatus: string;
    mappingSource: 'ACTIVITY_LIST_SHEET' | 'SEED_DICTIONARY' | 'ADMIN_OVERRIDE';
  } | null;
  ambiguousCandidates?: {
    activityId: string;
    boqSNo: string;
    code: string;
    shortName: string;
    unit: ActivityUnit;
  }[];
  existingEntryId?: string | null;
  diffs?: {
    field: string;
    label: string;
    previousValue: string | number | null;
    newValue: string | number | null;
  }[];
  crossSourceConflictWith?: {
    entryId: string;
    teamLeadName: string;
    lane: string;
    fromChainageM: number;
    toChainageM: number;
    actualAchievedQty: number;
    status: string;
  } | null;
  estimatedBoqAmountInr: number | null;
  estimatedBillingAmountInr: number | null;
}

export interface DprUploadPreviewResult {
  fileName: string;
  fileHash: string;
  fileSizeBytes: number;
  sheetNames: string[];
  dprSheetName: string;
  alreadyImportedIdenticalFile: boolean;
  previousBatchWithSameHash: {
    batchCode: string;
    uploadedAt: string;
    uploadedByName: string;
  } | null;
  detectedSchedule: {
    startDate: string | null;
    targetCompletionDate: string | null;
    durationDays: number | null;
  };
  summary: {
    totalRowsScanned: number;
    skippedBlankRows: number;
    validNewCount: number;
    unchangedDuplicateCount: number;
    changedRowCount: number;
    crossSourceConflictCount: number;
    unmappedActivityCount: number;
    invalidRowCount: number;
    dateRangeStart: string | null;
    dateRangeEnd: string | null;
    unitTotalsNewAndChanged: { Sqmt: number; Cum: number; MT: number };
    unitTotalsAllValidInFile: { Sqmt: number; Cum: number; MT: number };
    estimatedBoqValueNewAndChangedInr: number;
    estimatedBoqValueAllValidInFileInr: number;
  };
  mappingTable: {
    dprActivity: string;
    boqSNo: string;
    activityCode: string;
    shortName: string;
    unit: string;
    mappingSource: string;
  }[];
  availableBoqActivities: {
    activityId: string;
    boqSNo: string;
    code: string;
    shortName: string;
    unit: ActivityUnit;
    activityType: string;
  }[];
  rows: DprParsedPreviewRow[];
  errorCsvContent: string;
}

export interface ExcelImportBatchItem {
  _id: string;
  batchCode: string;
  fileName: string;
  fileHash: string;
  fileSizeBytes: number;
  sheetNames: string[];
  scheduleUpdated: boolean;
  uploadedByName: string;
  uploadedAt: string;
  totalRowsScanned: number;
  importedCount: number;
  updatedCount: number;
  skippedDuplicateCount: number;
  conflictCount: number;
  invalidCount: number;
  unmappedCount: number;
  unitTotals: { Sqmt: number; Cum: number; MT: number };
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  status: 'COMPLETED' | 'COMPLETED_WITH_WARNINGS' | 'FAILED';
  notes?: string;
}

export interface WhatsAppSummaryResponse {
  reportDate: string;
  availableDates: string[];
  project: {
    name: string;
    section: string;
    state: string;
    corridorText: string;
    schedule: {
      isConfigured: boolean;
      startDate: string | null;
      targetCompletionDate: string | null;
      timeElapsedPct: number | null;
      statusLabel: string;
    };
  };
  kpis: {
    todayEntriesCount: number;
    todayValueInr: number;
    todayValueLakh: number;
    cumulativeValueInr: number;
    cumulativeValueLakh: number;
    totalBoqValueInr: number;
    overallProgressPct: number;
    totalExecutedEntriesToDate: number;
  };
  activityRows: {
    seq: number;
    label: string;
    boqSNo: string;
    unit: ActivityUnit;
    todayQty: number;
    cumulativeQty: number;
    boqTargetQty: number;
    percentDone: number;
    note?: string;
  }[];
  todayWorkDetails: {
    sNo: number;
    workEntryId: string;
    boqSNo: string;
    activityLabel: string;
    unit: ActivityUnit;
    side: string;
    lane: string;
    fromChainageM: number;
    toChainageM: number;
    fromChainageText: string;
    toChainageText: string;
    lengthM: number;
    avgWidthM: number | null;
    thicknessMm: number | null;
    qty: number;
    source: WorkEntrySource;
    teamLeadName: string;
    remarks: string;
  }[];
  tackCoatSharedNote: string;
  whatsappText: string;
  generatedAt: string;
}

export type RfiWorkflowStatus = 'SUBMITTED' | 'LINKED_TO_WORK' | 'WORK_COMPLETED';

export type RfiComparisonStatus =
  | 'RFI_DETAILS_MATCHED'
  | 'RFI_CHAINAGE_PARTIALLY_MATCHED'
  | 'RFI_CHAINAGE_MISMATCH'
  | 'RFI_SIDE_MISMATCH'
  | 'RFI_DETAILS_NEED_VERIFICATION'
  | 'NOT_APPLICABLE';

export type RfiChainageComparisonResult =
  | 'EXACT_MATCH'
  | 'COVERED_BY_RFI'
  | 'PARTIAL_OVERLAP'
  | 'OUTSIDE_RFI_RANGE'
  | 'NOT_COMPARABLE';

export type RfiSideComparisonResult =
  | 'MATCHED'
  | 'COVERED_BY_BOTH'
  | 'MISMATCH'
  | 'NOT_COMPARABLE';

export interface RfiComparisonSummary {
  status: RfiComparisonStatus;
  chainageComparisonResult: RfiChainageComparisonResult;
  sideComparisonResult: RfiSideComparisonResult;
  activityMatched: boolean | null;
  mismatchConfirmed: boolean;
  mismatchConfirmationNote: string;
  comparedWorkEntrySnapshot?: {
    workEntryId: string;
    workDate: string;
    activityId: string;
    activityShortName: string;
    boqSNo: string;
    fromChainageM: number;
    toChainageM: number;
    fromChainageText: string;
    toChainageText: string;
    side: string;
    lane: string;
  } | null;
  comparedAt?: string | null;
}

export type RfiAuditAction =
  | 'CREATED'
  | 'UPDATED'
  | 'LINKED_WORK_ENTRY'
  | 'UNLINKED_WORK_ENTRY';

export interface RfiAuditEntry {
  action: RfiAuditAction;
  editedById: string;
  editedByName: string;
  editedByRole: 'admin' | 'team_lead';
  reason: string;
  changesSummary: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  timestamp: string;
}

export interface RfiExtractionFields {
  rfiNumber: string;
  submissionDate: string;
  inspectionDate: string | null;
  requestForInspection: string;
  activityId: string | null;
  activityShortName: string;
  boqSNo: string;
  descriptionOfWorks: string;
  fromChainageM: number | null;
  toChainageM: number | null;
  fromChainageText: string;
  toChainageText: string;
  side: 'LHS' | 'RHS' | 'BOTH' | null;
}

export interface RfiExtractionResponse {
  extractionMethod: 'PDF_PAGE1_TEXT' | 'PDF_PAGE1_OCR' | 'IMAGE_OCR' | 'MANUAL_FALLBACK';
  processedPagesCount: 1;
  totalPagesInDocument: number;
  page1OnlyEnforced: boolean;
  rawTextPage1: string;
  previewImageDataUrl: string;
  fields: RfiExtractionFields;
  overallConfidence: number;
  fieldConfidences: Record<string, number>;
  lowConfidenceFields: string[];
  missingFields: string[];
  warnings: string[];
}

export interface RfiRecord {
  _id: string;
  projectId: string;
  teamLeadId: string;
  teamLeadName: string;
  createdById: string;
  rfiNumber: string;
  rfiNumberNormalized: string;
  originalRfiNumber?: string;
  rfiWbsReference?: string;
  submissionDate: string;
  inspectionDate?: string | null;
  requestForInspection: string;
  activityId?: string | null;
  activityShortName?: string;
  boqSNo?: string;
  descriptionOfWorks?: string;
  fromChainageM?: number | null;
  toChainageM?: number | null;
  fromChainageText?: string;
  toChainageText?: string;
  side?: 'LHS' | 'RHS' | 'BOTH' | '';
  status: RfiWorkflowStatus;
  linkedWorkEntryId?: string | null;
  linkedWorkEntryIds: string[];
  linkedEntries?: DailyWorkEntry[];
  linkedEntriesCount?: number;
  correctedFields?: Record<string, unknown> | null;
  comparisonSummary?: RfiComparisonSummary | null;
  wbsCode?: string | null;
  originalDocument: {
    storageProvider: 'GRIDFS';
    gridFsFileId: string;
    originalFileName: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
    pageCount: number;
    uploadedAt: string;
  };
  previewImage?: {
    storageProvider: 'GRIDFS';
    gridFsFileId?: string | null;
    mimeType?: string | null;
  };
  ocrMetadata: {
    extractionMethod: 'PDF_PAGE1_TEXT' | 'PDF_PAGE1_OCR' | 'IMAGE_OCR' | 'MANUAL_FALLBACK';
    processedPagesCount: number;
    totalPagesInDocument: number;
    overallConfidence: number;
    fieldConfidences: Record<string, number>;
    lowConfidenceFields: string[];
    warnings?: string[];
    rawTextPage1: string;
    extractedFieldsSnapshot: RfiExtractionFields | Record<string, unknown>;
  };
  auditHistory: RfiAuditEntry[];
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminRfiOverview {
  totalSubmittedRfis: number;
  totalLinkedWorkEntries: number;
  rfisRequiringVerification: number;
  chainageOrSideMismatchCount: number;
  teamLeads: { _id: string; fullName: string; username: string }[];
  activities: { _id: string; boqSNo: string; shortName: string; activityType: string; unit: string }[];
}

export interface AdminRfiListResponse {
  overview: AdminRfiOverview;
  rfis: RfiRecord[];
  exactMatchFound: boolean;
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface AdminRfiDetailData {
  rfi: RfiRecord;
  linkedEntries: (DailyWorkEntry & {
    teamLead?: { _id: string; fullName: string; username: string } | null;
    photosCount?: number;
    verifiedPhotosCount?: number;
    checklistCompleted?: boolean | null;
  })[];
  deletedLinkedEntries: DailyWorkEntry[];
  workProgressSummary: {
    unit: ActivityUnit;
    plannedQty: number;
    actualAchievedQty: number;
    pendingQty: number;
    activeEntryCount: number;
  }[];
  photos: (WorkPhoto & {
    workEntryContext?: {
      _id: string;
      workDate: string;
      activityShortName: string;
      boqSNo: string;
      side: string;
      lane: string;
      fromChainageM: number;
      toChainageM: number;
    } | null;
  })[];
  checklists: {
    _id: string;
    workEntryId: string;
    workDate: string;
    activityShortName: string;
    templateKey: string;
    templateName: string;
    isCompleted: boolean;
    completedAt?: string | null;
    completedByName?: string | null;
    items: {
      itemKey: string;
      label: string;
      status: string;
      remarks?: string;
    }[];
  }[];
  gpsSummary: {
    totalPhotos: number;
    verifiedCount: number;
    pendingAlignmentCount: number;
    rejectedCount: number;
    outOfRangeTestingCount: number;
    minAccuracyM: number | null;
    maxAccuracyM: number | null;
  };
  timelineAuditEvents: {
    id: string;
    source: 'RFI' | 'WORK_ENTRY';
    action: string;
    actorName: string;
    actorRole: string;
    reason: string;
    summary: string;
    timestamp: string;
    workEntryId?: string;
  }[];
  relatedBillingReferences: {
    workEntryId: string;
    workDate: string;
    activityShortName: string;
    boqSNo: string;
    billableQty: number;
    unit: ActivityUnit;
    calculatedAmountInr: number;
    billingStatus: 'UNBILLED' | 'DRAFT' | 'FINALIZED';
    billReferenceNo: string | null;
    ieStatus: string;
    submissionReferenceNo: string | null;
  }[];
}
