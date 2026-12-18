'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Play, UserCheck } from 'lucide-react';
import type { AppointmentStatus } from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { getTodayWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface NurseDashboardProps {
  nurseName: string;
  appointments: AppointmentEnriched[];
  onUpdateStatus: (appointmentId: string, status: AppointmentStatus) => Promise<void>;
}

const STATUS_BADGE: Record<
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

export function NurseDashboard({
  nurseName,
  appointments,
  onUpdateStatus,
}: NurseDashboardProps) {
  const today = getTodayWIB();
  const [pendingAction, setPendingAction] = useState<{
    appointment: AppointmentEnriched;
    nextStatus: AppointmentStatus;
    label: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const todayQueue = useMemo(
    () =>
      appointments
        .filter((a) => a.appointment_date === today && a.status !== 'cancelled')
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [appointments, today],
  );

  const counts = useMemo(
    () => ({
      booked: todayQueue.filter((a) => a.status === 'booked').length,
      checkedIn: todayQueue.filter((a) => a.status === 'checked_in').length,
      inTreatment: todayQueue.filter((a) => a.status === 'in_treatment').length,
      completed: todayQueue.filter((a) => a.status === 'completed' || a.status === 'awaiting_payment').length,
    }),
    [todayQueue],
  );

  const confirmUpdate = async () => {
    if (!pendingAction) return;
    setBusy(true);
    try {
      await onUpdateStatus(pendingAction.appointment.id, pendingAction.nextStatus);
      setPendingAction(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Booking Hari Ini</p>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2">
            {counts.booked}
          </p>
          <p className="text-[11px] text-ink-secondary mt-1 truncate">{nurseName}</p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Siap Tindakan</p>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2 text-accent">
            {counts.checkedIn}
          </p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Sedang Treatment</p>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2">
            {counts.inTreatment}
          </p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Selesai / Closed Bill</p>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2 text-emerald-600">
            {counts.completed}
          </p>
        </div>
      </div>

      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-hairline flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">
            Antrean Tindakan Hari Ini
          </h2>
          <Link href="/appointment?tab=list">
            <Button size="sm" variant="secondary">
              Semua Jadwal
            </Button>
          </Link>
        </div>

        <div className="divide-y divide-hairline">
          {todayQueue.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              Belum ada antrean tindakan hari ini.
            </div>
          ) : (
            todayQueue.map((apt) => {
              const badge = STATUS_BADGE[apt.status];
              return (
                <div
                  key={apt.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-xs font-semibold tabular-nums px-2 py-0.5 rounded-md bg-subtle border border-hairline">
                        {apt.start_time.slice(0, 5)} – {apt.end_time.slice(0, 5)}
                      </span>
                      <span className="font-medium text-ink-primary">
                        {apt.patient_name}
                      </span>
                      <span className="text-xs text-ink-muted">
                        ({apt.patient_mr_number})
                      </span>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                    </div>
                    <p className="text-xs text-ink-secondary">
                      {apt.treatment_name ?? 'Konsultasi Dokter'} • {apt.doctor_name} • Alergi:{' '}
                      <span className="font-medium text-ink-primary">
                        {apt.patient_allergies}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {apt.status === 'booked' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setPendingAction({
                            appointment: apt,
                            nextStatus: 'checked_in',
                            label: 'Konfirmasi Check-In',
                          })
                        }
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>Check-In</span>
                      </Button>
                    )}
                    {apt.status === 'checked_in' && (
                      <Button
                        size="sm"
                        onClick={() =>
                          setPendingAction({
                            appointment: apt,
                            nextStatus: 'in_treatment',
                            label: 'Mulai Treatment',
                          })
                        }
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Mulai Treatment</span>
                      </Button>
                    )}
                    {apt.status === 'in_treatment' && (
                      <Button
                        size="sm"
                        onClick={() =>
                          setPendingAction({
                            appointment: apt,
                            nextStatus: 'awaiting_payment',
                            label: 'Selesaikan Treatment',
                          })
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Selesai Treatment</span>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction ? `${pendingAction.label}?` : 'Konfirmasi'}
        summary={
          pendingAction
            ? [
                { label: 'Kode Booking', value: pendingAction.appointment.booking_code },
                { label: 'Pasien', value: pendingAction.appointment.patient_name },
                { label: 'Status Baru', value: STATUS_BADGE[pendingAction.nextStatus].label },
              ]
            : undefined
        }
        loading={busy}
        onConfirm={confirmUpdate}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
