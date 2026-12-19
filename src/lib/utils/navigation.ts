import type React from 'react';
import {
  BarChart3,
  CalendarClock,
  Database,
  LayoutDashboard,
  ReceiptText,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import type { MenuKey, ModuleKey, UserProfile, UserRole } from '@/lib/schemas';
import type { RbacAction } from '@/hooks/useRbac';

export const ROLE_LABELS: Record<UserRole, string> = {
  superuser: 'Superuser',
  admin: 'Admin',
  doctor: 'Dokter',
  nurse: 'Perawat',
  marketing: 'Marketing',
  patient: 'Pasien',
};

export interface SidebarSubItem {
  key: string;
  label: string;
  href: string;
}

export type SidebarCategoryKey = 'top' | 'transaksi' | 'master' | 'sistem';

export interface NavMeta {
  key: MenuKey;
  category: SidebarCategoryKey;
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  children?: SidebarSubItem[];
}

export const CATEGORY_LABELS: Array<{ key: SidebarCategoryKey; label: string }> = [
  { key: 'top', label: '' },
  { key: 'transaksi', label: 'Transaksi' },
  { key: 'master', label: 'Master Data' },
  { key: 'sistem', label: 'Sistem' },
];

export const MENU_CATEGORY_MAP: Record<MenuKey, SidebarCategoryKey> = {
  dashboard: 'top',
  appointment: 'transaksi',
  transaction: 'transaksi',
  staff_fees: 'transaksi',
  reports: 'transaksi',
  master: 'master',
  users: 'sistem',
  settings: 'sistem',
};

export function buildNavCatalog(
  role: UserRole | undefined,
  can: (moduleKey: ModuleKey, action: RbacAction) => boolean,
): Record<MenuKey, NavMeta> {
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
}

export function buildOrderedNavItems(
  profile: UserProfile | null,
  navCatalog: Record<MenuKey, NavMeta>,
  can: (moduleKey: ModuleKey, action: RbacAction) => boolean,
): NavMeta[] {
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
}
