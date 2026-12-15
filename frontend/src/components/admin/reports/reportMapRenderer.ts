import { SingleDayReportEntry } from '../../../types/bfhl';
import { formatChainagePlus } from '../../../utils/formatters';

/**
 * Renders an authentic BFHL A4-ready GIS Work Location Map onto an offscreen canvas
 * using BFHL CSV alignment points and real GPS photo coordinates (no NH-334 data).
 */
export function renderBfhlGisMapDataUrl(entry: SingleDayReportEntry): string {
  const width = 920;
  const height = 420;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Satellite-inspired dark slate/forest terrain backdrop
  ctx.fillStyle = '#0c1f1a';
  ctx.fillRect(0, 0, width, height);

  // Subtle topographic grid
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.12)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 46) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 42) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Top Header Strip
  ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
  ctx.fillRect(0, 0, width, 40);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(
    `BFHL NH-12 WORK LOCATION GIS MAP  |  Ch. ${formatChainagePlus(
      entry.fromChainageM
    )} – ${formatChainagePlus(entry.toChainageM)} (${entry.side} • ${entry.lane})`,
    16,
    25
  );

  const { gisMap } = entry;
  if (!gisMap.withinAlignmentCoverage || gisMap.alignmentSlicePoints.length === 0) {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.6)';
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(48, 76, width - 96, height - 124);
    ctx.setLineDash([]);

    ctx.fillStyle = '#FCD34D';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'GPS Alignment CSV Not Configured Beyond Ch. 202+500',
      width / 2,
      height / 2 - 14
    );
    ctx.fillStyle = '#D1FAE5';
    ctx.font = '14px monospace';
    ctx.fillText(
      `Entered Stretch: Ch. ${formatChainagePlus(entry.fromChainageM)} to Ch. ${formatChainagePlus(
        entry.toChainageM
      )} (Available Alignment: 191+700 to 202+500)`,
      width / 2,
      height / 2 + 16
    );
    ctx.textAlign = 'left';
    return canvas.toDataURL('image/png');
  }

  const allPts = [
    ...gisMap.corridorContextPoints,
    ...gisMap.alignmentSlicePoints,
    ...gisMap.gpsPhotoPins.map((p) => ({ lat: p.latitude, lon: p.longitude })),
  ];

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of allPts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }

  const latPad = Math.max(0.0012, (maxLat - minLat) * 0.28);
  const lonPad = Math.max(0.0018, (maxLon - minLon) * 0.28);
  minLat -= latPad;
  maxLat += latPad;
  minLon -= lonPad;
  maxLon += lonPad;

  const padX = 64;
  const padTop = 64;
  const padBottom = 56;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const toXY = (lat: number, lon: number) => ({
    x: padX + ((lon - minLon) / (maxLon - minLon || 1)) * plotW,
    y: padTop + (1 - (lat - minLat) / (maxLat - minLat || 1)) * plotH,
  });

  // Corridor context polyline
  if (gisMap.corridorContextPoints.length > 1) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 4;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    gisMap.corridorContextPoints.forEach((pt, idx) => {
      const { x, y } = toXY(pt.lat, pt.lon);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Highlighted Work Stretch
  const slice = gisMap.alignmentSlicePoints;
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  slice.forEach((pt, idx) => {
    const { x, y } = toXY(pt.lat, pt.lon);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Start & End endpoints
  const startPt = slice[0];
  const endPt = slice[slice.length - 1];
  const startXY = toXY(startPt.lat, startPt.lon);
  const endXY = toXY(endPt.lat, endPt.lon);

  const drawPin = (x: number, y: number, fill: string, label: string, dy: number) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(4, 15, 12, 0.9)';
    ctx.fillRect(x - 54, y + dy - 13, 108, 18);
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 54, y + dy - 13, 108, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + dy);
    ctx.textAlign = 'left';
  };

  drawPin(startXY.x, startXY.y, '#06B6D4', `Start ${formatChainagePlus(startPt.chainageM)}`, -18);
  drawPin(endXY.x, endXY.y, '#10B981', `End ${formatChainagePlus(endPt.chainageM)}`, 24);

  // Real GPS Photo Pins
  gisMap.gpsPhotoPins.forEach((pin, idx) => {
    const { x, y } = toXY(pin.latitude, pin.longitude);
    const color = pin.photoType === 'BEFORE' ? '#F59E0B' : '#34D399';
    drawPin(
      x,
      y,
      color,
      `${pin.photoType} GPS (${pin.distanceFromAlignmentM ?? '?'}m)`,
      idx % 2 === 0 ? 22 : -20
    );
  });

  // Footer Legend
  ctx.fillStyle = 'rgba(4, 15, 12, 0.92)';
  ctx.fillRect(0, height - 30, width, 30);
  ctx.fillStyle = '#A7F3D0';
  ctx.font = '11px monospace';
  ctx.fillText(
    `Source: BFHL 191.7 to 202.5.csv  |  Stretch: ${startPt.lat.toFixed(5)}, ${startPt.lon.toFixed(
      5
    )} -> ${endPt.lat.toFixed(5)}, ${endPt.lon.toFixed(5)}  |  GPS Photo Pins: ${
      gisMap.gpsPhotoPins.length
    }`,
    16,
    height - 11
  );

  return canvas.toDataURL('image/png');
}

/**
 * Renders Cumulative Date-Wise Progress Chart for Overall Report Page 3 PDF & Preview.
 */
export function renderOverallCumulativeChartDataUrl(
  timeline: Array<{
    workDate: string;
    units: Record<'Sqmt' | 'Cum' | 'MT', { cumulativeAchieved: number; dailyAchieved: number }>;
  }>
): string {
  const width = 920;
  const height = 280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#CBD5E1';
  ctx.strokeRect(0, 0, width, height);

  ctx.fillStyle = '#064E3B';
  ctx.fillRect(0, 0, width, 32);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(
    'DATE-WISE CUMULATIVE PROGRESS BY UNIT (NORMALIZED % OF PERIOD PEAK)',
    14,
    21
  );

  if (timeline.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No work dates recorded in the selected project range.', width / 2, height / 2);
    return canvas.toDataURL('image/png');
  }

  const maxSqmt = Math.max(1, ...timeline.map((t) => t.units.Sqmt.cumulativeAchieved));
  const maxCum = Math.max(1, ...timeline.map((t) => t.units.Cum.cumulativeAchieved));
  const maxMt = Math.max(1, ...timeline.map((t) => t.units.MT.cumulativeAchieved));

  const padL = 56;
  const padR = 24;
  const padT = 50;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  // Horizontal grid lines
  ctx.strokeStyle = '#E2E8F0';
  ctx.fillStyle = '#475569';
  ctx.font = '10px monospace';
  for (let i = 0; i <= 4; i++) {
    const pct = (i * 25) / 100;
    const y = padT + (1 - pct) * plotH;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(width - padR, y);
    ctx.stroke();
    ctx.fillText(`${i * 25}%`, 12, y + 3);
  }

  const xFor = (idx: number) =>
    timeline.length === 1
      ? padL + plotW / 2
      : padL + (idx / (timeline.length - 1)) * plotW;

  const drawSeries = (vals: number[], maxVal: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    vals.forEach((v, idx) => {
      const x = xFor(idx);
      const y = padT + (1 - v / maxVal) * plotH;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    vals.forEach((v, idx) => {
      const x = xFor(idx);
      const y = padT + (1 - v / maxVal) * plotH;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  };

  drawSeries(
    timeline.map((t) => t.units.Sqmt.cumulativeAchieved),
    maxSqmt,
    '#059669'
  );
  drawSeries(
    timeline.map((t) => t.units.Cum.cumulativeAchieved),
    maxCum,
    '#0284C7'
  );
  drawSeries(
    timeline.map((t) => t.units.MT.cumulativeAchieved),
    maxMt,
    '#D97706'
  );

  // X Labels (sample up to 8 dates)
  const step = Math.max(1, Math.ceil(timeline.length / 8));
  ctx.fillStyle = '#334155';
  ctx.font = '10px monospace';
  ctx.textAlign = 'center';
  timeline.forEach((t, idx) => {
    if (idx % step === 0 || idx === timeline.length - 1) {
      ctx.fillText(t.workDate.slice(5), xFor(idx), height - 24);
    }
  });
  ctx.textAlign = 'left';

  // Legend
  ctx.fillStyle = '#059669';
  ctx.fillRect(padL, height - 14, 10, 6);
  ctx.fillStyle = '#0F172A';
  ctx.fillText(`Sqmt (Max ${maxSqmt.toFixed(1)})`, padL + 14, height - 8);

  ctx.fillStyle = '#0284C7';
  ctx.fillRect(padL + 180, height - 14, 10, 6);
  ctx.fillStyle = '#0F172A';
  ctx.fillText(`Cum (Max ${maxCum.toFixed(1)})`, padL + 194, height - 8);

  ctx.fillStyle = '#D97706';
  ctx.fillRect(padL + 360, height - 14, 10, 6);
  ctx.fillStyle = '#0F172A';
  ctx.fillText(`MT (Max ${maxMt.toFixed(1)})`, padL + 374, height - 8);

  return canvas.toDataURL('image/png');
}
