import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { SingleDayReportEntry } from '../../../types/bfhl';
import { formatChainagePlus } from '../../../utils/formatters';
import { AlertTriangle, MapPin } from 'lucide-react';

interface ReportGisMiniMapProps {
  entry: SingleDayReportEntry;
}

export const ReportGisMiniMap: React.FC<ReportGisMiniMapProps> = ({ entry }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  const { gisMap } = entry;

  useEffect(() => {
    if (
      !containerRef.current ||
      !gisMap.withinAlignmentCoverage ||
      gisMap.alignmentSlicePoints.length === 0
    ) {
      return;
    }

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const slice = gisMap.alignmentSlicePoints;
    const mid = slice[Math.floor(slice.length / 2)];

    const map = L.map(containerRef.current, {
      center: [mid.lat, mid.lon],
      zoom: 16,
      zoomControl: true,
      attributionControl: false,
    });
    mapRef.current = map;

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19 }
    ).addTo(map);

    if (gisMap.corridorContextPoints.length > 1) {
      L.polyline(
        gisMap.corridorContextPoints.map((p) => [p.lat, p.lon] as L.LatLngExpression),
        { color: '#94A3B8', weight: 3, dashArray: '6 6', opacity: 0.8 }
      ).addTo(map);
    }

    const workLine = L.polyline(
      slice.map((p) => [p.lat, p.lon] as L.LatLngExpression),
      { color: '#10B981', weight: 6, opacity: 0.95 }
    ).addTo(map);

    const startPt = slice[0];
    const endPt = slice[slice.length - 1];

    L.circleMarker([startPt.lat, startPt.lon], {
      radius: 7,
      color: '#FFFFFF',
      weight: 2,
      fillColor: '#06B6D4',
      fillOpacity: 1,
    })
      .bindPopup(`Start: Ch. ${formatChainagePlus(startPt.chainageM)}`)
      .addTo(map);

    L.circleMarker([endPt.lat, endPt.lon], {
      radius: 7,
      color: '#FFFFFF',
      weight: 2,
      fillColor: '#059669',
      fillOpacity: 1,
    })
      .bindPopup(`End: Ch. ${formatChainagePlus(endPt.chainageM)}`)
      .addTo(map);

    for (const pin of gisMap.gpsPhotoPins) {
      L.circleMarker([pin.latitude, pin.longitude], {
        radius: 6,
        color: '#FFFFFF',
        weight: 2,
        fillColor: pin.photoType === 'BEFORE' ? '#F59E0B' : '#10B981',
        fillOpacity: 1,
      })
        .bindPopup(
          `${pin.photoType} Photo GPS (${pin.verificationResult}) • Ch. ${
            pin.matchedChainageText || 'N/A'
          } (${pin.distanceFromAlignmentM ?? '?'} m offset)`
        )
        .addTo(map);
    }

    map.fitBounds(workLine.getBounds().pad(0.25));

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [entry._id, gisMap]);

  if (!gisMap.withinAlignmentCoverage || gisMap.alignmentSlicePoints.length === 0) {
    return (
      <div className="p-4 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <strong className="block">GPS Alignment Coordinates Unavailable for Stretch</strong>
          <span>
            Entered work range Ch. {formatChainagePlus(entry.fromChainageM)} –{' '}
            {formatChainagePlus(entry.toChainageM)} lies outside BFHL CSV alignment
            coverage (Ch. 191+700 to Ch. 202+500). No synthetic coordinates are plotted.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 w-full max-w-full min-w-0 overflow-hidden">
      <div
        ref={containerRef}
        className="w-full max-w-full h-56 rounded-lg border border-emerald-800/30 overflow-hidden relative bg-slate-900"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-600">
        <span className="inline-flex items-center gap-1">
          <MapPin className="w-3 h-3 text-emerald-700" />
          BFHL Alignment Slice: Ch. {formatChainagePlus(entry.fromChainageM)} →{' '}
          {formatChainagePlus(entry.toChainageM)}
        </span>
        <span>
          Real GPS Photo Markers Plotted: <strong>{gisMap.gpsPhotoPins.length}</strong>
        </span>
      </div>
    </div>
  );
};
