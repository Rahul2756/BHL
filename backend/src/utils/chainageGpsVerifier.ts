import fs from 'fs';
import path from 'path';
import { config } from '../config/env';
import { formatChainageKmText } from './quantityCalculator';

export interface AlignmentPoint {
  chainageM: number;
  lat: number;
  lon: number;
}

export interface GpsChainageVerificationInput {
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  fromChainageM: number;
  toChainageM: number;
  maxAllowedDistanceM?: number;
  maxAcceptableAccuracyM?: number;
  alignmentFilePath?: string;
}

export interface GpsChainageVerificationResult {
  isValid: boolean;
  isVerified: boolean;
  status:
    | 'VERIFIED'
    | 'REJECTED_OUTSIDE_RANGE'
    | 'GPS_UNCERTAIN'
    | 'INVALID_INPUT'
    | 'ALIGNMENT_UNAVAILABLE';
  message: string;
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  enteredFromChainageM: number;
  enteredToChainageM: number;
  workRangeText: string;
  matchedChainageM: number | null;
  matchedChainageText: string | null;
  matchedLat: number | null;
  matchedLon: number | null;
  distanceM: number | null;
  configuredMaxDistanceM: number;
  configuredMaxAccuracyM: number;
}

const EARTH_RADIUS_M = 6371000;

export function loadBfhlAlignmentPoints(customFilePath?: string): AlignmentPoint[] | null {
  const filePath = (customFilePath ?? config.bfhlAlignmentFilePath ?? '').trim();
  if (!filePath) {
    return null;
  }

  const resolved = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(process.cwd(), filePath);

  if (!fs.existsSync(resolved)) {
    return null;
  }

  try {
    const raw = fs.readFileSync(resolved, 'utf-8');
    const parsed = JSON.parse(raw);

    // Support { points: [{ chainageM, lat, lon }] } or GeoJSON FeatureCollection with chainageM properties
    if (Array.isArray(parsed?.points)) {
      const pts = parsed.points
        .filter(
          (p: any) =>
            typeof p?.chainageM === 'number' &&
            typeof p?.lat === 'number' &&
            typeof p?.lon === 'number'
        )
        .map((p: any) => ({
          chainageM: Number(p.chainageM),
          lat: Number(p.lat),
          lon: Number(p.lon),
        }))
        .sort((a: AlignmentPoint, b: AlignmentPoint) => a.chainageM - b.chainageM);
      return pts.length > 0 ? pts : null;
    }

    return null;
  } catch {
    return null;
  }
}

export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function getCoordinatesAtChainage(
  chainageM: number,
  points: AlignmentPoint[]
): { lat: number; lon: number } {
  if (chainageM <= points[0].chainageM) {
    return { lat: points[0].lat, lon: points[0].lon };
  }
  const last = points[points.length - 1];
  if (chainageM >= last.chainageM) {
    return { lat: last.lat, lon: last.lon };
  }

  let low = 0;
  let high = points.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (points[mid].chainageM <= chainageM) {
      if (mid === points.length - 1 || points[mid + 1].chainageM > chainageM) {
        const p1 = points[mid];
        const p2 = points[mid + 1];
        const span = p2.chainageM - p1.chainageM || 1;
        const t = (chainageM - p1.chainageM) / span;
        return {
          lat: p1.lat + t * (p2.lat - p1.lat),
          lon: p1.lon + t * (p2.lon - p1.lon),
        };
      }
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return { lat: points[0].lat, lon: points[0].lon };
}

function getAlignmentSlice(
  fromChainageM: number,
  toChainageM: number,
  points: AlignmentPoint[]
): AlignmentPoint[] {
  const startM = Math.min(fromChainageM, toChainageM);
  const endM = Math.max(fromChainageM, toChainageM);

  const startCoord = getCoordinatesAtChainage(startM, points);
  const slice: AlignmentPoint[] = [{ chainageM: startM, lat: startCoord.lat, lon: startCoord.lon }];

  for (const pt of points) {
    if (pt.chainageM > startM && pt.chainageM < endM) {
      slice.push(pt);
    }
  }

  if (endM > startM) {
    const endCoord = getCoordinatesAtChainage(endM, points);
    slice.push({ chainageM: endM, lat: endCoord.lat, lon: endCoord.lon });
  }

  return slice;
}

function closestPointOnSegment(
  lat: number,
  lon: number,
  segA: AlignmentPoint,
  segB: AlignmentPoint
): { distanceM: number; matchedChainageM: number; matchedLat: number; matchedLon: number } {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const latRefRad = toRad((segA.lat + segB.lat) / 2);
  const cosLat = Math.cos(latRefRad);

  const bx = toRad(segB.lon - segA.lon) * cosLat * EARTH_RADIUS_M;
  const by = toRad(segB.lat - segA.lat) * EARTH_RADIUS_M;
  const px = toRad(lon - segA.lon) * cosLat * EARTH_RADIUS_M;
  const py = toRad(lat - segA.lat) * EARTH_RADIUS_M;

  const lenSq = bx * bx + by * by;
  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  }

  const matchedLat = segA.lat + t * (segB.lat - segA.lat);
  const matchedLon = segA.lon + t * (segB.lon - segA.lon);
  const matchedChainageM = segA.chainageM + t * (segB.chainageM - segA.chainageM);
  const distanceM = haversineDistanceM(lat, lon, matchedLat, matchedLon);

  return { distanceM, matchedChainageM, matchedLat, matchedLon };
}

/**
 * Verifies captured GPS coordinates against BFHL alignment data if available.
 * Never falls back to NH-334 alignment data, and never marks photos as VERIFIED
 * when BFHL alignment data is unavailable.
 */
export function verifyGpsAgainstChainageRange(
  input: GpsChainageVerificationInput
): GpsChainageVerificationResult {
  const maxDistM = input.maxAllowedDistanceM ?? config.gpsMaxDistanceM;
  const maxAccM = input.maxAcceptableAccuracyM ?? config.gpsMaxAccuracyM;
  const startM = Math.min(input.fromChainageM, input.toChainageM);
  const endM = Math.max(input.fromChainageM, input.toChainageM);
  const workRangeText = `${formatChainageKmText(startM)} – ${formatChainageKmText(endM)}`;
  const normalizedAccuracy =
    typeof input.accuracyM === 'number' && Number.isFinite(input.accuracyM) && input.accuracyM >= 0
      ? Math.round(input.accuracyM * 10) / 10
      : null;

  if (
    typeof input.latitude !== 'number' ||
    typeof input.longitude !== 'number' ||
    !Number.isFinite(input.latitude) ||
    !Number.isFinite(input.longitude) ||
    input.latitude < -90 ||
    input.latitude > 90 ||
    input.longitude < -180 ||
    input.longitude > 180
  ) {
    return {
      isValid: false,
      isVerified: false,
      status: 'INVALID_INPUT',
      message: 'Valid device GPS latitude and longitude are required.',
      latitude: Number(input.latitude) || 0,
      longitude: Number(input.longitude) || 0,
      accuracyM: normalizedAccuracy,
      enteredFromChainageM: startM,
      enteredToChainageM: endM,
      workRangeText,
      matchedChainageM: null,
      matchedChainageText: null,
      matchedLat: null,
      matchedLon: null,
      distanceM: null,
      configuredMaxDistanceM: maxDistM,
      configuredMaxAccuracyM: maxAccM,
    };
  }

  if (!Number.isFinite(startM) || !Number.isFinite(endM) || startM <= 0 || endM <= 0) {
    return {
      isValid: false,
      isVerified: false,
      status: 'INVALID_INPUT',
      message: 'Work entry chainage range is missing or invalid for GPS verification.',
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyM: normalizedAccuracy,
      enteredFromChainageM: startM,
      enteredToChainageM: endM,
      workRangeText,
      matchedChainageM: null,
      matchedChainageText: null,
      matchedLat: null,
      matchedLon: null,
      distanceM: null,
      configuredMaxDistanceM: maxDistM,
      configuredMaxAccuracyM: maxAccM,
    };
  }

  if (normalizedAccuracy === null || normalizedAccuracy > maxAccM) {
    const accLabel = normalizedAccuracy !== null ? `±${Math.round(normalizedAccuracy)} m` : 'unknown';
    return {
      isValid: false,
      isVerified: false,
      status: 'GPS_UNCERTAIN',
      message: `Uncertain GPS location (${accLabel} accuracy; maximum allowed is ±${maxAccM} m). Move outdoors for a clearer GPS lock and capture again.`,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyM: normalizedAccuracy,
      enteredFromChainageM: startM,
      enteredToChainageM: endM,
      workRangeText,
      matchedChainageM: null,
      matchedChainageText: null,
      matchedLat: null,
      matchedLon: null,
      distanceM: null,
      configuredMaxDistanceM: maxDistM,
      configuredMaxAccuracyM: maxAccM,
    };
  }

  const points = loadBfhlAlignmentPoints(input.alignmentFilePath);
  if (!points || points.length === 0) {
    return {
      isValid: true,
      isVerified: false,
      status: 'ALIGNMENT_UNAVAILABLE',
      message:
        'GPS coordinates and timestamp captured, but chainage verification is pending because the official BFHL alignment file has not been configured yet.',
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyM: normalizedAccuracy,
      enteredFromChainageM: startM,
      enteredToChainageM: endM,
      workRangeText,
      matchedChainageM: null,
      matchedChainageText: null,
      matchedLat: null,
      matchedLon: null,
      distanceM: null,
      configuredMaxDistanceM: maxDistM,
      configuredMaxAccuracyM: maxAccM,
    };
  }

  const slice = getAlignmentSlice(startM, endM, points);
  let best: {
    distanceM: number;
    matchedChainageM: number;
    matchedLat: number;
    matchedLon: number;
  } | null = null;

  if (slice.length === 1) {
    const pt = slice[0];
    best = {
      distanceM: haversineDistanceM(input.latitude, input.longitude, pt.lat, pt.lon),
      matchedChainageM: pt.chainageM,
      matchedLat: pt.lat,
      matchedLon: pt.lon,
    };
  } else {
    for (let i = 0; i < slice.length - 1; i++) {
      const res = closestPointOnSegment(input.latitude, input.longitude, slice[i], slice[i + 1]);
      if (!best || res.distanceM < best.distanceM) {
        best = res;
      }
    }
  }

  if (!best) {
    return {
      isValid: false,
      isVerified: false,
      status: 'ALIGNMENT_UNAVAILABLE',
      message: 'Could not compute alignment distance for entered chainage.',
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyM: normalizedAccuracy,
      enteredFromChainageM: startM,
      enteredToChainageM: endM,
      workRangeText,
      matchedChainageM: null,
      matchedChainageText: null,
      matchedLat: null,
      matchedLon: null,
      distanceM: null,
      configuredMaxDistanceM: maxDistM,
      configuredMaxAccuracyM: maxAccM,
    };
  }

  const distanceM = Math.round(best.distanceM * 10) / 10;
  const matchedChainageM = Math.round(best.matchedChainageM);
  const matchedChainageText = formatChainageKmText(matchedChainageM);
  const isVerified = distanceM <= maxDistM;

  if (!isVerified) {
    return {
      isValid: false,
      isVerified: false,
      status: 'REJECTED_OUTSIDE_RANGE',
      message: `Outside Work Location (${Math.round(distanceM)} m from range ${workRangeText}; nearest road point: ${matchedChainageText}; allowed <= ${maxDistM} m).`,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyM: normalizedAccuracy,
      enteredFromChainageM: startM,
      enteredToChainageM: endM,
      workRangeText,
      matchedChainageM,
      matchedChainageText,
      matchedLat: best.matchedLat,
      matchedLon: best.matchedLon,
      distanceM,
      configuredMaxDistanceM: maxDistM,
      configuredMaxAccuracyM: maxAccM,
    };
  }

  return {
    isValid: true,
    isVerified: true,
    status: 'VERIFIED',
    message: `Location Verified (${Math.round(distanceM)} m from Ch. ${matchedChainageText})`,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyM: normalizedAccuracy,
    enteredFromChainageM: startM,
    enteredToChainageM: endM,
    workRangeText,
    matchedChainageM,
    matchedChainageText,
    matchedLat: best.matchedLat,
    matchedLon: best.matchedLon,
    distanceM,
    configuredMaxDistanceM: maxDistM,
    configuredMaxAccuracyM: maxAccM,
  };
}
