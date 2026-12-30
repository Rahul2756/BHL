import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  SpatialAlignmentPoint,
  SpatialSelection,
  SpatialWorkEntryItem,
  SpatialWorkInterval,
} from '../../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../../utils/formatters';
import { BfhlCorridor3DCanvas } from './BfhlCorridor3DCanvas';
import {
  Box,
  Calendar,
  Compass,
  Gauge,
  Layers,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  MousePointer,
  Pause,
  Play,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface BfhlGisMapCanvasProps {
  alignmentPoints: SpatialAlignmentPoint[];
  coverageStartM: number | null;
  coverageEndM: number | null;
  unalignedFromM: number;
  unalignedToM: number;
  workIntervals: SpatialWorkInterval[];
  entries: SpatialWorkEntryItem[];
  daySpecificEntries: SpatialWorkEntryItem[];
  availableWorkDates: string[];
  selectedDprDate: string;
  onSelectedDprDateChange: (date: string) => void;
  playbackScope: 'CUMULATIVE' | 'SINGLE_DAY';
  onPlaybackScopeChange: (scope: 'CUMULATIVE' | 'SINGLE_DAY') => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  playbackSpeed: number;
  onPlaybackSpeedChange: (speed: number) => void;
  onPrevDay: () => void;
  onNextDay: () => void;
  onResetPlayback: () => void;
  sideFilter: string;
  onSideQuickChange: (nextSide: string) => void;
  timelineMode: 'OVERALL' | 'DAILY_DPR';
  onTimelineModeChange: (mode: 'OVERALL' | 'DAILY_DPR') => void;
  chainageSearchInput: string;
  onChainageSearchInputChange: (val: string) => void;
  onChainageSearchSubmit: (e: React.FormEvent) => void;
  focusedChainageM: number | null;
  onFocusChainageMChange: (nextM: number) => void;
  selection: SpatialSelection | null;
  onSelect: (sel: SpatialSelection) => void;
}

type ViewportMode = '3D' | 'MAP' | 'PLAN';
type BasemapMode = 'SATELLITE' | 'ROAD' | 'DARK';

function interpolateLatLon(
  chainageM: number,
  pts: SpatialAlignmentPoint[]
): [number, number] | null {
  if (pts.length === 0) return null;
  if (chainageM < pts[0].chainageM || chainageM > pts[pts.length - 1].chainageM) {
    return null;
  }
  if (chainageM === pts[0].chainageM) return [pts[0].lat, pts[0].lon];
  const last = pts[pts.length - 1];
  if (chainageM === last.chainageM) return [last.lat, last.lon];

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
        return [p1.lat + t * (p2.lat - p1.lat), p1.lon + t * (p2.lon - p1.lon)];
      }
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return null;
}

function sliceAlignmentCoords(
  fromM: number,
  toM: number,
  pts: SpatialAlignmentPoint[],
  lateralOffsetMeters = 0
): Array<[number, number]> {
  if (pts.length === 0) return [];
  const startM = Math.min(fromM, toM);
  const endM = Math.max(fromM, toM);
  if (startM < pts[0].chainageM || endM > pts[pts.length - 1].chainageM) return [];

  const startCoord = interpolateLatLon(startM, pts);
  const endCoord = interpolateLatLon(endM, pts);
  if (!startCoord || !endCoord) return [];

  const rawPts: Array<[number, number]> = [startCoord];
  for (const p of pts) {
    if (p.chainageM > startM && p.chainageM < endM) {
      rawPts.push([p.lat, p.lon]);
    }
  }
  if (endM > startM) rawPts.push(endCoord);

  if (lateralOffsetMeters === 0 || rawPts.length < 2) {
    return rawPts;
  }

  const out: Array<[number, number]> = [];
  for (let i = 0; i < rawPts.length; i++) {
    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    const latRad = (rawPts[i][0] * Math.PI) / 180;
    const mPerDegLat = 111132;
    const mPerDegLon = 111320 * Math.cos(latRad);
    const dx = (next[1] - prev[1]) * mPerDegLon;
    const dy = (next[0] - prev[0]) * mPerDegLat;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dy / len;
    const ny = -dx / len;
    const dLat = (ny * lateralOffsetMeters) / mPerDegLat;
    const dLon = (nx * lateralOffsetMeters) / mPerDegLon;
    out.push([rawPts[i][0] + dLat, rawPts[i][1] + dLon]);
  }
  return out;
}

export const BfhlGisMapCanvas: React.FC<BfhlGisMapCanvasProps> = ({
  alignmentPoints,
  coverageStartM,
  coverageEndM,
  unalignedFromM,
  unalignedToM,
  workIntervals,
  entries,
  daySpecificEntries,
  availableWorkDates,
  selectedDprDate,
  onSelectedDprDateChange,
  playbackScope,
  onPlaybackScopeChange,
  isPlaying,
  onTogglePlay,
  playbackSpeed,
  onPlaybackSpeedChange,
  onPrevDay,
  onNextDay,
  onResetPlayback,
  sideFilter,
  onSideQuickChange,
  timelineMode,
  onTimelineModeChange,
  chainageSearchInput,
  onChainageSearchInputChange,
  onChainageSearchSubmit,
  focusedChainageM,
  onFocusChainageMChange,
  selection,
  onSelect,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlaysRef = useRef<L.LayerGroup | null>(null);

  const [viewportMode, setViewportMode] = useState<ViewportMode>('3D');
  const [basemap, setBasemap] = useState<BasemapMode>('SATELLITE');
  const [showBoqIntervals, setShowBoqIntervals] = useState<boolean>(true);
  const [showChainageTicks, setShowChainageTicks] = useState<boolean>(true);
  const [zoomDisplay, setZoomDisplay] = useState<number>(13);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  // 3D / Plan Camera controls
  const [camZoom, setCamZoom] = useState<number>(1.0);
  const [camYawOffset, setCamYawOffset] = useState<number>(0);
  const [camPitchDeg, setCamPitchDeg] = useState<number>(28);

  const alignmentBounds = useMemo(() => {
    if (alignmentPoints.length === 0) return null;
    return L.latLngBounds(alignmentPoints.map((p) => [p.lat, p.lon] as [number, number]));
  }, [alignmentPoints]);

  // Mount/Destroy Leaflet ONLY when viewportMode === 'MAP' so dimensions are always fresh
  useEffect(() => {
    if (viewportMode !== 'MAP') {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        tileLayerRef.current = null;
        overlaysRef.current = null;
      }
      return;
    }

    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: true,
      preferCanvas: true,
    });

    const overlayGroup = L.layerGroup().addTo(map);
    overlaysRef.current = overlayGroup;
    mapRef.current = map;

    if (alignmentBounds) {
      map.fitBounds(alignmentBounds, { padding: [28, 28] });
    } else {
      map.setView([24.086, 88.232], 12);
    }

    map.on('zoomend', () => {
      setZoomDisplay(map.getZoom());
    });

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 60);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlaysRef.current = null;
    };
  }, [viewportMode, alignmentBounds]);

  // Switch Basemap Tile Layer (Satellite / Road / Dark Vector)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || viewportMode !== 'MAP') return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const tileConfig: Record<
      BasemapMode,
      { url: string; attribution: string; maxZoom: number }
    > = {
      SATELLITE: {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Imagery © Esri',
        maxZoom: 19,
      },
      ROAD: {
        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      },
      DARK: {
        url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        attribution: '© OpenStreetMap & CARTO',
        maxZoom: 19,
      },
    };

    const cfg = tileConfig[basemap];
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    layer.bringToBack();
    tileLayerRef.current = layer;
  }, [basemap, viewportMode]);

  // Render Leaflet Overlays when viewportMode === 'MAP'
  useEffect(() => {
    const map = mapRef.current;
    const group = overlaysRef.current;
    if (!map || !group || viewportMode !== 'MAP') return;

    group.clearLayers();

    if (alignmentPoints.length > 1) {
      const centreCoords = alignmentPoints.map((p) => [p.lat, p.lon] as [number, number]);
      L.polyline(centreCoords, {
        color: '#38bdf8',
        weight: 3.5,
        opacity: 0.78,
      })
        .bindTooltip(
          `NH-12 BFHL Centreline (Ch. ${formatChainagePlus(coverageStartM)} → ${formatChainagePlus(coverageEndM)})`,
          { sticky: true }
        )
        .addTo(group);

      const firstPt = alignmentPoints[0];
      const lastPt = alignmentPoints[alignmentPoints.length - 1];
      L.circleMarker([firstPt.lat, firstPt.lon], {
        radius: 6,
        color: '#050B14',
        weight: 2,
        fillColor: '#00E599',
        fillOpacity: 1,
      })
        .bindTooltip(`Alignment Start: Ch. ${formatChainagePlus(firstPt.chainageM)}`)
        .addTo(group);

      L.circleMarker([lastPt.lat, lastPt.lon], {
        radius: 6,
        color: '#050B14',
        weight: 2,
        fillColor: '#f59e0b',
        fillOpacity: 1,
      })
        .bindTooltip(
          `Alignment End: Ch. ${formatChainagePlus(lastPt.chainageM)} (Above 202+500: GPS Alignment Not Available)`
        )
        .addTo(group);

      if (showChainageTicks && coverageStartM !== null && coverageEndM !== null) {
        const firstTick = Math.ceil(coverageStartM / 500) * 500;
        for (let ch = firstTick; ch <= coverageEndM; ch += 500) {
          const coord = interpolateLatLon(ch, alignmentPoints);
          if (!coord) continue;
          const isKm = ch % 1000 === 0;
          if (isKm) {
            const labelIcon = L.divIcon({
              className: 'bfhl-chainage-label',
              html: `<div style="background:rgba(5,11,20,0.92);color:#7dd3fc;border:1px solid rgba(56,189,248,0.45);padding:1px 5px;border-radius:9999px;font-size:10px;font-family:monospace;font-weight:700;white-space:nowrap;transform:translate(-50%,-120%);">Ch. ${formatChainagePlus(ch)}</div>`,
              iconSize: [0, 0],
            });
            L.marker(coord, { icon: labelIcon, interactive: false }).addTo(group);
          }
          L.circleMarker(coord, {
            radius: isKm ? 4 : 2.5,
            color: '#050B14',
            weight: 1,
            fillColor: isKm ? '#38bdf8' : '#94a3b8',
            fillOpacity: 0.9,
          })
            .bindTooltip(`Chainage ${formatChainagePlus(ch)}`)
            .addTo(group);
        }
      }

      if (showBoqIntervals) {
        for (const iv of workIntervals) {
          if (sideFilter !== 'ALL' && iv.side !== sideFilter) continue;
          if (!iv.withinAlignmentCoverage) continue;
          const offset = iv.side === 'LHS' ? -14 : 14;
          const coords = sliceAlignmentCoords(iv.fromChainageM, iv.toChainageM, alignmentPoints, offset);
          if (coords.length < 2) continue;

          const isSelected =
            selection?.kind === 'INTERVAL' &&
            selection.interval.slNo === iv.slNo &&
            selection.interval.side === iv.side;

          const overlappingEntries = entries.filter(
            (e) =>
              e.isLinearApplicable &&
              e.side === iv.side &&
              e.fromChainageM < iv.toChainageM &&
              e.toChainageM > iv.fromChainageM
          );

          const poly = L.polyline(coords, {
            color: isSelected ? '#ffffff' : iv.side === 'RHS' ? '#22d3ee' : '#818cf8',
            weight: isSelected ? 7 : 5,
            opacity: isSelected ? 1 : 0.72,
            dashArray: '4 4',
          });
          poly.bindTooltip(
            `BOQ ${iv.side} #${iv.slNo}: Ch. ${formatChainagePlus(iv.fromChainageM)} → ${formatChainagePlus(iv.toChainageM)} (${iv.lengthM} m) • ${overlappingEntries.length} work entries`,
            { sticky: true }
          );
          poly.on('click', () => {
            onSelect({ kind: 'INTERVAL', interval: iv, overlappingEntries });
          });
          poly.addTo(group);
        }
      }

      for (const entry of entries) {
        if (!entry.isLinearApplicable || !entry.withinAlignmentCoverage) continue;
        const offset = entry.side === 'LHS' ? -26 : 26;
        const coords = sliceAlignmentCoords(
          entry.fromChainageM,
          entry.toChainageM,
          alignmentPoints,
          offset
        );
        if (coords.length < 2) continue;

        const isSelected = selection?.kind === 'ENTRY' && selection.entry._id === entry._id;
        const color =
          entry.stripState === 'COMPLETED'
            ? '#00E599'
            : entry.stripState === 'PARTIAL'
            ? '#f59e0b'
            : '#60a5fa';

        const poly = L.polyline(coords, {
          color: isSelected ? '#ffffff' : color,
          weight: isSelected ? 8 : 6,
          opacity: 0.95,
        });
        poly.bindTooltip(
          `${entry.activityShortName} (${entry.side} • ${entry.lane}) | Ch. ${formatChainagePlus(entry.fromChainageM)} → ${formatChainagePlus(entry.toChainageM)} | ${entry.stripState}: ${formatQty(entry.achievedQty, entry.unit)} / ${formatQty(entry.plannedQty, entry.unit)} ${entry.unit}`,
          { sticky: true }
        );
        poly.on('click', () => onSelect({ kind: 'ENTRY', entry }));
        poly.addTo(group);
      }
    }

    for (const entry of entries) {
      if (!entry.realGpsMarker) continue;
      const m = entry.realGpsMarker;
      const isSelected = selection?.kind === 'ENTRY' && selection.entry._id === entry._id;
      const pinColor =
        m.verificationResult === 'VERIFIED'
          ? '#00E599'
          : m.verificationResult === 'REJECTED'
          ? '#fb7185'
          : '#f59e0b';

      const marker = L.circleMarker([m.latitude, m.longitude], {
        radius: isSelected ? 9 : 7,
        color: '#050B14',
        weight: 2.5,
        fillColor: pinColor,
        fillOpacity: 0.95,
      });
      marker.bindTooltip(
        `Real GPS Pin (${m.source.replace('_', ' ')}) • ${entry.activityShortName} • ${m.verificationResult}${m.accuracyM !== null ? ` (±${Math.round(m.accuracyM)}m)` : ''}`,
        { sticky: true }
      );
      marker.on('click', () => onSelect({ kind: 'ENTRY', entry }));
      marker.addTo(group);
    }
  }, [
    viewportMode,
    alignmentPoints,
    coverageStartM,
    coverageEndM,
    workIntervals,
    entries,
    sideFilter,
    showBoqIntervals,
    showChainageTicks,
    selection,
    onSelect,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (viewportMode !== 'MAP' || !map || focusedChainageM === null || alignmentPoints.length === 0) {
      return;
    }
    const coord = interpolateLatLon(focusedChainageM, alignmentPoints);
    if (coord) {
      map.flyTo(coord, Math.max(map.getZoom(), 15), { duration: 0.45 });
    }
  }, [viewportMode, focusedChainageM, alignmentPoints]);

  const handleFitAll = () => {
    if (viewportMode === 'MAP') {
      const map = mapRef.current;
      if (map && alignmentBounds) {
        map.fitBounds(alignmentBounds, { padding: [28, 28] });
      }
    } else {
      setCamZoom(1.0);
      setCamYawOffset(0);
      setCamPitchDeg(28);
      if (coverageStartM !== null) onFocusChainageMChange(coverageStartM);
    }
  };

  const handleZoomIn = () => {
    if (viewportMode === 'MAP') {
      mapRef.current?.zoomIn();
    } else {
      setCamZoom((z) => Math.min(2.6, Number((z + 0.25).toFixed(2))));
    }
  };

  const handleZoomOut = () => {
    if (viewportMode === 'MAP') {
      mapRef.current?.zoomOut();
    } else {
      setCamZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
    }
  };

  const realPinCount = entries.filter((e) => e.realGpsMarker !== null).length;
  const mappedEntryCount = entries.filter(
    (e) => e.isLinearApplicable && e.withinAlignmentCoverage
  ).length;
  const unmappedEntryCount = entries.filter(
    (e) => e.isLinearApplicable && !e.withinAlignmentCoverage
  ).length;

  return (
    <section
      className={`rounded-2xl bg-[#070E18] border border-cyan-500/30 overflow-hidden shadow-xl flex flex-col ${
        isExpanded ? 'fixed inset-4 z-50' : ''
      }`}
    >
      {/* Top Row matching Uploaded Screenshot: "3D GIS – Highway Section" + GPS Sites + [Map | 3D View | Plan] */}
      <div className="px-4 py-3 bg-[#050B14] border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center shrink-0">
            <Box className="w-4 h-4 text-cyan-300" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-white leading-tight">
              3D GIS – Highway Section
            </h3>
            <p className="text-[11px] font-mono text-slate-400">
              Baharampore – Farakka Section (KM 191+700 to KM 292+300 • CSV 191+700–202+500)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* • N GPS Sites Pill */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-mono font-bold ${
              realPinCount > 0
                ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                realPinCount > 0 ? 'bg-[#00E599]' : 'bg-rose-400'
              }`}
            />
            {realPinCount} GPS {realPinCount === 1 ? 'Site' : 'Sites'}
          </span>

          {/* Mode Tabs: Map | 3D View | Plan */}
          <div className="inline-flex p-0.5 rounded-lg bg-[#0A1320] border border-white/10 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setViewportMode('MAP')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewportMode === 'MAP'
                  ? 'bg-cyan-500 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Map
            </button>
            <button
              type="button"
              onClick={() => setViewportMode('3D')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewportMode === '3D'
                  ? 'bg-cyan-500 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              3D View
            </button>
            <button
              type="button"
              onClick={() => setViewportMode('PLAN')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewportMode === 'PLAN'
                  ? 'bg-cyan-500 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Plan
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? 'Exit Fullscreen' : 'Expand GIS Viewport'}
            aria-label="Toggle Fullscreen GIS Viewport"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Second & Third Control Strip matching Uploaded Screenshot */}
      <div className="px-4 py-2.5 bg-[#060D17] border-b border-white/10 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
              <span>Side:</span>
              <select
                value={sideFilter}
                onChange={(e) => onSideQuickChange(e.target.value)}
                aria-label="Highway Side Quick Filter"
                className="px-2.5 py-1 rounded-lg bg-[#0A1320] border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-cyan-400"
              >
                <option value="ALL">Both (LHS+RHS)</option>
                <option value="LHS">LHS Only</option>
                <option value="RHS">RHS Only</option>
              </select>
            </label>

            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0A1320] border border-white/10 text-[10px] font-mono text-slate-300">
              <span className="w-2 h-2 rounded-full bg-cyan-400" />
              CSV Coverage: {formatChainagePlus(coverageStartM)}–{formatChainagePlus(coverageEndM)} (
              {alignmentPoints.length.toLocaleString('en-IN')} pts)
            </span>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[10px] font-mono text-amber-300">
              Beyond {formatChainagePlus(unalignedFromM)}–{formatChainagePlus(unalignedToM)}: Alignment Not Available
            </span>
          </div>

          <form onSubmit={onChainageSearchSubmit} className="flex items-center gap-1.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none min-w-0">
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={chainageSearchInput}
                onChange={(e) => onChainageSearchInputChange(e.target.value)}
                placeholder="Chainage (e.g. 193+400)"
                aria-label="GIS Chainage Jump"
                className="pl-7 pr-2.5 py-1.5 sm:py-1 w-full sm:w-44 min-w-0 rounded-lg bg-[#0A1320] border border-white/15 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <button
              type="submit"
              className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold cursor-pointer"
            >
              Go
            </button>
          </form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-slate-400">Date View:</span>
            <div className="inline-flex p-0.5 rounded-lg bg-[#0A1320] border border-white/10 font-bold">
              <button
                type="button"
                onClick={() => onTimelineModeChange('OVERALL')}
                className={`px-2.5 py-0.5 rounded cursor-pointer ${
                  timelineMode === 'OVERALL'
                    ? 'bg-cyan-500 text-black'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Overall View
              </button>
              <button
                type="button"
                onClick={() => onTimelineModeChange('DAILY_DPR')}
                className={`px-2.5 py-0.5 rounded cursor-pointer ${
                  timelineMode === 'DAILY_DPR'
                    ? 'bg-cyan-500 text-black'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Selected Date View
              </button>
            </div>
          </div>

          {viewportMode === 'MAP' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded-lg bg-[#0A1320] border border-white/10 text-[10px] font-bold">
                {(
                  [
                    { key: 'SATELLITE', label: 'Satellite' },
                    { key: 'ROAD', label: 'Road Map' },
                    { key: 'DARK', label: 'Dark Grid' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setBasemap(m.key)}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      basemap === m.key
                        ? 'bg-cyan-500 text-black'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowBoqIntervals((v) => !v)}
                className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                  showBoqIntervals
                    ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                    : 'bg-[#0A1320] border-white/10 text-slate-400'
                }`}
              >
                50 BOQ Intervals
              </button>
              <button
                type="button"
                onClick={() => setShowChainageTicks((v) => !v)}
                className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                  showChainageTicks
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                    : 'bg-[#0A1320] border-white/10 text-slate-400'
                }`}
              >
                500m / 1km Ticks
              </button>
            </div>
          )}
        </div>

        {/* =================================================================
            3D GIS CHRONOLOGICAL PLAYBACK & DATE SCRUBBER CONTROL BAR
            ================================================================= */}
        <div
          aria-label="3D GIS Timeline Playback Controls"
          className="pt-2 border-t border-white/10 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Transport Buttons: Play/Pause, Prev Day, Next Day, Speed, Reset */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onTogglePlay}
                disabled={availableWorkDates.length === 0}
                aria-label={isPlaying ? 'Pause Playback' : 'Play Playback'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-40 ${
                  isPlaying
                    ? 'bg-amber-400 hover:bg-amber-300 text-black shadow-sm shadow-amber-500/25'
                    : 'bg-[#00E599] hover:bg-[#1ef2aa] text-black shadow-sm shadow-emerald-500/25'
                }`}
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onPrevDay}
                disabled={
                  availableWorkDates.length === 0 ||
                  (timelineMode === 'DAILY_DPR' &&
                    availableWorkDates.indexOf(selectedDprDate) <= 0)
                }
                title="Previous Work Date"
                aria-label="Previous Day"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A1320] hover:bg-white/10 border border-white/15 text-[11px] font-bold text-slate-200 disabled:opacity-35 cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Prev Day</span>
              </button>

              <button
                type="button"
                onClick={onNextDay}
                disabled={
                  availableWorkDates.length === 0 ||
                  (timelineMode === 'DAILY_DPR' &&
                    availableWorkDates.indexOf(selectedDprDate) >= availableWorkDates.length - 1)
                }
                title="Next Work Date"
                aria-label="Next Day"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A1320] hover:bg-white/10 border border-white/15 text-[11px] font-bold text-slate-200 disabled:opacity-35 cursor-pointer"
              >
                <span className="hidden sm:inline">Next Day</span>
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              {/* Playback Speed Controls */}
              <div className="inline-flex items-center rounded-lg bg-[#0A1320] border border-white/15 px-1.5 py-0.5 gap-1">
                <Gauge className="w-3 h-3 text-cyan-300 shrink-0" />
                {[0.5, 1, 2, 3].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onPlaybackSpeedChange(spd)}
                    aria-label={`Playback Speed ${spd}x`}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer ${
                      playbackSpeed === spd
                        ? 'bg-cyan-500 text-black'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onResetPlayback}
                title="Reset Playback & Show Overall View"
                aria-label="Reset Playback"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-bold text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-cyan-300" />
                <span>Reset</span>
              </button>
            </div>

            {/* Playback Scope Toggle: Cumulative ≤ Date vs Selected Date Only */}
            <div className="inline-flex p-0.5 rounded-lg bg-[#0A1320] border border-white/15 text-[10px] font-mono font-bold">
              <button
                type="button"
                onClick={() => onPlaybackScopeChange('CUMULATIVE')}
                className={`px-2 py-1 rounded cursor-pointer ${
                  playbackScope === 'CUMULATIVE'
                    ? 'bg-emerald-500/25 text-[#00E599] border border-emerald-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Cumulative ≤ Date
              </button>
              <button
                type="button"
                onClick={() => onPlaybackScopeChange('SINGLE_DAY')}
                className={`px-2 py-1 rounded cursor-pointer ${
                  playbackScope === 'SINGLE_DAY'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Date Only
              </button>
            </div>
          </div>

          {/* Interactive Timeline / Date Scrubber */}
          {availableWorkDates.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2.5 bg-[#040912] px-3 py-1.5 rounded-xl border border-white/10 text-[11px] font-mono">
              <span className="inline-flex items-center gap-1.5 text-cyan-300 font-bold shrink-0">
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  {timelineMode === 'DAILY_DPR' && selectedDprDate
                    ? `${selectedDprDate} (Day ${Math.max(1, availableWorkDates.indexOf(selectedDprDate) + 1)}/${availableWorkDates.length})`
                    : `Overall (${availableWorkDates.length} dates)`}
                </span>
              </span>

              <input
                type="range"
                aria-label="3D GIS Timeline Date Scrubber"
                min={0}
                max={Math.max(0, availableWorkDates.length - 1)}
                step={1}
                value={Math.max(0, availableWorkDates.indexOf(selectedDprDate))}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  const d = availableWorkDates[idx];
                  if (d) {
                    if (timelineMode !== 'DAILY_DPR') onTimelineModeChange('DAILY_DPR');
                    onSelectedDprDateChange(d);
                  }
                }}
                className="flex-1 min-w-[140px] accent-[#00E599] cursor-pointer"
              />

              {/* LHS / RHS Date Summary Badges */}
              {timelineMode === 'DAILY_DPR' && selectedDprDate && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/35 text-indigo-200 font-bold">
                    LHS: {daySpecificEntries.filter((e) => e.side === 'LHS').length}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 font-bold">
                    RHS: {daySpecificEntries.filter((e) => e.side === 'RHS').length}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="px-3 py-1.5 rounded-xl bg-[#040912] border border-white/10 text-[11px] font-mono text-slate-400">
              No recorded work dates match the active filters.
            </div>
          )}

          {/* Selected Date Completed/Submitted Activities Bar */}
          {timelineMode === 'DAILY_DPR' && selectedDprDate && daySpecificEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
              <span className="text-slate-400 font-bold uppercase mr-1">
                {selectedDprDate} Work ({daySpecificEntries.length}):
              </span>
              {daySpecificEntries.slice(0, 6).map((de) => {
                const isSel = selection?.kind === 'ENTRY' && selection.entry._id === de._id;
                return (
                  <button
                    key={de._id}
                    type="button"
                    onClick={() => {
                      onSelect({ kind: 'ENTRY', entry: de });
                      if (de.withinAlignmentCoverage) {
                        onFocusChainageMChange(Math.round((de.fromChainageM + de.toChainageM) / 2));
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md border cursor-pointer transition-colors ${
                      isSel
                        ? 'bg-[#00E599] text-black border-[#00E599] font-bold'
                        : 'bg-[#0A1320] text-slate-200 border-white/15 hover:border-cyan-400'
                    }`}
                  >
                    #{de.boqSNo} {de.activityShortName} ({de.side} • {formatQty(de.achievedQty, de.unit)} {de.unit})
                  </button>
                );
              })}
              {daySpecificEntries.length > 6 && (
                <span className="text-slate-400">+{daySpecificEntries.length - 6} more</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Viewport Canvas (3D View | Map | Plan) + Left Floating Toolbar + Bottom Floating Legend */}
      <div className="relative w-full">
        {viewportMode === 'MAP' ? (
          <div className="relative w-full h-[430px] sm:h-[500px]">
            <div ref={containerRef} className="w-full h-full bfhl-leaflet-container z-0" />
          </div>
        ) : (
          <BfhlCorridor3DCanvas
            mode={viewportMode}
            alignmentPoints={alignmentPoints}
            coverageStartM={coverageStartM}
            coverageEndM={coverageEndM}
            workIntervals={workIntervals}
            entries={entries}
            sideFilter={sideFilter}
            focusedChainageM={focusedChainageM}
            selection={selection}
            zoomLevel={camZoom}
            yawOffsetDeg={camYawOffset}
            pitchDeg={camPitchDeg}
            activePlaybackDate={timelineMode === 'DAILY_DPR' ? selectedDprDate : null}
            onYawPitchChange={(y, p) => {
              setCamYawOffset(y);
              setCamPitchDeg(p);
            }}
            onShiftFocusChainage={onFocusChainageMChange}
            onZoomDelta={(d) =>
              setCamZoom((z) => Math.max(0.5, Math.min(2.6, Number((z + d).toFixed(2)))))
            }
            onSelect={onSelect}
          />
        )}

        {/* Left Floating Vertical Control Toolbar matching Uploaded Screenshot */}
        <div className="flex flex-col gap-1 sm:gap-1.5 absolute top-12 sm:top-14 left-2 sm:left-3 z-[400] p-1 sm:p-1.5 rounded-2xl bg-[#040912]/90 border border-white/15 backdrop-blur shadow-xl">
          <button
            type="button"
            onClick={() => setViewportMode('3D')}
            title="3D Perspective Select"
            className="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-200 flex items-center justify-center cursor-pointer"
          >
            <MousePointer className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCamYawOffset((y) => y + 25);
            }}
            title="Orbit Heading"
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-cyan-500/20 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Compass className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            title="Zoom In"
            aria-label="Zoom In Map"
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-cyan-500/20 text-slate-200 hover:text-cyan-200 flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Zoom Out"
            aria-label="Zoom Out Map"
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-cyan-500/20 text-slate-200 hover:text-cyan-200 flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleFitAll}
            title="Reset Camera / Fit Alignment Bounds"
            aria-label="Fit Alignment Bounds"
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-cyan-500/20 text-cyan-300 flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowBoqIntervals((v) => !v)}
            title="Toggle BOQ Intervals"
            className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer ${
              showBoqIntervals
                ? 'bg-indigo-500/25 text-indigo-200'
                : 'bg-white/5 text-slate-400'
            }`}
          >
            <Layers className="w-4 h-4" />
          </button>
        </div>

        {/* Unmapped >202+500 Warning Badge */}
        {unmappedEntryCount > 0 && (
          <div className="absolute bottom-14 left-3 sm:left-14 z-[400] px-3 py-1 rounded-xl bg-rose-950/90 border border-rose-500/40 text-[10px] font-mono text-rose-200 shadow pointer-events-none">
            {unmappedEntryCount} linear entry(s) beyond 202+500 not drawn on road line (no clamping).
          </div>
        )}

        {/* Bottom Floating Dark Glass Legend Bar matching Uploaded Screenshot */}
        <div className="absolute bottom-3 left-3 right-3 z-[400] px-3.5 py-2 rounded-2xl bg-[#040912]/90 border border-white/15 backdrop-blur text-[10px] font-mono text-slate-300 flex flex-wrap items-center justify-between gap-2 pointer-events-none shadow-lg">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-400 font-bold uppercase">LEGEND:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
              CSV Centreline
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block" />
              BOQ RHS (24)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-400 inline-block" />
              BOQ LHS (26)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#00E599] inline-block" />
              Completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
              Partial
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-400 inline-block" />
              Planned
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <LocateFixed className="w-3 h-3 text-cyan-300" />
              Mapped: <strong className="text-white">{mappedEntryCount}</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3 h-3 text-[#00E599]" />
              GPS Pins: <strong className="text-white">{realPinCount}</strong>
            </span>
            {viewportMode === 'MAP' && (
              <span className="text-slate-400">z{zoomDisplay}</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
