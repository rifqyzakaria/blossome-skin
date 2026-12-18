'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell, type AppShellSubNavItem } from '@/components/layout/AppShell';
import { useClinicSession } from '@/hooks/useClinicSession';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type {
  AdditionalFeeType,
  AdminDetail,
  BhpItem,
  DoctorDetail,
  MarketingDetail,
  NurseDetail,
  PatientDetail,
  Product,
  ProductCategory,
  StockMovement,
  Treatment,
  TreatmentCategoryItem,
} from '@/lib/schemas';
import { useToast } from '@/components/ui/ToastProvider';

function TabSkeleton() {
  return (
    <div className="bg-surface border border-hairline rounded-2xl p-6 space-y-3 animate-pulse">
      <div className="h-5 w-40 bg-subtle rounded-lg" />
      <div className="h-44 bg-subtle/60 rounded-xl" />
    </div>
  );
}

const DoctorsMaster = dynamic(
  () => import('@/components/master/DoctorsMaster').then((m) => m.DoctorsMaster),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const AdminsMaster = dynamic(
  () => import('@/components/master/AdminsMaster').then((m) => m.AdminsMaster),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const NursesMaster = dynamic(
  () => import('@/components/master/NursesMaster').then((m) => m.NursesMaster),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const MarketersMaster = dynamic(
  () => import('@/components/master/MarketersMaster').then((m) => m.MarketersMaster),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const PatientsMaster = dynamic(
  () => import('@/components/master/PatientsMaster').then((m) => m.PatientsMaster),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const TreatmentsMaster = dynamic(
  () => import('@/components/master/TreatmentsMaster').then((m) => m.TreatmentsMaster),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const TreatmentCategoriesMaster = dynamic(
  () =>
    import('@/components/master/TreatmentCategoriesMaster').then(
      (m) => m.TreatmentCategoriesMaster,
    ),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const ProductsMaster = dynamic(
  () => import('@/components/master/ProductsMaster').then((m) => m.ProductsMaster),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const ProductCategoriesMaster = dynamic(
  () =>
    import('@/components/master/ProductCategoriesMaster').then(
      (m) => m.ProductCategoriesMaster,
    ),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const BhpMaster = dynamic(
  () => import('@/components/master/BhpMaster').then((m) => m.BhpMaster),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const StockMonitoring = dynamic(
  () => import('@/components/master/StockMonitoring').then((m) => m.StockMonitoring),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const FeeTypeManager = dynamic(
  () => import('@/components/settings/FeeTypeManager').then((m) => m.FeeTypeManager),
  { ssr: false, loading: () => <TabSkeleton /> },
);

type MasterTab =
  | 'doctors'
  | 'admins'
  | 'nurses'
  | 'marketers'
  | 'patients'
  | 'treatments'
  | 'treatment_categories'
  | 'products'
  | 'product_categories'
  | 'bhp'
  | 'stock'
  | 'additional_fees';

function MasterDataWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, can } = useClinicSession();
  const { pushToast } = useToast();

  const role = session.profile?.role;
  const canReadCost = role === 'superuser' || can('pricing_cost', 'read');
  const canEditCost =
    role === 'superuser' ||
    can('pricing_cost', 'update') ||
    can('pricing_cost', 'create');

  const availableTabs = useMemo(() => {
    const list: Array<{ key: MasterTab; label: string }> = [];
    if (can('doctors', 'read')) list.push({ key: 'doctors', label: 'Dokter' });
    if (can('admins', 'read')) list.push({ key: 'admins', label: 'Admin' });
    if (can('nurses', 'read') || role === 'superuser') {
      list.push({ key: 'nurses', label: 'Perawat' });
    }
    if (can('marketers', 'read') || role === 'superuser') {
      list.push({ key: 'marketers', label: 'Marketing' });
    }
    if (can('patients', 'read')) list.push({ key: 'patients', label: 'Pasien' });
    if (can('treatments', 'read')) {
      list.push({ key: 'treatments', label: 'Treatment' });
      list.push({ key: 'treatment_categories', label: 'Kategori Treatment' });
    }
    if (can('products', 'read')) {
      list.push({ key: 'products', label: 'Produk' });
      list.push({ key: 'product_categories', label: 'Kategori Produk' });
    }
    if (can('bhp', 'read')) list.push({ key: 'bhp', label: 'Master BHP' });
    if (can('products', 'read') || can('bhp', 'read')) {
      list.push({ key: 'stock', label: 'Monitoring Stok' });
    }
    if (can('additional_fees', 'read') || role === 'superuser') {
      list.push({ key: 'additional_fees', label: 'Biaya Opsional' });
    }
    return list;
  }, [can, role]);

  const paramTab = searchParams.get('tab') as MasterTab | null;
  const [tab, setTab] = useState<MasterTab>('treatments');

  const [doctors, setDoctors] = useState<DoctorDetail[]>([]);
  const [admins, setAdmins] = useState<AdminDetail[]>([]);
  const [nurses, setNurses] = useState<NurseDetail[]>([]);
  const [marketers, setMarketers] = useState<MarketingDetail[]>([]);
  const [patients, setPatients] = useState<PatientDetail[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [treatmentCategories, setTreatmentCategories] = useState<TreatmentCategoryItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [bhpItems, setBhpItems] = useState<BhpItem[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [feeTypes, setFeeTypes] = useState<AdditionalFeeType[]>([]);

  const loadedTabsRef = useRef<Set<MasterTab>>(new Set());

  useEffect(() => {
    if (paramTab && availableTabs.some((t) => t.key === paramTab)) {
      setTab(paramTab);
    } else if (availableTabs.length > 0 && !availableTabs.some((t) => t.key === tab)) {
      const first = availableTabs[0];
      if (first) setTab(first.key);
    }
  }, [paramTab, availableTabs, tab]);

  const selectTab = useCallback(
    (next: MasterTab) => {
      setTab(next);
      router.replace(`/master?tab=${next}`);
    },
    [router],
  );

  const canReadTab = useCallback(
    (targetTab: MasterTab): boolean => {
      switch (targetTab) {
        case 'treatment_categories':
          return can('treatments', 'read');
        case 'product_categories':
          return can('products', 'read');
        case 'additional_fees':
          return can('additional_fees', 'read') || role === 'superuser';
        case 'nurses':
          return can('nurses', 'read') || role === 'superuser';
        case 'marketers':
          return can('marketers', 'read') || role === 'superuser';
        case 'stock':
          return can('products', 'read') || can('bhp', 'read');
        default:
          return can(targetTab, 'read');
      }
    },
    [can, role],
  );

  const loadTab = useCallback(
    async (targetTab: MasterTab, force = false) => {
      if (!session.profile || !canReadTab(targetTab)) return;
      if (!force && loadedTabsRef.current.has(targetTab)) return;

      const repo = getClinicRepository();
      const userRole = session.profile.role;

      try {
        switch (targetTab) {
          case 'doctors':
            setDoctors(await repo.listDoctors());
            break;
          case 'admins':
            setAdmins(await repo.listAdmins(userRole));
            break;
          case 'nurses':
            setNurses(await repo.listNurses());
            break;
          case 'marketers':
            setMarketers(await repo.listMarketers());
            break;
          case 'patients': {
            const [list, mkts] = await Promise.all([
              repo.listPatients(),
              userRole === 'admin' || userRole === 'superuser' || userRole === 'marketing'
                ? repo.listMarketers()
                : Promise.resolve([]),
            ]);
            setMarketers(mkts);
            setPatients(
              userRole === 'patient' && session.patientDetail
                ? list.filter((p) => p.id === session.patientDetail?.id)
                : userRole === 'marketing' && session.marketingDetail
                  ? list.filter((p) => p.referred_by_marketing_id === session.marketingDetail?.id)
                  : list,
            );
            break;
          }
          case 'treatments':
          case 'treatment_categories': {
            const [trts, trtCats] = await Promise.all([
              repo.listTreatments(),
              repo.listTreatmentCategories(),
            ]);
            setTreatments(trts);
            setTreatmentCategories(trtCats);
            break;
          }
          case 'products':
          case 'product_categories': {
            const [prods, cats] = await Promise.all([
              repo.listProducts(),
              repo.listProductCategories(),
            ]);
            setProducts(prods);
            setCategories(cats);
            break;
          }
          case 'bhp':
            setBhpItems(await repo.listBhpItems());
            break;
          case 'stock': {
            const [prods, cats, bhps, moves] = await Promise.all([
              repo.listProducts(),
              repo.listProductCategories(),
              repo.listBhpItems(),
              repo.listStockMovements(),
            ]);
            setProducts(prods);
            setCategories(cats);
            setBhpItems(bhps);
            setStockMovements(moves);
            break;
          }
          case 'additional_fees':
            setFeeTypes(await repo.listAdditionalFeeTypes());
            break;
        }
        loadedTabsRef.current.add(targetTab);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Gagal memuat master data.',
          'error',
        );
      }
    },
    [session, canReadTab, pushToast],
  );

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const refreshActiveTab = useCallback(async () => {
    loadedTabsRef.current.clear();
    await loadTab(tab, true);
  }, [tab, loadTab]);

  useRealtimeTable(['master', 'products', 'bhp_items', 'stock_movements', 'settings'], () => {
    loadedTabsRef.current.clear();
    void loadTab(tab, true);
  });

  const subNav = useMemo<AppShellSubNavItem[]>(
    () =>
      availableTabs.map((item) => ({
        key: item.key,
        label: item.label,
        active: tab === item.key,
        onClick: () => selectTab(item.key),
      })),
    [availableTabs, tab, selectTab],
  );

  return (
    <AppShell
      title="Master Data"
      subNav={subNav}
      activeSubKey={tab}
    >
      {tab === 'doctors' && can('doctors', 'read') && (
        <DoctorsMaster
          doctors={doctors}
          canCreate={can('doctors', 'create')}
          canUpdate={can('doctors', 'update')}
          canDelete={can('doctors', 'delete')}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'admins' && can('admins', 'read') && (
        <AdminsMaster
          admins={admins}
          canCreate={can('admins', 'create')}
          canUpdate={can('admins', 'update')}
          canDelete={can('admins', 'delete')}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'nurses' && (can('nurses', 'read') || role === 'superuser') && (
        <NursesMaster
          nurses={nurses}
          canCreate={role === 'superuser' || can('nurses', 'create')}
          canUpdate={role === 'superuser' || can('nurses', 'update')}
          canDelete={role === 'superuser' || can('nurses', 'delete')}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'marketers' && (can('marketers', 'read') || role === 'superuser') && (
        <MarketersMaster
          marketers={marketers}
          canCreate={role === 'superuser' || can('marketers', 'create')}
          canUpdate={role === 'superuser' || can('marketers', 'update')}
          canDelete={role === 'superuser' || can('marketers', 'delete')}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'patients' && can('patients', 'read') && (
        <PatientsMaster
          patients={patients}
          marketers={marketers}
          lockedMarketingId={role === 'marketing' ? (session.marketingDetail?.id ?? null) : null}
          canCreate={can('patients', 'create')}
          canUpdate={can('patients', 'update')}
          canDelete={can('patients', 'delete')}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'treatments' && can('treatments', 'read') && (
        <TreatmentsMaster
          treatments={treatments}
          treatmentCategories={treatmentCategories}
          canCreate={can('treatments', 'create')}
          canUpdate={can('treatments', 'update')}
          canDelete={can('treatments', 'delete')}
          canReadCost={canReadCost}
          canEditCost={canEditCost}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'treatment_categories' && can('treatments', 'read') && (
        <TreatmentCategoriesMaster
          categories={treatmentCategories}
          treatments={treatments}
          canCreate={can('treatments', 'create')}
          canUpdate={can('treatments', 'update')}
          canDelete={can('treatments', 'delete')}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'products' && can('products', 'read') && (
        <ProductsMaster
          products={products}
          categories={categories}
          canCreate={can('products', 'create')}
          canUpdate={can('products', 'update')}
          canDelete={can('products', 'delete')}
          canReadCost={canReadCost}
          canEditCost={canEditCost}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'product_categories' && can('products', 'read') && (
        <ProductCategoriesMaster
          categories={categories}
          products={products}
          canCreate={can('products', 'create')}
          canUpdate={can('products', 'update')}
          canDelete={can('products', 'delete')}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'bhp' && can('bhp', 'read') && (
        <BhpMaster
          bhpItems={bhpItems}
          canCreate={can('bhp', 'create')}
          canUpdate={can('bhp', 'update')}
          canDelete={can('bhp', 'delete')}
          canReadCost={canReadCost}
          canEditCost={canEditCost}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'stock' && (can('products', 'read') || can('bhp', 'read')) && (
        <StockMonitoring
          products={products}
          categories={categories}
          bhpItems={bhpItems}
          movements={stockMovements}
          canAdjustProducts={role === 'superuser' || role === 'admin'}
          canAdjustBhp={role === 'superuser' || role === 'admin' || role === 'nurse'}
          canReadCost={canReadCost}
          onChanged={refreshActiveTab}
        />
      )}

      {tab === 'additional_fees' && (can('additional_fees', 'read') || role === 'superuser') && (
        <FeeTypeManager
          fees={feeTypes}
          canManage={role === 'superuser'}
          canReadCost={canReadCost}
          canEditCost={canEditCost}
          onChanged={refreshActiveTab}
        />
      )}
    </AppShell>
  );
}

export default function MasterDataPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
          Memuat master data...
        </div>
      }
    >
      <MasterDataWorkspace />
    </Suspense>
  );
}
