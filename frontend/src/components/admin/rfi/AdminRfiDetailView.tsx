import React, { useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { AdminRfiDetailData, BfhlActivity, RfiRecord, WorkPhoto } from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { COMPARISON_STATUS_META } from '../../../utils/rfiComparison';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { PhotoLightboxModal } from '../../field/PhotoLightboxModal';
import { PhotoGpsMetadataBadge } from '../../field/PhotoGpsMetadataBadge';
import { WorkEntryDetailModal } from '../chainageLogsDpr/WorkEntryDetailModal';
import { AdminRfiEditModal } from './AdminRfiEditModal';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  History,
  IndianRupee,
  Layers,
  Loader2,
  MapPin,
  RotateCcw,
  ShieldAlert,
  Trash2,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface AdminRfiDetailViewProps {
  rfiId: string;
  activities: BfhlActivity[];
  initialSection?: 'OVERVIEW' | 'LINKED_WORK';
  onBack: () => void;
  onRfiUpdated?: () => void;
}

export const AdminRfiDetailView: React.FC<AdminRfiDetailViewProps> = ({
  rfiId,
  activities,
  initialSection = 'OVERVIEW',
  onBack,
  onRfiUpdated,
}) => {
  const { apiFetch } = useAuth();
  const [detail, setDetail] = useState<AdminRfiDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Original document / Page-1 preview state
  const [docTab, setDocTab] = useState<'PREVIEW' | 'ORIGINAL'>('PREVIEW');
  const [zoom, setZoom] = useState(1);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);

  // Modals & Inspection
  const [inspectWorkEntryId, setInspectWorkEntryId] = useState<string | null>(null);
  const [editingRfi, setEditingRfi] = useState<RfiRecord | null>(null);
  const [showDeletedHistory, setShowDeletedHistory] = useState(false);

  // Photo lightbox
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxPhotos, setLightboxPhotos] = useState<WorkPhoto[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxEntryId, setLightboxEntryId] = useState<string>('');

  const fetchDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ success: boolean; data: AdminRfiDetailData }>(
        `/api/admin/rfis/${rfiId}`
      );
      setDetail(res.data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load RFI detail.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rfiId]);

  useEffect(() => {
    if (initialSection === 'LINKED_WORK' && !loading && detail) {
      const el = document.getElementById('admin-rfi-linked-entries-section');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [initialSection, loading, detail]);

  useEffect(() => {
    let active = true;
    let pUrl: string | null = null;
    async function loadPreview() {
      try {
        const blob = await apiFetch<Blob>(`/api/rfis/${rfiId}/preview`, {
          responseType: 'blob',
        });
        if (!active) return;
        pUrl = URL.createObjectURL(blob);
        setPreviewUrl(pUrl);
      } catch {
        // leave null
      }
    }
    loadPreview();
    return () => {
      active = false;
      if (pUrl) URL.revokeObjectURL(pUrl);
      setPreviewUrl(null);
    };
  }, [rfiId, apiFetch]);

  useEffect(() => {
    if (docTab !== 'ORIGINAL' || originalUrl) return;
    let active = true;
    let oUrl: string | null = null;
    async function loadOriginal() {
      setLoadingDoc(true);
      try {
        const blob = await apiFetch<Blob>(`/api/rfis/${rfiId}/document`, {
          responseType: 'blob',
        });
        if (!active) return;
        oUrl = URL.createObjectURL(blob);
        setOriginalUrl(oUrl);
      } catch {
        // ignore
      } finally {
        if (active) setLoadingDoc(false);
      }
    }
    loadOriginal();
    return () => {
      active = false;
      if (oUrl) URL.revokeObjectURL(oUrl);
    };
  }, [docTab, originalUrl, rfiId, apiFetch]);

  const handleDownloadOriginal = async () => {
    if (!detail) return;
    try {
      const blob = await apiFetch<Blob>(`/api/rfis/${rfiId}/document`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = detail.rfi.originalDocument.originalFileName || `RFI_${detail.rfi.rfiNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="p-12 rounded-2xl bg-[#060D17] border border-white/10 text-center text-slate-400 flex flex-col items-center gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#00E599]" />
        <span className="text-xs font-mono">Loading complete RFI dossier...</span>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="p-8 rounded-2xl bg-rose-950/30 border border-rose-500/35 text-rose-200 space-y-3">
        <div className="text-sm font-bold">{error || 'RFI record not found.'}</div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to RFI Register</span>
        </button>
      </div>
    );
  }

  const { rfi, linkedEntries, deletedLinkedEntries, workProgressSummary, photos, checklists, gpsSummary, timelineAuditEvents, relatedBillingReferences } =
    detail;
  const rfiWbsRef = rfi.rfiWbsReference || rfi.rfiNumber;
  const origRfiNum = rfi.originalRfiNumber || rfi.rfiNumber;
  const beforePhotos = photos.filter((p) => p.photoType === 'BEFORE');
  const afterPhotos = photos.filter((p) => p.photoType === 'AFTER');
  const extractedSnap = (rfi.ocrMetadata?.extractedFieldsSnapshot || {}) as Record<string, any>;
  const isPdfOriginal = rfi.originalDocument?.mimeType === 'application/pdf';

  const openPhotoLightbox = (list: WorkPhoto[], idx: number) => {
    setLightboxPhotos(list);
    setLightboxIndex(idx);
    setLightboxEntryId(String(list[idx]?.workEntryId || ''));
    setLightboxOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Register</span>
          </button>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#00E599]">
              RFI / WBS Reference Detail Dossier
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-white font-mono truncate">
              {rfiWbsRef}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {rfi.comparisonSummary?.status &&
            rfi.comparisonSummary.status !== 'NOT_APPLICABLE' && (
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                  COMPARISON_STATUS_META[rfi.comparisonSummary.status].badgeClass
                }`}
              >
                {COMPARISON_STATUS_META[rfi.comparisonSummary.status].label}
              </span>
            )}
          <button
            type="button"
            onClick={() => setEditingRfi(rfi)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Metadata</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: RFI OVERVIEW */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
          <FileText className="w-4 h-4 text-[#00E599]" />
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
            1. RFI Overview
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">RFI / WBS Reference</span>
            <span className="font-mono font-extrabold text-[#00E599] text-sm">{rfiWbsRef}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">Original RFI Number</span>
            <span className="font-mono font-bold text-white">{origRfiNum}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">Submission Date</span>
            <span className="font-mono font-bold text-white">{rfi.submissionDate}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">Inspection Date</span>
            <span className="font-mono font-bold text-slate-200">{rfi.inspectionDate || 'Not Specified'}</span>
          </div>

          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10 sm:col-span-2">
            <span className="text-[10px] uppercase text-slate-400 block">Request for Inspection</span>
            <span className="font-semibold text-white">{rfi.requestForInspection}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">BOQ Activity</span>
            <span className="font-semibold text-cyan-300">
              {rfi.activityShortName ? `${rfi.boqSNo ? `#${rfi.boqSNo} ` : ''}${rfi.activityShortName}` : 'Unassigned'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">Current Lifecycle Status</span>
            <span className="font-mono font-bold text-emerald-300">{rfi.status.replace(/_/g, ' ')}</span>
          </div>

          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">Chainage Stretch</span>
            <span className="font-mono font-bold text-cyan-300">
              {rfi.fromChainageM != null && rfi.toChainageM != null
                ? `Ch. ${formatChainagePlus(rfi.fromChainageM)} → ${formatChainagePlus(rfi.toChainageM)}`
                : 'Not Specified'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">Carriageway Side</span>
            <span className="font-mono font-bold text-white">{rfi.side || 'Not Specified'}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">Team Lead Uploader</span>
            <span className="font-semibold text-white inline-flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-400" />
              {rfi.teamLeadName}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] uppercase text-slate-400 block">Upload Timestamp</span>
            <span className="font-mono text-slate-300">
              {new Date(rfi.originalDocument?.uploadedAt || rfi.createdAt).toLocaleString()}
            </span>
          </div>

          {rfi.descriptionOfWorks && (
            <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10 sm:col-span-2 lg:col-span-4">
              <span className="text-[10px] uppercase text-slate-400 block mb-0.5">Description of Works</span>
              <span className="text-slate-200">{rfi.descriptionOfWorks}</span>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: ORIGINAL RFI DOCUMENT & OCR vs CORRECTED VALUES */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              2. Original RFI Document ({rfi.originalDocument?.pageCount || 1}{' '}
              {(rfi.originalDocument?.pageCount || 1) === 1 ? 'Page' : 'Pages'})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDocTab('PREVIEW')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                docTab === 'PREVIEW'
                  ? 'bg-[#00E599]/15 border-[#00E599]/45 text-[#00E599]'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              Page 1 Preview
            </button>
            <button
              type="button"
              onClick={() => setDocTab('ORIGINAL')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                docTab === 'ORIGINAL'
                  ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-200'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              Original Full Document ({rfi.originalDocument?.pageCount || 1}p)
            </button>
            {docTab === 'PREVIEW' && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono px-1">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
                  title="Reset Zoom"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleDownloadOriginal}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#04070E] overflow-auto h-[420px] flex items-center justify-center p-2">
            {docTab === 'PREVIEW' ? (
              previewUrl ? (
                <img
                  src={previewUrl}
                  alt="RFI Page 1 Preview"
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
                  className="max-w-full rounded transition-transform"
                />
              ) : (
                <span className="text-xs text-slate-400">Loading Page 1 preview...</span>
              )
            ) : loadingDoc ? (
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
            ) : originalUrl ? (
              isPdfOriginal ? (
                <iframe
                  title="Original Full RFI PDF"
                  src={originalUrl}
                  className="w-full h-full rounded border-0 bg-white"
                />
              ) : (
                <img src={originalUrl} alt="Original RFI Image" className="max-w-full rounded" />
              )
            ) : (
              <span className="text-xs text-slate-400">Unable to load original document.</span>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#0A1322] p-3.5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-cyan-300">Page-1 OCR vs Confirmed / Corrected</span>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/5 text-slate-300">
                {rfi.ocrMetadata?.extractionMethod} • {Math.round(rfi.ocrMetadata?.overallConfidence || 0)}%
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 uppercase text-[10px]">
                    <th className="py-1.5 pr-2">Field</th>
                    <th className="py-1.5 pr-2">Page-1 OCR</th>
                    <th className="py-1.5">Saved Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {[
                    { label: 'RFI / WBS Ref', ocr: extractedSnap.rfiNumber, cur: rfiWbsRef },
                    { label: 'Submission Date', ocr: extractedSnap.submissionDate, cur: rfi.submissionDate },
                    { label: 'Inspection Date', ocr: extractedSnap.inspectionDate, cur: rfi.inspectionDate || '—' },
                    { label: 'Request', ocr: extractedSnap.requestForInspection, cur: rfi.requestForInspection },
                    {
                      label: 'Chainage',
                      ocr:
                        extractedSnap.fromChainageText || extractedSnap.toChainageText
                          ? `${extractedSnap.fromChainageText || '?'} → ${extractedSnap.toChainageText || '?'}`
                          : '—',
                      cur:
                        rfi.fromChainageText || rfi.toChainageText
                          ? `${rfi.fromChainageText || '?'} → ${rfi.toChainageText || '?'}`
                          : '—',
                    },
                    { label: 'Side', ocr: extractedSnap.side, cur: rfi.side || '—' },
                  ].map((row) => {
                    const ocrVal = String(row.ocr || '—');
                    const curVal = String(row.cur || '—');
                    const changed = ocrVal !== '—' && ocrVal !== curVal;
                    return (
                      <tr key={row.label}>
                        <td className="py-1.5 pr-2 font-semibold text-slate-300">{row.label}</td>
                        <td className="py-1.5 pr-2 font-mono text-slate-400">{ocrVal}</td>
                        <td className={`py-1.5 font-mono ${changed ? 'text-amber-300 font-bold' : 'text-white'}`}>
                          {curVal}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: LINKED DAILY WORK ENTRIES */}
      <section
        id="admin-rfi-linked-entries-section"
        className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#00E599]" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              3. Linked Daily Work Entries ({linkedEntries.length} Active)
            </h3>
          </div>
          {deletedLinkedEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDeletedHistory((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[11px] font-bold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {showDeletedHistory ? 'Hide' : 'View'} Soft-Deleted History ({deletedLinkedEntries.length})
              </span>
            </button>
          )}
        </div>

        {linkedEntries.length === 0 ? (
          <div className="p-6 rounded-xl bg-white/[0.02] border border-white/10 text-center text-xs text-slate-400">
            No active Daily Work Entries are currently linked to this RFI.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-[#0B1424] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 px-3">Work Date</th>
                  <th className="py-2.5 px-3">Activity / BOQ</th>
                  <th className="py-2.5 px-3">Side • Lane</th>
                  <th className="py-2.5 px-3">Chainage</th>
                  <th className="py-2.5 px-3 text-right">Planned</th>
                  <th className="py-2.5 px-3 text-right">Achieved</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-3">Team Lead</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {linkedEntries.map((entry) => (
                  <tr key={entry._id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-3 font-mono font-bold text-white whitespace-nowrap">{entry.workDate}</td>
                    <td className="py-2.5 px-3 font-semibold text-white">
                      #{entry.boqSNo} • {entry.activityShortName}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                      {entry.side} • {entry.lane}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-cyan-300 whitespace-nowrap">
                      {formatChainagePlus(entry.fromChainageM)} → {formatChainagePlus(entry.toChainageM)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-300">
                      {formatQty(entry.plannedQty, entry.unit)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right font-bold text-[#00E599]">
                      {formatQty(entry.actualAchievedQty, entry.unit)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400">{entry.unit}</td>
                    <td className="py-2.5 px-3 text-slate-300">
                      {entry.teamLead?.fullName || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          entry.status === 'COMPLETED'
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                            : entry.status === 'PARTIALLY_COMPLETED'
                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                            : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                        }`}
                      >
                        {entry.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectWorkEntryId(entry._id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Inspect Entry</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {showDeletedHistory && deletedLinkedEntries.length > 0 && (
          <div className="p-3.5 rounded-xl bg-rose-950/20 border border-rose-500/25 space-y-2">
            <div className="text-xs font-bold text-rose-300">
              Archived / Soft-Deleted Linked Work Entries (Excluded from Active Totals)
            </div>
            <div className="space-y-1.5 text-[11px]">
              {deletedLinkedEntries.map((d) => (
                <div key={d._id} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-black/30">
                  <span className="font-mono text-slate-300">
                    {d.workDate} • #{d.boqSNo} {d.activityShortName} • {d.side} ({formatChainagePlus(d.fromChainageM)} → {formatChainagePlus(d.toChainageM)})
                  </span>
                  <span className="font-mono text-rose-300">
                    Achieved (archived): {formatQty(d.actualAchievedQty, d.unit)} {d.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 4: WORK PROGRESS SUMMARY (SEPARATED BY UNIT) & RELATED BILLING */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
          <CheckCircle2 className="w-4 h-4 text-[#00E599]" />
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
            4. Work Progress Summary (Units Never Mixed • Active Entries Only)
          </h3>
        </div>

        {workProgressSummary.length === 0 ? (
          <div className="text-xs text-slate-400">No active linked work entry quantities recorded yet.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {workProgressSummary.map((u) => (
              <div key={u.unit} className="p-4 rounded-xl bg-[#0A1322] border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                    {u.unit} Summary
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {u.activeEntryCount} active {u.activeEntryCount === 1 ? 'entry' : 'entries'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono pt-1">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Planned</span>
                    <span className="font-bold text-slate-200">{formatQty(u.plannedQty, u.unit)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Achieved</span>
                    <span className="font-bold text-[#00E599]">{formatQty(u.actualAchievedQty, u.unit)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Pending</span>
                    <span className="font-bold text-amber-300">{formatQty(u.pendingQty, u.unit)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {relatedBillingReferences.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <IndianRupee className="w-3.5 h-3.5 text-[#00E599]" />
              <span>Related Billing References (Read-Only from Existing Billing Records)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {relatedBillingReferences.map((b) => (
                <div key={b.workEntryId} className="p-3 rounded-xl bg-[#0A1322] border border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-white">
                      {b.workDate} • #{b.boqSNo} {b.activityShortName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Bill: {b.billReferenceNo || 'Unbilled'} • IE: {b.ieStatus}
                      {b.submissionReferenceNo ? ` (${b.submissionReferenceNo})` : ''}
                    </div>
                  </div>
                  <span className="font-mono font-bold text-[#00E599]">
                    ₹{b.calculatedAmountInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 5: BEFORE / AFTER PHOTO EVIDENCE */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
          <Camera className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
            5. Before / After Photo Evidence ({photos.length})
          </h3>
        </div>

        {photos.length === 0 ? (
          <div className="text-xs text-slate-400">No Before / After site photos linked to active work entries yet.</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { label: 'BEFORE WORK PHOTOS', list: beforePhotos },
              { label: 'AFTER WORK PHOTOS', list: afterPhotos },
            ].map((group) => (
              <div key={group.label} className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  {group.label} ({group.list.length})
                </div>
                {group.list.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-white/10 text-xs text-slate-500">
                    None recorded.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {group.list.map((p, idx) => (
                      <div key={p._id} className="p-2.5 rounded-xl bg-[#0A1322] border border-white/10 space-y-2">
                        {p.url ? (
                          <div
                            onClick={() => openPhotoLightbox(group.list, idx)}
                            className="relative h-36 w-full rounded-lg overflow-hidden border border-white/10 bg-black cursor-pointer group"
                          >
                            <AuthenticatedImage
                              src={p.url}
                              alt={`${p.photoType} site evidence`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            {p.capturedAt && (
                              <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-slate-200">
                                {new Date(p.capturedAt).toLocaleString()}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="h-24 rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-[11px] text-amber-200">
                            Unavailable: {p.unavailableReason || 'Reason recorded'}
                          </div>
                        )}
                        {(p as any).workEntryContext && (
                          <div className="text-[10px] font-mono text-cyan-300 truncate">
                            {(p as any).workEntryContext.workDate} • {(p as any).workEntryContext.side} •{' '}
                            {formatChainagePlus((p as any).workEntryContext.fromChainageM)} →{' '}
                            {formatChainagePlus((p as any).workEntryContext.toChainageM)}
                          </div>
                        )}
                        <PhotoGpsMetadataBadge
                          gpsLocation={p.gpsLocation}
                          gpsVerification={p.gpsVerification}
                          compact
                          alignRight={false}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 6: GPS AND CHECKLIST VERIFICATION */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
          <MapPin className="w-4 h-4 text-[#00E599]" />
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
            6. GPS &amp; Quality Checklist Verification
          </h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] text-slate-400 block">Uploaded Photos</span>
            <span className="font-mono font-bold text-white text-base">{gpsSummary.totalPhotos}</span>
          </div>
          <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30">
            <span className="text-[10px] text-emerald-300 block">GPS VERIFIED</span>
            <span className="font-mono font-bold text-[#00E599] text-base">{gpsSummary.verifiedCount}</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30">
            <span className="text-[10px] text-amber-300 block">PENDING ALIGNMENT</span>
            <span className="font-mono font-bold text-amber-300 text-base">{gpsSummary.pendingAlignmentCount}</span>
          </div>
          <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/30">
            <span className="text-[10px] text-rose-300 block">REJECTED / OUT OF RANGE</span>
            <span className="font-mono font-bold text-rose-300 text-base">
              {gpsSummary.rejectedCount + gpsSummary.outOfRangeTestingCount}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#0A1322] border border-white/10">
            <span className="text-[10px] text-slate-400 block">Accuracy Range</span>
            <span className="font-mono font-bold text-cyan-300">
              {gpsSummary.minAccuracyM != null
                ? `±${Math.round(gpsSummary.minAccuracyM)}–${Math.round(gpsSummary.maxAccuracyM ?? gpsSummary.minAccuracyM)} m`
                : 'N/A'}
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
            <ClipboardCheck className="w-4 h-4 text-cyan-400" />
            <span>Quality Inspection Checklists ({checklists.length})</span>
          </div>
          {checklists.length === 0 ? (
            <div className="text-xs text-slate-400">
              No quality inspection checklists attached to linked work entries.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {checklists.map((chk) => (
                <div key={chk._id} className="p-3.5 rounded-xl bg-[#0A1322] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white">{chk.templateName}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {chk.workDate} • {chk.activityShortName}
                        {chk.completedByName ? ` • By ${chk.completedByName}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        chk.isCompleted
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {chk.isCompleted ? 'COMPLETED' : 'INCOMPLETE'}
                    </span>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                    {chk.items.map((it) => (
                      <div key={it.itemKey} className="flex items-center justify-between gap-2 text-[11px] py-0.5 border-b border-white/5 last:border-0">
                        <span className="text-slate-300">{it.label}</span>
                        <span className="font-mono font-bold text-cyan-300 shrink-0">{it.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 7: AUDIT AND SUBMISSION HISTORY */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#060D17] border border-white/10 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
          <History className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
            7. Audit &amp; Submission History ({timelineAuditEvents.length})
          </h3>
        </div>

        <div className="space-y-2">
          {timelineAuditEvents.map((ev) => (
            <div key={ev.id} className="p-3 rounded-xl bg-[#0A1322] border border-white/10 flex flex-wrap items-start justify-between gap-2 text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
                      ev.source === 'RFI'
                        ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                        : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    }`}
                  >
                    {ev.action}
                  </span>
                  <span className="font-semibold text-white">{ev.actorName}</span>
                  <span className="text-[10px] uppercase font-mono text-slate-400">({ev.actorRole})</span>
                </div>
                <div className="text-slate-200">{ev.summary}</div>
                {ev.reason && <div className="text-[11px] text-amber-300/90">Reason: {ev.reason}</div>}
              </div>
              <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400 shrink-0">
                <Clock className="w-3 h-3" />
                <span>{new Date(ev.timestamp).toLocaleString()}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <WorkEntryDetailModal entryId={inspectWorkEntryId} onClose={() => setInspectWorkEntryId(null)} />

      <AdminRfiEditModal
        isOpen={Boolean(editingRfi)}
        rfi={editingRfi}
        activities={activities}
        onClose={() => setEditingRfi(null)}
        onUpdated={() => {
          fetchDetail();
          if (onRfiUpdated) onRfiUpdated();
        }}
      />

      {lightboxOpen && lightboxPhotos.length > 0 && (
        <PhotoLightboxModal
          isOpen={lightboxOpen}
          onClose={() => setLightboxOpen(false)}
          photos={lightboxPhotos}
          initialIndex={lightboxIndex}
          entryId={lightboxEntryId}
        />
      )}
    </div>
  );
};
