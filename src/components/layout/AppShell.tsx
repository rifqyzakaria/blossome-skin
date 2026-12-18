'use client';

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  CalendarClock,
  ChevronDown,
  Database,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ReceiptText,
  Settings,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { MenuKey, UserRole } from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { cn } from '@/lib/utils/cn';
import { formatDateTimeWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { useToast } from '@/components/ui/ToastProvider';
import { NotificationBell } from './NotificationBell';
import { PwaBottomDock } from './PwaBottomDock';

const ROLE_LABELS: Record<UserRole, string> = {
  superuser: 'Superuser',
  admin: 'Admin',
  doctor: 'Dokter',
  nurse: 'Perawat',
  marketing: 'Marketing',
  patient: 'Pasien',
};

export interface AppShellSubNavItem {
  key: string;
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}

interface SidebarSubItem {
  key: string;
  label: string;
  href: string;
}

type SidebarCategoryKey = 'top' | 'transaksi' | 'master' | 'sistem';

interface NavMeta {
  key: MenuKey;
  category: SidebarCategoryKey;
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  children?: SidebarSubItem[];
}

const CATEGORY_LABELS: Array<{ key: SidebarCategoryKey; label: string }> = [
  { key: 'top', label: '' },
  { key: 'transaksi', label: 'Transaksi' },
  { key: 'master', label: 'Master Data' },
  { key: 'sistem', label: 'Sistem' },
];

const MENU_CATEGORY_MAP: Record<MenuKey, SidebarCategoryKey> = {
  dashboard: 'top',
  appointment: 'transaksi',
  transaction: 'transaksi',
  staff_fees: 'transaksi',
  reports: 'transaksi',
  master: 'master',
  users: 'sistem',
  settings: 'sistem',
};

const WibClock = memo(function WibClock() {
  const [wibNow, setWibNow] = useState<string>('');

  useEffect(() => {
    setWibNow(formatDateTimeWIB(new Date()));
    const timer = window.setInterval(() => {
      setWibNow(formatDateTimeWIB(new Date()));
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!wibNow) return null;
  return (
    <span className="hidden md:inline-block text-[11px] text-ink-muted tabular-nums px-2.5 py-1 rounded-full border border-hairline bg-canvas/80">
      {wibNow}
    </span>
  );
});

export function AppShell({
  title,
  subtitle,
  subNav,
  activeSubKey,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  subNav?: readonly AppShellSubNavItem[];
  activeSubKey?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    session,
    loading,
    connectionError,
    reconnecting,
    can,
    logout,
    refreshSession,
  } = useClinicSession();
  const { pushToast } = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => ({
    appointment: pathname.startsWith('/appointment'),
    transaction: pathname.startsWith('/transaction'),
    staff_fees: pathname.startsWith('/staff-fees'),
    reports: pathname.startsWith('/reports'),
    master: pathname.startsWith('/master'),
    users: pathname.startsWith('/users'),
    settings: pathname.startsWith('/settings'),
  }));

  const subNavTrackRef = useRef<HTMLDivElement>(null);
  const subNavBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pillRect, setPillRect] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const tabContentRef = useRef<HTMLDivElement>(null);
  const prevSubKeyRef = useRef<string | undefined>(activeSubKey);

  const measureSubNavPill = useCallback(() => {
    const activeItem = subNav?.find((item) => item.active);
    if (!activeItem) {
      setPillRect((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    const btn = subNavBtnRefs.current[activeItem.key];
    if (!btn) return;
    const nextLeft = btn.offsetLeft;
    const nextWidth = btn.offsetWidth;
    setPillRect((prev) => {
      if (prev.ready && prev.left === nextLeft && prev.width === nextWidth) {
        return prev;
      }
      return { left: nextLeft, width: nextWidth, ready: true };
    });
  }, [subNav]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(measureSubNavPill);
    const track = subNavTrackRef.current;
    let ro: ResizeObserver | null = null;
    if (track && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measureSubNavPill);
      ro.observe(track);
    }
    window.addEventListener('resize', measureSubNavPill);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', measureSubNavPill);
      ro?.disconnect();
    };
  }, [measureSubNavPill, activeSubKey]);

  useEffect(() => {
    if (prevSubKeyRef.current === activeSubKey) return;
    prevSubKeyRef.current = activeSubKey;
    const el = tabContentRef.current;
    if (!el) return;
    el.classList.remove('animate-tab-enter');
    void el.offsetWidth;
    el.classList.add('animate-tab-enter');
  }, [activeSubKey]);

  useEffect(() => {
    setExpanded((prev) => ({
      ...prev,
      ...(pathname.startsWith('/appointment') ? { appointment: true } : {}),
      ...(pathname.startsWith('/transaction') ? { transaction: true } : {}),
      ...(pathname.startsWith('/staff-fees') ? { staff_fees: true } : {}),
      ...(pathname.startsWith('/reports') ? { reports: true } : {}),
      ...(pathname.startsWith('/master') ? { master: true } : {}),
      ...(pathname.startsWith('/users') ? { users: true } : {}),
      ...(pathname.startsWith('/settings') ? { settings: true } : {}),
    }));
  }, [pathname]);

  useEffect(() => {
    if (!loading && !session.profile && !connectionError) {
      router.replace('/login');
    }
  }, [loading, session.profile, connectionError, router]);

  const role = session.profile?.role;

  const navCatalog = useMemo<Record<MenuKey, NavMeta>>(() => {
    const isAdminOrSu = role === 'admin' || role === 'superuser';
    const isDoctor = role === 'doctor';
    const isNurse = role === 'nurse';
    const isMarketing = role === 'marketing';
    const isPatient = role === 'patient';
    const canCreateTx = can('transaction', 'create') && !isPatient && !isMarketing && !isNurse;

    const masterSubItems: SidebarSubItem[] = [];
    if (can('doctors', 'read')) {
      masterSubItems.push({ key: 'doctors', label: 'Dokter', href: '/master?tab=doctors' });
    }
    if (can('admins', 'read')) {
      masterSubItems.push({ key: 'admins', label: 'Admin', href: '/master?tab=admins' });
    }
    if (can('nurses', 'read') || role === 'superuser') {
      masterSubItems.push({ key: 'nurses', label: 'Perawat', href: '/master?tab=nurses' });
    }
    if (can('marketers', 'read') || role === 'superuser') {
      masterSubItems.push({ key: 'marketers', label: 'Marketing', href: '/master?tab=marketers' });
    }
    if (can('patients', 'read')) {
      masterSubItems.push({ key: 'patients', label: 'Pasien', href: '/master?tab=patients' });
    }
    if (can('treatments', 'read')) {
      masterSubItems.push(
        { key: 'treatments', label: 'Treatment', href: '/master?tab=treatments' },
        {
          key: 'treatment_categories',
          label: 'Kategori Treatment',
          href: '/master?tab=treatment_categories',
        },
      );
    }
    if (can('products', 'read')) {
      masterSubItems.push(
        { key: 'products', label: 'Produk Skincare', href: '/master?tab=products' },
        {
          key: 'product_categories',
          label: 'Kategori Produk',
          href: '/master?tab=product_categories',
        },
      );
    }
    if (can('bhp', 'read')) {
      masterSubItems.push({ key: 'bhp', label: 'Master BHP', href: '/master?tab=bhp' });
    }
    if (can('products', 'read') || can('bhp', 'read')) {
      masterSubItems.push({
        key: 'stock',
        label: 'Monitoring Stok',
        href: '/master?tab=stock',
      });
    }
    if (can('additional_fees', 'read') || role === 'superuser') {
      masterSubItems.push({
        key: 'additional_fees',
        label: 'Biaya Opsional',
        href: '/master?tab=additional_fees',
      });
    }

    const appointmentSubItems: SidebarSubItem[] = [];
    if (!isDoctor && !isNurse) {
      appointmentSubItems.push({
        key: 'book',
        label: 'Booking Slot',
        href: '/appointment?tab=book',
      });
    }
    appointmentSubItems.push({
      key: 'list',
      label: isDoctor
        ? 'Antrean Pasien'
        : isNurse
          ? 'Antrean Tindakan'
          : isPatient
            ? 'Booking Saya'
            : isMarketing
              ? 'Pasien Referral'
              : 'Daftar Antrean',
      href: '/appointment?tab=list',
    });
    if (isAdminOrSu) {
      appointmentSubItems.push({
        key: 'schedules',
        label: 'Jadwal Praktik',
        href: '/appointment?tab=schedules',
      });
    }

    const txSubItems: SidebarSubItem[] = [];
    if (canCreateTx) {
      txSubItems.push({
        key: 'new',
        label: 'Transaksi Baru',
        href: '/transaction?tab=new',
      });
    }
    txSubItems.push({
      key: 'history',
      label: 'Riwayat & Invoice',
      href: '/transaction?tab=history',
    });
    if (isAdminOrSu) {
      txSubItems.push({
        key: 'cashflow',
        label: 'Jurnal Arus Kas',
        href: '/transaction?tab=cashflow',
      });
    }

    const reportSubItems: SidebarSubItem[] = [
      { key: 'overview', label: 'Ringkasan', href: '/reports?tab=overview' },
      { key: 'sales', label: 'Penjualan', href: '/reports?tab=sales' },
      { key: 'treatments', label: 'Treatment', href: '/reports?tab=treatments' },
      { key: 'inventory', label: 'Produk & BHP', href: '/reports?tab=inventory' },
    ];
    if (role === 'superuser' || can('pricing_cost', 'read')) {
      reportSubItems.push({
        key: 'profit_loss',
        label: 'Laba Rugi & Fee',
        href: '/reports?tab=profit_loss',
      });
    }
    if (isAdminOrSu) {
      reportSubItems.push({
        key: 'cashflow',
        label: 'Arus Kas',
        href: '/reports?tab=cashflow',
      });
    }

    const staffFeeSubItems: SidebarSubItem[] = isAdminOrSu
      ? [
          { key: 'summary', label: 'Hitung & Slip Fee', href: '/staff-fees?tab=summary' },
          { key: 'rules', label: 'Aturan Fee & Gaji', href: '/staff-fees?tab=rules' },
          { key: 'payouts', label: 'Riwayat Pembayaran', href: '/staff-fees?tab=payouts' },
        ]
      : [
          { key: 'summary', label: 'Ringkasan Fee', href: '/staff-fees?tab=summary' },
          { key: 'payouts', label: 'Riwayat Pembayaran', href: '/staff-fees?tab=payouts' },
        ];

    const userSubItems: SidebarSubItem[] = [
      { key: 'accounts', label: 'Daftar Akun User', href: '/users?tab=accounts' },
      { key: 'rbac', label: 'Hak Akses RBAC', href: '/users?tab=rbac' },
    ];

    const settingsSubItems: SidebarSubItem[] = [
      { key: 'security', label: 'Profil & Password', href: '/settings?tab=security' },
      { key: 'theme', label: 'Tema & Mode Layar', href: '/settings?tab=theme' },
      { key: 'menu', label: 'Urutan Menu', href: '/settings?tab=menu' },
    ];
    if (role === 'superuser') {
      settingsSubItems.push({
        key: 'audit',
        label: 'Audit Log',
        href: '/settings?tab=audit',
      });
    }

    return {
      dashboard: {
        key: 'dashboard',
        category: 'top',
        href: '/dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
      },
      appointment: {
        key: 'appointment',
        category: 'transaksi',
        href: '/appointment',
        label: 'Appointment',
        icon: CalendarClock,
        children: appointmentSubItems,
      },
      transaction: {
        key: 'transaction',
        category: 'transaksi',
        href: '/transaction',
        label: 'Transaksi',
        icon: ReceiptText,
        children: txSubItems,
      },
      staff_fees: {
        key: 'staff_fees',
        category: 'transaksi',
        href: '/staff-fees',
        label: 'Fee Karyawan',
        icon: Wallet,
        children: staffFeeSubItems,
      },
      reports: {
        key: 'reports',
        category: 'transaksi',
        href: '/reports',
        label: 'Laporan',
        icon: BarChart3,
        children: reportSubItems,
      },
      master: {
        key: 'master',
        category: 'master',
        href: '/master',
        label: 'Master Data',
        icon: Database,
        children: masterSubItems,
      },
      users: {
        key: 'users',
        category: 'sistem',
        href: '/users',
        label: 'User',
        icon: Users,
        children: userSubItems,
      },
      settings: {
        key: 'settings',
        category: 'sistem',
        href: '/settings',
        label: 'Pengaturan',
        icon: Settings,
        children: settingsSubItems,
      },
    };
  }, [role, can]);

  const orderedNavItems = useMemo(() => {
    const profile = session.profile;
    if (!profile) return [];

    const hasAnyMasterRead = (navCatalog.master.children?.length ?? 0) > 0;
    const canViewReports =
      profile.role === 'superuser' ||
      profile.role === 'admin' ||
      profile.role === 'doctor' ||
      can('reports', 'read');
    const canViewUsers =
      profile.role === 'superuser' ||
      profile.role === 'admin' ||
      can('users', 'read') ||
      can('rbac', 'read');

    const isVisible = (key: MenuKey): boolean => {
      switch (key) {
        case 'dashboard':
          return can('dashboard', 'read');
        case 'appointment':
          return can('appointment', 'read');
        case 'transaction':
          return profile.role !== 'nurse' && can('transaction', 'read');
        case 'staff_fees':
          return (
            profile.role === 'superuser' ||
            profile.role === 'admin' ||
            profile.role === 'doctor' ||
            profile.role === 'nurse' ||
            profile.role === 'marketing' ||
            can('staff_fees', 'read')
          );
        case 'reports':
          return canViewReports;
        case 'master':
          return hasAnyMasterRead;
        case 'users':
          return canViewUsers;
        case 'settings':
          return can('settings', 'read');
      }
    };

    const orderedKeys: MenuKey[] = [];
    const seen = new Set<MenuKey>();
    for (const key of profile.menu_order) {
      if (navCatalog[key] && !seen.has(key) && isVisible(key)) {
        seen.add(key);
        orderedKeys.push(key);
      }
    }
    (Object.keys(navCatalog) as MenuKey[]).forEach((key) => {
      if (!seen.has(key) && isVisible(key)) {
        seen.add(key);
        orderedKeys.push(key);
      }
    });

    return orderedKeys.map((k) => navCatalog[k]);
  }, [session.profile, navCatalog, can]);

  const groupedNav = useMemo(() => {
    if (orderedNavItems.length === 0) return [];
    return CATEGORY_LABELS.map((cat) => ({
      category: cat.key,
      label: cat.label,
      items: orderedNavItems.filter((item) => MENU_CATEGORY_MAP[item.key] === cat.key),
    })).filter((group) => group.items.length > 0);
  }, [orderedNavItems]);

  if (connectionError && !session.profile) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-surface border border-hairline rounded-2xl p-6 text-center space-y-4">
          <BrandLogo variant="full" size="md" className="mx-auto" />
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-ink-primary">
              Koneksi Server Terputus
            </p>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {reconnecting
                ? 'Menghubungkan ulang ke server...'
                : 'Server belum merespons. Periksa jaringan lalu coba lagi.'}
            </p>
          </div>
          <button
            type="button"
            disabled={reconnecting}
            onClick={() => void refreshSession()}
            className="w-full py-2.5 px-4 rounded-xl bg-accent text-accent-ink text-xs font-semibold hover:opacity-92 luxury-transition disabled:opacity-60"
          >
            {reconnecting ? 'Menghubungkan...' : 'Coba Lagi'}
          </button>
        </div>
      </div>
    );
  }

  if (loading || !session.profile) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <BrandLogo variant="full" size="md" className="mx-auto" />
          <p className="text-xs text-ink-muted tracking-widest uppercase">
            Memuat ruang kerja...
          </p>
        </div>
      </div>
    );
  }

  const profile = session.profile;
  const isDark = profile.theme_config.mode === 'dark';
  const hasSubNav = Boolean(subNav && subNav.length > 0);

  const toggleExpand = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleMode = async () => {
    try {
      const repo = getClinicRepository();
      await repo.updateThemeConfig(profile.id, {
        ...profile.theme_config,
        mode: isDark ? 'light' : 'dark',
      });
      if (session.mode === 'supabase') {
        await refreshSession();
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal mengubah tema.',
        'error',
      );
    }
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const renderSidebarBody = () => (
    <div className="flex flex-col h-full px-3.5 py-5 overflow-hidden">
      <Link
        href="/dashboard"
        className="block px-1.5 shrink-0 mb-5 rounded-xl hover:opacity-90 luxury-transition"
        onClick={() => setDrawerOpen(false)}
      >
        <BrandLogo variant="lockup" size="sm" />
      </Link>

      <nav
        aria-label="Navigasi utama"
        className="flex-1 min-h-0 overflow-y-auto luxury-scroll space-y-4 pr-0.5"
      >
        {groupedNav.map((group) => (
          <div key={group.category} className="space-y-1">
            {group.label && (
              <p className="px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
                {group.label}
              </p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const isOpen = Boolean(expanded[item.key]);

              return (
                <div key={item.key} className="space-y-0.5">
                  <div
                    className={cn(
                      'group relative flex items-center justify-between rounded-xl luxury-transition',
                      active
                        ? 'bg-accent-soft text-accent'
                        : 'text-ink-secondary hover:text-ink-primary hover:bg-subtle/70',
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-accent"
                      />
                    )}
                    <Link
                      href={item.href}
                      onClick={() => {
                        setDrawerOpen(false);
                        if (hasChildren) {
                          setExpanded((prev) => ({ ...prev, [item.key]: true }));
                        }
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium"
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                    {hasChildren && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(item.key)}
                        aria-label={`${isOpen ? 'Tutup' : 'Buka'} sub-menu ${item.label}`}
                        aria-expanded={isOpen}
                        className="p-2 mr-0.5 rounded-lg text-ink-muted hover:text-ink-primary luxury-transition"
                      >
                        <ChevronDown
                          className={cn(
                            'h-3.5 w-3.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
                            isOpen && 'rotate-180',
                          )}
                        />
                      </button>
                    )}
                  </div>

                  {hasChildren && item.children && (
                    <div
                      className="sidebar-accordion"
                      data-open={isOpen ? 'true' : 'false'}
                      aria-hidden={!isOpen}
                    >
                      <div className="sidebar-accordion-inner">
                        <div className="ml-5 pl-3 border-l border-hairline space-y-0.5 py-0.5">
                          {item.children.map((sub) => {
                            const subActive = active && activeSubKey === sub.key;
                            return (
                              <Link
                                key={sub.key}
                                href={sub.href}
                                tabIndex={isOpen ? 0 : -1}
                                onClick={() => setDrawerOpen(false)}
                                className={cn(
                                  'flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs luxury-transition truncate',
                                  subActive
                                    ? 'bg-subtle text-ink-primary font-semibold'
                                    : 'text-ink-muted hover:text-ink-primary hover:bg-subtle/50',
                                )}
                              >
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'h-1.5 w-1.5 rounded-full shrink-0 luxury-transition',
                                    subActive ? 'bg-accent scale-100' : 'bg-transparent scale-50',
                                  )}
                                />
                                <span className="truncate">{sub.label}</span>
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="space-y-3 pt-4 mt-3 border-t border-hairline shrink-0">
        <div className="px-2 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <Badge tone={profile.role === 'superuser' ? 'accent' : 'neutral'}>
              {ROLE_LABELS[profile.role]}
            </Badge>
            {profile.username && (
              <span className="text-[11px] text-ink-muted truncate">
                @{profile.username}
              </span>
            )}
          </div>
          <p className="text-sm font-medium text-ink-primary truncate pt-1">
            {profile.full_name}
          </p>
          <p className="text-[11px] text-ink-muted truncate">{profile.email}</p>
        </div>

        <button
          type="button"
          onClick={() => void handleLogout()}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink-secondary hover:text-rose-600 hover:bg-rose-500/10 luxury-transition"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.75} />
          <span>Keluar Sesi</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex">
      {/* Strictly Fixed Non-Scrolling Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col fixed inset-y-0 left-0 z-40 w-60 h-screen bg-surface border-r border-hairline overflow-hidden select-none no-print">
        {renderSidebarBody()}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px] animate-backdrop-enter"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-surface border-r border-hairline h-full z-10 overflow-hidden animate-drawer-enter">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Tutup menu"
              className="absolute right-3 top-4 p-1.5 rounded-lg text-ink-muted hover:text-ink-primary"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarBody()}
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="lg:pl-60 flex-1 min-w-0 min-h-screen flex flex-col">
        {/* Elevated Fixed Floating Top Bar with Integrated Sub-Menu */}
        <header className="fixed top-3 left-3 right-3 lg:left-[calc(15rem+1.25rem)] lg:right-5 z-30 bg-surface/92 backdrop-blur-md border border-hairline rounded-2xl shadow-[0_8px_28px_-8px_rgba(20,21,23,0.08)] dark:shadow-[0_10px_32px_-8px_rgba(0,0,0,0.45)] px-3.5 sm:px-5 py-2.5 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Buka navigasi"
                className="lg:hidden p-1.5 rounded-xl border border-hairline bg-canvas text-ink-primary shrink-0"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-baseline gap-3 min-w-0">
                <h1 className="font-display text-xl sm:text-2xl font-semibold text-ink-primary truncate leading-none tracking-tight">
                  {title}
                </h1>
              </div>
            </div>

            {hasSubNav && subNav && (
              <nav
                aria-label="Sub-menu"
                className="order-3 md:order-2 w-full md:w-auto md:flex-1 md:flex md:justify-center min-w-0"
              >
                <div
                  ref={subNavTrackRef}
                  className="relative inline-flex items-center gap-1 bg-subtle/75 border border-hairline rounded-xl p-1 overflow-x-auto max-w-full no-scrollbar"
                >
                  {pillRect.ready && pillRect.width > 0 && (
                    <span
                      aria-hidden="true"
                      style={{
                        width: `${pillRect.width}px`,
                        transform: `translate3d(${pillRect.left}px, 0, 0)`,
                      }}
                      className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg bg-accent shadow-xs transition-[transform,width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    />
                  )}
                  {subNav.map((item) => (
                    <button
                      key={item.key}
                      ref={(el) => {
                        subNavBtnRefs.current[item.key] = el;
                      }}
                      type="button"
                      onClick={item.onClick}
                      className={cn(
                        'relative z-10 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap luxury-transition inline-flex items-center gap-1.5',
                        item.active
                          ? pillRect.ready
                            ? 'text-accent-ink'
                            : 'bg-accent text-accent-ink'
                          : 'text-ink-secondary hover:text-ink-primary',
                      )}
                    >
                      <span>{item.label}</span>
                      {item.count !== undefined && item.count > 0 && (
                        <span
                          className={cn(
                            'text-[10px] tabular-nums px-1.5 py-0.2 rounded-full luxury-transition',
                            item.active
                              ? 'bg-white/20 text-accent-ink'
                              : 'bg-surface text-ink-muted border border-hairline',
                          )}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </nav>
            )}

            <div className="flex items-center gap-2 shrink-0 order-2 md:order-3">
              <WibClock />
              <NotificationBell />
              <button
                type="button"
                onClick={() => void handleToggleMode()}
                aria-label={isDark ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
                className="p-2 rounded-xl border border-hairline bg-canvas/80 text-ink-secondary hover:text-ink-primary luxury-transition"
              >
                {isDark ? (
                  <Sun className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Moon className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
              {actions}
            </div>
          </div>
        </header>

        <main
          className={cn(
            'flex-1 pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:pb-8 px-4 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto',
            hasSubNav ? 'pt-[116px] md:pt-[76px]' : 'pt-[74px]',
          )}
        >
          <div ref={tabContentRef} className="animate-tab-enter">
            {children}
          </div>
        </main>
      </div>

      <PwaBottomDock
        items={orderedNavItems}
        pathname={pathname}
        isDark={isDark}
        profileName={profile.full_name}
        roleLabel={ROLE_LABELS[profile.role]}
        onToggleMode={() => void handleToggleMode()}
        onLogout={() => void handleLogout()}
      />
    </div>
  );
}
