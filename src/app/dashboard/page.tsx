'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { CalendarPlus, Plus } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useClinicSession } from '@/hooks/useClinicSession';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type {
  AppointmentStatus,
  BhpItem,
  CashflowLedgerEntry,
  DoctorSchedule,
  PatientDetail,
  Product,
  StaffFeeRule,
  TransactionRecord,
} from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/ToastProvider';

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 h-40 bg-surface border border-hairline rounded-2xl" />
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="h-40 bg-surface border border-hairline rounded-2xl" />
          <div className="h-40 bg-surface border border-hairline rounded-2xl" />
          <div className="h-40 bg-surface border border-hairline rounded-2xl" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 h-72 bg-surface border border-hairline rounded-2xl" />
        <div className="lg:col-span-5 h-72 bg-surface border border-hairline rounded-2xl" />
      </div>
    </div>
  );
}

const AdminDashboard = dynamic(
  () => import('@/components/dashboard/AdminDashboard').then((m) => m.AdminDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> },
);

const DoctorDashboard = dynamic(
  () => import('@/components/dashboard/DoctorDashboard').then((m) => m.DoctorDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> },
);

const PatientDashboard = dynamic(
  () => import('@/components/dashboard/PatientDashboard').then((m) => m.PatientDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> },
);

const NurseDashboard = dynamic(
  () => import('@/components/dashboard/NurseDashboard').then((m) => m.NurseDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> },
);

const MarketingDashboard = dynamic(
  () => import('@/components/dashboard/MarketingDashboard').then((m) => m.MarketingDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> },
);

export default function DashboardPage() {
  const { session, can } = useClinicSession();
  const { pushToast } = useToast();

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [cashflow, setCashflow] = useState<CashflowLedgerEntry[]>([]);
  const [appointments, setAppointments] = useState<AppointmentEnriched[]>([]);
  const [patients, setPatients] = useState<PatientDetail[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [bhpItems, setBhpItems] = useState<BhpItem[]>([]);
  const [schedules, setSchedules] = useState<DoctorSchedule[]>([]);
  const [feeRules, setFeeRules] = useState<StaffFeeRule[]>([]);

  const loadData = useCallback(async () => {
    if (!session.profile) return;
    const repo = getClinicRepository();
    const role = session.profile.role;

    try {
      const [txList, aptList] = await Promise.all([
        repo.listTransactionsForRole(session),
        repo.listAppointmentsForRole(session),
      ]);
      setTransactions(txList);
      setAppointments(aptList);

      if (role === 'superuser' || role === 'admin') {
        const [cfList, patList, prodList, bhpList] = await Promise.all([
          repo.listCashflowLedger(),
          repo.listPatients(),
          repo.listProducts(),
          repo.listBhpItems(),
        ]);
        setCashflow(cfList);
        setPatients(patList);
        setProducts(prodList);
        setBhpItems(bhpList);
      } else if (role === 'doctor') {
        const schedList = await repo.listDoctorSchedules();
        const myDocId = session.doctorDetail?.id;
        setSchedules(myDocId ? schedList.filter((s) => s.doctor_id === myDocId) : []);
      } else if (role === 'marketing') {
        const [patList, rulesList] = await Promise.all([
          repo.listPatients(),
          repo.listStaffFeeRules(),
        ]);
        setPatients(patList);
        setFeeRules(rulesList);
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard.',
        'error',
      );
    }
  }, [session, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeTable(
    ['appointments', 'transactions', 'cashflow_ledger', 'doctor_schedules', 'products', 'bhp_items'],
    () => {
      void loadData();
    },
  );

  const handleDoctorStatus = async (
    appointmentId: string,
    status: AppointmentStatus,
  ) => {
    const repo = getClinicRepository();
    await repo.updateAppointmentStatus(session, appointmentId, status);
    pushToast('Status antrean pasien diperbarui.', 'success');
    await loadData();
  };

  const role = session.profile?.role;

  const quickActions = (
    <div className="hidden sm:flex items-center gap-1.5">
      {can('appointment', 'create') && role !== 'doctor' && role !== 'nurse' && (
        <Link href="/appointment">
          <Button size="sm" variant="secondary">
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>Booking</span>
          </Button>
        </Link>
      )}
      {can('transaction', 'create') && role !== 'patient' && role !== 'marketing' && role !== 'nurse' && (
        <Link href="/transaction">
          <Button size="sm">
            <Plus className="h-3.5 w-3.5" />
            <span>Transaksi</span>
          </Button>
        </Link>
      )}
    </div>
  );

  return (
    <AppShell
      title="Dashboard"
      actions={quickActions}
    >
      {(role === 'superuser' || role === 'admin') && (
        <AdminDashboard
          transactions={transactions}
          cashflow={cashflow}
          appointments={appointments}
          patients={patients}
          products={products}
          bhpItems={bhpItems}
        />
      )}
      {role === 'doctor' && (
        <DoctorDashboard
          doctorName={session.profile?.full_name ?? 'Dokter'}
          appointments={appointments}
          schedules={schedules}
          onUpdateStatus={handleDoctorStatus}
        />
      )}
      {role === 'nurse' && (
        <NurseDashboard
          nurseName={session.profile?.full_name ?? 'Perawat'}
          appointments={appointments}
          onUpdateStatus={handleDoctorStatus}
        />
      )}
      {role === 'marketing' && (
        <MarketingDashboard
          marketing={session.marketingDetail}
          patients={patients}
          appointments={appointments}
          transactions={transactions}
          rules={feeRules}
        />
      )}
      {role === 'patient' && (
        <PatientDashboard
          patient={session.patientDetail}
          appointments={appointments}
          transactions={transactions}
        />
      )}
    </AppShell>
  );
}
