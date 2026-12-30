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
  chainageToleranceM?: number;
  alignmentFilePath?: string;
}

export type GpsUiStatus =
  | 'GPS VERIFIED'
  | 'OUTSIDE WORK LOCATION'
  | 'GPS ALIGNMENT NOT AVAILABLE'
  | 'GPS ACCURACY TOO LOW'
  | 'INVALID GPS INPUT';

export type GpsChainageDirection = 'INSIDE_STRETCH' | 'BEFORE_START' | 'AFTER_END';

export type GpsRejectionReasonCode =
  | 'INVALID_INPUT'
  | 'ACCURACY_TOO_LOW'
  | 'ALIGNMENT_UNAVAILABLE'
  | 'OUTSIDE_ALIGNMENT_DISTANCE'
  | 'OUTSIDE_CHAINAGE_STRETCH'
  | 'OUTSIDE_BOTH_ALIGNMENT_AND_STRETCH';

export interface GpsChainageVerificationResult {
  isValid: boolean;
  isVerified: boolean;
  status:
    | 'VERIFIED'
    | 'REJECTED_OUTSIDE_RANGE'
    | 'GPS_UNCERTAIN'
    | 'INVALID_INPUT'
    | 'ALIGNMENT_UNAVAILABLE';
  uiStatus: GpsUiStatus;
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
  /** Perpendicular Haversine distance (m) from the detected point on the assigned road alignment. */
  distanceM: number | null;
  /** A. Perpendicular GPS distance (m) from the actual road alignment. */
  alignmentDistanceM: number | null;
  /** B. Detected chainage (m) based on the nearest valid alignment point. */
  detectedChainageM: number | null;
  detectedChainageText: string | null;
  /** C. Longitudinal chainage difference (m) outside [enteredFromChainageM, enteredToChainageM] (0 when inside). */
  chainageDifferenceM: number | null;
  chainageDifferenceDirection: GpsChainageDirection | null;
  /** Closest geographic distance (m) to the clipped [from, to] stretch polyline. */
  stretchDistanceM: number | null;
  /** D. True when perpendicular GPS distance is within maxAllowedDistanceM of the valid highway alignment. */
  belongsToAssignedAlignment: boolean;
  /** True when detected chainage falls within [from - chainageToleranceM, to + chainageToleranceM]. */
  withinSelectedStretch: boolean;
  nearestHighwayChainageM?: number | null;
  nearestHighwayChainageText?: string | null;
  nearestHighwayDistanceM?: number | null;
  rejectionReasonCode?: GpsRejectionReasonCode | null;
  rejectionReason?: string | null;
  configuredMaxDistanceM: number;
  configuredMaxAccuracyM: number;
  configuredChainageToleranceM: number;
}

const EARTH_RADIUS_M = 6371000;

export const DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH = 'Data/BFHL 191.7 to 202.5.csv';

interface CachedAlignment {
  resolvedPath: string;
  mtimeMs: number;
  points: AlignmentPoint[];
}

const alignmentCache = new Map<string, CachedAlignment>();

export function resolveAlignmentFilePath(rawFilePath: string): string | null {
  const cleaned = rawFilePath.trim();
  if (!cleaned) return null;
  const posixRel = cleaned.replace(/\\/g, '/');

  if (path.isAbsolute(cleaned) && fs.existsSync(cleaned) && fs.statSync(cleaned).isFile()) {
    return cleaned;
  }

  const candidateRoots = [
    process.cwd(),
    path.resolve(process.cwd(), '..'),
    path.resolve(__dirname, '../..'),
    path.resolve(__dirname, '../../..'),
    path.resolve(__dirname, '../../../..'),
  ];

  for (const root of candidateRoots) {
    for (const rel of [cleaned, posixRel]) {
      const candidate = path.resolve(root, rel);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
  }

  return null;
}

function parseCsvAlignmentPoints(raw: string): AlignmentPoint[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headerCols = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const chIdx = headerCols.findIndex((h) => h === 'chainage' || h === 'chainage_km' || h === 'km');
  const latIdx = headerCols.findIndex((h) => h === 'latitude' || h === 'lat');
  const lonIdx = headerCols.findIndex((h) => h === 'longitude' || h === 'lon' || h === 'lng');

  if (chIdx === -1 || latIdx === -1 || lonIdx === -1) {
    return [];
  }

  const byChainage = new Map<number, AlignmentPoint>();
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    if (cols.length <= Math.max(chIdx, latIdx, lonIdx)) continue;

    const chainageKm = Number(cols[chIdx]);
    const lat = Number(cols[latIdx]);
    const lon = Number(cols[lonIdx]);

    if (
      !Number.isFinite(chainageKm) ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      chainageKm < 0 ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      continue;
    }

    const chainageM = Math.round(chainageKm * 1000);
    byChainage.set(chainageM, { chainageM, lat, lon });
  }

  return Array.from(byChainage.values()).sort((a, b) => a.chainageM - b.chainageM);
}

function parseJsonAlignmentPoints(raw: string): AlignmentPoint[] {
  const parsed = JSON.parse(raw);

  // Support { points: [{ chainageM, lat, lon }] }
  if (Array.isArray(parsed?.points)) {
    return parsed.points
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
  }

  // Support GeoJSON FeatureCollection with chainageM / chainageKm property on Point features
  if (parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
    const pts: AlignmentPoint[] = [];
    for (const f of parsed.features) {
      if (
        f?.geometry?.type === 'Point' &&
        Array.isArray(f.geometry.coordinates) &&
        f.geometry.coordinates.length >= 2
      ) {
        const lon = Number(f.geometry.coordinates[0]);
        const lat = Number(f.geometry.coordinates[1]);
        const rawM =
          typeof f?.properties?.chainageM === 'number'
            ? f.properties.chainageM
            : typeof f?.properties?.chainageKm === 'number'
            ? Math.round(f.properties.chainageKm * 1000)
            : NaN;
        if (Number.isFinite(rawM) && Number.isFinite(lat) && Number.isFinite(lon)) {
          pts.push({ chainageM: Math.round(rawM), lat, lon });
        }
      }
    }
    return pts.sort((a, b) => a.chainageM - b.chainageM);
  }

  return [];
}

export function loadBfhlAlignmentPoints(
  customFilePath?: string,
  options?: { allowDefaultCsvInTest?: boolean }
): AlignmentPoint[] | null {
  const envConfigured = (
    process.env.BFHL_ALIGNMENT_FILE_PATH ??
    config.bfhlAlignmentFilePath ??
    ''
  ).trim();
  const explicit = (customFilePath ?? envConfigured).trim();
  const isTestEnv = (process.env.NODE_ENV || config.nodeEnv) === 'test';
  const candidatePath =
    explicit ||
    (!isTestEnv || options?.allowDefaultCsvInTest
      ? DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH
      : '');

  if (!candidatePath) {
    return null;
  }

  const resolved = resolveAlignmentFilePath(candidatePath);
  if (!resolved) {
    return null;
  }

  try {
    const stat = fs.statSync(resolved);
    const cached = alignmentCache.get(resolved);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.points;
    }

    const raw = fs.readFileSync(resolved, 'utf-8');
    const ext = path.extname(resolved).toLowerCase();
    const isCsv =
      ext === '.csv' ||
      (!ext && raw.trimStart().toLowerCase().startsWith('chainage'));

    const pts = isCsv ? parseCsvAlignmentPoints(raw) : parseJsonAlignmentPoints(raw);
    if (pts.length === 0) {
      return null;
    }

    alignmentCache.set(resolved, { resolvedPath: resolved, mtimeMs: stat.mtimeMs, points: pts });
    return pts;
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

/**
 * Returns interpolated WGS84 coordinates for a chainage strictly inside alignment bounds.
 * Never clamps chainages outside coverage to first/last coordinate.
 */
export function getCoordinatesAtChainage(
  chainageM: number,
  points: AlignmentPoint[]
): { lat: number; lon: number } | null {
  if (!points || points.length === 0) return null;
  const first = points[0];
  const last = points[points.length - 1];

  if (chainageM < first.chainageM || chainageM > last.chainageM) {
    return null;
  }
  if (chainageM === first.chainageM) {
    return { lat: first.lat, lon: first.lon };
  }
  if (chainageM === last.chainageM) {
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

  return null;
}

export function getAlignmentSlice(
  fromChainageM: number,
  toChainageM: number,
  points: AlignmentPoint[]
): AlignmentPoint[] {
  if (!points || points.length === 0) return [];
  const startM = Math.min(fromChainageM, toChainageM);
  const endM = Math.max(fromChainageM, toChainageM);
  const minCovM = points[0].chainageM;
  const maxCovM = points[points.length - 1].chainageM;

  // Never clamp sections extending outside covered alignment bounds
  if (startM < minCovM || endM > maxCovM) {
    return [];
  }

  const startCoord = getCoordinatesAtChainage(startM, points);
  if (!startCoord) return [];

  const slice: AlignmentPoint[] = [{ chainageM: startM, lat: startCoord.lat, lon: startCoord.lon }];

  for (const pt of points) {
    if (pt.chainageM > startM && pt.chainageM < endM) {
      slice.push(pt);
    }
  }

  if (endM > startM) {
    const endCoord = getCoordinatesAtChainage(endM, points);
    if (!endCoord) return [];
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

function roundDistanceM(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatNumericDistanceM(value: number): string {
  const rounded = roundDistanceM(value);
  if (rounded > 0 && rounded < 1) {
    return `${rounded.toFixed(1)} m`;
  }
  return `${Math.round(rounded)} m`;
}

function computeChainageDiff(
  chainageM: number,
  startM: number,
  endM: number
): { diffM: number; direction: GpsChainageDirection } {
  if (chainageM < startM) {
    return { diffM: Math.round(startM - chainageM), direction: 'BEFORE_START' };
  }
  if (chainageM > endM) {
    return { diffM: Math.round(chainageM - endM), direction: 'AFTER_END' };
  }
  return { diffM: 0, direction: 'INSIDE_STRETCH' };
}

interface SegmentProjection {
  segmentIndex: number;
  distanceM: number;
  matchedChainageM: number;
  matchedLat: number;
  matchedLon: number;
}

/**
 * Selects the best continuous-highway alignment projection for (lat, lon) relative to [startM, endM].
 * Collects local distance-minima ("valleys") along the ordered alignment polyline so that:
 * 1) A valid match on the continuous road segment within [startM - tol, endM + tol] is preferred
 *    over any geographically nearby but chainage-unrelated loop/section.
 * 2) When outside tolerance, the true perpendicular minimum on the highway is returned rather than
 *    clamping to a tolerance boundary or mixing perpendicular distance with endpoint offset.
 */
function selectContinuousAlignmentProjection(
  lat: number,
  lon: number,
  points: AlignmentPoint[],
  startM: number,
  endM: number,
  maxDistM: number,
  chainageToleranceM: number
): SegmentProjection | null {
  if (points.length === 0) return null;
  if (points.length === 1) {
    const pt = points[0];
    return {
      segmentIndex: 0,
      distanceM: haversineDistanceM(lat, lon, pt.lat, pt.lon),
      matchedChainageM: pt.chainageM,
      matchedLat: pt.lat,
      matchedLon: pt.lon,
    };
  }

  const allSegs: SegmentProjection[] = [];
  let globalBest: SegmentProjection | null = null;

  for (let i = 0; i < points.length - 1; i++) {
    const res = closestPointOnSegment(lat, lon, points[i], points[i + 1]);
    const proj: SegmentProjection = {
      segmentIndex: i,
      distanceM: res.distanceM,
      matchedChainageM: res.matchedChainageM,
      matchedLat: res.matchedLat,
      matchedLon: res.matchedLon,
    };
    allSegs.push(proj);
    if (!globalBest || proj.distanceM < globalBest.distanceM) {
      globalBest = proj;
    }
  }

  if (!globalBest) return null;

  // Identify all local distance-minima along the polyline so separate highway loops/passes are preserved
  const valleys: SegmentProjection[] = [];
  const EPS = 1e-4;
  for (let i = 0; i < allSegs.length; i++) {
    const curr = allSegs[i];
    const prevD = i > 0 ? allSegs[i - 1].distanceM : Number.POSITIVE_INFINITY;
    const nextD = i < allSegs.length - 1 ? allSegs[i + 1].distanceM : Number.POSITIVE_INFINITY;
    if (curr.distanceM <= prevD + EPS && curr.distanceM <= nextD + EPS) {
      const existing = valleys.find(
        (v) => Math.abs(v.matchedChainageM - curr.matchedChainageM) < 250
      );
      if (!existing) {
        valleys.push(curr);
      } else if (curr.distanceM < existing.distanceM) {
        const idx = valleys.indexOf(existing);
        valleys[idx] = curr;
      }
    }
  }

  const candidates = valleys.length > 0 ? valleys : [globalBest];

  // Priority 1: Local valley within permitted road alignment distance AND within selected stretch + chainage tolerance
  const validAssignedMatches = candidates
    .map((v) => ({
      proj: v,
      diff: computeChainageDiff(Math.round(v.matchedChainageM), startM, endM),
    }))
    .filter(
      ({ proj, diff }) => proj.distanceM <= maxDistM && diff.diffM <= chainageToleranceM
    );

  if (validAssignedMatches.length > 0) {
    validAssignedMatches.sort((a, b) => {
      if (a.diff.diffM !== b.diff.diffM) return a.diff.diffM - b.diff.diffM;
      return a.proj.distanceM - b.proj.distanceM;
    });
    return validAssignedMatches[0].proj;
  }

  // Fallback: return nearest valid point on the BFHL road alignment for accurate diagnostics
  return globalBest;
}

/**
 * Verifies captured GPS coordinates against BFHL alignment data if available.
 * Separates perpendicular road-alignment distance, detected alignment chainage,
 * longitudinal chainage difference vs [fromChainageM, toChainageM], and stretch distance.
 * Never falls back to NH-334 alignment data, and never marks photos as VERIFIED
 * when BFHL alignment data is unavailable.
 */
export function verifyGpsAgainstChainageRange(
  input: GpsChainageVerificationInput
): GpsChainageVerificationResult {
  const maxDistM = input.maxAllowedDistanceM ?? config.gpsMaxDistanceM;
  const maxAccM = input.maxAcceptableAccuracyM ?? config.gpsMaxAccuracyM;
  const chainageToleranceM = input.chainageToleranceM ?? maxDistM;
  const startM = Math.min(input.fromChainageM, input.toChainageM);
  const endM = Math.max(input.fromChainageM, input.toChainageM);
  const workRangeText = `${formatChainageKmText(startM)} – ${formatChainageKmText(endM)}`;
  const normalizedAccuracy =
    typeof input.accuracyM === 'number' && Number.isFinite(input.accuracyM) && input.accuracyM >= 0
      ? Math.round(input.accuracyM * 10) / 10
      : null;

  const baseFailure = (
    status: GpsChainageVerificationResult['status'],
    uiStatus: GpsUiStatus,
    message: string,
    rejectionReasonCode: GpsRejectionReasonCode,
    rejectionReason: string
  ): GpsChainageVerificationResult => ({
    isValid: false,
    isVerified: false,
    status,
    uiStatus,
    message,
    latitude: Number.isFinite(input.latitude) ? input.latitude : 0,
    longitude: Number.isFinite(input.longitude) ? input.longitude : 0,
    accuracyM: normalizedAccuracy,
    enteredFromChainageM: startM,
    enteredToChainageM: endM,
    workRangeText,
    matchedChainageM: null,
    matchedChainageText: null,
    matchedLat: null,
    matchedLon: null,
    distanceM: null,
    alignmentDistanceM: null,
    detectedChainageM: null,
    detectedChainageText: null,
    chainageDifferenceM: null,
    chainageDifferenceDirection: null,
    stretchDistanceM: null,
    belongsToAssignedAlignment: false,
    withinSelectedStretch: false,
    nearestHighwayChainageM: null,
    nearestHighwayChainageText: null,
    nearestHighwayDistanceM: null,
    rejectionReasonCode,
    rejectionReason,
    configuredMaxDistanceM: maxDistM,
    configuredMaxAccuracyM: maxAccM,
    configuredChainageToleranceM: chainageToleranceM,
  });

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
    const reason = 'Valid device GPS latitude and longitude are required.';
    return baseFailure('INVALID_INPUT', 'INVALID GPS INPUT', reason, 'INVALID_INPUT', reason);
  }

  if (!Number.isFinite(startM) || !Number.isFinite(endM) || startM <= 0 || endM <= 0) {
    const reason = 'Work entry chainage range is missing or invalid for GPS verification.';
    return baseFailure('INVALID_INPUT', 'INVALID GPS INPUT', reason, 'INVALID_INPUT', reason);
  }

  if (normalizedAccuracy === null || normalizedAccuracy > maxAccM) {
    const accLabel = normalizedAccuracy !== null ? `±${Math.round(normalizedAccuracy)} m` : 'unknown';
    const msg = `GPS ACCURACY TOO LOW: ${accLabel} accuracy exceeds maximum allowed ±${maxAccM} m. Move outdoors for a clearer GPS fix and recapture.`;
    return baseFailure('GPS_UNCERTAIN', 'GPS ACCURACY TOO LOW', msg, 'ACCURACY_TOO_LOW', msg);
  }

  const points = loadBfhlAlignmentPoints(input.alignmentFilePath);
  if (!points || points.length === 0) {
    const msg =
      'GPS ALIGNMENT NOT AVAILABLE: Official BFHL road alignment CSV has not been configured yet.';
    return baseFailure(
      'ALIGNMENT_UNAVAILABLE',
      'GPS ALIGNMENT NOT AVAILABLE',
      msg,
      'ALIGNMENT_UNAVAILABLE',
      msg
    );
  }

  const minCovM = points[0].chainageM;
  const maxCovM = points[points.length - 1].chainageM;
  if (startM < minCovM || endM > maxCovM) {
    const msg = `GPS ALIGNMENT NOT AVAILABLE: Work range (${workRangeText}) lies outside available BFHL CSV alignment coverage (${formatChainageKmText(minCovM)} – ${formatChainageKmText(maxCovM)}). Do not guess or extrapolate alignment.`;
    return baseFailure(
      'ALIGNMENT_UNAVAILABLE',
      'GPS ALIGNMENT NOT AVAILABLE',
      msg,
      'ALIGNMENT_UNAVAILABLE',
      msg
    );
  }

  // 1. Direct geographic distance to the clipped [startM, endM] stretch polyline (informational/stretch check)
  const slice = getAlignmentSlice(startM, endM, points);
  let stretchBest: {
    distanceM: number;
    matchedChainageM: number;
    matchedLat: number;
    matchedLon: number;
  } | null = null;

  if (slice.length === 1) {
    const pt = slice[0];
    stretchBest = {
      distanceM: haversineDistanceM(input.latitude, input.longitude, pt.lat, pt.lon),
      matchedChainageM: pt.chainageM,
      matchedLat: pt.lat,
      matchedLon: pt.lon,
    };
  } else {
    for (let i = 0; i < slice.length - 1; i++) {
      const res = closestPointOnSegment(input.latitude, input.longitude, slice[i], slice[i + 1]);
      if (!stretchBest || res.distanceM < stretchBest.distanceM) {
        stretchBest = res;
      }
    }
  }

  // 2. Continuous highway alignment match: selects nearest valid continuous segment without artificial boundary clipping
  const continuousBest = selectContinuousAlignmentProjection(
    input.latitude,
    input.longitude,
    points,
    startM,
    endM,
    maxDistM,
    chainageToleranceM
  );

  if (!stretchBest || !continuousBest) {
    const msg =
      'GPS ALIGNMENT NOT AVAILABLE: Could not compute alignment distance for entered chainage.';
    return baseFailure(
      'ALIGNMENT_UNAVAILABLE',
      'GPS ALIGNMENT NOT AVAILABLE',
      msg,
      'ALIGNMENT_UNAVAILABLE',
      msg
    );
  }

  // Separate calculations A, B, C, D:
  const alignmentDistanceM = roundDistanceM(continuousBest.distanceM);
  const detectedChainageM = Math.round(continuousBest.matchedChainageM);
  const detectedChainageText = formatChainageKmText(detectedChainageM);
  const { diffM: chainageDifferenceM, direction: chainageDifferenceDirection } =
    computeChainageDiff(detectedChainageM, startM, endM);
  const stretchDistanceM = roundDistanceM(stretchBest.distanceM);

  const belongsToAssignedAlignment = alignmentDistanceM <= maxDistM;
  const withinSelectedStretch = chainageDifferenceM <= chainageToleranceM;
  const isVerified = belongsToAssignedAlignment && withinSelectedStretch;

  const stretchDiffLabel =
    chainageDifferenceDirection === 'INSIDE_STRETCH'
      ? `0 m (inside stretch ${workRangeText})`
      : chainageDifferenceDirection === 'BEFORE_START'
      ? `${chainageDifferenceM} m before start Ch. ${formatChainageKmText(startM)}`
      : `${chainageDifferenceM} m after end Ch. ${formatChainageKmText(endM)}`;

  const alignDistLabel = formatNumericDistanceM(alignmentDistanceM);
  const accLabel = `±${Math.round(normalizedAccuracy)} m`;

  if (!isVerified) {
    let rejectionReasonCode: GpsRejectionReasonCode = 'OUTSIDE_BOTH_ALIGNMENT_AND_STRETCH';
    let rejectionReason = '';

    if (!belongsToAssignedAlignment && !withinSelectedStretch) {
      rejectionReasonCode = 'OUTSIDE_BOTH_ALIGNMENT_AND_STRETCH';
      rejectionReason = `GPS is ${alignDistLabel} from the BFHL road alignment (max ${maxDistM} m) AND detected Ch. ${detectedChainageText} is ${stretchDiffLabel} (max tolerance ±${chainageToleranceM} m).`;
    } else if (!belongsToAssignedAlignment) {
      rejectionReasonCode = 'OUTSIDE_ALIGNMENT_DISTANCE';
      rejectionReason = `Perpendicular GPS distance from the BFHL road alignment is ${alignDistLabel} at Ch. ${detectedChainageText}, exceeding maximum allowed ${maxDistM} m.`;
    } else {
      rejectionReasonCode = 'OUTSIDE_CHAINAGE_STRETCH';
      rejectionReason = `Detected location near Ch. ${detectedChainageText} is ${stretchDiffLabel} — outside selected work stretch ${workRangeText} (max boundary tolerance ±${chainageToleranceM} m; distance from road alignment is ${alignDistLabel}).`;
    }

    const detailMessage = `OUTSIDE WORK LOCATION: ${rejectionReason} Captured GPS: (${input.latitude.toFixed(6)}, ${input.longitude.toFixed(6)}), accuracy ${accLabel}.`;

    return {
      isValid: false,
      isVerified: false,
      status: 'REJECTED_OUTSIDE_RANGE',
      uiStatus: 'OUTSIDE WORK LOCATION',
      message: detailMessage,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyM: normalizedAccuracy,
      enteredFromChainageM: startM,
      enteredToChainageM: endM,
      workRangeText,
      matchedChainageM: detectedChainageM,
      matchedChainageText: detectedChainageText,
      matchedLat: continuousBest.matchedLat,
      matchedLon: continuousBest.matchedLon,
      distanceM: alignmentDistanceM,
      alignmentDistanceM,
      detectedChainageM,
      detectedChainageText,
      chainageDifferenceM,
      chainageDifferenceDirection,
      stretchDistanceM,
      belongsToAssignedAlignment,
      withinSelectedStretch,
      nearestHighwayChainageM: detectedChainageM,
      nearestHighwayChainageText: detectedChainageText,
      nearestHighwayDistanceM: alignmentDistanceM,
      rejectionReasonCode,
      rejectionReason,
      configuredMaxDistanceM: maxDistM,
      configuredMaxAccuracyM: maxAccM,
      configuredChainageToleranceM: chainageToleranceM,
    };
  }

  const verifiedSummary =
    chainageDifferenceDirection === 'INSIDE_STRETCH'
      ? `GPS VERIFIED: ${alignDistLabel} from road alignment at Ch. ${detectedChainageText} (within stretch ${workRangeText}, accuracy ${accLabel}).`
      : `GPS VERIFIED: ${alignDistLabel} from road alignment at Ch. ${detectedChainageText} (${stretchDiffLabel}, within ±${chainageToleranceM} m boundary tolerance, accuracy ${accLabel}).`;

  return {
    isValid: true,
    isVerified: true,
    status: 'VERIFIED',
    uiStatus: 'GPS VERIFIED',
    message: verifiedSummary,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyM: normalizedAccuracy,
    enteredFromChainageM: startM,
    enteredToChainageM: endM,
    workRangeText,
    matchedChainageM: detectedChainageM,
    matchedChainageText: detectedChainageText,
    matchedLat: continuousBest.matchedLat,
    matchedLon: continuousBest.matchedLon,
    distanceM: alignmentDistanceM,
    alignmentDistanceM,
    detectedChainageM,
    detectedChainageText,
    chainageDifferenceM,
    chainageDifferenceDirection,
    stretchDistanceM,
    belongsToAssignedAlignment,
    withinSelectedStretch,
    nearestHighwayChainageM: detectedChainageM,
    nearestHighwayChainageText: detectedChainageText,
    nearestHighwayDistanceM: alignmentDistanceM,
    rejectionReasonCode: null,
    rejectionReason: null,
    configuredMaxDistanceM: maxDistM,
    configuredMaxAccuracyM: maxAccM,
    configuredChainageToleranceM: chainageToleranceM,
  };
}
