import mongoose from 'mongoose';
import { config } from './env';

export interface DatabaseStatus {
  connected: boolean;
  state: 'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'unknown';
  host: string | null;
  name: string | null;
  error?: string | null;
}

let lastConnectionError: string | null = null;
let listenersAttached = false;
let reconnectTimer: NodeJS.Timeout | null = null;
let isShuttingDown = false;
let activeConnectPromise: Promise<boolean> | null = null;
let onConnectedHook: (() => Promise<void> | void) | null = null;
let masterHookExecuted = false;

const STATE_MAP: Record<number, DatabaseStatus['state']> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

function clearReconnectTimer(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(delayMs = 5000): void {
  if (isShuttingDown || reconnectTimer || process.env.NODE_ENV === 'test') {
    return;
  }
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!isShuttingDown && mongoose.connection.readyState !== 1) {
      void connectDatabase();
    }
  }, delayMs);
  if (typeof reconnectTimer.unref === 'function') {
    reconnectTimer.unref();
  }
}

async function runOnConnectedHook(): Promise<void> {
  if (masterHookExecuted || !onConnectedHook || mongoose.connection.readyState !== 1) {
    return;
  }
  masterHookExecuted = true;
  try {
    await onConnectedHook();
  } catch (err) {
    masterHookExecuted = false;
    console.error('[BFHL Database] Post-connect initialization failed:', err);
  }
}

export async function connectDatabase(options?: {
  onConnected?: () => Promise<void> | void;
}): Promise<boolean> {
  if (options?.onConnected) {
    onConnectedHook = options.onConnected;
  }
  isShuttingDown = false;

  if (mongoose.connection.readyState === 1) {
    clearReconnectTimer();
    await runOnConnectedHook();
    return true;
  }

  if (activeConnectPromise) {
    return activeConnectPromise;
  }

  const { mongoUri } = config;
  const maskedUri = mongoUri.replace(/(:\/\/)([^:@]+):([^@]+)@/, '$1***:***@');

  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on('connected', () => {
      lastConnectionError = null;
      clearReconnectTimer();
      console.log(
        `[BFHL Database] Connected to host: ${mongoose.connection.host}, db: ${mongoose.connection.name}`
      );
      void runOnConnectedHook();
    });

    mongoose.connection.on('error', (err: Error) => {
      lastConnectionError = err.message;
      console.error(`[BFHL Database] Connection error: ${err.message}`);
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('[BFHL Database] Disconnected.');
      scheduleReconnect(5000);
    });
  }

  activeConnectPromise = (async () => {
    try {
      console.log(`[BFHL Database] Connecting to MongoDB: ${maskedUri}`);
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 10000,
      });
      lastConnectionError = null;
      clearReconnectTimer();
      await runOnConnectedHook();
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      lastConnectionError = message;
      console.error(`[BFHL Database] MongoDB connection failed: ${message}`);
      scheduleReconnect(5000);
      return false;
    } finally {
      activeConnectPromise = null;
    }
  })();

  return activeConnectPromise;
}

export async function ensureDatabaseConnected(): Promise<boolean> {
  if (mongoose.connection.readyState === 1) {
    return true;
  }
  if (process.env.NODE_ENV === 'test') {
    return false;
  }
  return connectDatabase();
}

export function getDatabaseStatus(): DatabaseStatus {
  const readyState = mongoose.connection.readyState;
  const state = STATE_MAP[readyState] || 'unknown';
  const isConnected = readyState === 1;

  return {
    connected: isConnected,
    state,
    host: isConnected ? mongoose.connection.host : null,
    name: isConnected ? mongoose.connection.name : null,
    error: lastConnectionError,
  };
}

export async function disconnectDatabase(): Promise<void> {
  isShuttingDown = true;
  clearReconnectTimer();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}
