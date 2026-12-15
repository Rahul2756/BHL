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

  const minCovM = points[0].chainageM;
  const maxCovM = points[points.length - 1].chainageM;
  if (startM < minCovM || endM > maxCovM) {
    return {
      isValid: true,
      isVerified: false,
      status: 'ALIGNMENT_UNAVAILABLE',
      message: `Work range (${workRangeText}) lies outside available BFHL GPS alignment coverage (${formatChainageKmText(minCovM)} – ${formatChainageKmText(maxCovM)}). Location saved as Pending Alignment.`,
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
