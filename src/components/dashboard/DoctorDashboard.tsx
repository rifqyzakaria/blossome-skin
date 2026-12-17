'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, CheckCircle2, Clock, Stethoscope } from 'lucide-react';
import type { AppointmentStatus, DoctorSchedule } from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { getTodayWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface DoctorDashboardProps {
  doctorName: string;
  appointments: AppointmentEnriched[];
  schedules: DoctorSchedule[];
  onUpdateStatus: (appointmentId: string, status: AppointmentStatus) => Promise<void>;
}

const STATUS_BADGE: Record<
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

export function DoctorDashboard({
  doctorName,
  appointments,
  schedules,
  onUpdateStatus,
}: DoctorDashboardProps) {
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

  const counts = useMemo(() => {
    return {
      total: todayQueue.length,
      booked: todayQueue.filter((a) => a.status === 'booked' || a.status === 'checked_in').length,
      inTreatment: todayQueue.filter((a) => a.status === 'in_treatment').length,
      completed: todayQueue.filter((a) => a.status === 'completed').length,
    };
  }, [todayQueue]);

  const activeSchedules = useMemo(
    () => schedules.filter((s) => s.practice_date >= today && s.status === 'available'),
    [schedules, today],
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
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Pasien Hari Ini</p>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2">
            {counts.total}
          </p>
          <p className="text-[11px] text-ink-secondary mt-1 truncate">{doctorName}</p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Antrean Menunggu (Booked)</p>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2 text-accent">
            {counts.booked}
          </p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Sedang Tindakan (In-Treatment)</p>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2">
            {counts.inTreatment}
          </p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Selesai (Completed)</p>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2 text-emerald-600">
            {counts.completed}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-surface border border-hairline rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-hairline flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold">
                Antrean Pasien Terbooking Hari Ini
              </h2>
              <p className="text-xs text-ink-muted">
                Hanya menampilkan pasien yang sudah melakukan booking pada jadwal Anda
              </p>
            </div>
            <Link href="/appointment">
              <Button size="sm" variant="secondary">
                Semua Jadwal
              </Button>
            </Link>
          </div>

          <div className="divide-y divide-hairline">
            {todayQueue.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                Belum ada pasien yang booking pada jadwal Anda hari ini.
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
                        Tindakan: {apt.treatment_name ?? 'Konsultasi Dokter'} • Alergi:{' '}
                        <span className="font-medium text-ink-primary">
                          {apt.patient_allergies}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {(apt.status === 'booked' || apt.status === 'checked_in') && (
                        <Button
                          size="sm"
                          onClick={() =>
                            setPendingAction({
                              appointment: apt,
                              nextStatus: 'in_treatment',
                              label: 'Mulai Tindakan',
                            })
                          }
                        >
                          <Stethoscope className="h-3.5 w-3.5" />
                          <span>Mulai Tindakan</span>
                        </Button>
                      )}
                      {apt.status === 'in_treatment' && (
                        <Button
                          size="sm"
                          onClick={() =>
                            setPendingAction({
                              appointment: apt,
                              nextStatus: 'completed',
                              label: 'Selesaikan Sesi',
                            })
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Selesai</span>
                        </Button>
                      )}
                      <Link href={`/transaction?appointmentId=${apt.id}`}>
                        <Button size="sm" variant="secondary">
                          Input Order / BHP
                        </Button>
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-surface border border-hairline rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-accent" />
            <h2 className="font-display text-xl font-semibold">
              Jadwal Praktik Aktif
            </h2>
          </div>
          <div className="space-y-2.5">
            {activeSchedules.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Belum ada jadwal praktik aktif mendatang.
              </p>
            ) : (
              activeSchedules.slice(0, 5).map((s) => (
                <div
                  key={s.id}
                  className="p-3.5 rounded-xl bg-subtle/60 border border-hairline flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">{s.practice_date}</p>
                    <p className="text-ink-muted inline-flex items-center gap-1 mt-0.5 tabular-nums">
                      <Clock className="h-3 w-3" />
                      {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)} WIB
                    </p>
                  </div>
                  <Badge tone="accent">{s.slot_duration_min} mnt</Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction ? `${pendingAction.label}?` : 'Konfirmasi'}
        description="Perubahan status antrean pasien akan langsung tersinkronisasi dan tercatat pada audit log."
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
