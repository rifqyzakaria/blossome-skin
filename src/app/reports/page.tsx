'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell, type AppShellSubNavItem } from '@/components/layout/AppShell';
import type { ReportTab } from '@/components/reports/ReportsAnalyticsView';
import { useClinicSession } from '@/hooks/useClinicSession';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type {
  AdminDetail,
  BhpItem,
  CashflowLedgerEntry,
  DoctorDetail,
  MarketingDetail,
  NurseDetail,
  PatientDetail,
  Product,
  ProductCategory,
  StaffFeeRule,
  TransactionRecord,
  Treatment,
} from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { useToast } from '@/components/ui/ToastProvider';

function ReportsSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-14 bg-surface border border-hairline rounded-2xl" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-28 bg-surface border border-hairline rounded-2xl" />
        <div className="h-28 bg-surface border border-hairline rounded-2xl" />
        <div className="h-28 bg-surface border border-hairline rounded-2xl" />
        <div className="h-28 bg-surface border border-hairline rounded-2xl" />
      </div>
      <div className="h-72 bg-surface border border-hairline rounded-2xl" />
    </div>
  );
}

const ReportsAnalyticsView = dynamic(
  () =>
    import('@/components/reports/ReportsAnalyticsView').then(
      (m) => m.ReportsAnalyticsView,
    ),
  { ssr: false, loading: () => <ReportsSkeleton /> },
);

function ReportsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, can } = useClinicSession();
  const { pushToast } = useToast();

  const role = session.profile?.role;
  const isAdminOrSu = role === 'admin' || role === 'superuser';
  const canReadCost = role === 'superuser' || can('pricing_cost', 'read');
  const canViewReports =
    role === 'superuser' ||
    can('reports', 'read') ||
    role === 'admin' ||
    role === 'doctor';

  const paramTab = searchParams.get('tab');
  const [tab, setTab] = useState<ReportTab>('overview');

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [cashflow, setCashflow] = useState<CashflowLedgerEntry[]>([]);
  const [appointments, setAppointments] = useState<AppointmentEnriched[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCategories, setProductCategories] = useState<ProductCategory[]>([]);
  const [bhpItems, setBhpItems] = useState<BhpItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorDetail[]>([]);
  const [nurses, setNurses] = useState<NurseDetail[]>([]);
  const [admins, setAdmins] = useState<AdminDetail[]>([]);
  const [marketers, setMarketers] = useState<MarketingDetail[]>([]);
  const [staffFeeRules, setStaffFeeRules] = useState<StaffFeeRule[]>([]);
  const [patients, setPatients] = useState<PatientDetail[]>([]);

  useEffect(() => {
    if (
      paramTab === 'overview' ||
      paramTab === 'sales' ||
      paramTab === 'treatments' ||
      paramTab === 'inventory' ||
      (paramTab === 'profit_loss' && canReadCost) ||
      (paramTab === 'cashflow' && isAdminOrSu)
    ) {
      setTab(paramTab);
    }
  }, [paramTab, isAdminOrSu, canReadCost]);

  const selectTab = useCallback(
    (next: ReportTab) => {
      setTab(next);
      router.replace(`/reports?tab=${next}`);
    },
    [router],
  );

  const loadAll = useCallback(async () => {
    if (!session.profile || !canViewReports) return;
    const repo = getClinicRepository();
    try {
      const [txs, apts, trts, prods, prodCats, bhps, docs, pats, cfs, nrs, adms, mkts, feeRules] =
        await Promise.all([
          repo.listTransactionsForRole(session),
          repo.listAppointmentsForRole(session),
          repo.listTreatments(),
          repo.listProducts(),
          repo.listProductCategories(),
          repo.listBhpItems(),
          repo.listDoctors(),
          role !== 'patient'
            ? repo.listPatients()
            : Promise.resolve(session.patientDetail ? [session.patientDetail] : []),
          isAdminOrSu ? repo.listCashflowLedger() : Promise.resolve([]),
          canReadCost ? repo.listNurses() : Promise.resolve([]),
          canReadCost && role ? repo.listAdmins(role) : Promise.resolve([]),
          canReadCost ? repo.listMarketers() : Promise.resolve([]),
          canReadCost ? repo.listStaffFeeRules() : Promise.resolve([]),
        ]);
      setTransactions(txs);
      setAppointments(apts);
      setTreatments(trts);
      setProducts(prods);
      setProductCategories(prodCats);
      setBhpItems(bhps);
      setDoctors(docs);
      setPatients(pats);
      setCashflow(cfs);
      setNurses(nrs);
      setAdmins(adms);
      setMarketers(mkts);
      setStaffFeeRules(feeRules);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal memuat data laporan.',
        'error',
      );
    }
  }, [session, role, isAdminOrSu, canReadCost, canViewReports, pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeTable(
    ['transactions', 'cashflow_ledger', 'appointments', 'products', 'bhp_items', 'staff_fees'],
    () => {
      void loadAll();
    },
  );

  const subNav = useMemo<AppShellSubNavItem[]>(() => {
    const items: AppShellSubNavItem[] = [
      {
        key: 'overview',
        label: 'Ringkasan',
        active: tab === 'overview',
        onClick: () => selectTab('overview'),
      },
      {
        key: 'sales',
        label: 'Penjualan',
        active: tab === 'sales',
        onClick: () => selectTab('sales'),
      },
      {
        key: 'treatments',
        label: 'Treatment',
        active: tab === 'treatments',
        onClick: () => selectTab('treatments'),
      },
      {
        key: 'inventory',
        label: 'Produk & BHP',
        active: tab === 'inventory',
        onClick: () => selectTab('inventory'),
      },
    ];
    if (canReadCost) {
      items.push({
        key: 'profit_loss',
        label: 'Laba Rugi & Fee',
        active: tab === 'profit_loss',
        onClick: () => selectTab('profit_loss'),
      });
    }
    if (isAdminOrSu) {
      items.push({
        key: 'cashflow',
        label: 'Arus Kas',
        active: tab === 'cashflow',
        onClick: () => selectTab('cashflow'),
      });
    }
    return items;
  }, [tab, isAdminOrSu, canReadCost, selectTab]);

  return (
    <AppShell
      title="Laporan"
      subNav={subNav}
      activeSubKey={tab}
    >
      {canViewReports && role ? (
        <ReportsAnalyticsView
          activeTab={tab}
          role={role}
          preparedByName={session.profile?.full_name}
          currentDoctor={session.doctorDetail}
          canReadCost={canReadCost}
          transactions={transactions}
          cashflow={cashflow}
          appointments={appointments}
          treatments={treatments}
          products={products}
          productCategories={productCategories}
          bhpItems={bhpItems}
          doctors={doctors}
          nurses={nurses}
          admins={admins}
          marketers={marketers}
          staffFeeRules={staffFeeRules}
          patients={patients}
        />
      ) : (
        <div className="bg-surface border border-hairline rounded-2xl p-8 text-center text-sm text-ink-muted">
          Anda tidak memiliki izin mengakses modul Laporan.
        </div>
      )}
    </AppShell>
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
          Memuat laporan klinik...
        </div>
      }
    >
      <ReportsWorkspace />
    </Suspense>
  );
}
