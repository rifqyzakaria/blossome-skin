import { z } from 'zod';
import { uuidSchema } from './common';
import { UserRoleSchema } from './rbac';

export const NOTIFICATION_CATEGORIES = [
  'booking',
  'check_in',
  'treatment_start',
  'ready_billing',
  'closed_bill',
] as const;

export const NotificationCategorySchema = z.enum(NOTIFICATION_CATEGORIES);

export const ClinicNotificationSchema = z.object({
  id: uuidSchema(),
  recipient_role: UserRoleSchema,
  recipient_user_id: uuidSchema().nullable().default(null),
  title: z.string().min(1),
  message: z.string().min(1),
  category: NotificationCategorySchema,
  appointment_id: uuidSchema().nullable().default(null),
  transaction_id: uuidSchema().nullable().default(null),
  action_url: z.string().default('/appointment?tab=list'),
  is_read: z.boolean().default(false),
  created_at: z.string(),
});

export type NotificationCategory = z.infer<typeof NotificationCategorySchema>;
export type ClinicNotification = z.infer<typeof ClinicNotificationSchema>;
