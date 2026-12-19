'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Play, ReceiptText, XCircle } from 'lucide-react';
import type { AppointmentStatus, NurseDetail, UserRole } from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { cn } from '@/lib/utils/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CollapsibleFilterBar } from '@/components/ui/CollapsibleFilterBar';
import { Field, SelectInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';

interface PatientBookingListProps {
  role: UserRole;
  appointments: AppointmentEnriched[];
  nurses?: NurseDetail[];
  onUpdateStatus: (
    id: string,
    status: AppointmentStatus,
    options?: { nurseId?: string | null },
  ) => Promise<void>;
}

const STATUS_META: Record<
  AppointmentStatus,
  { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' }
> = {
  booked: { label: 'Booking', tone: 'neutral' },
  checked_in: { label: 'Check-In', tone: 'accent' },
  in_treatment: { label: 'Treatment', tone: 'warning' },
  awaiting_payment: { label: 'Siap Bayar', tone: 'accent' },
  completed: { label: 'Closed Bill', tone: 'success' },
  cancelled: { label: 'Dibatalkan', tone: 'danger' },
  no_show: { label: 'No-Show', tone: 'danger' },
};

const WORKFLOW_STEPS: Array<{ key: AppointmentStatus; label: string }> = [
  { key: 'booked', label: 'Booking' },
  { key: 'checked_in', label: 'Check-In' },
  { key: 'in_treatment', label: 'Treatment' },
  { key: 'awaiting_payment', label: 'Siap Bayar' },
  { key: 'completed', label: 'Closed Bill' },
];

export function PatientBookingList({
  role,
  appointments,
  nurses = [],
  onUpdateStatus,
}: PatientBookingListProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | AppointmentStatus>('all');
  const [pending, setPending] = useState<{
    apt: AppointmentEnriched;
    status: AppointmentStatus;
    title: string;
    danger?: boolean;
  } | null>(null);
  const [selectedNurseId, setSelectedNurseId] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const visibleList = appointments.filter((a) =>
    filterStatus === 'all' ? true : a.status === filterStatus,
  );

  const canCheckIn = role === 'admin' || role === 'superuser' || role === 'nurse';
  const canRunTreatment =
    role === 'doctor' || role === 'nurse' || role === 'admin' || role === 'superuser';
  const canBilling = role === 'admin' || role === 'superuser' || role === 'doctor';
  const canCancel = role !== 'marketing';
  const activeNurses = nurses.filter((n) => n.is_active);

  const openConfirm = (
    apt: AppointmentEnriched,
    status: AppointmentStatus,
    title: string,
    danger?: boolean,
  ) => {
    setSelectedNurseId(apt.nurse_id ?? '');
    setPending({ apt, status, title, danger });
  };

  const confirmChange = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const sendNurse =
        pending.status === 'checked_in' || pending.status === 'in_treatment'
          ? { nurseId: selectedNurseId || null }
          : undefined;
      await onUpdateStatus(pending.apt.id, pending.status, sendNurse);
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <CollapsibleFilterBar
        desktopSticky={false}
        label="Filter Status"
        activeCount={filterStatus === 'all' ? 0 : 1}
        summaryText={filterStatus === 'all' ? 'Semua' : STATUS_META[filterStatus].label}
        actions={
          <span className="text-xs text-ink-muted tabular-nums whitespace-nowrap">
            {visibleList.length} jadwal
          </span>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              'all',
              'booked',
              'checked_in',
              'in_treatment',
              'awaiting_payment',
              'completed',
              'cancelled',
            ] as const
          ).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={
                filterStatus === st
                  ? 'px-3 py-1.5 rounded-full text-xs font-medium bg-accent text-accent-ink'
                  : 'px-3 py-1.5 rounded-full text-xs font-medium bg-surface border border-hairline text-ink-secondary hover:text-ink-primary'
              }
            >
              {st === 'all' ? 'Semua' : STATUS_META[st].label}
            </button>
          ))}
        </div>
      </CollapsibleFilterBar>

      {visibleList.length === 0 ? (
        <div className="bg-surface border border-hairline rounded-2xl p-10 text-center text-sm text-ink-muted">
          Belum ada data appointment.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleList.map((apt) => {
            const meta = STATUS_META[apt.status];
            const currentStepIdx = WORKFLOW_STEPS.findIndex((s) => s.key === apt.status);
            const showStepper = currentStepIdx !== -1;

            return (
              <div
                key={apt.id}
                className="bg-surface border border-hairline rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-lg bg-subtle border border-hairline">
                        {apt.booking_code}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-ink-primary">
                        {apt.appointment_date} • {apt.start_time.slice(0, 5)}–
                        {apt.end_time.slice(0, 5)} WIB
                      </span>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                      <p className="font-semibold text-base text-ink-primary">
                        {apt.patient_name}{' '}
                        <span className="text-xs font-normal text-ink-muted">
                          ({apt.patient_mr_number})
                        </span>
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Dokter: <span className="font-medium">{apt.doctor_name}</span>
                      </p>
                      {apt.nurse_name && (
                        <p className="text-xs text-ink-secondary">
                          Perawat: <span className="font-medium">{apt.nurse_name}</span>
                        </p>
                      )}
                      {apt.marketing_name && role !== 'patient' && (
                        <p className="text-xs text-ink-secondary">
                          Referral: <span className="font-medium">{apt.marketing_name}</span>
                        </p>
                      )}
                    </div>

                    <div className="text-xs text-ink-secondary space-y-1">
                      <p>
                        Treatment:{' '}
                        <span className="font-medium text-ink-primary">
                          {apt.treatment_name ?? 'Konsultasi Dokter'}
                        </span>
                        {' • '}Tipe Kulit: {apt.patient_skin_type}
                      </p>
                      {role !== 'patient' && (
                        <p className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>Alergi: {apt.patient_allergies}</span>
                        </p>
                      )}
                      {apt.notes && (
                        <p className="text-ink-muted italic leading-relaxed prose-justify">Catatan: {apt.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canCheckIn && apt.status === 'booked' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          openConfirm(apt, 'checked_in', 'Konfirmasi Check-In Pasien')
                        }
                      >
                        Check-In
                      </Button>
                    )}

                    {canRunTreatment && apt.status === 'checked_in' && (
                      <Button
                        size="sm"
                        onClick={() =>
                          openConfirm(apt, 'in_treatment', 'Mulai Treatment')
                        }
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Mulai Treatment</span>
                      </Button>
                    )}

                    {canRunTreatment && apt.status === 'in_treatment' && (
                      <Button
                        size="sm"
                        onClick={() =>
                          openConfirm(apt, 'awaiting_payment', 'Selesaikan Treatment')
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Selesai Treatment</span>
                      </Button>
                    )}

                    {canBilling && apt.status === 'awaiting_payment' && (
                      <Link href={`/transaction?tab=new&appointmentId=${apt.id}`}>
                        <Button size="sm">
                          <ReceiptText className="h-3.5 w-3.5" />
                          <span>Proses Closed Bill</span>
                        </Button>
                      </Link>
                    )}

                    {canBilling &&
                      (apt.status === 'checked_in' || apt.status === 'in_treatment') && (
                        <Link href={`/transaction?tab=new&appointmentId=${apt.id}`}>
                          <Button size="sm" variant="secondary">
                            <ReceiptText className="h-3.5 w-3.5" />
                            <span>Order / BHP</span>
                          </Button>
                        </Link>
                      )}

                    {apt.status === 'completed' && (
                      <Link href="/transaction?tab=history">
                        <Button size="sm" variant="secondary">
                          <ReceiptText className="h-3.5 w-3.5" />
                          <span>Invoice</span>
                        </Button>
                      </Link>
                    )}

                    {canCancel &&
                      (apt.status === 'booked' || apt.status === 'checked_in') &&
                      (role !== 'patient' || apt.status === 'booked') && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            openConfirm(apt, 'cancelled', 'Batalkan Appointment', true)
                          }
                        >
                          <XCircle className="h-3.5 w-3.5 text-rose-600" />
                          <span className="text-rose-600">Batalkan</span>
                        </Button>
                      )}
                  </div>
                </div>

                {showStepper && (
                  <div className="pt-3 border-t border-hairline grid grid-cols-5 gap-2">
                    {WORKFLOW_STEPS.map((step, idx) => {
                      const done = idx <= currentStepIdx;
                      const isCurrent = idx === currentStepIdx;
                      return (
                        <div key={step.key} className="space-y-1">
                          <div
                            className={cn(
                              'h-1.5 rounded-full transition-colors',
                              done
                                ? apt.status === 'completed'
                                  ? 'bg-emerald-500'
                                  : 'bg-accent'
                                : 'bg-hairline',
                            )}
                          />
                          <p
                            className={cn(
                              'text-[10px] truncate',
                              isCurrent
                                ? 'font-semibold text-ink-primary'
                                : done
                                  ? 'text-ink-secondary'
                                  : 'text-ink-muted',
                            )}
                          >
                            {idx + 1}. {step.label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        title={pending?.title ?? 'Konfirmasi'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>
              Batal
            </Button>
            <Button
              variant={pending?.danger ? 'danger' : 'primary'}
              loading={busy}
              onClick={() => void confirmChange()}
            >
              Konfirmasi
            </Button>
          </>
        }
      >
        {pending && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-subtle/60 border border-hairline p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-ink-muted">Kode Booking</span>
                <span className="font-mono font-semibold">{pending.apt.booking_code}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Pasien</span>
                <span className="font-semibold">{pending.apt.patient_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Status Baru</span>
                <span className="font-semibold">{STATUS_META[pending.status].label}</span>
              </div>
            </div>

            {(pending.status === 'checked_in' || pending.status === 'in_treatment') &&
              activeNurses.length > 0 && (
                <Field label="Perawat Pendamping">
                  <SelectInput
                    value={selectedNurseId}
                    onChange={(e) => setSelectedNurseId(e.target.value)}
                  >
                    <option value="">Belum ditentukan</option>
                    {activeNurses.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.full_name}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
              )}
          </div>
        )}
      </Modal>
    </div>
  );
}
