import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import http from 'http';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { parseCorsOrigins } from '../src/config/cors';
import { User } from '../src/models';
import vercelHandler from '../api/index';

const PROD_FRONTEND_ORIGIN = 'https://bfhl-frontend-six-sage.vercel.app';
const UNTRUSTED_ORIGIN = 'https://untrusted.example.com';

describe('BFHL Production CORS & Vercel Serverless Entrypoint', () => {
  let mongod: MongoMemoryServer;
  let app: ReturnType<typeof createApp>;
  let serverlessServer: http.Server;
  const originalCorsOrigin = process.env.CORS_ORIGIN;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    process.env.CORS_ORIGIN = PROD_FRONTEND_ORIGIN;
    app = createApp();
    serverlessServer = http.createServer((req, res) => {
      void vercelHandler(req as any, res as any);
    });

    const passwordHash = await bcrypt.hash('CorsTest@1234', 10);
    await User.create({
      username: 'cors_test_tl',
      email: 'cors_test_tl@bfhl-nh12.local',
      fullName: 'CORS Verification Lead',
      passwordHash,
      role: 'team_lead',
      status: 'active',
    });
  }, 60000);

  afterEach(() => {
    process.env.CORS_ORIGIN = PROD_FRONTEND_ORIGIN;
    process.env.NODE_ENV = originalNodeEnv;
  });

  afterAll(async () => {
    process.env.CORS_ORIGIN = originalCorsOrigin;
    process.env.NODE_ENV = originalNodeEnv;
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
    await new Promise<void>((resolve) => serverlessServer.close(() => resolve()));
  });

  it('1. Rejects wildcard "*" and normalizes trailing slashes / quotes in CORS_ORIGIN', () => {
    expect(parseCorsOrigins(`*, " ${PROD_FRONTEND_ORIGIN}/ "`)).toEqual([PROD_FRONTEND_ORIGIN]);

    process.env.NODE_ENV = 'production';
    expect(parseCorsOrigins('')).toEqual([]);
  });

  it('2. Express app handles OPTIONS preflight and POST /api/auth/login behind proxy for exact origin', async () => {
    const preflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', PROD_FRONTEND_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type, Authorization');

    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(PROD_FRONTEND_ORIGIN);
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');

    const allowedMethods = String(preflight.headers['access-control-allow-methods'] || '').toUpperCase();
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      expect(allowedMethods).toContain(method);
    }

    const allowedHeaders = String(preflight.headers['access-control-allow-headers'] || '').toLowerCase();
    expect(allowedHeaders).toContain('content-type');
    expect(allowedHeaders).toContain('authorization');

    // Simulate Vercel proxy forwarding X-Forwarded-For on login
    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', PROD_FRONTEND_ORIGIN)
      .set('X-Forwarded-For', '203.0.113.42')
      .send({ usernameOrEmail: 'cors_test_tl', password: 'CorsTest@1234' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data?.token).toBeTruthy();
    expect(loginRes.headers['access-control-allow-origin']).toBe(PROD_FRONTEND_ORIGIN);
    expect(loginRes.headers['access-control-allow-credentials']).toBe('true');
  });

  it('3. Blocks untrusted origins from receiving Access-Control-Allow-Origin', async () => {
    const preflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', UNTRUSTED_ORIGIN)
      .set('Access-Control-Request-Method', 'POST');

    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();

    const healthRes = await request(app)
      .get('/api/health')
      .set('Origin', UNTRUSTED_ORIGIN);

    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('4. Vercel serverless handler (backend/api/index.ts) uses shared CORS config for OPTIONS, GET health, and POST login', async () => {
    const preflight = await request(serverlessServer)
      .options('/api/auth/login')
      .set('Origin', PROD_FRONTEND_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type, Authorization');

    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(PROD_FRONTEND_ORIGIN);
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');

    const blockedPreflight = await request(serverlessServer)
      .options('/api/auth/login')
      .set('Origin', UNTRUSTED_ORIGIN)
      .set('Access-Control-Request-Method', 'POST');

    expect(blockedPreflight.headers['access-control-allow-origin']).toBeUndefined();

    const loginRes = await request(serverlessServer)
      .post('/api/auth/login')
      .set('Origin', PROD_FRONTEND_ORIGIN)
      .set('X-Forwarded-For', '203.0.113.42')
      .send({ usernameOrEmail: 'cors_test_tl', password: 'CorsTest@1234' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.headers['access-control-allow-origin']).toBe(PROD_FRONTEND_ORIGIN);
    expect(loginRes.headers['access-control-allow-credentials']).toBe('true');
  });
});
