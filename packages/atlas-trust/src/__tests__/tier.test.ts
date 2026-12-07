import { describe, it, expect } from 'vitest';
import { deriveTier, badgesFor } from '../tier.js';
import {
  BadgeKey,
  BadgeState,
  ConsentMethod,
  type EvidencePacket,
  EvidenceTier,
  JobType,
  RecordKind,
  SealState,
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

function makePacket(overrides: Partial<EvidencePacket> = {}): EvidencePacket {
  return {
    id: 'pkt-001',
    jobId: 'job-001',
    jobType: JobType.ROOF_HAIL,
    operatorId: 'op-001',
    title: 'Test packet',
    consent: null,
    badges: [],
    tier: EvidenceTier.REPORTED,
    seal: SealState.PENDING,
    records: [],
    media: [],
    checklist: [],
    gates: [],
    measurements: [],
    asOfEpochMs: 0,
    ...overrides,
  };
}

describe('deriveTier', () => {
  it('empty records → REPORTED', () => {
    const p = makePacket();
    expect(deriveTier(p)).toBe(EvidenceTier.REPORTED);
  });

  it('custody record alone → REPORTED', () => {
    const p = makePacket({ records: [makeRecord()] });
    expect(deriveTier(p)).toBe(EvidenceTier.REPORTED);
  });

  it('independent attest → COUNTERPARTY_CONFIRMED', () => {
    const p = makePacket({
      records: [
        makeRecord(),
        makeRecord({ seq: 2, kind: RecordKind.ATTEST, actorId: 'other-actor' }),
      ],
    });
    expect(deriveTier(p)).toBe(EvidenceTier.COUNTERPARTY_CONFIRMED);
  });

  it('same-actor attest does NOT bump tier', () => {
    const p = makePacket({
      records: [
        makeRecord(),
        makeRecord({ seq: 2, kind: RecordKind.ATTEST, actorId: 'op-001' }),
      ],
    });
    expect(deriveTier(p)).toBe(EvidenceTier.REPORTED);
  });

  it('capture with standard met → FIELD_CAPTURED', () => {
    const p = makePacket({
      records: [
        makeRecord({ kind: RecordKind.CAPTURE, payload: { captureStandardMet: 'true' } }),
      ],
    });
    expect(deriveTier(p)).toBe(EvidenceTier.FIELD_CAPTURED);
  });

  it('payment settled → PAYMENT_VERIFIED', () => {
    const p = makePacket({
      records: [
        makeRecord({ kind: RecordKind.PAYMENT, payload: { settled: 'true' } }),
      ],
    });
    expect(deriveTier(p)).toBe(EvidenceTier.PAYMENT_VERIFIED);
  });
});

describe('badgesFor', () => {
  it('returns required badges + SETTLED for ROOF_HAIL', () => {
    const p = makePacket();
    const badges = badgesFor(p);
    const keys = badges.map((b) => b.key);
    expect(keys).toContain(BadgeKey.STORM_ATTRIBUTION);
    expect(keys).toContain(BadgeKey.FIELD_CAPTURED);
    expect(keys).toContain(BadgeKey.MEASURED);
    expect(keys).toContain(BadgeKey.SCOPE_AGREED);
    expect(keys).toContain(BadgeKey.CONSENT_ON_FILE);
    expect(keys).toContain(BadgeKey.SETTLED);
  });

  it('SETTLED badge is not required for ROOF_HAIL', () => {
    const p = makePacket();
    const badges = badgesFor(p);
    const settled = badges.find((b) => b.key === BadgeKey.SETTLED);
    expect(settled?.required).toBe(false);
  });

  it('consent on file is MISSING without consent', () => {
    const p = makePacket();
    const badges = badgesFor(p);
    const consent = badges.find((b) => b.key === BadgeKey.CONSENT_ON_FILE);
    expect(consent?.state).toBe(BadgeState.MISSING);
  });

  it('consent on file is VERIFIED with complete consent', () => {
    const p = makePacket({
      consent: {
        name: 'Jane Doe',
        role: 'Property owner',
        scopeText: 'Roof surfaces',
        method: ConsentMethod.IN_APP_SIGNATURE,
        capturedAtEpochMs: 1705316400000,
        signatureHash: 'abc123',
        verifiedByOperatorId: 'op-001',
      },
    });
    const badges = badgesFor(p);
    const consent = badges.find((b) => b.key === BadgeKey.CONSENT_ON_FILE);
    expect(consent?.state).toBe(BadgeState.VERIFIED);
  });

  it('flag record overrides to FLAGGED', () => {
    const p = makePacket({
      records: [
        makeRecord({
          kind: RecordKind.INSPECTION,
          payload: { flag: 'true', flagBadge: BadgeKey.FIELD_CAPTURED },
        }),
      ],
    });
    const badges = badgesFor(p);
    const fc = badges.find((b) => b.key === BadgeKey.FIELD_CAPTURED);
    expect(fc?.state).toBe(BadgeState.FLAGGED);
  });

  it('waived badge returns WAIVED when not verified', () => {
    const p = makePacket({
      records: [
        makeRecord({
          payload: { waivedBadges: 'STORM_ATTRIBUTION' },
        }),
      ],
    });
    const badges = badgesFor(p);
    const sa = badges.find((b) => b.key === BadgeKey.STORM_ATTRIBUTION);
    expect(sa?.state).toBe(BadgeState.WAIVED);
  });
});
