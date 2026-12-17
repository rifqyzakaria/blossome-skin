'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Play, ReceiptText, XCircle } from 'lucide-react';
import type { AppointmentStatus, UserRole } from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface PatientBookingListProps {
  role: UserRole;
  appointments: AppointmentEnriched[];
  onUpdateStatus: (id: string, status: AppointmentStatus) => Promise<void>;
}

const STATUS_META: Record<
  AppointmentStatus,
  { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' }
> = {
  booked: { label: 'Booked', tone: 'neutral' },
  checked_in: { label: 'Checked-In', tone: 'accent' },
  in_treatment: { label: 'In-Treatment', tone: 'warning' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Dibatalkan', tone: 'danger' },
  no_show: { label: 'No-Show', tone: 'danger' },
};

export function PatientBookingList({
  role,
  appointments,
  onUpdateStatus,
}: PatientBookingListProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | AppointmentStatus>('all');
  const [pending, setPending] = useState<{
    apt: AppointmentEnriched;
    status: AppointmentStatus;
    title: string;
    danger?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const visibleList = appointments.filter((a) =>
    filterStatus === 'all' ? true : a.status === filterStatus,
  );

  const canManageStatus = role === 'doctor' || role === 'superuser' || role === 'admin';
  const canCreateTx = role === 'doctor' || role === 'superuser' || role === 'admin';

  const confirmChange = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await onUpdateStatus(pending.apt.id, pending.status);
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            ['all', 'booked', 'checked_in', 'in_treatment', 'completed', 'cancelled'] as const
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
              {st === 'all' ? 'Semua Status' : STATUS_META[st].label}
            </button>
          ))}
        </div>
        <span className="text-xs text-ink-muted">
          Total: {visibleList.length} appointment
        </span>
      </div>

      {visibleList.length === 0 ? (
        <div className="bg-surface border border-hairline rounded-2xl p-10 text-center text-sm text-ink-muted">
          Belum ada data booking untuk filter ini.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleList.map((apt) => {
            const meta = STATUS_META[apt.status];
            return (
              <div
                key={apt.id}
                className="bg-surface border border-hairline rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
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
                      <p className="text-ink-muted italic">Catatan: {apt.notes}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canManageStatus && apt.status === 'booked' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setPending({
                          apt,
                          status: 'checked_in',
                          title: 'Konfirmasi Check-In Pasien',
                        })
                      }
                    >
                      Check-In
                    </Button>
                  )}

                  {canManageStatus &&
                    (apt.status === 'booked' || apt.status === 'checked_in') && (
                      <Button
                        size="sm"
                        onClick={() =>
                          setPending({
                            apt,
                            status: 'in_treatment',
                            title: 'Mulai Sesi Tindakan',
                          })
                        }
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Mulai Tindakan</span>
                      </Button>
                    )}

                  {canManageStatus && apt.status === 'in_treatment' && (
                    <Button
                      size="sm"
                      onClick={() =>
                        setPending({
                          apt,
                          status: 'completed',
                          title: 'Selesaikan Sesi Tindakan',
                        })
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Selesai</span>
                    </Button>
                  )}

                  {canCreateTx &&
                    ['booked', 'checked_in', 'in_treatment', 'completed'].includes(
                      apt.status,
                    ) && (
                      <Link href={`/transaction?appointmentId=${apt.id}`}>
                        <Button size="sm" variant="secondary">
                          <ReceiptText className="h-3.5 w-3.5" />
                          <span>Order / BHP</span>
                        </Button>
                      </Link>
                    )}

                  {(apt.status === 'booked' || apt.status === 'checked_in') && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setPending({
                          apt,
                          status: 'cancelled',
                          title: 'Batalkan Appointment',
                          danger: true,
                        })
                      }
                    >
                      <XCircle className="h-3.5 w-3.5 text-rose-600" />
                      <span className="text-rose-600">Batalkan</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title ?? 'Konfirmasi'}
        description="Status appointment akan diperbarui secara realtime dan tercatat pada log audit."
        variant={pending?.danger ? 'danger' : 'default'}
        summary={
          pending
            ? [
                { label: 'Kode Booking', value: pending.apt.booking_code },
                { label: 'Pasien', value: pending.apt.patient_name },
                { label: 'Status Baru', value: STATUS_META[pending.status].label },
              ]
            : undefined
        }
        loading={busy}
        onConfirm={confirmChange}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
