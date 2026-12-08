import { connectDatabase, disconnectDatabase } from '../config/db';
import { ensureBfhlMasterData } from '../utils/seedBfhlMaster';

async function run() {
  await connectDatabase();
  await ensureBfhlMasterData();
  console.log('BFHL master data seeded successfully (no fake users or submissions created).');
  await disconnectDatabase();
}

run().catch((err) => {
  console.error('Failed to seed BFHL master data:', err);
  process.exit(1);
});
