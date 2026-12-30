import crypto from 'crypto';
import * as XLSX from 'xlsx';
import mongoose from 'mongoose';
import {
  Activity,
  ActivityDocument,
  DailyWorkEntry,
  DailyWorkEntryDocument,
  ExcelImportBatch,
  Project,
  ProjectDocument,
  User,
  WorkEntryAuditLog,
} from '../models';
import {
  BFHL_CORRIDOR_MAX_CHAINAGE_M,
  BFHL_CORRIDOR_MIN_CHAINAGE_M,
} from '../models/DailyWorkEntry';
import {
  BFHL_DPR_ACTIVITY_MAPPINGS,
  BFHL_DPR_SCHEDULE_CONFIG,
  ActivityUnit,
} from '../data/bfhlBoqSeed';
import {
  calculateActivityQuantity,
  formatChainageKmText,
  getPrecisionForUnit,
  roundToPrecision,
} from '../utils/quantityCalculator';
import { BillingService } from './billing.service';

export type DprPreviewRowCategory =
  | 'VALID_NEW'
  | 'UNCHANGED_DUPLICATE'
  | 'CHANGED_ROW'
  | 'CROSS_SOURCE_CONFLICT'
  | 'UNMAPPED_ACTIVITY'
  | 'INVALID_ROW';

export interface DprPreviewFieldDiff {
  field: string;
  label: string;
  previousValue: string | number | null;
  newValue: string | number | null;
}

export interface DprParsedPreviewRow {
  rowNumber: number;
  excelSNo: string | number | null;
  workDate: string;
  dprActivityLabel: string;
  uomRaw: string;
  side: string;
  fromChainageM: number | null;
  toChainageM: number | null;
  fromChainageText: string;
  toChainageText: string;
  lengthM: number | null;
  avgWidthM: number | null;
  thicknessMm: number | null;
  depthM: number | null;
  qty: number | null;
  calculatedFormulaQty: number | null;
  remarks: string;
  businessKey: string;
  category: DprPreviewRowCategory;
  errors: string[];
  warnings: string[];
  mappedActivity: {
    activityId: string;
    boqSNo: string;
    code: string;
    shortName: string;
    unit: ActivityUnit;
    boqRateInr: number;
    measurementRuleStatus: string;
    mappingSource: 'ACTIVITY_LIST_SHEET' | 'SEED_DICTIONARY' | 'ADMIN_OVERRIDE';
  } | null;
  ambiguousCandidates?: Array<{
    activityId: string;
    boqSNo: string;
    code: string;
    shortName: string;
    unit: ActivityUnit;
  }>;
  existingEntryId?: string | null;
  diffs?: DprPreviewFieldDiff[];
  crossSourceConflictWith?: {
    entryId: string;
    teamLeadName: string;
    lane: string;
    fromChainageM: number;
    toChainageM: number;
    actualAchievedQty: number;
    status: string;
  } | null;
  estimatedBoqAmountInr: number | null;
  estimatedBillingAmountInr: number | null;
}

export interface DprUploadPreviewResult {
  fileName: string;
  fileHash: string;
  fileSizeBytes: number;
  sheetNames: string[];
  dprSheetName: string;
  alreadyImportedIdenticalFile: boolean;
  previousBatchWithSameHash: {
    batchCode: string;
    uploadedAt: string;
    uploadedByName: string;
  } | null;
  detectedSchedule: {
    startDate: string | null;
    targetCompletionDate: string | null;
    durationDays: number | null;
  };
  summary: {
    totalRowsScanned: number;
    skippedBlankRows: number;
    validNewCount: number;
    unchangedDuplicateCount: number;
    changedRowCount: number;
    crossSourceConflictCount: number;
    unmappedActivityCount: number;
    invalidRowCount: number;
    dateRangeStart: string | null;
    dateRangeEnd: string | null;
    unitTotalsNewAndChanged: {
      Sqmt: number;
      Cum: number;
      MT: number;
    };
    unitTotalsAllValidInFile: {
      Sqmt: number;
      Cum: number;
      MT: number;
    };
    estimatedBoqValueNewAndChangedInr: number;
    estimatedBoqValueAllValidInFileInr: number;
  };
  mappingTable: Array<{
    dprActivity: string;
    boqSNo: string;
    activityCode: string;
    shortName: string;
    unit: string;
    mappingSource: 'ACTIVITY_LIST_SHEET' | 'SEED_DICTIONARY' | 'ADMIN_OVERRIDE';
  }>;
  availableBoqActivities: Array<{
    activityId: string;
    boqSNo: string;
    code: string;
    shortName: string;
    unit: ActivityUnit;
    activityType: string;
  }>;
  rows: DprParsedPreviewRow[];
  errorCsvContent: string;
}

export interface ConfirmDprImportOptions {
  buffer: Buffer;
  fileName: string;
  adminUser: {
    userId: string;
    fullName: string;
    role: 'admin' | 'team_lead';
  };
  activityOverrides?: Record<string, string>;
  approvedChangedRowNumbers?: number[];
  crossSourceAction?: 'SKIP' | 'IMPORT_AND_FLAG';
  applyScheduleIfDetected?: boolean;
  notes?: string;
}

function normalizeLabel(input: unknown): string {
  return String(input ?? '')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeUom(raw: unknown): ActivityUnit | null {
  const s = normalizeLabel(raw);
  if (s === 'sqm' || s === 'sqmt' || s === 'sq.m' || s === 'm2' || s === 'sq m') return 'Sqmt';
  if (s === 'cum' || s === 'cu.m' || s === 'm3' || s === 'cu m') return 'Cum';
  if (s === 'mt' || s === 'metric ton' || s === 'metric tonne' || s === 'ton' || s === 'tonne') return 'MT';
  return null;
}

function normalizeSide(raw: unknown): 'LHS' | 'RHS' | null {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'LHS' || s === 'LEFT' || s === 'LEFT HAND SIDE') return 'LHS';
  if (s === 'RHS' || s === 'RIGHT' || s === 'RIGHT HAND SIDE') return 'RHS';
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseExcelDateToYmd(raw: unknown, date1904: boolean): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000 && raw < 200000) {
    const parsed = XLSX.SSF.parse_date_code(raw, { date1904 });
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }

  const str = String(raw).trim();
  if (!str) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // DD-Mon-YYYY / DD-Mon-YY
  const monMap: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  };
  const dMonY = str.match(/^(\d{1,2})[-\s/]([a-zA-Z]{3})[-\s/](\d{2,4})$/);
  if (dMonY) {
    const d = Number(dMonY[1]);
    const m = monMap[dMonY[2].toLowerCase()];
    let y = Number(dMonY[3]);
    if (y < 100) y += 2000;
    if (m && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  return null;
}

function parseChainageCellToMetres(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Values like 191.992 represent km -> convert safely once to metres
    if (raw >= 50 && raw <= 1000) {
      return Math.round(raw * 1000);
    }
    return Math.round(raw);
  }
  const cleaned = String(raw)
    .replace(/^(ch\.?|km)\s*/i, '')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return null;

  const plusMatch = cleaned.match(/^(\d+)\+(\d+(?:\.\d+)?)$/);
  if (plusMatch) {
    const kmPart = Number(plusMatch[1]);
    const mPart = Number(plusMatch[2]);
    if (Number.isFinite(kmPart) && Number.isFinite(mPart)) {
      return Math.round(kmPart * 1000 + mPart);
    }
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  if (num >= 50 && num <= 1000) {
    return Math.round(num * 1000);
  }
  return Math.round(num);
}

function parsePositiveOrZeroNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const cleaned = String(raw).replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function findDprColumns(rows: any[][]): {
  headerEndIdx: number;
  cols: {
    sNo: number;
    date: number;
    activity: number;
    uom: number;
    from: number;
    to: number;
    side: number;
    length: number;
    avgWidth: number;
    thicknessMm: number;
    qty: number;
    remarks: number;
  };
} {
  let headerRowIdx = -1;
  let subHeaderRowIdx = -1;

  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const norm = (rows[i] || []).map((c) => normalizeLabel(c));
    if (norm.includes('activity') && norm.includes('side') && norm.includes('date')) {
      headerRowIdx = i;
      const nextNorm = (rows[i + 1] || []).map((c) => normalizeLabel(c));
      if (nextNorm.includes('from') && nextNorm.includes('to')) {
        subHeaderRowIdx = i + 1;
      }
      break;
    }
  }

  if (headerRowIdx === -1) {
    const err = new Error(
      'Unable to locate DPR table headers (expected Date, Activity, UOM, Chainage From/To, Side, Length, Avg Width, Thickness, Qty).'
    );
    (err as any).statusCode = 400;
    throw err;
  }

  const h1 = (rows[headerRowIdx] || []).map((c) => normalizeLabel(c));
  const h2 = subHeaderRowIdx >= 0 ? (rows[subHeaderRowIdx] || []).map((c) => normalizeLabel(c)) : [];

  const findCol = (...patterns: string[]): number => {
    for (let c = 0; c < Math.max(h1.length, h2.length); c++) {
      const a = h1[c] || '';
      const b = h2[c] || '';
      for (const p of patterns) {
        if (a === p || b === p || a.includes(p) || b.includes(p)) {
          return c;
        }
      }
    }
    return -1;
  };

  let fromCol = -1;
  let toCol = -1;
  for (let c = 0; c < Math.max(h1.length, h2.length); c++) {
    if (h2[c] === 'from' || h1[c] === 'from chainage' || h1[c] === 'chainage from') fromCol = c;
    if (h2[c] === 'to' || h1[c] === 'to chainage' || h1[c] === 'chainage to') toCol = c;
  }
  if (fromCol === -1) fromCol = findCol('from');
  if (toCol === -1) toCol = findCol('to');

  const cols = {
    sNo: findCol('s.no', 'sl.no', 'sr.no'),
    date: findCol('date'),
    activity: findCol('activity'),
    uom: findCol('uom', 'unit'),
    from: fromCol,
    to: toCol,
    side: findCol('side'),
    length: findCol('length'),
    avgWidth: findCol('avg width', 'width'),
    thicknessMm: findCol('thickness'),
    qty: findCol('qty', 'quantity'),
    remarks: findCol('remarks', 'remark'),
  };

  if (cols.date < 0 || cols.activity < 0 || cols.from < 0 || cols.to < 0 || cols.side < 0 || cols.qty < 0) {
    const err = new Error(
      'DPR worksheet is missing one or more mandatory columns: Date, Activity, Chainage From, Chainage To, Side, Qty.'
    );
    (err as any).statusCode = 400;
    throw err;
  }

  return {
    headerEndIdx: subHeaderRowIdx >= 0 ? subHeaderRowIdx : headerRowIdx,
    cols,
  };
}

export class ExcelDprImportService {
  private static buildErrorCsv(rows: DprParsedPreviewRow[]): string {
    const headers = [
      'Row',
      'Date',
      'Activity',
      'UOM',
      'Side',
      'From',
      'To',
      'Qty',
      'Category',
      'Issues / Warnings',
    ];
    const problemRows = rows.filter(
      (r) => r.errors.length > 0 || r.warnings.length > 0 || r.category !== 'VALID_NEW'
    );
    const lines = [headers.join(',')];
    for (const r of problemRows) {
      const msg = [...r.errors, ...r.warnings].join(' | ') || r.category;
      lines.push(
        [
          r.rowNumber,
          r.workDate,
          r.dprActivityLabel,
          r.uomRaw,
          r.side,
          r.fromChainageM ?? '',
          r.toChainageM ?? '',
          r.qty ?? '',
          r.category,
          msg,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
    return lines.join('\n');
  }

  private static resolveActivityCandidateList(
    dprLabel: string,
    rowNumber: number,
    activities: ActivityDocument[],
    sheetMappings: Map<string, { boqItem: string; dprUom: string }>,
    overrides: Record<string, string>
  ): {
    activity: ActivityDocument | null;
    mappingSource: 'ACTIVITY_LIST_SHEET' | 'SEED_DICTIONARY' | 'ADMIN_OVERRIDE' | null;
    ambiguousCandidates?: ActivityDocument[];
    unmappedReason?: string;
  } {
    const byBoqUpper = new Map<string, ActivityDocument>();
    const byCodeUpper = new Map<string, ActivityDocument>();
    for (const a of activities) {
      byBoqUpper.set(a.boqSNo.trim().toUpperCase(), a);
      byCodeUpper.set(a.code.trim().toUpperCase(), a);
    }

    const rowOverride = overrides[`row:${rowNumber}`] || overrides[dprLabel.trim()] || overrides[normalizeLabel(dprLabel)];
    if (rowOverride) {
      const key = String(rowOverride).trim().toUpperCase();
      const matched = byCodeUpper.get(key) || byBoqUpper.get(key);
      if (matched) {
        return { activity: matched, mappingSource: 'ADMIN_OVERRIDE' };
      }
    }

    const norm = normalizeLabel(dprLabel);

    // Explicitly block generic ambiguous 'Milling' without depth band so Admin picks 1A vs 1B
    if (
      norm === 'milling' ||
      norm === 'milling of bituminous surface' ||
      norm === 'milling of existing bituminous surface'
    ) {
      const m1 = byCodeUpper.get('MILLING_1');
      const m2 = byCodeUpper.get('MILLING_2');
      return {
        activity: null,
        mappingSource: null,
        ambiguousCandidates: [m1, m2].filter(Boolean) as ActivityDocument[],
        unmappedReason:
          'Ambiguous Milling activity without thickness specification. Select either 1A (Up to 100 mm) or 1B (Above 100 mm).',
      };
    }

    // 1. Dynamic Activity List sheet in uploaded workbook
    const sheetMatch = sheetMappings.get(norm);
    if (sheetMatch) {
      const boqKey = sheetMatch.boqItem.trim().toUpperCase();
      const act = byBoqUpper.get(boqKey);
      if (act) {
        return { activity: act, mappingSource: 'ACTIVITY_LIST_SHEET' };
      }
    }

    // 2. Official BFHL DPR Activity List seed dictionary
    for (const m of BFHL_DPR_ACTIVITY_MAPPINGS) {
      if (normalizeLabel(m.dprActivity) === norm) {
        const act = byCodeUpper.get(m.boqCode.toUpperCase()) || byBoqUpper.get(m.boqItem.toUpperCase());
        if (act) {
          return { activity: act, mappingSource: 'SEED_DICTIONARY' };
        }
      }
    }

    // 3. Direct match against BOQ 1A / 1B labels or active BOQ shortNames / boqDescriptions
    if (norm.includes('milling') && norm.includes('up to') && norm.includes('100')) {
      const m1 = byCodeUpper.get('MILLING_1');
      if (m1) return { activity: m1, mappingSource: 'SEED_DICTIONARY' };
    }
    if (norm.includes('milling') && norm.includes('above') && norm.includes('100')) {
      const m2 = byCodeUpper.get('MILLING_2');
      if (m2) return { activity: m2, mappingSource: 'SEED_DICTIONARY' };
    }

    const directAct = activities.find(
      (a) =>
        normalizeLabel(a.shortName) === norm ||
        normalizeLabel(a.boqDescription) === norm ||
        normalizeLabel(a.boqSNo) === norm
    );
    if (directAct) {
      return { activity: directAct, mappingSource: 'SEED_DICTIONARY' };
    }

    return {
      activity: null,
      mappingSource: null,
      ambiguousCandidates: activities.slice(0, 24),
      unmappedReason: `Unmapped DPR activity "${dprLabel}". Select the matching BFHL BOQ item before importing.`,
    };
  }

  public static async previewWorkbook(params: {
    buffer: Buffer;
    fileName: string;
    activityOverrides?: Record<string, string>;
  }): Promise<DprUploadPreviewResult> {
    if (!params.buffer || params.buffer.length === 0) {
      const err = new Error('Uploaded Excel file is empty.');
      (err as any).statusCode = 400;
      throw err;
    }

    const fileHash = crypto.createHash('sha256').update(params.buffer).digest('hex');
    const wb = XLSX.read(params.buffer, { type: 'buffer', cellDates: false });
    const date1904 = Boolean((wb.Workbook as any)?.WBProps?.date1904);
    const sheetNames = wb.SheetNames || [];

    const dprSheetName =
      sheetNames.find((s) => s.trim().toLowerCase() === 'dpr') ||
      sheetNames.find((s) => s.trim().toLowerCase().includes('dpr'));

    if (!dprSheetName || !wb.Sheets[dprSheetName]) {
      const err = new Error('Workbook must contain a "DPR" worksheet.');
      (err as any).statusCode = 400;
      throw err;
    }

    const [projectDoc, activeActivities, existingEntries, prevHashBatch, activeRates] = await Promise.all([
      Project.findOne({ projectCode: 'BFHL-NH12' }).lean() as Promise<ProjectDocument | null>,
      Activity.find({ isActive: true }).sort({ displayOrder: 1 }).exec(),
      DailyWorkEntry.find({ isDeleted: { $ne: true } })
        .populate('teamLeadId', 'fullName role')
        .lean(),
      ExcelImportBatch.findOne({ fileHash }).sort({ uploadedAt: -1 }).lean(),
      mongoose.models.ActivityRate
        ? mongoose.models.ActivityRate.find({ rateStatus: 'ACTIVE' }).lean()
        : Promise.resolve([]),
    ]);

    if (!projectDoc) {
      throw new Error('BFHL-NH12 project master is not initialized.');
    }

    const activeRateByActivityId = new Map<string, number>();
    for (const r of activeRates as any[]) {
      activeRateByActivityId.set(String(r.activityId), Number(r.rateInr));
    }

    // Parse optional Activity List sheet dynamically
    const sheetMappings = new Map<string, { boqItem: string; dprUom: string }>();
    const actListSheetName = sheetNames.find((s) => normalizeLabel(s) === 'activity list');
    if (actListSheetName && wb.Sheets[actListSheetName]) {
      const actRows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[actListSheetName], {
        header: 1,
        defval: null,
      });
      let actHeaderIdx = -1;
      let dprCol = -1;
      let boqItemCol = -1;
      let uomCol = -1;
      for (let i = 0; i < Math.min(actRows.length, 10); i++) {
        const norm = (actRows[i] || []).map((c) => normalizeLabel(c));
        if (norm.includes('dpr activity') && norm.includes('boq item')) {
          actHeaderIdx = i;
          dprCol = norm.indexOf('dpr activity');
          boqItemCol = norm.indexOf('boq item');
          uomCol = norm.indexOf('uom');
          break;
        }
      }
      if (actHeaderIdx >= 0) {
        for (let r = actHeaderIdx + 1; r < actRows.length; r++) {
          const row = actRows[r] || [];
          const label = String(row[dprCol] ?? '').trim();
          const boqItem = String(row[boqItemCol] ?? '').trim();
          const uom = uomCol >= 0 ? String(row[uomCol] ?? '').trim() : '';
          if (label && boqItem) {
            sheetMappings.set(normalizeLabel(label), { boqItem, dprUom: uom });
          }
        }
      }
    }

    // Detect schedule dates from BOQ Master sheet if present
    let detectedStart: string | null = null;
    let detectedEnd: string | null = null;
    const boqMasterName = sheetNames.find((s) => normalizeLabel(s) === 'boq master');
    if (boqMasterName && wb.Sheets[boqMasterName]) {
      const boqRows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[boqMasterName], {
        header: 1,
        defval: null,
      });
      for (let i = 0; i < Math.min(boqRows.length, 12); i++) {
        const row = boqRows[i] || [];
        const joined = row.map((c) => normalizeLabel(c)).join(' ');
        if (joined.includes('contract start')) {
          for (const cell of row) {
            const d = parseExcelDateToYmd(cell, date1904);
            if (d) {
              detectedStart = d;
              break;
            }
          }
        }
        if (joined.includes('scheduled completion')) {
          for (const cell of row) {
            const d = parseExcelDateToYmd(cell, date1904);
            if (d) {
              detectedEnd = d;
              break;
            }
          }
        }
      }
    }

    if (!detectedStart && !detectedEnd && dprSheetName === 'DPR' && boqMasterName) {
      detectedStart = BFHL_DPR_SCHEDULE_CONFIG.startDate;
      detectedEnd = BFHL_DPR_SCHEDULE_CONFIG.targetCompletionDate;
    }

    let durationDays: number | null = null;
    if (detectedStart && detectedEnd) {
      const diffMs = new Date(`${detectedEnd}T00:00:00Z`).getTime() - new Date(`${detectedStart}T00:00:00Z`).getTime();
      durationDays = Math.max(1, Math.round(diffMs / 86400000) + 1);
    }

    const dprRows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[dprSheetName], {
      header: 1,
      defval: null,
    });
    const { headerEndIdx, cols } = findDprColumns(dprRows);

    // Index existing entries for duplicate / change / cross-source conflict detection
    const existingByBusinessKey = new Map<string, any>();
    const existingExcelEntriesByComposite = new Map<string, any[]>();
    const existingTeamLeadEntries: any[] = [];

    for (const e of existingEntries as any[]) {
      if (e.importBusinessKey) {
        existingByBusinessKey.set(String(e.importBusinessKey), e);
      }
      if (e.source === 'EXCEL_IMPORT') {
        const compKey = `${e.workDate}|${String(e.boqSNo).toUpperCase()}|${e.side}|${e.fromChainageM}-${e.toChainageM}`;
        const list = existingExcelEntriesByComposite.get(compKey) || [];
        list.push(e);
        existingExcelEntriesByComposite.set(compKey, list);
      } else {
        existingTeamLeadEntries.push(e);
      }
    }

    const overrides = params.activityOverrides || {};
    const occurrenceCounter = new Map<string, number>();
    const mappingUsedMap = new Map<
      string,
      {
        dprActivity: string;
        boqSNo: string;
        activityCode: string;
        shortName: string;
        unit: string;
        mappingSource: 'ACTIVITY_LIST_SHEET' | 'SEED_DICTIONARY' | 'ADMIN_OVERRIDE';
      }
    >();

    const parsedRows: DprParsedPreviewRow[] = [];
    let skippedBlankRows = 0;

    for (let rIdx = headerEndIdx + 1; rIdx < dprRows.length; rIdx++) {
      const row = dprRows[rIdx] || [];
      const rowNumber = rIdx + 1; // 1-indexed Excel row number

      const rawSNo = cols.sNo >= 0 ? row[cols.sNo] : null;
      const rawDate = row[cols.date];
      const rawActivity = String(row[cols.activity] ?? '').trim();
      const rawUom = cols.uom >= 0 ? String(row[cols.uom] ?? '').trim() : '';
      const rawFrom = row[cols.from];
      const rawTo = row[cols.to];
      const rawSide = row[cols.side];
      const rawLength = cols.length >= 0 ? row[cols.length] : null;
      const rawWidth = cols.avgWidth >= 0 ? row[cols.avgWidth] : null;
      const rawThickness = cols.thicknessMm >= 0 ? row[cols.thicknessMm] : null;
      const rawQty = row[cols.qty];
      const rawRemarks = cols.remarks >= 0 ? String(row[cols.remarks] ?? '').trim() : '';

      // Skip blank template rows gracefully (like rows 25..2002)
      const isBlankRow =
        !rawDate &&
        !rawActivity &&
        (rawFrom === null || rawFrom === undefined || rawFrom === '') &&
        (rawTo === null || rawTo === undefined || rawTo === '') &&
        (rawQty === null || rawQty === undefined || rawQty === '');

      if (isBlankRow) {
        skippedBlankRows++;
        continue;
      }

      const errors: string[] = [];
      const warnings: string[] = [];

      const workDate = parseExcelDateToYmd(rawDate, date1904) || '';
      if (!workDate) {
        errors.push(`Invalid or missing Date "${String(rawDate ?? '')}". Expected valid Excel date or YYYY-MM-DD.`);
      }

      const side = normalizeSide(rawSide) || String(rawSide ?? '').trim();
      if (side !== 'LHS' && side !== 'RHS') {
        errors.push(`Invalid Side "${String(rawSide ?? '')}". Allowed values: LHS or RHS.`);
      }

      const fromChainageM = parseChainageCellToMetres(rawFrom);
      const toChainageM = parseChainageCellToMetres(rawTo);

      if (fromChainageM === null) {
        errors.push(`Invalid From Chainage "${String(rawFrom ?? '')}".`);
      } else if (fromChainageM < BFHL_CORRIDOR_MIN_CHAINAGE_M || fromChainageM > BFHL_CORRIDOR_MAX_CHAINAGE_M) {
        errors.push(
          `From Chainage ${formatChainageKmText(fromChainageM)} is outside BFHL corridor (${BFHL_CORRIDOR_MIN_CHAINAGE_M}–${BFHL_CORRIDOR_MAX_CHAINAGE_M} m).`
        );
      }

      if (toChainageM === null) {
        errors.push(`Invalid To Chainage "${String(rawTo ?? '')}".`);
      } else if (toChainageM < BFHL_CORRIDOR_MIN_CHAINAGE_M || toChainageM > BFHL_CORRIDOR_MAX_CHAINAGE_M) {
        errors.push(
          `To Chainage ${formatChainageKmText(toChainageM)} is outside BFHL corridor (${BFHL_CORRIDOR_MIN_CHAINAGE_M}–${BFHL_CORRIDOR_MAX_CHAINAGE_M} m).`
        );
      }

      let lengthM: number | null = null;
      if (fromChainageM !== null && toChainageM !== null) {
        if (toChainageM <= fromChainageM) {
          errors.push(`To Chainage (${toChainageM}m) must be strictly greater than From Chainage (${fromChainageM}m).`);
        } else {
          lengthM = toChainageM - fromChainageM;
          const sheetLength = parsePositiveOrZeroNumber(rawLength);
          if (sheetLength !== null && Math.abs(sheetLength - lengthM) > 1) {
            warnings.push(
              `Sheet Length (${sheetLength} m) differs from chainage difference To - From (${lengthM} m); canonical ${lengthM} m will be used.`
            );
          }
        }
      }

      const resolution = this.resolveActivityCandidateList(
        rawActivity,
        rowNumber,
        activeActivities,
        sheetMappings,
        overrides
      );

      const uomNormalized = normalizeUom(rawUom);
      if (rawUom && !uomNormalized) {
        errors.push(`Unsupported UOM "${rawUom}".`);
      }

      if (resolution.activity && uomNormalized && resolution.activity.unit !== uomNormalized) {
        errors.push(
          `UOM mismatch: row specifies "${rawUom}" (${uomNormalized}) but BOQ Item ${resolution.activity.boqSNo} requires "${resolution.activity.unit}".`
        );
      }

      const avgWidthM = parsePositiveOrZeroNumber(rawWidth);
      const thicknessMm = parsePositiveOrZeroNumber(rawThickness);
      const depthM = thicknessMm !== null && thicknessMm > 0 ? Number((thicknessMm / 1000).toFixed(4)) : null;
      const enteredQty = parsePositiveOrZeroNumber(rawQty);

      if (enteredQty === null || enteredQty <= 0) {
        errors.push(`Invalid or zero Quantity "${String(rawQty ?? '')}". Actual DPR rows must have Qty > 0.`);
      }

      let calculatedFormulaQty: number | null = null;
      if (resolution.activity && lengthM !== null && lengthM > 0) {
        const calc = calculateActivityQuantity({
          formula: resolution.activity.measurementFormula,
          unit: resolution.activity.unit,
          lengthM,
          widthM: avgWidthM,
          depthM,
          enteredQty,
        });
        calculatedFormulaQty = calc.quantity;

        if (enteredQty !== null && calc.quantity !== null && calc.quantity > 0) {
          const tolerance = Math.max(0.05, enteredQty * 0.01);
          if (Math.abs(enteredQty - calc.quantity) > tolerance) {
            warnings.push(
              `Excel Qty (${enteredQty}) differs from L × W${depthM ? ' × Thickness' : ''} formula (${calc.quantity} ${resolution.activity.unit}). Excel Qty will be preserved unless modified.`
            );
          }
        }

        if (resolution.activity.measurementRuleStatus === 'PENDING_CONFIRMATION') {
          warnings.push(
            `BOQ Item ${resolution.activity.boqSNo} measurement rule is marked PENDING_CONFIRMATION; Excel quantity (${enteredQty} ${resolution.activity.unit}) preserved verbatim.`
          );
        }
      }

      if (resolution.activity && resolution.mappingSource) {
        mappingUsedMap.set(normalizeLabel(rawActivity), {
          dprActivity: rawActivity,
          boqSNo: resolution.activity.boqSNo,
          activityCode: resolution.activity.code,
          shortName: resolution.activity.shortName,
          unit: resolution.activity.unit,
          mappingSource: resolution.mappingSource,
        });
      }

      // Compute deterministic occurrence-based businessKey
      let businessKey = `ROW:${rowNumber}`;
      if (workDate && resolution.activity && (side === 'LHS' || side === 'RHS') && fromChainageM !== null && toChainageM !== null) {
        const compKey = `${workDate}|${resolution.activity.boqSNo.toUpperCase()}|${side}|${fromChainageM}-${toChainageM}`;
        const occ = (occurrenceCounter.get(compKey) || 0) + 1;
        occurrenceCounter.set(compKey, occ);
        businessKey = `${compKey}|#${occ}`;
      }

      // Determine category
      let category: DprPreviewRowCategory = 'VALID_NEW';
      let existingEntryId: string | null = null;
      const diffs: DprPreviewFieldDiff[] = [];
      let crossSourceConflictWith: DprParsedPreviewRow['crossSourceConflictWith'] = null;

      if (!resolution.activity && errors.length === 0) {
        category = 'UNMAPPED_ACTIVITY';
        if (resolution.unmappedReason) {
          warnings.push(resolution.unmappedReason);
        }
      } else if (!resolution.activity && errors.length > 0) {
        category = 'UNMAPPED_ACTIVITY';
        if (resolution.unmappedReason) {
          errors.push(resolution.unmappedReason);
        }
      } else if (errors.length > 0) {
        category = 'INVALID_ROW';
      } else if (resolution.activity) {
        const precision = getPrecisionForUnit(resolution.activity.unit);
        const normalizedQty = enteredQty !== null ? roundToPrecision(enteredQty, precision) : 0;

        // 1. Check existing Excel record by businessKey or composite fallback
        let existingDoc = existingByBusinessKey.get(businessKey);
        if (!existingDoc && fromChainageM !== null && toChainageM !== null) {
          const compKey = `${workDate}|${resolution.activity.boqSNo.toUpperCase()}|${side}|${fromChainageM}-${toChainageM}`;
          const candidates = existingExcelEntriesByComposite.get(compKey) || [];
          const occNum = Number(businessKey.split('|#')[1] || 1);
          existingDoc = candidates[occNum - 1] || null;
        }

        if (existingDoc) {
          existingEntryId = String(existingDoc._id);
          const prevQty = roundToPrecision(Number(existingDoc.actualAchievedQty ?? existingDoc.achievedToday ?? 0), precision);
          const prevWidth = existingDoc.actualWidthM ?? existingDoc.widthM ?? null;
          const prevThick = existingDoc.thicknessMm ?? null;
          const prevRemarks = String(existingDoc.actualRemarks || existingDoc.remarks || '').trim();
          const prevLabel = String(existingDoc.dprActivityLabel || existingDoc.activityShortName || '').trim();

          if (prevQty !== normalizedQty) {
            diffs.push({
              field: 'actualAchievedQty',
              label: `Quantity (${resolution.activity.unit})`,
              previousValue: prevQty,
              newValue: normalizedQty,
            });
          }
          if (Number(prevWidth ?? 0) !== Number(avgWidthM ?? 0)) {
            diffs.push({
              field: 'avgWidthM',
              label: 'Avg Width (m)',
              previousValue: prevWidth,
              newValue: avgWidthM,
            });
          }
          if (Number(prevThick ?? 0) !== Number(thicknessMm ?? 0)) {
            diffs.push({
              field: 'thicknessMm',
              label: 'Thickness (mm)',
              previousValue: prevThick,
              newValue: thicknessMm,
            });
          }
          if (prevRemarks !== rawRemarks) {
            diffs.push({
              field: 'remarks',
              label: 'Remarks',
              previousValue: prevRemarks || '—',
              newValue: rawRemarks || '—',
            });
          }
          if (prevLabel !== rawActivity) {
            diffs.push({
              field: 'dprActivityLabel',
              label: 'DPR Activity Label',
              previousValue: prevLabel,
              newValue: rawActivity,
            });
          }

          if (diffs.length > 0) {
            category = 'CHANGED_ROW';
            warnings.push(
              `Existing DPR record differs in ${diffs.length} field(s). Admin review required before overwriting.`
            );
          } else {
            category = 'UNCHANGED_DUPLICATE';
          }
        } else if (fromChainageM !== null && toChainageM !== null) {
          // 2. Check cross-source overlap against TEAM_LEAD_INPUT entries
          const overlapTl = existingTeamLeadEntries.find(
            (tl) =>
              tl.workDate === workDate &&
              String(tl.activityId) === String(resolution.activity!._id) &&
              tl.side === side &&
              tl.fromChainageM < toChainageM &&
              tl.toChainageM > fromChainageM
          );
          if (overlapTl) {
            category = 'CROSS_SOURCE_CONFLICT';
            crossSourceConflictWith = {
              entryId: String(overlapTl._id),
              teamLeadName: overlapTl.teamLeadId?.fullName || 'Team Lead',
              lane: overlapTl.lane,
              fromChainageM: overlapTl.fromChainageM,
              toChainageM: overlapTl.toChainageM,
              actualAchievedQty: Number(overlapTl.actualAchievedQty ?? overlapTl.achievedToday ?? 0),
              status: overlapTl.status,
            };
            warnings.push(
              `Overlaps Team Lead entry (${crossSourceConflictWith.teamLeadName}, ${overlapTl.lane}, ${formatChainageKmText(overlapTl.fromChainageM)}–${formatChainageKmText(overlapTl.toChainageM)}) on ${workDate}.`
            );
          }
        }
      }

      const precision = resolution.activity ? getPrecisionForUnit(resolution.activity.unit) : 2;
      const cleanQty = enteredQty !== null ? roundToPrecision(enteredQty, precision) : null;
      const boqRateInr = resolution.activity ? Number(resolution.activity.unitRate) : 0;
      const masterRateInr = resolution.activity
        ? activeRateByActivityId.get(String(resolution.activity._id)) ?? null
        : null;

      parsedRows.push({
        rowNumber,
        excelSNo: rawSNo ?? null,
        workDate,
        dprActivityLabel: rawActivity,
        uomRaw: rawUom,
        side: String(side || ''),
        fromChainageM,
        toChainageM,
        fromChainageText: fromChainageM !== null ? formatChainageKmText(fromChainageM) : '—',
        toChainageText: toChainageM !== null ? formatChainageKmText(toChainageM) : '—',
        lengthM,
        avgWidthM,
        thicknessMm,
        depthM,
        qty: cleanQty,
        calculatedFormulaQty,
        remarks: rawRemarks,
        businessKey,
        category,
        errors,
        warnings,
        mappedActivity: resolution.activity
          ? {
              activityId: String(resolution.activity._id),
              boqSNo: resolution.activity.boqSNo,
              code: resolution.activity.code,
              shortName: resolution.activity.shortName,
              unit: resolution.activity.unit,
              boqRateInr,
              measurementRuleStatus: resolution.activity.measurementRuleStatus,
              mappingSource: resolution.mappingSource || 'SEED_DICTIONARY',
            }
          : null,
        ambiguousCandidates: resolution.ambiguousCandidates?.map((a) => ({
          activityId: String(a._id),
          boqSNo: a.boqSNo,
          code: a.code,
          shortName: a.shortName,
          unit: a.unit,
        })),
        existingEntryId,
        diffs,
        crossSourceConflictWith,
        estimatedBoqAmountInr:
          cleanQty !== null && resolution.activity ? Number((cleanQty * boqRateInr).toFixed(2)) : null,
        estimatedBillingAmountInr:
          cleanQty !== null && masterRateInr !== null ? Number((cleanQty * masterRateInr).toFixed(2)) : null,
      });
    }

    const round2 = (n: number) => Number(n.toFixed(2));
    const actionableRows = parsedRows.filter((r) => r.category === 'VALID_NEW' || r.category === 'CHANGED_ROW');
    const allValidRows = parsedRows.filter(
      (r) => r.category === 'VALID_NEW' || r.category === 'CHANGED_ROW' || r.category === 'UNCHANGED_DUPLICATE'
    );

    const sumUnit = (rowsList: DprParsedPreviewRow[], unit: ActivityUnit) =>
      round2(
        rowsList
          .filter((r) => r.mappedActivity?.unit === unit && r.qty !== null)
          .reduce((s, r) => s + Number(r.qty || 0), 0)
      );

    const dates = parsedRows.map((r) => r.workDate).filter(Boolean).sort();

    return {
      fileName: params.fileName,
      fileHash,
      fileSizeBytes: params.buffer.length,
      sheetNames,
      dprSheetName,
      alreadyImportedIdenticalFile: Boolean(prevHashBatch),
      previousBatchWithSameHash: prevHashBatch
        ? {
            batchCode: prevHashBatch.batchCode,
            uploadedAt: prevHashBatch.uploadedAt.toISOString(),
            uploadedByName: prevHashBatch.uploadedByName,
          }
        : null,
      detectedSchedule: {
        startDate: detectedStart,
        targetCompletionDate: detectedEnd,
        durationDays,
      },
      summary: {
        totalRowsScanned: parsedRows.length,
        skippedBlankRows,
        validNewCount: parsedRows.filter((r) => r.category === 'VALID_NEW').length,
        unchangedDuplicateCount: parsedRows.filter((r) => r.category === 'UNCHANGED_DUPLICATE').length,
        changedRowCount: parsedRows.filter((r) => r.category === 'CHANGED_ROW').length,
        crossSourceConflictCount: parsedRows.filter((r) => r.category === 'CROSS_SOURCE_CONFLICT').length,
        unmappedActivityCount: parsedRows.filter((r) => r.category === 'UNMAPPED_ACTIVITY').length,
        invalidRowCount: parsedRows.filter((r) => r.category === 'INVALID_ROW').length,
        dateRangeStart: dates.length > 0 ? dates[0] : null,
        dateRangeEnd: dates.length > 0 ? dates[dates.length - 1] : null,
        unitTotalsNewAndChanged: {
          Sqmt: sumUnit(actionableRows, 'Sqmt'),
          Cum: sumUnit(actionableRows, 'Cum'),
          MT: sumUnit(actionableRows, 'MT'),
        },
        unitTotalsAllValidInFile: {
          Sqmt: sumUnit(allValidRows, 'Sqmt'),
          Cum: sumUnit(allValidRows, 'Cum'),
          MT: sumUnit(allValidRows, 'MT'),
        },
        estimatedBoqValueNewAndChangedInr: round2(
          actionableRows.reduce((s, r) => s + Number(r.estimatedBoqAmountInr || 0), 0)
        ),
        estimatedBoqValueAllValidInFileInr: round2(
          allValidRows.reduce((s, r) => s + Number(r.estimatedBoqAmountInr || 0), 0)
        ),
      },
      mappingTable: Array.from(mappingUsedMap.values()),
      availableBoqActivities: activeActivities.map((a) => ({
        activityId: String(a._id),
        boqSNo: a.boqSNo,
        code: a.code,
        shortName: a.shortName,
        unit: a.unit,
        activityType: a.activityType,
      })),
      rows: parsedRows,
      errorCsvContent: this.buildErrorCsv(parsedRows),
    };
  }

  public static async confirmImport(options: ConfirmDprImportOptions) {
    const preview = await this.previewWorkbook({
      buffer: options.buffer,
      fileName: options.fileName,
      activityOverrides: options.activityOverrides,
    });

    const project = await Project.findOne({ projectCode: 'BFHL-NH12' });
    if (!project) {
      throw new Error('BFHL-NH12 project master is missing.');
    }

    const adminObjId = new mongoose.Types.ObjectId(options.adminUser.userId);
    const adminUserDoc = await User.findById(adminObjId).lean();
    const adminDisplayName = adminUserDoc?.fullName || options.adminUser.fullName || 'BFHL Admin';

    let scheduleUpdated = false;
    if (
      options.applyScheduleIfDetected !== false &&
      preview.detectedSchedule.startDate &&
      preview.detectedSchedule.targetCompletionDate
    ) {
      const currentStart = project.schedule?.startDate || null;
      const currentEnd = project.schedule?.targetCompletionDate || null;
      if (
        currentStart !== preview.detectedSchedule.startDate ||
        currentEnd !== preview.detectedSchedule.targetCompletionDate
      ) {
        project.schedule = {
          startDate: preview.detectedSchedule.startDate,
          targetCompletionDate: preview.detectedSchedule.targetCompletionDate,
        };
        await project.save();
        scheduleUpdated = true;
      }
    }

    const existingBatchCount = await ExcelImportBatch.countDocuments({ projectId: project._id });
    const batchCode = `DPR-IMP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(
      existingBatchCount + 1
    ).padStart(3, '0')}`;

    const approvedSet = new Set<number>(options.approvedChangedRowNumbers || []);
    const crossAction = options.crossSourceAction || 'SKIP';

    const activitiesById = new Map<string, ActivityDocument>();
    const allActs = await Activity.find({ isActive: true }).exec();
    for (const a of allActs) activitiesById.set(String(a._id), a);

    const batchId = new mongoose.Types.ObjectId();

    let importedCount = 0;
    let updatedCount = 0;
    let skippedDuplicateCount = 0;
    let conflictCount = 0;
    let invalidCount = 0;
    let unmappedCount = 0;

    const importedEntryIds: string[] = [];
    const updatedEntryIds: string[] = [];
    const crossSourceOverlaps: Array<{
      businessKey: string;
      workDate: string;
      boqSNo: string;
      side: string;
      fromChainageM: number;
      toChainageM: number;
      teamLeadEntryId: string;
      resolution: 'SKIPPED_IMPORT' | 'IMPORTED_MARKED_OVERLAP';
    }> = [];
    const rowErrors: Array<{
      rowNumber: number;
      workDate: string;
      activity: string;
      reason: string;
    }> = [];

    const unitTotals = { Sqmt: 0, Cum: 0, MT: 0 };

    for (const row of preview.rows) {
      if (row.category === 'UNCHANGED_DUPLICATE') {
        skippedDuplicateCount++;
        continue;
      }
      if (row.category === 'INVALID_ROW') {
        invalidCount++;
        rowErrors.push({
          rowNumber: row.rowNumber,
          workDate: row.workDate,
          activity: row.dprActivityLabel,
          reason: row.errors.join(' | '),
        });
        continue;
      }
      if (row.category === 'UNMAPPED_ACTIVITY' || !row.mappedActivity) {
        unmappedCount++;
        rowErrors.push({
          rowNumber: row.rowNumber,
          workDate: row.workDate,
          activity: row.dprActivityLabel,
          reason: [...row.errors, ...row.warnings].join(' | ') || 'Unmapped activity',
        });
        continue;
      }

      if (row.category === 'CROSS_SOURCE_CONFLICT') {
        conflictCount++;
        if (crossAction === 'SKIP') {
          if (row.crossSourceConflictWith) {
            crossSourceOverlaps.push({
              businessKey: row.businessKey,
              workDate: row.workDate,
              boqSNo: row.mappedActivity.boqSNo,
              side: row.side,
              fromChainageM: row.fromChainageM!,
              toChainageM: row.toChainageM!,
              teamLeadEntryId: row.crossSourceConflictWith.entryId,
              resolution: 'SKIPPED_IMPORT',
            });
          }
          continue;
        }
      }

      if (row.category === 'CHANGED_ROW' && !approvedSet.has(row.rowNumber)) {
        skippedDuplicateCount++;
        continue;
      }

      const activity = activitiesById.get(row.mappedActivity.activityId);
      if (!activity || row.fromChainageM === null || row.toChainageM === null || row.qty === null) {
        invalidCount++;
        continue;
      }

      const isCrossOverlap = row.category === 'CROSS_SOURCE_CONFLICT' && crossAction === 'IMPORT_AND_FLAG';

      if (row.category === 'CHANGED_ROW' && row.existingEntryId) {
        const existingDoc = await DailyWorkEntry.findById(row.existingEntryId);
        if (!existingDoc) {
          invalidCount++;
          continue;
        }
        const prevValues: Record<string, unknown> = {
          actualAchievedQty: existingDoc.actualAchievedQty,
          actualWidthM: existingDoc.actualWidthM,
          thicknessMm: existingDoc.thicknessMm,
          actualRemarks: existingDoc.actualRemarks,
          dprActivityLabel: existingDoc.dprActivityLabel,
        };

        existingDoc.activityId = activity._id;
        existingDoc.activityType = activity.activityType;
        existingDoc.activityShortName = activity.shortName;
        existingDoc.boqSNo = activity.boqSNo;
        existingDoc.boqDescription = activity.boqDescription;
        existingDoc.unit = activity.unit;
        existingDoc.measurementFormula = activity.measurementFormula;
        existingDoc.dprActivityLabel = row.dprActivityLabel;
        existingDoc.actualWidthM = row.avgWidthM;
        existingDoc.widthM = row.avgWidthM;
        existingDoc.thicknessMm = row.thicknessMm;
        existingDoc.actualDepthM = row.depthM;
        existingDoc.depthM = row.depthM;
        existingDoc.actualAchievedQty = row.qty;
        existingDoc.achievedToday = row.qty;
        existingDoc.actualRemarks = row.remarks;
        existingDoc.remarks = row.remarks;
        existingDoc.importBatchId = batchId;
        existingDoc.sourceFileName = options.fileName;
        existingDoc.sourceFileHash = preview.fileHash;
        existingDoc.sourceSheetName = preview.dprSheetName;
        existingDoc.sourceRowNumber = row.rowNumber;
        existingDoc.editCount = (existingDoc.editCount || 0) + 1;
        existingDoc.lastEditedById = adminObjId;
        existingDoc.lastEditedAt = new Date();
        existingDoc.quantityWarning = row.warnings.length > 0 ? row.warnings.join(' | ') : null;

        await existingDoc.save();
        updatedCount++;
        updatedEntryIds.push(String(existingDoc._id));
        unitTotals[activity.unit] += row.qty;

        await WorkEntryAuditLog.create({
          workEntryId: existingDoc._id,
          editedById: adminObjId,
          editorName: adminDisplayName,
          editorRole: 'admin',
          editedAt: new Date(),
          changedFields: (row.diffs || []).map((d) => d.field),
          previousValues: prevValues,
          newValues: {
            actualAchievedQty: row.qty,
            actualWidthM: row.avgWidthM,
            thicknessMm: row.thicknessMm,
            actualRemarks: row.remarks,
            dprActivityLabel: row.dprActivityLabel,
          },
          editReason: `Excel DPR re-import update (${options.fileName}, Row ${row.rowNumber}, Batch ${batchCode})`,
        });

        await BillingService.syncWorkEntryBilling(existingDoc, {
          id: options.adminUser.userId,
          fullName: adminDisplayName,
          role: options.adminUser.role,
        });
      } else {
        const created = new DailyWorkEntry({
          projectId: project._id,
          teamLeadId: adminObjId,
          createdById: adminObjId,
          workDate: row.workDate,
          source: 'EXCEL_IMPORT',
          sourceTeamLeadLabel: 'Excel DPR Import',
          dprActivityLabel: row.dprActivityLabel,
          thicknessMm: row.thicknessMm,
          importBatchId: batchId,
          sourceFileName: options.fileName,
          sourceFileHash: preview.fileHash,
          sourceSheetName: preview.dprSheetName,
          sourceRowNumber: row.rowNumber,
          importBusinessKey: row.businessKey,
          reconciliationStatus: isCrossOverlap ? 'OVERLAPS_TEAM_LEAD' : 'UNAMBIGUOUS',
          quantityWarning: row.warnings.length > 0 ? row.warnings.join(' | ') : null,

          activityId: activity._id,
          activityType: activity.activityType,
          activityShortName: activity.shortName,
          boqSNo: activity.boqSNo,
          boqDescription: activity.boqDescription,
          unit: activity.unit,
          measurementFormula: activity.measurementFormula,
          side: row.side,
          lane: 'Carriageway',

          fromChainageM: row.fromChainageM,
          toChainageM: row.toChainageM,
          lengthM: row.lengthM!,
          widthM: row.avgWidthM,
          depthM: row.depthM,
          achievedToday: row.qty,
          entryStage: 'COMPLETED',
          status: 'COMPLETED',

          plannedFromChainageM: row.fromChainageM,
          plannedToChainageM: row.toChainageM,
          plannedLengthM: row.lengthM!,
          plannedWidthM: row.avgWidthM,
          plannedDepthM: row.depthM,
          plannedQty: 0,
          plannedRemarks: '',
          plannedSubmittedAt: new Date(`${row.workDate}T09:00:00+05:30`),

          actualFromChainageM: row.fromChainageM,
          actualToChainageM: row.toChainageM,
          actualLengthM: row.lengthM!,
          actualWidthM: row.avgWidthM,
          actualDepthM: row.depthM,
          actualAchievedQty: row.qty,
          actualRemarks: row.remarks,
          actualSubmittedAt: new Date(`${row.workDate}T18:00:00+05:30`),

          remarks: row.remarks,
          hasGps: false,
          gpsCoordinates: null,
          hasCompletedChecklist: false,
        });

        await created.save();
        importedCount++;
        importedEntryIds.push(String(created._id));
        unitTotals[activity.unit] += row.qty;

        if (isCrossOverlap && row.crossSourceConflictWith) {
          crossSourceOverlaps.push({
            businessKey: row.businessKey,
            workDate: row.workDate,
            boqSNo: activity.boqSNo,
            side: row.side,
            fromChainageM: row.fromChainageM,
            toChainageM: row.toChainageM,
            teamLeadEntryId: row.crossSourceConflictWith.entryId,
            resolution: 'IMPORTED_MARKED_OVERLAP',
          });
        }

        await WorkEntryAuditLog.create({
          workEntryId: created._id,
          editedById: adminObjId,
          editorName: adminDisplayName,
          editorRole: 'admin',
          editedAt: new Date(),
          changedFields: ['EXCEL_DPR_IMPORT'],
          previousValues: {},
          newValues: {
            source: 'EXCEL_IMPORT',
            batchCode,
            fileName: options.fileName,
            rowNumber: row.rowNumber,
            boqSNo: activity.boqSNo,
            dprActivityLabel: row.dprActivityLabel,
            actualAchievedQty: row.qty,
            unit: activity.unit,
          },
          editReason: `Historical DPR Excel import (${options.fileName}, Row ${row.rowNumber}, Batch ${batchCode})`,
        });

        await BillingService.syncWorkEntryBilling(created as DailyWorkEntryDocument, {
          id: options.adminUser.userId,
          fullName: adminDisplayName,
          role: options.adminUser.role,
        });
      }
    }

    const round2 = (n: number) => Number(n.toFixed(2));
    const hasWarnings = invalidCount > 0 || unmappedCount > 0 || conflictCount > 0;

    const batch = await ExcelImportBatch.create({
      _id: batchId,
      projectId: project._id,
      batchCode,
      fileName: options.fileName,
      fileHash: preview.fileHash,
      fileSizeBytes: options.buffer.length,
      sheetNames: preview.sheetNames,
      scheduleUpdated,
      uploadedById: adminObjId,
      uploadedByName: adminDisplayName,
      uploadedAt: new Date(),
      totalRowsScanned: preview.summary.totalRowsScanned,
      importedCount,
      updatedCount,
      skippedDuplicateCount,
      conflictCount,
      invalidCount,
      unmappedCount,
      unitTotals: {
        Sqmt: round2(unitTotals.Sqmt),
        Cum: round2(unitTotals.Cum),
        MT: round2(unitTotals.MT),
      },
      dateRangeStart: preview.summary.dateRangeStart,
      dateRangeEnd: preview.summary.dateRangeEnd,
      activityMappingsUsed: preview.mappingTable.map((m) => ({
        dprActivity: m.dprActivity,
        boqSNo: m.boqSNo,
        activityCode: m.activityCode,
        mappingSource: m.mappingSource,
      })),
      crossSourceOverlaps,
      rowErrors,
      status: hasWarnings ? 'COMPLETED_WITH_WARNINGS' : 'COMPLETED',
      notes: options.notes || '',
    });

    return {
      batch,
      importedEntryIds,
      updatedEntryIds,
      scheduleUpdated,
    };
  }

  public static async listImportHistory() {
    const project = await Project.findOne({ projectCode: 'BFHL-NH12' }).lean();
    if (!project) return { batches: [], totalBatches: 0 };
    const batches = await ExcelImportBatch.find({ projectId: project._id })
      .sort({ uploadedAt: -1 })
      .lean();
    return {
      totalBatches: batches.length,
      batches,
    };
  }

  public static async getImportBatchDetail(batchId: string) {
    if (!mongoose.Types.ObjectId.isValid(batchId)) {
      const err = new Error('Invalid import batch ID.');
      (err as any).statusCode = 400;
      throw err;
    }
    const batch = await ExcelImportBatch.findById(batchId).lean();
    if (!batch) {
      const err = new Error('Excel import batch not found.');
      (err as any).statusCode = 404;
      throw err;
    }
    const linkedEntries = await DailyWorkEntry.find({
      importBatchId: batch._id,
      isDeleted: { $ne: true },
    })
      .sort({ workDate: 1, sourceRowNumber: 1 })
      .select(
        'workDate boqSNo activityShortName dprActivityLabel side lane fromChainageM toChainageM lengthM widthM thicknessMm unit actualAchievedQty status reconciliationStatus sourceRowNumber'
      )
      .lean();

    return { batch, linkedEntries };
  }
}
