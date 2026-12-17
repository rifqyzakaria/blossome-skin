'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, FileText, Sparkles } from 'lucide-react';
import type { PatientDetail, TransactionRecord } from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { formatIDR } from '@/lib/utils/currency';
import { formatDateTimeWIB, getTodayWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { InvoicePrintView } from '@/components/transaction/InvoicePrintView';

interface PatientDashboardProps {
  patient: PatientDetail | null;
  appointments: AppointmentEnriched[];
  transactions: TransactionRecord[];
}

export function PatientDashboard({
  patient,
  appointments,
  transactions,
}: PatientDashboardProps) {
  const today = getTodayWIB();
  const [previewTx, setPreviewTx] = useState<TransactionRecord | null>(null);

  const nextAppointment = useMemo(
    () =>
      appointments
        .filter(
          (a) =>
            a.appointment_date >= today &&
            ['booked', 'checked_in', 'in_treatment'].includes(a.status),
        )
        .sort((a, b) =>
          `${a.appointment_date} ${a.start_time}`.localeCompare(
            `${b.appointment_date} ${b.start_time}`,
          ),
        )[0] ?? null,
    [appointments, today],
  );

  const latestTransaction = transactions[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-surface border border-hairline rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-accent font-medium">
                Appointment Aktif Berikutnya
              </p>
              <h2 className="font-display text-2xl font-semibold text-ink-primary mt-1">
                {nextAppointment
                  ? nextAppointment.treatment_name ?? 'Konsultasi Dokter'
                  : 'Belum Ada Jadwal Terdekat'}
              </h2>
            </div>
            <Link href="/appointment">
              <Button size="sm">
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Booking Slot</span>
              </Button>
            </Link>
          </div>

          {nextAppointment ? (
            <div className="rounded-xl bg-subtle/60 border border-hairline p-4 grid sm:grid-cols-3 gap-3 text-xs">
              <div>
                <p className="text-ink-muted">Kode Booking</p>
                <p className="font-semibold mt-0.5">{nextAppointment.booking_code}</p>
              </div>
              <div>
                <p className="text-ink-muted">Tanggal &amp; Jam (WIB)</p>
                <p className="font-semibold mt-0.5 tabular-nums">
                  {nextAppointment.appointment_date} •{' '}
                  {nextAppointment.start_time.slice(0, 5)}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Dokter</p>
                <p className="font-semibold mt-0.5">{nextAppointment.doctor_name}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-ink-secondary">
              Pilih slot jadwal dokter yang masih kosong untuk menjadwalkan perawatan berikutnya.
            </p>
          )}
        </div>

        <div className="lg:col-span-5 bg-surface border border-hairline rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-ink-muted font-medium">
                Invoice Terakhir
              </p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1">
                {latestTransaction
                  ? formatIDR(latestTransaction.grand_total)
                  : 'Belum Ada Transaksi'}
              </p>
              {latestTransaction && (
                <p className="text-xs text-ink-secondary mt-1">
                  {latestTransaction.invoice_number} •{' '}
                  {formatDateTimeWIB(latestTransaction.transaction_datetime)}
                </p>
              )}
            </div>
            <FileText className="h-5 w-5 text-accent shrink-0" />
          </div>

          {latestTransaction && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPreviewTx(latestTransaction)}
            >
              Unduh / Cetak Invoice Terakhir
            </Button>
          )}
        </div>
      </div>

      {/* Patient Treatment & Invoice History */}
      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-hairline flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent" />
            <h2 className="font-display text-xl font-semibold">
              Riwayat Treatment &amp; Transaksi Pribadi
            </h2>
          </div>
          {patient && <Badge tone="neutral">{patient.mr_number}</Badge>}
        </div>
        <div className="divide-y divide-hairline">
          {transactions.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              Belum ada riwayat transaksi tercatat.
            </div>
          ) : (
            transactions.map((tx) => (
              <div
                key={tx.id}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-sm"
              >
                <div>
                  <p className="font-semibold text-ink-primary">{tx.invoice_number}</p>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    {tx.items.map((i) => i.item_name_snapshot).join(', ')}
                  </p>
                  <p className="text-[11px] text-ink-muted tabular-nums mt-0.5">
                    {formatDateTimeWIB(tx.transaction_datetime)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold tabular-nums">
                    {formatIDR(tx.grand_total)}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setPreviewTx(tx)}
                  >
                    Lihat Invoice
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <Modal
        open={Boolean(previewTx)}
        onClose={() => setPreviewTx(null)}
        title="Invoice Resmi Blossomé Clinic"
        maxWidthClass="max-w-3xl"
      >
        {previewTx && (
          <InvoicePrintView
            transaction={previewTx}
            patientName={patient?.full_name ?? 'Pasien'}
            patientMrNumber={patient?.mr_number ?? '-'}
            onClose={() => setPreviewTx(null)}
          />
        )}
      </Modal>
    </div>
  );
}
