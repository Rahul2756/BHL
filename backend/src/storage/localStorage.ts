import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { config } from '../config/env';

export interface StoredFileResult {
  storageProvider: 'LOCAL';
  storageKey: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

class LocalStorageAdapter {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  public getAbsoluteFilePath(storageKey: string): string {
    const normalized = path.normalize(storageKey).replace(/^(\.\.[/\\])+/, '');
    const resolved = path.resolve(this.rootDir, normalized);
    if (!resolved.startsWith(path.resolve(this.rootDir))) {
      throw new Error('Invalid storage path traversal attempt.');
    }
    return resolved;
  }

  public async save(
    buffer: Buffer,
    originalFileName: string,
    mimeType: string,
    subfolder: string
  ): Promise<StoredFileResult> {
    const ext = path.extname(originalFileName) || '.jpg';
    const uniqueName = `${crypto.randomUUID()}_${Date.now()}${ext}`;
    const safeSub = subfolder.replace(/^[/\\]+/, '');
    const storageKey = path.posix.join(safeSub.replace(/\\/g, '/'), uniqueName);
    const absPath = this.getAbsoluteFilePath(storageKey);

    await fs.promises.mkdir(path.dirname(absPath), { recursive: true });
    await fs.promises.writeFile(absPath, buffer);

    return {
      storageProvider: 'LOCAL',
      storageKey,
      originalFileName,
      mimeType,
      fileSizeBytes: buffer.length,
    };
  }

  public async exists(storageKey: string): Promise<boolean> {
    try {
      const absPath = this.getAbsoluteFilePath(storageKey);
      await fs.promises.access(absPath, fs.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  }

  public async delete(storageKey: string): Promise<void> {
    try {
      const absPath = this.getAbsoluteFilePath(storageKey);
      await fs.promises.unlink(absPath);
    } catch {
      // Ignore missing files during rollback/cleanup
    }
  }
}

export const storageAdapter = new LocalStorageAdapter(config.photoStorageDir);
export const ieDocumentStorageAdapter = new LocalStorageAdapter(config.ieDocumentsDir);
