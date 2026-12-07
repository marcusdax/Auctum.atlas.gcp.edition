import { Prisma } from '@prisma/client';
import { prisma } from '../../prisma';
import { sha256Hex, canonicalJson } from '@atlas/trust';

type SyncStatus = 'APPLIED' | 'DUPLICATE' | 'RETRY' | 'REJECTED' | 'CONFLICT';

export interface SyncEvent {
  eventType: string;
  eventKey: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface SyncResult {
  eventKey: string;
  status: SyncStatus;
  reason?: string;
  entityId?: string;
}

type EventHandler = (
  event: SyncEvent,
  ctx: { companyId: string; userId: string; deviceId: string },
) => Promise<SyncResult>;

const handlers = new Map<string, EventHandler>();

function registerHandler(eventType: string, handler: EventHandler) {
  handlers.set(eventType, handler);
}

export async function processBatch(
  events: SyncEvent[],
  ctx: { companyId: string; userId: string; deviceId: string },
): Promise<SyncResult[]> {
  const results: SyncResult[] = [];

  for (const event of events) {
    try {
      const existing = await prisma.fieldSyncEvent.findFirst({
        where: {
          companyId: ctx.companyId,
          entityId: event.eventKey,
          entityType: event.eventType,
          status: 'COMPLETED',
        },
      });

      if (existing) {
        results.push({ eventKey: event.eventKey, status: 'DUPLICATE' });
        continue;
      }

      const handler = handlers.get(event.eventType);
      if (!handler) {
        results.push({
          eventKey: event.eventKey,
          status: 'REJECTED',
          reason: `Unknown event type: ${event.eventType}`,
        });
        continue;
      }

      const syncRecord = await prisma.fieldSyncEvent.create({
        data: {
          companyId: ctx.companyId,
          deviceId: ctx.deviceId,
          direction: 'UP',
          entityType: event.eventType,
          entityId: event.eventKey,
          status: 'IN_PROGRESS',
          startedAt: new Date(),
        },
      });

      const result = await handler(event, ctx);

      await prisma.fieldSyncEvent.update({
        where: { id: syncRecord.id },
        data: {
          status: result.status === 'APPLIED' ? 'COMPLETED' : 'FAILED',
          completedAt: new Date(),
          errorMsg: result.reason ?? null,
        },
      });

      results.push(result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Internal error';
      results.push({ eventKey: event.eventKey, status: 'RETRY', reason });
    }
  }

  return results;
}

// ── Event Handlers ──────────────────────────────────────────────────────

registerHandler('availability.upsert', async (event, ctx) => {
  const { lat, lng, radiusKm, available, tools } = event.payload as {
    lat?: number; lng?: number; radiusKm?: number; available?: boolean; tools?: string[];
  };

  const data: Record<string, unknown> = {};
  if (typeof available === 'boolean') data.isAvailable = available;
  if (typeof radiusKm === 'number') data.serviceRadiusKm = Math.round(radiusKm);
  if (Array.isArray(tools)) data.tools = tools.filter((t): t is string => typeof t === 'string');
  if (typeof lat === 'number' && typeof lng === 'number') {
    data.lastLat = lat;
    data.lastLng = lng;
  }

  await prisma.fieldOperatorProfile.upsert({
    where: { userId: ctx.userId },
    create: {
      companyId: ctx.companyId,
      userId: ctx.userId,
      ...(data as any),
    },
    update: data as any,
  });

  return { eventKey: event.eventKey, status: 'APPLIED' as const };
});

registerHandler('offer.accept', async (event, ctx) => {
  const { jobId, proposedPrice } = event.payload as { jobId?: string; proposedPrice?: number };
  if (!jobId) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'jobId required' };

  const fieldJob = await prisma.fieldJob.findUnique({
    where: { companyId_jobId: { companyId: ctx.companyId, jobId } },
  });
  if (!fieldJob) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'Job not found' };

  const existing = await prisma.fieldAssignment.findUnique({
    where: { fieldJobId_userId: { fieldJobId: fieldJob.id, userId: ctx.userId } },
  });
  if (existing) {
    if (existing.status === 'ACCEPTED' || existing.status === 'IN_PROGRESS') {
      return { eventKey: event.eventKey, status: 'DUPLICATE' as const };
    }
    if (existing.status === 'DECLINED' || existing.status === 'CANCELLED') {
      return { eventKey: event.eventKey, status: 'CONFLICT' as const, reason: `Assignment already ${existing.status}` };
    }
  }

  const assignment = await prisma.fieldAssignment.upsert({
    where: { fieldJobId_userId: { fieldJobId: fieldJob.id, userId: ctx.userId } },
    create: {
      companyId: ctx.companyId,
      fieldJobId: fieldJob.id,
      userId: ctx.userId,
      status: 'ACCEPTED',
      acceptedAt: new Date(event.timestamp),
    },
    update: {
      status: 'ACCEPTED',
      acceptedAt: new Date(event.timestamp),
    },
  });

  return { eventKey: event.eventKey, status: 'APPLIED' as const, entityId: assignment.id };
});

registerHandler('offer.decline', async (event, ctx) => {
  const { jobId, reason } = event.payload as { jobId?: string; reason?: string };
  if (!jobId) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'jobId required' };

  const fieldJob = await prisma.fieldJob.findUnique({
    where: { companyId_jobId: { companyId: ctx.companyId, jobId } },
  });
  if (!fieldJob) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'Job not found' };

  const assignment = await prisma.fieldAssignment.upsert({
    where: { fieldJobId_userId: { fieldJobId: fieldJob.id, userId: ctx.userId } },
    create: {
      companyId: ctx.companyId,
      fieldJobId: fieldJob.id,
      userId: ctx.userId,
      status: 'DECLINED',
      declinedAt: new Date(event.timestamp),
    },
    update: {
      status: 'DECLINED',
      declinedAt: new Date(event.timestamp),
    },
  });

  return { eventKey: event.eventKey, status: 'APPLIED' as const, entityId: assignment.id };
});

registerHandler('job.en_route', async (event, ctx) => {
  const { jobId } = event.payload as { jobId?: string };
  if (!jobId) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'jobId required' };

  const fieldJob = await prisma.fieldJob.findUnique({
    where: { companyId_jobId: { companyId: ctx.companyId, jobId } },
  });
  if (!fieldJob) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'Job not found' };

  const assignment = await prisma.fieldAssignment.findUnique({
    where: { fieldJobId_userId: { fieldJobId: fieldJob.id, userId: ctx.userId } },
  });
  if (!assignment || assignment.status !== 'ACCEPTED') {
    return { eventKey: event.eventKey, status: 'CONFLICT' as const, reason: 'Must accept offer before en_route' };
  }

  await prisma.fieldAssignment.update({
    where: { id: assignment.id },
    data: { status: 'IN_PROGRESS' },
  });

  return { eventKey: event.eventKey, status: 'APPLIED' as const, entityId: assignment.id };
});

registerHandler('arrival.confirm', async (event, ctx) => {
  const { jobId, lat, lng, accuracyM } = event.payload as {
    jobId?: string; lat?: number; lng?: number; accuracyM?: number;
  };
  if (!jobId) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'jobId required' };
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'lat/lng required' };
  }

  const fieldJob = await prisma.fieldJob.findUnique({
    where: { companyId_jobId: { companyId: ctx.companyId, jobId } },
  });
  if (!fieldJob) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'Job not found' };

  const arrival = await prisma.fieldArrival.create({
    data: {
      companyId: ctx.companyId,
      userId: ctx.userId,
      jobId: fieldJob.id,
      deviceId: ctx.deviceId,
      lat,
      lng,
      accuracyM: accuracyM ?? null,
      arrivedAt: new Date(event.timestamp),
    },
  });

  return { eventKey: event.eventKey, status: 'APPLIED' as const, entityId: arrival.id };
});

registerHandler('capture.start', async (event, ctx) => {
  const { jobId } = event.payload as { jobId?: string };
  if (!jobId) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'jobId required' };

  const fieldJob = await prisma.fieldJob.findUnique({
    where: { companyId_jobId: { companyId: ctx.companyId, jobId } },
  });
  if (!fieldJob) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'Job not found' };

  const arrival = await prisma.fieldArrival.findFirst({
    where: { companyId: ctx.companyId, userId: ctx.userId, jobId: fieldJob.id },
    orderBy: { arrivedAt: 'desc' },
  });
  if (!arrival) {
    return { eventKey: event.eventKey, status: 'CONFLICT' as const, reason: 'Arrival must be confirmed before capture' };
  }

  const record = await prisma.fieldEvidenceRecord.create({
    data: {
      companyId: ctx.companyId,
      packetId: fieldJob.id,
      seq: 0,
      kind: 'CAPTURE',
      at: new Date(event.timestamp),
      actorId: ctx.userId,
      summary: 'Capture session started',
      payload: event.payload as Prisma.InputJsonValue,
      prevHash: '0'.repeat(64),
      hash: sha256Hex(canonicalJson({ ...event.payload, timestamp: event.timestamp, actor: ctx.userId })),
    },
  });

  return { eventKey: event.eventKey, status: 'APPLIED' as const, entityId: record.id };
});

registerHandler('packet.submit', async (event, ctx) => {
  const { jobId, records, headHash, merkleRoot, consentName, consentMethod } = event.payload as {
    jobId?: string;
    records?: Array<{ seq: number; kind: string; at: string; summary: string; payload: Record<string, unknown>; prevHash: string; hash: string }>;
    headHash?: string;
    merkleRoot?: string;
    consentName?: string;
    consentMethod?: string;
  };
  if (!jobId) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'jobId required' };
  if (!records || !Array.isArray(records) || records.length === 0) {
    return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'records required' };
  }
  if (!headHash) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'headHash required' };

  const fieldJob = await prisma.fieldJob.findUnique({
    where: { companyId_jobId: { companyId: ctx.companyId, jobId } },
  });
  if (!fieldJob) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'Job not found' };

  await prisma.$transaction(async (tx) => {
    for (const rec of records) {
      await tx.fieldEvidenceRecord.upsert({
        where: { packetId_seq: { packetId: fieldJob.id, seq: rec.seq } },
        create: {
          companyId: ctx.companyId,
          packetId: fieldJob.id,
          seq: rec.seq,
          kind: (rec.kind as 'CAPTURE' | 'ATTEST' | 'CUSTODY' | 'INSPECTION' | 'PAYMENT' | 'CORRECTION') ?? 'CAPTURE',
          at: new Date(rec.at),
          actorId: ctx.userId,
          summary: rec.summary ?? '',
          payload: rec.payload as Prisma.InputJsonValue,
          prevHash: rec.prevHash,
          hash: rec.hash,
        },
        update: {},
      });
    }

    await tx.fieldJob.update({
      where: { id: fieldJob.id },
      data: {
        headHash,
        merkleRoot: merkleRoot ?? null,
        consentName: consentName ?? null,
        consentMethod: consentMethod as any ?? null,
        consentAt: consentName ? new Date(event.timestamp) : undefined,
      },
    });
  });

  return { eventKey: event.eventKey, status: 'APPLIED' as const, entityId: fieldJob.id };
});

registerHandler('correction.append', async (event, ctx) => {
  const { jobId, seq, summary, payload, prevHash, hash } = event.payload as {
    jobId?: string; seq?: number; summary?: string; payload?: Record<string, unknown>;
    prevHash?: string; hash?: string;
  };
  if (!jobId) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'jobId required' };
  if (typeof seq !== 'number') return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'seq required' };

  const fieldJob = await prisma.fieldJob.findUnique({
    where: { companyId_jobId: { companyId: ctx.companyId, jobId } },
  });
  if (!fieldJob) return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'Job not found' };

  const record = await prisma.fieldEvidenceRecord.create({
    data: {
      companyId: ctx.companyId,
      packetId: fieldJob.id,
      seq,
      kind: 'CORRECTION',
      at: new Date(event.timestamp),
      actorId: ctx.userId,
      summary: summary ?? 'Correction appended',
      payload: (payload ?? {}) as Prisma.InputJsonValue,
      prevHash: prevHash ?? fieldJob.headHash ?? '0'.repeat(64),
      hash: hash ?? sha256Hex(canonicalJson({ seq, kind: 'CORRECTION', at: event.timestamp, actorId: ctx.userId, summary, payload })),
    },
  });

  await prisma.fieldJob.update({
    where: { id: fieldJob.id },
    data: { headHash: record.hash },
  });

  return { eventKey: event.eventKey, status: 'APPLIED' as const, entityId: record.id };
});

registerHandler('payout.request', async (event, ctx) => {
  const { amountCents, mode, idempotencyKey } = event.payload as {
    amountCents?: number; mode?: string; idempotencyKey?: string;
  };
  if (!amountCents || !Number.isInteger(amountCents) || amountCents <= 0) {
    return { eventKey: event.eventKey, status: 'REJECTED' as const, reason: 'amountCents must be a positive integer' };
  }
  const idemKey = idempotencyKey ?? `payout:${ctx.userId}:${amountCents}:${event.eventKey}`;
  const payoutMode = mode === 'INSTANT' ? 'INSTANT' : 'STANDARD';

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ctx.userId}))`;

    const existing = await tx.fieldPayout.findUnique({ where: { idempotencyKey: idemKey } });
    if (existing) return { duplicate: true, id: existing.id };

    const { instantPayoutFeeCents } = await import('@atlas/trust');
    const feeCents = payoutMode === 'INSTANT' ? instantPayoutFeeCents(amountCents) : 0;
    const netCents = amountCents - feeCents;

    const payout = await tx.fieldPayout.create({
      data: {
        companyId: ctx.companyId,
        userId: ctx.userId,
        amountCents,
        feeCents,
        netCents,
        mode: payoutMode as any,
        status: 'REQUESTED',
        feeDisclosure: payoutMode === 'INSTANT'
          ? `1.5% instant fee: $${(feeCents / 100).toFixed(2)} (min $0.50, max $5.00)`
          : 'Standard payout: no fee, 3 business days',
        etaLabel: payoutMode === 'INSTANT' ? 'Within minutes' : '3 business days',
        idempotencyKey: idemKey,
        requestedAt: new Date(event.timestamp),
      },
    });
    return { duplicate: false, id: payout.id };
  });

  if (result.duplicate) {
    return { eventKey: event.eventKey, status: 'DUPLICATE' as const, entityId: result.id };
  }
  return { eventKey: event.eventKey, status: 'APPLIED' as const, entityId: result.id };
});

