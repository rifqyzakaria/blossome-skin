import { z } from 'zod';
import {
  activeEntityFields,
  nonNegativeNum,
  refineTreatmentSubCategory,
  userEntityFields,
  uuidSchema,
} from './common';

export const TREATMENT_CATEGORIES = [
  'Facial',
  'Microdermabrasi',
  'Peeling',
  'Microneedle',
  'Injection',
  'Celluma',
  'Electro Cauter',
  'Suntik / Infus Vitamin',
] as const;

export const INJECTION_SUB_CATEGORIES = [
  'Keloid',
  'Acne',
  'Botox',
  'PDRN DNA Salmon',
  'PN DNA Salmon',
  'Skin Booster',
] as const;

export const INITIAL_PRODUCT_CATEGORIES = [
  'Oral',
  'Cream',
  'Serum',
  'Facewash',
  'Toner',
  'Product Racikan',
] as const;

export const BHP_UNITS = ['pcs', 'gram', 'ml', 'lembar'] as const;

export const TreatmentCategorySchema = z.enum(TREATMENT_CATEGORIES);
export const InjectionSubCategorySchema = z.enum(INJECTION_SUB_CATEGORIES);
export const BhpUnitSchema = z.enum(BHP_UNITS);

const omitAutoUser = { id: true, user_id: true, created_at: true } as const;
const omitAuto = { id: true, created_at: true } as const;

export const DoctorDetailSchema = z.object({
  ...userEntityFields,
  full_name: z.string().min(2, 'Nama dokter wajib diisi'),
  title: z.string().nullable().optional(),
  str_number: z.string().min(3, 'No. STR wajib diisi'),
  sip_number: z.string().min(3, 'No. SIP wajib diisi'),
  specialization: z.string().min(2, 'Spesialisasi wajib diisi'),
  competencies: z.array(z.string()).default([]),
  phone: z.string().min(8, 'No. telepon tidak valid'),
  email: z.string().email('Email tidak valid'),
});
export const DoctorInputSchema = DoctorDetailSchema.omit(omitAutoUser);

export const AdminDetailSchema = z.object({
  ...userEntityFields,
  full_name: z.string().min(2, 'Nama admin wajib diisi'),
  position: z.string().min(2, 'Jabatan wajib diisi'),
  shift: z.string().min(2, 'Shift kerja wajib diisi'),
  phone: z.string().min(8, 'No. telepon tidak valid'),
  email: z.string().email('Email tidak valid'),
});
export const AdminInputSchema = AdminDetailSchema.omit(omitAutoUser);

export const NurseDetailSchema = z.object({
  ...activeEntityFields,
  user_id: uuidSchema().nullable().default(null),
  full_name: z.string().min(2, 'Nama perawat wajib diisi'),
  str_number: z.string().min(3, 'No. STR wajib diisi'),
  shift: z.string().min(2, 'Shift kerja wajib diisi'),
  phone: z.string().min(8, 'No. telepon tidak valid'),
  email: z.string().email('Email tidak valid').optional().or(z.literal('')),
  address: z.string().default(''),
});
export const NurseInputSchema = NurseDetailSchema.omit({
  ...omitAuto,
  user_id: true,
}).extend({
  user_id: uuidSchema().nullable().optional(),
});

export const MarketingDetailSchema = z.object({
  ...activeEntityFields,
  user_id: uuidSchema().nullable().default(null),
  full_name: z.string().min(2, 'Nama marketing wajib diisi'),
  referral_code: z.string().trim().min(2, 'Kode referral wajib diisi'),
  phone: z.string().min(8, 'No. telepon tidak valid'),
  email: z.string().email('Email tidak valid').optional().or(z.literal('')),
  address: z.string().default(''),
  default_patient_fee: nonNegativeNum('Fee per pasien tidak boleh negatif').default(0),
});
export const MarketingInputSchema = MarketingDetailSchema.omit({
  ...omitAuto,
  user_id: true,
}).extend({
  user_id: uuidSchema().nullable().optional(),
});

export const PatientDetailSchema = z.object({
  ...userEntityFields,
  mr_number: z.string().regex(/^RM-\d{4}-\d{4,}$/, 'Format No. RM harus RM-YYYY-XXXX'),
  full_name: z.string().min(2, 'Nama lengkap pasien wajib diisi'),
  birth_date: z.string().min(4, 'Tanggal lahir wajib diisi'),
  gender: z.enum(['L', 'P']),
  phone: z.string().min(8, 'No. telepon / WA wajib diisi'),
  email: z.string().email('Format email tidak valid').optional().or(z.literal('')),
  address: z.string().min(3, 'Alamat wajib diisi'),
  allergies: z.string().default('Tidak ada'),
  skin_type: z.string().default('Normal'),
  clinical_notes: z.string().default(''),
  referred_by_marketing_id: uuidSchema().nullable().optional().default(null),
});
export const PatientInputSchema = PatientDetailSchema.omit({
  ...omitAutoUser,
  mr_number: true,
}).extend({
  mr_number: z.string().optional(),
});

const TreatmentBaseSchema = z.object({
  ...activeEntityFields,
  code: z.string().min(2, 'Kode treatment wajib diisi'),
  name: z.string().min(2, 'Nama treatment wajib diisi'),
  category: z.string().min(2, 'Kategori treatment wajib diisi'),
  sub_category: z.string().min(1).nullable().default(null),
  duration_minutes: z.number().int().min(5, 'Durasi minimal 5 menit').max(360),
  cost_price: nonNegativeNum('Harga modal tidak boleh negatif').default(0),
  base_price: nonNegativeNum('Harga jual tidak boleh negatif'),
  description: z.string().default(''),
});

export const TreatmentSchema = TreatmentBaseSchema.superRefine(refineTreatmentSubCategory);
export const TreatmentInputSchema = TreatmentBaseSchema.omit(omitAuto).superRefine(
  refineTreatmentSubCategory,
);

export const TreatmentCategoryItemSchema = z.object({
  id: uuidSchema(),
  name: z.string().min(2, 'Nama kategori treatment wajib diisi'),
  description: z.string().default(''),
  sub_categories: z.array(z.string()).default([]),
  is_active: z.boolean().default(true),
});
export const TreatmentCategoryInputSchema = TreatmentCategoryItemSchema.omit({ id: true });

export const ProductCategorySchema = z.object({
  id: uuidSchema(),
  name: z.string().min(2, 'Nama kategori produk wajib diisi'),
  description: z.string().default(''),
  is_active: z.boolean().default(true),
});
export const ProductCategoryInputSchema = ProductCategorySchema.omit({ id: true });

export const ProductSchema = z.object({
  ...activeEntityFields,
  sku: z.string().min(2, 'SKU produk wajib diisi'),
  category_id: uuidSchema('Kategori produk wajib dipilih'),
  name: z.string().min(2, 'Nama produk wajib diisi'),
  unit: z.string().min(1, 'Satuan wajib diisi'),
  cost_price: nonNegativeNum('Harga modal tidak boleh negatif').default(0),
  sell_price: nonNegativeNum('Harga jual tidak boleh negatif'),
  stock_qty: nonNegativeNum('Stok tidak boleh negatif'),
  min_stock: nonNegativeNum('Stok minimum tidak boleh negatif'),
  formula_notes: z.string().default(''),
});
export const ProductInputSchema = ProductSchema.omit(omitAuto);

export const BhpItemSchema = z.object({
  ...activeEntityFields,
  code: z.string().min(2, 'Kode BHP wajib diisi'),
  name: z.string().min(2, 'Nama BHP wajib diisi'),
  unit: BhpUnitSchema,
  unit_cost: nonNegativeNum('Harga modal satuan tidak boleh negatif'),
  sell_price: nonNegativeNum('Harga jual satuan tidak boleh negatif').default(0),
  stock_qty: nonNegativeNum('Stok gudang tidak boleh negatif'),
  min_stock: nonNegativeNum('Stok minimum tidak boleh negatif').default(10),
});
export const BhpInputSchema = BhpItemSchema.omit(omitAuto);

export const STOCK_ITEM_TYPES = ['product', 'bhp'] as const;
export const StockItemTypeSchema = z.enum(STOCK_ITEM_TYPES);

export const STOCK_MOVEMENT_TYPES = ['in', 'out', 'opname'] as const;
export const StockMovementTypeSchema = z.enum(STOCK_MOVEMENT_TYPES);

export const StockMovementSchema = z.object({
  id: uuidSchema(),
  item_type: StockItemTypeSchema,
  item_id: uuidSchema(),
  item_code: z.string().min(1),
  item_name: z.string().min(1),
  unit: z.string().min(1),
  movement_type: StockMovementTypeSchema,
  qty_change: z.number(),
  stock_before: z.number().nonnegative(),
  stock_after: z.number().nonnegative(),
  notes: z.string().default(''),
  actor_id: uuidSchema().nullable().default(null),
  actor_name: z.string().default('Sistem'),
  created_at: z.string(),
});

export const StockAdjustmentInputSchema = z
  .object({
    item_type: StockItemTypeSchema,
    item_id: uuidSchema('Item wajib dipilih'),
    movement_type: StockMovementTypeSchema,
    qty: z.number().nonnegative('Jumlah stok tidak boleh negatif'),
    notes: z.string().trim().max(240, 'Catatan maksimal 240 karakter').default(''),
  })
  .superRefine((data, ctx) => {
    if ((data.movement_type === 'in' || data.movement_type === 'out') && data.qty <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['qty'],
        message: 'Jumlah stok masuk/keluar harus lebih dari 0',
      });
    }
  });

export const AdditionalFeeTypeSchema = z.object({
  id: uuidSchema(),
  name: z.string().min(2, 'Nama biaya tambahan wajib diisi'),
  cost_price: nonNegativeNum('Harga modal tidak boleh negatif').default(0),
  default_amount: nonNegativeNum('Harga jual / nominal default tidak boleh negatif'),
  is_active: z.boolean().default(true),
  created_by: uuidSchema().nullable().optional(),
});
export const AdditionalFeeInputSchema = AdditionalFeeTypeSchema.omit({
  id: true,
  created_by: true,
});

export type TreatmentCategory = z.infer<typeof TreatmentCategorySchema>;
export type InjectionSubCategory = z.infer<typeof InjectionSubCategorySchema>;
export type BhpUnit = z.infer<typeof BhpUnitSchema>;
export type DoctorDetail = z.infer<typeof DoctorDetailSchema>;
export type DoctorInput = z.infer<typeof DoctorInputSchema>;
export type AdminDetail = z.infer<typeof AdminDetailSchema>;
export type AdminInput = z.infer<typeof AdminInputSchema>;
export type NurseDetail = z.infer<typeof NurseDetailSchema>;
export type NurseInput = z.infer<typeof NurseInputSchema>;
export type MarketingDetail = z.infer<typeof MarketingDetailSchema>;
export type MarketingInput = z.infer<typeof MarketingInputSchema>;
export type PatientDetail = z.infer<typeof PatientDetailSchema>;
export type PatientInput = z.input<typeof PatientInputSchema>;
export type Treatment = z.infer<typeof TreatmentSchema>;
export type TreatmentInput = z.input<typeof TreatmentInputSchema>;
export type TreatmentCategoryItem = z.infer<typeof TreatmentCategoryItemSchema>;
export type TreatmentCategoryInput = z.input<typeof TreatmentCategoryInputSchema>;
export type ProductCategory = z.infer<typeof ProductCategorySchema>;
export type ProductCategoryInput = z.input<typeof ProductCategoryInputSchema>;
export type Product = z.infer<typeof ProductSchema>;
export type ProductInput = z.input<typeof ProductInputSchema>;
export type BhpItem = z.infer<typeof BhpItemSchema>;
export type BhpInput = z.input<typeof BhpInputSchema>;
export type StockItemType = z.infer<typeof StockItemTypeSchema>;
export type StockMovementType = z.infer<typeof StockMovementTypeSchema>;
export type StockMovement = z.infer<typeof StockMovementSchema>;
export type StockAdjustmentInput = z.input<typeof StockAdjustmentInputSchema>;
export type AdditionalFeeType = z.infer<typeof AdditionalFeeTypeSchema>;
export type AdditionalFeeInput = z.input<typeof AdditionalFeeInputSchema>;
