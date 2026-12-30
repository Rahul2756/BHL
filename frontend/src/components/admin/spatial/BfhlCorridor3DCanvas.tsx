import React, { useMemo, useRef, useState } from 'react';
import {
  SpatialAlignmentPoint,
  SpatialSelection,
  SpatialWorkEntryItem,
  SpatialWorkInterval,
} from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { MapPin } from 'lucide-react';

interface BfhlCorridor3DCanvasProps {
  mode: '3D' | 'PLAN';
  alignmentPoints: SpatialAlignmentPoint[];
  coverageStartM: number | null;
  coverageEndM: number | null;
  workIntervals: SpatialWorkInterval[];
  entries: SpatialWorkEntryItem[];
  sideFilter: string;
  focusedChainageM: number | null;
  selection: SpatialSelection | null;
  zoomLevel: number;
  yawOffsetDeg: number;
  pitchDeg: number;
  activePlaybackDate?: string | null;
  onYawPitchChange: (yaw: number, pitch: number) => void;
  onShiftFocusChainage: (nextChainageM: number) => void;
  onZoomDelta: (delta: number) => void;
  onSelect: (sel: SpatialSelection) => void;
}

interface LocalPoint {
  chainageM: number;
  x: number; // East metres relative to center
  y: number; // North metres relative to center
}

function interpolatePt(
  chainageM: number,
  pts: SpatialAlignmentPoint[]
): { lat: number; lon: number } | null {
  if (pts.length === 0) return null;
  if (chainageM < pts[0].chainageM || chainageM > pts[pts.length - 1].chainageM) {
    return null;
  }
  if (chainageM === pts[0].chainageM) return { lat: pts[0].lat, lon: pts[0].lon };
  const last = pts[pts.length - 1];
  if (chainageM === last.chainageM) return { lat: last.lat, lon: last.lon };

  let lo = 0;
  let hi = pts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].chainageM <= chainageM) {
      if (mid === pts.length - 1 || pts[mid + 1].chainageM > chainageM) {
        const p1 = pts[mid];
        const p2 = pts[mid + 1];
        const span = p2.chainageM - p1.chainageM || 1;
        const t = (chainageM - p1.chainageM) / span;
        return {
          lat: p1.lat + t * (p2.lat - p1.lat),
          lon: p1.lon + t * (p2.lon - p1.lon),
        };
      }
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return null;
}

function sliceAlignmentM(
  fromM: number,
  toM: number,
  pts: SpatialAlignmentPoint[],
  stepM = 40
): SpatialAlignmentPoint[] {
  if (pts.length === 0) return [];
  const start = Math.max(pts[0].chainageM, Math.min(fromM, toM));
  const end = Math.min(pts[pts.length - 1].chainageM, Math.max(fromM, toM));
  if (end <= start) return [];

  const res: SpatialAlignmentPoint[] = [];
  for (let ch = start; ch < end; ch += stepM) {
    const c = interpolatePt(ch, pts);
    if (c) res.push({ chainageM: ch, lat: c.lat, lon: c.lon });
  }
  const endC = interpolatePt(end, pts);
  if (endC) res.push({ chainageM: end, lat: endC.lat, lon: endC.lon });
  return res;
}

export const BfhlCorridor3DCanvas: React.FC<BfhlCorridor3DCanvasProps> = ({
  mode,
  alignmentPoints,
  coverageStartM,
  coverageEndM,
  workIntervals,
  entries,
  sideFilter,
  focusedChainageM,
  selection,
  zoomLevel,
  yawOffsetDeg,
  pitchDeg,
  activePlaybackDate = null,
  onYawPitchChange,
  onShiftFocusChainage,
  onZoomDelta,
  onSelect,
}) => {
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origYaw: number;
    origPitch: number;
    origFocus: number;
    shiftMode: boolean;
  } | null>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  const covMin = coverageStartM ?? (alignmentPoints[0]?.chainageM || 191700);
  const covMax =
    coverageEndM ?? (alignmentPoints[alignmentPoints.length - 1]?.chainageM || 202500);

  const activeFocusM = useMemo(() => {
    const raw = focusedChainageM ?? covMin;
    return Math.max(covMin, Math.min(covMax, raw));
  }, [focusedChainageM, covMin, covMax]);

  const spanBehind = Math.round(350 / Math.max(0.4, zoomLevel));
  const spanAhead = Math.round(3600 / Math.max(0.4, zoomLevel));
  const windowStartM = Math.max(covMin, activeFocusM - spanBehind);
  const windowEndM = Math.min(covMax, Math.max(windowStartM + 800, activeFocusM + spanAhead));

  const W = 960;
  const H = 480;

  const scene = useMemo(() => {
    if (alignmentPoints.length < 2) return null;
    const centerCoord = interpolatePt(activeFocusM, alignmentPoints) || {
      lat: alignmentPoints[0].lat,
      lon: alignmentPoints[0].lon,
    };
    const mPerDegLat = 111132;
    const mPerDegLon = 111320 * Math.cos((centerCoord.lat * Math.PI) / 180);

    const toLocal = (lat: number, lon: number, ch = 0): LocalPoint => ({
      chainageM: ch,
      x: (lon - centerCoord.lon) * mPerDegLon,
      y: (lat - centerCoord.lat) * mPerDegLat,
    });

    // Determine local road heading so corridor flows diagonally bottom-left -> top-right (as in ref screenshot)
    const aheadCoord =
      interpolatePt(Math.min(covMax, activeFocusM + 400), alignmentPoints) ||
      interpolatePt(Math.max(covMin, activeFocusM - 400), alignmentPoints);
    let baseYawRad = -0.6;
    if (aheadCoord) {
      const aLoc = toLocal(aheadCoord.lat, aheadCoord.lon);
      const roadAngle = Math.atan2(aLoc.y, aLoc.x); // angle of road direction
      // Rotate so road points away along +v with ~34deg rightward angle
      baseYawRad = Math.PI / 2 - roadAngle - 0.56;
    }

    const totalYawRad = baseYawRad + (yawOffsetDeg * Math.PI) / 180;
    const pitchRad = ((mode === 'PLAN' ? 88 : Math.max(14, Math.min(82, pitchDeg))) * Math.PI) / 180;
    const cosYaw = Math.cos(totalYawRad);
    const sinYaw = Math.sin(totalYawRad);
    const cosPitch = Math.cos(pitchRad);
    const sinPitch = Math.sin(pitchRad);

    const camDist = mode === 'PLAN' ? 1400 / Math.max(0.4, zoomLevel) : 650 / Math.max(0.4, zoomLevel);
    const camHeight = mode === 'PLAN' ? 0 : 210 / Math.max(0.4, zoomLevel);
    const scale = mode === 'PLAN' ? 760 : 880;
    const focalShiftV = mode === 'PLAN' ? -300 : -220;

    const project = (eastM: number, northM: number, elevM = 0): { x: number; y: number; z: number } | null => {
      const u = eastM * cosYaw - northM * sinYaw;
      const v = eastM * sinYaw + northM * cosYaw + focalShiftV;

      const relY = elevM - camHeight;
      const camZ = v * cosPitch - relY * sinPitch + camDist;
      if (camZ < 35) return null;

      const camY = v * sinPitch + relY * cosPitch;
      return {
        x: W / 2 + (u / camZ) * scale,
        y: H * 0.54 - (camY / camZ) * scale,
        z: camZ,
      };
    };

    const rawRoadPts = sliceAlignmentM(windowStartM, windowEndM, alignmentPoints, 30);
    const localRoad = rawRoadPts.map((p) => toLocal(p.lat, p.lon, p.chainageM));

    // Helper: build quad ribbon along a sub-slice of local points at offsets [innerOffsetM, outerOffsetM]
    const buildRibbonPath = (pts: LocalPoint[], offsetA: number, offsetB: number): string => {
      if (pts.length < 2) return '';
      const edgeA: Array<{ x: number; y: number }> = [];
      const edgeB: Array<{ x: number; y: number }> = [];

      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = dy / len; // Right perpendicular
        const ny = -dx / len;

        const pA = project(pts[i].x + nx * offsetA, pts[i].y + ny * offsetA, 0);
        const pB = project(pts[i].x + nx * offsetB, pts[i].y + ny * offsetB, 0);
        if (pA && pB) {
          edgeA.push({ x: pA.x, y: pA.y });
          edgeB.push({ x: pB.x, y: pB.y });
        }
      }

      if (edgeA.length < 2) return '';
      const fwd = edgeA.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
      const rev = [...edgeB]
        .reverse()
        .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      return `${fwd} ${rev} Z`;
    };

    const buildCenterLinePath = (pts: LocalPoint[], offset = 0): string => {
      const projected: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = dy / len;
        const ny = -dx / len;
        const p = project(pts[i].x + nx * offset, pts[i].y + ny * offset, 0);
        if (p) projected.push({ x: p.x, y: p.y });
      }
      if (projected.length < 2) return '';
      return projected
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
    };

    // Perspective floor grid lines centered around camera focus
    const gridLines: string[] = [];
    const gridExtent = 3200;
    const gridStep = 180;
    for (let g = -gridExtent; g <= gridExtent; g += gridStep) {
      const linePtsX: string[] = [];
      const linePtsY: string[] = [];
      for (let k = -gridExtent; k <= gridExtent; k += 160) {
        const px = project(k, g, 0);
        if (px) linePtsX.push(`${linePtsX.length === 0 ? 'M' : 'L'} ${px.x.toFixed(1)} ${px.y.toFixed(1)}`);
        const py = project(g, k, 0);
        if (py) linePtsY.push(`${linePtsY.length === 0 ? 'M' : 'L'} ${py.x.toFixed(1)} ${py.y.toFixed(1)}`);
      }
      if (linePtsX.length >= 2) gridLines.push(linePtsX.join(' '));
      if (linePtsY.length >= 2) gridLines.push(linePtsY.join(' '));
    }

    // Highway corridor base ribbons (visually proportional schematic bed)
    const roadBasePath = buildRibbonPath(localRoad, -26, 26);
    const roadShoulderL = buildRibbonPath(localRoad, -32, -26);
    const roadShoulderR = buildRibbonPath(localRoad, 26, 32);
    const lhsLaneBase = buildRibbonPath(localRoad, -23, -3);
    const rhsLaneBase = buildRibbonPath(localRoad, 3, 23);
    const medianLineL = buildCenterLinePath(localRoad, -1);
    const medianLineR = buildCenterLinePath(localRoad, 1);

    // 50 Official BOQ Intervals inside visible CSV window
    const intervalRibbons = workIntervals
      .filter((iv) => {
        if (sideFilter !== 'ALL' && iv.side !== sideFilter) return false;
        if (!iv.withinAlignmentCoverage) return false;
        return iv.toChainageM > windowStartM && iv.fromChainageM < windowEndM;
      })
      .map((iv) => {
        const sub = sliceAlignmentM(
          Math.max(windowStartM, iv.fromChainageM),
          Math.min(windowEndM, iv.toChainageM),
          alignmentPoints,
          25
        ).map((p) => toLocal(p.lat, p.lon, p.chainageM));
        const d =
          iv.side === 'LHS' ? buildRibbonPath(sub, -22, -4) : buildRibbonPath(sub, 4, 22);
        const overlappingEntries = entries.filter(
          (e) =>
            e.isLinearApplicable &&
            e.side === iv.side &&
            e.fromChainageM < iv.toChainageM &&
            e.toChainageM > iv.fromChainageM
        );
        return { iv, d, overlappingEntries };
      })
      .filter((x) => Boolean(x.d));

    // Actual Linear Work Entries inside visible CSV window
    const entryRibbons = entries
      .filter((e) => {
        if (!e.isLinearApplicable || !e.withinAlignmentCoverage) return false;
        return e.toChainageM > windowStartM && e.fromChainageM < windowEndM;
      })
      .map((entry) => {
        const sub = sliceAlignmentM(
          Math.max(windowStartM, entry.fromChainageM),
          Math.min(windowEndM, entry.toChainageM),
          alignmentPoints,
          20
        ).map((p) => toLocal(p.lat, p.lon, p.chainageM));
        const d =
          entry.side === 'LHS'
            ? buildRibbonPath(sub, -21, -5)
            : buildRibbonPath(sub, 5, 21);
        return { entry, d };
      })
      .filter((x) => Boolean(x.d));

    // 500m Chainage Floating Callout Flags
    const firstTick = Math.ceil(windowStartM / 500) * 500;
    const chainagePins: Array<{
      chainageM: number;
      x: number;
      y: number;
      z: number;
      label: string;
    }> = [];
    for (let ch = firstTick; ch <= windowEndM; ch += 500) {
      const c = interpolatePt(ch, alignmentPoints);
      if (!c) continue;
      const loc = toLocal(c.lat, c.lon, ch);
      const proj = project(loc.x, loc.y, 0);
      if (!proj || proj.x < 55 || proj.x > W - 55 || proj.y < 85 || proj.y > H - 95) continue;
      chainagePins.push({
        chainageM: ch,
        x: proj.x,
        y: proj.y,
        z: proj.z,
        label: `Ch. ${formatChainagePlus(ch)}`,
      });
    }

    // Real GPS Marker Pins (projected strictly at real captured lat/lon)
    const gpsPins = entries
      .filter((e) => e.realGpsMarker !== null)
      .map((entry) => {
        const m = entry.realGpsMarker!;
        const loc = toLocal(m.latitude, m.longitude);
        const proj = project(loc.x, loc.y, 6);
        if (!proj || proj.x < 10 || proj.x > W - 10 || proj.y < 10 || proj.y > H - 10) {
          return null;
        }
        return { entry, m, x: proj.x, y: proj.y };
      })
      .filter(Boolean) as Array<{
      entry: SpatialWorkEntryItem;
      m: NonNullable<SpatialWorkEntryItem['realGpsMarker']>;
      x: number;
      y: number;
    }>;

    // Sort chainage pins far-to-near so closer labels render on top cleanly
    chainagePins.sort((a, b) => b.z - a.z);

    return {
      gridLines,
      roadBasePath,
      roadShoulderL,
      roadShoulderR,
      lhsLaneBase,
      rhsLaneBase,
      medianLineL,
      medianLineR,
      intervalRibbons,
      entryRibbons,
      chainagePins,
      gpsPins,
    };
  }, [
    alignmentPoints,
    activeFocusM,
    covMin,
    covMax,
    windowStartM,
    windowEndM,
    yawOffsetDeg,
    pitchDeg,
    zoomLevel,
    mode,
    workIntervals,
    entries,
    sideFilter,
  ]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement)?.closest('[data-interactive="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origYaw: yawOffsetDeg,
      origPitch: pitchDeg,
      origFocus: activeFocusM,
      shiftMode: e.shiftKey,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current?.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (dragRef.current.shiftMode) {
      const nextCh = Math.round(dragRef.current.origFocus - dx * 3);
      onShiftFocusChainage(Math.max(covMin, Math.min(covMax, nextCh)));
    } else {
      const nextYaw = dragRef.current.origYaw + dx * 0.25;
      const nextPitch = Math.max(14, Math.min(82, dragRef.current.origPitch + dy * 0.2));
      onYawPitchChange(nextYaw, nextPitch);
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    onZoomDelta(e.deltaY < 0 ? 0.15 : -0.15);
  };

  return (
    <div className="relative w-full h-[430px] sm:h-[500px] bg-gradient-to-b from-[#02050B] via-[#040B16] to-[#061120] overflow-hidden select-none">
      {/* Subtle Horizon Glow */}
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#010308] to-transparent pointer-events-none z-10" />

      {scene ? (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid slice"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          aria-label={`BFHL Highway Corridor ${mode === '3D' ? '3D Perspective' : 'Top-Down Plan'} View`}
        >
          <defs>
            <linearGradient id="bfhlHorizonMask" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(56,189,248,0)" />
              <stop offset="35%" stopColor="rgba(56,189,248,0.12)" />
              <stop offset="100%" stopColor="rgba(56,189,248,0.20)" />
            </linearGradient>
          </defs>

          {/* 3D Perspective Grid Floor */}
          <g stroke="url(#bfhlHorizonMask)" strokeWidth="0.9" fill="none">
            {scene.gridLines.map((d, idx) => (
              <path key={idx} d={d} />
            ))}
          </g>

          {/* Outer Shoulders & Roadbed Slab */}
          {scene.roadShoulderL && (
            <path d={scene.roadShoulderL} fill="#1e293b" opacity={0.95} />
          )}
          {scene.roadShoulderR && (
            <path d={scene.roadShoulderR} fill="#1e293b" opacity={0.95} />
          )}
          {scene.roadBasePath && (
            <path d={scene.roadBasePath} fill="#0b1524" stroke="#334155" strokeWidth="1.2" />
          )}

          {/* Base LHS & RHS Carriageways */}
          {scene.lhsLaneBase && (
            <path d={scene.lhsLaneBase} fill="#122138" stroke="#1e3a5f" strokeWidth="0.8" />
          )}
          {scene.rhsLaneBase && (
            <path d={scene.rhsLaneBase} fill="#122138" stroke="#1e3a5f" strokeWidth="0.8" />
          )}

          {/* Double Yellow Center Median Line */}
          {scene.medianLineL && (
            <path d={scene.medianLineL} fill="none" stroke="#eab308" strokeWidth="1.3" opacity={0.85} />
          )}
          {scene.medianLineR && (
            <path d={scene.medianLineR} fill="none" stroke="#eab308" strokeWidth="1.3" opacity={0.85} />
          )}

          {/* Official 50 BOQ Work Intervals */}
          {scene.intervalRibbons.map(({ iv, d, overlappingEntries }) => {
            const isSelected =
              selection?.kind === 'INTERVAL' &&
              selection.interval.slNo === iv.slNo &&
              selection.interval.side === iv.side;
            return (
              <path
                key={`iv-${iv.side}-${iv.slNo}`}
                data-interactive="true"
                d={d}
                fill={iv.side === 'RHS' ? 'rgba(34,211,238,0.26)' : 'rgba(129,140,248,0.28)'}
                stroke={isSelected ? '#ffffff' : iv.side === 'RHS' ? '#22d3ee' : '#818cf8'}
                strokeWidth={isSelected ? 2.5 : 1}
                strokeDasharray="4 3"
                className="cursor-pointer transition-opacity hover:opacity-100"
                onMouseEnter={() =>
                  setHoveredLabel(
                    `BOQ ${iv.side} #${iv.slNo}: Ch. ${formatChainagePlus(iv.fromChainageM)} → ${formatChainagePlus(iv.toChainageM)} (${iv.lengthM} m)`
                  )
                }
                onMouseLeave={() => setHoveredLabel(null)}
                onClick={() => onSelect({ kind: 'INTERVAL', interval: iv, overlappingEntries })}
              />
            );
          })}

          {/* Executed / Partial / Planned Linear Work Entries */}
          {scene.entryRibbons.map(({ entry, d }) => {
            const isSelected = selection?.kind === 'ENTRY' && selection.entry._id === entry._id;
            const isActiveDay = Boolean(activePlaybackDate && entry.workDate === activePlaybackDate);
            const fill =
              entry.stripState === 'COMPLETED'
                ? '#00E599'
                : entry.stripState === 'PARTIAL'
                ? '#f59e0b'
                : '#60a5fa';
            return (
              <path
                key={`ent-${entry._id}`}
                data-interactive="true"
                d={d}
                fill={fill}
                fillOpacity={activePlaybackDate && !isActiveDay && !isSelected ? 0.55 : 0.92}
                stroke={isSelected ? '#ffffff' : isActiveDay ? '#ecfeff' : fill}
                strokeWidth={isSelected ? 3.2 : isActiveDay ? 2.4 : 1.1}
                className="cursor-pointer hover:brightness-125 transition-all"
                onMouseEnter={() =>
                  setHoveredLabel(
                    `${entry.activityShortName} (${entry.side} • ${entry.lane}) | Ch. ${formatChainagePlus(entry.fromChainageM)} → ${formatChainagePlus(entry.toChainageM)} | ${formatQty(entry.achievedQty, entry.unit)} / ${formatQty(entry.plannedQty, entry.unit)} ${entry.unit}`
                  )
                }
                onMouseLeave={() => setHoveredLabel(null)}
                onClick={() => onSelect({ kind: 'ENTRY', entry })}
              />
            );
          })}

          {/* Real GPS Camera Pins (when uploaded / present) */}
          {scene.gpsPins.map(({ entry, m, x, y }) => {
            const pinColor =
              m.verificationResult === 'VERIFIED'
                ? '#00E599'
                : m.verificationResult === 'REJECTED'
                ? '#fb7185'
                : '#f59e0b';
            return (
              <g
                key={`gps-${entry._id}`}
                data-interactive="true"
                className="cursor-pointer"
                onClick={() => onSelect({ kind: 'ENTRY', entry })}
                onMouseEnter={() =>
                  setHoveredLabel(
                    `GPS Pin (${m.source.replace('_', ' ')}): ${entry.activityShortName} (${m.verificationResult})`
                  )
                }
                onMouseLeave={() => setHoveredLabel(null)}
              >
                <line x1={x} y1={y + 8} x2={x} y2={y - 16} stroke={pinColor} strokeWidth="2" />
                <circle
                  cx={x}
                  cy={y - 18}
                  r={7}
                  fill={pinColor}
                  stroke="#050B14"
                  strokeWidth="2"
                />
              </g>
            );
          })}

          {/* Floating Gold-Amber Chainage Flags along road (Matching Reference Screenshot) */}
          {scene.chainagePins.map((pin) => {
            const boxW = 92;
            const boxH = 24;
            const boxY = pin.y - 48;
            return (
              <g
                key={pin.chainageM}
                data-interactive="true"
                className="cursor-pointer"
                onClick={() => onShiftFocusChainage(pin.chainageM)}
              >
                <line
                  x1={pin.x}
                  y1={pin.y}
                  x2={pin.x}
                  y2={boxY + boxH}
                  stroke="#f59e0b"
                  strokeWidth="1.4"
                  opacity={0.85}
                />
                <rect
                  x={pin.x - boxW / 2}
                  y={boxY}
                  width={boxW}
                  height={boxH}
                  rx={7}
                  fill="rgba(12, 18, 28, 0.94)"
                  stroke="rgba(245, 158, 11, 0.55)"
                  strokeWidth="1"
                />
                <circle cx={pin.x - boxW / 2 + 11} cy={boxY + boxH / 2} r={2.5} fill="#f59e0b" />
                <text
                  x={pin.x + 6}
                  y={boxY + 15.5}
                  textAnchor="middle"
                  className="fill-amber-300 text-[10px] font-mono font-bold"
                >
                  {pin.label}
                </text>
              </g>
            );
          })}
        </svg>
      ) : (
        <div className="h-full flex items-center justify-center text-xs font-mono text-slate-400">
          Alignment CSV coordinates unavailable.
        </div>
      )}

      {/* Subtle Schematic Integrity Notice + Hover Readout */}
      <div className="absolute top-3 left-14 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="px-3 py-1 rounded-xl bg-[#040912]/90 border border-amber-500/35 text-[10px] font-mono text-amber-200 shadow">
          <strong>CSV {formatChainagePlus(covMin)}–{formatChainagePlus(covMax)}</strong> • Projected 2D CSV Coords (Schematic Ribbon • z=0, no surveyed elevation/lane width) • Drag to orbit, scroll to zoom
        </div>
        {hoveredLabel && (
          <div className="px-3 py-1 rounded-xl bg-cyan-950/95 border border-cyan-400/50 text-[10px] font-mono text-cyan-200 shadow-lg">
            {hoveredLabel}
          </div>
        )}
      </div>

      {/* Bottom Right Chainage Span Readout */}
      <div className="hidden md:flex items-center gap-1.5 absolute bottom-14 right-3 z-20 px-2.5 py-1 rounded-lg bg-[#040912]/85 border border-white/10 text-[10px] font-mono text-slate-400 pointer-events-none">
        <MapPin className="w-3 h-3 text-cyan-300" />
        <span>
          Viewing Ch. {formatChainagePlus(windowStartM)} → {formatChainagePlus(windowEndM)} of{' '}
          {formatChainagePlus(covMax)}
        </span>
      </div>
    </div>
  );
};
