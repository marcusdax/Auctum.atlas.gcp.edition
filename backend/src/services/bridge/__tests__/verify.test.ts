import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runVerificationPipeline, type VerifyContext } from '../verify';
import {
  GENESIS_HASH,
  computeRecordHash,
  merkleRoot,
  RecordKind,
  type ChainRecord,
} from '@atlas/trust';

function buildChain(count: number): ChainRecord[] {
  const records: ChainRecord[] = [];
  for (let i = 0; i < count; i++) {
    const prevHash = i === 0 ? GENESIS_HASH : records[i - 1].hash;
    const rec: Omit<ChainRecord, 'hash'> = {
      seq: i,
      kind: i === 0 ? RecordKind.CUSTODY : RecordKind.CAPTURE,
      at: new Date(Date.now() - (count - i) * 60_000).toISOString(),
      actorId: 'usr_test',
      summary: `Record ${i}`,
      payload: { step: String(i) },
      prevHash,
    };
    const hash = computeRecordHash(rec);
    records.push({ ...rec, hash });
  }
  return records;
}

function baseCtx(overrides?: Partial<VerifyContext>): VerifyContext {
  const records = buildChain(3);
  return {
    deviceId: 'dev_1',
    companyId: 'comp_1',
    userId: 'usr_1',
    deviceRevoked: false,
    records,
    headHash: records[records.length - 1].hash,
    consentName: 'Test Homeowner',
    consentMethod: 'IN_APP_SIGNATURE',
    ...overrides,
  };
}

test('verify: full pipeline runs all 12 steps for valid chain', () => {
  const result = runVerificationPipeline(baseCtx());
  assert.equal(result.steps.length, 12);
  assert.ok(result.tier !== undefined);
  assert.ok(result.sealState !== undefined);
  assert.ok(result.merkleRoot);

  const stepNames = result.steps.map((s) => s.step);
  assert.deepEqual(stepNames, [
    'AUTH_DEVICE', 'SCHEMA', 'CHAIN', 'SIGNATURE', 'CONSENT',
    'MEDIA', 'MERKLE', 'TIER', 'BADGES', 'GEOFENCE', 'SEAL', 'IDEMPOTENCY',
  ]);

  const critical = result.steps.filter((s) =>
    ['AUTH_DEVICE', 'SCHEMA', 'CHAIN', 'SIGNATURE', 'CONSENT', 'MEDIA', 'MERKLE'].includes(s.step),
  );
  assert.ok(critical.every((s) => s.pass), 'All critical steps should pass for valid chain');
});

test('verify: AUTH_DEVICE fails when device is revoked', () => {
  const result = runVerificationPipeline(baseCtx({ deviceRevoked: true }));
  assert.equal(result.passed, false);
  assert.equal(result.steps.length, 1);
  assert.equal(result.steps[0].step, 'AUTH_DEVICE');
  assert.equal(result.steps[0].pass, false);
});

test('verify: SCHEMA fails on empty records', () => {
  const result = runVerificationPipeline(baseCtx({ records: [] }));
  assert.equal(result.passed, false);
  const schema = result.steps.find((s) => s.step === 'SCHEMA');
  assert.ok(schema);
  assert.equal(schema.pass, false);
});

test('verify: CHAIN fails on tampered record', () => {
  const records = buildChain(3);
  records[1] = { ...records[1], hash: 'bad'.repeat(21) + 'ab' };
  const result = runVerificationPipeline(baseCtx({
    records,
    headHash: records[2].hash,
  }));
  assert.equal(result.passed, false);
  const chain = result.steps.find((s) => s.step === 'CHAIN');
  assert.ok(chain);
  assert.equal(chain.pass, false);
});

test('verify: SIGNATURE fails on headHash mismatch', () => {
  const result = runVerificationPipeline(baseCtx({ headHash: 'a'.repeat(64) }));
  assert.equal(result.passed, false);
  const sig = result.steps.find((s) => s.step === 'SIGNATURE');
  assert.ok(sig);
  assert.equal(sig.pass, false);
});

test('verify: MERKLE matches when claimedMerkleRoot is correct', () => {
  const records = buildChain(4);
  const root = merkleRoot(records.map((r) => r.hash));
  const result = runVerificationPipeline(baseCtx({
    records,
    headHash: records[3].hash,
    claimedMerkleRoot: root,
  }));
  const merkle = result.steps.find((s) => s.step === 'MERKLE');
  assert.ok(merkle);
  assert.equal(merkle.pass, true);
});

test('verify: MERKLE fails when claimedMerkleRoot is wrong', () => {
  const records = buildChain(4);
  const result = runVerificationPipeline(baseCtx({
    records,
    headHash: records[3].hash,
    claimedMerkleRoot: 'f'.repeat(64),
  }));
  const merkle = result.steps.find((s) => s.step === 'MERKLE');
  assert.ok(merkle);
  assert.equal(merkle.pass, false);
});

test('verify: MEDIA step verifies all hashes present', () => {
  const result = runVerificationPipeline(baseCtx({
    mediaHashes: ['abc123', 'def456'],
    storedMediaHashes: ['abc123', 'def456'],
  }));
  const media = result.steps.find((s) => s.step === 'MEDIA');
  assert.ok(media);
  assert.equal(media.pass, true);
});

test('verify: MEDIA step fails on missing hashes', () => {
  const result = runVerificationPipeline(baseCtx({
    mediaHashes: ['abc123', 'missing'],
    storedMediaHashes: ['abc123'],
  }));
  const media = result.steps.find((s) => s.step === 'MEDIA');
  assert.ok(media);
  assert.equal(media.pass, false);
});

test('verify: GEOFENCE passes when within radius', () => {
  const result = runVerificationPipeline(baseCtx({
    lat: 32.7767,
    lng: -96.7970,
    jobLat: 32.7767,
    jobLng: -96.7970,
    geofenceRadiusM: 500,
  }));
  const geo = result.steps.find((s) => s.step === 'GEOFENCE');
  assert.ok(geo);
  assert.equal(geo.pass, true);
});

test('verify: GEOFENCE fails when too far', () => {
  const result = runVerificationPipeline(baseCtx({
    lat: 32.7767,
    lng: -96.7970,
    jobLat: 33.0,
    jobLng: -96.0,
    geofenceRadiusM: 500,
  }));
  const geo = result.steps.find((s) => s.step === 'GEOFENCE');
  assert.ok(geo);
  assert.equal(geo.pass, false);
});

test('verify: IDEMPOTENCY conflict when hashes differ', () => {
  const result = runVerificationPipeline(baseCtx({
    existingPacketHash: 'b'.repeat(64),
  }));
  const idem = result.steps.find((s) => s.step === 'IDEMPOTENCY');
  assert.ok(idem);
  assert.equal(idem.pass, false);
});

test('verify: IDEMPOTENCY passes when matching hash', () => {
  const records = buildChain(3);
  const headHash = records[2].hash;
  const result = runVerificationPipeline(baseCtx({
    records,
    headHash,
    existingPacketHash: headHash,
  }));
  const idem = result.steps.find((s) => s.step === 'IDEMPOTENCY');
  assert.ok(idem);
  assert.equal(idem.pass, true);
});
