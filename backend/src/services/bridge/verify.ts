import {
  GENESIS_HASH,
  computeRecordHash,
  merkleRoot,
  deriveTier,
  badgesFor,
  evaluateSeal,
  EvidenceTier,
  SealState,
  JobType,
  RecordKind,
  ConsentMethod,
} from '@atlas/trust';
import type { ChainRecord, EvidencePacket } from '@atlas/trust';

type VerifyStepName =
  | 'AUTH_DEVICE'
  | 'SCHEMA'
  | 'CHAIN'
  | 'SIGNATURE'
  | 'CONSENT'
  | 'MEDIA'
  | 'MERKLE'
  | 'TIER'
  | 'BADGES'
  | 'GEOFENCE'
  | 'SEAL'
  | 'IDEMPOTENCY';

interface VerifyStep {
  step: VerifyStepName;
  pass: boolean;
  reason: string;
}

export interface VerificationResult {
  passed: boolean;
  steps: VerifyStep[];
  tier?: number;
  sealState?: string;
  headHash?: string;
  merkleRoot?: string;
}

export interface VerifyContext {
  deviceId: string;
  companyId: string;
  userId: string;
  deviceRevoked: boolean;
  records: ChainRecord[];
  headHash: string;
  claimedMerkleRoot?: string;
  consentName?: string;
  consentMethod?: string;
  mediaHashes?: string[];
  storedMediaHashes?: string[];
  lat?: number;
  lng?: number;
  jobLat?: number;
  jobLng?: number;
  geofenceRadiusM?: number;
  existingPacketHash?: string;
  jobType?: string;
}

function step(name: VerifyStepName, pass: boolean, reason: string): VerifyStep {
  return { step: name, pass, reason };
}

function toEvidencePacket(ctx: VerifyContext): EvidencePacket {
  const jt = (Object.values(JobType) as string[]).includes(ctx.jobType ?? '')
    ? (ctx.jobType as JobType)
    : JobType.ROOF_HAIL;

  return {
    id: ctx.deviceId,
    jobId: '',
    jobType: jt,
    operatorId: ctx.userId,
    title: '',
    consent: ctx.consentName
      ? {
          name: ctx.consentName,
          role: 'homeowner',
          scopeText: 'Field evidence capture',
          method: (ctx.consentMethod as ConsentMethod) ?? ConsentMethod.IN_APP_SIGNATURE,
          capturedAtEpochMs: Date.now(),
          signatureHash: null,
          verifiedByOperatorId: ctx.userId,
        }
      : null,
    badges: [],
    tier: EvidenceTier.REPORTED,
    seal: SealState.PENDING,
    records: ctx.records,
    media: [],
    checklist: [],
    gates: [],
    measurements: [],
    asOfEpochMs: Date.now(),
  };
}

export function runVerificationPipeline(ctx: VerifyContext): VerificationResult {
  const steps: VerifyStep[] = [];

  // 1. AUTH_DEVICE
  if (ctx.deviceRevoked) {
    steps.push(step('AUTH_DEVICE', false, 'Device has been revoked'));
    return { passed: false, steps };
  }
  steps.push(step('AUTH_DEVICE', true, 'Device authenticated and active'));

  // 2. SCHEMA
  const schemaOk = ctx.records.length > 0 && ctx.records.every(
    (r) =>
      typeof r.seq === 'number' &&
      typeof r.kind === 'string' &&
      typeof r.at === 'string' &&
      typeof r.actorId === 'string' &&
      typeof r.prevHash === 'string' &&
      typeof r.hash === 'string',
  );
  if (!schemaOk) {
    steps.push(step('SCHEMA', false, 'One or more records have invalid schema'));
    return { passed: false, steps };
  }
  steps.push(step('SCHEMA', true, `${ctx.records.length} records with valid schema`));

  // 3. CHAIN
  let chainValid = true;
  let chainReason = 'Hash chain verified from genesis';
  for (let i = 0; i < ctx.records.length; i++) {
    const rec = ctx.records[i];
    const expectedPrev = i === 0 ? GENESIS_HASH : ctx.records[i - 1].hash;
    if (rec.prevHash !== expectedPrev) {
      chainValid = false;
      chainReason = `Record seq=${rec.seq}: prevHash mismatch (expected ${expectedPrev.slice(0, 8)}…, got ${rec.prevHash.slice(0, 8)}…)`;
      break;
    }
    const recomputed = computeRecordHash({
      seq: rec.seq,
      kind: rec.kind,
      at: rec.at,
      actorId: rec.actorId,
      summary: rec.summary ?? '',
      payload: rec.payload ?? {},
      prevHash: rec.prevHash,
    });
    if (rec.hash !== recomputed) {
      chainValid = false;
      chainReason = `Record seq=${rec.seq}: hash mismatch (recomputed ${recomputed.slice(0, 8)}…, stored ${rec.hash.slice(0, 8)}…)`;
      break;
    }
  }
  steps.push(step('CHAIN', chainValid, chainReason));
  if (!chainValid) return { passed: false, steps };

  // 4. SIGNATURE
  const lastHash = ctx.records[ctx.records.length - 1].hash;
  const sigOk = ctx.headHash === lastHash;
  steps.push(step('SIGNATURE', sigOk, sigOk
    ? 'Head hash matches chain tail'
    : `Head hash mismatch: claimed ${ctx.headHash.slice(0, 8)}…, chain tail ${lastHash.slice(0, 8)}…`));
  if (!sigOk) return { passed: false, steps };

  // 5. CONSENT
  const consentRec = ctx.records.find((r) => r.kind === RecordKind.ATTEST || r.kind === RecordKind.CUSTODY);
  const consentOk = !!ctx.consentName || !!consentRec;
  steps.push(step('CONSENT', consentOk, consentOk
    ? `Consent from ${ctx.consentName ?? 'attestation record'} via ${ctx.consentMethod ?? 'chain'}`
    : 'No consent record or consent name found'));

  // 6. MEDIA
  if (ctx.mediaHashes && ctx.mediaHashes.length > 0) {
    const stored = new Set(ctx.storedMediaHashes ?? []);
    const missing = ctx.mediaHashes.filter((h) => !stored.has(h));
    const mediaOk = missing.length === 0;
    steps.push(step('MEDIA', mediaOk, mediaOk
      ? `All ${ctx.mediaHashes.length} media objects verified`
      : `${missing.length} media hash(es) not found in storage`));
  } else {
    steps.push(step('MEDIA', true, 'No media hashes to verify'));
  }

  // 7. MERKLE
  const hashes = ctx.records.map((r) => r.hash);
  const computedRoot = merkleRoot(hashes);
  if (ctx.claimedMerkleRoot) {
    const merkleOk = computedRoot === ctx.claimedMerkleRoot;
    steps.push(step('MERKLE', merkleOk, merkleOk
      ? `Merkle root verified: ${computedRoot.slice(0, 12)}…`
      : `Merkle root mismatch: computed ${computedRoot.slice(0, 8)}…, claimed ${ctx.claimedMerkleRoot.slice(0, 8)}…`));
  } else {
    steps.push(step('MERKLE', true, `Merkle root computed: ${computedRoot.slice(0, 12)}…`));
  }

  // 8–9. TIER + BADGES via EvidencePacket
  const packet = toEvidencePacket(ctx);
  const badges = badgesFor(packet);
  const tier = deriveTier(packet);
  const tierLabel = EvidenceTier[tier] ?? `T${tier}`;
  steps.push(step('TIER', true, `Evidence tier: T${tier} (${tierLabel})`));

  const requiredBadges = badges.filter((b) => b.required);
  const allVerified = requiredBadges.length > 0 && requiredBadges.every((b) => b.state === 'VERIFIED');
  steps.push(step('BADGES', allVerified, allVerified
    ? `All ${requiredBadges.length} required badges verified for T${tier}`
    : `Missing or unverified badges for T${tier}`));

  // 10. GEOFENCE
  if (typeof ctx.lat === 'number' && typeof ctx.jobLat === 'number') {
    const dist = haversineM(ctx.lat, ctx.lng!, ctx.jobLat, ctx.jobLng!);
    const radius = ctx.geofenceRadiusM ?? 500;
    const geoOk = dist <= radius;
    steps.push(step('GEOFENCE', geoOk, geoOk
      ? `Within ${Math.round(dist)}m of job site (limit ${radius}m)`
      : `${Math.round(dist)}m from job site exceeds ${radius}m limit`));
  } else {
    steps.push(step('GEOFENCE', true, 'No geofence data available — skipped'));
  }

  // 11. SEAL
  const merkleIncluded = !!ctx.claimedMerkleRoot && computedRoot === ctx.claimedMerkleRoot;
  const seal = evaluateSeal(packet, chainValid, merkleIncluded, Date.now());
  const failedGates = seal.gates.filter((g) => !g.passed).map((g) => g.label);
  steps.push(step('SEAL', seal.state === SealState.EARNED || seal.state === SealState.PENDING,
    `Seal: ${seal.state} — ${failedGates.join(', ') || 'all gates pass'}`));

  // 12. IDEMPOTENCY
  const idemOk = !ctx.existingPacketHash || ctx.existingPacketHash === ctx.headHash;
  steps.push(step('IDEMPOTENCY', idemOk, idemOk
    ? 'No conflicting prior submission'
    : `Conflicting packet already submitted with hash ${ctx.existingPacketHash?.slice(0, 8)}…`));

  const allPassed = steps.every((s) => s.pass);
  return {
    passed: allPassed,
    steps,
    tier,
    sealState: seal.state,
    headHash: ctx.headHash,
    merkleRoot: computedRoot,
  };
}

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
