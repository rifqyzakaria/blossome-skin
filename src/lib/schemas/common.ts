import { z } from 'zod';
import { timeToMinutes } from '../utils/date';

export const uuidSchema = (msg?: string) => (msg ? z.string().uuid(msg) : z.string().uuid());
export const nonNegativeNum = (msg: string) => z.number().nonnegative(msg);

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD');
export const timeHmSchema = z.string().regex(/^\d{2}:\d{2}$/, 'Format jam HH:MM');
export const timeFlexibleSchema = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Format jam HH:MM');

export const baseEntityFields = {
  id: z.string().uuid(),
  created_at: z.string(),
};

export const activeEntityFields = {
  ...baseEntityFields,
  is_active: z.boolean().default(true),
};

export const userEntityFields = {
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  is_active: z.boolean().default(true),
  created_at: z.string(),
};

export const strongPasswordSchema = (uppercaseMsg: string, digitMsg: string) =>
  z
    .string()
    .min(8, 'Password baru minimal 8 karakter')
    .regex(/[A-Z]/, uppercaseMsg)
    .regex(/[0-9]/, digitMsg);

export function refinePasswordMatch(
  data: { new_password: string; confirm_password: string },
  ctx: z.RefinementCtx,
) {
  if (data.new_password !== data.confirm_password) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['confirm_password'],
      message: 'Konfirmasi password tidak cocok',
    });
  }
}

export function refineTreatmentSubCategory(
  data: { category: string; sub_category: string | null },
  ctx: z.RefinementCtx,
) {
  if (data.category === 'Injection' && !data.sub_category) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sub_category'],
      message: 'Sub-kategori wajib dipilih untuk kategori Injection',
    });
  }
  if (data.category !== 'Injection' && data.sub_category !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sub_category'],
      message: 'Sub-kategori hanya berlaku untuk kategori Injection',
    });
  }
}

export function refineScheduleWindow(
  val: { start_time: string; end_time: string },
  ctx: z.RefinementCtx,
) {
  if (timeToMinutes(val.end_time) <= timeToMinutes(val.start_time)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['end_time'],
      message: 'Jam selesai harus lebih besar dari jam mulai',
    });
  }
}
