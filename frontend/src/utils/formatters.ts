import { ActivityUnit, MeasurementFormula } from '../types/bfhl';

export function formatChainageKm(metres: number | null | undefined): string {
  if (typeof metres !== 'number' || !Number.isFinite(metres)) return '—';
  return `${(metres / 1000).toFixed(3)} km`;
}

export function formatChainagePlus(metres: number | null | undefined): string {
  if (typeof metres !== 'number' || !Number.isFinite(metres)) return '—';
  const safe = Math.max(0, Math.round(metres));
  const km = Math.floor(safe / 1000);
  const m = Math.abs(safe % 1000);
  return `${km}+${String(m).padStart(3, '0')}`;
}

export function kmInputToMetres(kmStr: string): number | null {
  if (!kmStr || kmStr.trim() === '') return null;
  const cleaned = kmStr.trim().replace(/^(ch\.?|km)\s*/i, '').replace(/,/g, '').trim();
  const plusMatch = /^(\d+)\+(\d{1,3})$/.exec(cleaned);
  if (plusMatch) {
    const km = Number(plusMatch[1]);
    const rem = Number(plusMatch[2]);
    if (!Number.isFinite(km) || !Number.isFinite(rem) || rem < 0 || rem >= 1000) return null;
    return km * 1000 + rem;
  }
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  if (!cleaned.includes('.') || n >= 1000) return Math.round(n);
  return Math.round(n * 1000);
}

export function metresToKmInput(metres: number | null | undefined): string {
  if (typeof metres !== 'number' || !Number.isFinite(metres)) return '';
  return (metres / 1000).toFixed(3);
}

export function getPrecisionForUnit(unit: ActivityUnit): number {
  return unit === 'Cum' || unit === 'MT' ? 3 : 2;
}

export function roundQty(val: number, unit: ActivityUnit): number {
  const decimals = getPrecisionForUnit(unit);
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

export function computeQuantityClient(params: {
  formula: MeasurementFormula;
  unit: ActivityUnit;
  lengthM: number;
  widthM?: number | null;
  depthM?: number | null;
  enteredQty?: number | null;
}): { quantity: number | null; explanation: string } {
  const { formula, unit, lengthM, widthM, depthM, enteredQty } = params;

  if (formula === 'DIRECT_QTY') {
    if (typeof enteredQty === 'number' && Number.isFinite(enteredQty) && enteredQty >= 0) {
      return {
        quantity: roundQty(enteredQty, unit),
        explanation: `Direct entered quantity: ${roundQty(enteredQty, unit)} ${unit}`,
      };
    }
    return { quantity: null, explanation: `Direct quantity entry (${unit})` };
  }

  if (formula === 'AREA_L_W') {
    if (lengthM > 0 && typeof widthM === 'number' && widthM > 0) {
      const q = roundQty(lengthM * widthM, unit);
      return {
        quantity: q,
        explanation: `${formatQty(lengthM)} m × ${widthM} m = ${formatQty(q, unit)} ${unit}`,
      };
    }
    return { quantity: null, explanation: `Length (m) × Width (m) = ${unit}` };
  }

  if (lengthM > 0 && typeof widthM === 'number' && widthM > 0 && typeof depthM === 'number' && depthM > 0) {
    const q = roundQty(lengthM * widthM * depthM, unit);
    return {
      quantity: q,
      explanation: `${formatQty(lengthM)} m × ${widthM} m × ${depthM} m = ${formatQty(q, unit)} ${unit}`,
    };
  }
  return { quantity: null, explanation: `Length (m) × Width (m) × Depth (m) = ${unit}` };
}

export function formatQty(val: number | null | undefined, unit?: ActivityUnit): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  const maxFrac = unit === 'Sqmt' ? 2 : 3;
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  });
}

export function getTodayIstDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function formatInr(amount: number | null | undefined, decimals = 2): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}
