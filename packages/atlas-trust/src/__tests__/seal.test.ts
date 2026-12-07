import { describe, it, expect } from 'vitest';
import { evaluateSeal } from '../seal.js';
import {
  BadgeKey,
  ConsentMethod,
  type EvidencePacket,
  EvidenceTier,
  JobType,
  RecordKind,
  SealState,
  StepResult,
} from '../types.js';
import { GENESIS_HASH, computeRecordHash } from '../chain.js';

function makeRecord(overrides: Partial<{
  seq: number; kind: RecordKind; at: string; actorId: string;
  summary: string; payload: Record<string, string>; prevHash: string; hash: string;
}> = {}) {
  const base = {
    seq: overrides.seq ?? 1,
    kind: overrides.kind ?? RecordKind.CUSTODY,
    at: overrides.at ?? '2024-01-15T10:00:00.000Z',
    actorId: overrides.actorId ?? 'op-001',
    summary: overrides.summary ?? 'Record',
    payload: overrides.payload ?? {},
    prevHash: overrides.prevHash ?? GENESIS_HASH,
    hash: '',
  };
  base.hash = overrides.hash ?? computeRecordHash(base);
  return base;
}

function sealablePacket(): EvidencePacket {
  return {
    id: 'pkt-001',
    jobId: 'job-001',
    jobType: JobType.METER_CLUSTER,
    operatorId: 'op-001',
    title: 'Sealable packet',
    consent: {
      name: 'Jane Doe',
      role: 'Manager',
      scopeText: 'Exterior meter bank',
      method: ConsentMethod.PRE_AUTHORIZED,
      capturedAtEpochMs: 1705316400000,
      signatureHash: null,
      verifiedByOperatorId: 'op-001',
    },
    badges: [],
    tier: EvidenceTier.VERIFIED_BY_AUCTUM,
    seal: SealState.PENDING,
    records: [
      makeRecord({ kind: RecordKind.CAPTURE, payload: { captureStandardMet: 'true' } }),
      makeRecord({ seq: 2, kind: RecordKind.ATTEST, actorId: 'third-party' }),
      makeRecord({ seq: 3, kind: RecordKind.PAYMENT, payload: { settled: 'true' } }),
    ],
    media: [],
    checklist: [],
    gates: [],
    measurements: [],
    asOfEpochMs: 1705316400000,
  };
}

describe('evaluateSeal', () => {
  it('a minimal sealable packet returns EARNED', () => {
    const p = sealablePacket();
    const result = evaluateSeal(p, true, true, Date.now());
    expect(result.state).toBe(SealState.EARNED);
    expect(result.reasons).toHaveLength(0);
  });

  it('no records → PENDING with reason', () => {
    const p = sealablePacket();
    p.records = [];
    const result = evaluateSeal(p, true, true, Date.now());
    expect(result.state).toBe(SealState.PENDING);
    expect(result.reasons.some((r) => r.includes('no records'))).toBe(true);
  });

  it('no consent → PENDING with reason', () => {
    const p = sealablePacket();
    p.consent = null;
    const result = evaluateSeal(p, true, true, Date.now());
    expect(result.state).toBe(SealState.PENDING);
    expect(result.reasons.some((r) => r.includes('consent'))).toBe(true);
  });

  it('broken chain → PENDING with reason', () => {
    const p = sealablePacket();
    const result = evaluateSeal(p, false, true, Date.now());
    expect(result.state).toBe(SealState.PENDING);
    expect(result.reasons.some((r) => r.includes('chain'))).toBe(true);
  });

  it('no Merkle inclusion → PENDING with reason', () => {
    const p = sealablePacket();
    const result = evaluateSeal(p, true, false, Date.now());
    expect(result.state).toBe(SealState.PENDING);
    expect(result.reasons.some((r) => r.includes('Merkle'))).toBe(true);
  });

  it('no as-of date → PENDING with reason', () => {
    const p = sealablePacket();
    p.asOfEpochMs = 0;
    const result = evaluateSeal(p, true, true, Date.now());
    expect(result.state).toBe(SealState.PENDING);
    expect(result.reasons.some((r) => r.includes('as-of'))).toBe(true);
  });

  it('withdrawn packet stays WITHDRAWN', () => {
    const p = sealablePacket();
    p.seal = SealState.WITHDRAWN;
    const result = evaluateSeal(p, true, true, Date.now());
    expect(result.state).toBe(SealState.WITHDRAWN);
  });

  it('seal gates include tier, badges, consent, chain, log, asof', () => {
    const p = sealablePacket();
    const result = evaluateSeal(p, true, true, Date.now());
    const gateIds = result.gates.map((g) => g.id);
    expect(gateIds).toContain('seal.tier');
    expect(gateIds).toContain('seal.badges');
    expect(gateIds).toContain('seal.consent');
    expect(gateIds).toContain('seal.chain');
    expect(gateIds).toContain('seal.log');
    expect(gateIds).toContain('seal.asof');
  });

  it('all seal gates pass for a valid sealable packet', () => {
    const p = sealablePacket();
    const result = evaluateSeal(p, true, true, Date.now());
    const sealGates = result.gates.filter((g) => g.id.startsWith('seal.'));
    expect(sealGates.every((g) => g.passed)).toBe(true);
  });
});
