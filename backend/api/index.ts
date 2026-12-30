import type { Request, Response } from 'express';
import { createApp } from '../src/app';
import { connectDatabase } from '../src/config/db';
import { ensureBfhlMasterData } from '../src/utils/seedBfhlMaster';

const app = createApp();
let masterReadyPromise: Promise<void> | null = null;

export default async function handler(req: Request, res: Response) {
  await connectDatabase({
    onConnected: async () => {
      await ensureBfhlMasterData();
    },
  });

  if (!masterReadyPromise) {
    masterReadyPromise = ensureBfhlMasterData().catch((err) => {
      masterReadyPromise = null;
      throw err;
    });
  }
  await masterReadyPromise;

  return app(req, res);
}
