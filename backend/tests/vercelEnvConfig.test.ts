import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { validateMongoUri } from '../src/config/env';
import { resolveAlignmentFilePath, DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH } from '../src/utils/chainageGpsVerifier';

describe('BFHL Vercel Config & MONGODB_URI Validation', () => {
  it('1. Trims valid MONGODB_URI values and accepts mongodb:// and mongodb+srv://', () => {
    expect(validateMongoUri('  mongodb://localhost:27017/bfhl_field_portal  ', 'production')).toBe(
      'mongodb://localhost:27017/bfhl_field_portal'
    );
    expect(
      validateMongoUri('  mongodb+srv://user:pass@cluster.example.mongodb.net/bfhl_field_portal  ', 'production')
    ).toBe('mongodb+srv://user:pass@cluster.example.mongodb.net/bfhl_field_portal');
  });

  it('2. Rejects placeholder or invalid MONGODB_URI schemes without exposing credentials', () => {
    const fakeSecret = 'SuperSecretPassword999';
    expect(() =>
      validateMongoUri('Your BFHL MongoDB Atlas connection string from backend/.env', 'production')
    ).toThrow(/Invalid MONGODB_URI scheme/);

    let caughtMessage = '';
    try {
      validateMongoUri(`invalid://${fakeSecret}@bad-host`, 'production');
    } catch (err) {
      caughtMessage = err instanceof Error ? err.message : String(err);
    }
    expect(caughtMessage).toContain('Invalid MONGODB_URI scheme');
    expect(caughtMessage).not.toContain(fakeSecret);

    expect(() => validateMongoUri('', 'production')).toThrow(/mandatory in production/i);
    expect(validateMongoUri('', 'test')).toBe('mongodb://localhost:27017/bfhl_field_portal');
  });

  it('3. Configures backend/vercel.json with framework:null, /api/* -> api/index.ts rewrite, and CSV includeFiles', () => {
    const vercelJsonPath = path.resolve(__dirname, '../vercel.json');
    const parsed = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));

    expect(parsed.framework).toBeNull();
    expect(parsed.rewrites).toEqual([
      {
        source: '/api/(.*)',
        destination: '/api/index.ts',
      },
    ]);
    expect(parsed.functions?.['api/index.ts']?.includeFiles).toBe('../Data/BFHL 191.7 to 202.5.csv');

    const apiIndexPath = path.resolve(__dirname, '../api/index.ts');
    expect(fs.existsSync(apiIndexPath)).toBe(true);

    const alignmentPath = resolveAlignmentFilePath(DEFAULT_BFHL_CSV_ALIGNMENT_RELATIVE_PATH);
    expect(alignmentPath).toBeTruthy();
    expect(fs.existsSync(alignmentPath!)).toBe(true);
  });
});
