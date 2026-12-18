import { z } from 'zod';
import { activeEntityFields, nonNegativeNum, uuidSchema } from './common';

export const STAFF_FEE_ROLES = ['doctor', 'nurse', 'admin', 'marketing'] as const;
export const StaffFeeRoleSchema = z.enum(STAFF_FEE_ROLES);

export const SALARY_SCHEMES = [
  'monthly_net',
  'commission_only',
  'hybrid',
  'per_patient_referral',
] as const;
export const SalarySchemeSchema = z.enum(SALARY_SCHEMES);

export const COMMISSION_BASES = ['revenue', 'gross_profit'] as const;
export const CommissionBasisSchema = z.enum(COMMISSION_BASES);

export const COMMISSION_SCOPES = ['assigned_only', 'all_clinic_sales'] as const;
export const CommissionScopeSchema = z.enum(COMMISSION_SCOPES);

export const PAYOUT_STATUSES = ['draft', 'paid'] as const;
export const PayoutStatusSchema = z.enum(PAYOUT_STATUSES);

export const StaffFeeRuleSchema = z.object({
  ...activeEntityFields,
  staff_id: uuidSchema('Karyawan wajib dipilih'),
  staff_role: StaffFeeRoleSchema,
  staff_name: z.string().min(2, 'Nama karyawan wajib diisi'),
  salary_scheme: SalarySchemeSchema.default('hybrid'),
  base_monthly_salary: nonNegativeNum('Gaji bulanan net tidak boleh negatif').default(0),
  allowance_amount: nonNegativeNum('Tunjangan tidak boleh negatif').default(0),
  treatment_commission_pct: z
    .number()
    .min(0, 'Persentase treatment minimal 0%')
    .max(100, 'Persentase treatment maksimal 100%')
    .default(0),
  product_commission_pct: z
    .number()
    .min(0, 'Persentase produk/obat minimal 0%')
    .max(100, 'Persentase produk/obat maksimal 100%')
    .default(0),
  patient_referral_fee: nonNegativeNum('Fee per pasien tidak boleh negatif').default(0),
  commission_basis: CommissionBasisSchema.default('revenue'),
  commission_scope: CommissionScopeSchema.default('assigned_only'),
  apply_ppn: z.boolean().default(false),
  ppn_pct: z
    .number()
    .min(0, 'Tarif PPN minimal 0%')
    .max(100, 'Tarif PPN maksimal 100%')
    .default(0),
  apply_pph: z.boolean().default(false),
  pph_pct: z
    .number()
    .min(0, 'Tarif PPh minimal 0%')
    .max(100, 'Tarif PPh maksimal 100%')
    .default(0),
  notes: z.string().default(''),
  updated_at: z.string(),
});

export const StaffFeeRuleInputSchema = StaffFeeRuleSchema.omit({
  id: true,
  created_at: true,
  updated_at: true,
});

export const StaffFeePayoutSchema = z.object({
  id: uuidSchema(),
  slip_number: z.string().min(4),
  staff_id: uuidSchema(),
  staff_role: StaffFeeRoleSchema,
  staff_name: z.string().min(2),
  period_start: z.string().min(8),
  period_end: z.string().min(8),
  salary_scheme: SalarySchemeSchema,
  base_salary_paid: nonNegativeNum('Gaji pokok tidak boleh negatif').default(0),
  allowance_paid: nonNegativeNum('Tunjangan tidak boleh negatif').default(0),
  treatment_sales_base: nonNegativeNum('Basis treatment tidak boleh negatif').default(0),
  treatment_commission_pct: z.number().min(0).max(100).default(0),
  treatment_commission_amount: nonNegativeNum('Komisi treatment tidak boleh negatif').default(0),
  product_sales_base: nonNegativeNum('Basis produk tidak boleh negatif').default(0),
  product_commission_pct: z.number().min(0).max(100).default(0),
  product_commission_amount: nonNegativeNum('Komisi produk tidak boleh negatif').default(0),
  referral_patient_count: z.number().int().nonnegative().default(0),
  patient_referral_fee: nonNegativeNum('Tarif fee pasien tidak boleh negatif').default(0),
  referral_fee_amount: nonNegativeNum('Total fee referral tidak boleh negatif').default(0),
  gross_payout: nonNegativeNum('Total bruto tidak boleh negatif').default(0),
  ppn_pct: z.number().min(0).max(100).default(0),
  ppn_amount: nonNegativeNum('PPN tidak boleh negatif').default(0),
  pph_pct: z.number().min(0).max(100).default(0),
  pph_amount: nonNegativeNum('PPh tidak boleh negatif').default(0),
  total_payout: nonNegativeNum('Total fee tidak boleh negatif'),
  status: PayoutStatusSchema.default('draft'),
  paid_at: z.string().nullable().default(null),
  notes: z.string().default(''),
  created_by: uuidSchema().nullable().default(null),
  created_at: z.string(),
});

export const StaffFeePayoutInputSchema = StaffFeePayoutSchema.omit({
  id: true,
  slip_number: true,
  created_at: true,
  created_by: true,
}).extend({
  slip_number: z.string().optional(),
});

export type StaffFeeRole = z.infer<typeof StaffFeeRoleSchema>;
export type SalaryScheme = z.infer<typeof SalarySchemeSchema>;
export type CommissionBasis = z.infer<typeof CommissionBasisSchema>;
export type CommissionScope = z.infer<typeof CommissionScopeSchema>;
export type PayoutStatus = z.infer<typeof PayoutStatusSchema>;
export type StaffFeeRule = z.infer<typeof StaffFeeRuleSchema>;
export type StaffFeeRuleInput = z.input<typeof StaffFeeRuleInputSchema>;
export type StaffFeePayout = z.infer<typeof StaffFeePayoutSchema>;
export type StaffFeePayoutInput = z.input<typeof StaffFeePayoutInputSchema>;
