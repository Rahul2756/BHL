import path from 'path';
import fs from 'fs';
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';

export interface OcrDetectedBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  h: number;
  text: string;
  conf: number;
}

export interface RapidOcrResponse {
  available: boolean;
  engine: 'RAPIDOCR_PPOCR_V4';
  imageWidth: number;
  imageHeight: number;
  meanConfidence: number;
  boxes: OcrDetectedBox[];
  error?: string;
}

interface PendingRequest {
  resolve: (value: any) => void;
  reject: (reason?: any) => void;
  timer: NodeJS.Timeout;
}

function resolvePythonScriptPath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../python/rfi_ocr.py'),
    path.resolve(process.cwd(), 'python/rfi_ocr.py'),
    path.resolve(process.cwd(), 'backend/python/rfi_ocr.py'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

class RapidOcrBridgeImpl {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private stdoutBuffer = '';
  private pending = new Map<string, PendingRequest>();
  private reqCounter = 0;
  private unavailableReason: string | null = null;
  private idleShutdownTimer: NodeJS.Timeout | null = null;

  private resetIdleTimer(): void {
    if (this.idleShutdownTimer) {
      clearTimeout(this.idleShutdownTimer);
    }
    this.idleShutdownTimer = setTimeout(() => {
      void this.shutdown();
    }, 90_000);
    if (this.idleShutdownTimer.unref) {
      this.idleShutdownTimer.unref();
    }
  }

  private async ensureStarted(): Promise<void> {
    if (this.proc && this.readyPromise) {
      return this.readyPromise;
    }

    const scriptPath = resolvePythonScriptPath();
    if (!scriptPath) {
      this.unavailableReason = 'backend/python/rfi_ocr.py script not found';
      throw new Error(this.unavailableReason);
    }

    const pythonBin = process.env.RFI_OCR_PYTHON?.trim() || 'python';

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const child = spawn(pythonBin, ['-u', scriptPath], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      this.proc = child;
      this.stdoutBuffer = '';

      const startupTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.unavailableReason = 'Timed out starting RapidOCR Python worker';
          void this.shutdown();
          reject(new Error(this.unavailableReason));
        }
      }, 25_000);
      if (startupTimeout.unref) startupTimeout.unref();

      let stderrTail = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-1000);
      });

      child.on('error', (err) => {
        clearTimeout(startupTimeout);
        this.cleanupProcessState(err);
        if (!settled) {
          settled = true;
          this.unavailableReason = err.message;
          reject(err);
        }
      });

      child.on('exit', (code) => {
        clearTimeout(startupTimeout);
        const exitErr = new Error(
          `RapidOCR Python worker exited (code ${code})${stderrTail ? `: ${stderrTail}` : ''}`
        );
        this.cleanupProcessState(exitErr);
        if (!settled) {
          settled = true;
          this.unavailableReason = exitErr.message;
          reject(exitErr);
        }
      });

      child.stdout.on('data', (chunk: Buffer) => {
        this.stdoutBuffer += chunk.toString('utf8');
        let idx: number;
        while ((idx = this.stdoutBuffer.indexOf('\n')) >= 0) {
          const rawLine = this.stdoutBuffer.slice(0, idx).trim();
          this.stdoutBuffer = this.stdoutBuffer.slice(idx + 1);
          if (!rawLine) continue;

          try {
            const msg = JSON.parse(rawLine);
            if (msg.ready && !settled) {
              settled = true;
              clearTimeout(startupTimeout);
              this.unavailableReason = null;
              resolve();
              continue;
            }
            if (msg.id && this.pending.has(msg.id)) {
              const p = this.pending.get(msg.id)!;
              this.pending.delete(msg.id);
              clearTimeout(p.timer);
              if (msg.success) {
                p.resolve(msg);
              } else {
                p.reject(new Error(msg.error || 'RapidOCR recognition failed'));
              }
            }
          } catch {
            // Ignore stray non-JSON stdout
          }
        }
      });
    });

    return this.readyPromise;
  }

  private cleanupProcessState(err: Error): void {
    this.proc = null;
    this.readyPromise = null;
    if (this.idleShutdownTimer) {
      clearTimeout(this.idleShutdownTimer);
      this.idleShutdownTimer = null;
    }
    for (const [, req] of this.pending.entries()) {
      clearTimeout(req.timer);
      req.reject(err);
    }
    this.pending.clear();
  }

  public async recognizeImage(buffer: Buffer): Promise<RapidOcrResponse> {
    try {
      await this.ensureStarted();
      if (!this.proc) {
        throw new Error(this.unavailableReason || 'RapidOCR process unavailable');
      }

      const id = `rfi_ocr_${++this.reqCounter}_${Date.now()}`;
      const imageBase64 = buffer.toString('base64');

      const result = await new Promise<any>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error('RapidOCR request timed out after 35s'));
        }, 35_000);
        if (timer.unref) timer.unref();

        this.pending.set(id, { resolve, reject, timer });
        this.proc!.stdin.write(JSON.stringify({ id, imageBase64 }) + '\n');
      });

      this.resetIdleTimer();
      return {
        available: true,
        engine: 'RAPIDOCR_PPOCR_V4',
        imageWidth: Number(result.imageWidth || 0),
        imageHeight: Number(result.imageHeight || 0),
        meanConfidence: Number(result.meanConfidence || 0),
        boxes: Array.isArray(result.boxes) ? result.boxes : [],
      };
    } catch (err: any) {
      return {
        available: false,
        engine: 'RAPIDOCR_PPOCR_V4',
        imageWidth: 0,
        imageHeight: 0,
        meanConfidence: 0,
        boxes: [],
        error: err?.message || 'RapidOCR unavailable',
      };
    }
  }

  public async shutdown(): Promise<void> {
    const child = this.proc;
    this.cleanupProcessState(new Error('RapidOCR worker shut down'));
    if (child) {
      try {
        child.stdin.write(JSON.stringify({ cmd: 'shutdown' }) + '\n');
        child.stdin.end();
      } catch {
        // Ignore
      }
      setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore
        }
      }, 250).unref();
    }
  }
}

export const RapidOcrBridge = new RapidOcrBridgeImpl();
