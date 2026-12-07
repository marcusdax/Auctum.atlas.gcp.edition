import { PrismaClient } from '@prisma/client';
import winston from 'winston';
import { createPrismaMock } from './prismaMock';

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [new winston.transports.Console()],
});

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
export let usingPrismaMock = false;

let activeClient: PrismaClient;

if (!hasDatabaseUrl) {
  usingPrismaMock = true;
  logger.warn('[AI Studio] DATABASE_URL not set — using in-memory Prisma mock');
  activeClient = createPrismaMock() as PrismaClient;
} else {
  try {
    activeClient = new PrismaClient({
      log: ['error', 'warn'],
    });
  } catch (err) {
    usingPrismaMock = true;
    logger.warn('[AI Studio] PrismaClient init failed — using in-memory Prisma mock', {
      error: (err as Error).message,
    });
    activeClient = createPrismaMock() as PrismaClient;
  }
}

export async function ensurePrismaReady(): Promise<boolean> {
  if (usingPrismaMock) return true;
  try {
    await Promise.race([
      activeClient.$connect(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB connect timeout')), 10000)),
    ]);
    return false;
  } catch (err) {
    logger.warn('[AI Studio] Database unreachable — switching to in-memory Prisma mock', {
      error: (err as Error).message,
    });
    try {
      await activeClient.$disconnect();
    } catch {
      // ignore
    }
    activeClient = createPrismaMock() as PrismaClient;
    usingPrismaMock = true;
    return true;
  }
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const value = (activeClient as any)[prop];
    return typeof value === 'function' ? value.bind(activeClient) : value;
  },
});

let disconnectedOnExit = false;
process.on('beforeExit', async () => {
  if (disconnectedOnExit) return;
  disconnectedOnExit = true;
  await activeClient.$disconnect();
  logger.info('Disconnected from database');
});
