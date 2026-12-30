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
  ShieldAlert,
} from 'lucide-react';

export interface StageVerificationStatus {
  isSatisfied: boolean;
  hasUploadedPhotos: boolean;
  uploadedCount: number;
  hasUnavailableReason: boolean;
  unavailableReason: string | null;
}

interface GpsDiagnosticState {
  uiStatus: string;
  isOk: boolean;
  message: string;
  latitude?: number;
  longitude?: number;
  accuracyM?: number | null;
  matchedChainageText?: string | null;
  nearestHighwayChainageText?: string | null;
  distanceM?: number | null;
  alignmentDistanceM?: number | null;
  detectedChainageText?: string | null;
  chainageDifferenceM?: number | null;
  chainageDifferenceDirection?: 'INSIDE_STRETCH' | 'BEFORE_START' | 'AFTER_END' | null;
  stretchDistanceM?: number | null;
  belongsToAssignedAlignment?: boolean | null;
  withinSelectedStretch?: boolean | null;
  rejectionReason?: string | null;
  workRangeText?: string | null;
}

function formatMetricDistanceM(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Unavailable';
  const rounded = Math.round(value * 10) / 10;
  if (rounded > 0 && rounded < 1) return `${rounded.toFixed(1)} m`;
  return `${Math.round(rounded)} m`;
}

interface PhotoSectionProps {
  stage: 'BEFORE' | 'AFTER';
  entryId: string;
  evidenceCategories: string[];
  workFromChainageM: number | null;
  workToChainageM: number | null;
  alignmentAvailable: boolean;
  alignmentMinChainageM?: number | null;
  alignmentMaxChainageM?: number | null;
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
      const err = new Error('GPS PERMISSION DENIED: Location services are not supported by this browser/device.');
      (err as any).uiStatus = 'GPS PERMISSION DENIED';
      reject(err);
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
          const err = new Error(
            'GPS PERMISSION DENIED: Location access was denied. Enable precise location permission in browser settings and capture again.'
          );
          (err as any).uiStatus = 'GPS PERMISSION DENIED';
          reject(err);
        } else if (geoErr.code === geoErr.TIMEOUT) {
          const err = new Error(
            'GPS ACCURACY TOO LOW: GPS signal timed out. Move outdoors under open sky and try again.'
          );
          (err as any).uiStatus = 'GPS ACCURACY TOO LOW';
          reject(err);
        } else {
          const err = new Error(
            'GPS PERMISSION DENIED: GPS signal unavailable. Enable location services and retry outdoors.'
          );
          (err as any).uiStatus = 'GPS PERMISSION DENIED';
          reject(err);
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
  alignmentMinChainageM = null,
  alignmentMaxChainageM = null,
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
  const [gpsDiagnostic, setGpsDiagnostic] = useState<GpsDiagnosticState | null>(null);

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
        const msg =
          'CAMERA ACCESS DENIED: Live camera API is unavailable. Use HTTPS or localhost in a supported browser.';
        setErrorMsg(msg);
        setGpsDiagnostic({ uiStatus: 'CAMERA ACCESS DENIED', isOk: false, message: msg });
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
        const isDenied =
          lastErr?.name === 'NotAllowedError' ||
          lastErr?.name === 'PermissionDeniedError' ||
          /denied|permission/i.test(lastErr?.message || '');
        const msg = isDenied
          ? 'CAMERA ACCESS DENIED: Live camera permission was denied. Allow camera access in browser/device settings to capture work evidence.'
          : lastErr?.message || 'CAMERA ACCESS DENIED: Unable to access live camera.';
        setErrorMsg(msg);
        setGpsDiagnostic({ uiStatus: 'CAMERA ACCESS DENIED', isOk: false, message: msg });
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
    setGpsDiagnostic(null);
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

      setCapturePhaseLabel('Acquiring live GPS coordinates & accuracy...');
      const coords = await getFreshGpsPosition();

      const fromM = Math.min(workFromChainageM!, workToChainageM!);
      const toM = Math.max(workFromChainageM!, workToChainageM!);

      // Pre-validate strict 150 m accuracy before saving any entry
      if (!Number.isFinite(coords.accuracyM) || coords.accuracyM > maxAccuracyM) {
        const msg = `GPS ACCURACY TOO LOW: Current accuracy (±${Math.round(coords.accuracyM)} m) exceeds maximum allowed ±${maxAccuracyM} m. Move outdoors and recapture.`;
        setGpsDiagnostic({
          uiStatus: 'GPS ACCURACY TOO LOW',
          isOk: false,
          message: msg,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyM: coords.accuracyM,
          workRangeText: workRangeDisplay,
        });
        throw new Error(msg);
      }

      // Pre-validate GPS against CSV alignment before saving or uploading
      setCapturePhaseLabel('Verifying GPS against BFHL alignment CSV...');
      await apiFetch('/api/work-entries/verify-gps', {
        method: 'POST',
        body: JSON.stringify({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyM: coords.accuracyM,
          fromChainageM: fromM,
          toChainageM: toM,
        }),
      });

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
      formData.append('fromChainageM', String(fromM));
      formData.append('toChainageM', String(toM));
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
      const gv = uploaded?.gpsVerification;
      const dist = gv?.alignmentDistanceM ?? gv?.distanceFromAlignmentM;
      const matched = gv?.detectedChainageText || gv?.matchedChainageText;
      const chDiffM = gv?.chainageDifferenceM ?? 0;
      const chDiffDir = gv?.chainageDifferenceDirection || 'INSIDE_STRETCH';
      setGpsDiagnostic({
        uiStatus: 'GPS VERIFIED',
        isOk: true,
        message:
          gv?.verificationNote ||
          `GPS VERIFIED: ${formatMetricDistanceM(dist)} from road alignment at Ch. ${matched || '—'}.`,
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracyM: coords.accuracyM,
        matchedChainageText: matched || null,
        distanceM: dist ?? null,
        alignmentDistanceM: dist ?? null,
        detectedChainageText: matched || null,
        chainageDifferenceM: chDiffM,
        chainageDifferenceDirection: chDiffDir,
        stretchDistanceM: gv?.stretchDistanceM ?? dist ?? null,
        belongsToAssignedAlignment: gv?.belongsToAssignedAlignment ?? true,
        withinSelectedStretch: gv?.withinSelectedStretch ?? true,
        rejectionReason: null,
        workRangeText: gv?.workRangeText || workRangeDisplay,
      });
      setSuccessMsg(
        `GPS VERIFIED: Photo captured (${formatMetricDistanceM(dist)} from road alignment at Ch. ${matched || '—'}).`
      );
      onPhotosUpdated(targetEntryId);
    } catch (err: any) {
      const v = err?.data?.verification;
      if (v) {
        setGpsDiagnostic({
          uiStatus:
            v.uiStatus ||
            (v.status === 'REJECTED_OUTSIDE_RANGE'
              ? 'OUTSIDE WORK LOCATION'
              : v.status === 'ALIGNMENT_UNAVAILABLE'
              ? 'GPS ALIGNMENT NOT AVAILABLE'
              : v.status === 'GPS_UNCERTAIN'
              ? 'GPS ACCURACY TOO LOW'
              : 'OUTSIDE WORK LOCATION'),
          isOk: false,
          message: err?.message || v.message,
          latitude: v.latitude,
          longitude: v.longitude,
          accuracyM: v.accuracyM,
          matchedChainageText: v.matchedChainageText,
          nearestHighwayChainageText: v.nearestHighwayChainageText,
          distanceM: v.alignmentDistanceM ?? v.distanceM,
          alignmentDistanceM: v.alignmentDistanceM ?? v.distanceM,
          detectedChainageText: v.detectedChainageText ?? v.nearestHighwayChainageText ?? v.matchedChainageText,
          chainageDifferenceM: v.chainageDifferenceM ?? null,
          chainageDifferenceDirection: v.chainageDifferenceDirection ?? null,
          stretchDistanceM: v.stretchDistanceM ?? null,
          belongsToAssignedAlignment: v.belongsToAssignedAlignment ?? null,
          withinSelectedStretch: v.withinSelectedStretch ?? null,
          rejectionReason: v.rejectionReason ?? err?.message ?? null,
          workRangeText: v.workRangeText || workRangeDisplay,
        });
      } else if (err?.uiStatus) {
        setGpsDiagnostic({
          uiStatus: err.uiStatus,
          isOk: false,
          message: err.message,
          workRangeText: workRangeDisplay,
        });
      }
      setErrorMsg(err?.message || 'Failed to capture or upload live photo.');
    } finally {
      setIsCapturing(false);
      setCapturePhaseLabel('');
    }
  };

  const stagePhotos = photos.filter(
    (p) =>
      p.photoType === stage &&
      p.uploadStatus === 'UPLOADED' &&
      p.gpsVerification?.verificationResult === 'VERIFIED' &&
      p.url
  );
  const workRangeDisplay =
    workFromChainageM && workToChainageM
      ? `${formatChainagePlus(Math.min(workFromChainageM, workToChainageM))} to ${formatChainagePlus(
          Math.max(workFromChainageM, workToChainageM)
        )}`
      : null;

  const isOutsideCsvAlignment = Boolean(
    workFromChainageM &&
      workToChainageM &&
      workToChainageM > workFromChainageM &&
      (!alignmentAvailable ||
        (typeof alignmentMinChainageM === 'number' &&
          Math.min(workFromChainageM, workToChainageM) < alignmentMinChainageM) ||
        (typeof alignmentMaxChainageM === 'number' &&
          Math.max(workFromChainageM, workToChainageM) > alignmentMaxChainageM))
  );

  const requiredLabel =
    stage === 'BEFORE' ? 'BEFORE WORK PHOTO REQUIRED' : 'AFTER WORK PHOTO REQUIRED';

  return (
    <div className="rounded-xl border border-slate-700/70 bg-slate-900/60 p-4 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-emerald-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            {stage === 'BEFORE' ? 'Before Work Live Photos' : 'After Work Live Photos'}
          </h4>
          {verification.isSatisfied ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <CheckCircle2 className="w-3 h-3" />
              GPS VERIFIED ({stagePhotos.length})
            </span>
          ) : isOutsideCsvAlignment ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/35 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
              <ShieldAlert className="w-3 h-3" />
              GPS ALIGNMENT NOT AVAILABLE
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
              <AlertCircle className="w-3 h-3" />
              {requiredLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
          <MapPin className="w-3 h-3 text-cyan-400" />
          <span>
            {workRangeDisplay
              ? `Selected Chainage: ${workRangeDisplay} (${
                  isOutsideCsvAlignment
                    ? 'GPS ALIGNMENT NOT AVAILABLE'
                    : `Strict ≤${maxDistanceM} m, Accuracy ≤${maxAccuracyM} m`
                })`
              : 'Enter From & To Chainage to enable GPS check'}
          </span>
        </div>
      </div>

      {/* Camera-Only Strict Policy Notice */}
      <div className="rounded-lg bg-slate-800/70 border border-slate-700/60 px-3 py-2 text-[11px] text-slate-300 space-y-1">
        <div>
          Strict Live Camera Only — gallery/file uploads and camera bypasses are disabled. Captures
          device GPS coordinates, accuracy (≤{maxAccuracyM} m), and timestamp, and verifies within{' '}
          {maxDistanceM} m of the selected BFHL CSV road alignment.
        </div>
        {isOutsideCsvAlignment && (
          <div className="text-rose-300 font-semibold">
            GPS ALIGNMENT NOT AVAILABLE: CSV alignment covers{' '}
            {alignmentMinChainageM && alignmentMaxChainageM
              ? `Ch. ${formatChainagePlus(alignmentMinChainageM)} to Ch. ${formatChainagePlus(
                  alignmentMaxChainageM
                )}`
              : 'the configured BFHL survey stretch'}
            . Coordinates are never guessed or extrapolated, and unverified photos cannot be accepted.
          </div>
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

      {/* Action Buttons — Live Camera Only */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={handleOpenCamera}
          className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer"
        >
          <Camera className="w-4 h-4" />
          <span>Open Camera</span>
        </button>
      </div>

      {gpsDiagnostic && !isCameraOpen && (
        <div
          className={`rounded-lg border p-3 text-xs space-y-2 ${
            gpsDiagnostic.isOk
              ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-100'
              : 'border-rose-500/45 bg-rose-950/40 text-rose-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold font-mono text-[11px]">
              {gpsDiagnostic.isOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{gpsDiagnostic.uiStatus}</span>
            </span>
            {gpsDiagnostic.workRangeText && (
              <span className="font-mono text-[10px] text-slate-300">
                Chainage: {gpsDiagnostic.workRangeText}
              </span>
            )}
          </div>
          <p className="text-[11px] leading-relaxed">{gpsDiagnostic.message}</p>
          {(typeof gpsDiagnostic.latitude === 'number' ||
            typeof gpsDiagnostic.alignmentDistanceM === 'number' ||
            typeof gpsDiagnostic.distanceM === 'number') && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1.5 border-t border-white/10 font-mono text-[10px]">
              <div>
                <span className="text-slate-400 block">Captured GPS (Lat, Lon)</span>
                <span>
                  {typeof gpsDiagnostic.latitude === 'number' &&
                  typeof gpsDiagnostic.longitude === 'number'
                    ? `${gpsDiagnostic.latitude.toFixed(6)}, ${gpsDiagnostic.longitude.toFixed(6)}`
                    : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">GPS Accuracy</span>
                <span>
                  {typeof gpsDiagnostic.accuracyM === 'number'
                    ? `±${Math.round(gpsDiagnostic.accuracyM)} m (max ±${maxAccuracyM} m)`
                    : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Nearest Alignment Chainage</span>
                <span>
                  {gpsDiagnostic.detectedChainageText ||
                  gpsDiagnostic.nearestHighwayChainageText ||
                  gpsDiagnostic.matchedChainageText
                    ? `Ch. ${
                        gpsDiagnostic.detectedChainageText ||
                        gpsDiagnostic.nearestHighwayChainageText ||
                        gpsDiagnostic.matchedChainageText
                      }`
                    : 'Unavailable'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Road Alignment Distance</span>
                <span>
                  {formatMetricDistanceM(gpsDiagnostic.alignmentDistanceM ?? gpsDiagnostic.distanceM)}
                  {typeof gpsDiagnostic.alignmentDistanceM === 'number' ? ` (max ${maxDistanceM} m)` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Stretch Difference</span>
                <span>
                  {typeof gpsDiagnostic.chainageDifferenceM === 'number'
                    ? gpsDiagnostic.chainageDifferenceDirection === 'INSIDE_STRETCH'
                      ? '0 m (Inside Stretch)'
                      : `${Math.round(gpsDiagnostic.chainageDifferenceM)} m ${
                          gpsDiagnostic.chainageDifferenceDirection === 'BEFORE_START'
                            ? 'before start'
                            : 'after end'
                        }`
                    : 'Unavailable'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Alignment Membership</span>
                <span>
                  {gpsDiagnostic.belongsToAssignedAlignment === true
                    ? 'On BFHL Alignment'
                    : gpsDiagnostic.belongsToAssignedAlignment === false
                    ? 'Outside Alignment (>100 m)'
                    : 'Unavailable'}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {successMsg && !gpsDiagnostic && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-2.5 text-xs text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && !isCameraOpen && !gpsDiagnostic && (
        <div className="rounded-lg border border-rose-500/45 bg-rose-950/40 p-2.5 text-xs text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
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
        <div className="rounded-lg border border-dashed border-slate-700/70 bg-slate-950/40 py-4 px-3 text-center text-[11px] text-slate-400 flex items-center justify-center gap-2">
          <ImageIcon className="w-4 h-4 text-slate-500" />
          <span>{requiredLabel}: No verified {stage.toLowerCase()} live camera photos captured yet.</span>
        </div>
      )}

      {/* Live Camera Modal */}
      {isCameraOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/90 backdrop-blur-sm p-0 sm:p-6">
          <div className="w-full max-w-2xl rounded-none sm:rounded-2xl border-0 sm:border sm:border-slate-700 bg-slate-900 shadow-2xl overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh]">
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

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2 px-4 py-3 bg-slate-950/70 border-t border-slate-800">
              <button
                type="button"
                onClick={async () => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  await startCameraStream(next);
                }}
                disabled={isCapturing}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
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
                  className="min-h-[42px] rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCaptureAndVerify}
                  disabled={!isCameraReady || isCapturing}
                  className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow-md disabled:opacity-50 cursor-pointer"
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
