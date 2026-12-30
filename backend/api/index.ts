import type { Request, Response } from 'express';
import {
  applyCorsHeadersToResponse,
  createCorsMiddleware,
  runCorsMiddleware,
} from '../src/config/cors';

const corsMiddleware = createCorsMiddleware();

let cachedApp: ReturnType<(typeof import('../src/app'))['createApp']> | null = null;
let masterReadyPromise: Promise<void> | null = null;

async function getApp() {
  if (!cachedApp) {
    const { createApp } = await import('../src/app');
    cachedApp = createApp();
  }
  return cachedApp;
}

async function ensureMasterDataIfNeeded(): Promise<void> {
  const { Project, Activity } = await import('../src/models');
  const [projectExists, activeCount] = await Promise.all([
    Project.exists({ projectCode: 'BFHL-NH12' }),
    Activity.countDocuments({ isActive: true }),
  ]);
  if (projectExists && activeCount >= 24) {
    return;
  }
  const { ensureBfhlMasterData } = await import('../src/utils/seedBfhlMaster');
  await ensureBfhlMasterData();
}

export default async function handler(req: Request, res: Response) {
  try {
    // Handle CORS & OPTIONS preflight immediately before DB connection or route matching
    const endedByCors = await runCorsMiddleware(req, res, corsMiddleware);
    if (endedByCors || req.method === 'OPTIONS') {
      if (!res.writableEnded) {
        res.statusCode = 204;
        res.end();
      }
      return;
    }

    const app = await getApp();
    const { connectDatabase } = await import('../src/config/db');

    const connected = await connectDatabase({
      onConnected: async () => {
        await ensureMasterDataIfNeeded();
      },
    });

    if (connected && !masterReadyPromise) {
      masterReadyPromise = ensureMasterDataIfNeeded().catch((err) => {
        masterReadyPromise = null;
        console.error('[BFHL Serverless] Master initialization failed:', err);
      });
    }
    if (connected && masterReadyPromise) {
      await masterReadyPromise;
    }

    return app(req, res);
  } catch (err) {
    console.error('[BFHL Serverless] Invocation error:', err);
    if (!res.headersSent) {
      applyCorsHeadersToResponse(req, res);
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          error: err instanceof Error ? err.message : 'Internal server error',
        })
      );
    }
  }
}
