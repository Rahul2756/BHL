import { ActivityUnit, MeasurementFormula } from '../data/bfhlBoqSeed';

export interface QuantityCalculationInput {
  formula: MeasurementFormula;
  unit: ActivityUnit;
  lengthM?: number | null;
  widthM?: number | null;
  depthM?: number | null;
  enteredQty?: number | null;
}

export interface QuantityCalculationResult {
  quantity: number | null;
  formulaText: string;
  precision: number;
}

export function roundToPrecision(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function getPrecisionForUnit(unit: ActivityUnit): number {
  switch (unit) {
    case 'Cum':
    case 'MT':
      return 3;
    case 'Sqmt':
    default:
      return 2;
  }
}

export function calculateActivityQuantity(
  input: QuantityCalculationInput
): QuantityCalculationResult {
  const precision = getPrecisionForUnit(input.unit);
  const length = typeof input.lengthM === 'number' && Number.isFinite(input.lengthM) ? input.lengthM : 0;
  const width = typeof input.widthM === 'number' && Number.isFinite(input.widthM) ? input.widthM : 0;
  const depth = typeof input.depthM === 'number' && Number.isFinite(input.depthM) ? input.depthM : 0;

  if (input.formula === 'DIRECT_QTY') {
    const qty =
      typeof input.enteredQty === 'number' && Number.isFinite(input.enteredQty) && input.enteredQty >= 0
        ? roundToPrecision(input.enteredQty, precision)
        : null;
    return {
      quantity: qty,
      formulaText: `Entered Quantity (${input.unit})`,
      precision,
    };
  }

  if (input.formula === 'AREA_L_W') {
    if (length > 0 && width > 0) {
      const qty = roundToPrecision(length * width, precision);
      return {
        quantity: qty,
        formulaText: `${length} m × ${width} m = ${qty} ${input.unit}`,
        precision,
      };
    }
    return {
      quantity: null,
      formulaText: `Length (m) × Width (m) = ${input.unit}`,
      precision,
    };
  }

  // VOLUME_L_W_D
  if (length > 0 && width > 0 && depth > 0) {
    const qty = roundToPrecision(length * width * depth, precision);
    return {
      quantity: qty,
      formulaText: `${length} m × ${width} m × ${depth} m = ${qty} ${input.unit}`,
      precision,
    };
  }

  return {
    quantity: null,
    formulaText: `Length (m) × Width (m) × Depth (m) = ${input.unit}`,
    precision,
  };
}

export function formatChainageKmText(metres: number): string {
  const safeM = Math.max(0, Math.round(metres));
  const km = Math.floor(safeM / 1000);
  const rem = Math.abs(safeM % 1000);
  return `${km}+${String(rem).padStart(3, '0')}`;
}
