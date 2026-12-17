import { describe, expect, it } from 'vitest';
import {
  addMoney,
  calculateCashChange,
  calculateTransactionTotals,
  formatIDR,
  mulMoney,
  subMoney,
} from '../utils/currency';

describe('precision currency math (NUMERIC 15,2)', () => {
  it('avoids JS IEEE-754 floating-point drift on decimal additions & multiplications', () => {
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(subMoney(100000.1, 0.05)).toBe(100000.05);
    expect(mulMoney(18500.55, 3)).toBe(55501.65);
    expect(mulMoney(450, 2)).toBe(900);
  });

  it('computes subtotal, additional fees, discount, grand total, and BHP cost accurately', () => {
    const res = calculateTransactionTotals({
      itemLineTotals: [450000, 325000],
      additionalFeeAmounts: [50000],
      discountAmount: 25000,
      bhpLineCosts: [900, 9000, 18500],
    });
    expect(res.subtotal).toBe(775000);
    expect(res.additionalFeeTotal).toBe(50000);
    expect(res.discountAmount).toBe(25000);
    expect(res.grandTotal).toBe(800000);
    expect(res.bhpCostTotal).toBe(28400);
  });

  it('clamps grand total at zero if discount exceeds subtotal + fees', () => {
    const res = calculateTransactionTotals({
      itemLineTotals: [100000],
      additionalFeeAmounts: [],
      discountAmount: 150000,
      bhpLineCosts: [],
    });
    expect(res.grandTotal).toBe(0);
  });

  it('computes cash change safely and formats IDR', () => {
    expect(calculateCashChange(500000, 425000)).toBe(75000);
    expect(calculateCashChange(400000, 425000)).toBe(0);
    expect(formatIDR(1250000)).toContain('1.250.000');
  });
});
