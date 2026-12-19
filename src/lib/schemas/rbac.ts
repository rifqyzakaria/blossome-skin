import { z } from 'zod';
import { activeEntityFields, strongPasswordSchema, uuidSchema } from './common';

export const USER_ROLES = [
  'superuser',
  'admin',
  'doctor',
  'nurse',
  'marketing',
  'patient',
] as const;
export const UserRoleSchema = z.enum(USER_ROLES);

export const MODULE_KEYS = [
  'dashboard',
  'appointment',
  'transaction',
  'staff_fees',
  'reports',
  'doctors',
  'admins',
  'nurses',
  'marketers',
  'patients',
  'treatments',
  'products',
  'bhp',
  'additional_fees',
  'pricing_cost',
  'users',
  'settings',
  'rbac',
] as const;
export const ModuleKeySchema = z.enum(MODULE_KEYS);

export const MENU_KEYS = [
  'dashboard',
  'appointment',
  'transaction',
  'staff_fees',
  'reports',
  'master',
  'users',
  'settings',
] as const;
export const MenuKeySchema = z.enum(MENU_KEYS);

export const THEME_MODES = ['light', 'dark'] as const;
export const THEME_ACCENTS = [
  'champagne',
  'sage',
  'rosewood',
  'ocean',
  'terracotta',
  'slate',
  'plum',
  'custom',
] as const;
export const SURFACE_TONES = ['warm', 'pure', 'cool'] as const;

export const ThemeConfigSchema = z.object({
  mode: z.enum(THEME_MODES).default('light'),
  accent: z.enum(THEME_ACCENTS).default('champagne'),
  custom_accent: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Format warna hex harus #RRGGBB')
    .nullable()
    .optional(),
  surface: z.enum(SURFACE_TONES).optional(),
});

export const MenuOrderSchema = z.array(MenuKeySchema).min(1);

export const UserProfileSchema = z.object({
  ...activeEntityFields,
  auth_user_id: uuidSchema(),
  full_name: z.string().min(2, 'Nama lengkap minimal 2 karakter'),
  username: z.string().trim().default(''),
  email: z.string().email('Format email tidak valid'),
  phone: z.string().trim().default(''),
  address: z.string().default(''),
  role: UserRoleSchema,
  is_hidden: z.boolean().default(false),
  theme_config: ThemeConfigSchema.default({ mode: 'light', accent: 'champagne' }),
  menu_order: MenuOrderSchema.default([
    'dashboard',
    'appointment',
    'transaction',
    'staff_fees',
    'reports',
    'master',
    'users',
    'settings',
  ]),
  updated_at: z.string(),
});

export const RbacPermissionSchema = z.object({
  id: uuidSchema(),
  role: UserRoleSchema,
  module_key: ModuleKeySchema,
  can_create: z.boolean(),
  can_read: z.boolean(),
  can_update: z.boolean(),
  can_delete: z.boolean(),
});

export const AccountInputSchema = z
  .object({
    full_name: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter'),
    username: z
      .string()
      .trim()
      .min(3, 'Username minimal 3 karakter')
      .max(40, 'Username maksimal 40 karakter')
      .regex(/^[a-zA-Z0-9._-]+$/, 'Username hanya boleh huruf, angka, titik, _ atau -')
      .optional()
      .or(z.literal('')),
    email: z.string().email('Format email tidak valid'),
    phone: z
      .string()
      .trim()
      .min(8, 'No. HP minimal 8 digit')
      .optional()
      .or(z.literal('')),
    address: z.string().trim().min(5, 'Alamat lengkap wajib diisi (minimal 5 karakter)'),
    role: UserRoleSchema,
    is_active: z.boolean().default(true),
    password: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.password && data.password.length > 0) {
      const check = strongPasswordSchema(
        'Password harus mengandung minimal 1 huruf besar',
        'Password harus mengandung minimal 1 angka',
      ).safeParse(data.password);
      if (!check.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message: check.error.issues[0]?.message ?? 'Password tidak valid',
        });
      }
    }
  });

export type UserRole = z.infer<typeof UserRoleSchema>;
export type ModuleKey = z.infer<typeof ModuleKeySchema>;
export type MenuKey = z.infer<typeof MenuKeySchema>;
export type ThemeMode = z.infer<typeof ThemeConfigSchema>['mode'];
export type ThemeAccent = z.infer<typeof ThemeConfigSchema>['accent'];
export type SurfaceTone = (typeof SURFACE_TONES)[number];
export type ThemeConfig = z.infer<typeof ThemeConfigSchema>;
export type UserProfile = z.infer<typeof UserProfileSchema>;
export type RbacPermission = z.infer<typeof RbacPermissionSchema>;
export type AccountInput = z.infer<typeof AccountInputSchema>;
