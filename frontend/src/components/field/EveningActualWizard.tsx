import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  BfhlActivity,
  BfhlProject,
  DailyWorkEntry,
  WorkPhoto,
} from '../../types/bfhl';
import {
  computeQuantityClient,
  formatChainagePlus,
  formatQty,
  kmInputToMetres,
  metresToKmInput,
  roundQty,
} from '../../utils/formatters';
import { StatusBadge } from '../common/StatusBadge';
import { PhotoCapturePanel } from './PhotoCapturePanel';
import { QualityChecklistPanel } from '../checklist/QualityChecklistPanel';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sunset,
  Ruler,
  ShieldCheck,
} from 'lucide-react';

interface EveningActualWizardProps {
  project: BfhlProject | null;
  activities: BfhlActivity[];
  initialEntry?: DailyWorkEntry | null;
  onDone: () => void;
}

export const EveningActualWizard: React.FC<EveningActualWizardProps> = ({
  project,
  activities,
  initialEntry = null,
  onDone,
}) => {
  const { apiFetch } = useAuth();
  const [plannedEntries, setPlannedEntries] = useState<DailyWorkEntry[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [selectedEntry, setSelectedEntry] = useState<DailyWorkEntry | null>(initialEntry);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  const [actualFromKm, setActualFromKm] = useState('');
  const [actualToKm, setActualToKm] = useState('');
  const [actualWidthStr, setActualWidthStr] = useState('');
  const [actualDepthStr, setActualDepthStr] = useState('');
  const [actualQtyOverrideStr, setActualQtyOverrideStr] = useState('');
  const [actualRemarks, setActualRemarks] = useState('');

  const [photos, setPhotos] = useState<WorkPhoto[]>([]);
  const [checklistDone, setChecklistDone] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflictEntry, setConflictEntry] = useState<any>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedEntry, setSavedEntry] = useState<DailyWorkEntry | null>(null);

  const activityMap = useMemo(() => new Map(activities.map((a) => [a._id, a])), [activities]);

  useEffect(() => {
    let active = true;
    async function loadPlans() {
      setLoadingList(true);
      try {
        const res = await apiFetch('/api/work-entries?limit=50');
        if (!active) return;
        const all: DailyWorkEntry[] = Array.isArray(res.data) ? res.data : [];
        const actionable = all.filter(
          (e) => e.status === 'PLANNED' || e.status === 'PARTIALLY_COMPLETED' || e.status === 'PENDING'
        );
        setPlannedEntries(actionable);
      } catch (err: any) {
        if (active) setErrorMsg(err?.message || 'Failed to load planned entries.');
      } finally {
        if (active) setLoadingList(false);
      }
    }
    loadPlans();
    return () => {
      active = false;
    };
  }, [apiFetch]);

  useEffect(() => {
    if (!selectedEntry) return;
    setActualFromKm(
      metresToKmInput(selectedEntry.actualFromChainageM ?? selectedEntry.plannedFromChainageM)
    );
    setActualToKm(
      metresToKmInput(selectedEntry.actualToChainageM ?? selectedEntry.plannedToChainageM)
    );
    const w = selectedEntry.actualWidthM ?? selectedEntry.plannedWidthM;
    setActualWidthStr(w ? String(w) : '');
    const d = selectedEntry.actualDepthM ?? selectedEntry.plannedDepthM;
    setActualDepthStr(d ? String(d) : '');
    setActualQtyOverrideStr(
      selectedEntry.actualAchievedQty && selectedEntry.actualAchievedQty > 0
        ? String(selectedEntry.actualAchievedQty)
        : ''
    );
    setActualRemarks(selectedEntry.actualRemarks || '');
    setChecklistDone(!!selectedEntry.hasCompletedChecklist);
    setStep(1);
    setErrorMsg(null);
    setConflictEntry(null);

    apiFetch(`/api/work-entries/${selectedEntry._id}/photos`)
      .then((res) => setPhotos(res?.data?.photos || []))
      .catch(() => setPhotos([]));
  }, [selectedEntry, apiFetch]);

  const selectedActivity = selectedEntry ? activityMap.get(selectedEntry.activityId) || null : null;

  const actualFromM = kmInputToMetres(actualFromKm);
  const actualToM = kmInputToMetres(actualToKm);
  const actualLengthM =
    actualFromM !== null && actualToM !== null && actualToM > actualFromM
      ? actualToM - actualFromM
      : 0;
  const actualWidthM = actualWidthStr !== '' ? Number(actualWidthStr) : null;
  const actualDepthM = actualDepthStr !== '' ? Number(actualDepthStr) : null;

  const autoCalc = selectedActivity
    ? computeQuantityClient({
        formula: selectedActivity.measurementFormula,
        unit: selectedActivity.unit,
        lengthM: actualLengthM,
        widthM: actualWidthM,
        depthM: actualDepthM,
        enteredQty: actualQtyOverrideStr !== '' ? Number(actualQtyOverrideStr) : null,
      })
    : { quantity: null, explanation: '' };

  const completedQty =
    selectedActivity?.measurementFormula === 'DIRECT_QTY'
      ? actualQtyOverrideStr !== ''
        ? roundQty(Number(actualQtyOverrideStr), selectedActivity.unit)
        : null
      : actualQtyOverrideStr !== '' && Number(actualQtyOverrideStr) >= 0
      ? roundQty(Number(actualQtyOverrideStr), selectedActivity?.unit || 'Sqmt')
      : autoCalc.quantity;

  const plannedQty = selectedEntry?.plannedQty ?? 0;
  const pendingQty =
    selectedEntry && typeof completedQty === 'number'
      ? roundQty(Math.max(0, plannedQty - completedQty), selectedEntry.unit)
      : plannedQty;
  const pct =
    plannedQty > 0 && typeof completedQty === 'number'
      ? Math.min(100, Math.round((completedQty / plannedQty) * 1000) / 10)
      : 0;

  const validateActualMeasurements = (): string | null => {
    if (!selectedEntry || !selectedActivity) return 'Select a planned entry.';
    const minM = project?.corridor.startChainageM ?? 191700;
    const maxM = project?.corridor.endChainageM ?? 292300;
    if (actualFromM === null || actualToM === null) {
      return 'Enter both Actual Chainage From and Actual Chainage To.';
    }
    if (actualFromM < minM || actualToM > maxM) {
      return 'Actual chainage is outside the BFHL NH-12 corridor.';
    }
    if (actualToM <= actualFromM) {
      return 'Invalid chainage range: Actual Chainage To must be greater than Actual Chainage From.';
    }
    if (selectedActivity.requiresWidth && (!actualWidthM || actualWidthM <= 0)) {
      return 'Actual Width (m) is required and must be greater than 0.';
    }
    if (selectedActivity.requiresDepth && (!actualDepthM || actualDepthM <= 0)) {
      return 'Actual Depth (m) is required and must be greater than 0.';
    }
    if (completedQty === null || !Number.isFinite(completedQty) || completedQty < 0) {
      return 'Completed quantity must be 0 or a positive number.';
    }
    return null;
  };

  const handleSubmitActual = async () => {
    if (!selectedEntry) return;
    const err = validateActualMeasurements();
    if (err) {
      setErrorMsg(err);
      return;
    }

    if (selectedActivity?.checklistTemplateKey && !checklistDone) {
      setErrorMsg(
        `Complete the ${selectedActivity.checklistTemplateKey} Quality Inspection Checklist (Step 2) before finalizing.`
      );
      setStep(2);
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    setConflictEntry(null);
    try {
      const res = await apiFetch(`/api/work-entries/${selectedEntry._id}`, {
        method: 'PUT',
        body: JSON.stringify({
          entryStage: 'COMPLETED',
          actualFromChainageM: actualFromM,
          actualToChainageM: actualToM,
          actualWidthM: selectedActivity?.requiresWidth ? actualWidthM : null,
          actualDepthM: selectedActivity?.requiresDepth ? actualDepthM : null,
          actualAchievedQty: completedQty,
          actualRemarks: actualRemarks.trim(),
        }),
      });
      setSavedEntry(res?.data?.entry || selectedEntry);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to save evening actual work.');
      if (e?.data?.conflictEntry) setConflictEntry(e.data.conflictEntry);
      if (e?.code === 'CHECKLIST_REQUIRED' || e?.code === 'CHECKLIST_INCOMPLETE') {
        setStep(2);
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (savedEntry) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-2xl border border-emerald-200 p-6 sm:p-8 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-slate-900">Evening Actual Work Recorded</h2>
          <p className="text-sm text-slate-600">
            {savedEntry.activityShortName} • Status: <strong>{savedEntry.status}</strong>
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs">
          <div>
            <span className="text-slate-500 font-sans block">Planned</span>
            <strong className="text-slate-900">
              {formatQty(savedEntry.plannedQty, savedEntry.unit)} {savedEntry.unit}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 font-sans block">Completed</span>
            <strong className="text-emerald-700">
              {formatQty(savedEntry.actualAchievedQty ?? 0, savedEntry.unit)} {savedEntry.unit}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 font-sans block">Pending</span>
            <strong className="text-amber-700">
              {formatQty(savedEntry.pendingQty, savedEntry.unit)} {savedEntry.unit}
            </strong>
          </div>
        </div>
        <button
          type="button"
          onClick={onDone}
          className="min-h-[46px] px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  if (!selectedEntry) {
    return (
      <div className="space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Sunset className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Evening Actual Work</h2>
              <p className="text-xs text-slate-500">
                Select a Morning Planned or Partially Completed entry to record actuals
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDone}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Back
          </button>
        </div>

        {loadingList ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            <span>Loading planned work entries...</span>
          </div>
        ) : plannedEntries.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
            <p className="text-sm font-bold text-slate-800">No pending Morning Planned entries found</p>
            <p className="text-xs text-slate-500">
              Submit a Morning Planned Work entry first, then return here to enter evening actuals.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {plannedEntries.map((e) => (
              <button
                key={e._id}
                type="button"
                onClick={() => setSelectedEntry(e)}
                className="text-left bg-white hover:bg-slate-50 rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm text-slate-900">{e.activityShortName}</span>
                    <StatusBadge status={e.status} />
                    <span className="text-xs font-mono text-slate-500">{e.workDate}</span>
                  </div>
                  <div className="text-xs text-slate-600 font-mono">
                    {e.side} • {e.lane} • Ch. {formatChainagePlus(e.plannedFromChainageM)} →{' '}
                    {formatChainagePlus(e.plannedToChainageM)} ({e.plannedLengthM} m)
                  </div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div>
                    Planned: <strong>{formatQty(e.plannedQty, e.unit)}</strong> {e.unit}
                  </div>
                  <div className="text-emerald-700 font-bold">Select →</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const hasChecklist = !!selectedActivity?.checklistTemplateKey;
  const steps = hasChecklist
    ? [
        { num: 1, label: 'Actuals' },
        { num: 2, label: 'Checklist' },
        { num: 3, label: 'After Photos' },
        { num: 4, label: 'Review' },
      ]
    : [
        { num: 1, label: 'Actuals' },
        { num: 3, label: 'After Photos' },
        { num: 4, label: 'Review' },
      ];

  return (
    <div className="space-y-5">
      {/* Selected Plan Reference Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase text-emerald-700">Evening Actual Work</div>
            <h2 className="text-lg font-extrabold text-slate-900">
              {selectedEntry.activityShortName} ({selectedEntry.unit})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSelectedEntry(null)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Change Plan
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
          <div>
            <span className="text-blue-700 font-sans font-semibold block">Date &amp; Side</span>
            <strong className="text-slate-900">
              {selectedEntry.workDate} • {selectedEntry.side} ({selectedEntry.lane})
            </strong>
          </div>
          <div>
            <span className="text-blue-700 font-sans font-semibold block">Planned Chainage</span>
            <strong className="text-slate-900">
              {formatChainagePlus(selectedEntry.plannedFromChainageM)} →{' '}
              {formatChainagePlus(selectedEntry.plannedToChainageM)} ({selectedEntry.plannedLengthM} m)
            </strong>
          </div>
          <div>
            <span className="text-blue-700 font-sans font-semibold block">Planned Qty</span>
            <strong className="text-slate-900">
              {formatQty(selectedEntry.plannedQty, selectedEntry.unit)} {selectedEntry.unit}
            </strong>
          </div>
          <div>
            <span className="text-blue-700 font-sans font-semibold block">Status</span>
            <StatusBadge status={selectedEntry.status} />
          </div>
        </div>

        {/* Stepper */}
        <div className={`grid gap-2 ${hasChecklist ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {steps.map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(s.num as 1 | 2 | 3 | 4)}
              className={`p-2 rounded-xl border text-left text-xs font-bold cursor-pointer ${
                step === s.num
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm space-y-1">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          {conflictEntry && (
            <div className="font-mono text-[11px] bg-white p-2 rounded border border-rose-200">
              Conflicting entry: {conflictEntry.workDate} • {conflictEntry.side} ({conflictEntry.lane}) • Ch.{' '}
              {conflictEntry.fromChainageText} → {conflictEntry.toChainageText}
            </div>
          )}
        </div>
      )}

      {/* STEP 1: ACTUAL MEASUREMENTS */}
      {step === 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Ruler className="w-4 h-4 text-emerald-600" />
              Actual Executed Chainage &amp; Measurements
            </h3>
            <span className="text-xs font-mono text-slate-600">
              Actual Length: <strong>{actualLengthM} m</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Actual Chainage From (km) *
              </label>
              <input
                type="number"
                step="0.001"
                value={actualFromKm}
                onChange={(e) => setActualFromKm(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Actual Chainage To (km) *
              </label>
              <input
                type="number"
                step="0.001"
                value={actualToKm}
                onChange={(e) => setActualToKm(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {selectedActivity?.requiresWidth && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Actual Width (m) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={actualWidthStr}
                  onChange={(e) => setActualWidthStr(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            )}

            {selectedActivity?.requiresDepth && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Actual Depth (m) *
                </label>
                <input
                  type="number"
                  step="0.001"
                  value={actualDepthStr}
                  onChange={(e) => setActualDepthStr(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {selectedActivity?.measurementFormula === 'DIRECT_QTY'
                  ? `Actual Completed Qty (${selectedEntry.unit}) *`
                  : `Actual Qty Override (optional, auto: ${formatQty(autoCalc.quantity, selectedEntry.unit)})`}
              </label>
              <input
                type="number"
                step="0.001"
                value={actualQtyOverrideStr}
                onChange={(e) => setActualQtyOverrideStr(e.target.value)}
                placeholder={
                  autoCalc.quantity !== null ? String(autoCalc.quantity) : `Enter ${selectedEntry.unit}`
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
              />
            </div>
          </div>

          {/* Live Planned vs Completed vs Pending Card */}
          <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 font-mono text-center">
            <div>
              <span className="text-[11px] font-sans font-semibold text-slate-500 block">Planned</span>
              <strong className="text-base text-slate-900">
                {formatQty(plannedQty, selectedEntry.unit)} {selectedEntry.unit}
              </strong>
            </div>
            <div>
              <span className="text-[11px] font-sans font-semibold text-emerald-700 block">
                Completed ({pct}%)
              </span>
              <strong className="text-base text-emerald-700">
                {formatQty(completedQty, selectedEntry.unit)} {selectedEntry.unit}
              </strong>
            </div>
            <div>
              <span className="text-[11px] font-sans font-semibold text-amber-700 block">Pending</span>
              <strong className="text-base text-amber-700">
                {formatQty(pendingQty, selectedEntry.unit)} {selectedEntry.unit}
              </strong>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Evening Remarks (Optional)
            </label>
            <textarea
              rows={2}
              value={actualRemarks}
              onChange={(e) => setActualRemarks(e.target.value)}
              placeholder="Site progress notes, weather delay, or partial completion reason..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const err = validateActualMeasurements();
                if (err) return setErrorMsg(err);
                setErrorMsg(null);
                setStep(hasChecklist ? 2 : 3);
              }}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>{hasChecklist ? 'Next: Quality Checklist' : 'Next: After-Work Photos'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: QUALITY CHECKLIST (IF CONFIGURED FOR ACTIVITY) */}
      {step === 2 && (
        <div className="space-y-4">
          <QualityChecklistPanel
            entryId={selectedEntry._id}
            onChecklistCompleted={() => setChecklistDone(true)}
          />
          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              ← Back
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Next: After-Work Photos</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: AFTER-WORK PHOTO CAPTURE */}
      {step === 3 && (
        <div className="space-y-4">
          <PhotoCapturePanel
            stage="AFTER"
            entryId={selectedEntry._id}
            evidenceCategories={selectedActivity?.evidenceCategories || ['Work Execution', 'Other']}
            fromChainageM={actualFromM}
            toChainageM={actualToM}
            alignmentAvailable={!!project?.gpsConfig.alignmentAvailable}
            maxDistanceM={project?.gpsConfig.maxDistanceM ?? 100}
            maxAccuracyM={project?.gpsConfig.maxAccuracyM ?? 150}
            photos={photos}
            onPhotosChanged={(id) => {
              apiFetch(`/api/work-entries/${id}/photos`)
                .then((res) => setPhotos(res?.data?.photos || []))
                .catch(() => {});
            }}
          />
          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => setStep(hasChecklist ? 2 : 1)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              ← Back
            </button>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Next: Final Review</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: FINAL REVIEW & SUBMIT */}
      {step === 4 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <h3 className="text-base font-extrabold text-slate-900">
            Review Evening Actual Submission
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs">
            <div>
              <span className="text-slate-500 font-sans block">Planned Quantity</span>
              <strong className="text-base text-slate-900">
                {formatQty(plannedQty, selectedEntry.unit)} {selectedEntry.unit}
              </strong>
            </div>
            <div>
              <span className="text-emerald-700 font-sans block">Completed Quantity</span>
              <strong className="text-base text-emerald-700">
                {formatQty(completedQty, selectedEntry.unit)} {selectedEntry.unit}
              </strong>
            </div>
            <div>
              <span className="text-amber-700 font-sans block">Pending Quantity</span>
              <strong className="text-base text-amber-700">
                {formatQty(pendingQty, selectedEntry.unit)} {selectedEntry.unit}
              </strong>
            </div>
          </div>

          <div className="text-xs text-slate-600 space-y-1 font-mono">
            <div>
              Actual Chainage: {formatChainagePlus(actualFromM)} → {formatChainagePlus(actualToM)} (
              {actualLengthM} m)
            </div>
            <div>
              After-Work Photos:{' '}
              {photos.filter((p) => p.photoType === 'AFTER').length > 0 ? 'Recorded' : 'None yet'}
            </div>
            {hasChecklist && (
              <div className="flex items-center gap-1.5">
                <ShieldCheck className={`w-4 h-4 ${checklistDone ? 'text-emerald-600' : 'text-amber-600'}`} />
                <span>Quality Checklist: {checklistDone ? 'Completed' : 'Pending'}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 inline mr-1" />
              Back
            </button>
            <button
              type="button"
              onClick={handleSubmitActual}
              disabled={isSaving}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Submit Evening Actual Work</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
