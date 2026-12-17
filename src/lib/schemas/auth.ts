import { z } from 'zod';
import { refinePasswordMatch, strongPasswordSchema, uuidSchema } from './common';

export const LoginSchema = z.object({
  email: z.string().email('Masukkan alamat email yang valid'),
  password: z.string().min(6, 'Password minimal 6 karakter'),
});

export const ChangePasswordSchema = z
  .object({
    current_password: z.string().min(6, 'Password saat ini wajib diisi'),
    new_password: strongPasswordSchema(
      'Password baru harus mengandung minimal 1 huruf besar',
      'Password baru harus mengandung minimal 1 angka',
    ),
    confirm_password: z.string().min(8),
  })
  .superRefine(refinePasswordMatch);

export const SuperuserResetPasswordSchema = z
  .object({
    target_user_id: uuidSchema('Akun target wajib dipilih'),
    new_password: strongPasswordSchema('Harus mengandung huruf besar', 'Harus mengandung angka'),
    confirm_password: z.string().min(8),
  })
  .superRefine(refinePasswordMatch);

export type LoginInput = z.infer<typeof LoginSchema>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;
export type SuperuserResetPasswordInput = z.infer<typeof SuperuserResetPasswordSchema>;
