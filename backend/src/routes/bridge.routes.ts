/**
 * Bridge API — Fieldwright↔Atlas integration.
 *
 * Covers:
 *  - Device pairing (POST /auth/device) — public, rate-limited
 *  - Batch sync (POST /sync/batch) — device-authed
 *  - Media upload (POST /media/upload) — device-authed
 *  - Passport projection (GET /passport/:jobId) — device-authed
 *  - Packet verification (POST /verify/:jobId) — device-authed
 */
import { Router, Response, NextFunction } from 'express';
import { deviceAuthMiddleware, DeviceRequest } from '../middleware/deviceAuth';
import { prisma } from '../prisma';
import { pairDevice } from '../services/bridge/auth';
import { processBatch, type SyncEvent } from '../services/bridge/sync';
import { runVerificationPipeline } from '../services/bridge/verify';
import { uploadMedia } from '../services/bridge/media';
import type { Badge, ChainRecord } from '@atlas/trust';

const router = Router();

const PAIR_RATE_LIMIT = new Map<string, { count: number; resetAt: number }>();
const PAIR_RATE_WINDOW_MS = 60_000;
const PAIR_RATE_MAX = 5;

function checkPairRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = PAIR_RATE_LIMIT.get(ip);
  if (!entry || now > entry.resetAt) {
    PAIR_RATE_LIMIT.set(ip, { count: 1, resetAt: now + PAIR_RATE_WINDOW_MS });
    return true;
  }
  entry.count++;
  return entry.count <= PAIR_RATE_MAX;
}

// ── POST /auth/device — Device pairing (public, rate-limited) ──────────

router.post('/auth/device', async (req: DeviceRequest, res: Response, next: NextFunction) => {
  try {
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    if (!checkPairRateLimit(ip)) {
      return res.status(429).json({ error: 'Too many pairing attempts', code: 'BRIDGE_RATE_LIMIT' });
    }

    const { pairingCode, publicKey, platform, appVersion, deviceModel, osVersion } = req.body ?? {};
    const result = await pairDevice({
      pairingCode: String(pairingCode ?? ''),
      publicKey: String(publicKey ?? ''),
      platform: platform ? String(platform) : undefined,
      appVersion: String(appVersion ?? ''),
      deviceModel: deviceModel ? String(deviceModel) : undefined,
      osVersion: osVersion ? String(osVersion) : undefined,
    });

    res.status(201).json({ data: result });
  } catch (err: any) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    next(err);
  }
});

// ── All routes below require device auth ────────────────────────────────

router.use(deviceAuthMiddleware);

// ── POST /sync/batch — Batch event sync ─────────────────────────────────

router.post('/sync/batch', async (req: DeviceRequest, res: Response, next: NextFunction) => {
  try {
    const events = req.body?.events;
    if (!Array.isArray(events) || events.length === 0) {
      return res.status(400).json({ error: 'events[] required', code: 'BRIDGE_NO_EVENTS' });
    }
    if (events.length > 100) {
      return res.status(400).json({ error: 'Maximum 100 events per batch', code: 'BRIDGE_BATCH_TOO_LARGE' });
    }

    const validated: SyncEvent[] = [];
    for (const e of events) {
      if (!e.eventType || !e.eventKey || !e.timestamp) {
        return res.status(400).json({
          error: 'Each event must have eventType, eventKey, and timestamp',
          code: 'BRIDGE_INVALID_EVENT',
        });
      }
      validated.push({
        eventType: String(e.eventType),
        eventKey: String(e.eventKey),
        timestamp: String(e.timestamp),
        payload: (e.payload && typeof e.payload === 'object') ? e.payload : {},
      });
    }

    const results = await processBatch(validated, {
      companyId: req.device!.companyId,
      userId: req.device!.userId,
      deviceId: req.device!.id,
    });

    res.json({
      data: {
        results,
        summary: {
          total: results.length,
          applied: results.filter((r) => r.status === 'APPLIED').length,
          duplicate: results.filter((r) => r.status === 'DUPLICATE').length,
          retry: results.filter((r) => r.status === 'RETRY').length,
          rejected: results.filter((r) => r.status === 'REJECTED').length,
          conflict: results.filter((r) => r.status === 'CONFLICT').length,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// ── POST /media/upload — Content-addressed media upload ─────────────────

router.post('/media/upload', async (req: DeviceRequest, res: Response, next: NextFunction) => {
  try {
    const contentType = req.headers['content-type'] ?? '';
    if (!contentType.startsWith('application/octet-stream') && !contentType.startsWith('multipart/')) {
      return res.status(400).json({ error: 'Content-Type must be application/octet-stream or multipart/*' });
    }

    const packetId = req.headers['x-packet-id'] as string;
    const mimeType = (req.headers['x-media-type'] as string) ?? 'image/jpeg';
    const capturedAt = req.headers['x-captured-at'] as string | undefined;
    const lat = req.headers['x-lat'] ? parseFloat(req.headers['x-lat'] as string) : undefined;
    const lng = req.headers['x-lng'] ? parseFloat(req.headers['x-lng'] as string) : undefined;
    const width = req.headers['x-width'] ? parseInt(req.headers['x-width'] as string, 10) : undefined;
    const height = req.headers['x-height'] ? parseInt(req.headers['x-height'] as string, 10) : undefined;

    if (!packetId) {
      return res.status(400).json({ error: 'X-Packet-Id header required' });
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    const buffer = Buffer.concat(chunks);

    if (buffer.length === 0) {
      return res.status(400).json({ error: 'Empty body' });
    }
    if (buffer.length > 50 * 1024 * 1024) {
      return res.status(413).json({ error: 'Media exceeds 50MB limit' });
    }

    const result = await uploadMedia({
      companyId: req.device!.companyId,
      packetId,
      deviceId: req.device!.id,
      mimeType,
      buffer,
      width,
      height,
      capturedAt,
      lat,
      lng,
    });

    res.status(result.duplicate ? 200 : 201).json({ data: result });
  } catch (err) {
    next(err);
  }
});

// ── POST /verify/:jobId — Run verification pipeline ────────────────────

router.post('/verify/:jobId', async (req: DeviceRequest, res: Response, next: NextFunction) => {
  try {
    const fieldJob = await prisma.fieldJob.findUnique({
      where: { companyId_jobId: { companyId: req.device!.companyId, jobId: req.params.jobId } },
    });
    if (!fieldJob) return res.status(404).json({ error: 'Job not found' });

    const records = await prisma.fieldEvidenceRecord.findMany({
      where: { companyId: req.device!.companyId, packetId: fieldJob.id },
      orderBy: { seq: 'asc' },
    });

    const device = await prisma.fieldDevice.findUnique({ where: { id: req.device!.id } });

    const mediaObjects = await prisma.fieldMediaObject.findMany({
      where: { companyId: req.device!.companyId, packetId: fieldJob.id },
      select: { sha256: true },
    });

    const arrival = await prisma.fieldArrival.findFirst({
      where: { companyId: req.device!.companyId, jobId: fieldJob.id },
      orderBy: { arrivedAt: 'desc' },
    });

    const chainRecords: ChainRecord[] = records.map((r) => ({
      seq: r.seq,
      kind: r.kind as ChainRecord['kind'],
      at: r.at.toISOString(),
      actorId: r.actorId,
      summary: r.summary ?? '',
      payload: (r.payload as Record<string, string>) ?? {},
      prevHash: r.prevHash,
      hash: r.hash,
    }));

    const result = runVerificationPipeline({
      deviceId: req.device!.id,
      companyId: req.device!.companyId,
      userId: req.device!.userId,
      deviceRevoked: device?.revoked ?? false,
      records: chainRecords,
      headHash: fieldJob.headHash ?? '',
      claimedMerkleRoot: fieldJob.merkleRoot ?? undefined,
      consentName: fieldJob.consentName ?? undefined,
      consentMethod: fieldJob.consentMethod ?? undefined,
      mediaHashes: (req.body?.mediaHashes as string[]) ?? [],
      storedMediaHashes: mediaObjects.map((m) => m.sha256),
      lat: arrival?.lat ?? undefined,
      lng: arrival?.lng ?? undefined,
    });

    if (result.passed && result.tier) {
      await prisma.fieldJob.update({
        where: { id: fieldJob.id },
        data: {
          tier: result.tier,
          sealState: result.sealState === 'EARNED' ? 'EARNED' : result.sealState === 'FLAGGED' ? 'FLAGGED' : 'PENDING',
          merkleRoot: result.merkleRoot ?? null,
          sealedAt: result.sealState === 'EARNED' ? new Date() : null,
        },
      });
    }

    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

// ── GET /passport/:jobId — Passport projection ─────────────────────────

router.get('/passport/:jobId', async (req: DeviceRequest, res: Response, next: NextFunction) => {
  try {
    const fieldJob = await prisma.fieldJob.findUnique({
      where: { companyId_jobId: { companyId: req.device!.companyId, jobId: req.params.jobId } },
    });
    if (!fieldJob) return res.status(404).json({ error: 'Job not found' });

    const records = await prisma.fieldEvidenceRecord.findMany({
      where: { packetId: fieldJob.id },
      orderBy: { seq: 'asc' },
    });

    const media = await prisma.fieldMediaObject.findMany({
      where: { packetId: fieldJob.id },
      orderBy: { capturedAt: 'asc' },
    });

    const arrivals = await prisma.fieldArrival.findMany({
      where: { jobId: fieldJob.id },
      orderBy: { arrivedAt: 'desc' },
      take: 5,
    });

    const assignments = await prisma.fieldAssignment.findMany({
      where: { fieldJobId: fieldJob.id },
    });

    const badges = (fieldJob.badgesJson as unknown as Badge[]) ?? [];

    res.json({
      data: {
        job: {
          id: fieldJob.jobId,
          type: fieldJob.jobType,
          tier: fieldJob.tier,
          sealState: fieldJob.sealState,
          headHash: fieldJob.headHash,
          merkleRoot: fieldJob.merkleRoot,
          sealedAt: fieldJob.sealedAt,
          consentName: fieldJob.consentName,
          consentMethod: fieldJob.consentMethod,
          consentAt: fieldJob.consentAt,
        },
        badges,
        chain: {
          recordCount: records.length,
          headHash: fieldJob.headHash,
          records: records.map((r) => ({
            seq: r.seq,
            kind: r.kind,
            at: r.at.toISOString(),
            summary: r.summary,
            hash: r.hash,
          })),
        },
        media: media.map((m) => ({
          id: m.id,
          mimeType: m.mimeType,
          sha256: m.sha256,
          url: m.url,
          width: m.width,
          height: m.height,
          capturedAt: m.capturedAt,
        })),
        arrivals: arrivals.map((a) => ({
          lat: a.lat,
          lng: a.lng,
          accuracyM: a.accuracyM,
          arrivedAt: a.arrivedAt,
          departedAt: a.departedAt,
        })),
        assignments: assignments.map((a) => ({
          userId: a.userId,
          status: a.status,
          acceptedAt: a.acceptedAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
