export enum EvidenceTier {
  REPORTED = 1,
  COUNTERPARTY_CONFIRMED = 2,
  FIELD_CAPTURED = 3,
  PAYMENT_VERIFIED = 4,
  VERIFIED_BY_AUCTUM = 5,
}

export const EvidenceTierMeta: Record<EvidenceTier, { label: string; meaning: string }> = {
  [EvidenceTier.REPORTED]: { label: 'Reported', meaning: 'At least one record exists.' },
  [EvidenceTier.COUNTERPARTY_CONFIRMED]: { label: 'Counterparty confirmed', meaning: 'An independent second actor has attested.' },
  [EvidenceTier.FIELD_CAPTURED]: { label: 'Field captured', meaning: 'A capture record met the market\'s capture standard.' },
  [EvidenceTier.PAYMENT_VERIFIED]: { label: 'Payment verified', meaning: 'A settled payment record exists against the subject.' },
  [EvidenceTier.VERIFIED_BY_AUCTUM]: { label: 'Verified by AUCTUM', meaning: 'Every required badge verifies and the seal preconditions hold.' },
};

export enum BadgeKey {
  STORM_ATTRIBUTION = 'STORM_ATTRIBUTION',
  FIELD_CAPTURED = 'FIELD_CAPTURED',
  MEASURED = 'MEASURED',
  SCOPE_AGREED = 'SCOPE_AGREED',
  CONSENT_ON_FILE = 'CONSENT_ON_FILE',
  SETTLED = 'SETTLED',
}

export enum BadgeState {
  MISSING = 'MISSING',
  IN_REVIEW = 'IN_REVIEW',
  VERIFIED = 'VERIFIED',
  FLAGGED = 'FLAGGED',
  WAIVED = 'WAIVED',
}

export const BadgeStateBlocks: Record<BadgeState, boolean> = {
  [BadgeState.MISSING]: true,
  [BadgeState.IN_REVIEW]: true,
  [BadgeState.VERIFIED]: false,
  [BadgeState.FLAGGED]: true,
  [BadgeState.WAIVED]: false,
};

export enum RecordKind {
  CAPTURE = 'CAPTURE',
  ATTEST = 'ATTEST',
  CUSTODY = 'CUSTODY',
  INSPECTION = 'INSPECTION',
  PAYMENT = 'PAYMENT',
  CORRECTION = 'CORRECTION',
}

export enum SealState {
  PENDING = 'PENDING',
  EARNED = 'EARNED',
  FLAGGED = 'FLAGGED',
  WITHDRAWN = 'WITHDRAWN',
}

export enum StepResult {
  PASS = 'PASS',
  FAIL = 'FAIL',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
  PENDING = 'PENDING',
}

export enum ConsentMethod {
  IN_APP_SIGNATURE = 'IN_APP_SIGNATURE',
  VERBAL_RECORDED = 'VERBAL_RECORDED',
  PRE_AUTHORIZED = 'PRE_AUTHORIZED',
}

export enum RedactionState {
  NONE = 'NONE',
  REQUIRED = 'REQUIRED',
  APPLIED = 'APPLIED',
  NOT_NEEDED = 'NOT_NEEDED',
}

export enum JobType {
  ROOF_HAIL = 'ROOF_HAIL',
  RPZ_TEST = 'RPZ_TEST',
  PROPERTY_WALK = 'PROPERTY_WALK',
  METER_CLUSTER = 'METER_CLUSTER',
  PROGRESS_PROOF = 'PROGRESS_PROOF',
  CLAIM_SWEEP = 'CLAIM_SWEEP',
}

export const BadgeRequirements: Record<JobType, Set<BadgeKey>> = {
  [JobType.ROOF_HAIL]: new Set([BadgeKey.STORM_ATTRIBUTION, BadgeKey.FIELD_CAPTURED, BadgeKey.MEASURED, BadgeKey.SCOPE_AGREED, BadgeKey.CONSENT_ON_FILE]),
  [JobType.RPZ_TEST]: new Set([BadgeKey.FIELD_CAPTURED, BadgeKey.MEASURED, BadgeKey.CONSENT_ON_FILE]),
  [JobType.PROPERTY_WALK]: new Set([BadgeKey.FIELD_CAPTURED, BadgeKey.SCOPE_AGREED, BadgeKey.CONSENT_ON_FILE]),
  [JobType.METER_CLUSTER]: new Set([BadgeKey.FIELD_CAPTURED, BadgeKey.CONSENT_ON_FILE]),
  [JobType.PROGRESS_PROOF]: new Set([BadgeKey.FIELD_CAPTURED, BadgeKey.MEASURED, BadgeKey.SCOPE_AGREED]),
  [JobType.CLAIM_SWEEP]: new Set([BadgeKey.FIELD_CAPTURED, BadgeKey.MEASURED, BadgeKey.SCOPE_AGREED, BadgeKey.CONSENT_ON_FILE]),
};

export interface ChainRecord {
  seq: number;
  kind: RecordKind;
  at: string;
  actorId: string;
  summary: string;
  payload: Record<string, string>;
  prevHash: string;
  hash: string;
}

export interface Badge {
  key: BadgeKey;
  state: BadgeState;
  required: boolean;
  rationale: string;
  evidenceRefs: string[];
}

export interface GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  blocking: boolean;
}

export interface Consent {
  name: string;
  role: string;
  scopeText: string;
  method: ConsentMethod;
  capturedAtEpochMs: number;
  signatureHash: string | null;
  verifiedByOperatorId: string;
}

export interface MediaRef {
  id: string;
  kind: string;
  sha256: string;
  bytes: number;
  capturedAtEpochMs: number;
  width: number;
  height: number;
  redaction: RedactionState;
  source: string;
}

export interface ChecklistResult {
  key: string;
  result: StepResult;
}

export interface Measurement {
  referenceMeters: number;
  pixelSpan: number;
  meters: number;
}

export interface EvidencePacket {
  id: string;
  jobId: string;
  jobType: JobType;
  operatorId: string;
  title: string;
  consent: Consent | null;
  badges: Badge[];
  tier: EvidenceTier;
  seal: SealState;
  records: ChainRecord[];
  media: MediaRef[];
  checklist: ChecklistResult[];
  gates: GateCheck[];
  measurements: Measurement[];
  asOfEpochMs: number;
}

export interface SealEvaluation {
  state: SealState;
  tier: EvidenceTier;
  asOfEpochMs: number;
  gates: GateCheck[];
  reasons: string[];
  packetHash: string | null;
}

export enum LedgerKind {
  EARNING = 'EARNING',
  BONUS = 'BONUS',
  TIP = 'TIP',
  INSTANT_FEE = 'INSTANT_FEE',
  ADJUSTMENT = 'ADJUSTMENT',
  REVERSAL = 'REVERSAL',
}

export enum LedgerStatus {
  PENDING = 'PENDING',
  AVAILABLE = 'AVAILABLE',
  PAID = 'PAID',
  REVERSED = 'REVERSED',
  FAILED = 'FAILED',
}

export enum PayoutMode {
  INSTANT = 'INSTANT',
  STANDARD = 'STANDARD',
}

export interface LedgerEntry {
  id: string;
  jobId: string | null;
  packetId: string | null;
  kind: LedgerKind;
  amountCents: number;
  status: LedgerStatus;
  atEpochMs: number;
  description: string;
}

export interface PayoutQuote {
  amountCents: number;
  feeCents: number;
  netCents: number;
  mode: PayoutMode;
  etaLabel: string;
  feeDisclosure: string;
}

export interface Balances {
  availableCents: number;
  pendingCents: number;
  paidLifetimeCents: number;
  instantFeePaidLifetimeCents: number;
}
