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

const STATE_MAP: Record<number, DatabaseStatus['state']> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

export async function connectDatabase(): Promise<void> {
  const { mongoUri } = config;
  const maskedUri = mongoUri.replace(/(:\/\/)([^:@]+):([^@]+)@/, '$1***:***@');
  console.log(`[BFHL Database] Connecting to MongoDB: ${maskedUri}`);

  mongoose.connection.on('connected', () => {
    lastConnectionError = null;
    console.log(
      `[BFHL Database] Connected to host: ${mongoose.connection.host}, db: ${mongoose.connection.name}`
    );
  });

  mongoose.connection.on('error', (err: Error) => {
    lastConnectionError = err.message;
    console.error(`[BFHL Database] Connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[BFHL Database] Disconnected.');
  });

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    lastConnectionError = message;
    console.error(`[BFHL Database] Initial MongoDB connection failed: ${message}`);
    console.warn('[BFHL Database] Server running without active DB connection. Configure MONGODB_URI in backend/.env.');
  }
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
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}
