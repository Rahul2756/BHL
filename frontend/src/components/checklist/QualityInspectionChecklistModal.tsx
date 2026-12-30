import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ChecklistTemplate } from '../../types/bfhl';
import {
  X,
  ShieldCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface QualityInspectionChecklistModalProps {
  isOpen: boolean;
  onClose: () => void;
  workEntryId: string;
  onSuccess: () => void;
}

interface AnswerState {
  status: 'YES' | 'NO' | 'NA' | '';
  remarks: string;
}

export const QualityInspectionChecklistModal: React.FC<QualityInspectionChecklistModalProps> = ({
  isOpen,
  onClose,
  workEntryId,
  onSuccess,
}) => {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [required, setRequired] = useState(false);
  const [template, setTemplate] = useState<ChecklistTemplate | null>(null);
  const [headerData, setHeaderData] = useState<any>(null);
  const [existingCompleted, setExistingCompleted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [editReason, setEditReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !workEntryId) return;
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch(`/api/work-entries/${workEntryId}/checklist/template`);
        if (!active) return;
        const d = res.data;
        setRequired(!!d.required);
        setTemplate(d.template);
        setHeaderData(d.headerData);

        if (d.existingChecklist) {
          setExistingCompleted(!!d.existingChecklist.isCompleted);
          setHeaderData(d.existingChecklist.headerData);
          const map: Record<string, AnswerState> = {};
          for (const it of d.existingChecklist.items || []) {
            map[it.itemCode] = { status: it.status || '', remarks: it.remarks || '' };
          }
          setAnswers(map);
        } else if (d.template) {
          setExistingCompleted(false);
          const map: Record<string, AnswerState> = {};
          for (const it of d.template.items) {
            map[it.itemCode] = { status: '', remarks: '' };
          }
          setAnswers(map);
        }
      } catch (err: any) {
        if (active) setError(err?.message || 'Failed to load quality checklist.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [isOpen, workEntryId, apiFetch]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!template) return;
    setError(null);

    if (template.requiresLayerNumber && (!headerData?.layerNumber || !headerData.layerNumber.trim())) {
      setError(`Layer Number is required for ${template.templateKey} inspection.`);
      return;
    }

    const itemsPayload = template.items.map((it) => {
      const ans = answers[it.itemCode] || { status: '', remarks: '' };
      return {
        itemCode: it.itemCode,
        section: it.section,
        clauseReference: it.clauseReference,
        questionText: it.questionText,
        status: ans.status,
        remarks: ans.remarks.trim(),
        photos: [],
      };
    });

    for (const it of itemsPayload) {
      if (!['YES', 'NO', 'NA'].includes(it.status)) {
        setError(`Please select YES, NO, or NA for item ${it.itemCode}.`);
        return;
      }
      if ((it.status === 'NO' || it.status === 'NA') && it.remarks.length < 5) {
        setError(`Item ${it.itemCode} (${it.status}) requires remarks of at least 5 characters.`);
        return;
      }
    }

    if (existingCompleted && editReason.trim().length < 5) {
      setError('Provide a reason (minimum 5 characters) to revise this completed checklist.');
      return;
    }

    setSaving(true);
    try {
      if (existingCompleted) {
        await apiFetch(`/api/work-entries/${workEntryId}/checklist`, {
          method: 'PUT',
          body: JSON.stringify({
            editReason: editReason.trim(),
            headerData,
            items: itemsPayload,
          }),
        });
      } else {
        await apiFetch(`/api/work-entries/${workEntryId}/checklist`, {
          method: 'POST',
          body: JSON.stringify({
            checklistType: template.templateKey,
            headerData,
            items: itemsPayload,
          }),
        });
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save quality checklist.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[92vh] bg-[#0A101D] border-0 sm:border sm:border-white/15 rounded-none sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#060D17]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#00E599]/15 border border-[#00E599]/30 flex items-center justify-center text-[#00E599]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                {template?.title || 'Quality Inspection Checklist'}
              </h3>
              {headerData && (
                <p className="text-xs text-slate-400 font-mono">
                  {headerData.chainageText} • {headerData.side} ({headerData.lane})
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
              <span>Loading BFHL quality checklist template...</span>
            </div>
          ) : !required || !template ? (
            <div className="p-6 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#00E599]" />
              <span>No quality checklist is configured for this activity.</span>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-5">
              {template.confirmationStatus === 'PROVISIONAL_PENDING_CONFIRMATION' && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{template.confirmationNote}</span>
                </div>
              )}

              {template.requiresLayerNumber && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    Layer Number * (e.g. Layer 1, Layer 2)
                  </label>
                  <input
                    type="text"
                    value={headerData?.layerNumber || ''}
                    onChange={(e) =>
                      setHeaderData((p: any) => ({ ...p, layerNumber: e.target.value }))
                    }
                    placeholder="Enter layer number"
                    className="w-full sm:w-64 px-3 py-2 bg-[#141C2B] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#00E599]"
                  />
                </div>
              )}

              {template.sections.map((sec) => {
                const secItems = template.items.filter((it) => it.section === sec.key);
                if (secItems.length === 0) return null;
                return (
                  <div key={sec.key} className="space-y-3">
                    <div className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-[#00E599] uppercase tracking-wider">
                      {sec.title}
                    </div>
                    {secItems.map((it) => {
                      const ans = answers[it.itemCode] || { status: '', remarks: '' };
                      const needsRemark = ans.status === 'NO' || ans.status === 'NA';
                      return (
                        <div
                          key={it.itemCode}
                          className="p-3.5 rounded-xl border border-white/10 bg-[#0E1524] space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="text-xs sm:text-sm text-slate-200 flex-1">
                              <span className="font-mono font-bold text-cyan-400 mr-2">
                                {it.itemCode}
                              </span>
                              {it.questionText}
                            </div>
                            {it.clauseReference && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400 shrink-0">
                                {it.clauseReference}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {(['YES', 'NO', 'NA'] as const).map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setAnswers((prev) => ({
                                    ...prev,
                                    [it.itemCode]: { ...ans, status: opt },
                                  }))
                                }
                                className={`min-w-[64px] px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                  ans.status === opt
                                    ? opt === 'YES'
                                      ? 'bg-emerald-500 text-black border-emerald-400'
                                      : opt === 'NO'
                                      ? 'bg-rose-600 text-white border-rose-500'
                                      : 'bg-amber-500 text-black border-amber-400'
                                    : 'bg-[#141C2B] text-slate-300 border-white/15 hover:bg-white/10'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>

                          <input
                            type="text"
                            value={ans.remarks}
                            onChange={(e) =>
                              setAnswers((prev) => ({
                                ...prev,
                                [it.itemCode]: { ...ans, remarks: e.target.value },
                              }))
                            }
                            placeholder={
                              needsRemark
                                ? 'Mandatory remarks explaining NO / NA (min 5 chars)...'
                                : 'Optional inspection remarks...'
                            }
                            className={`w-full px-3 py-2 rounded-xl bg-[#141C2B] border text-xs text-white placeholder-slate-500 focus:outline-none ${
                              needsRemark
                                ? 'border-amber-500/50 focus:border-amber-400'
                                : 'border-white/10 focus:border-[#00E599]'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              {existingCompleted && (
                <div>
                  <label className="block text-xs font-semibold text-amber-300 mb-1.5">
                    Reason for Checklist Revision * (min 5 characters)
                  </label>
                  <input
                    type="text"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    placeholder="Explain why checklist answers are being updated..."
                    className="w-full px-3 py-2 rounded-xl bg-[#141C2B] border border-amber-500/40 text-xs text-white"
                  />
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="pt-3 border-t border-white/10 flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] sm:min-h-0 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] text-black text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  <span>
                    {existingCompleted ? 'Update Checklist' : 'Save & Verify Quality Checklist'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
