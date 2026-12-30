import {
  BfhlActivity,
  DailyWorkEntry,
  RfiChainageComparisonResult,
  RfiComparisonStatus,
  RfiSideComparisonResult,
} from '../types/bfhl';
import { formatChainagePlus } from './formatters';

export interface RfiComparisonEvaluation {
  status: RfiComparisonStatus;
  statusLabel: string;
  chainageResult: RfiChainageComparisonResult;
  sideResult: RfiSideComparisonResult;
  activityMatched: boolean | null;
  requiresConfirmation: boolean;
  warnings: string[];
}

export const COMPARISON_STATUS_META: Record<
  RfiComparisonStatus,
  { label: string; badgeClass: string }
> = {
  RFI_DETAILS_MATCHED: {
    label: 'RFI Details Matched',
    badgeClass: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
  },
  RFI_CHAINAGE_PARTIALLY_MATCHED: {
    label: 'RFI Chainage Partially Matched',
    badgeClass: 'bg-amber-500/20 border-amber-500/40 text-amber-300',
  },
  RFI_CHAINAGE_MISMATCH: {
    label: 'RFI Chainage Mismatch',
    badgeClass: 'bg-rose-500/20 border-rose-500/45 text-rose-300',
  },
  RFI_SIDE_MISMATCH: {
    label: 'RFI Side Mismatch',
    badgeClass: 'bg-rose-500/20 border-rose-500/45 text-rose-300',
  },
  RFI_DETAILS_NEED_VERIFICATION: {
    label: 'RFI Details Need Verification',
    badgeClass: 'bg-amber-500/20 border-amber-500/40 text-amber-300',
  },
  NOT_APPLICABLE: {
    label: 'Unlinked / Standalone RFI',
    badgeClass: 'bg-slate-500/20 border-slate-500/40 text-slate-300',
  },
};

export function evaluateRfiAgainstWorkEntry(params: {
  rfiFromChainageM: number | null;
  rfiToChainageM: number | null;
  rfiSide: 'LHS' | 'RHS' | 'BOTH' | '';
  rfiActivityId: string;
  targetWorkEntry: Pick<
    DailyWorkEntry,
    '_id' | 'activityId' | 'activityShortName' | 'boqSNo' | 'fromChainageM' | 'toChainageM' | 'side'
  >;
  activities?: BfhlActivity[];
}): RfiComparisonEvaluation {
  const eFrom = Math.min(params.targetWorkEntry.fromChainageM, params.targetWorkEntry.toChainageM);
  const eTo = Math.max(params.targetWorkEntry.fromChainageM, params.targetWorkEntry.toChainageM);
  const eSide = String(params.targetWorkEntry.side || '').trim().toUpperCase();
  const warnings: string[] = [];

  let chainageResult: RfiChainageComparisonResult = 'NOT_COMPARABLE';
  if (
    params.rfiFromChainageM !== null &&
    params.rfiToChainageM !== null &&
    Number.isFinite(params.rfiFromChainageM) &&
    Number.isFinite(params.rfiToChainageM)
  ) {
    const rFrom = Math.min(params.rfiFromChainageM, params.rfiToChainageM);
    const rTo = Math.max(params.rfiFromChainageM, params.rfiToChainageM);
    if (rFrom === eFrom && rTo === eTo) {
      chainageResult = 'EXACT_MATCH';
    } else if (rFrom <= eFrom && rTo >= eTo) {
      chainageResult = 'COVERED_BY_RFI';
    } else if (Math.max(rFrom, eFrom) < Math.min(rTo, eTo)) {
      chainageResult = 'PARTIAL_OVERLAP';
      warnings.push(
        `Work entry (Ch. ${formatChainagePlus(eFrom)}–${formatChainagePlus(eTo)}) extends outside RFI stretch (Ch. ${formatChainagePlus(rFrom)}–${formatChainagePlus(rTo)}).`
      );
    } else {
      chainageResult = 'OUTSIDE_RFI_RANGE';
      warnings.push(
        `Work entry (Ch. ${formatChainagePlus(eFrom)}–${formatChainagePlus(eTo)}) falls completely outside RFI chainage (Ch. ${formatChainagePlus(rFrom)}–${formatChainagePlus(rTo)}).`
      );
    }
  } else {
    warnings.push('Enter valid RFI From & To Chainage to verify range coverage.');
  }

  let sideResult: RfiSideComparisonResult = 'NOT_COMPARABLE';
  if (params.rfiSide) {
    if (params.rfiSide === eSide) {
      sideResult = 'MATCHED';
    } else if (params.rfiSide === 'BOTH') {
      sideResult = 'COVERED_BY_BOTH';
    } else {
      sideResult = 'MISMATCH';
      warnings.push(
        `Carriageway side mismatch: Daily entry is ${eSide}, while RFI states ${params.rfiSide}.`
      );
    }
  } else {
    warnings.push('Select RFI Side (LHS / RHS / BOTH) to verify against the daily work entry.');
  }

  let activityMatched: boolean | null = null;
  if (params.rfiActivityId) {
    activityMatched = params.rfiActivityId === params.targetWorkEntry.activityId;
    if (!activityMatched) {
      const rfiActName =
        params.activities?.find((a) => a._id === params.rfiActivityId)?.shortName || 'Different activity';
      warnings.push(
        `Activity differs: Daily entry is "${params.targetWorkEntry.activityShortName}", while RFI selected "${rfiActName}".`
      );
    }
  } else {
    warnings.push('Select the matched BFHL BOQ activity on the RFI for verification.');
  }

  let status: RfiComparisonStatus = 'RFI_DETAILS_MATCHED';
  if (chainageResult === 'OUTSIDE_RFI_RANGE') {
    status = 'RFI_CHAINAGE_MISMATCH';
  } else if (sideResult === 'MISMATCH') {
    status = 'RFI_SIDE_MISMATCH';
  } else if (chainageResult === 'PARTIAL_OVERLAP') {
    status = 'RFI_CHAINAGE_PARTIALLY_MATCHED';
  } else if (
    chainageResult === 'NOT_COMPARABLE' ||
    sideResult === 'NOT_COMPARABLE' ||
    activityMatched !== true
  ) {
    status = 'RFI_DETAILS_NEED_VERIFICATION';
  }

  return {
    status,
    statusLabel: COMPARISON_STATUS_META[status].label,
    chainageResult,
    sideResult,
    activityMatched,
    requiresConfirmation: status !== 'RFI_DETAILS_MATCHED',
    warnings,
  };
}
