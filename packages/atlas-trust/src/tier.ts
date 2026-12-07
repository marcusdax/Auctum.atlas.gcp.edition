import {
  type Badge,
  BadgeKey,
  BadgeRequirements,
  BadgeState,
  type ChecklistResult,
  type ChainRecord,
  ConsentMethod,
  type EvidencePacket,
  EvidenceTier,
  type JobType,
  type MediaRef,
  RecordKind,
  RedactionState,
  StepResult,
} from './types.js';

const PAYLOAD_CAPTURE_STANDARD_MET = 'captureStandardMet';
const PAYLOAD_MEASUREMENT_CALIBRATED = 'measurementCalibrated';
const PAYLOAD_PAYMENT_SETTLED = 'settled';
const PAYLOAD_STORM_ATTRIBUTION = 'stormAttribution';
const PAYLOAD_FLAG = 'flag';
const PAYLOAD_FLAG_BADGE = 'flagBadge';
const PAYLOAD_WAIVED_BADGES = 'waivedBadges';
const TRUE = 'true';

function eqTrue(value: string | undefined): boolean {
  return value?.toLowerCase() === TRUE;
}

interface BadgeOutcome {
  state: BadgeState;
  rationale: string;
  refs: string[];
}

function refsFor(records: ChainRecord[]): string[] {
  return records.map((r) => (r.hash ? r.hash.slice(0, 8) : `seq ${r.seq}`));
}

function checklistPassed(checklist: ChecklistResult[], key: string): boolean {
  return checklist.some((c) => c.key === key && c.result === StepResult.PASS);
}

function isIndependentAttestation(record: ChainRecord, operatorId: string): boolean {
  return (record.kind === RecordKind.ATTEST || record.kind === RecordKind.INSPECTION) && record.actorId !== operatorId;
}

function flagRecord(packet: EvidencePacket, key: BadgeKey): ChainRecord | undefined {
  return packet.records.find(
    (r) => r.kind === RecordKind.INSPECTION && eqTrue(r.payload[PAYLOAD_FLAG]) && r.payload[PAYLOAD_FLAG_BADGE] === key,
  );
}

function isWaived(packet: EvidencePacket, key: BadgeKey): boolean {
  return packet.records.some((r) => {
    const waived = r.payload[PAYLOAD_WAIVED_BADGES];
    if (!waived) return false;
    return waived.split(',').map((s) => s.trim()).includes(key);
  });
}

function isPhotoMedia(m: MediaRef): boolean {
  return m.kind === 'PHOTO' || m.kind === 'VIDEO_FRAME';
}

function evidenceFor(packet: EvidencePacket, key: BadgeKey): BadgeOutcome {
  switch (key) {
    case BadgeKey.STORM_ATTRIBUTION: {
      const footprint = packet.records.find((r) => eqTrue(r.payload[PAYLOAD_STORM_ATTRIBUTION]));
      if (checklistPassed(packet.checklist, 'footprint') || footprint) {
        return { state: BadgeState.VERIFIED, rationale: 'The site sits inside a recorded hail-event footprint for this date.', refs: refsFor(footprint ? [footprint] : []) };
      }
      if (packet.records.some((r) => r.kind === RecordKind.CAPTURE)) {
        return { state: BadgeState.IN_REVIEW, rationale: 'Frames are on file, but storm attribution has not been confirmed.', refs: refsFor(packet.records.filter((r) => r.kind === RecordKind.CAPTURE)) };
      }
      return { state: BadgeState.MISSING, rationale: 'No storm footprint confirmation is attached to this packet.', refs: [] };
    }

    case BadgeKey.FIELD_CAPTURED: {
      const unresolvedRedaction = packet.media.filter((m) => isPhotoMedia(m) && m.redaction === RedactionState.REQUIRED);
      const standard = packet.records.find((r) => r.kind === RecordKind.CAPTURE && eqTrue(r.payload[PAYLOAD_CAPTURE_STANDARD_MET]));
      const captures = packet.records.filter((r) => r.kind === RecordKind.CAPTURE);
      if (unresolvedRedaction.length > 0) {
        return { state: BadgeState.FLAGGED, rationale: `${unresolvedRedaction.length} frame(s) still require redaction; a blocking gate must be resolved before this claim can verify.`, refs: refsFor(captures) };
      }
      if (standard) {
        return { state: BadgeState.VERIFIED, rationale: 'Capture met the market standard.', refs: refsFor([standard]) };
      }
      if (captures.length > 0) {
        return { state: BadgeState.IN_REVIEW, rationale: 'Capture records exist but none claim the market capture standard yet.', refs: refsFor(captures) };
      }
      return { state: BadgeState.MISSING, rationale: 'No capture record: the field evidence has not been recorded.', refs: [] };
    }

    case BadgeKey.MEASURED: {
      const validMeasurements = packet.measurements.filter((m) => m.referenceMeters > 0 && m.pixelSpan > 0 && m.meters > 0);
      const calibrated = packet.records.find((r) => eqTrue(r.payload[PAYLOAD_MEASUREMENT_CALIBRATED]));
      if (validMeasurements.length > 0 || calibrated) {
        return {
          state: BadgeState.VERIFIED,
          rationale: validMeasurements.length > 0
            ? `${validMeasurements.length} measurement(s) calibrated against a known reference.`
            : 'A calibrated measurement record is on file.',
          refs: refsFor(calibrated ? [calibrated] : []),
        };
      }
      if (packet.measurements.length > 0) {
        return { state: BadgeState.IN_REVIEW, rationale: 'Measurements exist but their reference scale is incomplete or uncalibrated.', refs: [] };
      }
      return { state: BadgeState.MISSING, rationale: 'Dimensions are still estimates; a calibrated measurement is required.', refs: [] };
    }

    case BadgeKey.SCOPE_AGREED: {
      const consent = packet.consent;
      if (checklistPassed(packet.checklist, 'scope') || (consent && consent.scopeText.trim().length > 0)) {
        return { state: BadgeState.VERIFIED, rationale: 'The subject accepted this capture scope in this session.', refs: [] };
      }
      if (packet.records.some((r) => r.kind === RecordKind.CUSTODY)) {
        return { state: BadgeState.IN_REVIEW, rationale: 'The session is open; scope confirmation has not been recorded.', refs: [] };
      }
      return { state: BadgeState.MISSING, rationale: 'The capture scope has not been agreed with the subject.', refs: [] };
    }

    case BadgeKey.CONSENT_ON_FILE: {
      const consent = packet.consent;
      if (!consent) {
        return { state: BadgeState.MISSING, rationale: 'No consent record: nobody has authorized this capture.', refs: [] };
      }
      if (!consent.name.trim() || !consent.role.trim() || !consent.scopeText.trim()) {
        return { state: BadgeState.IN_REVIEW, rationale: 'The consent record is incomplete (name, role and scope are required).', refs: [] };
      }
      if (consent.method === ConsentMethod.IN_APP_SIGNATURE && !consent.signatureHash) {
        return { state: BadgeState.IN_REVIEW, rationale: 'Signed-in-app consent is missing its signature hash.', refs: [] };
      }
      return { state: BadgeState.VERIFIED, rationale: `Authorized by the ${consent.role} (${consent.method}).`, refs: [] };
    }

    case BadgeKey.SETTLED: {
      const payments = packet.records.filter((r) => r.kind === RecordKind.PAYMENT);
      const settled = payments.find((r) => eqTrue(r.payload[PAYLOAD_PAYMENT_SETTLED]));
      if (settled) {
        return { state: BadgeState.VERIFIED, rationale: 'The requester paid for this packet.', refs: refsFor([settled]) };
      }
      if (payments.length > 0) {
        return { state: BadgeState.IN_REVIEW, rationale: 'A payment record is on file but settlement is not confirmed.', refs: refsFor(payments) };
      }
      return { state: BadgeState.MISSING, rationale: 'The requester has not paid for this packet yet.', refs: [] };
    }
  }
}

function deriveBadge(packet: EvidencePacket, key: BadgeKey): BadgeOutcome {
  const evidence = evidenceFor(packet, key);
  if (flagRecord(packet, key)) {
    return { state: BadgeState.FLAGGED, rationale: `Flagged by an inspection record — ${evidence.rationale}`, refs: evidence.refs };
  }
  if (isWaived(packet, key) && evidence.state !== BadgeState.VERIFIED) {
    return { state: BadgeState.WAIVED, rationale: 'Waived: the requester accepted this claim as not applicable.', refs: evidence.refs };
  }
  return evidence;
}

export function badgesFor(packet: EvidencePacket): Badge[] {
  const required = BadgeRequirements[packet.jobType];
  const allKeys = Object.values(BadgeKey);
  return allKeys
    .filter((key) => required.has(key) || key === BadgeKey.SETTLED)
    .map((key) => {
      const outcome = deriveBadge(packet, key);
      return {
        key,
        state: outcome.state,
        required: required.has(key),
        rationale: outcome.rationale,
        evidenceRefs: outcome.refs,
      };
    });
}

export function deriveTier(packet: EvidencePacket): EvidenceTier {
  const records = packet.records;
  if (records.length === 0) return EvidenceTier.REPORTED;

  let tier = EvidenceTier.REPORTED;

  if (records.some((r) => isIndependentAttestation(r, packet.operatorId))) {
    tier = Math.max(tier, EvidenceTier.COUNTERPARTY_CONFIRMED) as EvidenceTier;
  }
  if (records.some((r) => r.kind === RecordKind.CAPTURE && eqTrue(r.payload[PAYLOAD_CAPTURE_STANDARD_MET]))) {
    tier = Math.max(tier, EvidenceTier.FIELD_CAPTURED) as EvidenceTier;
  }
  if (records.some((r) => r.kind === RecordKind.PAYMENT && eqTrue(r.payload[PAYLOAD_PAYMENT_SETTLED]))) {
    tier = Math.max(tier, EvidenceTier.PAYMENT_VERIFIED) as EvidenceTier;
  }

  const required = badgesFor(packet).filter((b) => b.required);
  if (required.length > 0 && required.every((b) => b.state === BadgeState.VERIFIED) && !required.some((b) => b.state === BadgeState.FLAGGED)) {
    tier = Math.max(tier, EvidenceTier.VERIFIED_BY_AUCTUM) as EvidenceTier;
  }

  return tier;
}
