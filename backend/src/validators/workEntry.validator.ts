import mongoose from 'mongoose';
import {
  BFHL_CORRIDOR_MIN_CHAINAGE_M,
  BFHL_CORRIDOR_MAX_CHAINAGE_M,
} from '../models/DailyWorkEntry';

export interface CreateWorkEntryInput {
  projectId?: string;
  rfiId?: string;
  workDate: string;
  activityId: string;
  side: string;
  lane: string;
  fromChainageM: number;
  toChainageM: number;
  widthM?: number | null;
  depthM?: number | null;
  plannedQty?: number;
  plannedRemarks?: string;
  achievedToday?: number;
  actualFromChainageM?: number | null;
  actualToChainageM?: number | null;
  actualWidthM?: number | null;
  actualDepthM?: number | null;
  actualAchievedQty?: number | null;
  actualRemarks?: string;
  entryStage?: 'BEFORE' | 'COMPLETED';
  status?: 'PLANNED' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'PENDING';
  remarks?: string;
  gpsCoordinates?: { latitude: number; longitude: number } | null;
}

export interface UpdateWorkEntryInput {
  workDate?: string;
  activityId?: string;
  side?: string;
  lane?: string;
  fromChainageM?: number;
  toChainageM?: number;
  widthM?: number | null;
  depthM?: number | null;
  plannedFromChainageM?: number;
  plannedToChainageM?: number;
  plannedWidthM?: number | null;
  plannedDepthM?: number | null;
  plannedQty?: number;
  plannedRemarks?: string;
  actualFromChainageM?: number | null;
  actualToChainageM?: number | null;
  actualWidthM?: number | null;
  actualDepthM?: number | null;
  actualAchievedQty?: number | null;
  achievedToday?: number;
  actualRemarks?: string;
  entryStage?: 'BEFORE' | 'COMPLETED';
  status?: 'PLANNED' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'PENDING';
  remarks?: string;
  gpsCoordinates?: { latitude: number; longitude: number } | null;
  editReason: string;
}

export interface ValidationResult<T> {
  isValid: boolean;
  error?: string;
  data?: T;
}

export function isValidDateString(dateStr: string): boolean {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function parseChainageToMetres(rawVal: any): number | null {
  if (rawVal === undefined || rawVal === null || rawVal === '') return null;
  if (typeof rawVal === 'string') {
    const cleaned = rawVal.trim().replace(/^(ch\.?|km)\s*/i, '').replace(/,/g, '').trim();
    if (!cleaned || cleaned.startsWith('-')) return null;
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
  const n = Number(rawVal);
  if (!Number.isFinite(n) || n < 0) return null;
  // Accept integer metres directly (>= 1000) or km (< 1000)
  return n < 1000 ? Math.round(n * 1000) : Math.round(n);
}

export function validateCreateWorkEntryInput(body: any): ValidationResult<CreateWorkEntryInput> {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body must be a JSON object.' };
  }

  if (!body.workDate || !isValidDateString(body.workDate)) {
    return {
      isValid: false,
      error: 'Business workDate is required in YYYY-MM-DD format.',
    };
  }

  if (!body.activityId || !mongoose.Types.ObjectId.isValid(body.activityId)) {
    return { isValid: false, error: 'A valid activity selection is required.' };
  }

  if (body.projectId && !mongoose.Types.ObjectId.isValid(body.projectId)) {
    return { isValid: false, error: 'projectId must be a valid ObjectId.' };
  }

  if (body.rfiId && !mongoose.Types.ObjectId.isValid(body.rfiId)) {
    return { isValid: false, error: 'rfiId must be a valid ObjectId.' };
  }

  if (typeof body.side !== 'string' || body.side.trim().length === 0) {
    return { isValid: false, error: 'Please select a valid side.' };
  }

  if (typeof body.lane !== 'string' || body.lane.trim().length === 0) {
    return { isValid: false, error: 'Please select a valid lane.' };
  }

  const fromM = parseChainageToMetres(body.fromChainageM ?? body.plannedFromChainageM);
  const toM = parseChainageToMetres(body.toChainageM ?? body.plannedToChainageM);

  if (fromM === null || toM === null) {
    return { isValid: false, error: 'Both Chainage From and Chainage To are required.' };
  }

  if (fromM < BFHL_CORRIDOR_MIN_CHAINAGE_M || fromM > BFHL_CORRIDOR_MAX_CHAINAGE_M) {
    return {
      isValid: false,
      error: `Invalid Chainage From (${(fromM / 1000).toFixed(3)} km). Must be within BFHL corridor (${(BFHL_CORRIDOR_MIN_CHAINAGE_M / 1000).toFixed(3)} km to ${(BFHL_CORRIDOR_MAX_CHAINAGE_M / 1000).toFixed(3)} km).`,
    };
  }

  if (toM < BFHL_CORRIDOR_MIN_CHAINAGE_M || toM > BFHL_CORRIDOR_MAX_CHAINAGE_M) {
    return {
      isValid: false,
      error: `Invalid Chainage To (${(toM / 1000).toFixed(3)} km). Must be within BFHL corridor (${(BFHL_CORRIDOR_MIN_CHAINAGE_M / 1000).toFixed(3)} km to ${(BFHL_CORRIDOR_MAX_CHAINAGE_M / 1000).toFixed(3)} km).`,
    };
  }

  if (toM <= fromM) {
    return {
      isValid: false,
      error: `Invalid chainage range: Chainage To (${(toM / 1000).toFixed(3)} km) must be strictly greater than Chainage From (${(fromM / 1000).toFixed(3)} km).`,
    };
  }

  let widthM: number | null = null;
  const rawWidth = body.plannedWidthM ?? body.widthM;
  if (rawWidth !== undefined && rawWidth !== null && rawWidth !== '') {
    const w = Number(rawWidth);
    if (!Number.isFinite(w) || w <= 0) {
      return { isValid: false, error: 'Width must be a positive number greater than 0.' };
    }
    widthM = Math.round(w * 1000) / 1000;
  }

  let depthM: number | null = null;
  const rawDepth = body.plannedDepthM ?? body.depthM;
  if (rawDepth !== undefined && rawDepth !== null && rawDepth !== '') {
    const d = Number(rawDepth);
    if (!Number.isFinite(d) || d <= 0) {
      return { isValid: false, error: 'Depth must be a positive number greater than 0.' };
    }
    depthM = Math.round(d * 10000) / 10000;
  }

  let plannedQty: number | undefined;
  if (body.plannedQty !== undefined && body.plannedQty !== null && body.plannedQty !== '') {
    const pq = Number(body.plannedQty);
    if (!Number.isFinite(pq) || pq <= 0) {
      return { isValid: false, error: 'Planned quantity must be a positive number greater than 0.' };
    }
    plannedQty = pq;
  }

  const remarks =
    typeof body.plannedRemarks === 'string'
      ? body.plannedRemarks.trim()
      : typeof body.remarks === 'string'
      ? body.remarks.trim()
      : '';
  if (remarks.length > 500) {
    return { isValid: false, error: 'Remarks cannot exceed 500 characters.' };
  }

  let gpsCoordinates: { latitude: number; longitude: number } | null = null;
  if (body.gpsCoordinates) {
    const lat = Number(body.gpsCoordinates.latitude);
    const lon = Number(body.gpsCoordinates.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return { isValid: false, error: 'gpsCoordinates must contain valid latitude and longitude.' };
    }
    gpsCoordinates = { latitude: lat, longitude: lon };
  }

  const status: 'PLANNED' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'PENDING' =
    body.status && ['PLANNED', 'PARTIALLY_COMPLETED', 'COMPLETED', 'PENDING'].includes(body.status)
      ? body.status
      : body.entryStage === 'COMPLETED'
      ? 'COMPLETED'
      : 'PLANNED';

  const entryStage: 'BEFORE' | 'COMPLETED' = status === 'PLANNED' ? 'BEFORE' : 'COMPLETED';

  return {
    isValid: true,
    data: {
      projectId: body.projectId,
      rfiId: body.rfiId ? String(body.rfiId).trim() : undefined,
      workDate: body.workDate,
      activityId: body.activityId,
      side: body.side.trim(),
      lane: body.lane.trim(),
      fromChainageM: fromM,
      toChainageM: toM,
      widthM,
      depthM,
      plannedQty,
      plannedRemarks: remarks,
      remarks,
      entryStage,
      status,
      gpsCoordinates,
    },
  };
}

export function validateUpdateWorkEntryInput(body: any): ValidationResult<UpdateWorkEntryInput> {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body must be a JSON object.' };
  }

  let editReason = typeof body.editReason === 'string' ? body.editReason.trim() : '';
  const isCompletingEveningWork =
    body.entryStage === 'COMPLETED' && body.isGeneralEdit !== true && !editReason;

  if (isCompletingEveningWork) {
    editReason = 'Evening actual work submission against morning plan';
  } else if (!editReason) {
    return { isValid: false, error: 'An edit reason is mandatory when modifying a work entry.' };
  } else if (editReason.length < 5) {
    return {
      isValid: false,
      error: 'Edit reason must contain at least 5 characters explaining the change.',
    };
  } else if (editReason.length > 500) {
    return { isValid: false, error: 'Edit reason cannot exceed 500 characters.' };
  }

  const forbiddenFields = [
    '_id',
    'id',
    'teamLeadId',
    'createdById',
    'projectId',
    'editCount',
    'lastEditedById',
    'lastEditedAt',
    'createdAt',
    'updatedAt',
  ];
  for (const field of forbiddenFields) {
    if (field in body) {
      return { isValid: false, error: `Modifying protected field "${field}" is not allowed.` };
    }
  }

  const output: UpdateWorkEntryInput = { editReason };

  if (body.workDate !== undefined) {
    if (!isValidDateString(body.workDate)) {
      return { isValid: false, error: 'workDate must follow YYYY-MM-DD format.' };
    }
    output.workDate = body.workDate;
  }

  if (body.activityId !== undefined) {
    if (!mongoose.Types.ObjectId.isValid(body.activityId)) {
      return { isValid: false, error: 'Invalid activityId.' };
    }
    output.activityId = body.activityId;
  }

  if (body.side !== undefined) {
    if (typeof body.side !== 'string' || !body.side.trim()) {
      return { isValid: false, error: 'Please select a valid side.' };
    }
    output.side = body.side.trim();
  }

  if (body.lane !== undefined) {
    if (typeof body.lane !== 'string' || !body.lane.trim()) {
      return { isValid: false, error: 'Please select a valid lane.' };
    }
    output.lane = body.lane.trim();
  }

  if (body.status !== undefined) {
    if (!['PLANNED', 'PARTIALLY_COMPLETED', 'COMPLETED', 'PENDING'].includes(body.status)) {
      return { isValid: false, error: 'Invalid work status.' };
    }
    output.status = body.status;
  }

  if (body.entryStage !== undefined) {
    if (!['BEFORE', 'COMPLETED'].includes(body.entryStage)) {
      return { isValid: false, error: 'entryStage must be BEFORE or COMPLETED.' };
    }
    output.entryStage = body.entryStage;
  }

  const validateChainageVal = (raw: any, label: string): number | string => {
    const m = parseChainageToMetres(raw);
    if (m === null || m < BFHL_CORRIDOR_MIN_CHAINAGE_M || m > BFHL_CORRIDOR_MAX_CHAINAGE_M) {
      return `${label} must be within BFHL corridor (${(BFHL_CORRIDOR_MIN_CHAINAGE_M / 1000).toFixed(3)} km to ${(BFHL_CORRIDOR_MAX_CHAINAGE_M / 1000).toFixed(3)} km).`;
    }
    return m;
  };

  if (body.fromChainageM !== undefined) {
    const res = validateChainageVal(body.fromChainageM, 'fromChainageM');
    if (typeof res === 'string') return { isValid: false, error: res };
    output.fromChainageM = res;
  }
  if (body.toChainageM !== undefined) {
    const res = validateChainageVal(body.toChainageM, 'toChainageM');
    if (typeof res === 'string') return { isValid: false, error: res };
    output.toChainageM = res;
  }
  if (body.plannedFromChainageM !== undefined) {
    const res = validateChainageVal(body.plannedFromChainageM, 'plannedFromChainageM');
    if (typeof res === 'string') return { isValid: false, error: res };
    output.plannedFromChainageM = res;
  }
  if (body.plannedToChainageM !== undefined) {
    const res = validateChainageVal(body.plannedToChainageM, 'plannedToChainageM');
    if (typeof res === 'string') return { isValid: false, error: res };
    output.plannedToChainageM = res;
  }

  if (body.actualFromChainageM !== undefined) {
    if (body.actualFromChainageM === null || body.actualFromChainageM === '') {
      output.actualFromChainageM = null;
    } else {
      const res = validateChainageVal(body.actualFromChainageM, 'Actual Chainage From');
      if (typeof res === 'string') return { isValid: false, error: res };
      output.actualFromChainageM = res;
    }
  }
  if (body.actualToChainageM !== undefined) {
    if (body.actualToChainageM === null || body.actualToChainageM === '') {
      output.actualToChainageM = null;
    } else {
      const res = validateChainageVal(body.actualToChainageM, 'Actual Chainage To');
      if (typeof res === 'string') return { isValid: false, error: res };
      output.actualToChainageM = res;
    }
  }

  if (
    typeof output.actualFromChainageM === 'number' &&
    typeof output.actualToChainageM === 'number' &&
    output.actualToChainageM <= output.actualFromChainageM
  ) {
    return {
      isValid: false,
      error: 'Invalid chainage range: Actual Chainage To must be strictly greater than Actual Chainage From.',
    };
  }

  const checkPosOpt = (raw: any, field: string): number | null | string => {
    if (raw === null || raw === '') return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return `${field} must be a positive number greater than 0.`;
    return Math.round(n * 10000) / 10000;
  };

  if (body.widthM !== undefined) {
    const r = checkPosOpt(body.widthM, 'Width');
    if (typeof r === 'string') return { isValid: false, error: r };
    output.widthM = r;
  }
  if (body.plannedWidthM !== undefined) {
    const r = checkPosOpt(body.plannedWidthM, 'Planned Width');
    if (typeof r === 'string') return { isValid: false, error: r };
    output.plannedWidthM = r;
  }
  if (body.actualWidthM !== undefined) {
    const r = checkPosOpt(body.actualWidthM, 'Actual Width');
    if (typeof r === 'string') return { isValid: false, error: r };
    output.actualWidthM = r;
  }

  if (body.depthM !== undefined) {
    const r = checkPosOpt(body.depthM, 'Depth');
    if (typeof r === 'string') return { isValid: false, error: r };
    output.depthM = r;
  }
  if (body.plannedDepthM !== undefined) {
    const r = checkPosOpt(body.plannedDepthM, 'Planned Depth');
    if (typeof r === 'string') return { isValid: false, error: r };
    output.plannedDepthM = r;
  }
  if (body.actualDepthM !== undefined) {
    const r = checkPosOpt(body.actualDepthM, 'Actual Depth');
    if (typeof r === 'string') return { isValid: false, error: r };
    output.actualDepthM = r;
  }

  if (body.plannedQty !== undefined) {
    const pq = Number(body.plannedQty);
    if (!Number.isFinite(pq) || pq <= 0) {
      return { isValid: false, error: 'Planned quantity must be greater than 0.' };
    }
    output.plannedQty = pq;
  }

  const rawActualQty = body.actualAchievedQty ?? body.achievedToday;
  if (rawActualQty !== undefined && rawActualQty !== null && rawActualQty !== '') {
    const aq = Number(rawActualQty);
    if (!Number.isFinite(aq) || aq < 0) {
      return { isValid: false, error: 'Completed quantity cannot be negative.' };
    }
    output.actualAchievedQty = aq;
    output.achievedToday = aq;
  }

  if (body.remarks !== undefined) output.remarks = String(body.remarks).trim().slice(0, 500);
  if (body.plannedRemarks !== undefined) output.plannedRemarks = String(body.plannedRemarks).trim().slice(0, 500);
  if (body.actualRemarks !== undefined) output.actualRemarks = String(body.actualRemarks).trim().slice(0, 500);

  return { isValid: true, data: output };
}
