import { BfhlActivity } from '../types/bfhl';
import { formatChainagePlus, formatQty, roundQty } from './formatters';

export const BFHL_DEFAULT_AREA_WIDTH_M = 3.5;

/**
 * Parses chainage input into canonical integer metres.
 * Supports:
 * - Metre inputs directly: "192000", "193000", "191700" -> 192000, 193000, 191700 (NEVER multiplied by 1000)
 * - Plus format: "192+000", "Ch. 192+000" -> 192000
 * - Decimal km format (< 1000 with decimal point): "191.700", "192.000" -> 191700, 192000
 */
export function parseChainageInputToMetres(rawStr: string): number | null {
  if (typeof rawStr !== 'string') return null;
  const cleaned = rawStr
    .trim()
    .replace(/^(ch\.?|km)\s*/i, '')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return null;

  // Reject negative sign
  if (cleaned.startsWith('-')) return null;

  // km+m format e.g. 192+000
  const plusMatch = /^(\d+)\+(\d{1,3})$/.exec(cleaned);
  if (plusMatch) {
    const km = Number(plusMatch[1]);
    const rem = Number(plusMatch[2]);
    if (!Number.isFinite(km) || !Number.isFinite(rem) || rem < 0 || rem >= 1000) {
      return null;
    }
    return km * 1000 + rem;
  }

  // Strictly numeric check
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;

  // Bare integers or numbers >= 1000 represent canonical metres directly (e.g. 192000 -> 192000 m)
  if (!cleaned.includes('.') || n >= 1000) {
    return Math.round(n);
  }

  // Decimal values < 1000 (e.g. "191.700") represent kilometres
  return Math.round(n * 1000);
}

export function metresToCanonicalInput(metres: number | null | undefined): string {
  if (typeof metres !== 'number' || !Number.isFinite(metres)) return '';
  return String(Math.round(metres));
}

export interface ChainageRangeEvaluation {
  fromM: number | null;
  toM: number | null;
  absLengthM: number;
  isForwardValid: boolean;
  isOutOfCorridor: boolean;
  isZeroOrNegativeLength: boolean;
  isValidRange: boolean;
  fromFormatted: string;
  toFormatted: string;
  errorMessage: string | null;
}

export function evaluateChainageRange(
  fromStr: string,
  toStr: string,
  corridorMinM: number = 191700,
  corridorMaxM: number = 292300
): ChainageRangeEvaluation {
  const fromM = parseChainageInputToMetres(fromStr);
  const toM = parseChainageInputToMetres(toStr);

  const hasFromRaw = fromStr.trim() !== '';
  const hasToRaw = toStr.trim() !== '';

  const fromFormatted = fromM !== null ? `Ch. ${formatChainagePlus(fromM)}` : '—';
  const toFormatted = toM !== null ? `Ch. ${formatChainagePlus(toM)}` : '—';

  if ((hasFromRaw && fromM === null) || (hasToRaw && toM === null)) {
    return {
      fromM,
      toM,
      absLengthM: 0,
      isForwardValid: false,
      isOutOfCorridor: false,
      isZeroOrNegativeLength: false,
      isValidRange: false,
      fromFormatted,
      toFormatted,
      errorMessage: 'Invalid chainage format. Enter metres (e.g. 192000) or Ch. format (e.g. 192+000).',
    };
  }

  if (fromM === null || toM === null) {
    return {
      fromM,
      toM,
      absLengthM: 0,
      isForwardValid: false,
      isOutOfCorridor: false,
      isZeroOrNegativeLength: false,
      isValidRange: false,
      fromFormatted,
      toFormatted,
      errorMessage: null,
    };
  }

  const absLengthM = Math.abs(toM - fromM);
  const fromOut = fromM < corridorMinM || fromM > corridorMaxM;
  const toOut = toM < corridorMinM || toM > corridorMaxM;
  const isOutOfCorridor = fromOut || toOut;
  const isZeroOrNegativeLength = toM <= fromM;
  const isForwardValid = toM > fromM;

  let errorMessage: string | null = null;
  if (isOutOfCorridor) {
    errorMessage = `Out-of-corridor chainage: Both From (${fromFormatted}) and To (${toFormatted}) must lie within Ch. ${formatChainagePlus(corridorMinM)} (${corridorMinM.toLocaleString('en-IN')} m) to Ch. ${formatChainagePlus(corridorMaxM)} (${corridorMaxM.toLocaleString('en-IN')} m).`;
  } else if (isZeroOrNegativeLength) {
    errorMessage =
      toM === fromM
        ? 'Invalid Chainage Range: Zero-length work entries are not allowed (To Chainage must be greater than From Chainage).'
        : 'Invalid Chainage Range: Negative length is not allowed (To Chainage must be strictly greater than From Chainage).';
  }

  return {
    fromM,
    toM,
    absLengthM,
    isForwardValid,
    isOutOfCorridor,
    isZeroOrNegativeLength,
    isValidRange: !isOutOfCorridor && isForwardValid && absLengthM > 0,
    fromFormatted,
    toFormatted,
    errorMessage,
  };
}

/**
 * Default width:
 * - For AREA_L_W activities without an explicit confirmed hintWidthM, default to 3.5 m (editable).
 * - Never force 3.5 m on VOLUME_L_W_D or DIRECT_QTY activities.
 * - Never invent/prefill unconfirmed hint widths for PENDING_CONFIRMATION activities.
 */
export function getDefaultWidthStrForActivity(act: BfhlActivity | null | undefined): string {
  if (!act || !act.requiresWidth) return '';
  if (act.measurementFormula === 'AREA_L_W') {
    if (act.measurementRuleStatus === 'CONFIRMED_BY_BOQ' && act.hintWidthM && act.hintWidthM > 0) {
      return String(act.hintWidthM);
    }
    return String(BFHL_DEFAULT_AREA_WIDTH_M);
  }
  if (act.measurementRuleStatus === 'CONFIRMED_BY_BOQ' && act.hintWidthM && act.hintWidthM > 0) {
    return String(act.hintWidthM);
  }
  return '';
}

/**
 * Default depth:
 * - Only prefill hintDepthM when measurementRuleStatus === 'CONFIRMED_BY_BOQ' (e.g. BC PMB 0.030m).
 * - Never invent depth/thickness for PENDING_CONFIRMATION activities.
 */
export function getDefaultDepthStrForActivity(act: BfhlActivity | null | undefined): string {
  if (!act || !act.requiresDepth) return '';
  if (act.measurementRuleStatus === 'CONFIRMED_BY_BOQ' && act.hintDepthM && act.hintDepthM > 0) {
    return String(act.hintDepthM);
  }
  return '';
}

export interface WorkQuantityComputation {
  quantity: number | null;
  explanation: string;
  isAutoFormulaApplied: boolean;
  isPendingRuleWarning: boolean;
  usesManualEntry: boolean;
}

export function computeWorkEntryQuantity(
  act: BfhlActivity | null | undefined,
  params: {
    lengthM: number;
    widthM?: number | null;
    depthM?: number | null;
    enteredQty?: number | null;
  }
): WorkQuantityComputation {
  if (!act) {
    return {
      quantity: null,
      explanation: '',
      isAutoFormulaApplied: false,
      isPendingRuleWarning: false,
      usesManualEntry: false,
    };
  }

  const { lengthM, widthM, depthM, enteredQty } = params;
  const isPending = act.measurementRuleStatus === 'PENDING_CONFIRMATION';

  if (act.measurementFormula === 'DIRECT_QTY') {
    if (typeof enteredQty === 'number' && Number.isFinite(enteredQty) && enteredQty >= 0) {
      const q = roundQty(enteredQty, act.unit);
      return {
        quantity: q,
        explanation: `Direct entered quantity: ${formatQty(q, act.unit)} ${act.unit}`,
        isAutoFormulaApplied: false,
        isPendingRuleWarning: isPending,
        usesManualEntry: true,
      };
    }
    return {
      quantity: null,
      explanation: `Direct quantity entry (${act.unit})`,
      isAutoFormulaApplied: false,
      isPendingRuleWarning: isPending,
      usesManualEntry: true,
    };
  }

  if (act.measurementFormula === 'AREA_L_W') {
    if (lengthM > 0 && typeof widthM === 'number' && Number.isFinite(widthM) && widthM > 0) {
      const q = roundQty(lengthM * widthM, act.unit);
      return {
        quantity: q,
        explanation: `${formatQty(lengthM)} m × ${widthM} m = ${formatQty(q, act.unit)} ${act.unit}`,
        isAutoFormulaApplied: true,
        isPendingRuleWarning: isPending,
        usesManualEntry: false,
      };
    }
    return {
      quantity: null,
      explanation: `Length (m) × Width (m) = ${act.unit}`,
      isAutoFormulaApplied: false,
      isPendingRuleWarning: isPending,
      usesManualEntry: false,
    };
  }

  // VOLUME_L_W_D
  // Enforce: Use automatic Length × Width × Depth formula ONLY when BOQ rule is CONFIRMED_BY_BOQ.
  // When PENDING_CONFIRMATION: do not invent/assume an automatic formula; require manual entered quantity
  // OR explicit user-entered dimensions preview if all 3 positive inputs are supplied.
  if (isPending) {
    const hasAllUserDims =
      lengthM > 0 &&
      typeof widthM === 'number' &&
      Number.isFinite(widthM) &&
      widthM > 0 &&
      typeof depthM === 'number' &&
      Number.isFinite(depthM) &&
      depthM > 0;

    if (typeof enteredQty === 'number' && Number.isFinite(enteredQty) && enteredQty >= 0) {
      const q = roundQty(enteredQty, act.unit);
      return {
        quantity: q,
        explanation: `Manual verified quantity (rule pending BOQ confirmation): ${formatQty(q, act.unit)} ${act.unit}`,
        isAutoFormulaApplied: false,
        isPendingRuleWarning: true,
        usesManualEntry: true,
      };
    }

    if (hasAllUserDims) {
      const q = roundQty(lengthM * widthM! * depthM!, act.unit);
      return {
        quantity: q,
        explanation: `Explicit dimensions preview (rule pending confirmation): ${formatQty(lengthM)} m × ${widthM} m × ${depthM} m = ${formatQty(q, act.unit)} ${act.unit}`,
        isAutoFormulaApplied: false,
        isPendingRuleWarning: true,
        usesManualEntry: false,
      };
    }

    return {
      quantity: null,
      explanation: `BOQ measurement rule pending confirmation — enter verified quantity (${act.unit}) or all site dimensions explicitly.`,
      isAutoFormulaApplied: false,
      isPendingRuleWarning: true,
      usesManualEntry: true,
    };
  }

  // CONFIRMED_BY_BOQ VOLUME_L_W_D (e.g. BC PMB)
  if (
    lengthM > 0 &&
    typeof widthM === 'number' &&
    Number.isFinite(widthM) &&
    widthM > 0 &&
    typeof depthM === 'number' &&
    Number.isFinite(depthM) &&
    depthM > 0
  ) {
    const q = roundQty(lengthM * widthM * depthM, act.unit);
    return {
      quantity: q,
      explanation: `${formatQty(lengthM)} m × ${widthM} m × ${depthM} m = ${formatQty(q, act.unit)} ${act.unit}`,
      isAutoFormulaApplied: true,
      isPendingRuleWarning: false,
      usesManualEntry: false,
    };
  }

  return {
    quantity: null,
    explanation: `Length (m) × Width (m) × Depth (m) = ${act.unit}`,
    isAutoFormulaApplied: false,
    isPendingRuleWarning: false,
    usesManualEntry: false,
  };
}
