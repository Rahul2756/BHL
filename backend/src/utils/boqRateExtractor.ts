import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { ActivityUnit } from '../data/bfhlBoqSeed';

export interface WorkbookBoqRateEntry {
  boqSNoNormalized: string;
  rawBoqSNo: string;
  description: string;
  unit: ActivityUnit | null;
  rateInr: number | null;
  sourceSheet: string;
}

function normalizeSNo(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase();
}

function normalizeUnit(raw: unknown): ActivityUnit | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (s === 'sqm' || s === 'sqmt' || s === 'sq.m' || s === 'm2') return 'Sqmt';
  if (s === 'cum' || s === 'cu.m' || s === 'm3') return 'Cum';
  if (s === 'mt' || s === 'metric ton' || s === 'tonne') return 'MT';
  return null;
}

function resolveDataFile(fileName: string): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'Data', fileName),
    path.resolve(process.cwd(), '..', 'Data', fileName),
    path.resolve(__dirname, '../../../Data', fileName),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * Extracts authoritative approved BOQ rates & units from:
 * 1. Data/UpdatedBOQ01..xlsx -> UpdatedBOQ (contract master)
 * 2. Data/DPR_BFHL_Baharampore Bypass rectification.xlsx -> BOQ Master
 * Never invents missing rates; returns null rateInr if unavailable or non-numeric.
 */
export function loadApprovedBoqRatesFromWorkbooks(): {
  bySNo: Map<string, WorkbookBoqRateEntry>;
  sourcesRead: string[];
  discrepanciesBetweenWorkbooks: string[];
} {
  const bySNo = new Map<string, WorkbookBoqRateEntry>();
  const sourcesRead: string[] = [];
  const discrepanciesBetweenWorkbooks: string[] = [];

  // 1. Read DPR_BFHL_Baharampore Bypass rectification.xlsx -> BOQ Master
  const dprPath = resolveDataFile('DPR_BFHL_Baharampore Bypass rectification.xlsx');
  if (dprPath) {
    try {
      const wb = XLSX.readFile(dprPath, { cellDates: false });
      const sheet = wb.Sheets['BOQ Master'];
      if (sheet) {
        sourcesRead.push('DPR_BFHL_Baharampore Bypass rectification.xlsx (BOQ Master)');
        const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: null });
        let headerIdx = -1;
        for (let i = 0; i < Math.min(rows.length, 15); i++) {
          const line = (rows[i] || []).map((c) => String(c ?? '').toLowerCase());
          if (line.some((c) => c.includes('item')) && line.some((c) => c.includes('rate'))) {
            headerIdx = i;
            break;
          }
        }
        if (headerIdx >= 0) {
          for (let r = headerIdx + 1; r < rows.length; r++) {
            const row = rows[r] || [];
            const rawSNo = String(row[0] ?? '').trim();
            if (!rawSNo || rawSNo.toLowerCase().includes('total') || rawSNo.toLowerCase().includes('gst')) {
              continue;
            }
            const desc = String(row[1] ?? '').trim();
            const unit = normalizeUnit(row[2]);
            const rawRate = typeof row[4] === 'number' ? row[4] : Number(String(row[4] ?? '').replace(/,/g, '').trim());
            const rateInr = Number.isFinite(rawRate) && rawRate > 0 ? Number(rawRate) : null;
            const norm = normalizeSNo(rawSNo);
            if (norm) {
              bySNo.set(norm, {
                boqSNoNormalized: norm,
                rawBoqSNo: rawSNo,
                description: desc,
                unit,
                rateInr,
                sourceSheet: 'BOQ Master',
              });
            }
          }
        }
      }
    } catch {
      // ignore read failure and fall back to UpdatedBOQ01
    }
  }

  // 2. Cross-check against UpdatedBOQ01..xlsx -> UpdatedBOQ
  const boqPath = resolveDataFile('UpdatedBOQ01..xlsx') || resolveDataFile('UpdatedBOQ01.xlsx');
  if (boqPath) {
    try {
      const wb = XLSX.readFile(boqPath, { cellDates: false });
      const sheet = wb.Sheets['UpdatedBOQ'];
      if (sheet) {
        sourcesRead.push('UpdatedBOQ01..xlsx (UpdatedBOQ)');
        const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: null });
        let currentParent: string | null = null;
        for (let r = 4; r < rows.length; r++) {
          const row = rows[r] || [];
          const col0 = row[0];
          const desc = String(row[1] ?? '').trim();
          const unit = normalizeUnit(row[2]);
          const rawRate = typeof row[4] === 'number' ? row[4] : Number(String(row[4] ?? '').replace(/,/g, '').trim());
          const rateInr = Number.isFinite(rawRate) && rawRate > 0 ? Number(rawRate) : null;

          if (!col0 && !desc) continue;
          const s0 = String(col0 ?? '').trim();
          if (s0.toLowerCase().includes('total') || s0.toLowerCase().includes('gst')) continue;

          // Group rows 1 and 20 (parent rows without unit/rate)
          if ((s0 === '1' || s0 === '20') && !unit && rateInr === null) {
            currentParent = s0;
            continue;
          }

          let mappedSNo = '';
          if (currentParent === '1' && ['a', 'b'].includes(s0.toLowerCase())) {
            mappedSNo = `1${s0.toUpperCase()}`;
          } else if (currentParent === '20' && ['a', 'b', 'c', 'd', 'e'].includes(s0.toLowerCase())) {
            mappedSNo = `20${s0.toUpperCase()}`;
          } else {
            currentParent = null;
            mappedSNo = normalizeSNo(s0);
          }

          if (!mappedSNo || mappedSNo === '20D' || desc.toLowerCase() === 'deleted') continue;

          const existing = bySNo.get(mappedSNo);
          if (existing) {
            if (existing.rateInr !== null && rateInr !== null && existing.rateInr !== rateInr) {
              discrepanciesBetweenWorkbooks.push(
                `BOQ ${mappedSNo}: UpdatedBOQ rate ₹${rateInr} differs from BOQ Master ₹${existing.rateInr}`
              );
            }
            if (existing.rateInr === null && rateInr !== null) {
              existing.rateInr = rateInr;
            }
          } else {
            bySNo.set(mappedSNo, {
              boqSNoNormalized: mappedSNo,
              rawBoqSNo: mappedSNo,
              description: desc,
              unit,
              rateInr,
              sourceSheet: 'UpdatedBOQ',
            });
          }
        }
      }
    } catch {
      // handled gracefully
    }
  }

  return { bySNo, sourcesRead, discrepanciesBetweenWorkbooks };
}
