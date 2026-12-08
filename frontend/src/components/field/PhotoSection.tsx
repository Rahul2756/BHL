import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { WorkPhoto } from '../../types/bfhl';
import { AuthenticatedImage } from '../common/AuthenticatedImage';
import { PhotoGpsMetadataBadge } from './PhotoGpsMetadataBadge';
import { PhotoLightboxModal } from './PhotoLightboxModal';
import { formatChainagePlus } from '../../utils/formatters';
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Loader2,
  MapPin,
  SwitchCamera,
  X,
  Image as ImageIcon,
  FileWarning,
  ShieldAlert,
} from 'lucide-react';

export interface StageVerificationStatus {
  isSatisfied: boolean;
  hasUploadedPhotos: boolean;
  uploadedCount: number;
  hasUnavailableReason: boolean;
  unavailableReason: string | null;
}

interface PhotoSectionProps {
  stage: 'BEFORE' | 'AFTER';
  entryId: string;
  evidenceCategories: string[];
  workFromChainageM: number | null;
  workToChainageM: number | null;
  alignmentAvailable: boolean;
  maxDistanceM: number;
  maxAccuracyM: number;
  photos: WorkPhoto[];
  verification: StageVerificationStatus;
  onEnsureEntryId?: () => Promise<string | null>;
  onPhotosUpdated: (resolvedEntryId?: string) => void;
}

function getFreshGpsPosition(): Promise<{ latitude: number; longitude: number; accuracyM: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS location is not supported by this device/browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        }),
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location permission denied. Enable precise location access in browser settings and capture again.'
            )
          );
        } else if (geoErr.code === geoErr.TIMEOUT) {
          reject(new Error('GPS location timed out. Move to open sky and try again.'));
        } else {
          reject(new Error('GPS signal unavailable. Please step outdoors and retry.'));
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

export const PhotoSection: React.FC<PhotoSectionProps> = ({
  stage,
  entryId,
  evidenceCategories,
  workFromChainageM,
  workToChainageM,
  alignmentAvailable,
  maxDistanceM,
  maxAccuracyM,
  photos,
  verification,
  onEnsureEntryId,
  onPhotosUpdated,
}) => {
  const { apiFetch } = useAuth();

  const [selectedCategory, setSelectedCategory] = useState<string>(
    evidenceCategories.length === 1 ? evidenceCategories[0] : ''
  );
  const [otherDescription, setOtherDescription] = useState('');

  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturePhaseLabel, setCapturePhaseLabel] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showUnavailableForm, setShowUnavailableForm] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState(verification.unavailableReason || '');
  const [unavailableNotes, setUnavailableNotes] = useState('');
  const [isSubmittingReason, setIsSubmittingReason] = useState(false);

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (evidenceCategories.length === 1) {
      setSelectedCategory(evidenceCategories[0]);
    } else if (selectedCategory && !evidenceCategories.includes(selectedCategory)) {
      setSelectedCategory('');
    }
  }, [evidenceCategories, selectedCategory]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraReady(false);
  }, []);

  useEffect(() => () => stopCameraStream(), [stopCameraStream]);

  const startCameraStream = useCallback(
    async (requestedFacing: 'environment' | 'user') => {
      stopCameraStream();
      setErrorMsg(null);
      setIsCameraReady(false);

      if (!navigator?.mediaDevices?.getUserMedia) {
        setErrorMsg('Live camera API unavailable. Use HTTPS or localhost in a supported browser.');
        return false;
      }

      const candidates: MediaStreamConstraints[] = [
        { video: { facingMode: { ideal: requestedFacing }, width: { ideal: 1600 }, height: { ideal: 1200 } }, audio: false },
        { video: { facingMode: requestedFacing }, audio: false },
        { video: true, audio: false },
      ];

      let stream: MediaStream | null = null;
      let lastErr: any = null;
      for (const c of candidates) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(c);
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!stream) {
        setErrorMsg(lastErr?.message || 'Unable to start live camera. Check permissions.');
        return false;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setIsCameraReady(true);
      return true;
    },
    [stopCameraStream]
  );

  useEffect(() => {
    if (isCameraOpen && streamRef.current && videoRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [isCameraOpen, isCameraReady]);

  const validateBeforeCamera = (): boolean => {
    if (!selectedCategory) {
      setErrorMsg('Please select an Evidence Category before opening the camera.');
      return false;
    }
    if (selectedCategory === 'Other' && otherDescription.trim().length < 3) {
      setErrorMsg('Please enter a short description (minimum 3 characters) for "Other".');
      return false;
    }
    if (!workFromChainageM || !workToChainageM || workToChainageM <= workFromChainageM) {
      setErrorMsg('Enter valid From Chainage and To Chainage values before capturing live photos.');
      return false;
    }
    return true;
  };

  const handleOpenCamera = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!validateBeforeCamera()) return;
    setIsCameraOpen(true);
    const ok = await startCameraStream(facingMode);
    if (!ok) setIsCameraOpen(false);
  };

  const handleCaptureAndVerify = async () => {
    if (!validateBeforeCamera()) return;
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      setErrorMsg('Camera feed is still initializing. Wait a moment and retry.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setIsCapturing(true);

    try {
      setCapturePhaseLabel('Capturing live camera frame...');
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to read camera frame buffer.');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const imageBlob: Blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob && blob.size > 0 ? resolve(blob) : reject(new Error('Failed to encode photo.'))),
          'image/jpeg',
          0.9
        );
      });

      setCapturePhaseLabel('Acquiring live GPS coordinates & timestamp...');
      const coords = await getFreshGpsPosition();

      setCapturePhaseLabel('Saving work entry & uploading live photo...');
      let targetEntryId = entryId;
      if (!targetEntryId && onEnsureEntryId) {
        const ensured = await onEnsureEntryId();
        if (ensured) targetEntryId = ensured;
      }
      if (!targetEntryId) {
        throw new Error('Complete required Morning Planned details before uploading photos.');
      }

      const formData = new FormData();
      formData.append('photoType', stage);
      formData.append('captureSource', 'LIVE_CAMERA');
      formData.append('capturedAt', new Date().toISOString());
      formData.append('latitude', String(coords.latitude));
      formData.append('longitude', String(coords.longitude));
      formData.append('accuracyM', String(coords.accuracyM));
      formData.append('evidenceCategory', selectedCategory);
      if (selectedCategory === 'Other' && otherDescription.trim()) {
        formData.append('evidenceDescription', otherDescription.trim());
      }
      formData.append('photos', imageBlob, `${stage.toLowerCase()}_live_${Date.now()}.jpg`);

      const res = await apiFetch(`/api/work-entries/${targetEntryId}/photos`, {
        method: 'POST',
        body: formData,
      });

      const uploaded = res?.data?.photos?.[0];
      stopCameraStream();
      setIsCameraOpen(false);
      if (uploaded?.gpsVerification?.verificationResult === 'VERIFIED') {
        setSuccessMsg(
          `Location Verified (${uploaded.gpsVerification.distanceFromAlignmentM} m from Ch. ${uploaded.gpsVerification.matchedChainageText}).`
        );
      } else {
        setSuccessMsg(
          `Photo captured with GPS (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}, ±${Math.round(coords.accuracyM)} m). BFHL alignment verification pending.`
        );
      }
      onPhotosUpdated(targetEntryId);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to capture or upload live photo.');
    } finally {
      setIsCapturing(false);
      setCapturePhaseLabel('');
    }
  };

  const handleSubmitUnavailableReason = async () => {
    setErrorMsg(null);
    if (unavailableReason.trim().length < 3) {
      setErrorMsg('Please enter an official reason (at least 3 characters).');
      return;
    }

    setIsSubmittingReason(true);
    try {
      let targetEntryId = entryId;
      if (!targetEntryId && onEnsureEntryId) {
        const ensured = await onEnsureEntryId();
        if (ensured) targetEntryId = ensured;
      }
      if (!targetEntryId) {
        throw new Error('Complete required work entry details before saving unavailable reason.');
      }

      await apiFetch(`/api/work-entries/${targetEntryId}/photos/unavailable`, {
        method: 'POST',
        body: JSON.stringify({
          photoType: stage,
          reason: unavailableReason.trim(),
          notes: unavailableNotes.trim(),
        }),
      });
      setShowUnavailableForm(false);
      setSuccessMsg('Photo unavailable reason recorded.');
      onPhotosUpdated(targetEntryId);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save unavailable reason.');
    } finally {
      setIsSubmittingReason(false);
    }
  };

  const stagePhotos = photos.filter(
    (p) => p.photoType === stage && p.uploadStatus === 'UPLOADED' && p.url
  );
  const workRangeDisplay =
    workFromChainageM && workToChainageM
      ? `${formatChainagePlus(Math.min(workFromChainageM, workToChainageM))} to ${formatChainagePlus(
          Math.max(workFromChainageM, workToChainageM)
        )}`
      : null;

  return (
    <div className="rounded-xl border border-slate-700/70 bg-slate-900/60 p-4 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-emerald-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            {stage === 'BEFORE' ? 'Before Work Live Photos' : 'After Work Live Photos'}
          </h4>
          {verification.hasUploadedPhotos && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <CheckCircle2 className="w-3 h-3" />
              {verification.uploadedCount} Captured
            </span>
          )}
          {!verification.hasUploadedPhotos && verification.hasUnavailableReason && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
              <FileWarning className="w-3 h-3" />
              Reason Recorded
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
          <MapPin className="w-3 h-3 text-cyan-400" />
          <span>
            {workRangeDisplay
              ? `Assigned Chainage: ${workRangeDisplay} (${alignmentAvailable ? `±${maxDistanceM} m GPS check` : `GPS accuracy ≤ ±${maxAccuracyM} m`})`
              : 'Enter From & To Chainage to enable GPS check'}
          </span>
        </div>
      </div>

      {/* Camera-Only Policy Notice */}
      <div className="rounded-lg bg-slate-800/70 border border-slate-700/60 px-3 py-2 text-[11px] text-slate-300">
        Live site camera capture only — gallery/file uploads are disabled. Captures device GPS,
        accuracy, and timestamp.
        {!alignmentAvailable && (
          <span className="text-amber-300 ml-1">
            (BFHL alignment file pending — photos record real GPS as Alignment Pending.)
          </span>
        )}
      </div>

      {/* Evidence Category Selection */}
      <div className="space-y-1.5">
        <label className="block text-[11px] font-semibold text-slate-300">
          Evidence Category <span className="text-rose-400">*</span>
        </label>
        <div className="flex flex-wrap gap-1.5">
          {evidenceCategories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setErrorMsg(null);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {selectedCategory === 'Other' && (
          <input
            type="text"
            value={otherDescription}
            onChange={(e) => setOtherDescription(e.target.value)}
            placeholder="Describe what this site evidence photo shows (min 3 characters)..."
            maxLength={500}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={handleOpenCamera}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer"
        >
          <Camera className="w-4 h-4" />
          <span>Open Camera</span>
        </button>

        {!verification.hasUploadedPhotos && (
          <button
            type="button"
            onClick={() => {
              setShowUnavailableForm((prev) => !prev);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-2 text-xs font-medium text-amber-300 transition-colors cursor-pointer"
          >
            <FileWarning className="w-3.5 h-3.5" />
            <span>{verification.hasUnavailableReason ? 'Update Unavailable Reason' : 'Unable to take photos'}</span>
          </button>
        )}
      </div>

      {successMsg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-2.5 text-xs text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && !isCameraOpen && (
        <div className="rounded-lg border border-rose-500/45 bg-rose-950/40 p-2.5 text-xs text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {verification.hasUnavailableReason && !verification.hasUploadedPhotos && !showUnavailableForm && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 p-2.5 text-xs text-amber-200">
          <div className="font-semibold text-amber-300">Photos Unavailable Reason Saved:</div>
          <div className="mt-0.5 text-[11px]">{verification.unavailableReason}</div>
        </div>
      )}

      {showUnavailableForm && (
        <div
          className="rounded-lg border border-amber-500/35 bg-slate-950/70 p-3 space-y-2"
        >
          <label className="block text-[11px] font-semibold text-amber-300">
            Official Reason Why {stage === 'BEFORE' ? 'Before' : 'After'} Photos Could Not Be Taken *
          </label>
          <input
            type="text"
            value={unavailableReason}
            onChange={(e) => setUnavailableReason(e.target.value)}
            placeholder="e.g. Heavy fog / low visibility / emergency safety restriction"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
          />
          <input
            type="text"
            value={unavailableNotes}
            onChange={(e) => setUnavailableNotes(e.target.value)}
            placeholder="Optional supervisor notes..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
          />
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleSubmitUnavailableReason}
              disabled={isSubmittingReason}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {isSubmittingReason && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Reason</span>
            </button>
            <button
              type="button"
              onClick={() => setShowUnavailableForm(false)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Uploaded Photos Grid */}
      {stagePhotos.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {stagePhotos.map((photo, idx) => (
            <div
              key={photo._id}
              className="rounded-xl border border-slate-700/80 bg-slate-950/75 p-2.5 flex flex-col justify-between"
            >
              <div>
                <div
                  onClick={() => {
                    setLightboxIndex(idx);
                    setLightboxOpen(true);
                  }}
                  className="relative h-40 w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-900 cursor-pointer group"
                >
                  <AuthenticatedImage
                    src={photo.url || ''}
                    alt={photo.evidenceCategory || `${stage} site photo`}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                  {photo.evidenceCategory && (
                    <span className="absolute top-2 left-2 rounded-md bg-slate-950/85 border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      {photo.evidenceCategory}
                    </span>
                  )}
                  {photo.capturedAt && (
                    <span className="absolute bottom-2 right-2 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[9px] text-slate-300 font-mono">
                      {new Date(photo.capturedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </div>
                {photo.evidenceDescription && (
                  <p className="mt-1.5 text-[10px] text-slate-300 italic">
                    Note: {photo.evidenceDescription}
                  </p>
                )}
              </div>

              <PhotoGpsMetadataBadge
                gpsLocation={photo.gpsLocation}
                gpsVerification={photo.gpsVerification}
                compact
                alignRight
              />
            </div>
          ))}
        </div>
      ) : (
        !verification.hasUnavailableReason && (
          <div className="rounded-lg border border-dashed border-slate-700/70 bg-slate-950/40 py-4 px-3 text-center text-[11px] text-slate-400 flex items-center justify-center gap-2">
            <ImageIcon className="w-4 h-4 text-slate-500" />
            <span>No {stage.toLowerCase()} site photos captured yet.</span>
          </div>
        )
      )}

      {/* Live Camera Modal */}
      {isCameraOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/90 backdrop-blur-sm p-3 sm:p-6">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/70">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-emerald-400" />
                <div>
                  <div className="text-xs font-bold text-slate-100">
                    Live Camera — {stage === 'BEFORE' ? 'Before Work' : 'After Work'} ({selectedCategory})
                  </div>
                  <div className="text-[10px] font-mono text-cyan-300">
                    Assigned Stretch: {workRangeDisplay}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isCapturing) {
                    stopCameraStream();
                    setIsCameraOpen(false);
                  }
                }}
                disabled={isCapturing}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative bg-black flex-1 min-h-[260px] max-h-[58vh] flex items-center justify-center overflow-hidden">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-contain" />
              {!isCameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-slate-300 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                  <span className="text-xs">Starting live camera...</span>
                </div>
              )}
              {isCapturing && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/75 text-white gap-2 px-4 text-center">
                  <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
                  <span className="text-xs font-semibold">{capturePhaseLabel}</span>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="mx-4 mt-3 rounded-lg border border-rose-500/50 bg-rose-950/60 p-3 text-xs text-rose-100 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-950/70 border-t border-slate-800">
              <button
                type="button"
                onClick={async () => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  await startCameraStream(next);
                }}
                disabled={isCapturing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
              >
                <SwitchCamera className="w-4 h-4" />
                <span>Switch Camera ({facingMode === 'environment' ? 'Back' : 'Front'})</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopCameraStream();
                    setIsCameraOpen(false);
                  }}
                  disabled={isCapturing}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCaptureAndVerify}
                  disabled={!isCameraReady || isCapturing}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isCapturing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                  <span>Capture &amp; Record GPS</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {lightboxOpen && stagePhotos.length > 0 && (
        <PhotoLightboxModal
          isOpen={lightboxOpen}
          onClose={() => setLightboxOpen(false)}
          photos={stagePhotos}
          initialIndex={lightboxIndex}
          entryId={entryId}
        />
      )}
    </div>
  );
};
