import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { RfiRecord } from '../../types/bfhl';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  FileText,
  Loader2,
  AlertCircle,
  Eye,
} from 'lucide-react';

interface RfiDocumentViewerModalProps {
  isOpen: boolean;
  rfi: RfiRecord | null;
  onClose: () => void;
}

export const RfiDocumentViewerModal: React.FC<RfiDocumentViewerModalProps> = ({
  isOpen,
  rfi,
  onClose,
}) => {
  const { apiFetch } = useAuth();
  const [viewMode, setViewMode] = useState<'PREVIEW' | 'ORIGINAL'>('PREVIEW');
  const [zoom, setZoom] = useState(1);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [loadingOriginal, setLoadingOriginal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !rfi) {
      setViewMode('PREVIEW');
      setZoom(1);
      setError(null);
      return;
    }

    let active = true;
    let pUrl: string | null = null;

    async function loadPreview() {
      setLoadingPreview(true);
      setError(null);
      try {
        const blob = await apiFetch<Blob>(`/api/rfis/${rfi!._id}/preview`, {
          responseType: 'blob',
        });
        if (!active) return;
        pUrl = URL.createObjectURL(blob);
        setPreviewUrl(pUrl);
      } catch (e: any) {
        if (active) setError(e?.message || 'Unable to load RFI Page-1 preview.');
      } finally {
        if (active) setLoadingPreview(false);
      }
    }

    loadPreview();

    return () => {
      active = false;
      if (pUrl) URL.revokeObjectURL(pUrl);
      setPreviewUrl(null);
    };
  }, [isOpen, rfi, apiFetch]);

  useEffect(() => {
    if (!isOpen || !rfi || viewMode !== 'ORIGINAL' || originalUrl) return;

    let active = true;
    let oUrl: string | null = null;

    async function loadOriginal() {
      setLoadingOriginal(true);
      setError(null);
      try {
        const blob = await apiFetch<Blob>(`/api/rfis/${rfi!._id}/document`, {
          responseType: 'blob',
        });
        if (!active) return;
        oUrl = URL.createObjectURL(blob);
        setOriginalUrl(oUrl);
      } catch (e: any) {
        if (active) setError(e?.message || 'Unable to load original uploaded document.');
      } finally {
        if (active) setLoadingOriginal(false);
      }
    }

    loadOriginal();

    return () => {
      active = false;
      if (oUrl) URL.revokeObjectURL(oUrl);
    };
  }, [isOpen, rfi, viewMode, originalUrl, apiFetch]);

  // Clean up original URL on close
  useEffect(() => {
    if (!isOpen && originalUrl) {
      URL.revokeObjectURL(originalUrl);
      setOriginalUrl(null);
    }
  }, [isOpen, originalUrl]);

  const handleDownloadOriginal = async () => {
    if (!rfi) return;
    try {
      let url = originalUrl;
      let tempUrl: string | null = null;
      if (!url) {
        const blob = await apiFetch<Blob>(`/api/rfis/${rfi._id}/document`, {
          responseType: 'blob',
        });
        tempUrl = URL.createObjectURL(blob);
        url = tempUrl;
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = rfi.originalDocument.originalFileName || `${rfi.rfiNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (tempUrl) URL.revokeObjectURL(tempUrl);
    } catch (e: any) {
      setError(e?.message || 'Download failed.');
    }
  };

  if (!isOpen || !rfi) return null;

  const isPdf = rfi.originalDocument.mimeType === 'application/pdf';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-sm">
      <div className="relative w-full max-w-5xl h-[100dvh] sm:h-[90vh] bg-[#0A101D] border-0 sm:border sm:border-white/15 rounded-none sm:rounded-2xl shadow-2xl flex flex-col text-white overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#060D17] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2 truncate">
              <FileText className="w-4 h-4 text-[#00E599] shrink-0" />
              <span className="truncate">RFI Document: {rfi.rfiNumber}</span>
            </h3>
            <p className="text-[11px] text-slate-400 font-mono truncate">
              {rfi.originalDocument.originalFileName} • {rfi.originalDocument.pageCount}{' '}
              {rfi.originalDocument.pageCount === 1 ? 'page' : 'pages'} • Extracted Page 1 Only
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-white/5 p-0.5 border border-white/10 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('PREVIEW')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                  viewMode === 'PREVIEW'
                    ? 'bg-[#00E599] text-black'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Page 1 Preview
              </button>
              <button
                type="button"
                onClick={() => setViewMode('ORIGINAL')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  viewMode === 'ORIGINAL'
                    ? 'bg-cyan-400 text-black'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Original ({rfi.originalDocument.pageCount}p)</span>
              </button>
            </div>

            {viewMode === 'PREVIEW' && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
                  title="Reset Zoom"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleDownloadOriginal}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#00E599]" />
              <span className="hidden sm:inline">Download</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close document viewer"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Viewer Surface */}
        <div className="flex-1 overflow-auto bg-black/70 p-3 sm:p-5 flex items-start justify-center">
          {error ? (
            <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400" />
              <span>{error}</span>
            </div>
          ) : viewMode === 'PREVIEW' ? (
            loadingPreview || !previewUrl ? (
              <div className="flex items-center gap-2 text-xs text-slate-400 py-16">
                <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
                <span>Loading Page-1 Preview...</span>
              </div>
            ) : (
              <img
                src={previewUrl}
                alt={`RFI ${rfi.rfiNumber} Page 1`}
                style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: 'none' }}
                className="rounded-lg shadow-2xl border border-white/10"
              />
            )
          ) : loadingOriginal || !originalUrl ? (
            <div className="flex items-center gap-2 text-xs text-slate-400 py-16">
              <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
              <span>Loading Original Document...</span>
            </div>
          ) : isPdf ? (
            <iframe
              src={originalUrl}
              title={`Original PDF ${rfi.rfiNumber}`}
              className="w-full h-full min-h-[70vh] rounded-xl border border-white/10 bg-white"
            />
          ) : (
            <img
              src={originalUrl}
              alt={`Original RFI ${rfi.rfiNumber}`}
              className="max-w-full rounded-lg shadow-2xl border border-white/10"
            />
          )}
        </div>
      </div>
    </div>
  );
};
