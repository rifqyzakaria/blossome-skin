import { z } from 'zod';
import {
  baseEntityFields,
  isoDateSchema,
  refineScheduleWindow,
  timeFlexibleSchema,
  timeHmSchema,
  uuidSchema,
} from './common';

export const SCHEDULE_STATUSES = ['available', 'closed'] as const;
export const APPOINTMENT_STATUSES = [
  'booked',
  'checked_in',
  'in_treatment',
  'awaiting_payment',
  'completed',
  'cancelled',
  'no_show',
] as const;

const DoctorScheduleFields = {
  doctor_id: uuidSchema('Dokter wajib dipilih'),
  practice_date: isoDateSchema,
  start_time: timeFlexibleSchema,
  end_time: timeFlexibleSchema,
  slot_duration_min: z.number().int().min(10).max(180),
  status: z.enum(SCHEDULE_STATUSES).default('available'),
};

export const DoctorScheduleSchema = z
  .object({
    ...baseEntityFields,
    ...DoctorScheduleFields,
  })
  .superRefine(refineScheduleWindow);

export const DoctorScheduleInputSchema = z
  .object({
    ...DoctorScheduleFields,
    start_time: timeHmSchema,
    end_time: timeHmSchema,
  })
  .superRefine(refineScheduleWindow);

export const AppointmentStatusSchema = z.enum(APPOINTMENT_STATUSES);

export const AppointmentSchema = z.object({
  ...baseEntityFields,
  booking_code: z.string().min(5),
  schedule_id: uuidSchema(),
  doctor_id: uuidSchema(),
  nurse_id: uuidSchema().nullable().optional().default(null),
  patient_id: uuidSchema(),
  treatment_id: uuidSchema().nullable(),
  appointment_date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
  status: AppointmentStatusSchema,
  notes: z.string().nullable().default(null),
  started_at: z.string().nullable().optional().default(null),
  treatment_completed_at: z.string().nullable().optional().default(null),
  closed_at: z.string().nullable().optional().default(null),
  created_by: uuidSchema().nullable().optional(),
});

export const CreateBookingInputSchema = z.object({
  schedule_id: uuidSchema('Jadwal praktik wajib dipilih'),
  doctor_id: uuidSchema('Dokter wajib dipilih'),
  patient_id: uuidSchema('Pasien wajib dipilih'),
  treatment_id: uuidSchema().nullable().default(null),
  appointment_date: isoDateSchema,
  start_time: timeFlexibleSchema,
  end_time: timeFlexibleSchema,
  notes: z.string().max(500).nullable().default(null),
});

export const AvailableSlotSchema = z.object({
  schedule_id: uuidSchema(),
  doctor_id: uuidSchema(),
  practice_date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
  slot_duration_min: z.number().int(),
});

export type ScheduleStatus = z.infer<typeof DoctorScheduleSchema>['status'];
export type AppointmentStatus = z.infer<typeof AppointmentStatusSchema>;
export type DoctorSchedule = z.infer<typeof DoctorScheduleSchema>;
export type DoctorScheduleInput = z.infer<typeof DoctorScheduleInputSchema>;
export type Appointment = z.infer<typeof AppointmentSchema>;
export type CreateBookingInput = z.infer<typeof CreateBookingInputSchema>;
export type AvailableSlot = z.infer<typeof AvailableSlotSchema>;
