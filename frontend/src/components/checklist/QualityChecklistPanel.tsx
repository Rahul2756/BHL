import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ChecklistTemplate } from '../../types/bfhl';
import {
  ShieldCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface QualityChecklistPanelProps {
  entryId: string;
  onChecklistCompleted: () => void;
}

interface AnswerState {
  status: 'YES' | 'NO' | 'NA' | '';
  remarks: string;
}

export const QualityChecklistPanel: React.FC<QualityChecklistPanelProps> = ({
  entryId,
  onChecklistCompleted,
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
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch(`/api/work-entries/${entryId}/checklist/template`);
        if (!active) return;
        const d = res.data;
        setRequired(!!d.required);
        setTemplate(d.template);
        setHeaderData(d.headerData);

        if (d.existingChecklist) {
          setExistingCompleted(!!d.existingChecklist.isCompleted);
          setHeaderData(d.existingChecklist.headerData);
          const initMap: Record<string, AnswerState> = {};
          for (const it of d.existingChecklist.items || []) {
            initMap[it.itemCode] = { status: it.status || '', remarks: it.remarks || '' };
          }
          setAnswers(initMap);
        } else if (d.template) {
          setExistingCompleted(false);
          const initMap: Record<string, AnswerState> = {};
          for (const it of d.template.items) {
            initMap[it.itemCode] = { status: '', remarks: '' };
          }
          setAnswers(initMap);
        }
      } catch (err: any) {
        if (active) setError(err?.message || 'Failed to load checklist.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [entryId, apiFetch]);

  if (loading) {
    return (
      <div className="p-6 rounded-2xl bg-white border border-slate-200 flex items-center justify-center gap-2 text-sm text-slate-600">
        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
        <span>Loading quality checklist configuration...</span>
      </div>
    );
  }

  if (!required || !template) {
    return (
      <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-600 flex items-center gap-3">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
        <span>
          No mandatory BC/DBM quality inspection checklist is configured for this activity. Proceed to
          After-Work Photos &amp; Review.
        </span>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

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
        await apiFetch(`/api/work-entries/${entryId}/checklist`, {
          method: 'PUT',
          body: JSON.stringify({
            editReason: editReason.trim(),
            headerData,
            items: itemsPayload,
          }),
        });
      } else {
        await apiFetch(`/api/work-entries/${entryId}/checklist`, {
          method: 'POST',
          body: JSON.stringify({
            checklistType: template.templateKey,
            headerData,
            items: itemsPayload,
          }),
        });
      }
      setExistingCompleted(true);
      setEditReason('');
      setSuccess('Quality inspection checklist saved and verified.');
      onChecklistCompleted();
    } catch (err: any) {
      setError(err?.message || 'Failed to save quality checklist.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900">{template.title}</h3>
          </div>
          <p className="text-xs text-slate-500 mt-1">{headerData?.chainageText} • {headerData?.side} ({headerData?.lane})</p>
        </div>
        {existingCompleted && (
          <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
            Completed
          </span>
        )}
      </div>

      {template.confirmationStatus === 'PROVISIONAL_PENDING_CONFIRMATION' && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{template.confirmationNote}</span>
        </div>
      )}

      {template.requiresLayerNumber && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Layer Number * (e.g., Layer 1, Layer 2)
          </label>
          <input
            type="text"
            value={headerData?.layerNumber || ''}
            onChange={(e) => setHeaderData((p: any) => ({ ...p, layerNumber: e.target.value }))}
            placeholder="Enter layer number"
            className="w-full sm:w-64 min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
      )}

      {template.sections.map((sec) => {
        const secItems = template.items.filter((it) => it.section === sec.key);
        if (secItems.length === 0) return null;
        return (
          <div key={sec.key} className="space-y-3">
            <div className="px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-800 uppercase tracking-wider">
              {sec.title}
            </div>
            <div className="space-y-3">
              {secItems.map((it) => {
                const ans = answers[it.itemCode] || { status: '', remarks: '' };
                const needsRemark = ans.status === 'NO' || ans.status === 'NA';
                return (
                  <div
                    key={it.itemCode}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="text-xs sm:text-sm text-slate-800 font-medium flex-1">
                        <span className="font-mono font-bold text-slate-500 mr-2">{it.itemCode}</span>
                        {it.questionText}
                      </div>
                      {it.clauseReference && (
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-500 shrink-0">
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
                          className={`min-w-[68px] min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            ans.status === opt
                              ? opt === 'YES'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : opt === 'NO'
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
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
                          : 'Optional remarks...'
                      }
                      className={`w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs sm:text-sm bg-white ${
                        needsRemark ? 'border-amber-300' : 'border-slate-200'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {existingCompleted && (
        <div>
          <label className="block text-xs font-semibold text-amber-800 mb-1">
            Reason for Checklist Revision *
          </label>
          <input
            type="text"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            placeholder="Explain why checklist answers are being updated (min 5 chars)..."
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-amber-300 text-sm"
          />
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
        <span>{existingCompleted ? 'Update Checklist' : 'Save & Verify Quality Checklist'}</span>
      </button>
    </form>
  );
};
