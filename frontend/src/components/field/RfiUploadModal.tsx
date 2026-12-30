import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  BfhlActivity,
  BfhlProject,
  DailyWorkEntry,
  RfiExtractionResponse,
  RfiRecord,
} from '../../types/bfhl';
import { formatChainagePlus } from '../../utils/formatters';
import { metresToCanonicalInput, parseChainageInputToMetres } from '../../utils/workEntryCalculations';
import {
  COMPARISON_STATUS_META,
  evaluateRfiAgainstWorkEntry,
} from '../../utils/rfiComparison';
import {
  X,
  Upload,
  FileText,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  AlertCircle,
  RefreshCw,
  Eye,
  Send,
} from 'lucide-react';

interface RfiUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: BfhlProject | null;
  activities: BfhlActivity[];
  targetWorkEntry?: DailyWorkEntry | null;
  existingRfis?: RfiRecord[];
  onRfiSubmitted: (rfi: RfiRecord) => void;
}

const ACCEPTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);

const MAX_SIZE_BYTES = 50 * 1024 * 1024;

export const RfiUploadModal: React.FC<RfiUploadModalProps> = ({
  isOpen,
  onClose,
  project,
  activities,
  targetWorkEntry = null,
  existingRfis = [],
  onRfiSubmitted,
}) => {
  const { apiFetch } = useAuth();
  const [selectedExistingRfiId, setSelectedExistingRfiId] = useState('');
  const [isLinkingExisting, setIsLinkingExisting] = useState(false);
  const [confirmExistingMismatch, setConfirmExistingMismatch] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [stage, setStage] = useState<'UPLOAD' | 'REVIEW'>('UPLOAD');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [extraction, setExtraction] = useState<RfiExtractionResponse | null>(null);
  const [zoom, setZoom] = useState(1);
  const [showRawOcr, setShowRawOcr] = useState(false);

  // Editable form state
  const [rfiNumber, setRfiNumber] = useState('');
  const [submissionDate, setSubmissionDate] = useState('');
  const [inspectionDate, setInspectionDate] = useState('');
  const [requestForInspection, setRequestForInspection] = useState('');
  const [activityId, setActivityId] = useState('');
  const [descriptionOfWorks, setDescriptionOfWorks] = useState('');
  const [fromChainageInput, setFromChainageInput] = useState('');
  const [toChainageInput, setToChainageInput] = useState('');
  const [side, setSide] = useState<'LHS' | 'RHS' | 'BOTH' | ''>('');

  // Duplicate checking state
  const [duplicateInfo, setDuplicateInfo] = useState<{
    isDuplicate: boolean;
    existingRfi: { _id: string; rfiNumber: string; submissionDate: string; teamLeadName: string; status: string } | null;
  } | null>(null);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [confirmMismatch, setConfirmMismatch] = useState(false);
  const [mismatchConfirmationNote, setMismatchConfirmationNote] = useState('');

  const resetAll = () => {
    setSelectedFile(null);
    setStage('UPLOAD');
    setIsExtracting(false);
    setIsSubmitting(false);
    setSelectedExistingRfiId('');
    setIsLinkingExisting(false);
    setConfirmExistingMismatch(false);
    setErrorMsg(null);
    setExtraction(null);
    setZoom(1);
    setShowRawOcr(false);
    setRfiNumber('');
    setSubmissionDate('');
    setInspectionDate('');
    setRequestForInspection('');
    setActivityId('');
    setDescriptionOfWorks('');
    setFromChainageInput('');
    setToChainageInput('');
    setSide('');
    setDuplicateInfo(null);
    setConfirmDuplicate(false);
    setConfirmMismatch(false);
    setMismatchConfirmationNote('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (!isOpen) {
      resetAll();
    }
  }, [isOpen]);

  // Live duplicate check when rfiNumber changes on REVIEW stage
  useEffect(() => {
    if (!isOpen || stage !== 'REVIEW') return;
    const trimmed = rfiNumber.trim();
    if (!trimmed) {
      setDuplicateInfo(null);
      setConfirmDuplicate(false);
      return;
    }

    const handle = window.setTimeout(async () => {
      try {
        const res = await apiFetch(
          `/api/rfis/check-duplicate?rfiNumber=${encodeURIComponent(trimmed)}`
        );
        setDuplicateInfo(res?.data || null);
      } catch {
        setDuplicateInfo(null);
      }
    }, 300);

    return () => window.clearTimeout(handle);
  }, [isOpen, stage, rfiNumber, apiFetch]);

  const handleFileChosen = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);

    const ext = file.name.toLowerCase();
    const mimeOk =
      ACCEPTED_MIME_TYPES.has(file.type.toLowerCase()) ||
      ext.endsWith('.pdf') ||
      ext.endsWith('.jpg') ||
      ext.endsWith('.jpeg') ||
      ext.endsWith('.png');

    if (!mimeOk) {
      setErrorMsg('Only PDF, JPG, JPEG, and PNG documents are allowed for RFI upload.');
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setErrorMsg('File exceeds the 50 MB maximum upload limit.');
      return;
    }

    setSelectedFile(file);
    setIsExtracting(true);

    try {
      const formData = new FormData();
      formData.append('document', file);

      const res = await apiFetch('/api/rfis/extract', {
        method: 'POST',
        body: formData,
      });

      const data: RfiExtractionResponse = res.data;
      setExtraction(data);

      setRfiNumber(data.fields.rfiNumber || '');
      setSubmissionDate(data.fields.submissionDate || '');
      setInspectionDate(data.fields.inspectionDate || '');
      setRequestForInspection(data.fields.requestForInspection || '');
      setActivityId(data.fields.activityId || '');
      setDescriptionOfWorks(data.fields.descriptionOfWorks || '');
      setFromChainageInput(
        data.fields.fromChainageM != null ? metresToCanonicalInput(data.fields.fromChainageM) : ''
      );
      setToChainageInput(
        data.fields.toChainageM != null ? metresToCanonicalInput(data.fields.toChainageM) : ''
      );
      setSide(data.fields.side || '');
      setDuplicateInfo(null);
      setConfirmDuplicate(false);
      setZoom(1);
      setStage('REVIEW');
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Extraction failed. Please ensure the file is a valid readable PDF or JPG/PNG image.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const parsedFromM = fromChainageInput.trim()
    ? parseChainageInputToMetres(fromChainageInput.trim())
    : null;
  const parsedToM = toChainageInput.trim()
    ? parseChainageInputToMetres(toChainageInput.trim())
    : null;

  const corridorStart = project?.corridor.startChainageM ?? 191700;
  const corridorEnd = project?.corridor.endChainageM ?? 292300;

  const validateBeforeSubmit = (): string | null => {
    if (!selectedFile) return 'Please upload the RFI PDF or image document.';
    if (!rfiNumber.trim()) return 'RFI Number is required.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(submissionDate.trim())) {
      return 'Valid Submission Date (YYYY-MM-DD) is required.';
    }
    if (inspectionDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(inspectionDate.trim())) {
      return 'Inspection Date must be in YYYY-MM-DD format if provided.';
    }
    if (!requestForInspection.trim()) {
      return 'Request for Inspection of Works is required.';
    }
    if (fromChainageInput.trim() && parsedFromM === null) {
      return 'Invalid From Chainage format (use e.g. 192+500 or 192500).';
    }
    if (toChainageInput.trim() && parsedToM === null) {
      return 'Invalid To Chainage format (use e.g. 193+200 or 193200).';
    }
    if (
      parsedFromM !== null &&
      (parsedFromM < corridorStart || parsedFromM > corridorEnd)
    ) {
      return `From Chainage must be inside BFHL corridor (${formatChainagePlus(
        corridorStart
      )} – ${formatChainagePlus(corridorEnd)}).`;
    }
    if (
      parsedToM !== null &&
      (parsedToM < corridorStart || parsedToM > corridorEnd)
    ) {
      return `To Chainage must be inside BFHL corridor (${formatChainagePlus(
        corridorStart
      )} – ${formatChainagePlus(corridorEnd)}).`;
    }
    if (parsedFromM !== null && parsedToM !== null && parsedFromM === parsedToM) {
      return 'From Chainage and To Chainage cannot be identical.';
    }
    if (duplicateInfo?.isDuplicate && !confirmDuplicate) {
      return `RFI Number "${rfiNumber.trim()}" already exists. Edit the RFI Number or check the duplicate confirmation box.`;
    }
    if (liveComparison?.requiresConfirmation && !confirmMismatch) {
      return `RFI details differ from the selected Daily Progress Submission (${liveComparison.statusLabel}). Correct the extracted RFI fields above or check the mismatch confirmation box.`;
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const vErr = validateBeforeSubmit();
    if (vErr) {
      setErrorMsg(vErr);
      return;
    }
    if (!selectedFile) return;

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('document', selectedFile);
      formData.append('rfiNumber', rfiNumber.trim());
      formData.append('submissionDate', submissionDate.trim());
      if (inspectionDate.trim()) formData.append('inspectionDate', inspectionDate.trim());
      formData.append('requestForInspection', requestForInspection.trim());
      if (activityId) formData.append('activityId', activityId);
      if (descriptionOfWorks.trim()) {
        formData.append('descriptionOfWorks', descriptionOfWorks.trim());
      }
      if (parsedFromM !== null) formData.append('fromChainageM', String(parsedFromM));
      if (parsedToM !== null) formData.append('toChainageM', String(parsedToM));
      if (side) formData.append('side', side);
      formData.append('confirmDuplicate', String(confirmDuplicate));
      if (targetWorkEntry?._id) {
        formData.append('linkedWorkEntryId', targetWorkEntry._id);
        formData.append('confirmMismatch', String(confirmMismatch));
        if (mismatchConfirmationNote.trim()) {
          formData.append('mismatchConfirmationNote', mismatchConfirmationNote.trim());
        }
      }
      if (extraction) {
        formData.append(
          'ocrMetadata',
          JSON.stringify({
            extractionMethod: extraction.extractionMethod,
            processedPagesCount: 1,
            totalPagesInDocument: extraction.totalPagesInDocument,
            page1OnlyEnforced: true,
            overallConfidence: extraction.overallConfidence,
            fieldConfidences: extraction.fieldConfidences,
            lowConfidenceFields: extraction.lowConfidenceFields,
            missingFields: extraction.missingFields,
            rawTextPage1: extraction.rawTextPage1,
            extractedFieldsSnapshot: extraction.fields,
          })
        );
      }

      const res = await apiFetch('/api/rfis', {
        method: 'POST',
        body: formData,
      });

      const created: RfiRecord = res.data;
      onRfiSubmitted(created);
      onClose();
    } catch (err: any) {
      if (err?.status === 409 && err?.data?.existingRfi) {
        setDuplicateInfo({
          isDuplicate: true,
          existingRfi: err.data.existingRfi,
        });
      }
      setErrorMsg(err?.message || 'Failed to save RFI.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const isFieldFlagged = (key: string) =>
    Boolean(
      extraction &&
        (extraction.missingFields.includes(key) ||
          extraction.lowConfidenceFields.includes(key))
    );

  const selectedAct = activities.find((a) => a._id === activityId) || null;
  const mainActivities = activities.filter((a) => a.activityType === 'Main');
  const miscActivities = activities.filter((a) => a.activityType === 'Miscellaneous');

  const liveComparison = targetWorkEntry
    ? evaluateRfiAgainstWorkEntry({
        rfiFromChainageM: parsedFromM,
        rfiToChainageM: parsedToM,
        rfiSide: side,
        rfiActivityId: activityId,
        targetWorkEntry,
        activities,
      })
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-sm">
      <div className="relative w-full max-w-6xl h-[100dvh] sm:h-auto sm:max-h-[94vh] bg-[#0A101D] border-0 sm:border sm:border-white/15 rounded-none sm:rounded-2xl shadow-2xl flex flex-col text-white overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#060D17] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-400 shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                {stage === 'UPLOAD'
                  ? 'Upload Request for Inspection (RFI)'
                  : 'Review Extracted RFI Details (Page 1 Only)'}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                {stage === 'UPLOAD'
                  ? 'Supports PDF (extracts Page 1 only, preserves full document) or JPG / JPEG / PNG'
                  : 'Verify & correct extracted fields on the right against Page 1 preview on the left'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close RFI upload modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {targetWorkEntry && (
            <div className="mb-4 p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-[10px] uppercase font-extrabold tracking-wider text-cyan-300">
                  Linking RFI to Daily Progress Submission
                </div>
                <div className="text-white font-semibold">
                  {targetWorkEntry.workDate} • #{targetWorkEntry.boqSNo}{' '}
                  {targetWorkEntry.activityShortName} • {targetWorkEntry.side} ({targetWorkEntry.lane})
                </div>
                <div className="font-mono text-cyan-200 text-[11px]">
                  Ch. {formatChainagePlus(targetWorkEntry.fromChainageM)} →{' '}
                  {formatChainagePlus(targetWorkEntry.toChainageM)} ({targetWorkEntry.lengthM} m)
                </div>
              </div>
              {liveComparison && stage === 'REVIEW' && (
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-extrabold border ${
                    COMPARISON_STATUS_META[liveComparison.status].badgeClass
                  }`}
                >
                  {liveComparison.statusLabel}
                </span>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {stage === 'UPLOAD' && (
            <div className="max-w-2xl mx-auto py-4 sm:py-8 space-y-5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => handleFileChosen(e.target.files?.[0] || null)}
                className="hidden"
              />

              <div
                onClick={() => !isExtracting && fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!isExtracting) {
                    handleFileChosen(e.dataTransfer.files?.[0] || null);
                  }
                }}
                className={`border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center transition-all cursor-pointer ${
                  isExtracting
                    ? 'border-cyan-500/50 bg-cyan-500/5'
                    : 'border-white/15 hover:border-[#00E599]/60 bg-[#08101E] hover:bg-[#0D172B]'
                }`}
              >
                {isExtracting ? (
                  <div className="space-y-3">
                    <Loader2 className="w-10 h-10 text-[#00E599] animate-spin mx-auto" />
                    <div className="text-sm font-bold text-white">
                      Processing Page 1 &amp; Extracting RFI Fields...
                    </div>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Reading ONLY Page 1 of your uploaded document while keeping all original pages intact for permanent archive.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-[#00E599]/15 border border-[#00E599]/35 flex items-center justify-center mx-auto text-[#00E599]">
                      <Upload className="w-7 h-7" />
                    </div>
                    <div className="text-base font-extrabold text-white">
                      Select or Drop RFI Document
                    </div>
                    <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                      Accepted formats: <strong className="text-slate-200">PDF, JPG, JPEG, PNG</strong> (up to 50 MB). Multi-page PDFs (including 150-page inspection packs) extract <strong className="text-[#00E599]">Page 1 only</strong> while storing the entire original file.
                    </p>
                    <div className="pt-2">
                      <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] text-black font-extrabold text-xs uppercase tracking-wider shadow-lg shadow-[#00E599]/20">
                        <Upload className="w-4 h-4" />
                        <span>Browse File</span>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-xs text-cyan-200 space-y-1.5">
                <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>BFHL RFI Processing Guarantee</span>
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-300 text-[11px]">
                  <li>Multi-page PDFs strictly inspect Page 1 only — lab reports, cubes &amp; measurement sheets on pages 2+ are ignored for extraction.</li>
                  <li>Original uploaded PDF/image is stored permanently alongside extracted Page-1 preview.</li>
                  <li>Missing or low-confidence OCR values are highlighted for manual Team Lead review before submission.</li>
                </ul>
              </div>

              {targetWorkEntry && existingRfis.length > 0 && (
                <div className="p-4 rounded-xl bg-[#08101E] border border-white/15 space-y-3">
                  <div className="text-xs font-extrabold text-white">
                    Or Link Existing RFI / WBS Reference (One RFI Covering Multiple Entries)
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedExistingRfiId}
                      onChange={(e) => {
                        setSelectedExistingRfiId(e.target.value);
                        setConfirmExistingMismatch(false);
                        setErrorMsg(null);
                      }}
                      className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#141C2B] border border-white/15 text-xs text-white focus:border-[#00E599] focus:outline-none"
                    >
                      <option value="">-- Select already submitted RFI --</option>
                      {existingRfis.map((r) => (
                        <option key={r._id} value={r._id}>
                          {r.rfiNumber} • {r.submissionDate} • {r.requestForInspection} (
                          {r.fromChainageText || '?'} → {r.toChainageText || '?'})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedExistingRfiId || isLinkingExisting}
                      onClick={async () => {
                        if (!selectedExistingRfiId || !targetWorkEntry) return;
                        setErrorMsg(null);
                        setIsLinkingExisting(true);
                        try {
                          const res = await apiFetch(
                            `/api/rfis/${selectedExistingRfiId}/link-work-entry`,
                            {
                              method: 'POST',
                              body: JSON.stringify({
                                workEntryId: targetWorkEntry._id,
                                confirmMismatch: confirmExistingMismatch,
                              }),
                            }
                          );
                          onRfiSubmitted(res.data);
                          onClose();
                        } catch (err: any) {
                          if (err?.data?.code === 'RFI_COMPARISON_CONFIRMATION_REQUIRED') {
                            setConfirmExistingMismatch(true);
                          }
                          setErrorMsg(err?.message || 'Failed to link existing RFI.');
                        } finally {
                          setIsLinkingExisting(false);
                        }
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      {isLinkingExisting ? 'Linking...' : 'Link Existing RFI'}
                    </button>
                  </div>
                  {confirmExistingMismatch && (
                    <label className="flex items-center gap-2 text-[11px] text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmExistingMismatch}
                        onChange={(e) => setConfirmExistingMismatch(e.target.checked)}
                        className="accent-amber-400"
                      />
                      <span>
                        Confirm linking despite chainage/side/activity difference and click &ldquo;Link Existing RFI&rdquo; again.
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {stage === 'REVIEW' && extraction && (
            <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* LEFT SIDE: Page-1 Preview + Zoom Controls */}
              <div className="lg:col-span-6 flex flex-col rounded-2xl bg-[#060B14] border border-white/10 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-[#0B1424] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {selectedFile?.name}
                    </div>
                    <div className="text-[10px] font-mono text-[#00E599]">
                      Page 1 Preview • Total Pages: {extraction.totalPagesInDocument} (Processed Page{' '}
                      {extraction.processedPagesCount} Only)
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                      className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 cursor-pointer"
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono text-slate-300 w-12 text-center">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                      className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 cursor-pointer"
                      title="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(1)}
                      className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 cursor-pointer"
                      title="Reset Zoom"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-[320px] max-h-[58vh] lg:max-h-[64vh] overflow-auto p-3 flex items-start justify-center bg-black/50">
                  {extraction.previewImageDataUrl ? (
                    <img
                      src={extraction.previewImageDataUrl}
                      alt="RFI Page 1 Preview"
                      style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: 'none' }}
                      className="rounded-lg shadow-xl border border-white/10 object-contain transition-all"
                    />
                  ) : (
                    <div className="text-xs text-slate-400 p-8">
                      Preview image unavailable. Review raw OCR text below.
                    </div>
                  )}
                </div>

                <div className="px-3.5 py-2 border-t border-white/10 bg-[#08101E] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400 font-mono">
                    OCR Method: <strong className="text-cyan-300">{extraction.extractionMethod}</strong> • Confidence:{' '}
                    <strong className="text-white">
                      {extraction.overallConfidence <= 1 && extraction.overallConfidence > 0
                        ? Math.round(extraction.overallConfidence * 100)
                        : Math.round(extraction.overallConfidence)}
                      %
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRawOcr((v) => !v)}
                    className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{showRawOcr ? 'Hide OCR Text' : 'Inspect Page-1 OCR Text'}</span>
                  </button>
                </div>

                {showRawOcr && (
                  <pre className="p-3 bg-black text-[10px] font-mono text-slate-300 max-h-40 overflow-auto border-t border-white/10 whitespace-pre-wrap">
                    {extraction.rawTextPage1 || '(No selectable or OCR text extracted from Page 1)'}
                  </pre>
                )}
              </div>

              {/* RIGHT SIDE: Editable Form */}
              <div className="lg:col-span-6 space-y-4">
                {extraction.warnings.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 text-xs space-y-1">
                    <div className="font-bold flex items-center gap-1.5 text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Extraction Notices</span>
                    </div>
                    {extraction.warnings.map((w, idx) => (
                      <div key={idx} className="text-[11px]">
                        • {w}
                      </div>
                    ))}
                  </div>
                )}

                {duplicateInfo?.isDuplicate && duplicateInfo.existingRfi && (
                  <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/45 text-amber-100 text-xs space-y-2">
                    <div className="font-bold text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Duplicate RFI Number Detected: {duplicateInfo.existingRfi.rfiNumber}
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-200/90">
                      Already submitted on {duplicateInfo.existingRfi.submissionDate} by{' '}
                      <strong>{duplicateInfo.existingRfi.teamLeadName}</strong> (Status:{' '}
                      {duplicateInfo.existingRfi.status}). Edit the RFI Number above or confirm below if intentional.
                    </p>
                    <label className="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmDuplicate}
                        onChange={(e) => setConfirmDuplicate(e.target.checked)}
                        className="rounded accent-amber-400"
                      />
                      <span>Confirm submitting duplicate RFI number intentionally</span>
                    </label>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-1">
                      <span>RFI / WBS Reference *</span>
                      {isFieldFlagged('rfiNumber') && (
                        <span className="text-[10px] text-amber-300 font-bold">Verify</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={rfiNumber}
                      onChange={(e) => {
                        setRfiNumber(e.target.value);
                        setConfirmDuplicate(false);
                      }}
                      placeholder="e.g. BFHL/NH12/RFI/001"
                      required
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm font-mono text-white border focus:outline-none ${
                        isFieldFlagged('rfiNumber')
                          ? 'border-amber-400/70 focus:border-amber-400'
                          : 'border-white/15 focus:border-[#00E599]'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-1">
                      <span>Submission Date *</span>
                      {isFieldFlagged('submissionDate') && (
                        <span className="text-[10px] text-amber-300 font-bold">Verify</span>
                      )}
                    </label>
                    <input
                      type="date"
                      value={submissionDate}
                      onChange={(e) => setSubmissionDate(e.target.value)}
                      required
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border focus:outline-none ${
                        isFieldFlagged('submissionDate')
                          ? 'border-amber-400/70 focus:border-amber-400'
                          : 'border-white/15 focus:border-[#00E599]'
                      }`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Inspection Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={inspectionDate}
                      onChange={(e) => setInspectionDate(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                    />
                  </div>

                  <div>
                    <label className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-1">
                      <span>Carriageway Side</span>
                      {isFieldFlagged('side') && (
                        <span className="text-[10px] text-amber-300 font-bold">Verify</span>
                      )}
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['LHS', 'RHS', 'BOTH'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSide(side === s ? '' : s)}
                          className={`min-h-[42px] rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            side === s
                              ? 'bg-[#00E599] text-black border-[#00E599]'
                              : 'bg-[#141C2B] text-slate-300 border-white/15 hover:bg-white/5'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-1">
                    <span>Request for Inspection of Works *</span>
                    {isFieldFlagged('requestForInspection') && (
                      <span className="text-[10px] text-amber-300 font-bold">Verify</span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={requestForInspection}
                    onChange={(e) => setRequestForInspection(e.target.value)}
                    placeholder="e.g. Tack Coat / Milling / WMM Laying"
                    required
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border focus:outline-none ${
                      isFieldFlagged('requestForInspection')
                        ? 'border-amber-400/70 focus:border-amber-400'
                        : 'border-white/15 focus:border-[#00E599]'
                    }`}
                  />
                </div>

                <div>
                  <label className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-1">
                    <span>Matched BFHL BOQ Activity</span>
                    {isFieldFlagged('activityId') && (
                      <span className="text-[10px] text-amber-300 font-bold">Select if applicable</span>
                    )}
                  </label>
                  <select
                    value={activityId}
                    onChange={(e) => setActivityId(e.target.value)}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border focus:outline-none ${
                      isFieldFlagged('activityId')
                        ? 'border-amber-400/70 focus:border-amber-400'
                        : 'border-white/15 focus:border-[#00E599]'
                    }`}
                  >
                    <option value="">-- Not Linked / Select BOQ Activity --</option>
                    <optgroup label="Main Activities">
                      {mainActivities.map((a) => (
                        <option key={a._id} value={a._id}>
                          #{a.boqSNo} — {a.shortName} ({a.unit})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Miscellaneous Activities">
                      {miscActivities.map((a) => (
                        <option key={a._id} value={a._id}>
                          #{a.boqSNo} — {a.shortName} ({a.unit})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  {selectedAct && (
                    <p className="mt-1 text-[11px] text-slate-400 leading-snug">
                      BOQ #{selectedAct.boqSNo} ({selectedAct.activityType} • {selectedAct.unit}):{' '}
                      {selectedAct.boqDescription}
                    </p>
                  )}
                </div>

                <div>
                  <label className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-1">
                    <span>Description of Works</span>
                    {isFieldFlagged('descriptionOfWorks') && (
                      <span className="text-[10px] text-amber-300 font-bold">Verify</span>
                    )}
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionOfWorks}
                    onChange={(e) => setDescriptionOfWorks(e.target.value)}
                    placeholder="Detailed work scope or layer specification from RFI Page 1"
                    className="w-full px-3 py-2 rounded-xl bg-[#141C2B] text-sm text-white border border-white/15 focus:outline-none focus:border-[#00E599]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-1">
                      <span>From Chainage</span>
                      {isFieldFlagged('fromChainageM') && (
                        <span className="text-[10px] text-amber-300 font-bold">Verify</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={fromChainageInput}
                      onChange={(e) => setFromChainageInput(e.target.value)}
                      placeholder="e.g. 192+000 or 192000"
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm font-mono text-white border focus:outline-none ${
                        isFieldFlagged('fromChainageM')
                          ? 'border-amber-400/70 focus:border-amber-400'
                          : 'border-white/15 focus:border-[#00E599]'
                      }`}
                    />
                    {parsedFromM !== null && (
                      <span className="text-[10px] font-mono text-cyan-300 mt-0.5 block">
                        Ch. {formatChainagePlus(parsedFromM)} ({parsedFromM.toLocaleString()} m)
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-1">
                      <span>To Chainage</span>
                      {isFieldFlagged('toChainageM') && (
                        <span className="text-[10px] text-amber-300 font-bold">Verify</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={toChainageInput}
                      onChange={(e) => setToChainageInput(e.target.value)}
                      placeholder="e.g. 192+800 or 192800"
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#141C2B] text-sm font-mono text-white border focus:outline-none ${
                        isFieldFlagged('toChainageM')
                          ? 'border-amber-400/70 focus:border-amber-400'
                          : 'border-white/15 focus:border-[#00E599]'
                      }`}
                    />
                    {parsedToM !== null && (
                      <span className="text-[10px] font-mono text-cyan-300 mt-0.5 block">
                        Ch. {formatChainagePlus(parsedToM)} ({parsedToM.toLocaleString()} m)
                      </span>
                    )}
                  </div>
                </div>

                {/* RFI vs Daily Work Entry Side-by-Side Comparison Section */}
                {targetWorkEntry && liveComparison && (
                  <div className="p-3.5 rounded-xl bg-[#08101E] border border-white/15 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white">
                        RFI vs Daily Progress Submission Comparison
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                          COMPARISON_STATUS_META[liveComparison.status].badgeClass
                        }`}
                      >
                        {liveComparison.statusLabel}
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-white/10 text-slate-400 uppercase text-[10px]">
                            <th className="py-1.5 pr-2">Field</th>
                            <th className="py-1.5 px-2">Daily Work Entry</th>
                            <th className="py-1.5 pl-2">Uploaded RFI</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 text-slate-200">
                          <tr>
                            <td className="py-1.5 pr-2 font-semibold text-slate-400">Activity</td>
                            <td className="py-1.5 px-2 font-semibold">
                              #{targetWorkEntry.boqSNo} {targetWorkEntry.activityShortName}
                            </td>
                            <td
                              className={`py-1.5 pl-2 font-semibold ${
                                liveComparison.activityMatched === false
                                  ? 'text-rose-300'
                                  : liveComparison.activityMatched
                                  ? 'text-emerald-300'
                                  : 'text-amber-300'
                              }`}
                            >
                              {selectedAct
                                ? `#${selectedAct.boqSNo} ${selectedAct.shortName}`
                                : 'Not matched / Select'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 pr-2 font-semibold text-slate-400">From Chainage</td>
                            <td className="py-1.5 px-2 font-mono">
                              Ch. {formatChainagePlus(targetWorkEntry.fromChainageM)}
                            </td>
                            <td
                              className={`py-1.5 pl-2 font-mono ${
                                liveComparison.chainageResult === 'OUTSIDE_RFI_RANGE'
                                  ? 'text-rose-300'
                                  : liveComparison.chainageResult === 'PARTIAL_OVERLAP' ||
                                    liveComparison.chainageResult === 'NOT_COMPARABLE'
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                              }`}
                            >
                              {parsedFromM !== null ? `Ch. ${formatChainagePlus(parsedFromM)}` : '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 pr-2 font-semibold text-slate-400">To Chainage</td>
                            <td className="py-1.5 px-2 font-mono">
                              Ch. {formatChainagePlus(targetWorkEntry.toChainageM)}
                            </td>
                            <td
                              className={`py-1.5 pl-2 font-mono ${
                                liveComparison.chainageResult === 'OUTSIDE_RFI_RANGE'
                                  ? 'text-rose-300'
                                  : liveComparison.chainageResult === 'PARTIAL_OVERLAP' ||
                                    liveComparison.chainageResult === 'NOT_COMPARABLE'
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                              }`}
                            >
                              {parsedToM !== null ? `Ch. ${formatChainagePlus(parsedToM)}` : '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 pr-2 font-semibold text-slate-400">Side</td>
                            <td className="py-1.5 px-2 font-mono">{targetWorkEntry.side}</td>
                            <td
                              className={`py-1.5 pl-2 font-mono ${
                                liveComparison.sideResult === 'MISMATCH'
                                  ? 'text-rose-300'
                                  : liveComparison.sideResult === 'NOT_COMPARABLE'
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                              }`}
                            >
                              {side || '—'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {liveComparison.chainageResult === 'COVERED_BY_RFI' && (
                      <div className="text-[11px] text-emerald-300">
                        ✓ Daily entry falls safely within the larger RFI chainage stretch (no exact equality needed).
                      </div>
                    )}

                    {liveComparison.warnings.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 space-y-1.5 text-[11px] text-rose-200">
                        {liveComparison.warnings.map((w, idx) => (
                          <div key={idx}>• {w}</div>
                        ))}
                        <label className="flex items-start gap-2 pt-1 font-semibold text-amber-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={confirmMismatch}
                            onChange={(e) => setConfirmMismatch(e.target.checked)}
                            className="mt-0.5 accent-amber-400"
                          />
                          <span>
                            Confirm mismatch &amp; link RFI anyway (original Daily Work Entry chainages and side will NOT be changed)
                          </span>
                        </label>
                        {confirmMismatch && (
                          <input
                            type="text"
                            value={mismatchConfirmationNote}
                            onChange={(e) => setMismatchConfirmationNote(e.target.value)}
                            placeholder="Optional note explaining mismatch confirmation..."
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#141C2B] border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div className="pt-2 border-t border-white/10 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setStage('UPLOAD');
                        setSelectedFile(null);
                        setExtraction(null);
                        setErrorMsg(null);
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Re-upload Document</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] hover:from-[#00F5A3] hover:to-[#00C583] disabled:opacity-60 text-black font-extrabold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-[#00E599]/25 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving RFI...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Submit RFI</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
