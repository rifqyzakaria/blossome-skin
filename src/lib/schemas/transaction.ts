import { z } from 'zod';
import { calculateTransactionTotals, mulMoney } from '../utils/currency';
import { baseEntityFields, nonNegativeNum, uuidSchema } from './common';

export const PAYMENT_METHODS = ['cash', 'transfer', 'qris'] as const;
export const PAYMENT_STATUSES = ['pending', 'paid', 'cancelled'] as const;
export const ITEM_TYPES = ['treatment', 'product'] as const;
export const PERFORMER_ROLES = ['doctor', 'nurse', 'admin'] as const;

export const PaymentMethodSchema = z.enum(PAYMENT_METHODS);
export const PaymentStatusSchema = z.enum(PAYMENT_STATUSES);
export const ItemTypeSchema = z.enum(ITEM_TYPES);
export const PerformerRoleSchema = z.enum(PERFORMER_ROLES);

const itemPerformerFields = {
  performer_role: PerformerRoleSchema.nullable().optional().default(null),
  performer_id: uuidSchema('ID penangan tidak valid').nullable().optional().default(null),
  performer_name: z.string().trim().max(160).nullable().optional().default(null),
};

export const TransactionItemInputSchema = z.object({
  item_type: ItemTypeSchema,
  reference_id: uuidSchema('Item wajib dipilih'),
  item_name: z.string().min(1),
  qty: z.number().positive('Kuantitas harus > 0'),
  unit_price: z.number().nonnegative(),
  unit_cost: z.number().nonnegative().default(0),
  ...itemPerformerFields,
});

export const TransactionBhpInputSchema = z.object({
  bhp_id: uuidSchema('BHP wajib dipilih'),
  bhp_name: z.string().min(1),
  unit: z.string().min(1),
  qty_used: z.number().positive('Pemakaian BHP harus > 0'),
  unit_cost: z.number().nonnegative(),
});

export const TransactionFeeInputSchema = z.object({
  fee_type_id: uuidSchema().nullable(),
  fee_name: z.string().min(1, 'Nama biaya wajib diisi'),
  amount: nonNegativeNum('Biaya tambahan tidak boleh negatif'),
});

export const FinalizeTransactionInputSchema = z
  .object({
    appointment_id: uuidSchema().nullable().default(null),
    patient_id: uuidSchema('Pasien wajib dipilih'),
    doctor_id: uuidSchema().nullable().default(null),
    nurse_id: uuidSchema().nullable().default(null),
    handled_by_admin_id: uuidSchema().nullable().default(null),
    marketing_id: uuidSchema().nullable().optional().default(null),
    items: z
      .array(TransactionItemInputSchema)
      .min(1, 'Minimal satu item treatment atau produk wajib ditambahkan'),
    bhp_usages: z.array(TransactionBhpInputSchema).default([]),
    additional_fees: z.array(TransactionFeeInputSchema).default([]),
    discount_amount: nonNegativeNum('Diskon tidak boleh negatif').default(0),
    payment_method: PaymentMethodSchema,
    cash_received: z.number().nonnegative().default(0),
    payment_reference: z.string().trim().nullable().default(null),
  })
  .superRefine((data, ctx) => {
    const totals = calculateTransactionTotals({
      itemLineTotals: data.items.map((item) => mulMoney(item.unit_price, item.qty)),
      additionalFeeAmounts: data.additional_fees.map((fee) => fee.amount),
      discountAmount: data.discount_amount,
      bhpLineCosts: data.bhp_usages.map((bhp) => mulMoney(bhp.unit_cost, bhp.qty_used)),
    });

    if (data.payment_method === 'cash' && data.cash_received < totals.grandTotal) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['cash_received'],
        message: 'Nominal uang tunai kurang dari Grand Total tagihan',
      });
    }

    if (
      (data.payment_method === 'transfer' || data.payment_method === 'qris') &&
      (!data.payment_reference || data.payment_reference.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['payment_reference'],
        message: 'Nomor referensi / approval wajib diisi untuk pembayaran Transfer atau QRIS',
      });
    }
  });

const snapshotLink = {
  id: uuidSchema(),
  transaction_id: uuidSchema(),
};

export const TransactionItemSnapshotSchema = z.object({
  ...snapshotLink,
  item_type: ItemTypeSchema,
  reference_id: uuidSchema(),
  item_name_snapshot: z.string(),
  qty: z.number(),
  unit_price_snapshot: z.number(),
  unit_cost_snapshot: z.number().default(0),
  line_total: z.number(),
  line_cost_total: z.number().default(0),
  ...itemPerformerFields,
});

export const TransactionBhpSnapshotSchema = z.object({
  ...snapshotLink,
  bhp_id: uuidSchema(),
  bhp_name_snapshot: z.string(),
  qty_used: z.number(),
  unit_cost_snapshot: z.number(),
  total_bhp_cost: z.number(),
});

export const TransactionFeeSnapshotSchema = z.object({
  ...snapshotLink,
  fee_type_id: uuidSchema().nullable(),
  fee_name_snapshot: z.string(),
  unit_cost_snapshot: z.number().default(0),
  amount: z.number(),
});

export const TransactionRecordSchema = z.object({
  ...baseEntityFields,
  invoice_number: z.string().regex(/^INV\/BC\/\d{8}\/\d{4,}$/),
  appointment_id: uuidSchema().nullable(),
  patient_id: uuidSchema(),
  doctor_id: uuidSchema().nullable(),
  nurse_id: uuidSchema().nullable().default(null),
  handled_by_admin_id: uuidSchema().nullable().default(null),
  marketing_id: uuidSchema().nullable().optional().default(null),
  transaction_datetime: z.string(),
  subtotal: z.number(),
  discount_amount: z.number(),
  additional_fee_total: z.number(),
  grand_total: z.number(),
  item_cost_total: z.number().default(0),
  bhp_cost_total: z.number(),
  payment_method: PaymentMethodSchema,
  payment_status: PaymentStatusSchema,
  cash_received: z.number(),
  change_amount: z.number(),
  payment_reference: z.string().nullable(),
  created_by: uuidSchema().nullable(),
  items: z.array(TransactionItemSnapshotSchema).default([]),
  bhp_usages: z.array(TransactionBhpSnapshotSchema).default([]),
  additional_fees: z.array(TransactionFeeSnapshotSchema).default([]),
});

export const CashflowLedgerSchema = z.object({
  id: uuidSchema(),
  transaction_id: uuidSchema().nullable(),
  entry_datetime: z.string(),
  flow_type: z.enum(['inflow', 'outflow_bhp', 'outflow_staff_fee']),
  payment_method: PaymentMethodSchema.nullable(),
  amount: z.number(),
  description: z.string().nullable(),
});

export const AuditLogSchema = z.object({
  id: uuidSchema(),
  table_name: z.string(),
  record_id: uuidSchema(),
  action: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  old_values: z.record(z.unknown()).nullable(),
  new_values: z.record(z.unknown()).nullable(),
  performed_by: uuidSchema().nullable(),
  performed_at: z.string(),
});

export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;
export type PerformerRole = z.infer<typeof PerformerRoleSchema>;
export type TransactionItemInput = z.input<typeof TransactionItemInputSchema>;
export type TransactionBhpInput = z.input<typeof TransactionBhpInputSchema>;
export type TransactionFeeInput = z.input<typeof TransactionFeeInputSchema>;
export type FinalizeTransactionInput = z.input<typeof FinalizeTransactionInputSchema>;
export type TransactionItemSnapshot = z.infer<typeof TransactionItemSnapshotSchema>;
export type TransactionBhpSnapshot = z.infer<typeof TransactionBhpSnapshotSchema>;
export type TransactionFeeSnapshot = z.infer<typeof TransactionFeeSnapshotSchema>;
export type TransactionRecord = z.infer<typeof TransactionRecordSchema>;
export type CashflowLedgerEntry = z.infer<typeof CashflowLedgerSchema>;
export type AuditLogEntry = z.infer<typeof AuditLogSchema>;
