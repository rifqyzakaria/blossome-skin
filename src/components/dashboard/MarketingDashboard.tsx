'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { CalendarPlus, CheckCircle2, Users, Wallet } from 'lucide-react';
import type {
  MarketingDetail,
  PatientDetail,
  StaffFeeRule,
  TransactionRecord,
} from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { formatIDR } from '@/lib/utils/currency';
import { formatDateTimeWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

interface MarketingDashboardProps {
  marketing: MarketingDetail | null;
  patients: PatientDetail[];
  appointments: AppointmentEnriched[];
  transactions: TransactionRecord[];
  rules: StaffFeeRule[];
}

export function MarketingDashboard({
  marketing,
  patients,
  appointments,
  transactions,
  rules,
}: MarketingDashboardProps) {
  const referredPatients = useMemo(() => {
    if (!marketing) return [];
    return patients.filter((p) => p.referred_by_marketing_id === marketing.id);
  }, [patients, marketing]);

  const activeRule = useMemo(
    () =>
      marketing
        ? rules.find(
            (r) =>
              r.is_active &&
              r.staff_role === 'marketing' &&
              r.staff_id === marketing.id,
          )
        : undefined,
    [rules, marketing],
  );

  const feePerPatient =
    activeRule?.patient_referral_fee ?? marketing?.default_patient_fee ?? 0;

  const paidReferralTxs = useMemo(() => {
    if (!marketing) return [];
    const referredIds = new Set(referredPatients.map((p) => p.id));
    return transactions.filter(
      (tx) =>
        tx.payment_status === 'paid' &&
        (tx.marketing_id === marketing.id ||
          (!tx.marketing_id && referredIds.has(tx.patient_id))),
    );
  }, [transactions, referredPatients, marketing]);

  const totalFeeAccumulated = paidReferralTxs.length * feePerPatient;

  const patientMap = useMemo(
    () => new Map(referredPatients.map((p) => [p.id, p])),
    [referredPatients],
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted">Pasien Referral</p>
            <Users className="h-4 w-4 text-accent" strokeWidth={1.75} />
          </div>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2">
            {referredPatients.length}
          </p>
          {marketing && (
            <p className="text-[11px] text-ink-muted mt-1">{marketing.referral_code}</p>
          )}
        </div>

        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted">Closed Bill</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />
          </div>
          <p className="font-display text-3xl font-semibold tabular-nums mt-2 text-emerald-600">
            {paidReferralTxs.length}
          </p>
        </div>

        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-ink-muted">Fee per Pasien</p>
          <p className="font-display text-2xl font-semibold tabular-nums mt-2">
            {formatIDR(feePerPatient)}
          </p>
        </div>

        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted">Total Fee Terakumulasi</p>
            <Wallet className="h-4 w-4 text-accent" strokeWidth={1.75} />
          </div>
          <p className="font-display text-2xl font-semibold tabular-nums mt-2 text-accent">
            {formatIDR(totalFeeAccumulated)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-surface border border-hairline rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-hairline flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold">
              Closed Bill Referral
            </h2>
            <Link href="/staff-fees">
              <Button size="sm" variant="secondary">
                Rincian Fee
              </Button>
            </Link>
          </div>
          <div className="divide-y divide-hairline">
            {paidReferralTxs.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                Belum ada transaksi closed bill dari pasien referral.
              </div>
            ) : (
              paidReferralTxs.map((tx) => {
                const pat = patientMap.get(tx.patient_id);
                return (
                  <div
                    key={tx.id}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-ink-primary">
                        {pat?.full_name ?? 'Pasien'}{' '}
                        <span className="text-xs text-ink-muted font-mono">
                          ({tx.invoice_number})
                        </span>
                      </p>
                      <p className="text-[11px] text-ink-muted tabular-nums">
                        {formatDateTimeWIB(tx.transaction_datetime)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge tone="success">Closed Bill</Badge>
                      <span className="font-semibold tabular-nums text-accent">
                        +{formatIDR(feePerPatient)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-surface border border-hairline rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-hairline flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold">Jadwal Pasien</h2>
            <Link href="/appointment?tab=book">
              <Button size="sm">
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Booking</span>
              </Button>
            </Link>
          </div>
          <div className="divide-y divide-hairline">
            {appointments.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                Belum ada jadwal pasien referral.
              </div>
            ) : (
              appointments.slice(0, 6).map((apt) => (
                <div
                  key={apt.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink-primary truncate">
                      {apt.patient_name}
                    </p>
                    <p className="text-ink-muted tabular-nums">
                      {apt.appointment_date} • {apt.start_time.slice(0, 5)} WIB
                    </p>
                  </div>
                  <Badge
                    tone={
                      apt.status === 'completed'
                        ? 'success'
                        : apt.status === 'cancelled'
                          ? 'danger'
                          : 'accent'
                    }
                  >
                    {apt.status === 'completed'
                      ? 'Closed Bill'
                      : apt.status === 'awaiting_payment'
                        ? 'Siap Bayar'
                        : apt.status === 'in_treatment'
                          ? 'Treatment'
                          : apt.status === 'checked_in'
                            ? 'Check-In'
                            : apt.status === 'booked'
                              ? 'Booking'
                              : apt.status}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
