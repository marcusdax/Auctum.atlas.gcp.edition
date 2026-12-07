/**
 * Canonical fee schedule — single source of truth for the AUCTUM platform.
 *
 * Platform fee: 15% (requester-paid, never deducted from worker payout)
 * Instant payout: 1.5% (worker-paid, min $0.50, max $5.00)
 * Triage fee: 2.5%
 *
 * Basis points avoid floating-point disagreements across devices.
 * This matches fieldwright/core/model Engines.kt FeeEngine.
 */

export const FeeSchedule = {
  PLATFORM_FEE_BP: 1_500,
  INSTANT_PAYOUT_FEE_BP: 150,
  INSTANT_PAYOUT_MIN_FEE_CENTS: 50,
  INSTANT_PAYOUT_MAX_FEE_CENTS: 500,
  TRIAGE_FEE_BP: 250,
  MILEAGE_RATE_CENTS_PER_MILE: 67,
} as const;

export function applyBasisPoints(amountCents: number, bp: number): number {
  return Math.floor((amountCents * bp + 5_000) / 10_000);
}

export function platformFeeCents(bountyCents: number): number {
  if (bountyCents <= 0) return 0;
  return applyBasisPoints(bountyCents, FeeSchedule.PLATFORM_FEE_BP);
}

export function instantPayoutFeeCents(amountCents: number): number {
  if (amountCents <= 0) return 0;
  const raw = applyBasisPoints(amountCents, FeeSchedule.INSTANT_PAYOUT_FEE_BP);
  return Math.min(
    amountCents,
    Math.max(FeeSchedule.INSTANT_PAYOUT_MIN_FEE_CENTS, Math.min(FeeSchedule.INSTANT_PAYOUT_MAX_FEE_CENTS, raw)),
  );
}

export function mileageDeductionCents(miles: number): number {
  if (miles <= 0) return 0;
  return Math.round(miles * FeeSchedule.MILEAGE_RATE_CENTS_PER_MILE);
}

export function quotePayout(
  amountCents: number,
  mode: 'INSTANT' | 'STANDARD',
): { amountCents: number; feeCents: number; netCents: number; mode: string; etaLabel: string; feeDisclosure: string } {
  const amount = Math.max(0, amountCents);
  const fee = mode === 'INSTANT' ? instantPayoutFeeCents(amount) : 0;
  const net = amount - fee;
  const eta = mode === 'INSTANT' ? 'Usually under 30 minutes' : '1–2 business days';
  const formatCents = (c: number) => {
    const abs = Math.abs(c);
    const dollars = Math.floor(abs / 100);
    const frac = abs % 100;
    return `$${dollars}.${frac.toString().padStart(2, '0')}`;
  };
  const disclosure = mode === 'INSTANT'
    ? `Instant payout fee 1.5% (min ${formatCents(FeeSchedule.INSTANT_PAYOUT_MIN_FEE_CENTS)}, max ${formatCents(FeeSchedule.INSTANT_PAYOUT_MAX_FEE_CENTS)}): ${formatCents(fee)}. You receive ${formatCents(net)} now.`
    : `Standard ACH is free. ${formatCents(net)} arrives in 1–2 business days.`;
  return { amountCents: amount, feeCents: fee, netCents: net, mode, etaLabel: eta, feeDisclosure: disclosure };
}

export function computeBalances(
  entries: Array<{ amountCents: number; status: string; kind: string }>,
): { availableCents: number; pendingCents: number; paidLifetimeCents: number; instantFeePaidLifetimeCents: number } {
  let available = 0;
  let pending = 0;
  let paidGross = 0;
  let instantFeesPaid = 0;
  for (const entry of entries) {
    switch (entry.status) {
      case 'AVAILABLE':
        available += entry.amountCents;
        break;
      case 'PENDING':
        pending += entry.amountCents;
        break;
      case 'PAID':
        if (entry.kind === 'INSTANT_FEE') {
          instantFeesPaid += -entry.amountCents;
        } else {
          paidGross += entry.amountCents;
        }
        break;
    }
  }
  return {
    availableCents: available,
    pendingCents: pending,
    paidLifetimeCents: paidGross,
    instantFeePaidLifetimeCents: Math.max(0, instantFeesPaid),
  };
}
