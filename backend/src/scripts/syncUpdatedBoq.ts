import fs from 'fs';
import path from 'path';
import { BSON } from 'mongodb';
import { connectDatabase, disconnectDatabase, getDatabaseStatus } from '../config/db';
import { Project } from '../models';
import { syncUpdatedBoqMaster } from '../utils/syncUpdatedBoq';

const { EJSON } = BSON;

async function main() {
  await connectDatabase();
  const status = getDatabaseStatus();
  const db = Project.collection.conn.db;
  if (!status.connected || !db) {
    throw new Error('Failed to connect to BFHL MongoDB.');
  }

  // 1. Pre-sync verified full database backup
  const backupDir = path.resolve(
    process.env.BFHL_BACKUP_DIR ||
      'C:/Users/hp/.gemini/antigravity/brain/f7951149-875f-47c4-99cb-64e4ba384196/scratch/backups'
  );
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `bfhl_pre_boq_sync_${stamp}.ejson`);

  const collections = await db.listCollections().toArray();
  const snapshot: Record<string, any> = {
    createdAt: new Date().toISOString(),
    dbName: status.name,
    host: status.host,
    collections: {},
  };

  for (const col of collections.sort((a, b) => a.name.localeCompare(b.name))) {
    snapshot.collections[col.name] = await db.collection(col.name).find({}).toArray();
  }

  fs.writeFileSync(backupFile, EJSON.stringify(snapshot, undefined, 2, { relaxed: false }), 'utf-8');
  const parsed = EJSON.parse(fs.readFileSync(backupFile, 'utf-8'), { relaxed: false }) as any;
  for (const col of collections) {
    if (!Array.isArray(parsed.collections?.[col.name])) {
      throw new Error(`Backup recoverability verification failed for ${col.name}`);
    }
  }
  const backupSizeBytes = fs.statSync(backupFile).size;

  // 2. Run idempotent UpdatedBOQ01 master synchronization
  const report = await syncUpdatedBoqMaster();

  console.log('---BOQ_SYNC_REPORT_START---');
  console.log(
    JSON.stringify(
      {
        backupFile,
        backupSizeBytes,
        report,
      },
      null,
      2
    )
  );
  console.log('---BOQ_SYNC_REPORT_END---');

  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});
