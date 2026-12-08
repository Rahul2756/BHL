import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { WorkPhoto } from '../../types/bfhl';
import { AuthenticatedImage } from '../common/AuthenticatedImage';
import { formatChainagePlus } from '../../utils/formatters';
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Loader2,
  MapPin,
  SwitchCamera,
  X,
  FileWarning,
  ShieldAlert,
  Clock,
} from 'lucide-react';

interface PhotoCapturePanelProps {
  stage: 'BEFORE' | 'AFTER';
  entryId: string | null;
  evidenceCategories: string[];
  fromChainageM: number | null;
  toChainageM: number | null;
  alignmentAvailable: boolean;
  maxDistanceM: number;
  maxAccuracyM: number;
  photos: WorkPhoto[];
  onEnsureEntrySaved?: () => Promise<string | null>;
  onPhotosChanged: (resolvedEntryId: string) => void;
}

function requestLiveGps(): Promise<{ latitude: number; longitude: number; accuracyM: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS geolocation is not supported on this device/browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Enable precise location and try again.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('GPS request timed out. Move to an open sky area and retry.'));
        } else {
          reject(new Error('GPS signal unavailable. Please retry outdoors.'));
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

export const PhotoCapturePanel: React.FC<PhotoCapturePanelProps> = ({
  stage,
  entryId,
  evidenceCategories,
  fromChainageM,
  toChainageM,
  alignmentAvailable,
  maxDistanceM,
  maxAccuracyM,
  photos,
  onEnsureEntrySaved,
  onPhotosChanged,
}) => {
  const { apiFetch } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>(
    evidenceCategories.length === 1 ? evidenceCategories[0] : evidenceCategories[0] || 'Work Execution'
  );
  const [otherDesc, setOtherDesc] = useState('');

  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [showUnavailable, setShowUnavailable] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState('');
  const [unavailableNotes, setUnavailableNotes] = useState('');
  const [isSavingReason, setIsSavingReason] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (evidenceCategories.length > 0 && !evidenceCategories.includes(selectedCategory)) {
      setSelectedCategory(evidenceCategories[0]);
    }
  }, [evidenceCategories, selectedCategory]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setIsCameraReady(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = useCallback(
    async (facing: 'environment' | 'user') => {
      stopCamera();
      setErrorMsg(null);
      if (!navigator?.mediaDevices?.getUserMedia) {
        setErrorMsg('Live camera API unavailable. Use HTTPS or localhost in a supported browser.');
        return false;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1600 }, height: { ideal: 1200 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setIsCameraReady(true);
        return true;
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to access live camera. Check browser permissions.');
        return false;
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    if (isCameraOpen && streamRef.current && videoRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [isCameraOpen, isCameraReady]);

  const handleOpenCamera = async () => {
    setErrorMsg(null);
    setStatusNotice(null);
    if (!fromChainageM || !toChainageM || toChainageM <= fromChainageM) {
      setErrorMsg('Enter valid From and To chainages before capturing live photos.');
      return;
    }
    if (selectedCategory === 'Other' && otherDesc.trim().length < 3) {
      setErrorMsg('Please enter at least 3 characters describing "Other" evidence.');
      return;
    }
    setIsCameraOpen(true);
    const ok = await startCamera(facingMode);
    if (!ok) setIsCameraOpen(false);
  };

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      setErrorMsg('Camera feed is still initializing. Wait a moment.');
      return;
    }
    setIsCapturing(true);
    setErrorMsg(null);
    setStatusNotice(null);

    try {
      setPhaseLabel('Capturing live camera photo...');
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to capture frame.');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob: Blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (b) => (b && b.size > 0 ? resolve(b) : reject(new Error('Failed to encode photo.'))),
          'image/jpeg',
          0.9
        );
      });

      setPhaseLabel('Acquiring live device GPS coordinates...');
      const gps = await requestLiveGps();

      setPhaseLabel('Uploading photo & verifying GPS...');
      let targetEntryId = entryId;
      if (!targetEntryId && onEnsureEntrySaved) {
        targetEntryId = await onEnsureEntrySaved();
      }
      if (!targetEntryId) {
        throw new Error('Save the work entry first before attaching live photos.');
      }

      const formData = new FormData();
      formData.append('photoType', stage);
      formData.append('captureSource', 'LIVE_CAMERA');
      formData.append('capturedAt', new Date().toISOString());
      formData.append('latitude', String(gps.latitude));
      formData.append('longitude', String(gps.longitude));
      formData.append('accuracyM', String(gps.accuracyM));
      formData.append('evidenceCategory', selectedCategory);
      if (selectedCategory === 'Other' && otherDesc.trim()) {
        formData.append('evidenceDescription', otherDesc.trim());
      }
      formData.append('photos', blob, `${stage.toLowerCase()}_${Date.now()}.jpg`);

      const res = await apiFetch(`/api/work-entries/${targetEntryId}/photos`, {
        method: 'POST',
        body: formData,
      });

      const uploaded = res?.data?.photos?.[0];
      stopCamera();
      setIsCameraOpen(false);
      if (uploaded?.gpsVerification?.verificationResult === 'VERIFIED') {
        setStatusNotice(
          `Photo saved & GPS verified (${uploaded.gpsVerification.distanceFromAlignmentM} m from Ch. ${uploaded.gpsVerification.matchedChainageText}).`
        );
      } else {
        setStatusNotice(
          `Live photo saved with GPS (${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}, ±${Math.round(gps.accuracyM)}m). Chainage alignment verification is pending BFHL alignment file.`
        );
      }
      onPhotosChanged(targetEntryId);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to capture or upload photo.');
    } finally {
      setIsCapturing(false);
      setPhaseLabel('');
    }
  };

  const handleUnavailableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (unavailableReason.trim().length < 3) {
      setErrorMsg('Enter an official reason (minimum 3 characters).');
      return;
    }
    setIsSavingReason(true);
    try {
      let targetEntryId = entryId;
      if (!targetEntryId && onEnsureEntrySaved) {
        targetEntryId = await onEnsureEntrySaved();
      }
      if (!targetEntryId) {
        throw new Error('Save the work entry first before recording an unavailable reason.');
      }

      await apiFetch(`/api/work-entries/${targetEntryId}/photos/unavailable`, {
        method: 'POST',
        body: JSON.stringify({
          photoType: stage,
          reason: unavailableReason.trim(),
          notes: unavailableNotes.trim(),
        }),
      });
      setShowUnavailable(false);
      setStatusNotice('Photo unavailable reason recorded.');
      onPhotosChanged(targetEntryId);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save unavailable reason.');
    } finally {
      setIsSavingReason(false);
    }
  };

  const stagePhotos = photos.filter((p) => p.photoType === stage);
  const uploadedPhotos = stagePhotos.filter((p) => p.uploadStatus === 'UPLOADED');
  const unavailableRecord = stagePhotos.find((p) => p.uploadStatus === 'NOT_AVAILABLE');

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-emerald-600" />
          <h4 className="text-sm font-bold text-slate-900">
            {stage === 'BEFORE' ? 'Before-Work Live Camera Photo' : 'After-Work Live Camera Photo'}
          </h4>
        </div>
        <span className="text-xs font-mono text-slate-500 flex items-center gap-1">
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          {fromChainageM && toChainageM
            ? `Ch. ${formatChainagePlus(fromChainageM)} – ${formatChainagePlus(toChainageM)}`
            : 'Chainage required'}
        </span>
      </div>

      {/* Policy & GPS Alignment Status Banner */}
      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 space-y-1">
        <div>
          <strong>Live camera capture only:</strong> Gallery uploads are disabled. Captures device GPS,
          timestamp, and accuracy (max ±{maxAccuracyM} m).
        </div>
        {!alignmentAvailable ? (
          <div className="text-amber-800 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              BFHL NH-12 alignment coordinates file is not yet configured; photos record real GPS &amp;
              timestamp as <strong>Pending Alignment</strong> (not falsely marked verified).
            </span>
          </div>
        ) : (
          <div className="text-emerald-700">
            BFHL alignment active: photo must be within {maxDistanceM} m of entered chainage.
          </div>
        )}
      </div>

      {/* Evidence Category */}
      <div className="space-y-1.5">
        <label className="block text-xs font-semibold text-slate-700">Evidence Category *</label>
        <div className="flex flex-wrap gap-1.5">
          {evidenceCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        {selectedCategory === 'Other' && (
          <input
            type="text"
            value={otherDesc}
            onChange={(e) => setOtherDesc(e.target.value)}
            placeholder="Describe evidence photo (min 3 chars)"
            className="mt-2 w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
          />
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleOpenCamera}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-sm cursor-pointer"
        >
          <Camera className="w-4 h-4" />
          <span>Open Live Camera</span>
        </button>

        {uploadedPhotos.length === 0 && (
          <button
            type="button"
            onClick={() => setShowUnavailable((p) => !p)}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileWarning className="w-4 h-4 text-amber-700" />
            <span>{unavailableRecord ? 'Update Unavailable Reason' : 'Photo Unavailable Reason'}</span>
          </button>
        )}
      </div>

      {statusNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{statusNotice}</span>
        </div>
      )}

      {errorMsg && !isCameraOpen && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {unavailableRecord && !showUnavailable && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <strong>Unavailable Reason Recorded:</strong> {unavailableRecord.unavailableReason}
          {unavailableRecord.unavailableNotes && (
            <div className="text-amber-700 mt-0.5">{unavailableRecord.unavailableNotes}</div>
          )}
        </div>
      )}

      {showUnavailable && (
        <form onSubmit={handleUnavailableSubmit} className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
          <label className="block text-xs font-bold text-amber-950">
            Official Reason Photo Could Not Be Captured *
          </label>
          <input
            type="text"
            value={unavailableReason}
            onChange={(e) => setUnavailableReason(e.target.value)}
            placeholder="e.g. Heavy rain / low visibility / safety restriction"
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm"
          />
          <input
            type="text"
            value={unavailableNotes}
            onChange={(e) => setUnavailableNotes(e.target.value)}
            placeholder="Optional supervisor notes"
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-amber-200 bg-white text-sm"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isSavingReason}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
            >
              {isSavingReason ? 'Saving...' : 'Save Reason'}
            </button>
            <button
              type="button"
              onClick={() => setShowUnavailable(false)}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Uploaded Photos Grid */}
      {uploadedPhotos.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {uploadedPhotos.map((photo) => (
            <div key={photo._id} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
              <div className="relative h-40 w-full rounded-lg overflow-hidden bg-slate-200">
                <AuthenticatedImage
                  src={photo.url || ''}
                  alt={photo.evidenceCategory || stage}
                  className="w-full h-full object-cover"
                />
                {photo.evidenceCategory && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[11px] font-semibold">
                    {photo.evidenceCategory}
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-slate-600 space-y-0.5">
                {photo.gpsLocation && (
                  <div>
                    GPS: {photo.gpsLocation.latitude.toFixed(5)}, {photo.gpsLocation.longitude.toFixed(5)}
                    {photo.gpsLocation.accuracyM ? ` (±${Math.round(photo.gpsLocation.accuracyM)}m)` : ''}
                  </div>
                )}
                {photo.capturedAt && (
                  <div>Time: {new Date(photo.capturedAt).toLocaleString()}</div>
                )}
                <div>
                  {photo.gpsVerification?.verificationResult === 'VERIFIED' ? (
                    <span className="text-emerald-700 font-bold">
                      Verified: {photo.gpsVerification.matchedChainageText} (
                      {photo.gpsVerification.distanceFromAlignmentM} m)
                    </span>
                  ) : (
                    <span className="text-amber-700 font-semibold">
                      Status: GPS Captured — Alignment Pending
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Live Camera Modal */}
      {isCameraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-3">
          <div className="w-full max-w-xl bg-slate-900 text-white rounded-2xl overflow-hidden border border-slate-700 shadow-2xl flex flex-col max-h-[92vh]">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-sm font-bold">
                  Live Camera — {stage === 'BEFORE' ? 'Before Work' : 'After Work'}
                </div>
                <div className="text-xs text-emerald-400 font-mono">{selectedCategory}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setIsCameraOpen(false);
                }}
                disabled={isCapturing}
                className="p-2 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative bg-black flex-1 min-h-[260px] flex items-center justify-center">
              <video ref={videoRef} autoPlay playsInline muted className="w-full max-h-[55vh] object-contain" />
              {!isCameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                  <span className="text-xs">Starting camera...</span>
                </div>
              )}
              {isCapturing && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 gap-2 px-4 text-center">
                  <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
                  <span className="text-xs font-semibold">{phaseLabel}</span>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="mx-4 mt-3 p-3 rounded-xl bg-rose-950/80 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="px-4 py-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={async () => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  await startCamera(next);
                }}
                disabled={isCapturing}
                className="px-3 py-2 rounded-xl bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SwitchCamera className="w-4 h-4" />
                <span>Switch ({facingMode === 'environment' ? 'Back' : 'Front'})</span>
              </button>

              <button
                type="button"
                onClick={handleCapture}
                disabled={!isCameraReady || isCapturing}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Capture &amp; Record GPS</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
