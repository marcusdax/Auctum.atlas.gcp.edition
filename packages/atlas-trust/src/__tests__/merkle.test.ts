import { describe, it, expect } from 'vitest';
import { merkleLeafHash, merkleNodeHash, hexToBytes, bytesToHex } from '../merkle.js';
import { GENESIS_HASH, sha256Hex, canonicalJson, computeRecordHash } from '../chain.js';
import { FeeSchedule, applyBasisPoints, platformFeeCents, instantPayoutFeeCents } from '../fees.js';
import { MERKLE_TEST_VECTORS } from '../vectors.js';

describe('merkleLeafHash', () => {
  it('passes all leaf test vectors', () => {
    for (const v of MERKLE_TEST_VECTORS.leaves) {
      expect(merkleLeafHash(v.input)).toBe(v.expectedLeafHash);
    }
  });

  it('empty string produces RFC 6962 empty-leaf hash', () => {
    expect(merkleLeafHash('')).toBe(
      '6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d',
    );
  });

  it('differs from ad-hoc "leaf:" prefix (the Atlas bug)', () => {
    const input = sha256Hex('test');
    const canonical = merkleLeafHash(input);
    const wrong = sha256Hex(`leaf:${input}`);
    expect(canonical).not.toBe(wrong);
  });

  it('is deterministic', () => {
    const a = merkleLeafHash('determinism-check');
    const b = merkleLeafHash('determinism-check');
    expect(a).toBe(b);
  });

  it('leaf differs from bare SHA-256 (domain separation)', () => {
    const input = 'hello';
    const bare = sha256Hex(input);
    const leaf = merkleLeafHash(input);
    expect(leaf).not.toBe(bare);
  });
});

describe('merkleNodeHash', () => {
  it('passes all node test vectors', () => {
    for (const v of MERKLE_TEST_VECTORS.nodes) {
      expect(merkleNodeHash(v.leftHash, v.rightHash)).toBe(v.expectedNodeHash);
    }
  });

  it('node differs from leaf (domain separation)', () => {
    const leafA = merkleLeafHash('hello');
    const leafB = merkleLeafHash('world');
    const node = merkleNodeHash(leafA, leafB);
    expect(node).not.toBe(merkleLeafHash(leafA + leafB));
  });

  it('order matters', () => {
    const a = merkleLeafHash('hello');
    const b = merkleLeafHash('world');
    expect(merkleNodeHash(a, b)).not.toBe(merkleNodeHash(b, a));
  });
});

describe('hexToBytes / bytesToHex', () => {
  it('round-trips', () => {
    const hex = 'deadbeef01020304';
    expect(bytesToHex(hexToBytes(hex))).toBe(hex);
  });

  it('rejects odd-length hex', () => {
    expect(() => hexToBytes('abc')).toThrow();
  });
});

describe('GENESIS_HASH', () => {
  it('is 64 zeros', () => {
    expect(GENESIS_HASH).toBe('0'.repeat(64));
    expect(GENESIS_HASH.length).toBe(64);
  });
});

describe('canonicalJson', () => {
  it('sorts keys deterministically', () => {
    const a = canonicalJson({ z: 1, a: 2 });
    const b = canonicalJson({ a: 2, z: 1 });
    expect(a).toBe(b);
    expect(a).toBe('{"a":2,"z":1}');
  });

  it('sorts nested object keys', () => {
    const result = canonicalJson({ b: { z: 'z', a: 'a' }, a: 1 });
    expect(result).toBe('{"a":1,"b":{"a":"a","z":"z"}}');
  });

  it('handles primitives', () => {
    expect(canonicalJson(null)).toBe('null');
    expect(canonicalJson(42)).toBe('42');
    expect(canonicalJson('hello')).toBe('"hello"');
  });

  it('handles arrays', () => {
    expect(canonicalJson([3, 1, 2])).toBe('[3,1,2]');
  });
});

describe('computeRecordHash', () => {
  it('passes chain genesis vector', () => {
    const v = MERKLE_TEST_VECTORS.chain.genesisRecord;
    const record = {
      seq: 1,
      kind: 'CUSTODY',
      at: '2024-01-15T10:30:00.000Z',
      actorId: 'op-001',
      summary: 'Packet opened',
      payload: { jobId: 'job-123' },
      prevHash: GENESIS_HASH,
    };
    expect(computeRecordHash(record)).toBe(v.expectedHash);
  });

  it('produces the documented canonical preimage', () => {
    const v = MERKLE_TEST_VECTORS.chain.genesisRecord;
    const record = {
      seq: 1,
      kind: 'CUSTODY',
      at: '2024-01-15T10:30:00.000Z',
      actorId: 'op-001',
      summary: 'Packet opened',
      payload: { jobId: 'job-123' },
      prevHash: GENESIS_HASH,
    };
    const preimage = canonicalJson({
      seq: record.seq,
      kind: record.kind,
      at: record.at,
      actorId: record.actorId,
      summary: record.summary,
      payload: record.payload,
      prevHash: record.prevHash,
    });
    expect(preimage).toBe(v.preimage);
  });
});

describe('FeeSchedule', () => {
  it('platform fee is 15% (1500 bp)', () => {
    expect(FeeSchedule.PLATFORM_FEE_BP).toBe(1_500);
  });

  it('instant payout fee is 1.5% (150 bp)', () => {
    expect(FeeSchedule.INSTANT_PAYOUT_FEE_BP).toBe(150);
  });

  it('instant payout min is $0.50', () => {
    expect(FeeSchedule.INSTANT_PAYOUT_MIN_FEE_CENTS).toBe(50);
  });

  it('instant payout max is $5.00', () => {
    expect(FeeSchedule.INSTANT_PAYOUT_MAX_FEE_CENTS).toBe(500);
  });

  it('triage fee is 2.5% (250 bp)', () => {
    expect(FeeSchedule.TRIAGE_FEE_BP).toBe(250);
  });
});

describe('applyBasisPoints', () => {
  it('15% of $100.00 = $15.00', () => {
    expect(applyBasisPoints(10_000, 1_500)).toBe(1_500);
  });

  it('1.5% of $100.00 = $1.50', () => {
    expect(applyBasisPoints(10_000, 150)).toBe(150);
  });

  it('rounds correctly with banker half-up', () => {
    expect(applyBasisPoints(333, 1_500)).toBe(50);
  });
});

describe('platformFeeCents', () => {
  it('zero on zero input', () => {
    expect(platformFeeCents(0)).toBe(0);
  });

  it('negative input returns zero', () => {
    expect(platformFeeCents(-100)).toBe(0);
  });

  it('$600 bounty → $90 fee', () => {
    expect(platformFeeCents(60_000)).toBe(9_000);
  });
});

describe('instantPayoutFeeCents', () => {
  it('zero on zero input', () => {
    expect(instantPayoutFeeCents(0)).toBe(0);
  });

  it('clamps to minimum $0.50', () => {
    expect(instantPayoutFeeCents(100)).toBe(50);
  });

  it('clamps to maximum $5.00', () => {
    expect(instantPayoutFeeCents(100_000)).toBe(500);
  });

  it('1.5% of $100 = $1.50', () => {
    expect(instantPayoutFeeCents(10_000)).toBe(150);
  });

  it('never exceeds the payout itself', () => {
    expect(instantPayoutFeeCents(30)).toBe(30);
  });
});
