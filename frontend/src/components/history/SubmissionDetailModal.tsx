import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  BfhlActivity,
  BfhlProject,
  DailyWorkEntry,
  WorkEntryAuditLog,
  WorkPhoto,
} from '../../types/bfhl';
import {
  formatChainagePlus,
  formatQty,
  kmInputToMetres,
  metresToKmInput,
} from '../../utils/formatters';
import { StatusBadge, PhotoStatusBadge } from '../common/StatusBadge';
import { PhotoCapturePanel } from '../field/PhotoCapturePanel';
import { QualityChecklistPanel } from '../checklist/QualityChecklistPanel';
import {
  X,
  Edit3,
  History,
  Camera,
  ShieldCheck,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Archive,
} from 'lucide-react';

interface SubmissionDetailModalProps {
  entry: DailyWorkEntry | null;
  project: BfhlProject | null;
  activities: BfhlActivity[];
  onClose: () => void;
  onUpdated: () => void;
  onProceedEvening: (entry: DailyWorkEntry) => void;
}

export const SubmissionDetailModal: React.FC<SubmissionDetailModalProps> = ({
  entry,
  project,
  activities,
  onClose,
  onUpdated,
  onProceedEvening,
}) => {
  const { apiFetch } = useAuth();
  const [tab, setTab] = useState<'details' | 'photos' | 'checklist' | 'edit' | 'audit'>('details');
  const [photos, setPhotos] = useState<WorkPhoto[]>([]);
  const [auditLogs, setAuditLogs] = useState<WorkEntryAuditLog[]>([]);
  const [loadingExtra, setLoadingExtra] = useState(false);

  // Edit form state
  const [editSide, setEditSide] = useState('');
  const [editLane, setEditLane] = useState('');
  const [editFromKm, setEditFromKm] = useState('');
  const [editToKm, setEditToKm] = useState('');
  const [editWidthStr, setEditWidthStr] = useState('');
  const [editDepthStr, setEditDepthStr] = useState('');
  const [editQtyStr, setEditQtyStr] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Archive (soft delete) state
  const [showArchive, setShowArchive] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');

  const activity = entry ? activities.find((a) => a._id === entry.activityId) || null : null;

  const loadDetails = useCallback(async () => {
    if (!entry) return;
    setLoadingExtra(true);
    try {
      const [pRes, aRes] = await Promise.all([
        apiFetch(`/api/work-entries/${entry._id}/photos`).catch(() => null),
        apiFetch(`/api/work-entries/${entry._id}/audit-logs`).catch(() => null),
      ]);
      setPhotos(pRes?.data?.photos || []);
      setAuditLogs(aRes?.data || []);
    } finally {
      setLoadingExtra(false);
    }
  }, [entry, apiFetch]);

  useEffect(() => {
    if (!entry) return;
    setTab('details');
    setEditSide(entry.side);
    setEditLane(entry.lane);
    const isCompleted = entry.entryStage === 'COMPLETED';
    setEditFromKm(
      metresToKmInput(isCompleted ? entry.actualFromChainageM ?? entry.fromChainageM : entry.plannedFromChainageM)
    );
    setEditToKm(
      metresToKmInput(isCompleted ? entry.actualToChainageM ?? entry.toChainageM : entry.plannedToChainageM)
    );
    const w = isCompleted ? entry.actualWidthM ?? entry.widthM : entry.plannedWidthM;
    setEditWidthStr(w ? String(w) : '');
    const d = isCompleted ? entry.actualDepthM ?? entry.depthM : entry.plannedDepthM;
    setEditDepthStr(d ? String(d) : '');
    setEditQtyStr(
      isCompleted
        ? String(entry.actualAchievedQty ?? '')
        : String(entry.plannedQty ?? '')
    );
    setEditRemarks(isCompleted ? entry.actualRemarks || '' : entry.plannedRemarks || '');
    setEditReason('');
    setEditError(null);
    setEditSuccess(null);
    setShowArchive(false);
    setArchiveReason('');
    loadDetails();
  }, [entry, loadDetails]);

  if (!entry) return null;

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setEditSuccess(null);

    if (editReason.trim().length < 5) {
      setEditError('Mandatory edit reason must be at least 5 characters.');
      return;
    }

    const fromM = kmInputToMetres(editFromKm);
    const toM = kmInputToMetres(editToKm);
    if (fromM === null || toM === null || toM <= fromM) {
      setEditError('Enter a valid chainage range where To > From.');
      return;
    }

    const isCompleted = entry.entryStage === 'COMPLETED';
    const payload: Record<string, any> = {
      isGeneralEdit: true,
      editReason: editReason.trim(),
      side: editSide,
      lane: editLane,
    };

    if (isCompleted) {
      payload.actualFromChainageM = fromM;
      payload.actualToChainageM = toM;
      if (activity?.requiresWidth) payload.actualWidthM = Number(editWidthStr);
      if (activity?.requiresDepth) payload.actualDepthM = Number(editDepthStr);
      payload.actualAchievedQty = Number(editQtyStr);
      payload.actualRemarks = editRemarks.trim();
    } else {
      payload.plannedFromChainageM = fromM;
      payload.plannedToChainageM = toM;
      if (activity?.requiresWidth) payload.plannedWidthM = Number(editWidthStr);
      if (activity?.requiresDepth) payload.plannedDepthM = Number(editDepthStr);
      payload.plannedQty = Number(editQtyStr);
      payload.plannedRemarks = editRemarks.trim();
    }

    setSavingEdit(true);
    try {
      await apiFetch(`/api/work-entries/${entry._id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setEditSuccess('Submission updated and audit log recorded.');
      setEditReason('');
      await loadDetails();
      onUpdated();
    } catch (err: any) {
      setEditError(err?.message || 'Failed to save edits.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleArchive = async () => {
    if (archiveReason.trim().length < 5) {
      setEditError('Enter an archive reason of at least 5 characters.');
      return;
    }
    setSavingEdit(true);
    try {
      await apiFetch(`/api/work-entries/${entry._id}`, {
        method: 'DELETE',
        body: JSON.stringify({ deletionReason: archiveReason.trim() }),
      });
      onUpdated();
      onClose();
    } catch (err: any) {
      setEditError(err?.message || 'Failed to archive entry.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono text-emerald-400">
                BOQ {entry.boqSNo} • {entry.workDate}
              </span>
              <StatusBadge status={entry.status} />
            </div>
            <h3 className="text-base sm:text-lg font-extrabold">{entry.activityShortName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1.5">
          {[
            { id: 'details', label: 'Details' },
            { id: 'photos', label: `Photos (${photos.length})` },
            ...(activity?.checklistTemplateKey ? [{ id: 'checklist', label: 'Checklist' }] : []),
            { id: 'edit', label: 'Edit Submission' },
            { id: 'audit', label: `Audit History (${auditLogs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {tab === 'details' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
                <strong className="block text-slate-900 mb-1">BOQ Description:</strong>
                {entry.boqDescription}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2 text-xs">
                  <div className="font-bold text-blue-900 uppercase">Morning Planned Work</div>
                  <div className="font-mono text-slate-700 space-y-1">
                    <div>
                      Chainage: {formatChainagePlus(entry.plannedFromChainageM)} →{' '}
                      {formatChainagePlus(entry.plannedToChainageM)} ({entry.plannedLengthM} m)
                    </div>
                    <div>
                      Side / Lane: {entry.side} • {entry.lane}
                    </div>
                    {entry.plannedWidthM && <div>Width: {entry.plannedWidthM} m</div>}
                    {entry.plannedDepthM && <div>Depth: {entry.plannedDepthM} m</div>}
                    <div>
                      Planned Qty:{' '}
                      <strong className="text-slate-900">
                        {formatQty(entry.plannedQty, entry.unit)} {entry.unit}
                      </strong>
                    </div>
                  </div>
                  {entry.plannedRemarks && (
                    <div className="text-slate-600 italic">Note: {entry.plannedRemarks}</div>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2 text-xs">
                  <div className="font-bold text-emerald-900 uppercase">Evening Actual Work</div>
                  <div className="font-mono text-slate-700 space-y-1">
                    <div>
                      Chainage:{' '}
                      {entry.actualFromChainageM
                        ? `${formatChainagePlus(entry.actualFromChainageM)} → ${formatChainagePlus(
                            entry.actualToChainageM
                          )} (${entry.actualLengthM} m)`
                        : 'Pending Evening Actual Entry'}
                    </div>
                    <div>
                      Completed Qty:{' '}
                      <strong className="text-emerald-800">
                        {formatQty(entry.actualAchievedQty ?? 0, entry.unit)} {entry.unit}
                      </strong>
                    </div>
                    <div>
                      Pending Qty:{' '}
                      <strong className="text-amber-700">
                        {formatQty(entry.pendingQty, entry.unit)} {entry.unit}
                      </strong>
                    </div>
                    <div>Achievement: {entry.achievementPercent ?? 0}%</div>
                  </div>
                  {entry.actualRemarks && (
                    <div className="text-slate-600 italic">Note: {entry.actualRemarks}</div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <PhotoStatusBadge
                  overallStatus={entry.photoSummary?.overallStatus}
                  beforeCount={entry.photoSummary?.beforeCount}
                  afterCount={entry.photoSummary?.afterCount}
                  beforeUnavailable={entry.photoSummary?.beforeUnavailable}
                  afterUnavailable={entry.photoSummary?.afterUnavailable}
                />

                {(entry.status === 'PLANNED' || entry.status === 'PARTIALLY_COMPLETED') && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onProceedEvening(entry);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Enter Evening Actual Work →
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === 'photos' && (
            <div className="space-y-4">
              {loadingExtra ? (
                <div className="p-6 text-center text-xs text-slate-500 flex justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading photos...
                </div>
              ) : (
                <>
                  <PhotoCapturePanel
                    stage="BEFORE"
                    entryId={entry._id}
                    evidenceCategories={activity?.evidenceCategories || ['Work Execution', 'Other']}
                    fromChainageM={entry.plannedFromChainageM}
                    toChainageM={entry.plannedToChainageM}
                    alignmentAvailable={!!project?.gpsConfig.alignmentAvailable}
                    maxDistanceM={project?.gpsConfig.maxDistanceM ?? 100}
                    maxAccuracyM={project?.gpsConfig.maxAccuracyM ?? 150}
                    photos={photos}
                    onPhotosChanged={() => {
                      loadDetails();
                      onUpdated();
                    }}
                  />
                  <PhotoCapturePanel
                    stage="AFTER"
                    entryId={entry._id}
                    evidenceCategories={activity?.evidenceCategories || ['Work Execution', 'Other']}
                    fromChainageM={entry.actualFromChainageM ?? entry.plannedFromChainageM}
                    toChainageM={entry.actualToChainageM ?? entry.plannedToChainageM}
                    alignmentAvailable={!!project?.gpsConfig.alignmentAvailable}
                    maxDistanceM={project?.gpsConfig.maxDistanceM ?? 100}
                    maxAccuracyM={project?.gpsConfig.maxAccuracyM ?? 150}
                    photos={photos}
                    onPhotosChanged={() => {
                      loadDetails();
                      onUpdated();
                    }}
                  />
                </>
              )}
            </div>
          )}

          {tab === 'checklist' && (
            <QualityChecklistPanel
              entryId={entry._id}
              onChecklistCompleted={() => {
                loadDetails();
                onUpdated();
              }}
            />
          )}

          {tab === 'edit' && (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Editing a submitted entry requires a mandatory reason and creates an immutable audit log.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Side *</label>
                  <select
                    value={editSide}
                    onChange={(e) => setEditSide(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    {(project?.confirmedSides || ['LHS', 'RHS']).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Lane *</label>
                  <select
                    value={editLane}
                    onChange={(e) => setEditLane(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    {(project?.laneOptions || ['F/L', 'S/L', 'F/L & S/L']).map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chainage From (km) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    value={editFromKm}
                    onChange={(e) => setEditFromKm(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chainage To (km) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    value={editToKm}
                    onChange={(e) => setEditToKm(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>

                {activity?.requiresWidth && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Width (m) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={editWidthStr}
                      onChange={(e) => setEditWidthStr(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                    />
                  </div>
                )}

                {activity?.requiresDepth && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Depth (m) *
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      value={editDepthStr}
                      onChange={(e) => setEditDepthStr(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {entry.entryStage === 'COMPLETED' ? 'Actual Quantity' : 'Planned Quantity'} ({entry.unit}) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    value={editQtyStr}
                    onChange={(e) => setEditQtyStr(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
                  <input
                    type="text"
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-amber-900 mb-1">
                  Mandatory Edit Reason * (min 5 characters)
                </label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Explain why this submission is being modified..."
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-amber-300 text-sm"
                />
              </div>

              {editError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}

              {editSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{editSuccess}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowArchive((p) => !p)}
                  className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Archive className="w-4 h-4" />
                  <span>Archive Entry (Soft Delete)</span>
                </button>

                <button
                  type="submit"
                  disabled={savingEdit}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {savingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Edit3 className="w-4 h-4" />}
                  <span>Save Changes</span>
                </button>
              </div>

              {showArchive && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                  <div className="text-xs font-bold text-rose-900">
                    Archive Entry (preserved in audit history, never permanently erased)
                  </div>
                  <input
                    type="text"
                    value={archiveReason}
                    onChange={(e) => setArchiveReason(e.target.value)}
                    placeholder="Mandatory reason for archiving (min 5 chars)..."
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-rose-300 bg-white text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleArchive}
                    disabled={savingEdit}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Confirm Archive
                  </button>
                </div>
              )}
            </form>
          )}

          {tab === 'audit' && (
            <div className="space-y-3">
              {auditLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No edits or revisions recorded for this submission yet.
                </div>
              ) : (
                auditLogs.map((log) => (
                  <div key={log._id} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5 text-slate-600" />
                        {log.editorName} ({log.editorRole})
                      </span>
                      <span className="font-mono text-slate-500">
                        {new Date(log.editedAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-slate-700">
                      <strong>Reason:</strong> {log.editReason}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600">
                      Changed: {log.changedFields.join(', ')}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
