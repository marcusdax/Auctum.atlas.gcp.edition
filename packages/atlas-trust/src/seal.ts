import {
  BadgeState,
  type EvidencePacket,
  EvidenceTier,
  EvidenceTierMeta,
  type GateCheck,
  type SealEvaluation,
  SealState,
} from './types.js';
import { badgesFor, deriveTier } from './tier.js';

export function evaluateSeal(
  packet: EvidencePacket,
  chainValid: boolean,
  merkleIncluded: boolean,
  nowEpochMs: number,
): SealEvaluation {
  const tier = deriveTier(packet);
  const badges = badgesFor(packet);
  const required = badges.filter((b) => b.required);
  const asOf = packet.asOfEpochMs;
  const packetHash = packet.records.length > 0 ? packet.records[packet.records.length - 1].hash || null : null;

  if (packet.seal === SealState.WITHDRAWN) {
    return {
      state: SealState.WITHDRAWN,
      tier,
      asOfEpochMs: asOf > 0 ? asOf : nowEpochMs,
      gates: packet.gates,
      reasons: [
        'This seal was withdrawn — the evidence no longer meets the standard. ' +
        'Re-sealing requires a new packet built from fresh records.',
      ],
      packetHash,
    };
  }

  const reasons: string[] = [];

  if (packet.records.length === 0) {
    reasons.push('The packet has no records — there is nothing to seal.');
  }

  for (const gate of packet.gates.filter((g) => g.blocking && !g.passed)) {
    reasons.push(`Gate '${gate.label}' is blocking: ${gate.detail}`);
  }

  if (!packet.consent) {
    reasons.push('No consent record; a named person must authorize this capture before it can be sealed.');
  }

  const t5 = EvidenceTier.VERIFIED_BY_AUCTUM;
  if (tier < t5) {
    const tierMeta = EvidenceTierMeta[tier];
    const t5Meta = EvidenceTierMeta[t5];
    reasons.push(
      `Evidence tier ${tier} (${tierMeta.label}) — ${tierMeta.meaning} ` +
      `Sealing requires tier ${t5} (${t5Meta.label}).`,
    );
  }

  for (const badge of required.filter((b) => b.state !== BadgeState.VERIFIED)) {
    reasons.push(`Required badge '${badge.key}' is ${badge.state.toLowerCase()}: ${badge.rationale}`);
  }

  const flagged = badges.filter((b) => b.state === BadgeState.FLAGGED);
  if (flagged.length > 0 && !flagged.some((b) => b.required)) {
    reasons.push(`Badge '${flagged[0].key}' is flagged: ${flagged[0].rationale}`);
  }

  if (!chainValid) {
    reasons.push('The record chain does not verify; a record was altered, removed, or is out of order.');
  }

  if (!merkleIncluded) {
    reasons.push('The packet is not included in the evidence log yet (no verifiable Merkle inclusion proof).');
  }

  if (asOf <= 0) {
    reasons.push('No as-of date; a sealed packet must state the instant its evidence describes.');
  }

  const state: SealState = reasons.length === 0
    ? SealState.EARNED
    : flagged.length > 0
      ? SealState.FLAGGED
      : SealState.PENDING;

  const sealGates: GateCheck[] = [
    {
      id: 'seal.tier',
      label: 'Evidence tier',
      passed: tier >= t5,
      detail: `Tier ${tier} — ${EvidenceTierMeta[tier].label}`,
      blocking: true,
    },
    {
      id: 'seal.badges',
      label: 'Required badges',
      passed: required.length > 0 && required.every((b) => b.state === BadgeState.VERIFIED),
      detail: `${required.filter((b) => b.state === BadgeState.VERIFIED).length} of ${required.length} verified`,
      blocking: true,
    },
    {
      id: 'seal.consent',
      label: 'Consent on file',
      passed: packet.consent !== null,
      detail: packet.consent ? `Authorized by the ${packet.consent.role}` : 'No consent record',
      blocking: true,
    },
    {
      id: 'seal.chain',
      label: 'Chain verifies',
      passed: chainValid,
      detail: chainValid ? 'Records hash from genesis' : 'Chain is broken',
      blocking: true,
    },
    {
      id: 'seal.log',
      label: 'Log inclusion',
      passed: merkleIncluded,
      detail: merkleIncluded ? 'Merkle proof verified' : 'Not included in the log',
      blocking: true,
    },
    {
      id: 'seal.asof',
      label: 'As-of date',
      passed: asOf > 0,
      detail: asOf > 0 ? `As of ${asOf}` : 'Missing',
      blocking: true,
    },
  ];

  return {
    state,
    tier,
    asOfEpochMs: asOf > 0 ? asOf : nowEpochMs,
    gates: [...packet.gates, ...sealGates],
    reasons,
    packetHash,
  };
}
