'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarCheck2,
  PackageCheck,
  Wallet,
} from 'lucide-react';
import type {
  BhpItem,
  CashflowLedgerEntry,
  PatientDetail,
  Product,
  TransactionRecord,
} from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { formatIDR, sumMoney } from '@/lib/utils/currency';
import { formatDateTimeWIB, formatDateWIB, getTodayWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';

interface AdminDashboardProps {
  transactions: TransactionRecord[];
  cashflow: CashflowLedgerEntry[];
  appointments: AppointmentEnriched[];
  patients: PatientDetail[];
  products?: Product[];
  bhpItems?: BhpItem[];
}

export function AdminDashboard({
  transactions,
  cashflow,
  appointments,
  patients,
  products = [],
  bhpItems = [],
}: AdminDashboardProps) {
  const todayWib = getTodayWIB();
  const monthPrefix = todayWib.slice(0, 7);

  const metrics = useMemo(() => {
    const paidTx = transactions.filter((t) => t.payment_status === 'paid');
    const todayRevenue = sumMoney(
      paidTx
        .filter((t) => t.transaction_datetime.slice(0, 10) === todayWib)
        .map((t) => t.grand_total),
    );
    const monthRevenue = sumMoney(
      paidTx
        .filter((t) => t.transaction_datetime.slice(0, 7) === monthPrefix)
        .map((t) => t.grand_total),
    );

    const cashTotal = sumMoney(
      paidTx.filter((t) => t.payment_method === 'cash').map((t) => t.grand_total),
    );
    const transferTotal = sumMoney(
      paidTx.filter((t) => t.payment_method === 'transfer').map((t) => t.grand_total),
    );
    const qrisTotal = sumMoney(
      paidTx.filter((t) => t.payment_method === 'qris').map((t) => t.grand_total),
    );

    const totalBhpCost = sumMoney(
      cashflow
        .filter((c) => c.flow_type === 'outflow_bhp')
        .map((c) => c.amount),
    );

    const activeAppointments = appointments.filter(
      (a) =>
        a.appointment_date >= todayWib &&
        ['booked', 'checked_in', 'in_treatment', 'awaiting_payment'].includes(a.status),
    ).length;

    return {
      todayRevenue,
      monthRevenue,
      cashTotal,
      transferTotal,
      qrisTotal,
      totalBhpCost,
      activeAppointments,
      totalPatients: patients.length,
    };
  }, [transactions, cashflow, appointments, patients, todayWib, monthPrefix]);

  const cashflowChartData = useMemo(() => {
    const byDay = new Map<string, { date: string; inflow: number; bhpOutflow: number }>();
    for (const entry of cashflow) {
      const day = entry.entry_datetime.slice(0, 10);
      const current = byDay.get(day) ?? { date: day, inflow: 0, bhpOutflow: 0 };
      if (entry.flow_type === 'inflow') {
        current.inflow += entry.amount;
      } else {
        current.bhpOutflow += entry.amount;
      }
      byDay.set(day, current);
    }
    return Array.from(byDay.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((item) => ({
        ...item,
        label: formatDateWIB(item.date),
      }));
  }, [cashflow]);

  const popularTreatmentsData = useMemo(() => {
    const counts = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const tx of transactions) {
      if (tx.payment_status !== 'paid') continue;
      for (const item of tx.items) {
        if (item.item_type !== 'treatment') continue;
        const curr = counts.get(item.item_name_snapshot) ?? {
          name: item.item_name_snapshot,
          qty: 0,
          revenue: 0,
        };
        curr.qty += item.qty;
        curr.revenue += item.line_total;
        counts.set(item.item_name_snapshot, curr);
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [transactions]);

  const lowStockAlerts = useMemo(() => {
    const prods = products
      .filter((p) => p.stock_qty <= (p.min_stock ?? 5))
      .map((p) => ({
        key: `product:${p.id}`,
        code: p.sku,
        name: p.name,
        type: 'Produk' as const,
        stock: p.stock_qty,
        min: p.min_stock ?? 5,
        unit: p.unit,
      }));
    const bhps = bhpItems
      .filter((b) => b.stock_qty <= (b.min_stock ?? 10))
      .map((b) => ({
        key: `bhp:${b.id}`,
        code: b.code,
        name: b.name,
        type: 'BHP' as const,
        stock: b.stock_qty,
        min: b.min_stock ?? 10,
        unit: b.unit,
      }));
    return [...prods, ...bhps].sort((a, b) => a.stock - b.stock);
  }, [products, bhpItems]);

  return (
    <div className="space-y-6">
      {/* Asymmetric Editorial KPI Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 stagger-children">
        <div className="lg:col-span-5 bg-surface border border-hairline rounded-2xl p-6 flex flex-col justify-between space-y-5 luxury-card">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-ink-muted font-medium">
                Pendapatan Hari Ini (WIB)
              </p>
              <p className="font-display text-4xl font-semibold text-ink-primary tabular-nums mt-2">
                {formatIDR(metrics.todayRevenue)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-accent-soft text-accent">
              <Wallet className="h-5 w-5" strokeWidth={1.75} />
            </div>
          </div>

          <div className="pt-4 border-t border-hairline flex items-center justify-between text-xs">
            <span className="text-ink-secondary">Akumulasi Bulan Berjalan</span>
            <span className="font-semibold text-ink-primary tabular-nums">
              {formatIDR(metrics.monthRevenue)}
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4 stagger-children">
          <div className="bg-surface border border-hairline rounded-2xl p-5 flex flex-col justify-between luxury-card">
            <p className="text-xs font-medium text-ink-secondary">
              Breakdown Metode Bayar
            </p>
            <div className="space-y-2 mt-3 text-xs">
              <div className="flex justify-between">
                <span className="text-ink-muted">Tunai</span>
                <span className="font-semibold tabular-nums">
                  {formatIDR(metrics.cashTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Transfer</span>
                <span className="font-semibold tabular-nums">
                  {formatIDR(metrics.transferTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">QRIS</span>
                <span className="font-semibold tabular-nums">
                  {formatIDR(metrics.qrisTotal)}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-surface border border-hairline rounded-2xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-ink-secondary">Beban BHP Terpakai</p>
              <PackageCheck className="h-4 w-4 text-accent" strokeWidth={1.75} />
            </div>
            <p className="font-display text-2xl font-semibold text-ink-primary tabular-nums mt-3">
              {formatIDR(metrics.totalBhpCost)}
            </p>
          </div>

          <div className="bg-surface border border-hairline rounded-2xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-ink-secondary">Appointment Aktif</p>
              <CalendarCheck2 className="h-4 w-4 text-accent" strokeWidth={1.75} />
            </div>
            <p className="font-display text-3xl font-semibold text-ink-primary tabular-nums mt-3">
              {metrics.activeAppointments}
            </p>
            <p className="text-[11px] text-ink-muted mt-2">
              Dari {metrics.totalPatients} pasien terdaftar
            </p>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-surface border border-hairline rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-ink-primary">
              Tren Arus Kas
            </h2>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cashflowChartData}>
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
                  name="Pendapatan Masuk"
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

        <div className="lg:col-span-5 bg-surface border border-hairline rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink-primary">
              Treatment Terpopuler
            </h2>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={popularTreatmentsData} layout="vertical" margin={{ left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fontSize: 10 }}
                />
                <Tooltip
                  formatter={(value: number) => formatIDR(value)}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid rgba(128,128,128,0.2)',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="revenue"
                  name="Pendapatan"
                  fill="#A6824B"
                  radius={[0, 6, 6, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Stock Alert Summary */}
      {lowStockAlerts.length > 0 && (
        <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-hairline flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                <AlertTriangle className="h-4 w-4" strokeWidth={1.85} />
              </span>
              <h2 className="font-display text-xl font-semibold text-ink-primary truncate">
                Stok Perlu Perhatian
              </h2>
              <Badge tone="warning">{lowStockAlerts.length}</Badge>
            </div>
            <Link
              href="/master?tab=stock"
              className="text-xs font-medium text-accent hover:underline shrink-0"
            >
              Kelola Stok
            </Link>
          </div>
          <div className="divide-y divide-hairline">
            {lowStockAlerts.slice(0, 6).map((item) => (
              <div
                key={item.key}
                className="px-6 py-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-ink-primary truncate">{item.name}</p>
                  <p className="text-[11px] text-ink-muted">
                    {item.type} • {item.code}
                  </p>
                </div>
                <Badge tone={item.stock <= 0 ? 'danger' : 'warning'}>
                  {item.stock <= 0 ? 'Habis' : `${item.stock} / ${item.min} ${item.unit}`}
                </Badge>
              </div>
            ))}
          </div>
          {lowStockAlerts.length > 6 && (
            <div className="px-6 py-2.5 bg-subtle/40 border-t border-hairline text-[11px] text-ink-muted">
              +{lowStockAlerts.length - 6} item lainnya berada di batas minimum.
            </div>
          )}
        </div>
      )}

      {/* Recent Cashflow Ledger */}
      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-hairline flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-ink-primary">
            Jurnal Arus Kas Terbaru
          </h2>
        </div>
        <div className="divide-y divide-hairline">
          {cashflow.slice(0, 6).map((entry) => (
            <div
              key={entry.id}
              className="px-6 py-3.5 flex items-center justify-between gap-4 text-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={
                    entry.flow_type === 'inflow'
                      ? 'p-2 rounded-xl bg-emerald-500/10 text-emerald-600'
                      : 'p-2 rounded-xl bg-amber-500/10 text-amber-600'
                  }
                >
                  {entry.flow_type === 'inflow' ? (
                    <ArrowUpRight className="h-4 w-4" />
                  ) : (
                    <ArrowDownRight className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="font-medium text-ink-primary truncate">
                    {entry.description ?? '-'}
                  </p>
                  <p className="text-[11px] text-ink-muted tabular-nums">
                    {formatDateTimeWIB(entry.entry_datetime)}
                    {entry.payment_method ? ` • ${entry.payment_method.toUpperCase()}` : ''}
                  </p>
                </div>
              </div>
              <span
                className={
                  entry.flow_type === 'inflow'
                    ? 'font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums'
                    : 'font-semibold text-amber-700 dark:text-amber-300 tabular-nums'
                }
              >
                {entry.flow_type === 'inflow' ? '+' : '-'}
                {formatIDR(entry.amount)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
