import React from 'react';
import { CheckCircle2, MapPin, ShieldAlert, Clock } from 'lucide-react';

export interface PhotoGpsVerificationData {
  enteredFromChainageM?: number;
  enteredToChainageM?: number;
  matchedChainageM?: number | null;
  matchedChainageText?: string | null;
  workRangeText?: string;
  distanceFromAlignmentM?: number | null;
  alignmentDistanceM?: number | null;
  detectedChainageM?: number | null;
  detectedChainageText?: string | null;
  chainageDifferenceM?: number | null;
  chainageDifferenceDirection?: 'INSIDE_STRETCH' | 'BEFORE_START' | 'AFTER_END' | null;
  stretchDistanceM?: number | null;
  belongsToAssignedAlignment?: boolean | null;
  withinSelectedStretch?: boolean | null;
  verificationResult?:
    | 'VERIFIED'
    | 'REJECTED'
    | 'PENDING_ALIGNMENT'
    | 'OUT_OF_RANGE_TESTING_ONLY';
  verificationNote?: string;
  verifiedAt?: string;
  captureSource?: 'LIVE_CAMERA';
  isTestingBypass?: boolean;
}

export interface PhotoGpsLocationData {
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
}

interface PhotoGpsMetadataBadgeProps {
  gpsLocation?: PhotoGpsLocationData | null;
  gpsVerification?: PhotoGpsVerificationData | null;
  compact?: boolean;
  alignRight?: boolean;
}

function formatChainageFallback(m?: number | null): string {
  if (typeof m !== 'number' || !Number.isFinite(m)) return '—';
  const km = Math.floor(m / 1000);
  const rem = Math.abs(Math.round(m % 1000));
  return `${km}+${String(rem).padStart(3, '0')}`;
}

export const PhotoGpsMetadataBadge: React.FC<PhotoGpsMetadataBadgeProps> = ({
  gpsLocation,
  gpsVerification,
  compact = false,
  alignRight = true,
}) => {
  const hasCoords =
    gpsLocation &&
    typeof gpsLocation.latitude === 'number' &&
    typeof gpsLocation.longitude === 'number';

  const isVerified = gpsVerification?.verificationResult === 'VERIFIED';
  const isOutOfRangeTesting =
    gpsVerification?.verificationResult === 'OUT_OF_RANGE_TESTING_ONLY';
  const isRejected = gpsVerification?.verificationResult === 'REJECTED';
  const isPendingAlignment = gpsVerification?.verificationResult === 'PENDING_ALIGNMENT';

  if (!hasCoords && !gpsVerification) {
    return (
      <div className="mt-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-[10px] text-slate-400">
        <div className="flex items-center gap-1.5">
          <ShieldAlert className="w-3 h-3 text-slate-400 shrink-0" />
          <span>No GPS metadata recorded</span>
        </div>
      </div>
    );
  }

  const matchedText =
    gpsVerification?.detectedChainageText ||
    gpsVerification?.matchedChainageText ||
    formatChainageFallback(gpsVerification?.detectedChainageM ?? gpsVerification?.matchedChainageM);
  const workRangeText =
    gpsVerification?.workRangeText ||
    (gpsVerification?.enteredFromChainageM && gpsVerification?.enteredToChainageM
      ? `${formatChainageFallback(gpsVerification.enteredFromChainageM)} – ${formatChainageFallback(
          gpsVerification.enteredToChainageM
        )}`
      : '—');
  const rawAlignmentDist =
    gpsVerification?.alignmentDistanceM ?? gpsVerification?.distanceFromAlignmentM;
  const distanceLabel =
    typeof rawAlignmentDist === 'number' && Number.isFinite(rawAlignmentDist)
      ? rawAlignmentDist > 0 && rawAlignmentDist < 1
        ? `${rawAlignmentDist.toFixed(1)} m`
        : `${Math.round(rawAlignmentDist)} m`
      : isPendingAlignment
      ? 'Alignment Not Available'
      : 'Unavailable';
  const stretchDiffLabel =
    typeof gpsVerification?.chainageDifferenceM === 'number'
      ? gpsVerification.chainageDifferenceDirection === 'INSIDE_STRETCH'
        ? '0 m (Inside)'
        : `${Math.round(gpsVerification.chainageDifferenceM)} m ${
            gpsVerification.chainageDifferenceDirection === 'BEFORE_START'
              ? 'before start'
              : 'after end'
          }`
      : null;
  const accuracyLabel =
    gpsLocation?.accuracyM !== undefined && gpsLocation?.accuracyM !== null
      ? `±${Math.round(gpsLocation.accuracyM)} m`
      : null;

  const statusLabel = isVerified
    ? 'GPS VERIFIED'
    : isRejected || isOutOfRangeTesting
    ? 'OUTSIDE WORK LOCATION'
    : isPendingAlignment
    ? 'GPS ALIGNMENT NOT AVAILABLE'
    : 'GPS RECORDED';

  return (
    <div className={`mt-1.5 flex ${alignRight ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`w-full rounded-lg border px-2.5 py-2 ${
          compact ? 'text-[10px]' : 'text-[11px]'
        } ${
          isVerified
            ? 'border-emerald-500/30 bg-emerald-950/35 text-slate-200'
            : isOutOfRangeTesting || isRejected
            ? 'border-rose-500/40 bg-rose-950/35 text-slate-200'
            : 'border-amber-500/30 bg-amber-950/30 text-slate-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-white/10">
          <span
            className={`inline-flex items-center gap-1 font-bold ${
              isVerified
                ? 'text-emerald-300'
                : isOutOfRangeTesting || isRejected
                ? 'text-rose-300'
                : 'text-amber-300'
            }`}
          >
            {isVerified ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : isOutOfRangeTesting || isRejected ? (
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            ) : isPendingAlignment ? (
              <Clock className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <MapPin className="w-3.5 h-3.5 shrink-0" />
            )}
            {statusLabel}
          </span>
          {accuracyLabel && (
            <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-slate-900/70 text-slate-300">
              GPS Accuracy: {accuracyLabel}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 leading-tight">
          <div className="flex items-center justify-between gap-1">
            <span className="text-slate-400">Latitude:</span>
            <span className="font-mono font-semibold">
              {hasCoords ? gpsLocation!.latitude.toFixed(6) : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1">
            <span className="text-slate-400">Longitude:</span>
            <span className="font-mono font-semibold">
              {hasCoords ? gpsLocation!.longitude.toFixed(6) : '—'}
            </span>
          </div>

          {gpsVerification && (
            <>
              <div className="flex items-center justify-between gap-1">
                <span className="text-slate-400">Nearest Alignment:</span>
                <span
                  className={`font-mono font-bold ${
                    isVerified ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {matchedText !== '—' ? `Ch. ${matchedText}` : 'Unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-slate-400">Alignment Dist:</span>
                <span className="font-mono font-semibold">{distanceLabel}</span>
              </div>
              <div className="col-span-2 flex items-center justify-between gap-1 pt-0.5">
                <span className="text-slate-400">Selected Chainage:</span>
                <span className="font-mono font-medium">
                  {workRangeText}
                  {stretchDiffLabel ? ` (${stretchDiffLabel})` : ''}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
