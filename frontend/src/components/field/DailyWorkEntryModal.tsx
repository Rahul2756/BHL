import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  ActivityTypeCategory,
  BfhlActivity,
  BfhlProject,
  DailyWorkEntry,
  RfiRecord,
  WorkEntryAuditLog,
  WorkPhoto,
} from '../../types/bfhl';
import {
  formatChainagePlus,
  formatQty,
  getTodayIstDate,
} from '../../utils/formatters';
import {
  computeWorkEntryQuantity,
  evaluateChainageRange,
  getDefaultDepthStrForActivity,
  getDefaultWidthStrForActivity,
  metresToCanonicalInput,
  parseChainageInputToMetres,
} from '../../utils/workEntryCalculations';
import { PhotoSection, StageVerificationStatus } from './PhotoSection';
import { QualityInspectionChecklistModal } from '../checklist/QualityInspectionChecklistModal';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  Ruler,
  FileCheck,
  Check,
  HardHat,
  FileText,
  Plus,
  Trash2,
  Camera,
  ArrowLeft,
  ShieldCheck,
  Info,
  History,
  Layers,
} from 'lucide-react';

interface WorkEntryDraft {
  localId: string;
  workDate: string;
  activityType: ActivityTypeCategory;
  activityId: string;
  side: string;
  lane: string;
  fromKmStr: string;
  toKmStr: string;
  isLengthConfirmed: boolean;
  widthStr: string;
  depthStr: string;
  directQtyStr: string;
  isQuantityConfirmed: boolean;
  remarks: string;

  // Staged Lifecycle
  entryStage: 'BEFORE' | 'COMPLETED';
  status: 'PLANNED' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'PENDING';
  hasCompletedChecklist: boolean;

  // Evening Actual Fields
  actualFromKmStr: string;
  actualToKmStr: string;
  actualIsLengthConfirmed: boolean;
  actualWidthStr: string;
  actualDepthStr: string;
  actualQtyStr: string;
  actualQtyManuallyEdited: boolean;
  actualIsQuantityConfirmed: boolean;
  actualRemarks: string;

  // Backend sync
  savedEntryId: string | null;
  savedEntry: DailyWorkEntry | null;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  errorMessage?: string;
  conflictEntry?: any;

  photos: WorkPhoto[];
  verificationStatus: {
    isVerified: boolean;
    before: StageVerificationStatus;
    after: StageVerificationStatus;
  } | null;
}

interface DailyWorkEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: BfhlProject | null;
  activities: BfhlActivity[];
  entryToEdit?: DailyWorkEntry | null;
  prefillFromRfi?: RfiRecord | null;
  initialStep?: 1 | 2;
  onEntryCreatedOrUpdated: () => void;
}

const defaultStageVerification: StageVerificationStatus = {
  isSatisfied: false,
  hasUploadedPhotos: false,
  uploadedCount: 0,
  hasUnavailableReason: false,
  unavailableReason: null,
};

function createEmptyDraft(
  date: string,
  activities: BfhlActivity[],
  project: BfhlProject | null
): WorkEntryDraft {
  const firstMain = activities.find((a) => a.activityType === 'Main') || activities[0];
  return {
    localId: `draft_${Math.random().toString(36).slice(2, 8)}_${Date.now()}`,
    workDate: date || getTodayIstDate(),
    activityType: firstMain?.activityType || 'Main',
    activityId: firstMain?._id || '',
    side: project?.confirmedSides?.[0] || 'LHS',
    lane: project?.laneOptions?.[0] || 'F/L',
    fromKmStr: '',
    toKmStr: '',
    isLengthConfirmed: false,
    widthStr: getDefaultWidthStrForActivity(firstMain),
    depthStr: getDefaultDepthStrForActivity(firstMain),
    directQtyStr: '',
    isQuantityConfirmed: false,
    remarks: '',
    entryStage: 'BEFORE',
    status: 'PLANNED',
    hasCompletedChecklist: false,
    actualFromKmStr: '',
    actualToKmStr: '',
    actualIsLengthConfirmed: false,
    actualWidthStr: '',
    actualDepthStr: '',
    actualQtyStr: '',
    actualQtyManuallyEdited: false,
    actualIsQuantityConfirmed: false,
    actualRemarks: '',
    savedEntryId: null,
    savedEntry: null,
    saveStatus: 'idle',
    photos: [],
    verificationStatus: null,
  };
}

export const DailyWorkEntryModal: React.FC<DailyWorkEntryModalProps> = ({
  isOpen,
  onClose,
  project,
  activities,
  entryToEdit = null,
  prefillFromRfi = null,
  initialStep,
  onEntryCreatedOrUpdated,
}) => {
  const { apiFetch } = useAuth();
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [entries, setEntries] = useState<WorkEntryDraft[]>([]);
  const [isSubmittingAll, setIsSubmittingAll] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [morningSavedBanner, setMorningSavedBanner] = useState<string | null>(null);
  const [editReason, setEditReason] = useState('');
  const [auditLogs, setAuditLogs] = useState<WorkEntryAuditLog[]>([]);
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [checklistModalEntry, setChecklistModalEntry] = useState<{
    entryId: string;
    shortName: string;
  } | null>(null);

  const isEditing = !!entryToEdit;

  const activityMap = useMemo(
    () => new Map(activities.map((a) => [a._id, a])),
    [activities]
  );

  const fetchPhotosForEntry = useCallback(
    async (localId: string, entryId: string) => {
      try {
        const res = await apiFetch(`/api/work-entries/${entryId}/photos`);
        setEntries((prev) =>
          prev.map((e) =>
            e.localId === localId
              ? {
                  ...e,
                  photos: res?.data?.photos || [],
                  verificationStatus: res?.data?.verificationStatus || null,
                }
              : e
          )
        );
      } catch {
        // ignore transient error
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    if (!isOpen) {
      setEntries([]);
      setGlobalError(null);
      setMorningSavedBanner(null);
      setEditReason('');
      setAuditLogs([]);
      setShowAuditLogs(false);
      setChecklistModalEntry(null);
      return;
    }

    if (entryToEdit) {
      const act = activityMap.get(entryToEdit.activityId);
      const isPlannedOrPartial =
        entryToEdit.status === 'PLANNED' ||
        entryToEdit.status === 'PARTIALLY_COMPLETED' ||
        entryToEdit.entryStage === 'BEFORE';

      const stepToOpen: 1 | 2 =
        initialStep || (isPlannedOrPartial || entryToEdit.entryStage === 'COMPLETED' ? 2 : 1);
      setCurrentStep(stepToOpen);

      const plannedFromStr = metresToCanonicalInput(
        entryToEdit.plannedFromChainageM ?? entryToEdit.fromChainageM
      );
      const plannedToStr = metresToCanonicalInput(
        entryToEdit.plannedToChainageM ?? entryToEdit.toChainageM
      );
      const actualFromStr = metresToCanonicalInput(
        entryToEdit.actualFromChainageM ?? entryToEdit.plannedFromChainageM ?? entryToEdit.fromChainageM
      );
      const actualToStr = metresToCanonicalInput(
        entryToEdit.actualToChainageM ?? entryToEdit.plannedToChainageM ?? entryToEdit.toChainageM
      );

      const pWidth = entryToEdit.plannedWidthM ?? entryToEdit.widthM;
      const pDepth = entryToEdit.plannedDepthM ?? entryToEdit.depthM;
      const aWidth = entryToEdit.actualWidthM ?? pWidth ?? (act ? getDefaultWidthStrForActivity(act) : '');
      const aDepth = entryToEdit.actualDepthM ?? pDepth;
      const hasExistingActual = Boolean(entryToEdit.actualSubmittedAt || entryToEdit.entryStage === 'COMPLETED');

      const draft: WorkEntryDraft = {
        localId: entryToEdit._id,
        workDate: entryToEdit.workDate,
        activityType: entryToEdit.activityType || act?.activityType || 'Main',
        activityId: entryToEdit.activityId,
        side: entryToEdit.side,
        lane: entryToEdit.lane,
        fromKmStr: plannedFromStr,
        toKmStr: plannedToStr,
        isLengthConfirmed: Boolean(plannedFromStr && plannedToStr),
        widthStr: pWidth ? String(pWidth) : getDefaultWidthStrForActivity(act),
        depthStr: pDepth ? String(pDepth) : getDefaultDepthStrForActivity(act),
        directQtyStr: entryToEdit.plannedQty ? String(entryToEdit.plannedQty) : '',
        isQuantityConfirmed: !!entryToEdit.plannedQty,
        remarks: entryToEdit.plannedRemarks || '',
        entryStage: entryToEdit.entryStage || 'BEFORE',
        status: entryToEdit.status,
        hasCompletedChecklist: !!entryToEdit.hasCompletedChecklist,
        actualFromKmStr: actualFromStr,
        actualToKmStr: actualToStr,
        actualIsLengthConfirmed: hasExistingActual,
        actualWidthStr: aWidth ? String(aWidth) : '',
        actualDepthStr: aDepth ? String(aDepth) : '',
        actualQtyStr:
          entryToEdit.actualAchievedQty && entryToEdit.actualAchievedQty > 0
            ? String(entryToEdit.actualAchievedQty)
            : '',
        actualQtyManuallyEdited:
          entryToEdit.measurementFormula === 'DIRECT_QTY' ||
          (typeof entryToEdit.actualAchievedQty === 'number' &&
            entryToEdit.actualAchievedQty > 0 &&
            typeof entryToEdit.calculatedQty === 'number' &&
            Math.abs(entryToEdit.actualAchievedQty - entryToEdit.calculatedQty) > 0.01),
        actualIsQuantityConfirmed: hasExistingActual,
        actualRemarks: entryToEdit.actualRemarks || '',
        savedEntryId: entryToEdit._id,
        savedEntry: entryToEdit,
        saveStatus: 'saved',
        photos: [],
        verificationStatus: null,
      };
      setEntries([draft]);
      fetchPhotosForEntry(entryToEdit._id, entryToEdit._id);
      apiFetch(`/api/work-entries/${entryToEdit._id}/audit-logs`)
        .then((r) => setAuditLogs(Array.isArray(r.data) ? r.data : []))
        .catch(() => setAuditLogs([]));
    } else {
      setCurrentStep(1);
      const baseDraft = createEmptyDraft(getTodayIstDate(), activities, project);
      if (prefillFromRfi) {
        const matchedAct = prefillFromRfi.activityId
          ? activityMap.get(prefillFromRfi.activityId)
          : undefined;
        const resolvedSide =
          prefillFromRfi.side === 'LHS' || prefillFromRfi.side === 'RHS'
            ? prefillFromRfi.side
            : baseDraft.side;
        const resolvedFromStr =
          typeof prefillFromRfi.fromChainageM === 'number'
            ? metresToCanonicalInput(prefillFromRfi.fromChainageM)
            : '';
        const resolvedToStr =
          typeof prefillFromRfi.toChainageM === 'number'
            ? metresToCanonicalInput(prefillFromRfi.toChainageM)
            : '';
        const remarksParts = [
          prefillFromRfi.rfiNumber ? `RFI: ${prefillFromRfi.rfiNumber}` : '',
          prefillFromRfi.descriptionOfWorks || prefillFromRfi.requestForInspection || '',
        ].filter(Boolean);

        setEntries([
          {
            ...baseDraft,
            activityType: matchedAct ? matchedAct.activityType : baseDraft.activityType,
            activityId: matchedAct ? matchedAct._id : baseDraft.activityId,
            side: resolvedSide,
            fromKmStr: resolvedFromStr,
            toKmStr: resolvedToStr,
            widthStr: getDefaultWidthStrForActivity(matchedAct || activities[0]),
            depthStr: getDefaultDepthStrForActivity(matchedAct || activities[0]),
            remarks: remarksParts.join(' — '),
          },
        ]);
      } else {
        setEntries([baseDraft]);
      }
    }
  }, [
    isOpen,
    entryToEdit,
    prefillFromRfi,
    initialStep,
    activities,
    project,
    activityMap,
    fetchPhotosForEntry,
    apiFetch,
  ]);

  const updateDraft = (localId: string, patch: Partial<WorkEntryDraft>) => {
    setEntries((prev) =>
      prev.map((d) => (d.localId === localId ? { ...d, ...patch, errorMessage: undefined } : d))
    );
    setGlobalError(null);
  };

  const handleActivityTypeChange = (localId: string, nextType: ActivityTypeCategory) => {
    const firstMatch = activities.find((a) => a.activityType === nextType);
    updateDraft(localId, {
      activityType: nextType,
      activityId: firstMatch?._id || '',
      isLengthConfirmed: false,
      widthStr: getDefaultWidthStrForActivity(firstMatch),
      depthStr: getDefaultDepthStrForActivity(firstMatch),
      directQtyStr: '',
      isQuantityConfirmed: false,
    });
  };

  const handleActivityChange = (localId: string, nextId: string) => {
    const act = activityMap.get(nextId);
    updateDraft(localId, {
      activityId: nextId,
      isLengthConfirmed: false,
      widthStr: getDefaultWidthStrForActivity(act),
      depthStr: getDefaultDepthStrForActivity(act),
      directQtyStr: '',
      isQuantityConfirmed: false,
    });
  };

  const evalMorningMetrics = (d: WorkEntryDraft) => {
    const act = activityMap.get(d.activityId) || null;
    const minM = project?.corridor.startChainageM ?? 191700;
    const maxM = project?.corridor.endChainageM ?? 292300;
    const chainage = evaluateChainageRange(d.fromKmStr, d.toKmStr, minM, maxM);
    const fromM = chainage.fromM;
    const toM = chainage.toM;
    const lengthM = chainage.absLengthM;
    const widthM = d.widthStr !== '' ? Number(d.widthStr) : null;
    const depthM = d.depthStr !== '' ? Number(d.depthStr) : null;
    const directQty = d.directQtyStr !== '' ? Number(d.directQtyStr) : null;

    const calc = computeWorkEntryQuantity(act, {
      lengthM: chainage.isForwardValid ? lengthM : 0,
      widthM,
      depthM,
      enteredQty: directQty,
    });

    return { act, chainage, fromM, toM, lengthM, widthM, depthM, directQty, calc };
  };

  const evalEveningMetrics = (d: WorkEntryDraft) => {
    const act = activityMap.get(d.activityId) || null;
    const minM = project?.corridor.startChainageM ?? 191700;
    const maxM = project?.corridor.endChainageM ?? 292300;
    const chainage = evaluateChainageRange(
      d.actualFromKmStr || d.fromKmStr,
      d.actualToKmStr || d.toKmStr,
      minM,
      maxM
    );
    const fromM = chainage.fromM;
    const toM = chainage.toM;
    const lengthM = chainage.absLengthM;
    const widthM = (d.actualWidthStr || d.widthStr) !== '' ? Number(d.actualWidthStr || d.widthStr) : null;
    const depthM = (d.actualDepthStr || d.depthStr) !== '' ? Number(d.actualDepthStr || d.depthStr) : null;
    const manualQty = d.actualQtyStr !== '' ? Number(d.actualQtyStr) : null;

    const calc = computeWorkEntryQuantity(act, {
      lengthM: chainage.isForwardValid ? lengthM : 0,
      widthM,
      depthM,
      enteredQty: manualQty,
    });

    const achievedQty =
      act?.measurementFormula === 'DIRECT_QTY'
        ? manualQty
        : d.actualQtyManuallyEdited && manualQty !== null
        ? manualQty
        : calc.quantity;

    const morningM = evalMorningMetrics(d);
    const plannedQty = d.savedEntry?.plannedQty ?? morningM.calc.quantity ?? 0;
    const pendingQty =
      typeof achievedQty === 'number' && Number.isFinite(achievedQty)
        ? Math.max(0, Math.round((plannedQty - achievedQty) * 1000) / 1000)
        : plannedQty;
    const pct =
      plannedQty > 0 && typeof achievedQty === 'number'
        ? Math.min(100, Math.round((achievedQty / plannedQty) * 10000) / 100)
        : 0;

    return { act, chainage, fromM, toM, lengthM, widthM, depthM, calc, achievedQty, plannedQty, pendingQty, pct };
  };

  const isBeforePhotoSatisfied = (d: WorkEntryDraft): boolean =>
    Boolean(
      d.verificationStatus?.before?.isSatisfied ||
        d.photos.some(
          (p) =>
            p.photoType === 'BEFORE' &&
            p.uploadStatus === 'UPLOADED' &&
            p.gpsVerification?.verificationResult === 'VERIFIED'
        )
    );

  const isAfterPhotoSatisfied = (d: WorkEntryDraft): boolean =>
    Boolean(
      d.verificationStatus?.after?.isSatisfied ||
        d.photos.some(
          (p) =>
            p.photoType === 'AFTER' &&
            p.uploadStatus === 'UPLOADED' &&
            p.gpsVerification?.verificationResult === 'VERIFIED'
        )
    );

  const validateMorningDraft = (d: WorkEntryDraft, index: number): string | null => {
    const { act, chainage, fromM, toM, lengthM, widthM, depthM, directQty, calc } = evalMorningMetrics(d);

    if (!d.workDate) return `Entry ${index + 1}: Work Date is required.`;
    if (!act) return `Entry ${index + 1}: Select an Activity.`;
    if (!d.side) return `Entry ${index + 1}: Select a valid side.`;
    if (!d.lane) return `Entry ${index + 1}: Select a valid lane.`;
    if (fromM === null || toM === null) {
      return chainage.errorMessage || `Entry ${index + 1}: Enter both From Chainage and To Chainage.`;
    }
    if (chainage.errorMessage) {
      return `Entry ${index + 1}: ${chainage.errorMessage}`;
    }
    if (lengthM <= 0) return `Entry ${index + 1}: Calculated work length must be positive.`;
    if (!d.isLengthConfirmed) {
      return `Entry ${index + 1}: Please tick "Confirm calculated chainage length" before saving.`;
    }

    if (act.measurementFormula === 'DIRECT_QTY') {
      if (directQty === null || !Number.isFinite(directQty) || directQty <= 0) {
        return `Entry ${index + 1}: Enter a positive Planned Quantity (${act.unit}) for ${act.shortName}.`;
      }
      return null;
    }

    const isPendingVol =
      act.measurementFormula === 'VOLUME_L_W_D' &&
      act.measurementRuleStatus === 'PENDING_CONFIRMATION';

    if (isPendingVol && directQty !== null && Number.isFinite(directQty) && directQty > 0) {
      if (!d.isQuantityConfirmed) {
        return `Entry ${index + 1}: Please tick "Confirm and use calculated quantity" before saving.`;
      }
      return null;
    }

    if (act.requiresWidth && (widthM === null || !Number.isFinite(widthM) || widthM <= 0)) {
      return `Entry ${index + 1}: Planned Width (m) must be greater than 0 for ${act.shortName}.`;
    }
    if (act.requiresDepth && (depthM === null || !Number.isFinite(depthM) || depthM <= 0)) {
      return `Entry ${index + 1}: Planned Depth (m) must be greater than 0 for ${act.shortName}.`;
    }
    if (!calc.quantity || calc.quantity <= 0) {
      return `Entry ${index + 1}: Planned Quantity must be greater than 0.`;
    }
    if (!d.isQuantityConfirmed) {
      return `Entry ${index + 1}: Please tick "Confirm and use calculated quantity" before saving.`;
    }
    return null;
  };

  const persistMorningEntry = async (
    d: WorkEntryDraft,
    index: number
  ): Promise<DailyWorkEntry | null> => {
    const err = validateMorningDraft(d, index);
    if (err) {
      setGlobalError(err);
      return null;
    }
    const { act, fromM, toM, widthM, depthM, calc } = evalMorningMetrics(d);
    if (!act || fromM === null || toM === null) return null;

    const baseFields: Record<string, any> = {
      workDate: d.workDate,
      activityId: d.activityId,
      side: d.side,
      lane: d.lane,
      plannedFromChainageM: fromM,
      plannedToChainageM: toM,
      plannedWidthM: act.requiresWidth ? widthM : null,
      plannedDepthM: act.requiresDepth ? depthM : null,
      plannedQty: calc.quantity,
      plannedRemarks: d.remarks.trim(),
    };

    try {
      let saved: DailyWorkEntry | null = null;
      if (!d.savedEntryId) {
        const res = await apiFetch('/api/work-entries', {
          method: 'POST',
          body: JSON.stringify({
            projectId: project?._id,
            ...baseFields,
            fromChainageM: fromM,
            toChainageM: toM,
            widthM: baseFields.plannedWidthM,
            depthM: baseFields.plannedDepthM,
            entryStage: 'BEFORE',
            status: 'PLANNED',
            remarks: d.remarks.trim(),
            ...(prefillFromRfi?._id ? { rfiId: prefillFromRfi._id } : {}),
          }),
        });
        saved = res?.data?.entry || null;
      } else {
        const prev = d.savedEntry;
        const unchanged =
          prev &&
          prev.workDate === baseFields.workDate &&
          prev.activityId === baseFields.activityId &&
          prev.side === baseFields.side &&
          prev.lane === baseFields.lane &&
          prev.plannedFromChainageM === baseFields.plannedFromChainageM &&
          prev.plannedToChainageM === baseFields.plannedToChainageM &&
          (prev.plannedWidthM ?? null) === (baseFields.plannedWidthM ?? null) &&
          (prev.plannedDepthM ?? null) === (baseFields.plannedDepthM ?? null) &&
          prev.plannedQty === baseFields.plannedQty &&
          (prev.plannedRemarks || '') === (baseFields.plannedRemarks || '');

        if (unchanged && prev) {
          saved = prev;
        } else {
          const res = await apiFetch(`/api/work-entries/${d.savedEntryId}`, {
            method: 'PUT',
            body: JSON.stringify({
              ...baseFields,
              fromChainageM: fromM,
              toChainageM: toM,
              isGeneralEdit: true,
              editReason:
                editReason.trim().length >= 5
                  ? editReason.trim()
                  : 'Updated morning planned work parameters',
            }),
          });
          saved = res?.data?.entry || null;
        }
      }

      if (saved) {
        setEntries((prev) =>
          prev.map((item) =>
            item.localId === d.localId
              ? {
                  ...item,
                  savedEntryId: saved!._id,
                  savedEntry: saved!,
                  saveStatus: 'saved',
                  actualFromKmStr: item.actualFromKmStr || metresToCanonicalInput(saved!.plannedFromChainageM),
                  actualToKmStr: item.actualToKmStr || metresToCanonicalInput(saved!.plannedToChainageM),
                  actualWidthStr:
                    item.actualWidthStr ||
                    (saved!.plannedWidthM ? String(saved!.plannedWidthM) : getDefaultWidthStrForActivity(act)),
                  actualDepthStr:
                    item.actualDepthStr ||
                    (saved!.plannedDepthM ? String(saved!.plannedDepthM) : getDefaultDepthStrForActivity(act)),
                  errorMessage: undefined,
                  conflictEntry: undefined,
                }
              : item
          )
        );
      }
      return saved;
    } catch (e: any) {
      setEntries((prev) =>
        prev.map((item) =>
          item.localId === d.localId
            ? {
                ...item,
                saveStatus: 'error',
                errorMessage: e?.message || 'Failed to save planned work.',
                conflictEntry: e?.data?.conflictEntry,
              }
            : item
        )
      );
      return null;
    }
  };

  const ensureEntrySavedForPhoto = async (localId: string): Promise<string | null> => {
    const idx = entries.findIndex((e) => e.localId === localId);
    if (idx < 0) return null;
    const d = entries[idx];
    if (d.savedEntryId) return d.savedEntryId;

    const validationErr = validateMorningDraft(d, idx);
    if (validationErr) {
      setGlobalError(validationErr);
      return null;
    }
    const saved = await persistMorningEntry(d, idx);
    if (saved) {
      onEntryCreatedOrUpdated();
      return saved._id;
    }
    return null;
  };

  const handleSaveMorningPlan = async (e?: React.FormEvent): Promise<boolean> => {
    if (e) e.preventDefault();
    setGlobalError(null);
    setMorningSavedBanner(null);

    for (let i = 0; i < entries.length; i++) {
      const err = validateMorningDraft(entries[i], i);
      if (err) {
        setGlobalError(err);
        return false;
      }
      if (!isBeforePhotoSatisfied(entries[i])) {
        setGlobalError(
          `BEFORE WORK PHOTO REQUIRED (Entry ${i + 1}): Capture at least 1 live camera Before Work photo passing strict 100 m GPS verification before submitting.`
        );
        return false;
      }
    }

    setIsSubmittingAll(true);
    let anyFailed = false;
    for (let i = 0; i < entries.length; i++) {
      const saved = await persistMorningEntry(entries[i], i);
      if (!saved) anyFailed = true;
    }
    setIsSubmittingAll(false);

    if (anyFailed) {
      setGlobalError('Some planned entries could not be saved. Review errors highlighted below.');
      return false;
    }

    onEntryCreatedOrUpdated();
    setMorningSavedBanner(
      'Morning Planned Work saved to BFHL MongoDB with status PLANNED. You can close now and return in the evening, or proceed to Evening Actual Work.'
    );
    return true;
  };

  const handleProceedToAfterStage = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError(null);

    for (let i = 0; i < entries.length; i++) {
      const err = validateMorningDraft(entries[i], i);
      if (err) {
        setGlobalError(err);
        return;
      }
      if (!isBeforePhotoSatisfied(entries[i])) {
        setGlobalError(
          `BEFORE WORK PHOTO REQUIRED (Entry ${i + 1}): Capture at least 1 live camera Before Work photo passing strict 100 m GPS verification before proceeding to Evening Actual Work.`
        );
        return;
      }
    }

    // Ensure every draft is saved first
    const needsSave = entries.some((d) => !d.savedEntryId);
    if (needsSave) {
      const ok = await handleSaveMorningPlan();
      if (!ok) return;
    }

    // Initialize evening defaults from planned values where blank, keeping confirmations unchecked for fresh verification
    setEntries((prev) =>
      prev.map((d) => {
        const act = activityMap.get(d.activityId);
        return {
          ...d,
          actualFromKmStr: d.actualFromKmStr || d.fromKmStr,
          actualToKmStr: d.actualToKmStr || d.toKmStr,
          actualWidthStr: d.actualWidthStr || d.widthStr || getDefaultWidthStrForActivity(act),
          actualDepthStr: d.actualDepthStr || d.depthStr || getDefaultDepthStrForActivity(act),
          actualIsLengthConfirmed:
            d.entryStage === 'COMPLETED' ? d.actualIsLengthConfirmed : false,
          actualIsQuantityConfirmed:
            d.entryStage === 'COMPLETED' ? d.actualIsQuantityConfirmed : false,
        };
      })
    );

    setCurrentStep(2);
  };

  const handleFinalizeActuals = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError(null);

    for (let i = 0; i < entries.length; i++) {
      const d = entries[i];
      const m = evalEveningMetrics(d);
      if (!m.act) continue;

      if (m.fromM === null || m.toM === null) {
        setGlobalError(m.chainage.errorMessage || `Entry ${i + 1}: Enter Actual From and To Chainage.`);
        return;
      }
      if (m.chainage.errorMessage) {
        setGlobalError(`Entry ${i + 1}: ${m.chainage.errorMessage}`);
        return;
      }
      if (!d.actualIsLengthConfirmed) {
        setGlobalError(`Entry ${i + 1}: Please tick "Confirm calculated chainage length" for actual work.`);
        return;
      }
      const isPendingVolActual =
        m.act.measurementFormula === 'VOLUME_L_W_D' &&
        m.act.measurementRuleStatus === 'PENDING_CONFIRMATION';
      if (
        !(isPendingVolActual && d.actualQtyManuallyEdited && m.achievedQty !== null && m.achievedQty >= 0)
      ) {
        if (m.act.requiresWidth && (!m.widthM || m.widthM <= 0)) {
          setGlobalError(`Entry ${i + 1}: Actual Width (m) must be greater than 0.`);
          return;
        }
        if (m.act.requiresDepth && (!m.depthM || m.depthM <= 0)) {
          setGlobalError(`Entry ${i + 1}: Actual Depth (m) must be greater than 0.`);
          return;
        }
      }
      if (m.achievedQty === null || !Number.isFinite(m.achievedQty) || m.achievedQty < 0) {
        setGlobalError(`Entry ${i + 1}: Enter a valid non-negative Actual Achieved Quantity.`);
        return;
      }
      if (m.act.measurementFormula !== 'DIRECT_QTY' && !d.actualIsQuantityConfirmed) {
        setGlobalError(`Entry ${i + 1}: Please tick "Confirm and use calculated quantity" for actual achieved work.`);
        return;
      }
      if (m.act.checklistTemplateKey && !d.hasCompletedChecklist) {
        setGlobalError(
          `Entry ${i + 1}: Complete the ${m.act.checklistTemplateKey} Quality Inspection Checklist before submitting After Work.`
        );
        return;
      }
      if (!isBeforePhotoSatisfied(d)) {
        setGlobalError(
          `BEFORE WORK PHOTO REQUIRED (Entry ${i + 1}): A GPS-verified live camera Before Work photo is mandatory before finalizing.`
        );
        return;
      }
      if (!isAfterPhotoSatisfied(d)) {
        setGlobalError(
          `AFTER WORK PHOTO REQUIRED (Entry ${i + 1}): Capture at least 1 live camera After Work photo passing strict 100 m GPS verification before finalizing completed work.`
        );
        return;
      }
    }

    if (isEditing && entries[0]?.entryStage === 'COMPLETED' && editReason.trim().length < 5) {
      setGlobalError('A mandatory reason for modification (minimum 5 characters) is required when editing a completed entry.');
      return;
    }

    setIsSubmittingAll(true);
    let anyFailed = false;

    for (let i = 0; i < entries.length; i++) {
      const d = entries[i];
      if (!d.savedEntryId) continue;
      const m = evalEveningMetrics(d);

      try {
        const res = await apiFetch(`/api/work-entries/${d.savedEntryId}`, {
          method: 'PUT',
          body: JSON.stringify({
            entryStage: 'COMPLETED',
            isGeneralEdit: isEditing && d.entryStage === 'COMPLETED',
            actualFromChainageM: m.fromM,
            actualToChainageM: m.toM,
            actualWidthM: m.act?.requiresWidth ? m.widthM : null,
            actualDepthM: m.act?.requiresDepth ? m.depthM : null,
            actualAchievedQty: m.achievedQty,
            actualRemarks: d.actualRemarks.trim(),
            ...(editReason.trim().length >= 5 ? { editReason: editReason.trim() } : {}),
          }),
        });
        const updated = res?.data?.entry;
        if (updated) {
          updateDraft(d.localId, { savedEntry: updated, saveStatus: 'saved' });
        }
      } catch (err: any) {
        anyFailed = true;
        setEntries((prev) =>
          prev.map((item) =>
            item.localId === d.localId
              ? {
                  ...item,
                  saveStatus: 'error',
                  errorMessage: err?.message || 'Failed to finalize actual work.',
                  conflictEntry: err?.data?.conflictEntry,
                }
              : item
          )
        );
      }
    }

    setIsSubmittingAll(false);
    if (anyFailed) {
      setGlobalError('Some entries could not be finalized. Please review the highlighted errors.');
    } else {
      onEntryCreatedOrUpdated();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="relative w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[92vh] bg-[#0A101D] border-0 sm:border sm:border-white/15 rounded-none sm:rounded-2xl shadow-2xl shadow-black/90 flex flex-col text-white font-sans overflow-hidden">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3 sm:py-4 border-b border-white/10 bg-[#060D17]">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-lg bg-[#00E599]/15 border border-[#00E599]/30 flex items-center justify-center text-[#00E599] shrink-0">
              <HardHat className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white leading-tight truncate">
                {currentStep === 1
                  ? isEditing
                    ? `Edit Morning Planned Work Details (${entries[0]?.workDate || ''})`
                    : `Step 1 – Morning Planned Work Entry (${entries.length} ${entries.length === 1 ? 'Location' : 'Locations'})`
                  : `Step 2 – Evening Actual Work Entry (${entries.length} ${entries.length === 1 ? 'Location' : 'Locations'})`}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                {currentStep === 1
                  ? 'Select BFHL BOQ activity, chainage, dimensions, and capture before-work photos'
                  : 'Record actual executed chainage, dimensions, achieved quantity, and after-work photos'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto">
            <div className="flex items-center gap-1.5 text-xs font-semibold flex-1 sm:flex-none">
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className={`flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  currentStep === 1
                    ? 'bg-[#00E599] text-black font-bold'
                    : 'bg-white/10 text-slate-300 hover:text-white'
                }`}
              >
                1. Before Work ({entries.length})
              </button>
              <span className="text-slate-600 hidden xs:inline">→</span>
              <button
                type="button"
                onClick={handleProceedToAfterStage}
                className={`flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  currentStep === 2
                    ? 'bg-[#00E599] text-black font-bold'
                    : 'bg-white/10 text-slate-300 hover:text-white'
                }`}
              >
                2. After Work ({entries.length})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="text-slate-400 hover:text-white min-h-[40px] min-w-[40px] flex items-center justify-center p-1.5 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {prefillFromRfi && !isEditing && (
            <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-cyan-200">
                <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>
                  Continuing from RFI <strong className="font-mono text-white">{prefillFromRfi.rfiNumber}</strong>
                  {prefillFromRfi.fromChainageM != null && prefillFromRfi.toChainageM != null
                    ? ` (Ch. ${formatChainagePlus(prefillFromRfi.fromChainageM)} → ${formatChainagePlus(
                        prefillFromRfi.toChainageM
                      )})`
                    : ''}
                  . Verify chainage length, calculated quantity, live GPS camera photos, and QC before submitting.
                </span>
              </div>
            </div>
          )}
          {globalError && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 font-medium leading-relaxed">{globalError}</div>
            </div>
          )}

          {/* Optional Audit History Drawer when editing */}
          {isEditing && auditLogs.length > 0 && (
            <div className="rounded-xl bg-white/5 border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAuditLogs((p) => !p)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-white/5 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <History className="w-4 h-4 text-cyan-400" />
                  Audit History ({auditLogs.length} revision{auditLogs.length === 1 ? '' : 's'})
                </span>
                <span className="text-cyan-400">{showAuditLogs ? 'Hide' : 'View'}</span>
              </button>
              {showAuditLogs && (
                <div className="p-4 border-t border-white/10 space-y-2 max-h-48 overflow-y-auto">
                  {auditLogs.map((log) => (
                    <div key={log._id} className="p-2.5 rounded-lg bg-black/40 border border-white/5 text-[11px] space-y-1">
                      <div className="flex justify-between text-slate-300">
                        <strong>{log.editorName}</strong>
                        <span className="font-mono text-slate-400">
                          {new Date(log.editedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-amber-300">Reason: {log.editReason}</div>
                      <div className="font-mono text-slate-400">
                        Changed: {log.changedFields.join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ===============================================================
              STEP 1: MORNING PLANNED WORK
              =============================================================== */}
          {currentStep === 1 && (
            <form onSubmit={handleProceedToAfterStage} className="space-y-6">
              {entries.map((draft, index) => {
                const m = evalMorningMetrics(draft);
                const selectedAct = m.act;
                const filteredActs = activities.filter(
                  (a) => a.activityType === draft.activityType
                );
                const sideIntervals = (project?.workIntervals || []).filter(
                  (iv) => iv.side === draft.side
                );

                return (
                  <div
                    key={draft.localId}
                    className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${
                      draft.saveStatus === 'error'
                        ? 'bg-rose-950/20 border-rose-500/50'
                        : draft.savedEntryId
                        ? 'bg-emerald-950/15 border-emerald-500/30'
                        : 'bg-[#0E1524] border-white/10'
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-center justify-between pb-3 border-b border-white/10">
                      <div className="flex items-center gap-3">
                        <span className="px-2.5 py-1 rounded-lg bg-[#00E599]/20 border border-[#00E599]/40 text-[#00E599] font-mono font-bold text-xs uppercase">
                          Entry {index + 1}
                        </span>
                        <h4 className="text-sm font-bold text-white">
                          {selectedAct ? selectedAct.shortName : 'Select Activity'}
                        </h4>
                        {draft.savedEntryId && (
                          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[11px] font-semibold">
                            <Check className="w-3 h-3 text-[#00E599]" /> Saved (ID: #{draft.savedEntryId.slice(-6)})
                          </span>
                        )}
                      </div>

                      {entries.length > 1 && !draft.savedEntryId && !isEditing && (
                        <button
                          type="button"
                          onClick={() =>
                            setEntries((prev) => prev.filter((item) => item.localId !== draft.localId))
                          }
                          className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    {draft.errorMessage && (
                      <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs space-y-1">
                        <div className="flex items-center gap-2 font-semibold">
                          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          <span>{draft.errorMessage}</span>
                        </div>
                        {draft.conflictEntry && (
                          <div className="font-mono text-[11px] bg-black/40 p-2 rounded border border-rose-500/30">
                            Conflicting work: {draft.conflictEntry.workDate} •{' '}
                            {draft.conflictEntry.activityShortName} • {draft.conflictEntry.side} (
                            {draft.conflictEntry.lane}) • Ch. {draft.conflictEntry.fromChainageText} →{' '}
                            {draft.conflictEntry.toChainageText}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Row 1: Work Date & 2-Level Activity Dropdown */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                          Work Date *
                        </label>
                        <input
                          type="date"
                          value={draft.workDate}
                          onChange={(e) =>
                            updateDraft(draft.localId, { workDate: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#00E599]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                          1. Activity Type *
                        </label>
                        <select
                          value={draft.activityType}
                          onChange={(e) =>
                            handleActivityTypeChange(
                              draft.localId,
                              e.target.value as ActivityTypeCategory
                            )
                          }
                          className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#00E599]"
                        >
                          <option value="Main" className="bg-slate-900">
                            Main
                          </option>
                          <option value="Miscellaneous" className="bg-slate-900">
                            Miscellaneous
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                          2. Activity Short Name *
                        </label>
                        <select
                          value={draft.activityId}
                          onChange={(e) => handleActivityChange(draft.localId, e.target.value)}
                          className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#00E599]"
                        >
                          {filteredActs.map((a) => (
                            <option key={a._id} value={a._id} className="bg-slate-900 text-white">
                              {a.shortName} ({a.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* 3. BOQ Description, Unit, Target Quantity & Formula */}
                    {selectedAct && (
                      <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#00E599]">
                            BOQ S.No {selectedAct.boqSNo} • {selectedAct.shortName}
                          </span>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                            <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10 text-slate-200">
                              Unit: <strong>{selectedAct.unit}</strong>
                            </span>
                            <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10 text-slate-200">
                              BOQ Target:{' '}
                              <strong>
                                {formatQty(selectedAct.boqTargetQty, selectedAct.unit)}
                              </strong>{' '}
                              {selectedAct.unit}
                            </span>
                          </div>
                        </div>
                        <p className="text-slate-300 leading-relaxed">{selectedAct.boqDescription}</p>
                        <div className="flex items-center gap-1.5 text-[11px] text-cyan-300">
                          <Info className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Formula:{' '}
                            <strong>
                              {selectedAct.measurementFormula === 'AREA_L_W'
                                ? 'Length × Width'
                                : selectedAct.measurementFormula === 'VOLUME_L_W_D'
                                ? 'Length × Width × Depth'
                                : 'Direct Entered Quantity'}
                            </strong>
                            {selectedAct.measurementRuleStatus === 'PENDING_CONFIRMATION' &&
                              ` — ${selectedAct.measurementRuleNote}`}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Row 2: Side & Lane */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                          Carriageway Side *
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {(project?.confirmedSides || ['LHS', 'RHS']).map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => updateDraft(draft.localId, { side: s })}
                              className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                                draft.side === s
                                  ? 'bg-[#00E599] text-black border-[#00E599]'
                                  : 'bg-[#141C2B] text-slate-300 border-white/10 hover:bg-white/5'
                              }`}
                            >
                              {s === 'LHS'
                                ? 'LHS (Left Hand)'
                                : s === 'RHS'
                                ? 'RHS (Right Hand)'
                                : s}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                          Physical Lane *
                        </label>
                        <select
                          value={draft.lane}
                          onChange={(e) => updateDraft(draft.localId, { lane: e.target.value })}
                          className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-[#00E599]"
                        >
                          {(project?.laneOptions || ['F/L', 'S/L', 'F/L & S/L']).map((l) => (
                            <option key={l} value={l} className="bg-slate-900">
                              {l === 'F/L'
                                ? 'Fast Lane (F/L)'
                                : l === 'S/L'
                                ? 'Slow Lane (S/L)'
                                : l === 'F/L & S/L'
                                ? 'Both Lanes (F/L & S/L)'
                                : l}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Row 3: Chainage Inputs & Calculated Length */}
                    <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                          <Ruler className="w-4 h-4 text-[#00E599]" /> Planned Work Chainage
                        </span>
                        <span className="text-slate-400">
                          Calculated Work Length:{' '}
                          <strong className="text-white font-mono">
                            {m.chainage.isValidRange ? `${formatQty(m.lengthM)} m` : '0 m'}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            From Chainage (m) *{' '}
                            {m.fromM !== null && (
                              <span className="text-cyan-400 font-mono">
                                ({m.chainage.fromFormatted})
                              </span>
                            )}
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draft.fromKmStr}
                            onChange={(e) =>
                              updateDraft(draft.localId, {
                                fromKmStr: e.target.value,
                                isLengthConfirmed: false,
                                isQuantityConfirmed: false,
                              })
                            }
                            placeholder="e.g. 192000 (Ch. 192+000)"
                            className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-base sm:text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            To Chainage (m) *{' '}
                            {m.toM !== null && (
                              <span className="text-cyan-400 font-mono">
                                ({m.chainage.toFormatted})
                              </span>
                            )}
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draft.toKmStr}
                            onChange={(e) =>
                              updateDraft(draft.localId, {
                                toKmStr: e.target.value,
                                isLengthConfirmed: false,
                                isQuantityConfirmed: false,
                              })
                            }
                            placeholder="e.g. 193000 (Ch. 193+000)"
                            className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-base sm:text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                          />
                        </div>
                      </div>

                      {sideIntervals.length > 0 && (
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            Optional: Quick-fill from UpdatedBOQ01 {draft.side} work interval
                          </label>
                          <select
                            value=""
                            onChange={(e) => {
                              const iv = sideIntervals.find(
                                (x) => String(x.slNo) === e.target.value
                              );
                              if (iv) {
                                updateDraft(draft.localId, {
                                  fromKmStr: String(iv.fromChainageM),
                                  toKmStr: String(iv.toChainageM),
                                  isLengthConfirmed: false,
                                  isQuantityConfirmed: false,
                                });
                              }
                            }}
                            className="w-full px-3 py-1.5 bg-[#141C2B] border border-white/10 rounded-xl text-xs font-mono text-slate-300 focus:outline-none focus:border-[#00E599]"
                          >
                            <option value="">
                              -- Select a {draft.side} interval ({sideIntervals.length} available) --
                            </option>
                            {sideIntervals.map((iv) => (
                              <option key={iv.slNo} value={iv.slNo} className="bg-slate-900">
                                #{iv.slNo}: Ch. {formatChainagePlus(iv.fromChainageM)} → Ch.{' '}
                                {formatChainagePlus(iv.toChainageM)} ({formatQty(iv.lengthM)} m)
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {m.chainage.errorMessage && (
                        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                          <span>{m.chainage.errorMessage}</span>
                        </div>
                      )}

                      {m.chainage.isValidRange && (
                        <div
                          className={`p-3 rounded-xl border space-y-2 text-xs ${
                            draft.isLengthConfirmed
                              ? 'bg-[#00E599]/10 border-[#00E599]/40'
                              : 'bg-cyan-500/10 border-cyan-500/30'
                          }`}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono">
                            <div>
                              <span className="text-[10px] font-sans uppercase text-slate-400 block">
                                From
                              </span>
                              <strong className="text-cyan-300">{m.chainage.fromFormatted}</strong>
                            </div>
                            <div>
                              <span className="text-[10px] font-sans uppercase text-slate-400 block">
                                To
                              </span>
                              <strong className="text-cyan-300">{m.chainage.toFormatted}</strong>
                            </div>
                            <div>
                              <span className="text-[10px] font-sans uppercase text-slate-400 block">
                                Calculated Work Length
                              </span>
                              <strong className="text-white">{formatQty(m.lengthM)} m</strong>
                            </div>
                          </div>
                          <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                            <input
                              type="checkbox"
                              checked={draft.isLengthConfirmed}
                              onChange={(e) =>
                                updateDraft(draft.localId, {
                                  isLengthConfirmed: e.target.checked,
                                })
                              }
                              className="w-4 h-4 rounded text-[#00E599] bg-[#141C2B] border-white/20 cursor-pointer"
                            />
                            <span
                              className={
                                draft.isLengthConfirmed
                                  ? 'text-[#00E599] font-semibold'
                                  : 'text-slate-200 font-medium'
                              }
                            >
                              Confirm calculated chainage length
                            </span>
                          </label>
                        </div>
                      )}
                    </div>

                    {/* Row 4: Planned Parameters & Quantity */}
                    {selectedAct && (
                      <div className="p-3.5 rounded-xl bg-blue-950/20 border border-blue-500/30 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-blue-300 flex items-center gap-1.5">
                            <Layers className="w-4 h-4 text-blue-400" /> Planned Parameters (Morning Plan)
                          </span>
                          <span className="text-blue-400 font-mono text-[11px] font-bold">
                            Status: PLANNED
                          </span>
                        </div>

                        {selectedAct.measurementRuleStatus === 'PENDING_CONFIRMATION' && (
                          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              <strong>BOQ Measurement Rule Pending Confirmation:</strong>{' '}
                              {selectedAct.measurementRuleNote ||
                                'No unconfirmed thickness or conversion factor is pre-filled. Verify actual site dimensions or enter confirmed quantity.'}
                            </span>
                          </div>
                        )}

                        <div
                          className={`grid grid-cols-1 ${
                            selectedAct.requiresDepth ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                          } gap-3`}
                        >
                          {selectedAct.requiresWidth && (
                            <div>
                              <label className="block text-[11px] text-slate-300 mb-1">
                                Planned Width (m) *{' '}
                                {selectedAct.measurementFormula === 'AREA_L_W' && (
                                  <span className="text-[10px] font-mono text-cyan-400">
                                    (Default: 3.5 m, editable)
                                  </span>
                                )}
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={draft.widthStr}
                                onChange={(e) =>
                                  updateDraft(draft.localId, {
                                    widthStr: e.target.value,
                                    isQuantityConfirmed: false,
                                  })
                                }
                                placeholder="Enter width (m)"
                                className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                              />
                            </div>
                          )}

                          {selectedAct.requiresDepth && (
                            <div>
                              <label className="block text-[11px] text-slate-300 mb-1">
                                Planned Depth (m){' '}
                                {selectedAct.measurementRuleStatus === 'CONFIRMED_BY_BOQ' ? '*' : '(if verified)'}
                              </label>
                              <input
                                type="number"
                                step="0.001"
                                min="0.001"
                                value={draft.depthStr}
                                onChange={(e) =>
                                  updateDraft(draft.localId, {
                                    depthStr: e.target.value,
                                    isQuantityConfirmed: false,
                                  })
                                }
                                placeholder="e.g. 0.030 or 0.075"
                                className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                              />
                              {draft.depthStr && Number(draft.depthStr) > 0 && (
                                <span className="text-[10px] font-mono text-slate-400 block mt-1">
                                  = {Math.round(Number(draft.depthStr) * 1000)} mm
                                </span>
                              )}
                            </div>
                          )}

                          <div>
                            <label className="block text-[11px] text-slate-300 mb-1">
                              Planned Quantity ({selectedAct.unit}) *
                            </label>
                            {selectedAct.measurementFormula === 'DIRECT_QTY' ? (
                              <input
                                type="number"
                                step="0.001"
                                min="0.001"
                                value={draft.directQtyStr}
                                onChange={(e) =>
                                  updateDraft(draft.localId, {
                                    directQtyStr: e.target.value,
                                    isQuantityConfirmed: true,
                                  })
                                }
                                placeholder={`Enter quantity in ${selectedAct.unit}`}
                                className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                              />
                            ) : (
                              <div>
                                <input
                                  type="text"
                                  readOnly={
                                    !(
                                      selectedAct.measurementFormula === 'VOLUME_L_W_D' &&
                                      selectedAct.measurementRuleStatus === 'PENDING_CONFIRMATION'
                                    )
                                  }
                                  value={
                                    selectedAct.measurementFormula === 'VOLUME_L_W_D' &&
                                    selectedAct.measurementRuleStatus === 'PENDING_CONFIRMATION' &&
                                    draft.directQtyStr !== ''
                                      ? draft.directQtyStr
                                      : m.calc.quantity !== null
                                      ? formatQty(m.calc.quantity, selectedAct.unit)
                                      : ''
                                  }
                                  onChange={(e) => {
                                    if (
                                      selectedAct.measurementFormula === 'VOLUME_L_W_D' &&
                                      selectedAct.measurementRuleStatus === 'PENDING_CONFIRMATION'
                                    ) {
                                      updateDraft(draft.localId, {
                                        directQtyStr: e.target.value,
                                        isQuantityConfirmed: false,
                                      });
                                    }
                                  }}
                                  placeholder="Auto-calculated"
                                  className={`w-full px-3 py-2 bg-[#141C2B] border rounded-xl text-sm font-mono ${
                                    draft.isQuantityConfirmed
                                      ? 'border-[#00E599] text-[#00E599] font-bold bg-[#00E599]/10'
                                      : 'border-white/15 text-slate-200'
                                  }`}
                                />
                                <div className="mt-2 flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    id={`confirm-qty-${draft.localId}`}
                                    checked={draft.isQuantityConfirmed}
                                    disabled={
                                      !m.chainage.isValidRange ||
                                      !m.calc.quantity ||
                                      m.calc.quantity <= 0
                                    }
                                    onChange={(e) =>
                                      updateDraft(draft.localId, {
                                        isQuantityConfirmed: e.target.checked,
                                      })
                                    }
                                    className="w-4 h-4 rounded text-[#00E599] bg-[#141C2B] border-white/20 cursor-pointer disabled:opacity-40"
                                  />
                                  <label
                                    htmlFor={`confirm-qty-${draft.localId}`}
                                    className={`text-xs cursor-pointer select-none ${
                                      draft.isQuantityConfirmed
                                        ? 'text-[#00E599] font-semibold'
                                        : 'text-slate-300'
                                    }`}
                                  >
                                    Confirm and use calculated quantity
                                  </label>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {m.calc.explanation && (
                          <div className="text-[11px] font-mono text-cyan-300">
                            Calculation: {m.calc.explanation}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Remarks */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                        Remarks / Pre-Work Observations
                      </label>
                      <input
                        type="text"
                        value={draft.remarks}
                        onChange={(e) => updateDraft(draft.localId, { remarks: e.target.value })}
                        placeholder="Optional notes regarding surface condition, traffic diversions..."
                        className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00E599]"
                      />
                    </div>

                    {/* BEFORE WORK PHOTO CAPTURE */}
                    <div
                      className={`pt-3 mt-2 border-t space-y-2 rounded-xl p-3 ${
                        isBeforePhotoSatisfied(draft)
                          ? 'border-emerald-500/35 bg-emerald-500/[0.03]'
                          : 'border-amber-500/40 bg-amber-500/[0.03]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Camera className="w-4 h-4 text-[#00E599]" />
                          <span className="text-xs font-bold text-white uppercase tracking-wider">
                            Before Work Photos &amp; Evidence Category *
                          </span>
                          {isBeforePhotoSatisfied(draft) ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono font-bold text-[#00E599]">
                              ✓ GPS VERIFIED
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-[10px] font-mono font-bold text-rose-300">
                              BEFORE WORK PHOTO REQUIRED
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          Strict live camera capture with ≤100 m GPS verification required before submitting
                        </span>
                      </div>

                      <PhotoSection
                        stage="BEFORE"
                        entryId={draft.savedEntryId || ''}
                        evidenceCategories={
                          selectedAct?.evidenceCategories || ['Work Execution', 'Other']
                        }
                        workFromChainageM={m.fromM}
                        workToChainageM={m.toM}
                        alignmentAvailable={!!project?.gpsConfig.alignmentAvailable}
                        alignmentMinChainageM={project?.gpsConfig.alignmentMinChainageM ?? null}
                        alignmentMaxChainageM={project?.gpsConfig.alignmentMaxChainageM ?? null}
                        maxDistanceM={project?.gpsConfig.maxDistanceM ?? 100}
                        maxAccuracyM={project?.gpsConfig.maxAccuracyM ?? 150}
                        photos={draft.photos}
                        verification={draft.verificationStatus?.before || defaultStageVerification}
                        onEnsureEntryId={() => ensureEntrySavedForPhoto(draft.localId)}
                        onPhotosUpdated={(resolvedId) => {
                          const targetId = resolvedId || draft.savedEntryId;
                          if (targetId) {
                            fetchPhotosForEntry(draft.localId, targetId);
                            onEntryCreatedOrUpdated();
                          }
                        }}
                      />
                    </div>
                  </div>
                );
              })}

              {!isEditing && (
                <button
                  type="button"
                  onClick={() =>
                    setEntries((prev) => [
                      ...prev,
                      createEmptyDraft(entries[entries.length - 1]?.workDate || getTodayIstDate(), activities, project),
                    ])
                  }
                  className="w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-[#00E599]/40 hover:border-[#00E599] bg-[#00E599]/5 hover:bg-[#00E599]/10 text-[#00E599] font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Add Another Work Entry (Same Session / Date)</span>
                </button>
              )}

              {morningSavedBanner && (
                <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-[#00E599] shrink-0" />
                  <span>{morningSavedBanner}</span>
                </div>
              )}

              <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <span className="text-xs text-slate-400">
                  {entries.length} {entries.length === 1 ? 'work plan configured' : 'work plans configured'}
                </span>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-sm font-semibold cursor-pointer"
                  >
                    Done / Close
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveMorningPlan}
                    disabled={isSubmittingAll}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-blue-600/30 hover:bg-blue-600/40 text-blue-300 border border-blue-500/40 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmittingAll ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving Plan...</span>
                      </>
                    ) : (
                      <span>💾 Save Planned Work (Morning)</span>
                    )}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingAll}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] hover:from-[#00F5A3] hover:to-[#00C583] text-black font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#00E599]/20 cursor-pointer disabled:opacity-50"
                  >
                    <span>Enter Evening Actual Work →</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* ===============================================================
              STEP 2: EVENING ACTUAL WORK
              =============================================================== */}
          {currentStep === 2 && (
            <form onSubmit={handleFinalizeActuals} noValidate className="space-y-6">
              {entries.map((draft) => {
                const m = evalEveningMetrics(draft);
                const selectedAct = m.act;
                const statusPreview =
                  typeof m.achievedQty === 'number' && m.plannedQty > 0
                    ? m.achievedQty >= m.plannedQty
                      ? 'COMPLETED'
                      : m.achievedQty > 0
                      ? `PARTIAL (${Math.round(m.pct)}%)`
                      : 'PLANNED'
                    : 'PLANNED';

                return (
                  <div
                    key={draft.localId}
                    className="p-4 sm:p-5 rounded-2xl bg-[#0E1524] border border-white/10 space-y-4 shadow-lg"
                  >
                    {/* Locked Morning Plan Reference */}
                    <div className="p-4 rounded-xl bg-blue-950/25 border border-blue-500/35 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-blue-500/20 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold text-[10px] uppercase font-mono">
                            📋 Morning Planned Work (Reference)
                          </span>
                          <span className="font-bold text-white text-sm">
                            {selectedAct?.shortName || draft.savedEntry?.activityShortName}
                          </span>
                        </div>
                        {draft.savedEntryId && (
                          <span className="font-mono text-[11px] text-slate-400 bg-white/5 px-2 py-0.5 rounded border border-white/10">
                            Entry ID: #{draft.savedEntryId.slice(-6)}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
                        <div>
                          <span className="text-[10px] uppercase text-slate-400 block font-sans font-semibold">
                            Location:
                          </span>
                          <span className="text-white font-bold">
                            {draft.workDate} • {draft.side} • {draft.lane}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-400 block font-sans font-semibold">
                            Planned Stretch:
                          </span>
                          <span className="text-cyan-300 font-bold">
                            Ch. {formatChainagePlus(parseChainageInputToMetres(draft.fromKmStr))} →{' '}
                            {formatChainagePlus(parseChainageInputToMetres(draft.toKmStr))} (
                            {formatQty(evalMorningMetrics(draft).lengthM)} m)
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-400 block font-sans font-semibold">
                            Planned Dimensions:
                          </span>
                          <span className="text-slate-200">
                            {selectedAct?.requiresWidth ? `W: ${draft.widthStr || '—'}m` : 'Direct'}
                            {selectedAct?.requiresDepth ? ` | D: ${draft.depthStr || '—'}m` : ''}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-400 block font-sans font-semibold">
                            Planned Target:
                          </span>
                          <span className="text-[#00E599] font-bold text-sm">
                            {formatQty(m.plannedQty, selectedAct?.unit)} {selectedAct?.unit}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quality Inspection Checklist Gate (only if configured for this activity) */}
                    {selectedAct?.checklistTemplateKey && draft.savedEntryId && (
                      <div className="p-3.5 rounded-xl bg-[#081220] border border-amber-500/35 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5">
                          <ShieldCheck
                            className={`w-5 h-5 ${
                              draft.hasCompletedChecklist ? 'text-[#00E599]' : 'text-amber-400'
                            }`}
                          />
                          <div>
                            <div className="font-bold text-white">
                              {selectedAct.checklistTemplateKey} Quality Inspection Checklist
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {draft.hasCompletedChecklist
                                ? 'Checklist completed & verified'
                                : 'Required before submitting Evening Actual Work for this activity'}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setChecklistModalEntry({
                              entryId: draft.savedEntryId!,
                              shortName: selectedAct.shortName,
                            })
                          }
                          className={`min-h-[44px] sm:min-h-0 w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                            draft.hasCompletedChecklist
                              ? 'bg-white/10 hover:bg-white/15 text-slate-200 border border-white/15'
                              : 'bg-[#00E599] hover:bg-[#00F5A3] text-black'
                          }`}
                        >
                          <FileCheck className="w-4 h-4" />
                          <span>
                            {draft.hasCompletedChecklist
                              ? 'View / Edit Checklist'
                              : `Open ${selectedAct.checklistTemplateKey} Checklist`}
                          </span>
                        </button>
                      </div>
                    )}

                    {draft.errorMessage && (
                      <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        <span>{draft.errorMessage}</span>
                      </div>
                    )}

                    {/* Actual Executed Chainage */}
                    <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                          <Ruler className="w-4 h-4 text-[#00E599]" /> Actual Executed Chainage
                        </span>
                        <span className="text-slate-400">
                          Actual Work Length:{' '}
                          <strong className="text-white font-mono">
                            {m.chainage.isValidRange ? `${formatQty(m.lengthM)} m` : '0 m'}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Actual From Chainage (m) *{' '}
                            <span className="text-cyan-400 font-mono">
                              ({m.chainage.fromFormatted})
                            </span>
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draft.actualFromKmStr}
                            onChange={(e) =>
                              updateDraft(draft.localId, {
                                actualFromKmStr: e.target.value,
                                actualIsLengthConfirmed: false,
                                actualIsQuantityConfirmed: false,
                                actualQtyManuallyEdited: false,
                              })
                            }
                            placeholder="e.g. 192000 (Ch. 192+000)"
                            className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-base sm:text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Actual To Chainage (m) *{' '}
                            <span className="text-cyan-400 font-mono">
                              ({m.chainage.toFormatted})
                            </span>
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draft.actualToKmStr}
                            onChange={(e) =>
                              updateDraft(draft.localId, {
                                actualToKmStr: e.target.value,
                                actualIsLengthConfirmed: false,
                                actualIsQuantityConfirmed: false,
                                actualQtyManuallyEdited: false,
                              })
                            }
                            placeholder="e.g. 193000 (Ch. 193+000)"
                            className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-base sm:text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                          />
                        </div>
                      </div>

                      {m.chainage.errorMessage && (
                        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                          <span>{m.chainage.errorMessage}</span>
                        </div>
                      )}

                      {m.chainage.isValidRange && (
                        <div
                          className={`p-3 rounded-xl border space-y-2 text-xs ${
                            draft.actualIsLengthConfirmed
                              ? 'bg-[#00E599]/10 border-[#00E599]/40'
                              : 'bg-cyan-500/10 border-cyan-500/30'
                          }`}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono">
                            <div>
                              <span className="text-[10px] font-sans uppercase text-slate-400 block">
                                From
                              </span>
                              <strong className="text-cyan-300">{m.chainage.fromFormatted}</strong>
                            </div>
                            <div>
                              <span className="text-[10px] font-sans uppercase text-slate-400 block">
                                To
                              </span>
                              <strong className="text-cyan-300">{m.chainage.toFormatted}</strong>
                            </div>
                            <div>
                              <span className="text-[10px] font-sans uppercase text-slate-400 block">
                                Calculated Work Length
                              </span>
                              <strong className="text-white">{formatQty(m.lengthM)} m</strong>
                            </div>
                          </div>
                          <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                            <input
                              type="checkbox"
                              checked={draft.actualIsLengthConfirmed}
                              onChange={(e) =>
                                updateDraft(draft.localId, {
                                  actualIsLengthConfirmed: e.target.checked,
                                })
                              }
                              className="w-4 h-4 rounded text-[#00E599] bg-[#141C2B] border-white/20 cursor-pointer"
                            />
                            <span
                              className={
                                draft.actualIsLengthConfirmed
                                  ? 'text-[#00E599] font-semibold'
                                  : 'text-slate-200 font-medium'
                              }
                            >
                              Confirm calculated chainage length
                            </span>
                          </label>
                        </div>
                      )}
                    </div>

                    {selectedAct?.measurementRuleStatus === 'PENDING_CONFIRMATION' && (
                      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          <strong>BOQ Measurement Rule Pending Confirmation:</strong>{' '}
                          {selectedAct.measurementRuleNote ||
                            'No unconfirmed thickness or conversion factor is assumed. Enter verified site dimensions or actual achieved quantity.'}
                        </span>
                      </div>
                    )}

                    {/* Actual Measurements Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {selectedAct?.requiresWidth && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                            Actual Width (m) *
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={draft.actualWidthStr}
                            onChange={(e) =>
                              updateDraft(draft.localId, {
                                actualWidthStr: e.target.value,
                                actualQtyManuallyEdited: false,
                                actualIsQuantityConfirmed: false,
                              })
                            }
                            className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                          />
                        </div>
                      )}

                      {selectedAct?.requiresDepth && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                            Actual Depth (m){' '}
                            {selectedAct.measurementRuleStatus === 'CONFIRMED_BY_BOQ' ? '*' : ''}
                          </label>
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            value={draft.actualDepthStr}
                            onChange={(e) =>
                              updateDraft(draft.localId, {
                                actualDepthStr: e.target.value,
                                actualQtyManuallyEdited: false,
                                actualIsQuantityConfirmed: false,
                              })
                            }
                            className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-[#00E599]"
                          />
                        </div>
                      )}

                      <div className={selectedAct?.measurementFormula === 'DIRECT_QTY' ? 'sm:col-span-3' : ''}>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                          Actual Achieved Qty ({selectedAct?.unit}) *
                        </label>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={
                            selectedAct?.measurementFormula === 'DIRECT_QTY'
                              ? draft.actualQtyStr
                              : draft.actualQtyManuallyEdited
                              ? draft.actualQtyStr
                              : m.calc.quantity !== null
                              ? String(m.calc.quantity)
                              : ''
                          }
                          onChange={(e) =>
                            updateDraft(draft.localId, {
                              actualQtyStr: e.target.value,
                              actualQtyManuallyEdited: e.target.value !== '',
                              actualIsQuantityConfirmed:
                                selectedAct?.measurementFormula === 'DIRECT_QTY'
                                  ? true
                                  : false,
                            })
                          }
                          placeholder={
                            m.calc.quantity !== null
                              ? `Auto: ${m.calc.quantity}`
                              : `Enter ${selectedAct?.unit || 'quantity'}`
                          }
                          className={`w-full px-3 py-2 bg-[#141C2B] border rounded-xl text-sm font-mono focus:outline-none focus:border-[#00E599] ${
                            draft.actualIsQuantityConfirmed
                              ? 'border-[#00E599] text-[#00E599] font-bold bg-[#00E599]/10'
                              : 'border-white/15 text-white'
                          }`}
                        />
                        {selectedAct?.measurementFormula !== 'DIRECT_QTY' && m.calc.explanation && (
                          <span className="text-[11px] font-mono text-cyan-300 block mt-1">
                            Calculation: {m.calc.explanation}
                          </span>
                        )}
                        {selectedAct?.measurementFormula !== 'DIRECT_QTY' && (
                          <label className="mt-2 flex items-center gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={draft.actualIsQuantityConfirmed}
                              disabled={
                                !m.chainage.isValidRange ||
                                m.achievedQty === null ||
                                m.achievedQty < 0
                              }
                              onChange={(e) =>
                                updateDraft(draft.localId, {
                                  actualIsQuantityConfirmed: e.target.checked,
                                })
                              }
                              className="w-4 h-4 rounded text-[#00E599] bg-[#141C2B] border-white/20 cursor-pointer disabled:opacity-40"
                            />
                            <span
                              className={`text-xs ${
                                draft.actualIsQuantityConfirmed
                                  ? 'text-[#00E599] font-semibold'
                                  : 'text-slate-300'
                              }`}
                            >
                              Confirm and use calculated quantity
                            </span>
                          </label>
                        )}
                      </div>
                    </div>

                    {/* Live 4-Column Planned vs Actual Comparison Bar */}
                    <div className="p-3.5 rounded-xl bg-black/35 border border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center font-mono">
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-sans font-semibold block">
                          Planned Qty
                        </span>
                        <span className="text-white font-bold text-sm">
                          {formatQty(m.plannedQty, selectedAct?.unit)} {selectedAct?.unit}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-sans font-semibold block">
                          Actual Achieved
                        </span>
                        <span className="text-[#00E599] font-bold text-sm">
                          {formatQty(m.achievedQty ?? 0, selectedAct?.unit)} {selectedAct?.unit}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-sans font-semibold block">
                          Pending / Balance
                        </span>
                        <span className="text-amber-300 font-bold text-sm">
                          {formatQty(m.pendingQty, selectedAct?.unit)} {selectedAct?.unit}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-sans font-semibold block">
                          Status Preview
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold inline-block mt-0.5 ${
                            statusPreview === 'COMPLETED'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : statusPreview.startsWith('PARTIAL')
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                          }`}
                        >
                          {statusPreview}
                        </span>
                      </div>
                    </div>

                    {/* Remarks */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                        Remarks / Post-Work Observations
                      </label>
                      <input
                        type="text"
                        value={draft.actualRemarks}
                        onChange={(e) =>
                          updateDraft(draft.localId, { actualRemarks: e.target.value })
                        }
                        placeholder="Optional notes regarding completion, site conditions, delays..."
                        className="w-full px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00E599]"
                      />
                    </div>

                    {/* AFTER WORK LIVE PHOTOS */}
                    <div
                      className={`pt-3 mt-2 border-t space-y-2 rounded-xl p-3 ${
                        isAfterPhotoSatisfied(draft)
                          ? 'border-emerald-500/35 bg-emerald-500/[0.03]'
                          : 'border-amber-500/40 bg-amber-500/[0.03]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Camera className="w-4 h-4 text-cyan-400" />
                          <span className="text-xs font-bold text-white uppercase tracking-wider">
                            After Work Photos &amp; Evidence Category *
                          </span>
                          {isAfterPhotoSatisfied(draft) ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono font-bold text-[#00E599]">
                              ✓ GPS VERIFIED
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-[10px] font-mono font-bold text-rose-300">
                              AFTER WORK PHOTO REQUIRED
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          Strict live camera capture with ≤100 m GPS verification required before finalizing
                        </span>
                      </div>

                      <PhotoSection
                        stage="AFTER"
                        entryId={draft.savedEntryId || ''}
                        evidenceCategories={
                          selectedAct?.evidenceCategories || ['Work Execution', 'Other']
                        }
                        workFromChainageM={m.fromM}
                        workToChainageM={m.toM}
                        alignmentAvailable={!!project?.gpsConfig.alignmentAvailable}
                        alignmentMinChainageM={project?.gpsConfig.alignmentMinChainageM ?? null}
                        alignmentMaxChainageM={project?.gpsConfig.alignmentMaxChainageM ?? null}
                        maxDistanceM={project?.gpsConfig.maxDistanceM ?? 100}
                        maxAccuracyM={project?.gpsConfig.maxAccuracyM ?? 150}
                        photos={draft.photos}
                        verification={draft.verificationStatus?.after || defaultStageVerification}
                        onPhotosUpdated={(resolvedId) => {
                          const targetId = resolvedId || draft.savedEntryId;
                          if (targetId) {
                            fetchPhotosForEntry(draft.localId, targetId);
                            onEntryCreatedOrUpdated();
                          }
                        }}
                      />
                    </div>
                  </div>
                );
              })}

              {isEditing && entries[0]?.entryStage === 'COMPLETED' && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                  <label className="block text-xs font-semibold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-amber-400" />
                    <span>Reason for Modification * (Required for Audit Trail)</span>
                  </label>
                  <input
                    type="text"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    placeholder="e.g. Corrected measured width from site inspection sheet..."
                    required
                    minLength={5}
                    maxLength={500}
                    className="w-full px-3 py-2 bg-[#141C2B] border border-amber-500/40 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}

              <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Before Work Details</span>
                </button>

                <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingAll}
                    className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] hover:from-[#00F5A3] hover:to-[#00C583] text-black font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#00E599]/25 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmittingAll ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Finalizing Submissions...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>Save &amp; Finalize All Completed Work</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>

      {checklistModalEntry && (
        <QualityInspectionChecklistModal
          isOpen={!!checklistModalEntry}
          onClose={() => setChecklistModalEntry(null)}
          workEntryId={checklistModalEntry.entryId}
          onSuccess={() => {
            const targetId = checklistModalEntry.entryId;
            setEntries((prev) =>
              prev.map((e) =>
                e.savedEntryId === targetId ? { ...e, hasCompletedChecklist: true } : e
              )
            );
            onEntryCreatedOrUpdated();
          }}
        />
      )}
    </div>
  );
};
