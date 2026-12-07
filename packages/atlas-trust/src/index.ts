export { merkleLeafHash, merkleNodeHash, hexToBytes, bytesToHex, merkleRoot, merkleProof, verifyProof, merkleInclusion } from './merkle.js';
export type { MerkleInclusion } from './merkle.js';
export { GENESIS_HASH, computeRecordHash, canonicalJson, sha256Hex } from './chain.js';
export type { ChainRecord as ChainRecordLegacy } from './chain.js';
export { FeeSchedule, applyBasisPoints, platformFeeCents, instantPayoutFeeCents, mileageDeductionCents, quotePayout, computeBalances } from './fees.js';
export { MERKLE_TEST_VECTORS } from './vectors.js';

export { deriveTier, badgesFor } from './tier.js';
export { evaluateSeal } from './seal.js';

export {
  EvidenceTier,
  EvidenceTierMeta,
  BadgeKey,
  BadgeState,
  BadgeStateBlocks,
  BadgeRequirements,
  RecordKind,
  SealState,
  StepResult,
  ConsentMethod,
  RedactionState,
  JobType,
  LedgerKind,
  LedgerStatus,
  PayoutMode,
} from './types.js';
export type {
  Badge,
  GateCheck,
  Consent,
  MediaRef,
  ChecklistResult,
  Measurement,
  EvidencePacket,
  SealEvaluation,
  ChainRecord,
  LedgerEntry,
  PayoutQuote,
  Balances,
} from './types.js';
