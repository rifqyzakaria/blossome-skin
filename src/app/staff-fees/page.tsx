'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell, type AppShellSubNavItem } from '@/components/layout/AppShell';
import type { StaffFeeTab } from '@/components/staff-fees/StaffFeesWorkspace';
import { useClinicSession } from '@/hooks/useClinicSession';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type {
  AdminDetail,
  DoctorDetail,
  MarketingDetail,
  NurseDetail,
  PatientDetail,
  Product,
  StaffFeePayout,
  StaffFeeRule,
  TransactionRecord,
  Treatment,
} from '@/lib/schemas';
import { useToast } from '@/components/ui/ToastProvider';

function StaffFeesSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="h-14 bg-surface border border-hairline rounded-2xl" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-28 bg-surface border border-hairline rounded-2xl" />
        <div className="h-28 bg-surface border border-hairline rounded-2xl" />
        <div className="h-28 bg-surface border border-hairline rounded-2xl" />
        <div className="h-28 bg-surface border border-hairline rounded-2xl" />
      </div>
      <div className="h-72 bg-surface border border-hairline rounded-2xl" />
    </div>
  );
}

const StaffFeesWorkspace = dynamic(
  () =>
    import('@/components/staff-fees/StaffFeesWorkspace').then(
      (m) => m.StaffFeesWorkspace,
    ),
  { ssr: false, loading: () => <StaffFeesSkeleton /> },
);

function StaffFeesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, can } = useClinicSession();
  const { pushToast } = useToast();

  const role = session.profile?.role;
  const canAccess =
    role === 'superuser' ||
    role === 'admin' ||
    role === 'doctor' ||
    role === 'nurse' ||
    role === 'marketing' ||
    can('staff_fees', 'read');
  const canCreate = role === 'superuser' || (role === 'admin' && can('staff_fees', 'create'));
  const canUpdate = role === 'superuser' || (role === 'admin' && can('staff_fees', 'update'));
  const canDelete = role === 'superuser' || (role === 'admin' && can('staff_fees', 'delete'));

  const paramTab = searchParams.get('tab');
  const [tab, setTab] = useState<StaffFeeTab>('summary');

  const [doctors, setDoctors] = useState<DoctorDetail[]>([]);
  const [nurses, setNurses] = useState<NurseDetail[]>([]);
  const [admins, setAdmins] = useState<AdminDetail[]>([]);
  const [marketers, setMarketers] = useState<MarketingDetail[]>([]);
  const [patients, setPatients] = useState<PatientDetail[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [rules, setRules] = useState<StaffFeeRule[]>([]);
  const [payouts, setPayouts] = useState<StaffFeePayout[]>([]);

  useEffect(() => {
    if (paramTab === 'summary' || paramTab === 'rules' || paramTab === 'payouts') {
      setTab(paramTab);
    }
  }, [paramTab]);

  const selectTab = useCallback(
    (next: StaffFeeTab) => {
      setTab(next);
      router.replace(`/staff-fees?tab=${next}`);
    },
    [router],
  );

  const loadAll = useCallback(async () => {
    if (!session.profile || !canAccess) return;
    const repo = getClinicRepository();
    const userRole = session.profile.role;
    const isAdminOrSu = userRole === 'superuser' || userRole === 'admin';
    try {
      const [docs, nrs, adms, mkts, pats, txs, trts, prods, feeRules, feePayouts] = await Promise.all([
        repo.listDoctors(),
        isAdminOrSu || userRole === 'nurse' ? repo.listNurses() : Promise.resolve([]),
        isAdminOrSu ? repo.listAdmins(userRole) : Promise.resolve([]),
        isAdminOrSu || userRole === 'marketing' ? repo.listMarketers() : Promise.resolve([]),
        isAdminOrSu || userRole === 'marketing' ? repo.listPatients() : Promise.resolve([]),
        repo.listTransactionsForRole(session),
        repo.listTreatments(),
        repo.listProducts(),
        repo.listStaffFeeRules(),
        repo.listStaffFeePayouts(),
      ]);
      setDoctors(docs);
      setNurses(nrs);
      setAdmins(adms);
      setMarketers(mkts);
      setPatients(pats);
      setTransactions(txs);
      setTreatments(trts);
      setProducts(prods);
      setRules(feeRules);
      setPayouts(feePayouts);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal memuat data fee karyawan.',
        'error',
      );
    }
  }, [session, canAccess, pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeTable(
    ['transactions', 'master', 'staff_fees', 'cashflow_ledger'],
    () => {
      void loadAll();
    },
  );

  const isAdminOrSu = role === 'superuser' || role === 'admin';

  const subNav = useMemo<AppShellSubNavItem[]>(() => {
    const items: AppShellSubNavItem[] = [
      {
        key: 'summary',
        label: isAdminOrSu ? 'Hitung & Slip Fee' : 'Ringkasan Fee',
        active: tab === 'summary',
        onClick: () => selectTab('summary'),
      },
    ];
    if (isAdminOrSu) {
      items.push({
        key: 'rules',
        label: 'Aturan Fee & Gaji',
        count: rules.length > 0 ? rules.length : undefined,
        active: tab === 'rules',
        onClick: () => selectTab('rules'),
      });
    }
    items.push({
      key: 'payouts',
      label: 'Riwayat Pembayaran',
      count: payouts.length > 0 ? payouts.length : undefined,
      active: tab === 'payouts',
      onClick: () => selectTab('payouts'),
    });
    return items;
  }, [isAdminOrSu, tab, rules.length, payouts.length, selectTab]);

  return (
    <AppShell
      title="Fee Karyawan"
      subNav={subNav}
      activeSubKey={tab}
    >
      {canAccess && role ? (
        <StaffFeesWorkspace
          activeTab={tab}
          role={role}
          currentUserId={session.profile?.id ?? null}
          preparedByName={session.profile?.full_name}
          currentDoctorId={session.doctorDetail?.id ?? null}
          currentNurseId={session.nurseDetail?.id ?? null}
          currentMarketingId={session.marketingDetail?.id ?? null}
          doctors={doctors}
          nurses={nurses}
          admins={admins}
          marketers={marketers}
          patients={patients}
          transactions={transactions}
          treatments={treatments}
          products={products}
          rules={rules}
          payouts={payouts}
          canCreate={canCreate}
          canUpdate={canUpdate}
          canDelete={canDelete}
          onChanged={loadAll}
        />
      ) : (
        <div className="bg-surface border border-hairline rounded-2xl p-8 text-center text-sm text-ink-muted">
          Anda tidak memiliki izin mengakses modul Fee Karyawan.
        </div>
      )}
    </AppShell>
  );
}

export default function StaffFeesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
          Memuat modul fee karyawan...
        </div>
      }
    >
      <StaffFeesPageContent />
    </Suspense>
  );
}
