import React, { useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  ActivityTypeCategory,
  BfhlActivity,
  BfhlProject,
  WorkPhoto,
} from '../../types/bfhl';
import {
  computeQuantityClient,
  formatChainagePlus,
  formatQty,
  getTodayIstDate,
  kmInputToMetres,
} from '../../utils/formatters';
import { PhotoCapturePanel } from './PhotoCapturePanel';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Plus,
  Trash2,
  Loader2,
  Info,
  Sunrise,
  MapPin,
  Ruler,
  Camera,
} from 'lucide-react';

interface MorningDraft {
  localId: string;
  workDate: string;
  activityType: ActivityTypeCategory;
  activityId: string;
  side: string;
  lane: string;
  fromKmStr: string;
  toKmStr: string;
  widthStr: string;
  depthStr: string;
  directQtyStr: string;
  remarks: string;
  savedEntryId: string | null;
  photos: WorkPhoto[];
  conflictEntry?: any;
  errorMsg?: string;
}

interface MorningPlanWizardProps {
  project: BfhlProject | null;
  activities: BfhlActivity[];
  defaultDate?: string;
  onDone: () => void;
  onGoToEvening: () => void;
}

function createDraft(
  date: string,
  activities: BfhlActivity[],
  project: BfhlProject | null
): MorningDraft {
  const firstMain = activities.find((a) => a.activityType === 'Main') || activities[0];
  return {
    localId: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    workDate: date,
    activityType: firstMain?.activityType || 'Main',
    activityId: firstMain?._id || '',
    side: project?.confirmedSides?.[0] || 'RHS',
    lane: project?.laneOptions?.[0] || 'F/L',
    fromKmStr: '',
    toKmStr: '',
    widthStr: firstMain?.hintWidthM ? String(firstMain.hintWidthM) : '',
    depthStr: firstMain?.hintDepthM ? String(firstMain.hintDepthM) : '',
    directQtyStr: '',
    remarks: '',
    savedEntryId: null,
    photos: [],
  };
}

export const MorningPlanWizard: React.FC<MorningPlanWizardProps> = ({
  project,
  activities,
  defaultDate,
  onDone,
  onGoToEvening,
}) => {
  const { apiFetch } = useAuth();
  const initialDate = defaultDate || getTodayIstDate();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [drafts, setDrafts] = useState<MorningDraft[]>(() => [
    createDraft(initialDate, activities, project),
  ]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [stepError, setStepError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  const activeDraft = drafts[activeIdx] || drafts[0];
  const activityMap = useMemo(
    () => new Map(activities.map((a) => [a._id, a])),
    [activities]
  );

  const selectedActivity = activityMap.get(activeDraft.activityId) || null;
  const filteredActivities = useMemo(
    () => activities.filter((a) => a.activityType === activeDraft.activityType),
    [activities, activeDraft.activityType]
  );

  const updateActiveDraft = (patch: Partial<MorningDraft>) => {
    setDrafts((prev) =>
      prev.map((d, idx) => (idx === activeIdx ? { ...d, ...patch, errorMsg: undefined } : d))
    );
    setStepError(null);
  };

  const handleActivityTypeChange = (nextType: ActivityTypeCategory) => {
    const firstMatch = activities.find((a) => a.activityType === nextType);
    updateActiveDraft({
      activityType: nextType,
      activityId: firstMatch?._id || '',
      widthStr: firstMatch?.hintWidthM ? String(firstMatch.hintWidthM) : '',
      depthStr: firstMatch?.hintDepthM ? String(firstMatch.hintDepthM) : '',
      directQtyStr: '',
    });
  };

  const handleActivityChange = (nextActId: string) => {
    const act = activityMap.get(nextActId);
    updateActiveDraft({
      activityId: nextActId,
      widthStr: act?.hintWidthM ? String(act.hintWidthM) : '',
      depthStr: act?.hintDepthM ? String(act.hintDepthM) : '',
      directQtyStr: '',
    });
  };

  const minKm = project?.corridor.startChainageKm ?? 191.7;
  const maxKm = project?.corridor.endChainageKm ?? 292.3;

  const evalDraftMetrics = (draft: MorningDraft) => {
    const act = activityMap.get(draft.activityId) || null;
    const fromM = kmInputToMetres(draft.fromKmStr);
    const toM = kmInputToMetres(draft.toKmStr);
    const lengthM = fromM !== null && toM !== null && toM > fromM ? toM - fromM : 0;
    const widthM = draft.widthStr !== '' ? Number(draft.widthStr) : null;
    const depthM = draft.depthStr !== '' ? Number(draft.depthStr) : null;
    const directQty = draft.directQtyStr !== '' ? Number(draft.directQtyStr) : null;
    const calc = act
      ? computeQuantityClient({
          formula: act.measurementFormula,
          unit: act.unit,
          lengthM,
          widthM,
          depthM,
          enteredQty: directQty,
        })
      : { quantity: null, explanation: '' };
    return { act, fromM, toM, lengthM, widthM, depthM, directQty, calc };
  };

  const activeMetrics = evalDraftMetrics(activeDraft);

  const validateStep1 = (draft: MorningDraft): string | null => {
    if (!draft.workDate) return 'Please select a business date.';
    if (!draft.activityId) return 'Please select an activity.';
    return null;
  };

  const validateStep2 = (draft: MorningDraft): string | null => {
    const { fromM, toM } = evalDraftMetrics(draft);
    if (!draft.side) return 'Select a valid side.';
    if (!draft.lane) return 'Select a valid lane.';
    if (fromM === null || toM === null) {
      return 'Enter both Chainage From and Chainage To (in km, e.g., 191.700).';
    }
    const minM = project?.corridor.startChainageM ?? 191700;
    const maxM = project?.corridor.endChainageM ?? 292300;
    if (fromM < minM || fromM > maxM || toM < minM || toM > maxM) {
      return `Invalid chainage range. Values must be within ${minKm.toFixed(3)} km to ${maxKm.toFixed(3)} km.`;
    }
    if (toM <= fromM) {
      return 'Invalid chainage range: Chainage To must be strictly greater than Chainage From.';
    }
    return null;
  };

  const validateStep3 = (draft: MorningDraft): string | null => {
    const { act, lengthM, widthM, depthM, directQty, calc } = evalDraftMetrics(draft);
    if (!act) return 'Select a valid activity.';
    if (lengthM <= 0) return 'Calculated length must be positive.';
    if (act.measurementFormula === 'DIRECT_QTY') {
      if (directQty === null || !Number.isFinite(directQty) || directQty <= 0) {
        return `Enter a positive planned quantity (${act.unit}) for ${act.shortName}.`;
      }
      return null;
    }
    if (act.requiresWidth && (widthM === null || !Number.isFinite(widthM) || widthM <= 0)) {
      return `Width (m) is required and must be greater than 0 for ${act.shortName}.`;
    }
    if (act.requiresDepth && (depthM === null || !Number.isFinite(depthM) || depthM <= 0)) {
      return `Depth (m) is required and must be greater than 0 for ${act.shortName}.`;
    }
    if (!calc.quantity || calc.quantity <= 0) {
      return 'Planned quantity must be greater than 0.';
    }
    return null;
  };

  const handleNextStep = () => {
    setStepError(null);
    if (step === 1) {
      const err = validateStep1(activeDraft);
      if (err) return setStepError(err);
      setStep(2);
    } else if (step === 2) {
      const err = validateStep2(activeDraft);
      if (err) return setStepError(err);
      setStep(3);
    } else if (step === 3) {
      const err = validateStep3(activeDraft);
      if (err) return setStepError(err);
      setStep(4);
    }
  };

  const handleAddAnotherActivity = () => {
    const err1 = validateStep1(activeDraft);
    const err2 = validateStep2(activeDraft);
    const err3 = validateStep3(activeDraft);
    if (err1 || err2 || err3) {
      setStepError(err1 || err2 || err3);
      return;
    }
    const newDraft = createDraft(activeDraft.workDate, activities, project);
    setDrafts((prev) => [...prev, newDraft]);
    setActiveIdx(drafts.length);
    setStep(1);
    setStepError(null);
  };

  const saveSingleDraftToBackend = async (idx: number): Promise<string | null> => {
    const draft = drafts[idx];
    if (draft.savedEntryId) return draft.savedEntryId;

    const err = validateStep1(draft) || validateStep2(draft) || validateStep3(draft);
    if (err) {
      setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, errorMsg: err } : d)));
      return null;
    }

    const { act, fromM, toM, widthM, depthM, calc } = evalDraftMetrics(draft);
    try {
      const res = await apiFetch('/api/work-entries', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project?._id,
          workDate: draft.workDate,
          activityId: draft.activityId,
          side: draft.side,
          lane: draft.lane,
          fromChainageM: fromM,
          toChainageM: toM,
          plannedWidthM: act?.requiresWidth ? widthM : null,
          plannedDepthM: act?.requiresDepth ? depthM : null,
          plannedQty: calc.quantity,
          plannedRemarks: draft.remarks.trim(),
          entryStage: 'BEFORE',
          status: 'PLANNED',
        }),
      });
      const entryId = res?.data?.entry?._id || null;
      if (entryId) {
        setDrafts((prev) =>
          prev.map((d, i) =>
            i === idx ? { ...d, savedEntryId: entryId, errorMsg: undefined, conflictEntry: undefined } : d
          )
        );
      }
      return entryId;
    } catch (e: any) {
      setDrafts((prev) =>
        prev.map((d, i) =>
          i === idx
            ? { ...d, errorMsg: e?.message || 'Submission failed.', conflictEntry: e?.data?.conflictEntry }
            : d
        )
      );
      return null;
    }
  };

  const handleSubmitAllPlans = async () => {
    setStepError(null);
    // Check intra-session overlaps before hitting API
    for (let i = 0; i < drafts.length; i++) {
      const err = validateStep1(drafts[i]) || validateStep2(drafts[i]) || validateStep3(drafts[i]);
      if (err) {
        setActiveIdx(i);
        setStepError(`Activity ${i + 1}: ${err}`);
        return;
      }
      for (let j = i + 1; j < drafts.length; j++) {
        const a = evalDraftMetrics(drafts[i]);
        const b = evalDraftMetrics(drafts[j]);
        if (
          drafts[i].workDate === drafts[j].workDate &&
          drafts[i].activityId === drafts[j].activityId &&
          drafts[i].side === drafts[j].side
        ) {
          const laneConflict =
            drafts[i].lane === drafts[j].lane ||
            drafts[i].lane === 'F/L & S/L' ||
            drafts[j].lane === 'F/L & S/L';
          if (
            laneConflict &&
            a.fromM !== null &&
            a.toM !== null &&
            b.fromM !== null &&
            b.toM !== null &&
            Math.max(a.fromM, b.fromM) < Math.min(a.toM, b.toM)
          ) {
            setStepError(
              `Overlapping work between Activity ${i + 1} and Activity ${j + 1} on ${drafts[i].side} (${drafts[i].lane}).`
            );
            return;
          }
        }
      }
    }

    setIsSubmitting(true);
    let allOk = true;
    for (let i = 0; i < drafts.length; i++) {
      const id = await saveSingleDraftToBackend(i);
      if (!id) allOk = false;
    }
    setIsSubmitting(false);

    if (allOk) {
      setSubmittedSuccess(true);
    } else {
      setStepError('One or more planned activities could not be saved. Review highlighted errors below.');
    }
  };

  const refreshPhotosForDraft = async (idx: number, entryId: string) => {
    try {
      const res = await apiFetch(`/api/work-entries/${entryId}/photos`);
      setDrafts((prev) =>
        prev.map((d, i) => (i === idx ? { ...d, photos: res?.data?.photos || [] } : d))
      );
    } catch {
      // ignore
    }
  };

  const sideIntervals = useMemo(() => {
    return (project?.workIntervals || []).filter((iv) => iv.side === activeDraft.side);
  }, [project, activeDraft.side]);

  const stepLabels = [
    { num: 1, label: 'Activity' },
    { num: 2, label: 'Chainage & Lane' },
    { num: 3, label: 'Measurements' },
    { num: 4, label: 'Review & Photos' },
  ];

  if (submittedSuccess) {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-emerald-200 shadow-sm p-6 sm:p-8 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-extrabold text-slate-900">
            Morning Planned Work Submitted
          </h2>
          <p className="text-sm text-slate-600">
            {drafts.length} planned {drafts.length === 1 ? 'activity has' : 'activities have'} been
            saved to the BFHL database.
          </p>
        </div>

        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 text-left space-y-2">
          {drafts.map((d, idx) => {
            const m = evalDraftMetrics(d);
            return (
              <div key={d.localId} className="text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-800">
                  {idx + 1}. {m.act?.shortName} ({d.side} • {d.lane})
                </span>
                <span className="font-mono text-slate-600">
                  {formatChainagePlus(m.fromM)} → {formatChainagePlus(m.toM)} •{' '}
                  <strong>
                    {formatQty(m.calc.quantity, m.act?.unit)} {m.act?.unit}
                  </strong>
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onDone}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer"
          >
            Back to Dashboard
          </button>
          <button
            type="button"
            onClick={onGoToEvening}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
          >
            Proceed to Evening Actual Work →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Session Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Sunrise className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Morning Planned Work
              </h2>
              <p className="text-xs text-slate-500">
                Guided entry • Data is preserved as you move between steps
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDone}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
        </div>

        {/* Multi-Activity Tabs */}
        {drafts.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            {drafts.map((d, idx) => {
              const act = activityMap.get(d.activityId);
              return (
                <div
                  key={d.localId}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    idx === activeIdx
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                  onClick={() => setActiveIdx(idx)}
                >
                  <span>
                    #{idx + 1}: {act?.shortName || 'Activity'}
                  </span>
                  {!d.savedEntryId && drafts.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDrafts((prev) => prev.filter((_, i) => i !== idx));
                        setActiveIdx((prevIdx) => Math.max(0, prevIdx > idx ? prevIdx - 1 : Math.min(prevIdx, drafts.length - 2)));
                      }}
                      className="text-rose-400 hover:text-rose-300 ml-1"
                      title="Remove activity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Step Progress Indicator */}
        <div className="grid grid-cols-4 gap-2 pt-2">
          {stepLabels.map((s) => {
            const isCurrent = step === s.num;
            const isPast = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  if (s.num < step) setStep(s.num as 1 | 2 | 3 | 4);
                }}
                className={`p-2 rounded-xl text-left border transition-colors ${
                  isCurrent
                    ? 'bg-slate-900 text-white border-slate-900'
                    : isPast
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-pointer'
                    : 'bg-slate-50 text-slate-400 border-slate-200'
                }`}
              >
                <div className="text-[10px] font-mono font-bold uppercase">Step {s.num}</div>
                <div className="text-xs font-bold truncate">{s.label}</div>
              </button>
            );
          })}
        </div>
      </div>

      {stepError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{stepError}</span>
        </div>
      )}

      {/* STEP 1: DATE & TWO-LEVEL ACTIVITY SELECTION */}
      {step === 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Business Date *
              </label>
              <input
                type="date"
                value={activeDraft.workDate}
                onChange={(e) => updateActiveDraft({ workDate: e.target.value })}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Activity Type *
              </label>
              <select
                value={activeDraft.activityType}
                onChange={(e) => handleActivityTypeChange(e.target.value as ActivityTypeCategory)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
              >
                <option value="Main">Main</option>
                <option value="Miscellaneous">Miscellaneous</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Activity Name *
              </label>
              <select
                value={activeDraft.activityId}
                onChange={(e) => handleActivityChange(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
              >
                {filteredActivities.map((act) => (
                  <option key={act._id} value={act._id}>
                    {act.shortName} ({act.unit})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedActivity && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900 text-sm">
                  BOQ S.No {selectedActivity.boqSNo} • {selectedActivity.shortName}
                </span>
                <div className="flex flex-wrap items-center gap-2 font-mono">
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                    Unit: <strong>{selectedActivity.unit}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                    BOQ Target: <strong>{formatQty(selectedActivity.boqTargetQty, selectedActivity.unit)}</strong>{' '}
                    {selectedActivity.unit}
                  </span>
                </div>
              </div>

              <p className="text-slate-600 leading-relaxed">{selectedActivity.boqDescription}</p>

              <div className="flex flex-wrap items-center gap-2 pt-1 text-slate-700">
                <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>
                  Formula:{' '}
                  <strong>
                    {selectedActivity.measurementFormula === 'AREA_L_W'
                      ? 'Length × Width'
                      : selectedActivity.measurementFormula === 'VOLUME_L_W_D'
                      ? 'Length × Width × Depth'
                      : 'Direct Entered Quantity'}
                  </strong>
                </span>
              </div>

              {selectedActivity.measurementRuleStatus === 'PENDING_CONFIRMATION' && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>{selectedActivity.measurementRuleNote}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleNextStep}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Next: Chainage &amp; Lane</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: SIDE, LANE & CHAINAGE */}
      {step === 2 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Carriageway Side *
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {(project?.confirmedSides || ['LHS', 'RHS']).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => updateActiveDraft({ side })}
                    className={`min-h-[44px] rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
                      activeDraft.side === side
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Lane *{' '}
                {!project?.laneConfigConfirmed && (
                  <span className="text-[10px] font-normal text-amber-700">(Provisional)</span>
                )}
              </label>
              <select
                value={activeDraft.lane}
                onChange={(e) => updateActiveDraft({ lane: e.target.value })}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
              >
                {(project?.laneOptions || ['F/L', 'S/L', 'F/L & S/L']).map((l) => (
                  <option key={l} value={l}>
                    {l === 'F/L'
                      ? 'F/L (Fast Lane)'
                      : l === 'S/L'
                      ? 'S/L (Slow Lane)'
                      : l === 'F/L & S/L'
                      ? 'F/L & S/L (Both Lanes)'
                      : l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-600" />
                Chainage Input (in km, e.g. 191.700 to 292.300)
              </span>
              <span className="text-xs font-mono text-slate-700">
                Length:{' '}
                <strong className="text-emerald-700">
                  {activeMetrics.lengthM > 0 ? `${activeMetrics.lengthM.toLocaleString()} m` : '0 m'}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chainage From (km) *{' '}
                  {activeMetrics.fromM !== null && (
                    <span className="font-mono text-emerald-700">
                      ({formatChainagePlus(activeMetrics.fromM)})
                    </span>
                  )}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min={minKm}
                  max={maxKm}
                  value={activeDraft.fromKmStr}
                  onChange={(e) => updateActiveDraft({ fromKmStr: e.target.value })}
                  placeholder="e.g. 191.700"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chainage To (km) *{' '}
                  {activeMetrics.toM !== null && (
                    <span className="font-mono text-emerald-700">
                      ({formatChainagePlus(activeMetrics.toM)})
                    </span>
                  )}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min={minKm}
                  max={maxKm}
                  value={activeDraft.toKmStr}
                  onChange={(e) => updateActiveDraft({ toKmStr: e.target.value })}
                  placeholder="e.g. 191.900"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
                />
              </div>
            </div>

            {/* Quick-pick from BFHL_BOQ01 RHS final / LHS final intervals */}
            {sideIntervals.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Optional: Pick from BOQ {activeDraft.side} work intervals
                </label>
                <select
                  value=""
                  onChange={(e) => {
                    const iv = sideIntervals.find((x) => String(x.slNo) === e.target.value);
                    if (iv) {
                      updateActiveDraft({
                        fromKmStr: iv.fromChainageKm.toFixed(3),
                        toKmStr: iv.toChainageKm.toFixed(3),
                      });
                    }
                  }}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-700"
                >
                  <option value="">-- Select a {activeDraft.side} BOQ interval to auto-fill --</option>
                  {sideIntervals.map((iv) => (
                    <option key={iv.slNo} value={iv.slNo}>
                      #{iv.slNo}: KM {iv.fromChainageKm.toFixed(3)} → KM {iv.toChainageKm.toFixed(3)} ({iv.lengthM} m)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={handleNextStep}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Next: Measurements</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: ACTIVITY-SPECIFIC MEASUREMENTS */}
      {step === 3 && selectedActivity && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <Ruler className="w-4 h-4 text-emerald-600" />
              {selectedActivity.shortName} ({selectedActivity.unit})
            </span>
            <span className="font-mono text-slate-600">
              {activeDraft.side} • {activeDraft.lane} • Length: {activeMetrics.lengthM} m
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Length (m)
              </label>
              <input
                type="text"
                readOnly
                value={activeMetrics.lengthM > 0 ? `${activeMetrics.lengthM} m` : '0 m'}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-sm font-mono text-slate-700"
              />
            </div>

            {selectedActivity.requiresWidth && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  Width (m) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={activeDraft.widthStr}
                  onChange={(e) => updateActiveDraft({ widthStr: e.target.value })}
                  placeholder="Enter width in metres"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
                />
              </div>
            )}

            {selectedActivity.requiresDepth && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  Depth (m) *
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={activeDraft.depthStr}
                  onChange={(e) => updateActiveDraft({ depthStr: e.target.value })}
                  placeholder="e.g. 0.030 or 0.075"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
                />
                {activeDraft.depthStr && Number(activeDraft.depthStr) > 0 && (
                  <p className="text-[11px] font-mono text-slate-500 mt-1">
                    = {Math.round(Number(activeDraft.depthStr) * 1000)} mm
                  </p>
                )}
              </div>
            )}

            {selectedActivity.measurementFormula === 'DIRECT_QTY' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  Planned Quantity ({selectedActivity.unit}) *
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={activeDraft.directQtyStr}
                  onChange={(e) => updateActiveDraft({ directQtyStr: e.target.value })}
                  placeholder={`Enter quantity in ${selectedActivity.unit}`}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
                />
              </div>
            )}
          </div>

          {/* Calculation Display Box */}
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-emerald-800">Calculated Planned Quantity</div>
              <div className="text-xs font-mono text-emerald-700 mt-0.5">
                {activeMetrics.calc.explanation}
              </div>
            </div>
            <div className="text-xl font-extrabold font-mono text-emerald-900">
              {activeMetrics.calc.quantity !== null
                ? `${formatQty(activeMetrics.calc.quantity, selectedActivity.unit)} ${selectedActivity.unit}`
                : '—'}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              Remarks (Optional)
            </label>
            <textarea
              rows={2}
              value={activeDraft.remarks}
              onChange={(e) => updateActiveDraft({ remarks: e.target.value })}
              placeholder="Pre-work site observations, traffic diversion, or material notes..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleAddAnotherActivity}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Another Activity</span>
              </button>

              <button
                type="button"
                onClick={handleNextStep}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Review &amp; Photos</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: REVIEW, BEFORE PHOTOS & FINAL SUBMISSION */}
      {step === 4 && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Final Review ({drafts.length} {drafts.length === 1 ? 'Activity' : 'Activities'})
                </h3>
                <p className="text-xs text-slate-500">
                  Confirm all details below. You can also capture Before-Work live camera photos now.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddAnotherActivity}
                className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Another Activity</span>
              </button>
            </div>

            {drafts.map((d, idx) => {
              const m = evalDraftMetrics(d);
              return (
                <div
                  key={d.localId}
                  className={`p-4 rounded-2xl border space-y-3 ${
                    d.errorMsg ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-bold text-slate-500 mr-2">
                        #{idx + 1} ({d.activityType})
                      </span>
                      <span className="text-sm font-extrabold text-slate-900">{m.act?.shortName}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {d.savedEntryId && (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                          Saved
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveIdx(idx);
                          setStep(2);
                        }}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                    <div>
                      <span className="text-slate-500 font-sans block">Date</span>
                      <strong className="text-slate-900">{d.workDate}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 font-sans block">Side / Lane</span>
                      <strong className="text-slate-900">
                        {d.side} • {d.lane}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 font-sans block">Chainage</span>
                      <strong className="text-slate-900">
                        {formatChainagePlus(m.fromM)} → {formatChainagePlus(m.toM)} ({m.lengthM} m)
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 font-sans block">Planned Quantity</span>
                      <strong className="text-emerald-700 text-sm">
                        {formatQty(m.calc.quantity, m.act?.unit)} {m.act?.unit}
                      </strong>
                    </div>
                  </div>

                  {d.errorMsg && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-1">
                      <div className="font-bold">{d.errorMsg}</div>
                      {d.conflictEntry && (
                        <div className="font-mono text-[11px] bg-white p-2 rounded border border-rose-200">
                          Conflicting entry: {d.conflictEntry.workDate} •{' '}
                          {d.conflictEntry.activityShortName} • {d.conflictEntry.side} (
                          {d.conflictEntry.lane}) • Ch. {d.conflictEntry.fromChainageText} →{' '}
                          {d.conflictEntry.toChainageText} [{d.conflictEntry.status}]
                        </div>
                      )}
                    </div>
                  )}

                  {/* Before-Work Photo Capture for this planned entry */}
                  <details className="rounded-xl border border-slate-200 bg-white">
                    <summary className="px-3.5 py-2.5 text-xs font-bold text-slate-800 cursor-pointer flex items-center gap-2">
                      <Camera className="w-4 h-4 text-emerald-600" />
                      <span>
                        Before-Work Photo &amp; GPS ({d.photos.length} attached)
                      </span>
                    </summary>
                    <div className="p-3 border-t border-slate-100">
                      <PhotoCapturePanel
                        stage="BEFORE"
                        entryId={d.savedEntryId}
                        evidenceCategories={m.act?.evidenceCategories || ['Work Execution', 'Other']}
                        fromChainageM={m.fromM}
                        toChainageM={m.toM}
                        alignmentAvailable={!!project?.gpsConfig.alignmentAvailable}
                        maxDistanceM={project?.gpsConfig.maxDistanceM ?? 100}
                        maxAccuracyM={project?.gpsConfig.maxAccuracyM ?? 150}
                        photos={d.photos}
                        onEnsureEntrySaved={() => saveSingleDraftToBackend(idx)}
                        onPhotosChanged={(id) => refreshPhotosForDraft(idx, id)}
                      />
                    </div>
                  </details>
                </div>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Measurements</span>
              </button>

              <button
                type="button"
                onClick={handleSubmitAllPlans}
                disabled={isSubmitting}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting Plan...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm &amp; Submit Morning Plan</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
