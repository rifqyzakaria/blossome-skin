/**
 * Exact integer minor-unit arithmetic for NUMERIC(15,2) currency math.
 * Prevents raw JavaScript IEEE-754 floating-point drift in billing & BHP totals.
 */
const SCALE = 100;

/** Converts a numeric value (e.g. 150000.50) into integer minor units (cents/sen). */
export function toMinor(value: number | string): number {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return Math.round(numeric * SCALE);
}

/** Converts integer minor units back to a 2-decimal precision number. */
export function fromMinor(minor: number): number {
  if (!Number.isFinite(minor)) {
    return 0;
  }
  return Math.round(minor) / SCALE;
}

export function roundMoney(value: number): number {
  return fromMinor(toMinor(value));
}

export function addMoney(a: number, b: number): number {
  return fromMinor(toMinor(a) + toMinor(b));
}

export function subMoney(a: number, b: number): number {
  return fromMinor(toMinor(a) - toMinor(b));
}

/** Multiplies unit price by quantity (up to 2 decimal qty) safely in integer space. */
export function mulMoney(unitPrice: number, qty: number): number {
  const unitMinor = toMinor(unitPrice);
  const qtyScaled = toMinor(qty); // qty * 100
  const productMinor = Math.round((unitMinor * qtyScaled) / SCALE);
  return fromMinor(productMinor);
}

export function sumMoney(values: readonly number[]): number {
  let totalMinor = 0;
  for (const val of values) {
    totalMinor += toMinor(val);
  }
  return fromMinor(totalMinor);
}

export interface TransactionTotalsInput {
  itemLineTotals: readonly number[];
  additionalFeeAmounts: readonly number[];
  discountAmount: number;
  bhpLineCosts: readonly number[];
}

export interface TransactionTotalsResult {
  subtotal: number;
  additionalFeeTotal: number;
  discountAmount: number;
  grandTotal: number;
  bhpCostTotal: number;
}

/** Computes exact transaction totals matching PostgreSQL finalize_transaction_atomic. */
export function calculateTransactionTotals(
  input: TransactionTotalsInput,
): TransactionTotalsResult {
  const subtotalMinor = input.itemLineTotals.reduce(
    (acc, val) => acc + toMinor(val),
    0,
  );
  const feeMinor = input.additionalFeeAmounts.reduce(
    (acc, val) => acc + toMinor(val),
    0,
  );
  const discountMinor = Math.max(0, toMinor(input.discountAmount));
  const grandTotalMinor = Math.max(0, subtotalMinor + feeMinor - discountMinor);
  const bhpMinor = input.bhpLineCosts.reduce(
    (acc, val) => acc + toMinor(val),
    0,
  );

  return {
    subtotal: fromMinor(subtotalMinor),
    additionalFeeTotal: fromMinor(feeMinor),
    discountAmount: fromMinor(discountMinor),
    grandTotal: fromMinor(grandTotalMinor),
    bhpCostTotal: fromMinor(bhpMinor),
  };
}

/** Calculates cash change safely in minor units (never negative). */
export function calculateCashChange(
  cashReceived: number,
  grandTotal: number,
): number {
  const diffMinor = toMinor(cashReceived) - toMinor(grandTotal);
  return diffMinor > 0 ? fromMinor(diffMinor) : 0;
}

const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatIDR(amount: number): string {
  return idrFormatter.format(roundMoney(amount));
}

export function parseCurrencyInput(raw: string): number {
  const normalized = raw.replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return roundMoney(parsed);
}
