/**
 * Field Hub Sprint 2 — evidence chain, fee disclosure & lifecycle helpers.
 * Core trust primitives (hash chain, Merkle, canonical JSON, fees) are
 * sourced from @atlas/trust — the single source of truth shared with Fieldwright.
 */
import {
  GENESIS_HASH,
  computeRecordHash,
  canonicalJson,
  sha256Hex,
  merkleLeafHash,
  FeeSchedule,
  applyBasisPoints,
  instantPayoutFeeCents,
} from '@atlas/trust';

export {
  GENESIS_HASH,
  sha256Hex,
  canonicalJson,
  merkleLeafHash,
  computeRecordHash,
  applyBasisPoints,
};

export const PLATFORM_FEE_BP = FeeSchedule.PLATFORM_FEE_BP;
export const INSTANT_FEE_BP = FeeSchedule.INSTANT_PAYOUT_FEE_BP;
export const INSTANT_MIN_FEE_CENTS = FeeSchedule.INSTANT_PAYOUT_MIN_FEE_CENTS;
export const INSTANT_MAX_FEE_CENTS = FeeSchedule.INSTANT_PAYOUT_MAX_FEE_CENTS;

export type QueueStatus = 'QUEUED' | 'SCHEDULED' | 'IN_PROGRESS' | 'SEALED' | 'SUBMITTED';
export type PayoutMode = 'STANDARD' | 'INSTANT';

export interface ChainRecord {
  seq: number;
  kind: 'CAPTURE' | 'ATTEST' | 'CUSTODY' | 'CORRECTION';
  at: string;
  actorId: string;
  summary: string;
  payload: Record<string, string>;
  prevHash: string;
  hash: string;
}

export function buildPacketRecords(params: {
  actorId: string;
  jobId: string;
  consentName: string;
  consentHash: string;
  measurementMeters: number;
  referenceLabel: string;
  notes: string;
  atIso: string;
}): ChainRecord[] {
  const steps: Array<{
    kind: ChainRecord['kind'];
    summary: string;
    payload: Record<string, string>;
  }> = [
    {
      kind: 'ATTEST',
      summary: `Consent on file (${params.consentName})`,
      payload: { jobId: params.jobId, consentHash: params.consentHash },
    },
    {
      kind: 'CAPTURE',
      summary: `Objective capture (${params.measurementMeters} m vs ${params.referenceLabel})`,
      payload: {
        jobId: params.jobId,
        measurementMeters: String(params.measurementMeters),
        referenceLabel: params.referenceLabel,
        notes: params.notes || 'none',
      },
    },
    {
      kind: 'CUSTODY',
      summary: 'Packet sealed and custody transferred',
      payload: { jobId: params.jobId, sealState: 'EARNED', tier: '5' },
    },
  ];

  const records: ChainRecord[] = [];
  let prevHash = GENESIS_HASH;
  steps.forEach((s, idx) => {
    const base: Omit<ChainRecord, 'hash'> = {
      seq: idx + 1,
      kind: s.kind,
      at: params.atIso,
      actorId: params.actorId,
      summary: s.summary,
      payload: s.payload,
      prevHash,
    };
    const hash = computeRecordHash(base);
    records.push({ ...base, hash });
    prevHash = hash;
  });
  return records;
}

export function verifyPacketChain(records: ChainRecord[]): {
  valid: boolean;
  entries: number;
  brokenAtSeq: number | null;
  headHash: string;
  detail: string;
} {
  if (!Array.isArray(records) || records.length === 0) {
    return {
      valid: false,
      entries: 0,
      brokenAtSeq: 1,
      headHash: GENESIS_HASH,
      detail: 'Packet contains no records.',
    };
  }
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.seq !== i + 1 || r.prevHash !== expectedPrev) {
      return {
        valid: false,
        entries: records.length,
        brokenAtSeq: r.seq ?? i + 1,
        headHash: records[records.length - 1].hash,
        detail: `Chain link mismatch at seq ${i + 1}.`,
      };
    }
    const recomputed = computeRecordHash({
      seq: r.seq,
      kind: r.kind,
      at: r.at,
      actorId: r.actorId,
      summary: r.summary,
      payload: r.payload,
      prevHash: r.prevHash,
    });
    if (recomputed !== r.hash) {
      return {
        valid: false,
        entries: records.length,
        brokenAtSeq: r.seq,
        headHash: records[records.length - 1].hash,
        detail: `Hash mismatch at seq ${r.seq}.`,
      };
    }
    expectedPrev = r.hash;
  }
  return {
    valid: true,
    entries: records.length,
    brokenAtSeq: null,
    headHash: expectedPrev,
    detail: `Chain verified from genesis; ${records.length} records intact.`,
  };
}

export function quotePayout(amountCents: number, mode: PayoutMode) {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error('amountCents must be a positive integer');
  }
  const feeCents = mode === 'INSTANT' ? instantPayoutFeeCents(amountCents) : 0;
  const netCents = amountCents - feeCents;
  if (netCents <= 0) {
    throw new Error('Payout amount too small to cover minimum fee');
  }
  const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;
  const feeDisclosure =
    mode === 'INSTANT'
      ? `Instant payout fee: 1.5% (min $0.50, capped at $5.00) = ${fmt(feeCents)}. You receive ${fmt(netCents)}.`
      : `Standard ACH is free ($0.00 fee, 1–3 business days). You receive ${fmt(netCents)}.`;

  return {
    amountCents,
    feeCents,
    netCents,
    mode,
    etaLabel: mode === 'INSTANT' ? 'Minutes to debit card' : '1–3 business days (ACH)',
    feeDisclosure,
  };
}

export function computeBalances(
  entries: Array<{ kind: string; amountCents: number; status: string }>,
) {
  let availableCents = 0;
  let pendingCents = 0;
  let paidLifetimeCents = 0;
  for (const e of entries) {
    if (e.status === 'AVAILABLE') availableCents += e.amountCents;
    else if (e.status === 'PENDING') pendingCents += e.amountCents;
    else if (e.status === 'PAID' && e.amountCents > 0) paidLifetimeCents += e.amountCents;
  }
  return { availableCents, pendingCents, paidLifetimeCents };
}

const TRANSITIONS: Record<QueueStatus, QueueStatus[]> = {
  QUEUED: ['SCHEDULED', 'IN_PROGRESS'],
  SCHEDULED: ['QUEUED', 'IN_PROGRESS'],
  IN_PROGRESS: ['SEALED'],
  SEALED: ['SUBMITTED'],
  SUBMITTED: [],
};

export function canAdvanceQueueStatus(from: QueueStatus, to: QueueStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}
