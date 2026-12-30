import path from 'path';
import { pathToFileURL } from 'url';
import { PDFDocument } from 'pdf-lib';
import {
  createCanvas,
  loadImage,
  ImageData as CanvasImageData,
  Path2D as CanvasPath2D,
  DOMMatrix as CanvasDOMMatrix,
  DOMPoint as CanvasDOMPoint,
  DOMRect as CanvasDOMRect,
} from '@napi-rs/canvas';
import { createWorker, Worker } from 'tesseract.js';
import { Activity, IActivity } from '../models';
import { BFHL_CORRIDOR_MIN_CHAINAGE_M, BFHL_CORRIDOR_MAX_CHAINAGE_M } from '../models/DailyWorkEntry';
import { validateRfiDocumentMagicBytes } from '../storage/rfiStorage';
import { RapidOcrBridge, OcrDetectedBox } from './rapidOcrBridge';

// Polyfill Web Canvas primitives globally for pdfjs-dist Canvas rendering in Node.js
if (typeof (globalThis as any).ImageData === 'undefined') {
  (globalThis as any).ImageData = CanvasImageData;
}
if (typeof (globalThis as any).Path2D === 'undefined') {
  (globalThis as any).Path2D = CanvasPath2D;
}
if (typeof (globalThis as any).DOMMatrix === 'undefined') {
  (globalThis as any).DOMMatrix = CanvasDOMMatrix;
}
if (typeof (globalThis as any).DOMPoint === 'undefined') {
  (globalThis as any).DOMPoint = CanvasDOMPoint;
}
if (typeof (globalThis as any).DOMRect === 'undefined') {
  (globalThis as any).DOMRect = CanvasDOMRect;
}

export interface ExtractedRfiFields {
  rfiNumber: string;
  submissionDate: string;
  inspectionDate: string;
  requestForInspection: string;
  activityId: string;
  activityShortName: string;
  boqSNo: string;
  descriptionOfWorks: string;
  fromChainageM: number | null;
  toChainageM: number | null;
  fromChainageText: string;
  toChainageText: string;
  side: 'LHS' | 'RHS' | 'BOTH' | '';
}

export interface RfiExtractionResult {
  extractionMethod: 'PDF_PAGE1_TEXT' | 'PDF_PAGE1_OCR' | 'IMAGE_OCR' | 'MANUAL_FALLBACK';
  ocrEngine?: 'RAPIDOCR_PPOCR_V4' | 'TESSERACT_LSTM' | 'PDF_EMBEDDED_TEXT' | 'NONE';
  processedPagesCount: 1;
  totalPagesInDocument: number;
  page1OnlyEnforced: boolean;
  rawTextPage1: string;
  previewImageBuffer: Buffer;
  previewImageMimeType: 'image/png';
  previewImageDataUrl: string;
  fields: ExtractedRfiFields;
  /** 0..100 integer percentage computed from real OCR token & field confidence (never 0% unless empty). */
  overallConfidence: number;
  fieldConfidences: Record<string, number>;
  lowConfidenceFields: string[];
  missingFields: string[];
  warnings: string[];
}

let ocrWorkerPromise: Promise<Worker> | null = null;

function resolveLocalTrainedDataDir(): string {
  try {
    const pkgPath = require.resolve('@tesseract.js-data/eng/package.json');
    const dir4 = path.join(path.dirname(pkgPath), '4.0.0');
    return dir4;
  } catch {
    return path.resolve(process.cwd(), 'node_modules/@tesseract.js-data/eng/4.0.0');
  }
}

async function getSharedOcrWorker(): Promise<Worker> {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const langPath = resolveLocalTrainedDataDir();
      const worker = await createWorker('eng', 1, {
        langPath,
        gzip: true,
        cacheMethod: 'readOnly',
        logger: () => {
          // Quiet OCR worker in API logs
        },
      });
      return worker;
    })().catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
}

class NodeCanvasFactory {
  create(width: number, height: number) {
    const canvas = createCanvas(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
    const context = canvas.getContext('2d');
    return { canvas, context };
  }
  reset(canvasAndContext: { canvas: any; context: any }, width: number, height: number) {
    canvasAndContext.canvas.width = Math.max(1, Math.floor(width));
    canvasAndContext.canvas.height = Math.max(1, Math.floor(height));
  }
  destroy(canvasAndContext: { canvas: any; context: any }) {
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
  }
}

/**
 * Strictly extracts Page 1 of a multi-page PDF so Pages 2..N are never parsed,
 * rendered, or OCR-processed as separate RFIs.
 */
async function extractPdfPage1TextAndPreview(pdfBuffer: Buffer): Promise<{
  totalPagesInDocument: number;
  embeddedTextPage1: string;
  previewPngBuffer: Buffer;
}> {
  const srcDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
  const totalPagesInDocument = Math.max(1, srcDoc.getPageCount());

  // Copy strictly Page 0 (first page) into an isolated 1-page PDF buffer
  const singlePagePdf = await PDFDocument.create();
  const [firstPage] = await singlePagePdf.copyPages(srcDoc, [0]);
  singlePagePdf.addPage(firstPage);
  const page1PdfBytes = await singlePagePdf.save();

  const pdfjsModulePath = require.resolve('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfjsWorkerPath = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
  const pdfjsPkgDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const standardFontDataUrl = pathToFileURL(path.join(pdfjsPkgDir, 'standard_fonts') + path.sep).href;
  const cMapUrl = pathToFileURL(path.join(pdfjsPkgDir, 'cmaps') + path.sep).href;
  const pdfjs: any = await import(pathToFileURL(pdfjsModulePath).href);
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(pdfjsWorkerPath).href;
  }

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(page1PdfBytes),
    standardFontDataUrl,
    cMapUrl,
    cMapPacked: true,
    useSystemFonts: true,
    disableFontFace: false,
    isEvalSupported: false,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  try {
    // Isolated 1-page doc: process strictly page 1 only
    const page = await doc.getPage(1);

    const textContent = await page.getTextContent();
    const lineBuckets = new Map<number, Array<{ x: number; str: string }>>();
    for (const item of (textContent?.items || []) as any[]) {
      const str = String(item?.str || '').trim();
      if (!str) continue;
      const tr = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
      const yBucket = Math.round(Number(tr[5] || 0) / 5) * 5;
      const x = Number(tr[4] || 0);
      const bucket = lineBuckets.get(yBucket) || [];
      bucket.push({ x, str });
      lineBuckets.set(yBucket, bucket);
    }

    const sortedLines = Array.from(lineBuckets.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([, items]) =>
        items
          .sort((a, b) => a.x - b.x)
          .map((i) => i.str)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean);

    const embeddedTextPage1 = sortedLines.join('\n').trim();

    const baseViewport = page.getViewport({ scale: 1 });
    const renderScale = Math.min(2.2, Math.max(1.4, 1500 / Math.max(400, baseViewport.width)));
    const viewport = page.getViewport({ scale: renderScale });

    const canvasFactory = new NodeCanvasFactory();
    const { canvas, context } = canvasFactory.create(viewport.width, viewport.height);
    await page.render({
      canvasContext: context as any,
      viewport,
      canvasFactory,
    }).promise;

    const previewPngBuffer = canvas.toBuffer('image/png');
    canvasFactory.destroy({ canvas, context });

    return {
      totalPagesInDocument,
      embeddedTextPage1,
      previewPngBuffer,
    };
  } finally {
    await doc.destroy().catch(() => {});
  }
}

async function prepareImagePreviewAndOcrBuffer(imageBuffer: Buffer): Promise<{
  previewPngBuffer: Buffer;
  ocrEnhancedBuffer: Buffer;
}> {
  const img = await loadImage(imageBuffer);
  const maxDim = 2000;
  const scale = img.width > maxDim ? maxDim / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const previewCanvas = createCanvas(w, h);
  const pCtx = previewCanvas.getContext('2d');
  pCtx.drawImage(img, 0, 0, w, h);
  const previewPngBuffer = previewCanvas.toBuffer('image/png');

  // Contrast-normalized grayscale buffer for handwritten / photographed forms
  const ocrCanvas = createCanvas(w, h);
  const oCtx = ocrCanvas.getContext('2d');
  oCtx.drawImage(img, 0, 0, w, h);
  const imgData = oCtx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const stretched = Math.max(0, Math.min(255, (lum - 115) * 1.65 + 128));
    d[i] = stretched;
    d[i + 1] = stretched;
    d[i + 2] = stretched;
  }
  oCtx.putImageData(imgData, 0, 0);
  const ocrEnhancedBuffer = ocrCanvas.toBuffer('image/png');

  return { previewPngBuffer, ocrEnhancedBuffer };
}

async function runOcrOnImageBuffer(buffer: Buffer): Promise<{ text: string; confidence: number }> {
  const worker = await getSharedOcrWorker();
  const result = await worker.recognize(buffer);
  const text = (result?.data?.text || '').trim();
  const confidence = Number(result?.data?.confidence || 0) / 100;
  return {
    text,
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
  };
}

export function normalizeRfiDateString(
  raw: string,
  options?: { allowSlashAsOneArtifact?: boolean }
): string {
  const s = String(raw || '').trim();
  if (!s) return '';

  const buildYear = (yStr: string): number => {
    if (yStr.length === 2) return 2000 + Number(yStr);
    if (yStr.length === 3 && yStr.startsWith('0')) return 2000 + Number(yStr.slice(1));
    return Number(yStr);
  };

  // 1. ISO YYYY-MM-DD
  const iso = s.match(/\b(20\d{2})[-\/\.](\d{1,2})[-\/\.](\d{1,2})\b/);
  if (iso) {
    const [, y, m, d] = iso;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }

  // 2. Explicit delimiters DD/MM/YYYY or DD/MM/0YY or DD/MM/YY
  const dmy = s.match(/\b(\d{1,2})[-\/\.\|](\d{1,2})[-\/\.\|](\d{2,4})\b/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = buildYear(dmy[3]);
    if (y >= 2000 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // 3. Single slash present where the other handwritten "/" was misread as "1" (e.g. "201/11026" -> 20/11/026)
  if (options?.allowSlashAsOneArtifact) {
    const halfSlash1 = s.match(/\b(\d{2})[1\|lI]\/(\d{2})(20\d{2}|0\d{2}|\d{2})\b/);
    if (halfSlash1) {
      const d = Number(halfSlash1[1]);
      const m = Number(halfSlash1[2]);
      const y = buildYear(halfSlash1[3]);
      if (y >= 2010 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    const halfSlash2 = s.match(/\b(\d{2})\/(\d{2})[1\|lI](20\d{2}|0\d{2}|\d{2})\b/);
    if (halfSlash2) {
      const d = Number(halfSlash2[1]);
      const m = Number(halfSlash2[2]);
      const y = buildYear(halfSlash2[3]);
      if (y >= 2010 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    // Compact handwritten date digits where slashes became '1' (e.g. "191111026" = 19/11/026, "20111026" = 20/11/026)
    const compact = s.replace(/\s+/g, '');
    const mYear = compact.match(/^(\d{4,6})(20\d{2}|0\d{2})$/);
    if (mYear) {
      const prefix = mYear[1];
      const y = buildYear(mYear[2]);
      if (y >= 2015 && y <= 2099) {
        let d = NaN;
        let m = NaN;
        // 6-digit prefix DD + 1 + MM + 1 (both slashes read as 1)
        if (prefix.length === 6 && prefix[2] === '1' && prefix[5] === '1') {
          d = Number(prefix.slice(0, 2));
          m = Number(prefix.slice(3, 5));
        } else if (prefix.length === 5 && prefix[2] === '1') {
          d = Number(prefix.slice(0, 2));
          m = Number(prefix.slice(3, 5));
        } else if (prefix.length === 5 && prefix[4] === '1') {
          d = Number(prefix.slice(0, 2));
          m = Number(prefix.slice(2, 4));
        } else if (prefix.length === 4) {
          d = Number(prefix.slice(0, 2));
          m = Number(prefix.slice(2, 4));
        }
        if (Number.isFinite(d) && Number.isFinite(m) && d >= 1 && d <= 31 && m >= 1 && m <= 12) {
          return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
      }
    }
  }

  // 4. DD MMM YYYY
  const months: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const dMonY = s.match(/\b(\d{1,2})[\s\-]([A-Za-z]{3,9})[\s\-\,]*(20\d{2}|\d{2})\b/);
  if (dMonY) {
    const d = Number(dMonY[1]);
    const mKey = dMonY[2].slice(0, 3).toLowerCase();
    const y = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
    if (months[mKey] && d >= 1 && d <= 31) {
      return `${y}-${months[mKey]}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

function parseChainageTokenToMetres(raw: string): number | null {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^(ch\.?|km)\s*/i, '')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return null;

  const plus = cleaned.match(/^(\d{2,3})\s*\+\s*(\d{1,3})$/);
  if (plus) {
    const km = Number(plus[1]);
    const m = Number(plus[2].padEnd(3, '0').slice(0, 3));
    if (Number.isFinite(km) && Number.isFinite(m) && m >= 0 && m < 1000) {
      return km * 1000 + m;
    }
  }

  const dot = cleaned.match(/^(\d{2,3})\.(\d{1,3})$/);
  if (dot) {
    const km = Number(dot[1]);
    const m = Number(dot[2].padEnd(3, '0').slice(0, 3));
    if (Number.isFinite(km) && Number.isFinite(m)) {
      return km * 1000 + m;
    }
  }

  const bare = Number(cleaned);
  if (Number.isFinite(bare) && bare >= 10000 && bare <= 999999) {
    return Math.round(bare);
  }
  return null;
}

function formatMetresPlus(m: number | null): string {
  if (m === null || !Number.isFinite(m)) return '';
  const km = Math.floor(m / 1000);
  const rem = Math.round(m % 1000);
  return `${km}+${String(rem).padStart(3, '0')}`;
}

function matchBfhlActivity(
  textCorpus: string,
  activities: IActivity[]
): {
  activity: IActivity | null;
  confidence: number;
} {
  const norm = textCorpus
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm || activities.length === 0) return { activity: null, confidence: 0 };

  const aliasRules: Array<{ pattern: RegExp; code: string; weight: number }> = [
    { pattern: /\bm[i1l]{1,2}l+[i1l]ng\b.*(?:above|over|>)\s*100\s*mm/i, code: 'MILLING_2', weight: 0.94 },
    { pattern: /\bm[i1l]{1,2}l+[i1l]ng\b.*(?:up\s*to|upto|<|<=)\s*100\s*mm/i, code: 'MILLING_1', weight: 0.94 },
    { pattern: /\b1b\b.*milling/i, code: 'MILLING_2', weight: 0.92 },
    { pattern: /\b1a\b.*milling/i, code: 'MILLING_1', weight: 0.92 },
    // Tolerant handwritten OCR matching for Tack Coat ("Tackcoat", "Tackcoef", "Tack Coes", "Tack Coot")
    { pattern: /\btac[k]?\s*c[o0ae]{1,2}[tfes]{1,3}\b|\btackc[o0ae]+/i, code: 'TACK_COAT', weight: 0.88 },
    { pattern: /\bpr[i1l]m[eo]\s*c[o0ae]{1,2}[tfes]{1,3}\b/i, code: 'PRIME_COAT', weight: 0.88 },
    { pattern: /\bgeocomposite\b|horizontal\s*drainage/i, code: 'DRAINAGE_GEOCOMPOSITE', weight: 0.92 },
    { pattern: /\bglass\s*fib(?:re|er)\s*grid\b|\bfibre\s*grid\b/i, code: 'CTB_FIBRE_GRID', weight: 0.92 },
    { pattern: /\b(?:ctb|ctsb|cement\s*treated\s*(?:crushed\s*stone\s*)?base)\b/i, code: 'CTSB', weight: 0.85 },
    { pattern: /\bdbm\b.*\brap\b/i, code: 'DBM_RAP', weight: 0.92 },
    { pattern: /\bdbm\b.*\bpmb\b|\bdbm\s*(?:virgin|laying)?\b/i, code: 'DBM', weight: 0.86 },
    { pattern: /\bbc\b.*\brap\b/i, code: 'BC_RAP', weight: 0.92 },
    { pattern: /\bbc\b|\bbituminous\s*concrete\b/i, code: 'BC_PMB', weight: 0.84 },
    { pattern: /\bsma\b|stone\s*matrix\s*asphalt/i, code: 'SMA', weight: 0.92 },
    { pattern: /\bdismantling\b.*\bwmm\b/i, code: 'DISMANTLING_WMM', weight: 0.92 },
    { pattern: /\bdismantling\b.*\bgsb\b/i, code: 'DISMANTLING_GSB', weight: 0.92 },
    { pattern: /\bexcavation\b.*shoulder/i, code: 'EXCAVATION_EARTHEN_SHOULDER', weight: 0.9 },
    { pattern: /\bloosening\b|\brecompaction\b/i, code: 'LOOSENING_RECOMPACTION', weight: 0.9 },
    { pattern: /\bsubgrade\b/i, code: 'SUBGRADE_EARTHEN_SHOULDERS', weight: 0.85 },
    { pattern: /\bshoulder\b.*\brap\b/i, code: 'SHOULDER_RAP_MIX', weight: 0.9 },
    { pattern: /\bgranular\s*shoulder\b/i, code: 'GRANULAR_SHOULDER', weight: 0.9 },
    { pattern: /\bgsb\b/i, code: 'GSB', weight: 0.8 },
    { pattern: /\bpcc\b.*m[\s\-]?15|\bpcc\b/i, code: 'PCC_M15', weight: 0.88 },
    { pattern: /\badditional\s*cement\b|\bcement\b/i, code: 'ADDITIONAL_CEMENT', weight: 0.72 },
    { pattern: /\bvirgin\s*aggregate\b/i, code: 'ADDITIONAL_VIRGIN_AGGREGATE', weight: 0.85 },
    { pattern: /\blime\b/i, code: 'ADDITIONAL_LIME', weight: 0.78 },
  ];

  // Careful: "Tack coat for BC" contains both "Tack coat" and "BC" — primary verb/subject wins if Tack Coat matches directly
  for (const rule of aliasRules) {
    if (rule.pattern.test(norm)) {
      const matched = activities.find((a) => a.code === rule.code);
      if (matched) {
        return { activity: matched, confidence: rule.weight };
      }
    }
  }

  // Fallback token overlap against activity shortName & boqDescription
  let best: IActivity | null = null;
  let bestScore = 0;
  for (const a of activities) {
    const tokens = a.shortName
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (tokens.length === 0) continue;
    const hits = tokens.filter((t) => norm.includes(t)).length;
    const score = hits / tokens.length;
    if (score > bestScore) {
      bestScore = score;
      best = a;
    }
  }

  if (best && bestScore >= 0.5) {
    return { activity: best, confidence: Number((0.55 + bestScore * 0.3).toFixed(2)) };
  }
  return { activity: null, confidence: 0 };
}

/**
 * Extracts spatial table-cell pairs from bounding boxes detected by RapidOCR,
 * pairing printed labels on any row with their right-side (or inline) handwritten/printed values.
 */
function extractSpatialCandidatesFromBoxes(boxes: OcrDetectedBox[]): {
  rawTextPage1: string;
  candidates: {
    rfiNumber?: { text: string; conf: number };
    submissionDate?: { text: string; conf: number };
    inspectionDate?: { text: string; conf: number };
    requestForInspection?: { text: string; conf: number };
    descriptionOfWorks?: { text: string; conf: number };
    chainage?: { text: string; conf: number };
    side?: { text: string; conf: number };
  };
} {
  if (!boxes || boxes.length === 0) {
    return { rawTextPage1: '', candidates: {} };
  }

  const heights = boxes.map((b) => b.h).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 14;
  const rowTolerance = Math.max(10, medianH * 0.85);

  const sorted = [...boxes].sort((a, b) => a.cy - b.cy || a.x1 - b.x1);
  const rows: OcrDetectedBox[][] = [];
  for (const box of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow) {
      const avgCy = lastRow.reduce((s, b) => s + b.cy, 0) / lastRow.length;
      if (Math.abs(box.cy - avgCy) <= rowTolerance) {
        lastRow.push(box);
        continue;
      }
    }
    rows.push([box]);
  }
  for (const row of rows) {
    row.sort((a, b) => a.x1 - b.x1);
  }

  const rawTextPage1 = rows.map((r) => r.map((b) => b.text).join('  ')).join('\n');

  const labelMatchers: Array<{ key: keyof ReturnType<typeof extractSpatialCandidatesFromBoxes>['candidates'] | 'IGNORE'; regex: RegExp }> = [
    { key: 'rfiNumber', regex: /^(?:r\.?\s*f\.?\s*i\.?|r[i1l]n[o0])\s*(?:n[o0]|number|#)?\.?\s*[:\-]?/i },
    { key: 'submissionDate', regex: /subm[i1l]ss[i1l][o0]n\s*date|date\s*[o0]f\s*subm/i },
    { key: 'inspectionDate', regex: /date\s*[o0]f\s*[i1]nspect|[i1]nspect[i1l][o0]n\s*date/i },
    { key: 'requestForInspection', regex: /requ[eo]st\s*for\s*[i1]nspect[i1l][o0]n\s*[o0]f\s*w[o0]rk|requ[eo]st\s*for\s*w[o0]rk|[a-z]*ct[i1l][o0]n\s*[o0]f\s*w[o0]rks?\s*[o0]f/i },
    { key: 'descriptionOfWorks', regex: /d[eo]scr[i1l]pt[i1l][o0]n\s*[o0]f\s*w[o0]rk/i },
    { key: 'chainage', regex: /l[o0]cat[i1l][o0][nr]\s*[\/\.\|]?\s*cha[i1l]nage|from\s*cha[i1l]nage|^cha[i1l]nage\s*[:\-]/i },
    { key: 'side', regex: /^s[i1l]d[eo]\s*[:\-]?/i },
    { key: 'IGNORE', regex: /^(?:time\s*of\s*inspect|work\s*particular|name\s*of\s*work|client|independent|concession|project|contractor|received|remark|status)/i },
  ];

  const matchLabel = (txt: string) => {
    for (const lm of labelMatchers) {
      if (lm.regex.test(txt.trim())) return lm.key;
    }
    return null;
  };

  const candidates: ReturnType<typeof extractSpatialCandidatesFromBoxes>['candidates'] = {};

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    for (let cIdx = 0; cIdx < row.length; cIdx++) {
      const cell = row[cIdx];
      const key = matchLabel(cell.text);
      if (!key || key === 'IGNORE') continue;
      if (key === 'rfiNumber' && /audited/i.test(cell.text)) continue;

      // Check inline value after colon inside the same detected span (e.g. "RINO:MH1HO/316" or "Side: RHS")
      const colonIdx = cell.text.indexOf(':');
      if (colonIdx >= 0 && colonIdx < cell.text.length - 2) {
        const afterColon = cell.text.slice(colonIdx + 1).trim();
        if (afterColon.length >= 2 && !/^(date|side|time|of|works)$/i.test(afterColon)) {
          if (!candidates[key]) {
            candidates[key] = { text: afterColon, conf: cell.conf };
          }
          continue;
        }
      }

      // Otherwise gather consecutive non-label value spans immediately to the right on the same row
      const valBoxes: OcrDetectedBox[] = [];
      for (let k = cIdx + 1; k < row.length; k++) {
        const nextBox = row[k];
        if (matchLabel(nextBox.text)) break;
        valBoxes.push(nextBox);
      }

      if (valBoxes.length > 0 && !candidates[key]) {
        const joined = valBoxes.map((b) => b.text).join(' ').trim();
        const avgConf = valBoxes.reduce((s, b) => s + b.conf, 0) / valBoxes.length;
        candidates[key] = { text: joined, conf: Number(avgConf.toFixed(3)) };
      }
    }
  }

  return { rawTextPage1, candidates };
}

/**
 * Position-agnostic multi-pattern parser for Page-1 RFI forms (printed or handwritten OCR).
 * Combines 2D spatial row-pair hints (when bounding boxes exist) with text-pattern parsing.
 * Never silently invents missing values.
 */
export function parseRfiFieldsFromText(
  rawText: string,
  baseOcrConfidence: number,
  activities: IActivity[],
  spatialBoxes?: OcrDetectedBox[]
): {
  fields: ExtractedRfiFields;
  fieldConfidences: Record<string, number>;
  lowConfidenceFields: string[];
  missingFields: string[];
  warnings: string[];
  overallConfidence: number;
} {
  const spatial = spatialBoxes && spatialBoxes.length > 0
    ? extractSpatialCandidatesFromBoxes(spatialBoxes)
    : null;
  const effectiveText = spatial?.rawTextPage1 && spatial.rawTextPage1.length >= rawText.length * 0.7
    ? spatial.rawTextPage1
    : rawText;

  const lines = String(effectiveText || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const fullText = lines.join('\n');

  const warnings: string[] = [];
  const fieldConfidences: Record<string, number> = {};

  // 1. RFI Number (prefer direct spatial pair next to "RFI NO:", ignore "RFI Audited by" footer)
  let rfiNumber = '';
  let rfiConf = 0;
  if (spatial?.candidates.rfiNumber?.text) {
    const spRfi = spatial.candidates.rfiNumber.text
      .replace(/^[:\-\|\s]+/, '')
      .split(/\s+/)[0]
      .trim();
    if (spRfi.length >= 2 && !/^(audited|request|status|form|page)$/i.test(spRfi)) {
      rfiNumber = spRfi;
      rfiConf = Math.min(0.95, Math.max(0.5, spatial.candidates.rfiNumber.conf));
    }
  }
  if (!rfiNumber) {
    const rfiPatterns = [
      /(?:RFI|RF1|R\.F\.I\.?|R[I1]NO)\s*(?:NO|No|Number|#)?\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/\.]{2,40})/i,
      /\b([A-Z]{2,8}\/[A-Z0-9]{1,8}\/\d{1,6}(?:\/[A-Z0-9]+)?)\b/,
      /\bRFI[-\/]\d{2,6}\b/i,
    ];
    for (const pat of rfiPatterns) {
      const m = fullText.match(pat);
      if (m) {
        const candidate = (m[1] || m[0]).trim();
        if (!/^(audited|request|status|form|page)$/i.test(candidate)) {
          rfiNumber = candidate;
          rfiConf = Math.min(0.95, Math.max(0.52, baseOcrConfidence));
          break;
        }
      }
    }
  }
  fieldConfidences.rfiNumber = rfiNumber ? Number(rfiConf.toFixed(2)) : 0;

  // 2. Submission Date & Inspection Date (tolerant of handwritten '/' read as '1')
  let submissionDate = '';
  let subConf = 0;
  if (spatial?.candidates.submissionDate?.text) {
    const parsedSpSub = normalizeRfiDateString(spatial.candidates.submissionDate.text, {
      allowSlashAsOneArtifact: true,
    });
    if (parsedSpSub) {
      submissionDate = parsedSpSub;
      const hadRawSlash = /[\/\-]/.test(spatial.candidates.submissionDate.text);
      subConf = hadRawSlash
        ? Math.min(0.95, spatial.candidates.submissionDate.conf)
        : Math.min(0.69, spatial.candidates.submissionDate.conf);
    }
  }
  if (!submissionDate) {
    const subDateMatch = fullText.match(
      /(?:Subm[i1l]ss[i1l][o0]n\s*Date|Date\s*of\s*Subm[i1l]ss[i1l][o0]n|Submitted\s*(?:On|Date))\s*[:\-]?\s*([^\n,;]{5,24})/i
    );
    if (subDateMatch) {
      submissionDate = normalizeRfiDateString(subDateMatch[1], {
        allowSlashAsOneArtifact: true,
      });
      if (submissionDate) {
        const hadRawSlash = /[\/\-]/.test(subDateMatch[1]);
        subConf = hadRawSlash ? Math.max(0.6, baseOcrConfidence) : 0.68;
      }
    }
  }
  fieldConfidences.submissionDate = submissionDate ? Number(subConf.toFixed(2)) : 0;

  let inspectionDate = '';
  let inspConf = 0;
  if (spatial?.candidates.inspectionDate?.text) {
    const parsedSpInsp = normalizeRfiDateString(spatial.candidates.inspectionDate.text, {
      allowSlashAsOneArtifact: true,
    });
    if (parsedSpInsp) {
      inspectionDate = parsedSpInsp;
      const hadRawSlash = /[\/\-]/.test(spatial.candidates.inspectionDate.text);
      inspConf = hadRawSlash
        ? Math.min(0.94, spatial.candidates.inspectionDate.conf)
        : Math.min(0.69, spatial.candidates.inspectionDate.conf);
    }
  }
  if (!inspectionDate) {
    const inspDateMatch = fullText.match(
      /(?:Date\s*of\s*Inspect[i1l][o0]n|Inspect[i1l][o0]n\s*Date)\s*[:\-]?\s*([^\n,;]{5,24})/i
    );
    if (inspDateMatch) {
      inspectionDate = normalizeRfiDateString(inspDateMatch[1], {
        allowSlashAsOneArtifact: true,
      });
      if (inspectionDate) {
        const hadRawSlash = /[\/\-]/.test(inspDateMatch[1]);
        inspConf = hadRawSlash ? Math.max(0.58, baseOcrConfidence) : 0.68;
      }
    }
  }
  fieldConfidences.inspectionDate = inspectionDate ? Number(inspConf.toFixed(2)) : 0;

  // 3. Request for Inspection of Works
  let requestForInspection = '';
  let reqConf = 0;
  if (spatial?.candidates.requestForInspection?.text) {
    const spReq = spatial.candidates.requestForInspection.text.trim();
    if (spReq.length >= 3 && !/^\(?\s*rfi\s*\)?$/i.test(spReq)) {
      requestForInspection = spReq;
      reqConf = Math.min(0.94, Math.max(0.55, spatial.candidates.requestForInspection.conf));
    }
  }
  if (!requestForInspection) {
    let reqIdx = lines.findIndex((l) => /requ[eo]st\s*for\s*inspect[i1l][o0]n\s*of\s*works/i.test(l));
    if (reqIdx < 0) {
      reqIdx = lines.findIndex(
        (l) =>
          /request\s*for\s*inspection/i.test(l) &&
          !/^\s*request\s*for\s*inspection\s*(?:\(\s*rfi\s*\))?\s*$/i.test(l)
      );
    }
    if (reqIdx >= 0) {
      const inline = lines[reqIdx]
        .replace(/^.*?requ[eo]st\s*for\s*inspect[i1l][o0]n(?:\s*of\s*works(?:\s*of)?)?\s*[:\-]?\s*/i, '')
        .trim();
      if (
        inline &&
        inline.length >= 3 &&
        !/^\(?\s*rfi\s*\)?$/i.test(inline) &&
        !/^description/i.test(inline)
      ) {
        requestForInspection = inline;
        reqConf = Math.min(0.92, Math.max(0.52, baseOcrConfidence));
      } else if (
        lines[reqIdx + 1] &&
        !/^(description|location|chainage|work\s*particulars|date|received|rfi\s*no)/i.test(
          lines[reqIdx + 1]
        )
      ) {
        requestForInspection = lines[reqIdx + 1];
        reqConf = Math.min(0.9, Math.max(0.5, baseOcrConfidence));
      }
    }
  }
  fieldConfidences.requestForInspection = requestForInspection ? Number(reqConf.toFixed(2)) : 0;

  // 4. Description of Works
  let descriptionOfWorks = '';
  let descConf = 0;
  if (spatial?.candidates.descriptionOfWorks?.text) {
    const spDesc = spatial.candidates.descriptionOfWorks.text.trim();
    if (spDesc.length >= 3) {
      descriptionOfWorks = spDesc;
      descConf = Math.min(0.92, Math.max(0.55, spatial.candidates.descriptionOfWorks.conf));
    }
  }
  if (!descriptionOfWorks) {
    const descIdx = lines.findIndex((l) => /d[eo]scr[i1l]pt[i1l][o0]n\s*of\s*works?/i.test(l));
    if (descIdx >= 0) {
      const inline = lines[descIdx]
        .replace(/^.*?d[eo]scr[i1l]pt[i1l][o0]n\s*of\s*works?\s*[:\-]?\s*/i, '')
        .trim();
      if (inline && inline.length >= 3 && !/^(location|chainage)/i.test(inline)) {
        descriptionOfWorks = inline;
        descConf = Math.min(0.92, Math.max(0.52, baseOcrConfidence));
      } else if (
        lines[descIdx + 1] &&
        !/^(location|chainage|work\s*particulars|side|date)/i.test(lines[descIdx + 1])
      ) {
        descriptionOfWorks = lines[descIdx + 1];
        descConf = Math.min(0.9, Math.max(0.5, baseOcrConfidence));
      }
    }
  }
  fieldConfidences.descriptionOfWorks = descriptionOfWorks ? Number(descConf.toFixed(2)) : 0;

  // 5. Chainage Range (From - To) — supports "189+910T0190+800", "TO", "to", "-", "->"
  let fromChainageM: number | null = null;
  let toChainageM: number | null = null;
  let chainageConf = 0;
  const chainageRangeRegex =
    /(?:ch\.?|km)?\s*(\d{2,3}\s*[\+\.]\s*\d{3})\s*(?:[tT][oO0]|–|—|-|->)\s*(?:ch\.?|km)?\s*(\d{2,3}\s*[\+\.]\s*\d{3})/;

  if (spatial?.candidates.chainage?.text) {
    const spCh = spatial.candidates.chainage.text.match(chainageRangeRegex);
    if (spCh) {
      fromChainageM = parseChainageTokenToMetres(spCh[1]);
      toChainageM = parseChainageTokenToMetres(spCh[2]);
      chainageConf = Math.min(0.95, Math.max(0.65, spatial.candidates.chainage.conf));
    }
  }

  if (fromChainageM === null) {
    const chLine = lines.find((l) =>
      /l[o0]cat[i1l][o0][nr]\s*[\/\.\|]?\s*cha[i1l]nage|cha[i1l]nage\s*[:\-]|from\s*cha[i1l]nage/i.test(l)
    );
    const preferredMatch =
      (chLine ? chLine.match(chainageRangeRegex) : null) || fullText.match(chainageRangeRegex);

    if (preferredMatch) {
      let candidateText = preferredMatch[0];
      if (
        /name\s*of\s*w[a-z]{2,5}|muzaff|har[il]dwar|section\s*from|baharampore|overlay\s*work/i.test(chLine || '') ||
        fullText.indexOf(candidateText) === fullText.search(/(?:section|corridor)\s*from/i)
      ) {
        const rest = fullText.replace(candidateText, '');
        const nextM = rest.match(chainageRangeRegex);
        if (nextM) candidateText = nextM[0];
      }
      const finalM = candidateText.match(chainageRangeRegex);
      if (finalM) {
        fromChainageM = parseChainageTokenToMetres(finalM[1]);
        toChainageM = parseChainageTokenToMetres(finalM[2]);
        chainageConf = Math.max(0.58, baseOcrConfidence);
      }
    }

    if (
      fromChainageM !== null &&
      /name\s*of\s*w[a-z]{2,5}|muzaff|har[il]dwar|overlay\s*work/i.test(chLine || '')
    ) {
      fromChainageM = null;
      toChainageM = null;
    }
    if (fromChainageM === null) {
      const nonHeaderText = lines
        .filter((l) => !/name\s*of\s*w[a-z]{2,5}|baharampore|har[il]dwar|muzaff|section\s*from|overlay\s*work/i.test(l))
        .join('\n');
      const nhMatch = nonHeaderText.match(chainageRangeRegex);
      if (nhMatch) {
        fromChainageM = parseChainageTokenToMetres(nhMatch[1]);
        toChainageM = parseChainageTokenToMetres(nhMatch[2]);
        chainageConf = Math.max(0.55, baseOcrConfidence);
      }
    }
  }

  const fromChainageText = formatMetresPlus(fromChainageM);
  const toChainageText = formatMetresPlus(toChainageM);

  fieldConfidences.fromChainageM = fromChainageM !== null ? Number(chainageConf.toFixed(2)) : 0;
  fieldConfidences.toChainageM = toChainageM !== null ? Number(chainageConf.toFixed(2)) : 0;

  if (
    fromChainageM !== null &&
    (fromChainageM < BFHL_CORRIDOR_MIN_CHAINAGE_M || fromChainageM > BFHL_CORRIDOR_MAX_CHAINAGE_M)
  ) {
    warnings.push(
      `Extracted From Chainage (${fromChainageText}) is outside BFHL corridor (${formatMetresPlus(BFHL_CORRIDOR_MIN_CHAINAGE_M)} to ${formatMetresPlus(BFHL_CORRIDOR_MAX_CHAINAGE_M)}). Verify before linking daily work.`
    );
  }
  if (
    toChainageM !== null &&
    (toChainageM < BFHL_CORRIDOR_MIN_CHAINAGE_M || toChainageM > BFHL_CORRIDOR_MAX_CHAINAGE_M)
  ) {
    warnings.push(
      `Extracted To Chainage (${toChainageText}) is outside BFHL corridor (${formatMetresPlus(BFHL_CORRIDOR_MIN_CHAINAGE_M)} to ${formatMetresPlus(BFHL_CORRIDOR_MAX_CHAINAGE_M)}). Verify before linking daily work.`
    );
  }

  // 6. Side (LHS / RHS / BOTH)
  let side: 'LHS' | 'RHS' | 'BOTH' | '' = '';
  let sideConf = 0;
  if (spatial?.candidates.side?.text) {
    const m = spatial.candidates.side.text.match(/\b(LHS|RHS|BOTH)\b/i);
    if (m) {
      side = m[1].toUpperCase() as 'LHS' | 'RHS' | 'BOTH';
      sideConf = Math.min(0.95, Math.max(0.7, spatial.candidates.side.conf));
    }
  }
  if (!side) {
    const sideLabelMatch = fullText.match(/S[i1l]d[eo]\s*[:\-]?\s*(LHS|RHS|BOTH)\b/i);
    if (sideLabelMatch) {
      side = sideLabelMatch[1].toUpperCase() as 'LHS' | 'RHS' | 'BOTH';
      sideConf = Math.max(0.68, baseOcrConfidence);
    } else {
      const hasLhs = /\bLHS\b/i.test(fullText);
      const hasRhs = /\bRHS\b/i.test(fullText);
      if (hasLhs && hasRhs) side = 'BOTH';
      else if (hasLhs) side = 'LHS';
      else if (hasRhs) side = 'RHS';
      if (side) sideConf = Math.max(0.62, baseOcrConfidence);
    }
  }
  fieldConfidences.side = side ? Number(sideConf.toFixed(2)) : 0;

  // 7. Match BFHL BOQ Activity (using Request for Inspection + Description of Works)
  const activityCorpus = [requestForInspection, descriptionOfWorks].filter(Boolean).join(' ');
  const actMatch = matchBfhlActivity(activityCorpus, activities);
  fieldConfidences.activityId = actMatch.activity ? actMatch.confidence : 0;

  const requiredCheckKeys = [
    'rfiNumber',
    'submissionDate',
    'requestForInspection',
    'activityId',
    'descriptionOfWorks',
    'fromChainageM',
    'toChainageM',
    'side',
  ];

  const missingFields = requiredCheckKeys.filter((k) => {
    if (k === 'rfiNumber') return !rfiNumber;
    if (k === 'submissionDate') return !submissionDate;
    if (k === 'requestForInspection') return !requestForInspection;
    if (k === 'activityId') return !actMatch.activity;
    if (k === 'descriptionOfWorks') return !descriptionOfWorks;
    if (k === 'fromChainageM') return fromChainageM === null;
    if (k === 'toChainageM') return toChainageM === null;
    if (k === 'side') return !side;
    return false;
  });

  const lowConfidenceFields = requiredCheckKeys.filter((k) => (fieldConfidences[k] ?? 0) < 0.84);
  if (inspectionDate && (fieldConfidences.inspectionDate ?? 0) < 0.84) {
    lowConfidenceFields.push('inspectionDate');
  }
  const confVals = requiredCheckKeys.map((k) => fieldConfidences[k] || 0);
  const extractedCount = requiredCheckKeys.length - missingFields.length;

  // Honest 0..100 integer percentage from real field confidences + raw OCR confidence
  let overallConfidence = 0;
  if (extractedCount > 0) {
    const fieldMean = confVals.reduce((s, v) => s + v, 0) / requiredCheckKeys.length;
    overallConfidence = Math.round(fieldMean * 100);
  } else if (baseOcrConfidence > 0 && fullText.trim().length > 0) {
    overallConfidence = Math.round(Math.min(0.45, baseOcrConfidence) * 100);
  }

  if (missingFields.length > 0) {
    warnings.push(
      `Some fields could not be confidently extracted from Page 1 (${missingFields.join(', ')}). Review and fill manually before submitting.`
    );
  }

  return {
    fields: {
      rfiNumber,
      submissionDate,
      inspectionDate,
      requestForInspection,
      activityId: actMatch.activity ? String(actMatch.activity._id) : '',
      activityShortName: actMatch.activity?.shortName || '',
      boqSNo: actMatch.activity?.boqSNo || '',
      descriptionOfWorks,
      fromChainageM,
      toChainageM,
      fromChainageText,
      toChainageText,
      side,
    },
    fieldConfidences,
    lowConfidenceFields,
    missingFields,
    warnings,
    overallConfidence,
  };
}

export class RfiExtractionService {
  /**
   * Extracts RFI metadata strictly from Page 1 of a PDF (even if 150 pages) or a single image.
   * Prefers RapidOCR spatial table extraction for printed + handwritten forms, falling back cleanly
   * to offline Tesseract.js if RapidOCR is unavailable. Never discards multi-page originals.
   */
  public static async extractPage1(params: {
    buffer: Buffer;
    mimeType: string;
    fileName: string;
  }): Promise<RfiExtractionResult> {
    const normMime = validateRfiDocumentMagicBytes(params.buffer, params.mimeType);
    const activities = await Activity.find({ isActive: true }).sort({ displayOrder: 1 }).lean();

    let totalPagesInDocument = 1;
    let rawTextPage1 = '';
    let baseConfidence = 0;
    let extractionMethod: RfiExtractionResult['extractionMethod'] = 'MANUAL_FALLBACK';
    let ocrEngine: RfiExtractionResult['ocrEngine'] = 'NONE';
    let spatialBoxes: OcrDetectedBox[] | undefined;
    let previewPngBuffer: Buffer;
    const warnings: string[] = [];

    if (normMime === 'application/pdf') {
      const pdfRes = await extractPdfPage1TextAndPreview(params.buffer);
      totalPagesInDocument = pdfRes.totalPagesInDocument;
      previewPngBuffer = pdfRes.previewPngBuffer;

      if (totalPagesInDocument > 1) {
        warnings.push(
          `Uploaded PDF has ${totalPagesInDocument} pages; strictly extracted Page 1 only (pages 2–${totalPagesInDocument} preserved in original file and ignored for RFI extraction).`
        );
      }

      if (pdfRes.embeddedTextPage1.replace(/\s+/g, '').length >= 60) {
        rawTextPage1 = pdfRes.embeddedTextPage1;
        extractionMethod = 'PDF_PAGE1_TEXT';
        ocrEngine = 'PDF_EMBEDDED_TEXT';
        baseConfidence = 0.92;
      } else {
        // Scanned PDF Page 1 -> run RapidOCR on Page-1 PNG first, fall back to Tesseract
        const rapid = await RapidOcrBridge.recognizeImage(pdfRes.previewPngBuffer);
        if (rapid.available && rapid.boxes.length > 0) {
          spatialBoxes = rapid.boxes;
          ocrEngine = 'RAPIDOCR_PPOCR_V4';
          baseConfidence = rapid.meanConfidence;
          extractionMethod = 'PDF_PAGE1_OCR';
          rawTextPage1 = rapid.boxes.map((b) => b.text).join('\n');
        } else {
          if (rapid.error) {
            warnings.push(`Primary handwritten OCR engine unavailable (${rapid.error}); used Tesseract fallback.`);
          }
          const ocr = await runOcrOnImageBuffer(pdfRes.previewPngBuffer);
          rawTextPage1 = ocr.text || pdfRes.embeddedTextPage1;
          ocrEngine = rawTextPage1 ? 'TESSERACT_LSTM' : 'NONE';
          extractionMethod = rawTextPage1 ? 'PDF_PAGE1_OCR' : 'MANUAL_FALLBACK';
          baseConfidence = ocr.confidence;
        }
      }
    } else {
      const prepared = await prepareImagePreviewAndOcrBuffer(params.buffer);
      previewPngBuffer = prepared.previewPngBuffer;

      // Pass full color uploaded image (resized gracefully inside RapidOCR) for handwritten blue-ink fidelity
      const rapid = await RapidOcrBridge.recognizeImage(params.buffer);
      if (rapid.available && rapid.boxes.length > 0) {
        spatialBoxes = rapid.boxes;
        ocrEngine = 'RAPIDOCR_PPOCR_V4';
        baseConfidence = rapid.meanConfidence;
        extractionMethod = 'IMAGE_OCR';
        rawTextPage1 = rapid.boxes.map((b) => b.text).join('\n');
      } else {
        if (rapid.error) {
          warnings.push(`Primary handwritten OCR engine unavailable (${rapid.error}); used Tesseract fallback.`);
        }
        const rawOcr = await runOcrOnImageBuffer(prepared.previewPngBuffer);
        const enhancedOcr =
          rawOcr.text.length < 180 ? await runOcrOnImageBuffer(prepared.ocrEnhancedBuffer) : null;

        if (enhancedOcr && enhancedOcr.text.length > rawOcr.text.length) {
          rawTextPage1 = enhancedOcr.text;
          baseConfidence = enhancedOcr.confidence;
        } else {
          rawTextPage1 = rawOcr.text;
          baseConfidence = rawOcr.confidence;
        }
        ocrEngine = rawTextPage1 ? 'TESSERACT_LSTM' : 'NONE';
        extractionMethod = rawTextPage1 ? 'IMAGE_OCR' : 'MANUAL_FALLBACK';
      }
    }

    const parsed = parseRfiFieldsFromText(rawTextPage1, baseConfidence, activities, spatialBoxes);
    const finalRawText = spatialBoxes
      ? extractSpatialCandidatesFromBoxes(spatialBoxes).rawTextPage1 || rawTextPage1
      : rawTextPage1;
    const previewImageDataUrl = `data:image/png;base64,${previewPngBuffer.toString('base64')}`;

    return {
      extractionMethod,
      ocrEngine,
      processedPagesCount: 1,
      totalPagesInDocument,
      page1OnlyEnforced: true,
      rawTextPage1: finalRawText,
      previewImageBuffer: previewPngBuffer,
      previewImageMimeType: 'image/png',
      previewImageDataUrl,
      fields: parsed.fields,
      overallConfidence: parsed.overallConfidence,
      fieldConfidences: parsed.fieldConfidences,
      lowConfidenceFields: parsed.lowConfidenceFields,
      missingFields: parsed.missingFields,
      warnings: [...warnings, ...parsed.warnings],
    };
  }
}
