import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { WorkPhoto } from '../../types/bfhl';
import { PhotoGpsMetadataBadge } from './PhotoGpsMetadataBadge';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Loader2,
  Maximize2,
  Minimize2,
} from 'lucide-react';

interface PhotoLightboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  entryId: string;
  photos: WorkPhoto[];
  initialIndex: number;
}

export const PhotoLightboxModal: React.FC<PhotoLightboxModalProps> = ({
  isOpen,
  onClose,
  entryId,
  photos,
  initialIndex,
}) => {
  const { apiFetch } = useAuth();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(initialIndex >= 0 && initialIndex < photos.length ? initialIndex : 0);
      setZoom(1);
      setIsFullscreen(false);
    }
  }, [isOpen, initialIndex, photos.length]);

  const currentPhoto = photos[currentIndex] || null;

  const loadPhotoBlob = useCallback(async () => {
    if (!isOpen || !currentPhoto) return;
    const photoUrl =
      currentPhoto.url ||
      (entryId && currentPhoto.storageKey
        ? `/api/work-entries/${entryId}/photos/file/${encodeURIComponent(currentPhoto.storageKey)}`
        : '');
    if (!photoUrl) return;
    setIsLoading(true);
    setError(null);
    try {
      const blob = await apiFetch<Blob>(photoUrl, { responseType: 'blob' });
      const objectUrl = URL.createObjectURL(blob);
      setBlobUrl(objectUrl);
    } catch (err: any) {
      setError(err?.message || 'Failed to load photo.');
      setBlobUrl(null);
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, currentPhoto, entryId, apiFetch]);

  useEffect(() => {
    loadPhotoBlob();
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [loadPhotoBlob]);

  const handleNext = useCallback(() => {
    if (photos.length <= 1) return;
    setZoom(1);
    setCurrentIndex((prev) => (prev < photos.length - 1 ? prev + 1 : 0));
  }, [photos.length]);

  const handlePrev = useCallback(() => {
    if (photos.length <= 1) return;
    setZoom(1);
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : photos.length - 1));
  }, [photos.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, handleNext, handlePrev]);

  if (!isOpen || !currentPhoto) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className={`relative bg-[#090F1A] border border-white/15 shadow-2xl flex flex-col overflow-hidden ${
          isFullscreen
            ? 'w-screen h-screen rounded-none max-w-none max-h-none'
            : 'w-full max-w-5xl rounded-2xl max-h-[92vh]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#0E1726]/90">
          <div className="flex items-center gap-3 flex-wrap">
            <span
              className={`px-3 py-1 rounded-lg text-xs font-bold uppercase tracking-wider ${
                currentPhoto.photoType === 'BEFORE'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-emerald-500/20 text-[#00E599] border border-emerald-500/40'
              }`}
            >
              {currentPhoto.photoType} WORK STAGE
            </span>
            {currentPhoto.evidenceCategory && (
              <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-cyan-950/80 text-cyan-300 border border-cyan-500/40 font-mono">
                {currentPhoto.evidenceCategory}
                {currentPhoto.evidenceDescription ? `: ${currentPhoto.evidenceDescription}` : ''}
              </span>
            )}
            {photos.length > 1 && (
              <span className="text-xs font-mono text-slate-400">
                Photo {currentIndex + 1} of {photos.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-white/5 border border-white/10 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                disabled={zoom <= 0.5}
                className="p-1.5 rounded hover:bg-white/10 text-slate-300 disabled:opacity-30 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="px-2 py-1 text-xs font-mono text-slate-300 cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                disabled={zoom >= 3}
                className="p-1.5 rounded hover:bg-white/10 text-slate-300 disabled:opacity-30 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Full Screen Viewer'}
                onClick={() => setIsFullscreen((f) => !f)}
                className="p-1.5 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="relative flex-1 bg-black/60 min-h-[340px] max-h-[68vh] flex items-center justify-center overflow-hidden p-4">
          {isLoading && (
            <div className="flex flex-col items-center gap-3 text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin text-[#00E599]" />
              <span className="text-xs font-mono">Loading photo...</span>
            </div>
          )}

          {error && !isLoading && (
            <div className="p-6 text-center bg-slate-900/90 border border-rose-500/30 rounded-xl max-w-md space-y-2">
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <p className="text-xs text-rose-300">{error}</p>
              <button
                type="button"
                onClick={loadPhotoBlob}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-xs text-rose-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Retry
              </button>
            </div>
          )}

          {!isLoading && !error && blobUrl && (
            <div className="w-full h-full flex items-center justify-center overflow-auto">
              <img
                src={blobUrl}
                alt={currentPhoto.originalFileName || 'Work photo'}
                style={{ transform: `scale(${zoom})`, transition: 'transform 0.15s ease-out' }}
                className="max-h-[62vh] max-w-full object-contain rounded-lg"
              />
            </div>
          )}

          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/70 text-white border border-white/20 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/70 text-white border border-white/20 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        <div className="px-6 py-3 border-t border-white/10 bg-[#0B111E] text-xs font-mono text-slate-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="font-semibold text-white">{currentPhoto.originalFileName}</span>
            {currentPhoto.capturedAt && (
              <span className="text-slate-400">
                • {new Date(currentPhoto.capturedAt).toLocaleString()}
              </span>
            )}
          </div>
          {currentPhoto.gpsLocation && (
            <div className="w-full sm:w-80">
              <PhotoGpsMetadataBadge
                gpsLocation={currentPhoto.gpsLocation}
                gpsVerification={currentPhoto.gpsVerification}
                compact
                alignRight={false}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
