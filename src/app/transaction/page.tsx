'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Ban, FileText } from 'lucide-react';
import { AppShell, type AppShellSubNavItem } from '@/components/layout/AppShell';
import { OrderBuilder } from '@/components/transaction/OrderBuilder';
import { useClinicSession } from '@/hooks/useClinicSession';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type {
  AdditionalFeeType,
  AdminDetail,
  BhpItem,
  CashflowLedgerEntry,
  DoctorDetail,
  MarketingDetail,
  NurseDetail,
  PatientDetail,
  Product,
  ProductCategory,
  TransactionRecord,
  Treatment,
} from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { formatIDR } from '@/lib/utils/currency';
import { formatDateTimeWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type DataColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

const InvoicePrintView = dynamic(
  () => import('@/components/transaction/InvoicePrintView').then((m) => m.InvoicePrintView),
  { ssr: false },
);

type TxTab = 'new' | 'history' | 'cashflow';

function TransactionWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const appointmentIdParam = searchParams.get('appointmentId');
  const paramTab = searchParams.get('tab');
  const { session, can } = useClinicSession();
  const { pushToast } = useToast();

  const role = session.profile?.role;
  const canCreate =
    can('transaction', 'create') &&
    role !== 'patient' &&
    role !== 'marketing' &&
    role !== 'nurse';
  const canCancelTx = role === 'admin' || role === 'superuser';

  const [tab, setTab] = useState<TxTab>(canCreate ? 'new' : 'history');
  const [patients, setPatients] = useState<PatientDetail[]>([]);
  const [doctors, setDoctors] = useState<DoctorDetail[]>([]);
  const [nurses, setNurses] = useState<NurseDetail[]>([]);
  const [admins, setAdmins] = useState<AdminDetail[]>([]);
  const [marketers, setMarketers] = useState<MarketingDetail[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCategories, setProductCategories] = useState<ProductCategory[]>([]);
  const [bhpItems, setBhpItems] = useState<BhpItem[]>([]);
  const [feeTypes, setFeeTypes] = useState<AdditionalFeeType[]>([]);
  const [appointments, setAppointments] = useState<AppointmentEnriched[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [cashflow, setCashflow] = useState<CashflowLedgerEntry[]>([]);

  const [invoicePreview, setInvoicePreview] = useState<TransactionRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TransactionRecord | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadedTabsRef = useRef<Set<TxTab>>(new Set());

  useEffect(() => {
    if (!canCreate) {
      setTab('history');
      return;
    }
    if (
      paramTab === 'new' ||
      paramTab === 'history' ||
      (paramTab === 'cashflow' && (role === 'admin' || role === 'superuser'))
    ) {
      setTab(paramTab);
    }
  }, [canCreate, paramTab, role]);

  const selectTab = useCallback(
    (next: TxTab) => {
      setTab(next);
      const q = appointmentIdParam ? `&appointmentId=${appointmentIdParam}` : '';
      router.replace(`/transaction?tab=${next}${q}`);
    },
    [router, appointmentIdParam],
  );

  const loadTab = useCallback(
    async (targetTab: TxTab, force = false) => {
      if (!session.profile) return;
      if (!force && loadedTabsRef.current.has(targetTab)) return;

      const repo = getClinicRepository();
      const userRole = session.profile.role;

      try {
        if (targetTab === 'new') {
          const [docs, nrs, adms, mkts, trts, pats, prods, prodCats, bhps, fees, apts] = await Promise.all([
            repo.listDoctors(),
            userRole !== 'patient' ? repo.listNurses() : Promise.resolve([]),
            userRole === 'admin' || userRole === 'superuser'
              ? repo.listAdmins(userRole)
              : Promise.resolve([]),
            userRole === 'admin' || userRole === 'superuser' || userRole === 'doctor'
              ? repo.listMarketers()
              : Promise.resolve([]),
            repo.listTreatments(),
            userRole !== 'patient'
              ? repo.listPatients()
              : Promise.resolve(session.patientDetail ? [session.patientDetail] : []),
            userRole !== 'patient' ? repo.listProducts() : Promise.resolve([]),
            userRole !== 'patient' ? repo.listProductCategories() : Promise.resolve([]),
            userRole !== 'patient' ? repo.listBhpItems() : Promise.resolve([]),
            userRole !== 'patient' ? repo.listAdditionalFeeTypes() : Promise.resolve([]),
            appointmentIdParam ? repo.listAppointmentsForRole(session) : Promise.resolve([]),
          ]);
          setDoctors(docs);
          setNurses(nrs);
          setAdmins(adms);
          setMarketers(mkts);
          setTreatments(trts);
          setPatients(pats);
          setProducts(prods);
          setProductCategories(prodCats);
          setBhpItems(bhps);
          setFeeTypes(fees);
          if (appointmentIdParam) setAppointments(apts);
        } else if (targetTab === 'history') {
          const needCatalog = doctors.length === 0 || (userRole !== 'patient' && patients.length === 0);
          const [txs, docs, pats] = await Promise.all([
            repo.listTransactionsForRole(session),
            needCatalog ? repo.listDoctors() : Promise.resolve(doctors),
            needCatalog
              ? userRole !== 'patient'
                ? repo.listPatients()
                : Promise.resolve(session.patientDetail ? [session.patientDetail] : [])
              : Promise.resolve(patients),
          ]);
          setTransactions(txs);
          if (needCatalog) {
            setDoctors(docs);
            setPatients(pats);
          }
        } else if (targetTab === 'cashflow' && (userRole === 'admin' || userRole === 'superuser')) {
          setCashflow(await repo.listCashflowLedger());
        }
        loadedTabsRef.current.add(targetTab);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Gagal memuat data transaksi.',
          'error',
        );
      }
    },
    [session, appointmentIdParam, doctors, patients, pushToast],
  );

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  useRealtimeTable(['transactions', 'cashflow_ledger', 'products', 'bhp_items'], () => {
    loadedTabsRef.current.clear();
    void loadTab(tab, true);
  });

  const handleCancelTransaction = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await getClinicRepository().cancelTransaction(session, cancelTarget.id);
      pushToast(`Transaksi ${cancelTarget.invoice_number} dibatalkan.`, 'success');
      setCancelTarget(null);
      loadedTabsRef.current.clear();
      await loadTab('history', true);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal membatalkan transaksi.',
        'error',
      );
    } finally {
      setCancelling(false);
    }
  };

  const patientMap = useMemo(
    () => new Map(patients.map((p) => [p.id, p])),
    [patients],
  );
  const doctorMap = useMemo(
    () => new Map(doctors.map((d) => [d.id, d])),
    [doctors],
  );

  const prefillAppointment = useMemo(
    () =>
      appointmentIdParam
        ? (appointments.find((a) => a.id === appointmentIdParam) ?? null)
        : null,
    [appointments, appointmentIdParam],
  );

  const subNav = useMemo<AppShellSubNavItem[]>(() => {
    const items: AppShellSubNavItem[] = [];
    if (canCreate) {
      items.push({
        key: 'new',
        label: 'Transaksi Baru',
        active: tab === 'new',
        onClick: () => selectTab('new'),
      });
    }
    items.push({
      key: 'history',
      label: 'Riwayat & Invoice',
      count: transactions.length > 0 ? transactions.length : undefined,
      active: tab === 'history',
      onClick: () => selectTab('history'),
    });
    if (role === 'admin' || role === 'superuser') {
      items.push({
        key: 'cashflow',
        label: 'Jurnal Arus Kas',
        count: cashflow.length > 0 ? cashflow.length : undefined,
        active: tab === 'cashflow',
        onClick: () => selectTab('cashflow'),
      });
    }
    return items;
  }, [canCreate, tab, transactions.length, role, cashflow.length, selectTab]);

  const txColumns: DataColumn<TransactionRecord>[] = useMemo(
    () => [
      {
        key: 'invoice',
        header: 'No. Invoice & Waktu (WIB)',
        render: (tx) => (
          <div>
            <p className="font-semibold font-mono text-xs">{tx.invoice_number}</p>
            <p className="text-[11px] text-ink-muted tabular-nums">
              {formatDateTimeWIB(tx.transaction_datetime)}
            </p>
          </div>
        ),
      },
      {
        key: 'patient',
        header: 'Pasien',
        render: (tx) => {
          const pat = patientMap.get(tx.patient_id);
          return (
            <div>
              <p className="font-medium">{pat?.full_name ?? 'Pasien'}</p>
              <p className="text-[11px] text-ink-muted">{pat?.mr_number ?? '-'}</p>
            </div>
          );
        },
      },
      {
        key: 'method',
        header: 'Metode & Status',
        render: (tx) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{tx.payment_method.toUpperCase()}</Badge>
            <Badge tone={tx.payment_status === 'paid' ? 'success' : 'danger'}>
              {tx.payment_status === 'paid' ? 'Lunas' : 'Dibatalkan'}
            </Badge>
          </div>
        ),
      },
      {
        key: 'total',
        header: 'Grand Total',
        align: 'right',
        render: (tx) => (
          <span className="font-semibold tabular-nums">{formatIDR(tx.grand_total)}</span>
        ),
      },
      {
        key: 'actions',
        header: 'Aksi',
        align: 'right',
        render: (tx) => (
          <div className="inline-flex items-center gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => setInvoicePreview(tx)}>
              <FileText className="h-3.5 w-3.5" />
              <span>Invoice</span>
            </Button>
            {canCancelTx && tx.payment_status === 'paid' && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Batalkan ${tx.invoice_number}`}
                onClick={() => setCancelTarget(tx)}
              >
                <Ban className="h-3.5 w-3.5 text-rose-600" />
              </Button>
            )}
          </div>
        ),
      },
    ],
    [patientMap, canCancelTx],
  );

  const previewPatient = invoicePreview
    ? patientMap.get(invoicePreview.patient_id)
    : undefined;
  const previewDoctor = invoicePreview?.doctor_id
    ? doctorMap.get(invoicePreview.doctor_id)
    : undefined;

  return (
    <AppShell
      title="Transaksi"
      subNav={subNav}
      activeSubKey={tab}
    >
      {tab === 'new' && canCreate && (
        <OrderBuilder
          patients={patients}
          doctors={doctors}
          nurses={nurses}
          admins={admins}
          marketers={marketers}
          treatments={treatments}
          products={products}
          productCategories={productCategories}
          bhpItems={bhpItems}
          feeTypes={feeTypes}
          prefillAppointment={prefillAppointment}
          onFinalized={async (tx) => {
            loadedTabsRef.current.clear();
            setTransactions((prev) => [tx, ...prev]);
            setInvoicePreview(tx);
            await loadTab('new', true);
          }}
        />
      )}

      {tab === 'history' && (
        <DataTable
          data={transactions}
          columns={txColumns}
          keyExtractor={(tx) => tx.id}
          searchPlaceholder="Cari nomor invoice atau nama pasien..."
          searchMatcher={(tx, q) =>
            tx.invoice_number.toLowerCase().includes(q) ||
            (patientMap.get(tx.patient_id)?.full_name.toLowerCase().includes(q) ?? false)
          }
        />
      )}

      {tab === 'cashflow' && (role === 'admin' || role === 'superuser') && (
        <DataTable
          data={cashflow}
          keyExtractor={(c) => c.id}
          columns={[
            {
              key: 'time',
              header: 'Waktu (WIB)',
              render: (c) => (
                <span className="text-xs tabular-nums">
                  {formatDateTimeWIB(c.entry_datetime)}
                </span>
              ),
            },
            {
              key: 'type',
              header: 'Jenis Arus Kas',
              render: (c) => (
                <Badge tone={c.flow_type === 'inflow' ? 'success' : 'warning'}>
                  {c.flow_type === 'inflow'
                    ? 'Inflow Pembayaran'
                    : c.flow_type === 'outflow_staff_fee'
                      ? 'Outflow Fee Karyawan'
                      : 'Outflow Beban BHP'}
                </Badge>
              ),
            },
            {
              key: 'desc',
              header: 'Keterangan',
              render: (c) => <span className="text-xs">{c.description ?? '-'}</span>,
            },
            {
              key: 'amount',
              header: 'Nominal',
              align: 'right',
              render: (c) => (
                <span className="font-semibold tabular-nums">
                  {c.flow_type === 'inflow' ? '+' : '-'}
                  {formatIDR(c.amount)}
                </span>
              ),
            },
          ]}
        />
      )}

      <Modal
        open={Boolean(invoicePreview)}
        onClose={() => setInvoicePreview(null)}
        title="Invoice Resmi Blossomé Clinic"
        maxWidthClass="max-w-3xl"
      >
        {invoicePreview && (
          <InvoicePrintView
            transaction={invoicePreview}
            patientName={previewPatient?.full_name ?? 'Pasien'}
            patientMrNumber={previewPatient?.mr_number ?? '-'}
            doctorName={previewDoctor?.full_name ?? null}
            onClose={() => setInvoicePreview(null)}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Batalkan Transaksi?"
        description={`Transaksi ${cancelTarget?.invoice_number ?? ''} akan dibatalkan.`}
        variant="danger"
        loading={cancelling}
        onConfirm={handleCancelTransaction}
        onCancel={() => setCancelTarget(null)}
      />
    </AppShell>
  );
}

export default function TransactionPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
          Memuat modul transaksi...
        </div>
      }
    >
      <TransactionWorkspace />
    </Suspense>
  );
}
