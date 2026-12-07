import { describe, it, expect } from 'vitest';
import { mileageDeductionCents, quotePayout, computeBalances } from '../fees.js';

describe('mileageDeductionCents', () => {
  it('zero miles → zero', () => {
    expect(mileageDeductionCents(0)).toBe(0);
  });

  it('negative miles → zero', () => {
    expect(mileageDeductionCents(-10)).toBe(0);
  });

  it('10 miles at 67 cents/mile → 670', () => {
    expect(mileageDeductionCents(10)).toBe(670);
  });

  it('rounds half-up', () => {
    expect(mileageDeductionCents(1.5)).toBe(Math.round(1.5 * 67));
  });
});

describe('quotePayout', () => {
  it('instant payout includes fee disclosure', () => {
    const q = quotePayout(10_000, 'INSTANT');
    expect(q.feeCents).toBe(150);
    expect(q.netCents).toBe(9_850);
    expect(q.etaLabel).toContain('30 minutes');
    expect(q.feeDisclosure).toContain('1.5%');
  });

  it('standard payout has zero fee', () => {
    const q = quotePayout(10_000, 'STANDARD');
    expect(q.feeCents).toBe(0);
    expect(q.netCents).toBe(10_000);
    expect(q.etaLabel).toContain('business days');
  });

  it('negative amount is clamped to zero', () => {
    const q = quotePayout(-500, 'INSTANT');
    expect(q.amountCents).toBe(0);
    expect(q.feeCents).toBe(0);
    expect(q.netCents).toBe(0);
  });
});

describe('computeBalances', () => {
  it('empty entries → all zeros', () => {
    const b = computeBalances([]);
    expect(b.availableCents).toBe(0);
    expect(b.pendingCents).toBe(0);
    expect(b.paidLifetimeCents).toBe(0);
    expect(b.instantFeePaidLifetimeCents).toBe(0);
  });

  it('accumulates available, pending, and paid', () => {
    const entries = [
      { amountCents: 5000, status: 'AVAILABLE', kind: 'EARNING' },
      { amountCents: 3000, status: 'PENDING', kind: 'EARNING' },
      { amountCents: 10000, status: 'PAID', kind: 'EARNING' },
    ];
    const b = computeBalances(entries);
    expect(b.availableCents).toBe(5000);
    expect(b.pendingCents).toBe(3000);
    expect(b.paidLifetimeCents).toBe(10000);
  });

  it('instant fees are tracked separately', () => {
    const entries = [
      { amountCents: 10000, status: 'PAID', kind: 'EARNING' },
      { amountCents: -150, status: 'PAID', kind: 'INSTANT_FEE' },
    ];
    const b = computeBalances(entries);
    expect(b.paidLifetimeCents).toBe(10000);
    expect(b.instantFeePaidLifetimeCents).toBe(150);
  });

  it('reversed and failed entries are ignored', () => {
    const entries = [
      { amountCents: 5000, status: 'REVERSED', kind: 'EARNING' },
      { amountCents: 3000, status: 'FAILED', kind: 'EARNING' },
    ];
    const b = computeBalances(entries);
    expect(b.availableCents).toBe(0);
    expect(b.pendingCents).toBe(0);
    expect(b.paidLifetimeCents).toBe(0);
  });
});
