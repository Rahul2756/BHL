import React, { useEffect, useState } from 'react';
import { Download, FileText, Loader2, X, ZoomIn, ZoomOut, AlertCircle } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';

interface IeDocumentPreviewModalProps {
  documentId: string;
  fileName?: string;
  mimeType?: string;
  title?: string;
  onClose: () => void;
}

export const IeDocumentPreviewModal: React.FC<IeDocumentPreviewModalProps> = ({
  documentId,
  fileName,
  mimeType,
  title,
  onClose,
}) => {
  const { apiFetch } = useAuth();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [detectedMime, setDetectedMime] = useState<string>(mimeType || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    const loadDoc = async () => {
      setLoading(true);
      setError(null);
      try {
        const blob = await apiFetch<Blob>(`/api/admin/billing/ie-documents/${documentId}/file`, {
          responseType: 'blob',
        });
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
        if (blob.type) {
          setDetectedMime(blob.type);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load submitted IE document.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadDoc();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [apiFetch, documentId]);

  const handleDownload = async () => {
    try {
      const blob = await apiFetch<Blob>(
        `/api/admin/billing/ie-documents/${documentId}/file?download=1`,
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || `ie-document-${documentId}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const isPdf =
    detectedMime.toLowerCase().includes('pdf') ||
    (fileName || '').toLowerCase().endsWith('.pdf');

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="IE Submission Document Viewer"
    >
      <div className="bg-[#0B1526] border border-white/15 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 bg-[#070E18]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-[#00E599] shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">
                {title || fileName || 'Submitted IE Document Preview'}
              </div>
              {fileName && (
                <div className="text-[11px] font-mono text-slate-400 truncate">
                  {fileName} {detectedMime ? `• ${detectedMime}` : ''}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isPdf && blobUrl && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs flex items-center gap-1"
                  title="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono text-slate-300 px-1">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs flex items-center gap-1"
                  title="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleDownload}
              className="px-3 py-1.5 rounded-lg bg-[#00E599]/15 hover:bg-[#00E599]/25 border border-[#00E599]/40 text-[#00E599] text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Original</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white"
              aria-label="Close document preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 overflow-auto bg-[#060B13] p-4 flex items-center justify-center min-h-[420px]">
          {loading && (
            <div className="flex flex-col items-center gap-2 text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-[#00E599]" />
              <span className="text-xs font-mono">Loading authenticated IE document...</span>
            </div>
          )}

          {error && !loading && (
            <div className="max-w-md rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-center space-y-2">
              <AlertCircle className="w-6 h-6 text-rose-400 mx-auto" />
              <p className="text-sm text-rose-200 font-semibold">{error}</p>
            </div>
          )}

          {!loading && !error && blobUrl && (
            isPdf ? (
              <iframe
                src={blobUrl}
                title={fileName || 'IE Submission PDF Preview'}
                className="w-full h-[74vh] rounded-xl border border-white/10 bg-white"
              />
            ) : (
              <div className="overflow-auto max-h-[75vh] flex items-center justify-center">
                <img
                  src={blobUrl}
                  alt={fileName || 'IE Submission Image Preview'}
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                  className="max-w-full rounded-lg border border-white/10 shadow-xl transition-transform"
                />
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
