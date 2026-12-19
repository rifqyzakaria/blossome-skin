'use client';

import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileDown, FileSpreadsheet, Image as ImageIcon } from 'lucide-react';
import type {
  AdminDetail,
  BhpItem,
  CashflowLedgerEntry,
  DoctorDetail,
  MarketingDetail,
  NurseDetail,
  PatientDetail,
  PaymentMethod,
  Product,
  ProductCategory,
  StaffFeeRule,
  TransactionRecord,
  Treatment,
  UserRole,
} from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { formatIDR, sumMoney } from '@/lib/utils/currency';
import { formatDateTimeWIB, formatDateWIB, getTodayWIB } from '@/lib/utils/date';
import {
  downloadReportCsv,
  exportReportAsJpg,
  exportReportAsPdf,
  type ReportExportPayload,
} from '@/lib/utils/report-export';
import {
  calculatePerformerProfitSummary,
  calculateProfitSummary,
  calculateStaffFees,
  resolveItemCreditedPerformer,
} from '@/lib/utils/staff-fee-calculator';
import { cn } from '@/lib/utils/cn';
import { Badge } from '@/components/ui/Badge';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { CollapsibleFilterBar } from '@/components/ui/CollapsibleFilterBar';
import { DataTable } from '@/components/ui/DataTable';
import { useToast } from '@/components/ui/ToastProvider';

export type ReportTab =
  | 'overview'
  | 'sales'
  | 'treatments'
  | 'inventory'
  | 'profit_loss'
  | 'cashflow';

interface ReportsAnalyticsViewProps {
  activeTab: ReportTab;
  role: UserRole;
  preparedByName?: string;
  currentDoctor?: DoctorDetail | null;
  canReadCost?: boolean;
  transactions: TransactionRecord[];
  cashflow: CashflowLedgerEntry[];
  appointments: AppointmentEnriched[];
  treatments: Treatment[];
  products: Product[];
  productCategories: ProductCategory[];
  bhpItems: BhpItem[];
  doctors: DoctorDetail[];
  nurses?: NurseDetail[];
  admins?: AdminDetail[];
  marketers?: MarketingDetail[];
  staffFeeRules?: StaffFeeRule[];
  patients: PatientDetail[];
}

type PeriodPreset = 'today' | '7d' | '30d' | 'month' | 'all' | 'custom';

function shiftIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function countCalendarDays(fromIso: string, toIso: string): number | null {
  if (!fromIso || !toIso) return null;
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs < fromMs) return null;
  return Math.round((toMs - fromMs) / 86_400_000) + 1;
}

const ROLE_LABELS: Record<UserRole, string> = {
  superuser: 'Superuser',
  admin: 'Admin',
  doctor: 'Dokter',
  nurse: 'Perawat',
  marketing: 'Marketing',
  patient: 'Pasien',
};

const PAYMENT_METHOD_LABELS: Record<'ALL' | PaymentMethod, string> = {
  ALL: 'Semua Metode (Tunai, Transfer, QRIS)',
  cash: 'Tunai',
  transfer: 'Transfer Bank',
  qris: 'QRIS',
};

const CHART_PALETTE = ['#A6824B', '#2D6A54', '#8B4E56', '#555860'];

export function ReportsAnalyticsView({
  activeTab,
  role,
  preparedByName,
  currentDoctor,
  canReadCost = false,
  transactions,
  cashflow,
  appointments,
  treatments,
  products,
  productCategories,
  bhpItems,
  doctors,
  nurses = [],
  admins = [],
  marketers = [],
  staffFeeRules = [],
  patients,
}: ReportsAnalyticsViewProps) {
  const { pushToast } = useToast();
  const todayWib = getTodayWIB();

  const [preset, setPreset] = useState<PeriodPreset>('30d');
  const [dateFrom, setDateFrom] = useState<string>(shiftIsoDate(todayWib, -29));
  const [dateTo, setDateTo] = useState<string>(todayWib);
  const [doctorFilter, setDoctorFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [exporting, setExporting] = useState<'pdf' | 'jpg' | null>(null);

  const applyPreset = (p: PeriodPreset) => {
    setPreset(p);
    if (p === 'today') {
      setDateFrom(todayWib);
      setDateTo(todayWib);
    } else if (p === '7d') {
      setDateFrom(shiftIsoDate(todayWib, -6));
      setDateTo(todayWib);
    } else if (p === '30d') {
      setDateFrom(shiftIsoDate(todayWib, -29));
      setDateTo(todayWib);
    } else if (p === 'month') {
      setDateFrom(`${todayWib.slice(0, 7)}-01`);
      setDateTo(todayWib);
    } else {
      setDateFrom('');
      setDateTo('');
    }
  };

  const doctorMap = useMemo(() => new Map(doctors.map((d) => [d.id, d])), [doctors]);
  const nurseMap = useMemo(() => new Map(nurses.map((n) => [n.id, n])), [nurses]);
  const patientMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);
  const treatmentMap = useMemo(() => new Map(treatments.map((t) => [t.id, t])), [treatments]);
  const productCatMap = useMemo(
    () => new Map(productCategories.map((c) => [c.id, c.name])),
    [productCategories],
  );
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const bhpMap = useMemo(() => new Map(bhpItems.map((b) => [b.id, b])), [bhpItems]);

  const inRange = (isoStr: string): boolean => {
    const day = isoStr.slice(0, 10);
    if (dateFrom && day < dateFrom) return false;
    if (dateTo && day > dateTo) return false;
    return true;
  };

  const filteredTx = useMemo(
    () =>
      transactions.filter((tx) => {
        if (!inRange(tx.transaction_datetime)) return false;
        if (doctorFilter !== 'ALL') {
          const [targetRole, targetId] = doctorFilter.includes(':')
            ? (doctorFilter.split(':') as ['doctor' | 'nurse', string])
            : (['doctor', doctorFilter] as const);
          const itemMatches = tx.items.some((item) => {
            const p = resolveItemCreditedPerformer(item, tx);
            return p !== null && p.role === targetRole && p.id === targetId;
          });
          const headerMatches =
            (targetRole === 'doctor' && tx.doctor_id === targetId) ||
            (targetRole === 'nurse' && tx.nurse_id === targetId);
          if (!itemMatches && !headerMatches) return false;
        }
        if (paymentFilter !== 'ALL' && tx.payment_method !== paymentFilter) return false;
        return true;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, dateFrom, dateTo, doctorFilter, paymentFilter],
  );

  const paidTx = useMemo(
    () => filteredTx.filter((t) => t.payment_status === 'paid'),
    [filteredTx],
  );

  const filteredAppointments = useMemo(
    () =>
      appointments.filter((a) => {
        if (!inRange(a.appointment_date)) return false;
        if (doctorFilter !== 'ALL') {
          const [targetRole, targetId] = doctorFilter.includes(':')
            ? (doctorFilter.split(':') as ['doctor' | 'nurse', string])
            : (['doctor', doctorFilter] as const);
          if (targetRole !== 'doctor' || a.doctor_id !== targetId) return false;
        }
        return true;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appointments, dateFrom, dateTo, doctorFilter],
  );

  const filteredCashflow = useMemo(
    () =>
      cashflow.filter((c) => {
        if (!inRange(c.entry_datetime)) return false;
        if (paymentFilter !== 'ALL' && c.flow_type === 'inflow' && c.payment_method !== paymentFilter) {
          return false;
        }
        return true;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cashflow, dateFrom, dateTo, paymentFilter],
  );

  // Core Aggregations
  const summary = useMemo(() => {
    const grossRevenue = sumMoney(paidTx.map((t) => t.grand_total));
    const subtotalSum = sumMoney(paidTx.map((t) => t.subtotal));
    const discountSum = sumMoney(paidTx.map((t) => t.discount_amount));
    const feeSum = sumMoney(paidTx.map((t) => t.additional_fee_total));
    const bhpCostSum = sumMoney(paidTx.map((t) => t.bhp_cost_total));
    const netRevenue = Math.max(0, grossRevenue - bhpCostSum);
    const avgTicket = paidTx.length > 0 ? grossRevenue / paidTx.length : 0;

    let treatmentQty = 0;
    let treatmentRev = 0;
    let productQty = 0;
    let productRev = 0;

    for (const tx of paidTx) {
      for (const item of tx.items) {
        if (item.item_type === 'treatment') {
          treatmentQty += item.qty;
          treatmentRev += item.line_total;
        } else {
          productQty += item.qty;
          productRev += item.line_total;
        }
      }
    }

    const completedApts = filteredAppointments.filter((a) => a.status === 'completed').length;
    const activeTotalApts = filteredAppointments.filter(
      (a) => a.status !== 'cancelled',
    ).length;
    const completionRate =
      activeTotalApts > 0 ? Math.round((completedApts / activeTotalApts) * 100) : 0;

    return {
      grossRevenue,
      subtotalSum,
      discountSum,
      feeSum,
      bhpCostSum,
      netRevenue,
      avgTicket,
      treatmentQty,
      treatmentRev,
      productQty,
      productRev,
      completedApts,
      totalApts: filteredAppointments.length,
      completionRate,
    };
  }, [paidTx, filteredAppointments]);

  const dailySeries = useMemo(() => {
    const byDay = new Map<string, { date: string; inflow: number; bhpOutflow: number; count: number }>();
    for (const tx of paidTx) {
      const day = tx.transaction_datetime.slice(0, 10);
      const cur = byDay.get(day) ?? { date: day, inflow: 0, bhpOutflow: 0, count: 0 };
      cur.inflow += tx.grand_total;
      cur.bhpOutflow += tx.bhp_cost_total;
      cur.count += 1;
      byDay.set(day, cur);
    }
    return Array.from(byDay.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({ ...d, label: formatDateWIB(d.date) }));
  }, [paidTx]);

  const paymentBreakdown = useMemo(() => {
    const labels: Record<PaymentMethod, string> = {
      cash: 'Tunai',
      transfer: 'Transfer Bank',
      qris: 'QRIS',
    };
    const map = new Map<PaymentMethod, number>([
      ['cash', 0],
      ['transfer', 0],
      ['qris', 0],
    ]);
    for (const tx of paidTx) {
      map.set(tx.payment_method, (map.get(tx.payment_method) ?? 0) + tx.grand_total);
    }
    return Array.from(map.entries())
      .map(([key, value]) => ({ key, name: labels[key], value }))
      .filter((x) => x.value > 0);
  }, [paidTx]);

  const doctorPerformance = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number; revenue: number }>();
    for (const tx of paidTx) {
      const key = tx.doctor_id ?? 'walk_in';
      const name = tx.doctor_id
        ? (doctorMap.get(tx.doctor_id)?.full_name ?? 'Dokter')
        : 'Walk-In / Tanpa Dokter';
      const cur = map.get(key) ?? { id: key, name, count: 0, revenue: 0 };
      cur.count += 1;
      cur.revenue += tx.grand_total;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [paidTx, doctorMap]);

  const treatmentStats = useMemo(() => {
    const byTrt = new Map<
      string,
      { id: string; code: string; name: string; category: string; qty: number; revenue: number }
    >();
    const byCat = new Map<string, { category: string; qty: number; revenue: number }>();

    for (const tx of paidTx) {
      for (const item of tx.items) {
        if (item.item_type !== 'treatment') continue;
        const master = treatmentMap.get(item.reference_id);
        const cat = master?.category ?? 'Lainnya';
        const code = master?.code ?? '-';

        const cur = byTrt.get(item.reference_id) ?? {
          id: item.reference_id,
          code,
          name: item.item_name_snapshot,
          category: cat,
          qty: 0,
          revenue: 0,
        };
        cur.qty += item.qty;
        cur.revenue += item.line_total;
        byTrt.set(item.reference_id, cur);

        const catCur = byCat.get(cat) ?? { category: cat, qty: 0, revenue: 0 };
        catCur.qty += item.qty;
        catCur.revenue += item.line_total;
        byCat.set(cat, catCur);
      }
    }

    const items = Array.from(byTrt.values()).sort((a, b) => b.revenue - a.revenue);
    const categories = Array.from(byCat.values()).sort((a, b) => b.revenue - a.revenue);
    return { items, categories };
  }, [paidTx, treatmentMap]);

  const inventoryStats = useMemo(() => {
    const prodSales = new Map<
      string,
      {
        id: string;
        sku: string;
        name: string;
        category: string;
        qtySold: number;
        revenue: number;
        stockQty: number;
        minStock: number;
        unit: string;
      }
    >();

    for (const p of products) {
      prodSales.set(p.id, {
        id: p.id,
        sku: p.sku,
        name: p.name,
        category: productCatMap.get(p.category_id) ?? '-',
        qtySold: 0,
        revenue: 0,
        stockQty: p.stock_qty,
        minStock: p.min_stock,
        unit: p.unit,
      });
    }

    for (const tx of paidTx) {
      for (const item of tx.items) {
        if (item.item_type !== 'product') continue;
        const p = productMap.get(item.reference_id);
        const cur = prodSales.get(item.reference_id) ?? {
          id: item.reference_id,
          sku: p?.sku ?? '-',
          name: item.item_name_snapshot,
          category: p ? (productCatMap.get(p.category_id) ?? '-') : '-',
          qtySold: 0,
          revenue: 0,
          stockQty: p?.stock_qty ?? 0,
          minStock: p?.min_stock ?? 0,
          unit: p?.unit ?? 'pcs',
        };
        cur.qtySold += item.qty;
        cur.revenue += item.line_total;
        prodSales.set(item.reference_id, cur);
      }
    }

    const bhpMapUsage = new Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        unit: string;
        qtyUsed: number;
        cost: number;
        stockQty: number;
        minStock: number;
      }
    >();
    for (const tx of paidTx) {
      for (const b of tx.bhp_usages) {
        const master = bhpMap.get(b.bhp_id);
        const cur = bhpMapUsage.get(b.bhp_id) ?? {
          id: b.bhp_id,
          code: master?.code ?? '-',
          name: b.bhp_name_snapshot,
          unit: master?.unit ?? 'pcs',
          qtyUsed: 0,
          cost: 0,
          stockQty: master?.stock_qty ?? 0,
          minStock: master?.min_stock ?? 10,
        };
        cur.qtyUsed += b.qty_used;
        cur.cost += b.total_bhp_cost;
        bhpMapUsage.set(b.bhp_id, cur);
      }
    }

    const productRows = Array.from(prodSales.values()).sort((a, b) => b.revenue - a.revenue);
    const bhpRows = Array.from(bhpMapUsage.values()).sort((a, b) => b.cost - a.cost);
    const bhpStockRows = bhpItems
      .map((b) => {
        const usage = bhpMapUsage.get(b.id);
        const minStock = b.min_stock ?? 10;
        return {
          id: b.id,
          code: b.code,
          name: b.name,
          unit: b.unit,
          qtyUsed: usage?.qtyUsed ?? 0,
          cost: usage?.cost ?? 0,
          stockQty: b.stock_qty,
          minStock,
        };
      })
      .sort((a, b) => (a.stockQty - a.minStock) - (b.stockQty - b.minStock));
    const lowStockProducts = products.filter((p) => p.stock_qty <= p.min_stock).length;
    const lowStockBhp = bhpItems.filter((b) => b.stock_qty <= (b.min_stock ?? 10)).length;
    const lowStockCount = lowStockProducts + lowStockBhp;

    return { productRows, bhpRows, bhpStockRows, lowStockCount };
  }, [paidTx, products, bhpItems, productCatMap, productMap, bhpMap]);

  const cashflowMetrics = useMemo(() => {
    const inflow = sumMoney(
      filteredCashflow.filter((c) => c.flow_type === 'inflow').map((c) => c.amount),
    );
    const outflow = sumMoney(
      filteredCashflow.filter((c) => c.flow_type === 'outflow_bhp').map((c) => c.amount),
    );
    const net = inflow - outflow;
    const ratio = inflow > 0 ? ((outflow / inflow) * 100).toFixed(1) : '0.0';
    return { inflow, outflow, net, ratio };
  }, [filteredCashflow]);

  const cashflowDailySeries = useMemo(() => {
    const byDay = new Map<string, { date: string; inflow: number; bhpOutflow: number }>();
    for (const c of filteredCashflow) {
      const day = c.entry_datetime.slice(0, 10);
      const cur = byDay.get(day) ?? { date: day, inflow: 0, bhpOutflow: 0 };
      if (c.flow_type === 'inflow') cur.inflow += c.amount;
      else cur.bhpOutflow += c.amount;
      byDay.set(day, cur);
    }
    return Array.from(byDay.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({ ...d, label: formatDateWIB(d.date) }));
  }, [filteredCashflow]);

  const staffFeeBreakdown = useMemo(
    () =>
      canReadCost
        ? calculateStaffFees({
            doctors,
            nurses,
            admins,
            marketers,
            patients,
            rules: staffFeeRules,
            transactions: paidTx,
            treatments,
            products,
            dateFrom,
            dateTo,
            prorationMode: 'full_month',
          })
        : null,
    [
      canReadCost,
      doctors,
      nurses,
      admins,
      marketers,
      patients,
      staffFeeRules,
      paidTx,
      treatments,
      products,
      dateFrom,
      dateTo,
    ],
  );

  const profitSummary = useMemo(() => {
    const feeExpense = staffFeeBreakdown?.totals.grandTotalFee ?? 0;
    return calculateProfitSummary({
      transactions: paidTx,
      treatments,
      products,
      staffFeeExpense: feeExpense,
    });
  }, [paidTx, treatments, products, staffFeeBreakdown]);

  const performerProfitRows = useMemo(
    () =>
      calculatePerformerProfitSummary({
        doctors,
        nurses,
        admins,
        transactions: paidTx,
        treatments,
        products,
        staffFeeRows: staffFeeBreakdown?.rows ?? [],
      }),
    [doctors, nurses, admins, paidTx, treatments, products, staffFeeBreakdown],
  );

  const plComponentRows = useMemo(() => {
    const rev = profitSummary.netRevenue || 1;
    const pct = (val: number) => `${((val / rev) * 100).toFixed(1)}%`;
    return [
      { id: 'pl-1', name: 'Penjualan Kotor (Treatment + Produk)', group: 'Pendapatan', amount: profitSummary.grossSales, share: pct(profitSummary.grossSales) },
      { id: 'pl-2', name: 'Potongan Diskon Transaksi', group: 'Pengurang Pendapatan', amount: -profitSummary.discountTotal, share: pct(profitSummary.discountTotal) },
      { id: 'pl-3', name: 'Biaya Opsional / Tambahan', group: 'Pendapatan Lain', amount: profitSummary.additionalFeeTotal, share: pct(profitSummary.additionalFeeTotal) },
      { id: 'pl-4', name: 'Pendapatan Bersih (Net Revenue)', group: 'Subtotal Pendapatan', amount: profitSummary.netRevenue, share: '100.0%' },
      { id: 'pl-5', name: 'HPP / Harga Modal Treatment', group: 'Harga Pokok (HPP)', amount: -profitSummary.treatmentCostTotal, share: pct(profitSummary.treatmentCostTotal) },
      { id: 'pl-6', name: 'HPP / Harga Modal Produk Skincare', group: 'Harga Pokok (HPP)', amount: -profitSummary.productCostTotal, share: pct(profitSummary.productCostTotal) },
      { id: 'pl-7', name: 'Pemakaian Bahan Habis Pakai (BHP)', group: 'Harga Pokok (HPP)', amount: -profitSummary.bhpCostTotal, share: pct(profitSummary.bhpCostTotal) },
      { id: 'pl-8', name: 'HPP Biaya Opsional', group: 'Harga Pokok (HPP)', amount: -profitSummary.additionalFeeCostTotal, share: pct(profitSummary.additionalFeeCostTotal) },
      { id: 'pl-9', name: 'Keuntungan Kotor (Gross Profit)', group: 'Laba Kotor', amount: profitSummary.grossProfit, share: `${profitSummary.grossMarginPct}%` },
      { id: 'pl-10', name: 'Beban Fee & Gaji Karyawan (Dokter/Perawat/Admin)', group: 'Beban Operasional SDM', amount: -profitSummary.staffFeeExpense, share: pct(profitSummary.staffFeeExpense) },
      { id: 'pl-11', name: 'Keuntungan Bersih (Net Profit)', group: 'Laba Bersih Akhir', amount: profitSummary.netProfit, share: `${profitSummary.netMarginPct}%` },
    ];
  }, [profitSummary]);

  const dailyPlSeries = useMemo(() => {
    const byDay = new Map<string, { date: string; revenue: number; totalHpp: number; grossProfit: number }>();
    const tMap = new Map(treatments.map((t) => [t.id, t.cost_price ?? 0]));
    const pMap = new Map(products.map((p) => [p.id, p.cost_price ?? 0]));

    for (const tx of paidTx) {
      const day = tx.transaction_datetime.slice(0, 10);
      const cur = byDay.get(day) ?? { date: day, revenue: 0, totalHpp: 0, grossProfit: 0 };
      const itemCost =
        (tx.item_cost_total ?? 0) > 0
          ? tx.item_cost_total
          : sumMoney(
              tx.items.map((it) =>
                it.line_cost_total && it.line_cost_total > 0
                  ? it.line_cost_total
                  : (it.item_type === 'treatment'
                      ? (tMap.get(it.reference_id) ?? 0)
                      : (pMap.get(it.reference_id) ?? 0)) * it.qty,
              ),
            );
      const txHpp = itemCost + tx.bhp_cost_total;
      cur.revenue += tx.grand_total;
      cur.totalHpp += txHpp;
      cur.grossProfit = cur.revenue - cur.totalHpp;
      byDay.set(day, cur);
    }

    return Array.from(byDay.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({ ...d, label: formatDateWIB(d.date) }));
  }, [paidTx, treatments, products]);

  const periodLabel = useMemo(() => {
    if (!dateFrom && !dateTo) return 'Semua Periode Tersedia';
    if (dateFrom && dateTo && dateFrom === dateTo) return formatDateWIB(dateFrom);
    return `${dateFrom ? formatDateWIB(dateFrom) : 'Awal'} s.d. ${dateTo ? formatDateWIB(dateTo) : 'Sekarang'}`;
  }, [dateFrom, dateTo]);

  const periodDetail = useMemo(() => {
    const days = countCalendarDays(dateFrom, dateTo);
    const presetName: Record<PeriodPreset, string> = {
      today: 'Harian (Hari Ini)',
      '7d': '7 Hari Terakhir',
      '30d': '30 Hari Terakhir',
      month: 'Bulan Berjalan (MTD)',
      all: 'Seluruh Riwayat Data',
      custom: 'Rentang Tanggal Kustom',
    };
    const baseName = presetName[preset];
    if (days !== null) {
      return `${baseName} (${days} hari kalender)`;
    }
    return baseName;
  }, [preset, dateFrom, dateTo]);

  const doctorLabel = useMemo(() => {
    if (role === 'doctor') {
      if (currentDoctor) {
        return `${currentDoctor.full_name} (${currentDoctor.specialization})`;
      }
      return preparedByName ? `${preparedByName} (Dokter Klinik)` : 'Dokter Aktif';
    }
    if (doctorFilter === 'ALL') {
      return nurses.length > 0
        ? `Semua Dokter & Perawat Klinik (${doctors.length} dokter, ${nurses.length} perawat)`
        : `Semua Dokter Klinik (${doctors.length} dokter aktif)`;
    }
    if (doctorFilter.startsWith('nurse:')) {
      const nFound = nurseMap.get(doctorFilter.slice(6));
      if (!nFound) return 'Perawat Terpilih';
      return `${nFound.full_name} — Perawat (${nFound.shift})`;
    }
    const docId = doctorFilter.startsWith('doctor:') ? doctorFilter.slice(7) : doctorFilter;
    const found = doctorMap.get(docId);
    if (!found) return 'Dokter Terpilih';
    const parts = [found.full_name];
    if (found.specialization) parts.push(found.specialization);
    if (found.sip_number) parts.push(`SIP ${found.sip_number}`);
    return parts.join(' — ');
  }, [role, currentDoctor, preparedByName, doctorFilter, doctors.length, nurses.length, doctorMap, nurseMap]);

  const paymentMethodLabel = PAYMENT_METHOD_LABELS[paymentFilter];
  const preparedBy = useMemo(
    () => `${preparedByName ?? 'Admin Klinik'} (${ROLE_LABELS[role]})`,
    [preparedByName, role],
  );

  // Build dynamic Export Payload matching the active report tab
  const exportPayload = useMemo<ReportExportPayload>(() => {
    const generatedAt = formatDateTimeWIB(new Date());
    const dateSlug = todayWib.replace(/-/g, '');
    const tabCodeMap: Record<ReportTab, string> = {
      overview: 'RINGKASAN',
      sales: 'PENJUALAN',
      treatments: 'TREATMENT',
      inventory: 'INVENTORY',
      profit_loss: 'LABARUGI',
      cashflow: 'ARUSKAS',
    };
    const reportCode = `RPT-${tabCodeMap[activeTab]}-${dateSlug}`;
    const baseMeta = {
      reportCode,
      periodLabel,
      periodDetail,
      doctorLabel,
      paymentMethodLabel,
      preparedBy,
      generatedAt,
      logoUrl: '/images/blossome-logo.jpg',
    };

    if (activeTab === 'sales') {
      const topDoc = doctorPerformance[0];
      return {
        ...baseMeta,
        title: 'Laporan Penjualan & Transaksi Klinik',
        subtitle: 'Rincian omzet faktur, diskon, biaya opsional, dan metode pembayaran pasien',
        purpose: `Menyajikan evaluasi detail pendapatan penjualan serta volume faktur klinik untuk ${doctorLabel} pada periode ${periodLabel} guna keperluan rekonsiliasi kasir dan manajemen.`,
        scopeSummary: `${paidTx.length} faktur lunas (${filteredTx.length} total faktur) • ${doctorPerformance.length} kelompok dokter`,
        executiveNotes: [
          `Total omzet lunas mencapai ${formatIDR(summary.grossRevenue)} dari ${paidTx.length} faktur dengan rata-rata transaksi ${formatIDR(summary.avgTicket)}.`,
          topDoc
            ? `Kontributor pendapatan tertinggi adalah ${topDoc.name} sebesar ${formatIDR(topDoc.revenue)} (${topDoc.count} transaksi).`
            : 'Belum ada transaksi lunas yang tercatat pada filter periode dan dokter terpilih.',
          `Total potongan diskon sebesar ${formatIDR(summary.discountSum)} serta biaya tambahan ${formatIDR(summary.feeSum)}.`,
        ],
        kpis: [
          { label: 'Total Omzet (Lunas)', value: formatIDR(summary.grossRevenue), hint: `${paidTx.length} faktur lunas` },
          { label: 'Subtotal Layanan/Produk', value: formatIDR(summary.subtotalSum) },
          { label: 'Total Diskon', value: formatIDR(summary.discountSum) },
          { label: 'Rata-rata Transaksi', value: formatIDR(summary.avgTicket) },
        ],
        chartTitle: 'Kontribusi Omzet per Dokter',
        chartLegend: { primary: 'Omzet Lunas (IDR)' },
        chartBars: doctorPerformance.map((d) => ({
          label: d.name,
          value: d.revenue,
          formattedValue: formatIDR(d.revenue),
        })),
        headers: ['No. Invoice', 'Waktu (WIB)', 'Pasien', 'Dokter', 'Metode', 'Status', 'Grand Total'],
        rows: filteredTx.map((tx) => [
          tx.invoice_number,
          formatDateTimeWIB(tx.transaction_datetime),
          patientMap.get(tx.patient_id)?.full_name ?? 'Pasien',
          tx.doctor_id ? (doctorMap.get(tx.doctor_id)?.full_name ?? 'Dokter') : 'Walk-In',
          tx.payment_method.toUpperCase(),
          tx.payment_status === 'paid' ? 'Lunas' : 'Dibatalkan',
          formatIDR(tx.grand_total),
        ]),
      };
    }

    if (activeTab === 'treatments') {
      const topTrt = treatmentStats.items[0];
      const topCat = treatmentStats.categories[0];
      return {
        ...baseMeta,
        title: 'Laporan Performa Tindakan & Treatment',
        subtitle: 'Analisis volume tindakan medis, kontribusi kategori treatment, dan tingkat penyelesaian kunjungan',
        purpose: `Mengukur efektivitas layanan treatment serta utilisasi jadwal kunjungan untuk ${doctorLabel} selama periode ${periodLabel} sebagai dasar perencanaan layanan klinik.`,
        scopeSummary: `${summary.treatmentQty} tindakan • ${treatmentStats.items.length} jenis treatment • ${summary.totalApts} appointment`,
        executiveNotes: [
          `Total pendapatan treatment tercatat ${formatIDR(summary.treatmentRev)} dari ${summary.treatmentQty} tindakan medis.`,
          topTrt
            ? `Treatment paling diminati adalah ${topTrt.name} (${topTrt.qty} tindakan, omzet ${formatIDR(topTrt.revenue)}).`
            : 'Belum terdapat realisasi tindakan treatment pada filter yang dipilih.',
          `Tingkat penyelesaian kunjungan (completion rate) mencapai ${summary.completionRate}% (${summary.completedApts} dari ${summary.totalApts} kunjungan${topCat ? `; kategori utama: ${topCat.category}` : ''}).`,
        ],
        kpis: [
          { label: 'Omzet Treatment', value: formatIDR(summary.treatmentRev) },
          { label: 'Total Tindakan', value: `${summary.treatmentQty} tindakan` },
          { label: 'Total Appointment', value: `${summary.totalApts} kunjungan` },
          { label: 'Completion Rate', value: `${summary.completionRate}%` },
        ],
        chartTitle: 'Pendapatan per Kategori Treatment',
        chartLegend: { primary: 'Pendapatan Treatment (IDR)' },
        chartBars: treatmentStats.categories.map((c) => ({
          label: c.category,
          value: c.revenue,
          formattedValue: formatIDR(c.revenue),
        })),
        headers: ['Kode', 'Nama Treatment', 'Kategori', 'Qty', 'Omzet', 'Kontribusi'],
        rows: treatmentStats.items.map((t) => {
          const share =
            summary.treatmentRev > 0
              ? `${((t.revenue / summary.treatmentRev) * 100).toFixed(1)}%`
              : '0%';
          return [t.code, t.name, t.category, String(t.qty), formatIDR(t.revenue), share];
        }),
      };
    }

    if (activeTab === 'inventory') {
      const topBhp = inventoryStats.bhpRows[0];
      return {
        ...baseMeta,
        title: 'Laporan Produk Skincare & Pemakaian BHP',
        subtitle: 'Rekapitulasi penjualan produk ritel, konsumsi Bahan Habis Pakai, dan pengawasan batas stok',
        purpose: `Memantau perputaran stok produk skincare dan efisiensi biaya Bahan Habis Pakai (BHP) terkait tindakan ${doctorLabel} pada periode ${periodLabel}.`,
        scopeSummary: `${summary.productQty} produk terjual • ${inventoryStats.bhpRows.length} jenis BHP terpakai • ${inventoryStats.lowStockCount} stok menipis`,
        executiveNotes: [
          `Penjualan ritel skincare menghasilkan ${formatIDR(summary.productRev)} untuk ${summary.productQty} unit terjual.`,
          `Total beban pemakaian BHP tercatat ${formatIDR(summary.bhpCostSum)}${topBhp ? ` (tertinggi: ${topBhp.name} sebesar ${formatIDR(topBhp.cost)})` : ''}.`,
          `Terdapat ${inventoryStats.lowStockCount} produk berada di batas atau di bawah stok minimum yang perlu perhatian pengadaan.`,
        ],
        kpis: [
          { label: 'Omzet Produk', value: formatIDR(summary.productRev) },
          { label: 'Produk Terjual', value: `${summary.productQty} unit` },
          { label: 'Total Beban BHP', value: formatIDR(summary.bhpCostSum) },
          { label: 'Produk Stok Menipis', value: `${inventoryStats.lowStockCount} item` },
        ],
        chartTitle: 'Beban Pemakaian BHP Tertinggi',
        chartLegend: { primary: 'Biaya BHP (IDR)' },
        chartBars: inventoryStats.bhpRows.slice(0, 8).map((b) => ({
          label: b.name,
          value: b.cost,
          formattedValue: formatIDR(b.cost),
        })),
        headers: ['SKU', 'Nama Produk', 'Kategori', 'Terjual', 'Omzet', 'Sisa Stok'],
        rows: inventoryStats.productRows.map((p) => [
          p.sku,
          p.name,
          p.category,
          String(p.qtySold),
          formatIDR(p.revenue),
          `${p.stockQty} ${p.unit}`,
        ]),
      };
    }

    if (activeTab === 'profit_loss') {
      const docFee = staffFeeBreakdown
        ? sumMoney(
            staffFeeBreakdown.rows
              .filter((r) => r.staffRole === 'doctor')
              .map((r) => r.totalFee),
          )
        : 0;
      const nurseFee = staffFeeBreakdown
        ? sumMoney(
            staffFeeBreakdown.rows
              .filter((r) => r.staffRole === 'nurse')
              .map((r) => r.totalFee),
          )
        : 0;
      const adminFee = staffFeeBreakdown
        ? sumMoney(
            staffFeeBreakdown.rows
              .filter((r) => r.staffRole === 'admin')
              .map((r) => r.totalFee),
          )
        : 0;
      return {
        ...baseMeta,
        reportCode: `RPT-LABARUGI-${dateSlug}`,
        title: 'Laporan Laba Rugi (Gross Profit & Net Profit)',
        subtitle:
          'Analisis omzet bersih, harga pokok penjualan (modal treatment, produk & BHP), beban fee karyawan, hingga laba bersih',
        purpose: `Menyajikan perhitungan keuntungan kotor (gross profit) dan keuntungan bersih (net profit) setelah dikurangi seluruh harga modal (HPP) dan beban fee karyawan untuk ${doctorLabel} pada periode ${periodLabel}.`,
        scopeSummary: `${paidTx.length} faktur lunas • Margin kotor ${profitSummary.grossMarginPct}% • Margin bersih ${profitSummary.netMarginPct}%`,
        executiveNotes: [
          `Omzet bersih ${formatIDR(profitSummary.netRevenue)} dikurangi Total HPP ${formatIDR(profitSummary.totalHpp)} menghasilkan Keuntungan Kotor ${formatIDR(profitSummary.grossProfit)} (${profitSummary.grossMarginPct}%).`,
          `Total beban kompensasi karyawan (Dokter ${formatIDR(docFee)}, Perawat ${formatIDR(nurseFee)}, Admin ${formatIDR(adminFee)}) berjumlah ${formatIDR(profitSummary.staffFeeExpense)}.`,
          `Keuntungan Bersih (Net Profit) periode terpilih tercatat sebesar ${formatIDR(profitSummary.netProfit)} (${profitSummary.netMarginPct}% dari omzet bersih).`,
        ],
        kpis: [
          { label: 'Omzet Bersih', value: formatIDR(profitSummary.netRevenue), hint: `${paidTx.length} faktur` },
          { label: 'Total HPP (Modal+BHP)', value: formatIDR(profitSummary.totalHpp), hint: `BHP: ${formatIDR(profitSummary.bhpCostTotal)}` },
          { label: 'Keuntungan Kotor', value: formatIDR(profitSummary.grossProfit), hint: `Margin ${profitSummary.grossMarginPct}%` },
          { label: 'Keuntungan Bersih', value: formatIDR(profitSummary.netProfit), hint: `Pasca Fee (${profitSummary.netMarginPct}%)` },
        ],
        chartTitle: 'Tren Omzet vs HPP Harian',
        chartLegend: { primary: 'Omzet Bersih (IDR)', secondary: 'Total HPP (IDR)' },
        chartBars: dailyPlSeries.slice(-10).map((d) => ({
          label: d.label,
          value: d.revenue,
          secondaryValue: d.totalHpp,
          formattedValue: formatIDR(d.revenue),
        })),
        headers: ['Komponen Laporan Laba Rugi', 'Kategori', 'Nominal', '% dari Omzet'],
        rows: plComponentRows.map((r) => [
          r.name,
          r.group,
          r.amount < 0 ? `-${formatIDR(Math.abs(r.amount))}` : formatIDR(r.amount),
          r.share,
        ]),
      };
    }

    if (activeTab === 'cashflow') {
      return {
        ...baseMeta,
        title: 'Laporan Arus Kas Operasional Klinik',
        subtitle: 'Jurnal kas masuk pembayaran pasien berbanding beban langsung Bahan Habis Pakai',
        purpose: `Memberikan rincian mutasi arus kas masuk dan keluar BHP pada periode ${periodLabel} (filter dokter tampilan: ${doctorLabel}) untuk audit keuangan klinik.`,
        scopeSummary: `${filteredCashflow.length} entri jurnal kas • Rasio beban BHP ${cashflowMetrics.ratio}%`,
        executiveNotes: [
          `Total kas masuk (inflow) tercatat ${formatIDR(cashflowMetrics.inflow)} dengan arus kas keluar BHP ${formatIDR(cashflowMetrics.outflow)}.`,
          `Surplus arus kas operasional bersih setelah beban BHP adalah sebesar ${formatIDR(cashflowMetrics.net)}.`,
          `Rasio biaya BHP terhadap kas masuk berada pada angka ${cashflowMetrics.ratio}%.`,
        ],
        kpis: [
          { label: 'Total Inflow', value: formatIDR(cashflowMetrics.inflow) },
          { label: 'Total Outflow BHP', value: formatIDR(cashflowMetrics.outflow) },
          { label: 'Arus Kas Bersih', value: formatIDR(cashflowMetrics.net) },
          { label: 'Rasio Beban BHP', value: `${cashflowMetrics.ratio}%` },
        ],
        chartTitle: 'Tren Inflow vs Beban BHP Harian',
        chartLegend: { primary: 'Inflow Kas (IDR)', secondary: 'Beban BHP (IDR)' },
        chartBars: cashflowDailySeries.slice(-10).map((d) => ({
          label: d.label,
          value: d.inflow,
          secondaryValue: d.bhpOutflow,
          formattedValue: formatIDR(d.inflow),
        })),
        headers: ['Waktu (WIB)', 'Jenis Arus Kas', 'Metode', 'Keterangan', 'Nominal'],
        rows: filteredCashflow.map((c) => [
          formatDateTimeWIB(c.entry_datetime),
          c.flow_type === 'inflow'
            ? 'Inflow'
            : c.flow_type === 'outflow_staff_fee'
              ? 'Outflow Fee Karyawan'
              : 'Outflow BHP',
          c.payment_method ? c.payment_method.toUpperCase() : '-',
          c.description ?? '-',
          `${c.flow_type === 'inflow' ? '+' : '-'}${formatIDR(c.amount)}`,
        ]),
      };
    }

    // overview
    return {
      ...baseMeta,
      title: 'Ringkasan Laporan Eksekutif Klinik',
      subtitle: 'Ikhtisar kinerja penjualan, layanan treatment, produk skincare, dan beban BHP',
      purpose: `Menyajikan gambaran menyeluruh performa operasional dan keuangan klinik untuk ${doctorLabel} sepanjang periode ${periodLabel} agar pengambil keputusan memahami tren klinik secara cepat.`,
      scopeSummary: `${paidTx.length} faktur lunas • ${summary.treatmentQty} tindakan • ${summary.productQty} produk • ${summary.totalApts} kunjungan`,
      executiveNotes: [
        `Omzet kotor tercatat ${formatIDR(summary.grossRevenue)} dengan margin bersih pasca beban BHP sebesar ${formatIDR(summary.netRevenue)}.`,
        `Komposisi volume meliputi ${summary.treatmentQty} tindakan treatment (${formatIDR(summary.treatmentRev)}) dan ${summary.productQty} produk skincare (${formatIDR(summary.productRev)}).`,
        `Rasio penyelesaian appointment berada pada ${summary.completionRate}% (${summary.completedApts} dari ${summary.totalApts} kunjungan).`,
      ],
      kpis: [
        { label: 'Total Omzet (Lunas)', value: formatIDR(summary.grossRevenue), hint: `Net: ${formatIDR(summary.netRevenue)}` },
        { label: 'Transaksi Lunas', value: `${paidTx.length} faktur`, hint: `Avg: ${formatIDR(summary.avgTicket)}` },
        { label: 'Treatment & Produk', value: `${summary.treatmentQty} / ${summary.productQty}`, hint: 'Tindakan / Produk' },
        { label: 'Completion Appointment', value: `${summary.completionRate}%`, hint: `${summary.completedApts} selesai` },
      ],
      chartTitle: 'Tren Omzet & Beban BHP Harian',
      chartLegend: { primary: 'Omzet Harian (IDR)', secondary: 'Beban BHP (IDR)' },
      chartBars: dailySeries.slice(-10).map((d) => ({
        label: d.label,
        value: d.inflow,
        secondaryValue: d.bhpOutflow,
        formattedValue: formatIDR(d.inflow),
      })),
      headers: ['Tanggal', 'Jumlah Faktur', 'Pendapatan Masuk', 'Beban BHP', 'Margin Bersih'],
      rows: dailySeries.map((d) => [
        d.label,
        String(d.count),
        formatIDR(d.inflow),
        formatIDR(d.bhpOutflow),
        formatIDR(Math.max(0, d.inflow - d.bhpOutflow)),
      ]),
    };
  }, [
    activeTab,
    todayWib,
    periodLabel,
    periodDetail,
    doctorLabel,
    paymentMethodLabel,
    preparedBy,
    summary,
    paidTx.length,
    filteredTx,
    doctorPerformance,
    patientMap,
    doctorMap,
    treatmentStats,
    inventoryStats,
    cashflowMetrics,
    cashflowDailySeries,
    filteredCashflow,
    dailySeries,
    profitSummary,
    staffFeeBreakdown,
    dailyPlSeries,
    plComponentRows,
  ]);

  const handleExport = async (kind: 'csv' | 'jpg' | 'pdf') => {
    const docSlug =
      role === 'doctor' || doctorFilter !== 'ALL'
        ? (doctorLabel.split('—')[0] ?? 'dokter')
            .replace(/[^a-z0-9]+/gi, '-')
            .replace(/^-|-$/g, '')
            .toLowerCase()
            .slice(0, 28)
        : 'semua-dokter';
    const rangeSlug =
      dateFrom || dateTo ? `${dateFrom || 'awal'}_sd_${dateTo || 'sekarang'}` : 'semua-periode';
    const fileStem = `blossome-laporan-${activeTab}-${docSlug}-${rangeSlug}`;

    if (kind === 'csv') {
      downloadReportCsv(exportPayload, fileStem);
      pushToast('Laporan CSV detail berhasil diunduh.', 'success');
      return;
    }

    setExporting(kind);
    try {
      if (kind === 'jpg') {
        await exportReportAsJpg(exportPayload, fileStem);
        pushToast('Laporan JPG detail berhasil diunduh.', 'success');
      } else {
        await exportReportAsPdf(exportPayload, fileStem);
        pushToast('Laporan PDF detail berhasil diunduh.', 'success');
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : `Gagal mengekspor ${kind.toUpperCase()}.`,
        'error',
      );
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Collapsible Filter & Direct Export Toolbar (Non-sticky in PWA/Mobile) */}
      <CollapsibleFilterBar
        label="Filter Laporan"
        activeCount={
          (doctorFilter !== 'ALL' ? 1 : 0) +
          (paymentFilter !== 'ALL' ? 1 : 0) +
          (preset !== 'month' ? 1 : 0)
        }
        summaryText={periodLabel}
        actions={
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => void handleExport('csv')}>
              <FileSpreadsheet className="h-3.5 w-3.5 text-accent" />
              <span className="hidden sm:inline">CSV</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={exporting === 'jpg'}
              onClick={() => void handleExport('jpg')}
            >
              <ImageIcon className="h-3.5 w-3.5 text-accent" />
              <span className="hidden sm:inline">JPG</span>
            </Button>
            <Button
              size="sm"
              loading={exporting === 'pdf'}
              onClick={() => void handleExport('pdf')}
            >
              <FileDown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">PDF</span>
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-subtle/80 border border-hairline p-1 gap-0.5 flex-wrap">
            {(
              [
                ['today', 'Hari Ini'],
                ['7d', '7 Hari'],
                ['30d', '30 Hari'],
                ['month', 'Bulan Ini'],
                ['all', 'Semua'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-medium luxury-transition',
                  preset === key
                    ? 'bg-accent text-accent-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-xs flex-wrap">
            <input
              type="date"
              aria-label="Dari tanggal"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPreset('custom');
              }}
              className="bg-canvas text-ink-primary border border-hairline rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-accent"
            />
            <span className="text-ink-muted">–</span>
            <input
              type="date"
              aria-label="Sampai tanggal"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPreset('custom');
              }}
              className="bg-canvas text-ink-primary border border-hairline rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-accent"
            />
          </div>

          {role !== 'doctor' && (
            <select
              aria-label="Filter penangan dokter atau perawat"
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="bg-canvas text-ink-primary border border-hairline rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-accent"
            >
              <option value="ALL">Semua Dokter &amp; Perawat</option>
              <optgroup label="Dokter">
                {doctors.map((d) => (
                  <option key={d.id} value={`doctor:${d.id}`}>
                    {d.full_name}
                  </option>
                ))}
              </optgroup>
              {nurses.length > 0 && (
                <optgroup label="Perawat">
                  {nurses.map((n) => (
                    <option key={n.id} value={`nurse:${n.id}`}>
                      {n.full_name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}

          <select
            aria-label="Filter metode bayar"
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as 'ALL' | PaymentMethod)}
            className="bg-canvas text-ink-primary border border-hairline rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-accent"
          >
            <option value="ALL">Semua Metode</option>
            <option value="cash">Tunai</option>
            <option value="transfer">Transfer</option>
            <option value="qris">QRIS</option>
          </select>
        </div>
      </CollapsibleFilterBar>

      {/* Official Report Export Context Summary Bar */}
      <div className="bg-surface border border-hairline rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo variant="mark" size="sm" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink-primary truncate">
                {exportPayload.title}
              </span>
              <Badge tone="accent">{exportPayload.reportCode}</Badge>
            </div>
            <p className="text-[11px] text-ink-muted truncate mt-0.5">
              Periode: <span className="text-ink-primary font-medium">{periodLabel}</span> ({periodDetail}) • Dokter:{' '}
              <span className="text-ink-primary font-medium">{doctorLabel}</span> • Metode:{' '}
              <span className="text-ink-primary font-medium">{paymentMethodLabel}</span>
            </p>
          </div>
        </div>
        <p className="text-[11px] text-ink-muted shrink-0">
          Penyusun: <span className="text-ink-secondary font-medium">{preparedBy}</span>
        </p>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6 animate-tab-enter">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-2 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Total Omzet (Lunas)
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-ink-primary">
                {formatIDR(summary.grossRevenue)}
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                {canReadCost
                  ? `Keuntungan kotor: ${formatIDR(profitSummary.grossProfit)} (${profitSummary.grossMarginPct}%)`
                  : `Margin pasca BHP: ${formatIDR(summary.netRevenue)}`}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-2 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Volume Transaksi
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-ink-primary">
                {paidTx.length} <span className="text-base font-normal text-ink-muted">faktur</span>
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                {canReadCost
                  ? `Laba bersih pasca fee: ${formatIDR(profitSummary.netProfit)}`
                  : `Rata-rata: ${formatIDR(summary.avgTicket)}`}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-2 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Treatment &amp; Produk
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-ink-primary">
                {summary.treatmentQty}{' '}
                <span className="text-sm font-normal text-ink-muted">
                  tindakan • {summary.productQty} produk
                </span>
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                Treatment {formatIDR(summary.treatmentRev)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-2 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Completion Appointment
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-ink-primary">
                {summary.completionRate}%
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                {summary.completedApts} selesai dari {summary.totalApts} kunjungan
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 bg-surface border border-hairline rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-semibold text-ink-primary">
                    Tren Pendapatan vs Beban BHP Harian
                  </h2>
                  <p className="text-xs text-ink-muted">Periode: {periodLabel}</p>
                </div>
                <Badge tone="accent">Harian (WIB)</Badge>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                    />
                    <Tooltip
                      formatter={(value: number) => formatIDR(value)}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid rgba(128,128,128,0.2)',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="inflow"
                      name="Omzet Masuk"
                      stroke="#A6824B"
                      fill="rgba(166, 130, 75, 0.22)"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="bhpOutflow"
                      name="Beban BHP"
                      stroke="#2D6A54"
                      fill="rgba(45, 106, 84, 0.16)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 bg-surface border border-hairline rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-ink-primary">
                  Proporsi Kanal Pembayaran
                </h2>
                <p className="text-xs text-ink-muted">Distribusi omzet lunas per metode</p>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {paymentBreakdown.map((entry, index) => (
                        <Cell
                          key={entry.key}
                          fill={CHART_PALETTE[index % CHART_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: number) => formatIDR(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 text-xs pt-2 border-t border-hairline">
                {paymentBreakdown.map((p, idx) => (
                  <div key={p.key} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-ink-secondary">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                      />
                      {p.name}
                    </span>
                    <span className="font-semibold tabular-nums">{formatIDR(p.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SALES */}
      {activeTab === 'sales' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Subtotal Item</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1">
                {formatIDR(summary.subtotalSum)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Biaya Tambahan</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1">
                {formatIDR(summary.feeSum)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Total Diskon</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1 text-emerald-700 dark:text-emerald-300">
                -{formatIDR(summary.discountSum)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Grand Total Lunas</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1 text-accent">
                {formatIDR(summary.grossRevenue)}
              </p>
            </div>
          </div>

          <div className="bg-surface border border-hairline rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink-primary">
                Kontribusi Penjualan per Dokter
              </h2>
              <p className="text-xs text-ink-muted prose-justify">
                Akumulasi nilai faktur lunas berdasarkan dokter penanggung jawab
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={doctorPerformance} layout="vertical" margin={{ left: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value: number) => formatIDR(value)} />
                  <Bar dataKey="revenue" name="Omzet" fill="#A6824B" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <DataTable
            data={filteredTx}
            keyExtractor={(tx) => tx.id}
            searchPlaceholder="Cari invoice atau nama pasien..."
            searchMatcher={(tx, q) =>
              tx.invoice_number.toLowerCase().includes(q) ||
              (patientMap.get(tx.patient_id)?.full_name.toLowerCase().includes(q) ?? false)
            }
            columns={[
              {
                key: 'inv',
                header: 'No. Invoice',
                render: (tx) => (
                  <div>
                    <p className="font-mono text-xs font-semibold">{tx.invoice_number}</p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      {formatDateTimeWIB(tx.transaction_datetime)}
                    </p>
                  </div>
                ),
              },
              {
                key: 'patient',
                header: 'Pasien',
                render: (tx) => (
                  <span className="text-xs font-medium">
                    {patientMap.get(tx.patient_id)?.full_name ?? 'Pasien'}
                  </span>
                ),
              },
              {
                key: 'doctor',
                header: 'Dokter',
                render: (tx) => (
                  <span className="text-xs text-ink-secondary">
                    {tx.doctor_id ? (doctorMap.get(tx.doctor_id)?.full_name ?? 'Dokter') : 'Walk-In'}
                  </span>
                ),
              },
              {
                key: 'method',
                header: 'Metode & Status',
                render: (tx) => (
                  <div className="flex gap-1.5">
                    <Badge tone="neutral">{tx.payment_method.toUpperCase()}</Badge>
                    <Badge tone={tx.payment_status === 'paid' ? 'success' : 'danger'}>
                      {tx.payment_status === 'paid' ? 'Lunas' : 'Batal'}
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
            ]}
          />
        </div>
      )}

      {/* TAB 3: TREATMENTS */}
      {activeTab === 'treatments' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            {(
              [
                ['booked', 'Booking'],
                ['checked_in', 'Check-In'],
                ['in_treatment', 'Treatment'],
                ['awaiting_payment', 'Siap Bayar'],
                ['completed', 'Closed Bill'],
                ['cancelled', 'Batal / No-Show'],
              ] as const
            ).map(([status, label]) => {
              const count =
                status === 'cancelled'
                  ? filteredAppointments.filter(
                      (a) => a.status === 'cancelled' || a.status === 'no_show',
                    ).length
                  : filteredAppointments.filter((a) => a.status === status).length;
              return (
                <div key={status} className="bg-surface border border-hairline rounded-2xl p-4">
                  <p className="text-[11px] uppercase tracking-[0.1em] text-ink-muted">{label}</p>
                  <p className="font-display text-2xl font-semibold tabular-nums mt-1">{count}</p>
                </div>
              );
            })}
          </div>

          <div className="bg-surface border border-hairline rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink-primary">
                Pendapatan per Kategori Treatment
              </h2>
              <p className="text-xs text-ink-muted prose-justify">
                Perbandingan performa layanan klinis berdasarkan kategori treatment
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={treatmentStats.categories}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip formatter={(value: number) => formatIDR(value)} />
                  <Bar dataKey="revenue" name="Omzet" fill="#2D6A54" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <DataTable
            data={treatmentStats.items}
            keyExtractor={(t) => t.id}
            searchPlaceholder="Cari kode, nama treatment, atau kategori..."
            searchMatcher={(t, q) =>
              t.name.toLowerCase().includes(q) ||
              t.code.toLowerCase().includes(q) ||
              t.category.toLowerCase().includes(q)
            }
            columns={[
              { key: 'code', header: 'Kode', render: (t) => <span className="font-mono text-xs">{t.code}</span> },
              { key: 'name', header: 'Treatment', render: (t) => <span className="font-semibold">{t.name}</span> },
              { key: 'cat', header: 'Kategori', render: (t) => <Badge tone="accent">{t.category}</Badge> },
              { key: 'qty', header: 'Tindakan', align: 'center', render: (t) => <span className="tabular-nums font-medium">{t.qty}</span> },
              {
                key: 'rev',
                header: 'Omzet',
                align: 'right',
                render: (t) => <span className="font-semibold tabular-nums">{formatIDR(t.revenue)}</span>,
              },
              {
                key: 'share',
                header: 'Kontribusi',
                align: 'right',
                render: (t) => (
                  <span className="text-xs text-ink-secondary tabular-nums">
                    {summary.treatmentRev > 0
                      ? `${((t.revenue / summary.treatmentRev) * 100).toFixed(1)}%`
                      : '0%'}
                  </span>
                ),
              },
            ]}
          />

          <div className="space-y-2">
            <div>
              <h3 className="font-display text-lg font-semibold text-ink-primary">
                Kinerja Tindakan per Penangan (Dokter / Perawat)
              </h3>
              <p className="text-xs text-ink-muted prose-justify">
                Volume treatment dan omzet yang ditangani masing-masing tenaga klinis
              </p>
            </div>
            <DataTable
              data={performerProfitRows.filter((p) => p.treatmentQty > 0)}
              keyExtractor={(p) => `${p.staffRole}:${p.staffId}`}
              searchPlaceholder="Cari nama dokter atau perawat..."
              searchMatcher={(p, q) =>
                p.staffName.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q)
              }
              columns={[
                {
                  key: 'staff',
                  header: 'Penangan',
                  render: (p) => (
                    <div>
                      <p className="font-semibold text-ink-primary">{p.staffName}</p>
                      <p className="text-[11px] text-ink-muted">{p.subtitle}</p>
                    </div>
                  ),
                },
                {
                  key: 'role',
                  header: 'Peran',
                  render: (p) => (
                    <Badge tone={p.staffRole === 'doctor' ? 'accent' : 'neutral'}>
                      {p.staffRole === 'doctor'
                        ? 'Dokter'
                        : p.staffRole === 'nurse'
                          ? 'Perawat'
                          : 'Admin'}
                    </Badge>
                  ),
                },
                {
                  key: 'qty',
                  header: 'Tindakan',
                  align: 'center',
                  render: (p) => <span className="tabular-nums font-semibold">{p.treatmentQty}</span>,
                },
                {
                  key: 'tx',
                  header: 'Faktur',
                  align: 'center',
                  render: (p) => <span className="tabular-nums">{p.transactionCount}</span>,
                },
                {
                  key: 'trtRev',
                  header: 'Omzet Treatment',
                  align: 'right',
                  render: (p) => (
                    <span className="font-semibold tabular-nums">
                      {formatIDR(p.treatmentRevenue)}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </div>
      )}

      {/* TAB 4: INVENTORY (PRODUCTS & BHP) */}
      {activeTab === 'inventory' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Omzet Produk</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1">
                {formatIDR(summary.productRev)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Produk Terjual</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1">
                {summary.productQty} unit
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Total Beban BHP</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1">
                {formatIDR(summary.bhpCostSum)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Stok Menipis</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1 text-rose-600">
                {inventoryStats.lowStockCount} item
              </p>
            </div>
          </div>

          <div className="bg-surface border border-hairline rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink-primary">
                Beban Pemakaian BHP Tertinggi
              </h2>
              <p className="text-xs text-ink-muted prose-justify">
                Total biaya operasional Bahan Habis Pakai berdasarkan transaksi periode terpilih
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={inventoryStats.bhpRows.slice(0, 8)} layout="vertical" margin={{ left: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value: number) => formatIDR(value)} />
                  <Bar dataKey="cost" name="Beban BHP" fill="#8B4E56" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <DataTable
            data={inventoryStats.productRows}
            keyExtractor={(p) => p.id}
            searchPlaceholder="Cari SKU, nama produk, atau kategori..."
            searchMatcher={(p, q) =>
              p.sku.toLowerCase().includes(q) ||
              p.name.toLowerCase().includes(q) ||
              p.category.toLowerCase().includes(q)
            }
            columns={[
              { key: 'sku', header: 'SKU', render: (p) => <span className="font-mono text-xs">{p.sku}</span> },
              { key: 'name', header: 'Produk Skincare', render: (p) => <span className="font-semibold">{p.name}</span> },
              { key: 'cat', header: 'Kategori', render: (p) => <Badge tone="neutral">{p.category}</Badge> },
              { key: 'sold', header: 'Terjual', align: 'center', render: (p) => <span className="tabular-nums font-medium">{p.qtySold}</span> },
              { key: 'rev', header: 'Omzet', align: 'right', render: (p) => <span className="font-semibold tabular-nums">{formatIDR(p.revenue)}</span> },
              {
                key: 'stock',
                header: 'Sisa Stok',
                align: 'right',
                render: (p) => (
                  <Badge tone={p.stockQty <= 0 ? 'danger' : p.stockQty <= p.minStock ? 'warning' : 'success'}>
                    {p.stockQty} {p.unit}
                  </Badge>
                ),
              },
            ]}
          />

          <DataTable
            data={inventoryStats.bhpStockRows}
            keyExtractor={(b) => b.id}
            searchPlaceholder="Cari kode atau nama bahan (BHP)..."
            searchMatcher={(b, q) =>
              b.code.toLowerCase().includes(q) || b.name.toLowerCase().includes(q)
            }
            columns={[
              { key: 'code', header: 'Kode BHP', render: (b) => <span className="font-mono text-xs">{b.code}</span> },
              { key: 'name', header: 'Bahan Habis Pakai', render: (b) => <span className="font-semibold">{b.name}</span> },
              { key: 'used', header: 'Terpakai', align: 'center', render: (b) => <span className="tabular-nums font-medium">{b.qtyUsed} {b.unit}</span> },
              { key: 'cost', header: 'Beban BHP', align: 'right', render: (b) => <span className="font-semibold tabular-nums">{formatIDR(b.cost)}</span> },
              {
                key: 'stock',
                header: 'Sisa Stok',
                align: 'right',
                render: (b) => (
                  <Badge tone={b.stockQty <= 0 ? 'danger' : b.stockQty <= b.minStock ? 'warning' : 'success'}>
                    {b.stockQty <= 0 ? 'Habis' : b.stockQty <= b.minStock ? `Menipis (${b.stockQty})` : `${b.stockQty} ${b.unit}`}
                  </Badge>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* TAB 5: PROFIT & LOSS (LABA RUGI & FEE KARYAWAN) */}
      {activeTab === 'profit_loss' && canReadCost && (
        <div className="space-y-6 animate-tab-enter">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-1.5 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Omzet Bersih (Net Revenue)
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-ink-primary">
                {formatIDR(profitSummary.netRevenue)}
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                Diskon {formatIDR(profitSummary.discountTotal)} • Tambahan {formatIDR(profitSummary.additionalFeeTotal)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-1.5 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Total Harga Modal (HPP + BHP)
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                {formatIDR(profitSummary.totalHpp)}
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                Modal item {formatIDR(profitSummary.treatmentCostTotal + profitSummary.productCostTotal)} • BHP {formatIDR(profitSummary.bhpCostTotal)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-1.5 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Keuntungan Kotor (Gross Profit)
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatIDR(profitSummary.grossProfit)}
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                Margin Kotor: {profitSummary.grossMarginPct}%
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-1.5 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Keuntungan Bersih (Net Profit)
              </p>
              <p
                className={cn(
                  'font-display text-3xl font-semibold tabular-nums',
                  profitSummary.netProfit >= 0
                    ? 'text-accent'
                    : 'text-rose-600 dark:text-rose-400',
                )}
              >
                {formatIDR(profitSummary.netProfit)}
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                Pasca Fee SDM {formatIDR(profitSummary.staffFeeExpense)} ({profitSummary.netMarginPct}%)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-surface border border-hairline rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-ink-primary">
                  Perbandingan Harian: Omzet vs Harga Modal vs Laba Kotor
                </h2>
                <p className="text-xs text-ink-muted">Periode: {periodLabel}</p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyPlSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                    />
                    <Tooltip formatter={(value: number) => formatIDR(value)} />
                    <Bar dataKey="revenue" name="Omzet Bersih" fill="#A6824B" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="totalHpp" name="Total HPP + BHP" fill="#8B4E56" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="grossProfit" name="Laba Kotor" fill="#2D6A54" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-surface border border-hairline rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-ink-primary">
                  Struktur Biaya Modal &amp; Beban Fee Karyawan
                </h2>
                <p className="text-xs text-ink-muted prose-justify">
                  Rincian HPP item, BHP, serta gaji net dan komisi Dokter, Perawat &amp; Admin
                </p>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between py-1.5 border-b border-hairline">
                  <span className="text-ink-muted">Modal Treatment (HPP)</span>
                  <span className="font-semibold tabular-nums">{formatIDR(profitSummary.treatmentCostTotal)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-hairline">
                  <span className="text-ink-muted">Modal Produk Skincare (HPP)</span>
                  <span className="font-semibold tabular-nums">{formatIDR(profitSummary.productCostTotal)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-hairline">
                  <span className="text-ink-muted">Pemakaian BHP Medis</span>
                  <span className="font-semibold tabular-nums">{formatIDR(profitSummary.bhpCostTotal)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-hairline">
                  <span className="text-ink-muted">Modal Biaya Tambahan</span>
                  <span className="font-semibold tabular-nums">{formatIDR(profitSummary.additionalFeeCostTotal)}</span>
                </div>
                {(['doctor', 'nurse', 'admin'] as const).map((sRole) => {
                  const totalRoleFee = sumMoney(
                    (staffFeeBreakdown?.rows ?? [])
                      .filter((r) => r.staffRole === sRole)
                      .map((r) => r.totalFee),
                  );
                  const roleTitle =
                    sRole === 'doctor' ? 'Fee Dokter' : sRole === 'nurse' ? 'Fee Perawat' : 'Fee Admin';
                  return (
                    <div key={sRole} className="flex justify-between py-1.5 border-b border-hairline">
                      <span className="text-ink-muted">{roleTitle} (Net + Komisi)</span>
                      <span className="font-semibold tabular-nums text-accent">{formatIDR(totalRoleFee)}</span>
                    </div>
                  );
                })}
                <div className="flex justify-between pt-2 text-sm font-semibold">
                  <span>Keuntungan Bersih Akhir</span>
                  <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatIDR(profitSummary.netProfit)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <DataTable
            data={plComponentRows}
            keyExtractor={(r) => r.id}
            searchPlaceholder="Cari komponen laba rugi..."
            searchMatcher={(r, q) =>
              r.name.toLowerCase().includes(q) || r.group.toLowerCase().includes(q)
            }
            columns={[
              {
                key: 'name',
                header: 'Komponen Laporan Laba Rugi',
                render: (r) => <span className="font-semibold">{r.name}</span>,
              },
              {
                key: 'group',
                header: 'Kelompok',
                render: (r) => <Badge tone="neutral">{r.group}</Badge>,
              },
              {
                key: 'amount',
                header: 'Nominal (IDR)',
                align: 'right',
                render: (r) => (
                  <span
                    className={cn(
                      'font-semibold tabular-nums',
                      r.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ink-primary',
                    )}
                  >
                    {r.amount < 0 ? `-${formatIDR(Math.abs(r.amount))}` : formatIDR(r.amount)}
                  </span>
                ),
              },
              {
                key: 'share',
                header: '% dari Omzet',
                align: 'right',
                render: (r) => <span className="text-xs tabular-nums">{r.share}</span>,
              },
            ]}
          />

          <div className="space-y-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink-primary">
                Pendapatan &amp; Laba per Penangan (Dokter, Perawat &amp; Admin)
              </h2>
              <p className="text-xs text-ink-muted prose-justify">
                Rincian omzet penjualan atas nama masing-masing penangan, harga modal (HPP + alokasi BHP), beban fee karyawan, hingga laba bersih
              </p>
            </div>
            <DataTable
              data={performerProfitRows}
              keyExtractor={(p) => `pl-${p.staffRole}:${p.staffId}`}
              searchPlaceholder="Cari nama dokter, perawat, atau admin..."
              searchMatcher={(p, q) =>
                p.staffName.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q)
              }
              columns={[
                {
                  key: 'staff',
                  header: 'Penangan',
                  render: (p) => (
                    <div>
                      <p className="font-semibold text-ink-primary">{p.staffName}</p>
                      <p className="text-[11px] text-ink-muted">{p.subtitle}</p>
                    </div>
                  ),
                },
                {
                  key: 'role',
                  header: 'Peran',
                  render: (p) => (
                    <Badge tone={p.staffRole === 'doctor' ? 'accent' : 'neutral'}>
                      {p.staffRole === 'doctor'
                        ? 'Dokter'
                        : p.staffRole === 'nurse'
                          ? 'Perawat'
                          : 'Admin'}
                    </Badge>
                  ),
                },
                {
                  key: 'rev',
                  header: 'Omzet Penjualan',
                  align: 'right',
                  render: (p) => (
                    <div className="text-right tabular-nums">
                      <p className="font-semibold">{formatIDR(p.totalRevenue)}</p>
                      <p className="text-[10px] text-ink-muted">
                        Trt {p.treatmentQty} • Prod {p.productQty}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'hpp',
                  header: 'HPP + BHP',
                  align: 'right',
                  render: (p) => <span className="tabular-nums text-ink-secondary">{formatIDR(p.totalHpp)}</span>,
                },
                {
                  key: 'gross',
                  header: 'Laba Kotor',
                  align: 'right',
                  render: (p) => (
                    <div className="text-right tabular-nums">
                      <p className="font-medium">{formatIDR(p.grossProfit)}</p>
                      <p className="text-[10px] text-ink-muted">{p.grossMarginPct}%</p>
                    </div>
                  ),
                },
                {
                  key: 'fee',
                  header: 'Fee Karyawan',
                  align: 'right',
                  render: (p) => <span className="tabular-nums text-accent font-medium">{formatIDR(p.staffFeeExpense)}</span>,
                },
                {
                  key: 'net',
                  header: 'Laba Bersih',
                  align: 'right',
                  render: (p) => (
                    <div className="text-right tabular-nums">
                      <p
                        className={cn(
                          'font-semibold',
                          p.netProfit >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400',
                        )}
                      >
                        {formatIDR(p.netProfit)}
                      </p>
                      <p className="text-[10px] text-ink-muted">{p.netMarginPct}%</p>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        </div>
      )}

      {/* TAB 6: CASHFLOW */}
      {activeTab === 'cashflow' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Total Inflow</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1 text-emerald-700 dark:text-emerald-300">
                {formatIDR(cashflowMetrics.inflow)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Total Outflow BHP</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1 text-amber-700 dark:text-amber-300">
                {formatIDR(cashflowMetrics.outflow)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Arus Kas Bersih</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1">
                {formatIDR(cashflowMetrics.net)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Rasio Beban BHP</p>
              <p className="font-display text-2xl font-semibold tabular-nums mt-1">
                {cashflowMetrics.ratio}%
              </p>
            </div>
          </div>

          <div className="bg-surface border border-hairline rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink-primary">
                Grafik Arus Kas Masuk vs Beban BHP
              </h2>
              <p className="text-xs text-ink-muted">Periode: {periodLabel}</p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={cashflowDailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip formatter={(value: number) => formatIDR(value)} />
                  <Area
                    type="monotone"
                    dataKey="inflow"
                    name="Inflow Pembayaran"
                    stroke="#A6824B"
                    fill="rgba(166, 130, 75, 0.22)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="bhpOutflow"
                    name="Outflow BHP"
                    stroke="#2D6A54"
                    fill="rgba(45, 106, 84, 0.16)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <DataTable
            data={filteredCashflow}
            keyExtractor={(c) => c.id}
            searchPlaceholder="Cari keterangan atau metode..."
            searchMatcher={(c, q) =>
              (c.description ?? '').toLowerCase().includes(q) ||
              (c.payment_method ?? '').toLowerCase().includes(q)
            }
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
                header: 'Jenis',
                render: (c) => (
                  <Badge tone={c.flow_type === 'inflow' ? 'success' : 'warning'}>
                    {c.flow_type === 'inflow'
                      ? 'Inflow'
                      : c.flow_type === 'outflow_staff_fee'
                        ? 'Outflow Fee Karyawan'
                        : 'Outflow BHP'}
                  </Badge>
                ),
              },
              {
                key: 'method',
                header: 'Metode',
                render: (c) => (
                  <span className="text-xs text-ink-secondary">
                    {c.payment_method ? c.payment_method.toUpperCase() : '-'}
                  </span>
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
        </div>
      )}
    </div>
  );
}
