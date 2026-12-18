'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  StaffFeeRuleInputSchema,
  type AdminDetail,
  type CommissionBasis,
  type CommissionScope,
  type DoctorDetail,
  type MarketingDetail,
  type NurseDetail,
  type PatientDetail,
  type Product,
  type SalaryScheme,
  type StaffFeePayout,
  type StaffFeeRole,
  type StaffFeeRule,
  type TransactionRecord,
  type Treatment,
  type UserRole,
} from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { formatIDR } from '@/lib/utils/currency';
import { formatDateTimeWIB, formatDateWIB, getTodayWIB } from '@/lib/utils/date';
import {
  downloadReportCsv,
  exportReportAsJpg,
  exportReportAsPdf,
  type ReportExportPayload,
} from '@/lib/utils/report-export';
import {
  calculateStaffFees,
  type CalculatedStaffFeeRow,
  type ProrationMode,
} from '@/lib/utils/staff-fee-calculator';
import { cn } from '@/lib/utils/cn';
import { Badge } from '@/components/ui/Badge';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { CollapsibleFilterBar } from '@/components/ui/CollapsibleFilterBar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DataTable } from '@/components/ui/DataTable';
import { Field, SelectInput, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

export type StaffFeeTab = 'summary' | 'rules' | 'payouts';

interface StaffFeesWorkspaceProps {
  activeTab: StaffFeeTab;
  role: UserRole;
  currentUserId?: string | null;
  preparedByName?: string;
  currentDoctorId?: string | null;
  currentNurseId?: string | null;
  currentMarketingId?: string | null;
  doctors: DoctorDetail[];
  nurses: NurseDetail[];
  admins: AdminDetail[];
  marketers?: MarketingDetail[];
  patients?: PatientDetail[];
  transactions: TransactionRecord[];
  treatments: Treatment[];
  products: Product[];
  rules: StaffFeeRule[];
  payouts: StaffFeePayout[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}

type PeriodPreset = 'this_month' | 'last_month' | '30d' | 'all' | 'custom';

const ROLE_BADGE_LABEL: Record<StaffFeeRole, string> = {
  doctor: 'Dokter',
  nurse: 'Perawat',
  admin: 'Admin',
  marketing: 'Marketing',
};

const SCHEME_LABEL: Record<SalaryScheme, string> = {
  monthly_net: 'Gaji Net per Bulan',
  commission_only: 'Komisi % Penjualan',
  hybrid: 'Komisi % Penjualan',
  per_patient_referral: 'Fee per Pasien (Closed Bill)',
};

function getLastMonthRange(todayWib: string): { from: string; to: string } {
  const [yStr, mStr] = todayWib.split('-');
  const y = Number(yStr ?? 2026);
  const m = Number(mStr ?? 1);
  const firstCurr = new Date(Date.UTC(y, m - 1, 1));
  const lastPrev = new Date(firstCurr.getTime() - 86_400_000);
  const firstPrev = new Date(Date.UTC(lastPrev.getUTCFullYear(), lastPrev.getUTCMonth(), 1));
  return {
    from: firstPrev.toISOString().slice(0, 10),
    to: lastPrev.toISOString().slice(0, 10),
  };
}

function shiftIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function StaffFeesWorkspace({
  activeTab,
  role,
  currentUserId = null,
  preparedByName,
  currentDoctorId = null,
  currentNurseId = null,
  currentMarketingId = null,
  doctors,
  nurses,
  admins,
  marketers = [],
  patients = [],
  transactions,
  treatments,
  products,
  rules,
  payouts,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: StaffFeesWorkspaceProps) {
  const { pushToast } = useToast();
  const todayWib = getTodayWIB();
  const monthStart = `${todayWib.slice(0, 7)}-01`;
  const isPrivileged = role === 'superuser' || role === 'admin';

  // Period & Role Filters
  const [preset, setPreset] = useState<PeriodPreset>('this_month');
  const [dateFrom, setDateFrom] = useState<string>(monthStart);
  const [dateTo, setDateTo] = useState<string>(todayWib);
  const [prorationMode, setProrationMode] = useState<ProrationMode>('full_month');
  const [roleFilter, setRoleFilter] = useState<'ALL' | StaffFeeRole>('ALL');
  const [exporting, setExporting] = useState<'pdf' | 'jpg' | null>(null);

  // Slip detail modal
  const [slipPreview, setSlipPreview] = useState<CalculatedStaffFeeRow | null>(null);
  const [payoutSlipPreview, setPayoutSlipPreview] = useState<StaffFeePayout | null>(null);
  const [busy, setBusy] = useState(false);

  // Rule modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<StaffFeeRule | null>(null);
  const [ruleRole, setRuleRole] = useState<StaffFeeRole>('doctor');
  const [ruleStaffId, setRuleStaffId] = useState<string>('');
  const [salaryScheme, setSalaryScheme] = useState<SalaryScheme>('commission_only');
  const [baseSalary, setBaseSalary] = useState<number>(0);
  const [allowance, setAllowance] = useState<number>(0);
  const [treatmentPct, setTreatmentPct] = useState<number>(10);
  const [productPct, setProductPct] = useState<number>(5);
  const [patientReferralFee, setPatientReferralFee] = useState<number>(100000);
  const [commissionBasis, setCommissionBasis] = useState<CommissionBasis>('revenue');
  const [commissionScope, setCommissionScope] = useState<CommissionScope>('assigned_only');
  const [applyPpn, setApplyPpn] = useState<boolean>(false);
  const [ppnPct, setPpnPct] = useState<number>(11);
  const [applyPph, setApplyPph] = useState<boolean>(false);
  const [pphPct, setPphPct] = useState<number>(2.5);
  const [ruleNotes, setRuleNotes] = useState<string>('');
  const [ruleActive, setRuleActive] = useState<boolean>(true);
  const [confirmSaveRule, setConfirmSaveRule] = useState(false);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<StaffFeeRule | null>(null);

  // Bulk Role Defaults State
  const [bulkRole, setBulkRole] = useState<StaffFeeRole>('doctor');
  const [bulkScheme, setBulkScheme] = useState<SalaryScheme>('commission_only');
  const [bulkBaseSalary, setBulkBaseSalary] = useState<number>(4500000);
  const [bulkTrtPct, setBulkTrtPct] = useState<number>(15);
  const [bulkProdPct, setBulkProdPct] = useState<number>(10);
  const [bulkPatientFee, setBulkPatientFee] = useState<number>(100000);
  const [bulkBasis, setBulkBasis] = useState<CommissionBasis>('revenue');
  const [bulkScope, setBulkScope] = useState<CommissionScope>('assigned_only');
  const [bulkApplyPpn, setBulkApplyPpn] = useState<boolean>(false);
  const [bulkPpnPct, setBulkPpnPct] = useState<number>(11);
  const [bulkApplyPph, setBulkApplyPph] = useState<boolean>(false);
  const [bulkPphPct, setBulkPphPct] = useState<number>(2.5);
  const [confirmBulk, setConfirmBulk] = useState(false);

  // Payout confirmation targets
  const [payTarget, setPayTarget] = useState<StaffFeePayout | null>(null);
  const [deletePayoutTarget, setDeletePayoutTarget] = useState<StaffFeePayout | null>(null);

  const applyPreset = (p: PeriodPreset) => {
    setPreset(p);
    if (p === 'this_month') {
      setDateFrom(monthStart);
      setDateTo(todayWib);
    } else if (p === 'last_month') {
      const prev = getLastMonthRange(todayWib);
      setDateFrom(prev.from);
      setDateTo(prev.to);
    } else if (p === '30d') {
      setDateFrom(shiftIsoDate(todayWib, -29));
      setDateTo(todayWib);
    } else if (p === 'all') {
      setDateFrom('');
      setDateTo('');
    }
  };

  const calculation = useMemo(
    () =>
      calculateStaffFees({
        doctors,
        nurses,
        admins,
        marketers,
        patients,
        rules,
        transactions,
        treatments,
        products,
        dateFrom,
        dateTo,
        prorationMode,
      }),
    [
      doctors,
      nurses,
      admins,
      marketers,
      patients,
      rules,
      transactions,
      treatments,
      products,
      dateFrom,
      dateTo,
      prorationMode,
    ],
  );

  const visibleRows = useMemo(() => {
    let rows = calculation.rows;
    if (role === 'doctor') {
      rows = rows.filter(
        (r) => r.staffRole === 'doctor' && currentDoctorId && r.staffId === currentDoctorId,
      );
    } else if (role === 'nurse') {
      rows = rows.filter(
        (r) => r.staffRole === 'nurse' && currentNurseId && r.staffId === currentNurseId,
      );
    } else if (role === 'marketing') {
      rows = rows.filter(
        (r) =>
          r.staffRole === 'marketing' &&
          currentMarketingId &&
          r.staffId === currentMarketingId,
      );
    } else if (roleFilter !== 'ALL') {
      rows = rows.filter((r) => r.staffRole === roleFilter);
    }
    return rows;
  }, [calculation.rows, role, currentDoctorId, currentNurseId, currentMarketingId, roleFilter]);

  const visibleTotals = useMemo(
    () =>
      visibleRows.reduce(
        (acc, r) => {
          acc.baseSalary += r.baseSalaryAmount;
          acc.allowance += r.allowanceAmount;
          acc.trtComm += r.treatmentCommissionAmount;
          acc.prodComm += r.productCommissionAmount;
          acc.refFee += r.referralFeeAmount;
          acc.ppn += r.ppnAmount;
          acc.pph += r.pphAmount;
          acc.total += r.totalFee;
          return acc;
        },
        {
          baseSalary: 0,
          allowance: 0,
          trtComm: 0,
          prodComm: 0,
          refFee: 0,
          ppn: 0,
          pph: 0,
          total: 0,
        },
      ),
    [visibleRows],
  );

  const visibleRules = useMemo(() => {
    if (role === 'doctor') {
      return rules.filter(
        (r) => r.staff_role === 'doctor' && currentDoctorId && r.staff_id === currentDoctorId,
      );
    }
    if (role === 'nurse') {
      return rules.filter(
        (r) => r.staff_role === 'nurse' && currentNurseId && r.staff_id === currentNurseId,
      );
    }
    if (role === 'marketing') {
      return rules.filter(
        (r) =>
          r.staff_role === 'marketing' &&
          currentMarketingId &&
          r.staff_id === currentMarketingId,
      );
    }
    if (roleFilter !== 'ALL') {
      return rules.filter((r) => r.staff_role === roleFilter);
    }
    return rules;
  }, [rules, role, currentDoctorId, currentNurseId, currentMarketingId, roleFilter]);

  const visiblePayouts = useMemo(() => {
    if (role === 'doctor') {
      return payouts.filter(
        (p) => p.staff_role === 'doctor' && currentDoctorId && p.staff_id === currentDoctorId,
      );
    }
    if (role === 'nurse') {
      return payouts.filter(
        (p) => p.staff_role === 'nurse' && currentNurseId && p.staff_id === currentNurseId,
      );
    }
    if (role === 'marketing') {
      return payouts.filter(
        (p) =>
          p.staff_role === 'marketing' &&
          currentMarketingId &&
          p.staff_id === currentMarketingId,
      );
    }
    if (roleFilter !== 'ALL') {
      return payouts.filter((p) => p.staff_role === roleFilter);
    }
    return payouts;
  }, [payouts, role, currentDoctorId, currentNurseId, currentMarketingId, roleFilter]);

  const periodLabel = useMemo(() => {
    if (!dateFrom && !dateTo) return 'Semua Periode';
    if (dateFrom && dateTo && dateFrom === dateTo) return formatDateWIB(dateFrom);
    return `${dateFrom ? formatDateWIB(dateFrom) : 'Awal'} s.d. ${dateTo ? formatDateWIB(dateTo) : 'Sekarang'}`;
  }, [dateFrom, dateTo]);

  const periodDetail = useMemo(() => {
    const modeLabel =
      prorationMode === 'prorated'
        ? `Prorata (${Math.round(calculation.prorationFactor * 100)}% bulan)`
        : 'Gaji Net Penuh 1 Bulan';
    return calculation.periodDays !== null
      ? `${calculation.periodDays} hari kalender • ${modeLabel}`
      : modeLabel;
  }, [prorationMode, calculation.prorationFactor, calculation.periodDays]);

  const staffOptionsForRole = useMemo(() => {
    if (ruleRole === 'doctor') {
      return doctors.map((d) => ({ id: d.id, name: d.full_name }));
    }
    if (ruleRole === 'nurse') {
      return nurses.map((n) => ({ id: n.id, name: n.full_name }));
    }
    if (ruleRole === 'marketing') {
      return marketers.map((m) => ({ id: m.id, name: m.full_name }));
    }
    return admins.map((a) => ({ id: a.id, name: a.full_name }));
  }, [ruleRole, doctors, nurses, marketers, admins]);

  const openRuleModal = (rule?: StaffFeeRule) => {
    const targetRole = rule?.staff_role ?? 'doctor';
    setEditingRule(rule ?? null);
    setRuleRole(targetRole);
    const defaultStaffList =
      targetRole === 'doctor'
        ? doctors
        : targetRole === 'nurse'
          ? nurses
          : targetRole === 'marketing'
            ? marketers
            : admins;
    const defaultStaffId = rule?.staff_id ?? defaultStaffList[0]?.id ?? '';
    setRuleStaffId(defaultStaffId);
    setSalaryScheme(
      targetRole === 'marketing'
        ? 'per_patient_referral'
        : rule?.salary_scheme === 'monthly_net'
          ? 'monthly_net'
          : 'commission_only',
    );
    setBaseSalary(rule?.base_monthly_salary ?? 0);
    setAllowance(rule?.allowance_amount ?? 0);
    setTreatmentPct(rule?.treatment_commission_pct ?? 10);
    setProductPct(rule?.product_commission_pct ?? 5);
    const matchedMarketer = marketers.find((m) => m.id === defaultStaffId);
    setPatientReferralFee(
      rule?.patient_referral_fee ?? matchedMarketer?.default_patient_fee ?? 100000,
    );
    setCommissionBasis(rule?.commission_basis ?? 'revenue');
    setCommissionScope(rule?.commission_scope ?? 'assigned_only');
    setApplyPpn(rule?.apply_ppn ?? false);
    setPpnPct(rule?.apply_ppn && rule.ppn_pct > 0 ? rule.ppn_pct : 11);
    setApplyPph(rule?.apply_pph ?? false);
    setPphPct(rule?.apply_pph && rule.pph_pct > 0 ? rule.pph_pct : 2.5);
    setRuleNotes(rule?.notes ?? '');
    setRuleActive(rule?.is_active ?? true);
    setRuleModalOpen(true);
  };

  const handleSaveRule = async () => {
    const staffMember = staffOptionsForRole.find((s) => s.id === ruleStaffId);
    const effectiveScheme: SalaryScheme =
      ruleRole === 'marketing' ? 'per_patient_referral' : salaryScheme;
    const parsed = StaffFeeRuleInputSchema.safeParse({
      staff_id: ruleStaffId,
      staff_role: ruleRole,
      staff_name: staffMember?.name ?? editingRule?.staff_name ?? 'Karyawan',
      salary_scheme: effectiveScheme,
      base_monthly_salary: effectiveScheme !== 'monthly_net' ? 0 : baseSalary,
      allowance_amount: effectiveScheme !== 'monthly_net' ? 0 : allowance,
      treatment_commission_pct:
        effectiveScheme === 'monthly_net' || effectiveScheme === 'per_patient_referral'
          ? 0
          : treatmentPct,
      product_commission_pct:
        effectiveScheme === 'monthly_net' || effectiveScheme === 'per_patient_referral'
          ? 0
          : productPct,
      patient_referral_fee:
        effectiveScheme === 'per_patient_referral' ? patientReferralFee : 0,
      commission_basis: commissionBasis,
      commission_scope: commissionScope,
      apply_ppn: applyPpn,
      ppn_pct: applyPpn ? ppnPct : 0,
      apply_pph: applyPph,
      pph_pct: applyPph ? pphPct : 0,
      notes: ruleNotes.trim(),
      is_active: ruleActive,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Aturan fee karyawan tidak valid.',
        'error',
      );
      setConfirmSaveRule(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveStaffFeeRule(
        role,
        parsed.data,
        editingRule?.id,
      );
      pushToast('Aturan gaji, komisi & pajak karyawan disimpan.', 'success');
      setConfirmSaveRule(false);
      setRuleModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan aturan fee.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRoleDefaults = async () => {
    setBusy(true);
    try {
      const effectiveBulkScheme: SalaryScheme =
        bulkRole === 'marketing' ? 'per_patient_referral' : bulkScheme;
      const updated = await getClinicRepository().applyRoleFeeDefaults(role, {
        staffRole: bulkRole,
        salaryScheme: effectiveBulkScheme,
        baseMonthlySalary: effectiveBulkScheme !== 'monthly_net' ? 0 : bulkBaseSalary,
        treatmentPct:
          effectiveBulkScheme === 'monthly_net' || effectiveBulkScheme === 'per_patient_referral'
            ? 0
            : bulkTrtPct,
        productPct:
          effectiveBulkScheme === 'monthly_net' || effectiveBulkScheme === 'per_patient_referral'
            ? 0
            : bulkProdPct,
        patientReferralFee:
          effectiveBulkScheme === 'per_patient_referral' ? bulkPatientFee : 0,
        commissionBasis: bulkBasis,
        commissionScope: bulkScope,
        applyPpn: bulkApplyPpn,
        ppnPct: bulkApplyPpn ? bulkPpnPct : 0,
        applyPph: bulkApplyPph,
        pphPct: bulkApplyPph ? bulkPphPct : 0,
      });
      pushToast(
        `Pengaturan default diterapkan ke ${updated.length} ${ROLE_BADGE_LABEL[bulkRole]}.`,
        'success',
      );
      setConfirmBulk(false);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menerapkan aturan default.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRule = async () => {
    if (!deleteRuleTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteStaffFeeRule(role, deleteRuleTarget.id);
      pushToast('Aturan fee karyawan dihapus.', 'success');
      setDeleteRuleTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus aturan fee.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSlipPayout = async (row: CalculatedStaffFeeRow) => {
    setBusy(true);
    try {
      const saved = await getClinicRepository().saveStaffFeePayout(role, currentUserId, {
        staff_id: row.staffId,
        staff_role: row.staffRole,
        staff_name: row.staffName,
        period_start: dateFrom || monthStart,
        period_end: dateTo || todayWib,
        salary_scheme: row.salaryScheme,
        base_salary_paid: row.baseSalaryAmount,
        allowance_paid: row.allowanceAmount,
        treatment_sales_base: row.treatmentSalesBase,
        treatment_commission_pct: row.treatmentCommissionPct,
        treatment_commission_amount: row.treatmentCommissionAmount,
        product_sales_base: row.productSalesBase,
        product_commission_pct: row.productCommissionPct,
        product_commission_amount: row.productCommissionAmount,
        referral_patient_count: row.referralPatientCount,
        patient_referral_fee: row.patientReferralFee,
        referral_fee_amount: row.referralFeeAmount,
        gross_payout: row.grossFee,
        ppn_pct: row.ppnPct,
        ppn_amount: row.ppnAmount,
        pph_pct: row.pphPct,
        pph_amount: row.pphAmount,
        total_payout: row.totalFee,
        status: 'draft',
        paid_at: null,
        notes: `${periodDetail}${row.notes ? ` • ${row.notes}` : ''}`,
      });
      pushToast(`Slip ${saved.slip_number} untuk ${row.staffName} berhasil dicatat.`, 'success');
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mencatat slip fee.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPaid = async () => {
    if (!payTarget) return;
    setBusy(true);
    try {
      const updated = await getClinicRepository().markStaffFeePayoutPaid(
        role,
        payTarget.id,
        currentUserId,
      );
      pushToast(
        `Slip ${updated.slip_number} ditandai Dibayar & dicatat ke Arus Kas.`,
        'success',
      );
      setPayTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memproses pembayaran.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePayout = async () => {
    if (!deletePayoutTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteStaffFeePayout(role, deletePayoutTarget.id);
      pushToast('Draft slip fee dihapus.', 'success');
      setDeletePayoutTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus slip.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const buildSummaryExportPayload = (): ReportExportPayload => {
    const roleDesc =
      roleFilter === 'ALL'
        ? 'Semua Karyawan (Dokter, Perawat, Admin, Marketing)'
        : ROLE_BADGE_LABEL[roleFilter];
    return {
      title: 'Laporan Rekapitulasi Fee & Penggajian Karyawan',
      subtitle: 'Rincian gaji pokok, komisi treatment/produk, dan fee referral pasien',
      reportCode: `FEE-REKAP-${todayWib.replace(/-/g, '')}`,
      purpose: `Rekapitulasi fee karyawan (${roleDesc}) periode ${periodLabel} (${periodDetail}).`,
      periodLabel,
      periodDetail,
      doctorLabel:
        role === 'doctor' || role === 'nurse' || role === 'marketing'
          ? (visibleRows[0]?.staffName ?? ROLE_BADGE_LABEL[role])
          : roleDesc,
      paymentMethodLabel: 'Transfer Payroll / Kas Klinik',
      scopeSummary: `${visibleRows.length} karyawan • Total fee ${formatIDR(visibleTotals.total)}`,
      preparedBy: `${preparedByName ?? 'Admin Klinik'} (${role.toUpperCase()})`,
      generatedAt: formatDateTimeWIB(new Date()),
      logoUrl: '/images/blossome-logo.jpg',
      executiveNotes: [
        `Total beban gaji pokok & tunjangan periode ini sebesar ${formatIDR(visibleTotals.baseSalary + visibleTotals.allowance)}.`,
        `Total komisi treatment mencapai ${formatIDR(visibleTotals.trtComm)} dan komisi produk/obat sebesar ${formatIDR(visibleTotals.prodComm)}.`,
        `Penyesuaian pajak opsional: PPN (+${formatIDR(visibleTotals.ppn)}) dan PPh (-${formatIDR(visibleTotals.pph)}). Total dibayarkan: ${formatIDR(visibleTotals.total)}.`,
      ],
      kpis: [
        { label: 'Total Fee Bersih', value: formatIDR(visibleTotals.total), hint: `${visibleRows.length} personel` },
        { label: 'Gaji Pokok + Tunjangan', value: formatIDR(visibleTotals.baseSalary + visibleTotals.allowance) },
        { label: 'Komisi Treatment + Produk', value: formatIDR(visibleTotals.trtComm + visibleTotals.prodComm) },
        { label: 'Pajak Opsional (PPN / PPh)', value: `+${formatIDR(visibleTotals.ppn)} / -${formatIDR(visibleTotals.pph)}`, hint: 'Opsional' },
      ],
      chartTitle: 'Distribusi Total Fee per Karyawan',
      chartLegend: { primary: 'Total Fee (IDR)', secondary: 'Total Komisi (IDR)' },
      chartBars: visibleRows.slice(0, 10).map((r) => ({
        label: r.staffName,
        value: r.totalFee,
        secondaryValue: r.totalCommission,
        formattedValue: formatIDR(r.totalFee),
      })),
      headers: [
        'Nama Karyawan',
        'Peran',
        'Skema',
        'Gaji Net + Tunj.',
        'Komisi',
        'PPN / PPh',
        'Total Fee',
      ],
      rows: visibleRows.map((r) => [
        r.staffName,
        ROLE_BADGE_LABEL[r.staffRole],
        SCHEME_LABEL[r.salaryScheme],
        formatIDR(r.baseSalaryAmount + r.allowanceAmount),
        formatIDR(r.totalCommission),
        `${r.applyPpn ? `+${formatIDR(r.ppnAmount)}` : '-'} / ${r.applyPph ? `-${formatIDR(r.pphAmount)}` : '-'}`,
        formatIDR(r.totalFee),
      ]),
    };
  };

  const buildIndividualSlipPayload = (row: CalculatedStaffFeeRow): ReportExportPayload => ({
    title: `Slip Fee & Penghasilan Karyawan — ${row.staffName}`,
    subtitle: `${ROLE_BADGE_LABEL[row.staffRole]} (${row.subtitle}) • ${SCHEME_LABEL[row.salaryScheme]}`,
    reportCode: `SLIP-${row.staffRole.toUpperCase()}-${todayWib.replace(/-/g, '')}`,
    purpose: `Dokumen resmi rincian penghasilan periode ${periodLabel} untuk ${row.staffName}, mencakup gaji pokok net, tunjangan, komisi treatment (${row.treatmentCommissionPct}%), komisi produk/obat (${row.productCommissionPct}%), serta penyesuaian pajak opsional (PPN/PPh).`,
    periodLabel,
    periodDetail,
    doctorLabel: `${row.staffName} (${ROLE_BADGE_LABEL[row.staffRole]})`,
    paymentMethodLabel: `Basis Komisi: ${row.commissionBasis === 'gross_profit' ? 'Margin Kotor' : 'Omzet Penjualan'}`,
    scopeSummary: `${row.transactionCount} transaksi terkait • ${row.creditedItems.length} item komisi`,
    preparedBy: `${preparedByName ?? 'Admin Klinik'} (${role.toUpperCase()})`,
    generatedAt: formatDateTimeWIB(new Date()),
    logoUrl: '/images/blossome-logo.jpg',
    executiveNotes: [
      `Gaji Pokok Net (${formatIDR(row.baseSalaryAmount)}) + Tunjangan (${formatIDR(row.allowanceAmount)}) + Total Komisi (${formatIDR(row.totalCommission)}) = Bruto ${formatIDR(row.grossFee)}.`,
      `Komisi Treatment ${row.treatmentCommissionPct}% (${formatIDR(row.treatmentCommissionAmount)}) & Komisi Produk ${row.productCommissionPct}% (${formatIDR(row.productCommissionAmount)}).`,
      `PPN Opsional: ${row.applyPpn ? `+${formatIDR(row.ppnAmount)} (${row.ppnPct}%)` : 'Tidak aktif'} • PPh Opsional: ${row.applyPph ? `-${formatIDR(row.pphAmount)} (${row.pphPct}%)` : 'Tidak aktif'} • Total Diterima: ${formatIDR(row.totalFee)}.`,
    ],
    kpis: [
      { label: 'Total Fee Diterima', value: formatIDR(row.totalFee), hint: SCHEME_LABEL[row.salaryScheme] },
      { label: 'Gaji Net + Tunjangan', value: formatIDR(row.baseSalaryAmount + row.allowanceAmount) },
      { label: `Komisi (${row.treatmentCommissionPct}% / ${row.productCommissionPct}%)`, value: formatIDR(row.totalCommission), hint: `Bruto ${formatIDR(row.grossFee)}` },
      { label: 'PPN / PPh Opsional', value: `+${formatIDR(row.ppnAmount)} / -${formatIDR(row.pphAmount)}`, hint: `${row.applyPpn ? `PPN ${row.ppnPct}%` : 'PPN Off'} • ${row.applyPph ? `PPh ${row.pphPct}%` : 'PPh Off'}` },
    ],
    headers: ['No. Invoice', 'Tanggal (WIB)', 'Jenis', 'Nama Treatment / Produk', 'Qty', 'Basis Komisi', 'Persen', 'Nilai Komisi'],
    rows:
      row.creditedItems.length > 0
        ? row.creditedItems.map((it) => [
            it.invoiceNumber,
            formatDateTimeWIB(it.transactionDatetime),
            it.itemType === 'treatment'
              ? 'Treatment'
              : it.itemType === 'referral'
                ? 'Referral Pasien'
                : 'Produk/Obat',
            it.itemName,
            String(it.qty),
            formatIDR(it.basisAmount),
            `${it.commissionPct}%`,
            formatIDR(it.commissionAmount),
          ])
        : [
            [
              '-',
              periodLabel,
              'Gaji Tetap',
              row.notes || 'Kompensasi Gaji Pokok Net & Tunjangan Bulanan',
              '1',
              formatIDR(row.baseSalaryAmount + row.allowanceAmount),
              '-',
              formatIDR(row.baseSalaryAmount + row.allowanceAmount),
            ],
          ],
  });

  const handleExport = async (
    kind: 'csv' | 'jpg' | 'pdf',
    payload: ReportExportPayload,
    fileStem: string,
  ) => {
    if (kind === 'csv') {
      downloadReportCsv(payload, fileStem);
      pushToast('Dokumen CSV berhasil diunduh.', 'success');
      return;
    }
    setExporting(kind);
    try {
      if (kind === 'jpg') {
        await exportReportAsJpg(payload, fileStem);
        pushToast('Dokumen JPG berhasil diunduh.', 'success');
      } else {
        await exportReportAsPdf(payload, fileStem);
        pushToast('Dokumen PDF berhasil diunduh.', 'success');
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
      {/* Collapsible Filter Bar (Non-sticky in PWA/Mobile) */}
      <CollapsibleFilterBar
        label="Filter Periode & Staf"
        activeCount={(roleFilter !== 'ALL' ? 1 : 0) + (preset !== 'this_month' ? 1 : 0)}
        summaryText={`${dateFrom || 'Awal'} – ${dateTo || 'Kini'}`}
        actions={
          activeTab === 'summary' ? (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  void handleExport(
                    'csv',
                    buildSummaryExportPayload(),
                    `blossome-fee-karyawan-${todayWib}`,
                  )
                }
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-accent" />
                <span className="hidden sm:inline">CSV</span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={exporting === 'jpg'}
                onClick={() =>
                  void handleExport(
                    'jpg',
                    buildSummaryExportPayload(),
                    `blossome-fee-karyawan-${todayWib}`,
                  )
                }
              >
                <ImageIcon className="h-3.5 w-3.5 text-accent" />
                <span className="hidden sm:inline">JPG</span>
              </Button>
              <Button
                size="sm"
                loading={exporting === 'pdf'}
                onClick={() =>
                  void handleExport(
                    'pdf',
                    buildSummaryExportPayload(),
                    `blossome-fee-karyawan-${todayWib}`,
                  )
                }
              >
                <FileDown className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">PDF Rekap</span>
              </Button>
            </div>
          ) : undefined
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-subtle/80 border border-hairline p-1 gap-0.5 flex-wrap">
            {(
              [
                ['this_month', 'Bulan Ini'],
                ['last_month', 'Bulan Lalu'],
                ['30d', '30 Hari'],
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

          <select
            aria-label="Mode gaji pokok"
            value={prorationMode}
            onChange={(e) => setProrationMode(e.target.value as ProrationMode)}
            className="bg-canvas text-ink-primary border border-hairline rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-accent"
          >
            <option value="full_month">Gaji Pokok Penuh (1 Bln)</option>
            <option value="prorated">Gaji Prorata Hari</option>
          </select>

          {isPrivileged && (
            <select
              aria-label="Filter jabatan"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | StaffFeeRole)}
              className="bg-canvas text-ink-primary border border-hairline rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-accent"
            >
              <option value="ALL">Semua Jabatan</option>
              <option value="doctor">Dokter</option>
              <option value="nurse">Perawat</option>
              <option value="admin">Admin</option>
              <option value="marketing">Marketing</option>
            </select>
          )}
        </div>
      </CollapsibleFilterBar>

      {/* TAB 1: SUMMARY & INDIVIDUAL SLIPS */}
      {activeTab === 'summary' && (
        <div className="space-y-5 animate-tab-enter">
          <div className="bg-surface border border-hairline rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <BrandLogo variant="mark" size="sm" />
              <div className="min-w-0">
                <p className="font-semibold text-ink-primary truncate">
                  Kalkulasi Fee Karyawan &amp; Slip Penghasilan Resmi
                </p>
                <p className="text-[11px] text-ink-muted truncate">
                  Periode: <span className="text-ink-primary font-medium">{periodLabel}</span> ({periodDetail})
                </p>
              </div>
            </div>
            <Badge tone="accent">{visibleRows.length} Karyawan Terhitung</Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-1.5 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Total Beban Fee
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-ink-primary">
                {formatIDR(visibleTotals.total)}
              </p>
              <p className="text-xs text-ink-secondary">Gaji net + tunjangan + seluruh komisi</p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-1.5 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Gaji Pokok Net + Tunj.
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-ink-primary">
                {formatIDR(visibleTotals.baseSalary + visibleTotals.allowance)}
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                Tunjangan tetap: {formatIDR(visibleTotals.allowance)}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-1.5 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Komisi Treatment (%)
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-accent">
                {formatIDR(visibleTotals.trtComm)}
              </p>
              <p className="text-xs text-ink-secondary">Akumulasi persentase tindakan medis</p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-1.5 luxury-card">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Komisi Obat &amp; Produk (%)
              </p>
              <p className="font-display text-3xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatIDR(visibleTotals.prodComm)}
              </p>
              <p className="text-xs text-ink-secondary">Akumulasi persentase penjualan produk</p>
            </div>
          </div>

          <DataTable
            data={visibleRows}
            keyExtractor={(r) => `${r.staffRole}-${r.staffId}`}
            searchPlaceholder="Cari nama karyawan atau jabatan..."
            searchMatcher={(r, q) =>
              r.staffName.toLowerCase().includes(q) ||
              r.subtitle.toLowerCase().includes(q) ||
              ROLE_BADGE_LABEL[r.staffRole].toLowerCase().includes(q)
            }
            columns={[
              {
                key: 'name',
                header: 'Karyawan',
                render: (r) => (
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink-primary">{r.staffName}</span>
                      <Badge tone={r.staffRole === 'doctor' ? 'accent' : 'neutral'}>
                        {ROLE_BADGE_LABEL[r.staffRole]}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-ink-muted mt-0.5">{r.subtitle}</p>
                  </div>
                ),
              },
              {
                key: 'scheme',
                header: 'Skema Gaji',
                render: (r) => (
                  <div>
                    <p className="text-xs font-medium">{SCHEME_LABEL[r.salaryScheme]}</p>
                    <p className="text-[10px] text-ink-muted">
                      {r.commissionBasis === 'gross_profit' ? 'Basis: Margin Kotor' : 'Basis: Omzet'}
                    </p>
                  </div>
                ),
              },
              {
                key: 'base',
                header: 'Gaji Net + Tunj.',
                align: 'right',
                render: (r) => (
                  <span className="tabular-nums text-xs">
                    {formatIDR(r.baseSalaryAmount + r.allowanceAmount)}
                  </span>
                ),
              },
              {
                key: 'trt',
                header: 'Komisi Treatment',
                align: 'right',
                render: (r) => (
                  <div className="text-right">
                    <span className="tabular-nums font-medium">
                      {formatIDR(r.treatmentCommissionAmount)}
                    </span>
                    <p className="text-[10px] text-ink-muted tabular-nums">
                      {r.treatmentCommissionPct}% • {formatIDR(r.treatmentSalesBase)}
                    </p>
                  </div>
                ),
              },
              {
                key: 'prod',
                header: 'Produk / Referral',
                align: 'right',
                render: (r) =>
                  r.salaryScheme === 'per_patient_referral' ? (
                    <div className="text-right">
                      <span className="tabular-nums font-medium text-accent">
                        {formatIDR(r.referralFeeAmount)}
                      </span>
                      <p className="text-[10px] text-ink-muted tabular-nums">
                        {r.referralPatientCount} pasien × {formatIDR(r.patientReferralFee)}
                      </p>
                    </div>
                  ) : (
                    <div className="text-right">
                      <span className="tabular-nums font-medium">
                        {formatIDR(r.productCommissionAmount)}
                      </span>
                      <p className="text-[10px] text-ink-muted tabular-nums">
                        {r.productCommissionPct}% • {formatIDR(r.productSalesBase)}
                      </p>
                    </div>
                  ),
              },
              {
                key: 'total',
                header: 'Total Fee Diterima',
                align: 'right',
                render: (r) => (
                  <div className="text-right">
                    <span className="font-semibold tabular-nums text-ink-primary">
                      {formatIDR(r.totalFee)}
                    </span>
                    {(r.applyPpn || r.applyPph) && (
                      <p className="text-[10px] text-ink-muted tabular-nums">
                        {r.applyPpn ? `+PPN ${r.ppnPct}%` : ''}
                        {r.applyPpn && r.applyPph ? ' ' : ''}
                        {r.applyPph ? `-PPh ${r.pphPct}%` : ''}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: 'actions',
                header: 'Aksi Slip',
                align: 'right',
                render: (r) => (
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setSlipPreview(r)}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Slip Detail</span>
                    </Button>
                    {isPrivileged && (canCreate || canUpdate) && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleCreateSlipPayout(r)}
                      >
                        <span>Catat Slip</span>
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* TAB 2: SALARY & PERCENTAGE RULES */}
      {activeTab === 'rules' && (
        <div className="space-y-5 animate-tab-enter">
          {isPrivileged && (canCreate || canUpdate) && (
            <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <SlidersHorizontal className="h-4 w-4 text-accent" />
                  <h2 className="font-display text-lg font-semibold text-ink-primary">
                    Pengaturan Default per Jabatan
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <Field label="Target Jabatan">
                  <SelectInput
                    value={bulkRole}
                    onChange={(e) => {
                      const next = e.target.value as StaffFeeRole;
                      setBulkRole(next);
                      if (next === 'marketing') {
                        setBulkScheme('per_patient_referral');
                      } else if (bulkScheme === 'per_patient_referral') {
                        setBulkScheme('commission_only');
                      }
                    }}
                  >
                    <option value="doctor">Seluruh Dokter</option>
                    <option value="nurse">Seluruh Perawat</option>
                    <option value="admin">Seluruh Admin</option>
                    <option value="marketing">Seluruh Marketing</option>
                  </SelectInput>
                </Field>
                <Field label="Skema Default">
                  <SelectInput
                    value={bulkRole === 'marketing' ? 'per_patient_referral' : bulkScheme}
                    disabled={bulkRole === 'marketing'}
                    onChange={(e) => setBulkScheme(e.target.value as SalaryScheme)}
                  >
                    <option value="commission_only">Persentase (%) Penjualan</option>
                    <option value="monthly_net">Gaji Net per Bulan</option>
                    <option value="per_patient_referral">Fee per Pasien (Closed Bill)</option>
                  </SelectInput>
                </Field>
                {bulkRole === 'marketing' ? (
                  <Field label="Fee per Pasien (IDR)">
                    <CurrencyInput
                      value={bulkPatientFee}
                      onChange={setBulkPatientFee}
                    />
                  </Field>
                ) : (
                  <Field label="Jumlah Gaji Net / Bln">
                    <CurrencyInput
                      value={bulkScheme !== 'monthly_net' ? 0 : bulkBaseSalary}
                      disabled={bulkScheme !== 'monthly_net'}
                      onChange={setBulkBaseSalary}
                    />
                  </Field>
                )}
                <Field label="Basis Perhitungan">
                  <SelectInput
                    value={bulkBasis}
                    disabled={bulkScheme === 'monthly_net'}
                    onChange={(e) => setBulkBasis(e.target.value as CommissionBasis)}
                  >
                    <option value="revenue">Omzet Penjualan</option>
                    <option value="gross_profit">Margin Kotor (Omzet - HPP)</option>
                  </SelectInput>
                </Field>
                <Field label="% Komisi Treatment">
                  <TextInput
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    disabled={bulkScheme === 'monthly_net'}
                    value={bulkScheme === 'monthly_net' ? 0 : bulkTrtPct}
                    onChange={(e) => setBulkTrtPct(Number(e.target.value))}
                  />
                </Field>
                <Field label="% Komisi Obat/Produk">
                  <TextInput
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    disabled={bulkScheme === 'monthly_net'}
                    value={bulkScheme === 'monthly_net' ? 0 : bulkProdPct}
                    onChange={(e) => setBulkProdPct(Number(e.target.value))}
                  />
                </Field>
                <Field label="Cakupan Transaksi">
                  <SelectInput
                    value={bulkScope}
                    disabled={bulkScheme === 'monthly_net'}
                    onChange={(e) => setBulkScope(e.target.value as CommissionScope)}
                  >
                    <option value="assigned_only">Transaksi Ditangani</option>
                    <option value="all_clinic_sales">Seluruh Omzet Klinik</option>
                  </SelectInput>
                </Field>
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-ink-secondary">
                    Pajak Opsional (PPN / PPh)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-1.5 border border-hairline rounded-xl px-2 py-1.5 bg-canvas">
                      <input
                        type="checkbox"
                        aria-label="Aktifkan PPN default"
                        checked={bulkApplyPpn}
                        onChange={(e) => setBulkApplyPpn(e.target.checked)}
                      />
                      <span className="text-[11px] text-ink-muted">PPN%</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        disabled={!bulkApplyPpn}
                        value={bulkApplyPpn ? bulkPpnPct : 0}
                        onChange={(e) => setBulkPpnPct(Number(e.target.value))}
                        className="w-full min-w-0 bg-transparent text-xs font-medium text-right tabular-nums focus:outline-none disabled:opacity-40"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 border border-hairline rounded-xl px-2 py-1.5 bg-canvas">
                      <input
                        type="checkbox"
                        aria-label="Aktifkan PPh default"
                        checked={bulkApplyPph}
                        onChange={(e) => setBulkApplyPph(e.target.checked)}
                      />
                      <span className="text-[11px] text-ink-muted">PPh%</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        disabled={!bulkApplyPph}
                        value={bulkApplyPph ? bulkPphPct : 0}
                        onChange={(e) => setBulkPphPct(Number(e.target.value))}
                        className="w-full min-w-0 bg-transparent text-xs font-medium text-right tabular-nums focus:outline-none disabled:opacity-40"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button size="sm" onClick={() => setConfirmBulk(true)}>
                  Terapkan ke Semua {ROLE_BADGE_LABEL[bulkRole]}
                </Button>
              </div>
            </div>
          )}

          <DataTable
            data={visibleRules}
            keyExtractor={(r) => r.id}
            searchPlaceholder="Cari nama karyawan atau skema penggajian..."
            searchMatcher={(r, q) =>
              r.staff_name.toLowerCase().includes(q) ||
              SCHEME_LABEL[r.salary_scheme].toLowerCase().includes(q)
            }
            toolbarExtra={
              isPrivileged && canCreate ? (
                <Button size="sm" onClick={() => openRuleModal()}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Atur Karyawan Baru</span>
                </Button>
              ) : null
            }
            columns={[
              {
                key: 'staff',
                header: 'Karyawan',
                render: (r) => (
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{r.staff_name}</span>
                      <Badge tone={r.staff_role === 'doctor' ? 'accent' : 'neutral'}>
                        {ROLE_BADGE_LABEL[r.staff_role]}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-ink-muted mt-0.5">{r.notes || '-'}</p>
                  </div>
                ),
              },
              {
                key: 'scheme',
                header: 'Skema & Cakupan',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-medium">{SCHEME_LABEL[r.salary_scheme]}</p>
                    <p className="text-[10px] text-ink-muted">
                      {r.commission_basis === 'gross_profit' ? 'Basis Margin' : 'Basis Omzet'} •{' '}
                      {r.commission_scope === 'all_clinic_sales' ? 'Semua Klinik' : 'Ditangani'}
                    </p>
                  </div>
                ),
              },
              {
                key: 'salary',
                header: 'Gaji Net / Bln',
                align: 'right',
                render: (r) => (
                  <div className="text-right tabular-nums text-xs">
                    <p className="font-semibold">{formatIDR(r.base_monthly_salary)}</p>
                    <p className="text-[10px] text-ink-muted">
                      Tunj: {formatIDR(r.allowance_amount)}
                    </p>
                  </div>
                ),
              },
              {
                key: 'pct',
                header: 'Komisi / Fee & Pajak',
                align: 'right',
                render: (r) => (
                  <div className="text-right tabular-nums text-xs">
                    {r.salary_scheme === 'per_patient_referral' ? (
                      <p>{formatIDR(r.patient_referral_fee)} / pasien</p>
                    ) : (
                      <p>
                        Treatment: {r.treatment_commission_pct}% • Produk: {r.product_commission_pct}%
                      </p>
                    )}
                    <p className="text-[10px] text-ink-muted">
                      {r.apply_ppn ? `PPN ${r.ppn_pct}%` : 'PPN Off'} •{' '}
                      {r.apply_pph ? `PPh ${r.pph_pct}%` : 'PPh Off'}
                    </p>
                  </div>
                ),
              },
              {
                key: 'actions',
                header: 'Aksi',
                align: 'right',
                render: (r) =>
                  isPrivileged ? (
                    <div className="inline-flex items-center gap-1.5">
                      {canUpdate && (
                        <Button size="sm" variant="secondary" onClick={() => openRuleModal(r)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteRuleTarget(r)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </Button>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] text-ink-muted">Hanya baca</span>
                  ),
              },
            ]}
          />
        </div>
      )}

      {/* TAB 3: SAVED SLIPS & PAYOUT HISTORY */}
      {activeTab === 'payouts' && (
        <div className="space-y-4 animate-tab-enter">
          <DataTable
            data={visiblePayouts}
            keyExtractor={(p) => p.id}
            searchPlaceholder="Cari nomor slip atau nama karyawan..."
            searchMatcher={(p, q) =>
              p.slip_number.toLowerCase().includes(q) ||
              p.staff_name.toLowerCase().includes(q)
            }
            columns={[
              {
                key: 'slip',
                header: 'No. Slip & Periode',
                render: (p) => (
                  <div>
                    <p className="font-mono text-xs font-semibold">{p.slip_number}</p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      {formatDateWIB(p.period_start)} – {formatDateWIB(p.period_end)}
                    </p>
                  </div>
                ),
              },
              {
                key: 'staff',
                header: 'Karyawan',
                render: (p) => (
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{p.staff_name}</span>
                    <Badge tone={p.staff_role === 'doctor' ? 'accent' : 'neutral'}>
                      {ROLE_BADGE_LABEL[p.staff_role]}
                    </Badge>
                  </div>
                ),
              },
              {
                key: 'breakdown',
                header: 'Rincian',
                align: 'right',
                render: (p) => (
                  <div className="text-right text-[11px] tabular-nums">
                    <p>Gaji+Tunj: {formatIDR(p.base_salary_paid + p.allowance_paid)}</p>
                    <p className="text-ink-muted">
                      {p.salary_scheme === 'per_patient_referral'
                        ? `Referral (${p.referral_patient_count} pasien): ${formatIDR(p.referral_fee_amount)}`
                        : `Komisi: ${formatIDR(p.treatment_commission_amount + p.product_commission_amount)}`}
                    </p>
                  </div>
                ),
              },
              {
                key: 'total',
                header: 'Total Dibayarkan',
                align: 'right',
                render: (p) => (
                  <span className="font-semibold tabular-nums">{formatIDR(p.total_payout)}</span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (p) => (
                  <Badge tone={p.status === 'paid' ? 'success' : 'warning'}>
                    {p.status === 'paid' ? 'Dibayar' : 'Draft'}
                  </Badge>
                ),
              },
              {
                key: 'actions',
                header: 'Aksi',
                align: 'right',
                render: (p) => (
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setPayoutSlipPreview(p)}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Slip</span>
                    </Button>
                    {isPrivileged && p.status === 'draft' && (
                      <Button size="sm" onClick={() => setPayTarget(p)}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Bayar</span>
                      </Button>
                    )}
                    {isPrivileged && canDelete && p.status === 'draft' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDeletePayoutTarget(p)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* Individual Calculated Slip Preview Modal */}
      <Modal
        open={Boolean(slipPreview)}
        onClose={() => setSlipPreview(null)}
        title="Slip Rincian Fee Karyawan"
        subtitle={
          slipPreview
            ? `${slipPreview.staffName} • ${periodLabel}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          slipPreview ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setSlipPreview(null)}
              >
                Tutup
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  void handleExport(
                    'csv',
                    buildIndividualSlipPayload(slipPreview),
                    `slip-fee-${slipPreview.staffName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${todayWib}`,
                  )
                }
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-accent" />
                <span>CSV</span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={exporting === 'jpg'}
                onClick={() =>
                  void handleExport(
                    'jpg',
                    buildIndividualSlipPayload(slipPreview),
                    `slip-fee-${slipPreview.staffName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${todayWib}`,
                  )
                }
              >
                <ImageIcon className="h-3.5 w-3.5 text-accent" />
                <span>JPG</span>
              </Button>
              <Button
                size="sm"
                loading={exporting === 'pdf'}
                onClick={() =>
                  void handleExport(
                    'pdf',
                    buildIndividualSlipPayload(slipPreview),
                    `slip-fee-${slipPreview.staffName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${todayWib}`,
                  )
                }
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Export Slip PDF</span>
              </Button>
            </>
          ) : null
        }
      >
        {slipPreview && (
          <div className="space-y-5 text-sm">
            <div className="border-b border-hairline pb-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <BrandLogo variant="full" size="sm" />
                <div>
                  <p className="font-display text-2xl font-semibold text-ink-primary">
                    {slipPreview.staffName}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {ROLE_BADGE_LABEL[slipPreview.staffRole]} • {slipPreview.subtitle}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                  Periode Perhitungan
                </p>
                <p className="font-semibold text-ink-primary">{periodLabel}</p>
                <p className="text-[11px] text-ink-muted">{periodDetail}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
                <p className="text-[10px] uppercase tracking-wider text-ink-muted">Gaji Pokok Net</p>
                <p className="font-semibold tabular-nums mt-1">
                  {formatIDR(slipPreview.baseSalaryAmount)}
                </p>
              </div>
              <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
                <p className="text-[10px] uppercase tracking-wider text-ink-muted">Tunjangan</p>
                <p className="font-semibold tabular-nums mt-1">
                  {formatIDR(slipPreview.allowanceAmount)}
                </p>
              </div>
              {slipPreview.salaryScheme === 'per_patient_referral' ? (
                <>
                  <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                      Pasien Closed Bill
                    </p>
                    <p className="font-semibold tabular-nums mt-1 text-accent">
                      {slipPreview.referralPatientCount} pasien
                    </p>
                  </div>
                  <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                      Total Fee Referral
                    </p>
                    <p className="font-semibold tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
                      {formatIDR(slipPreview.referralFeeAmount)}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                      Komisi Treatment ({slipPreview.treatmentCommissionPct}%)
                    </p>
                    <p className="font-semibold tabular-nums mt-1 text-accent">
                      {formatIDR(slipPreview.treatmentCommissionAmount)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                      Komisi Produk ({slipPreview.productCommissionPct}%)
                    </p>
                    <p className="font-semibold tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
                      {formatIDR(slipPreview.productCommissionAmount)}
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="rounded-xl border border-accent/35 bg-accent-soft/40 px-4 py-3 space-y-1.5">
              {(slipPreview.applyPpn || slipPreview.applyPph) && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary border-b border-accent/20 pb-1.5">
                  <span>Bruto: {formatIDR(slipPreview.grossFee)}</span>
                  <span className="tabular-nums">
                    {slipPreview.applyPpn && `+ PPN (${slipPreview.ppnPct}%): ${formatIDR(slipPreview.ppnAmount)}`}
                    {slipPreview.applyPpn && slipPreview.applyPph ? ' • ' : ''}
                    {slipPreview.applyPph && `- PPh (${slipPreview.pphPct}%): ${formatIDR(slipPreview.pphAmount)}`}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                  Total Penghasilan Bersih Diterima
                </span>
                <span className="font-display text-2xl font-semibold tabular-nums text-ink-primary">
                  {formatIDR(slipPreview.totalFee)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Rincian Transaksi &amp; Item Komisi ({slipPreview.creditedItems.length} item)
              </p>
              <div className="border border-hairline rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-subtle/60 border-b border-hairline text-[10px] uppercase tracking-wider text-ink-muted">
                      <th className="px-3 py-2">Invoice</th>
                      <th className="px-3 py-2">Layanan / Produk</th>
                      <th className="px-3 py-2 text-right">Basis</th>
                      <th className="px-3 py-2 text-center">%</th>
                      <th className="px-3 py-2 text-right">Komisi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {slipPreview.creditedItems.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-5 text-center text-ink-muted">
                          Tidak ada komisi transaksi pada skema/periode ini.
                        </td>
                      </tr>
                    ) : (
                      slipPreview.creditedItems.map((it, idx) => (
                        <tr key={`${it.invoiceNumber}-${idx}`}>
                          <td className="px-3 py-2 font-mono">{it.invoiceNumber}</td>
                          <td className="px-3 py-2">
                            <span className="font-medium">{it.itemName}</span>{' '}
                            <span className="text-ink-muted">({it.qty}×)</span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatIDR(it.basisAmount)}
                          </td>
                          <td className="px-3 py-2 text-center tabular-nums">
                            {it.commissionPct}%
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {formatIDR(it.commissionAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Saved Payout Slip Export Modal */}
      <Modal
        open={Boolean(payoutSlipPreview)}
        onClose={() => setPayoutSlipPreview(null)}
        title={payoutSlipPreview ? `Slip Resmi ${payoutSlipPreview.slip_number}` : 'Slip'}
        maxWidthClass="max-w-xl"
        footer={
          payoutSlipPreview ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setPayoutSlipPreview(null)}
              >
                Tutup
              </Button>
              <Button
                size="sm"
                loading={exporting === 'pdf'}
                onClick={() =>
                  void handleExport(
                    'pdf',
                    {
                      title: `Slip Pembayaran Fee Karyawan — ${payoutSlipPreview.staff_name}`,
                      subtitle: `${ROLE_BADGE_LABEL[payoutSlipPreview.staff_role]} • ${SCHEME_LABEL[payoutSlipPreview.salary_scheme]}`,
                      reportCode: payoutSlipPreview.slip_number,
                      purpose: `Bukti resmi pencairan gaji dan/atau komisi ${payoutSlipPreview.staff_name} periode ${formatDateWIB(payoutSlipPreview.period_start)} s.d. ${formatDateWIB(payoutSlipPreview.period_end)}.`,
                      periodLabel: `${formatDateWIB(payoutSlipPreview.period_start)} s.d. ${formatDateWIB(payoutSlipPreview.period_end)}`,
                      periodDetail: payoutSlipPreview.status === 'paid' ? 'Status: SUDAH DIBAYAR' : 'Status: DRAFT SLIP',
                      doctorLabel: `${payoutSlipPreview.staff_name} (${ROLE_BADGE_LABEL[payoutSlipPreview.staff_role]})`,
                      paymentMethodLabel: payoutSlipPreview.status === 'paid' ? 'Transfer Lunas' : 'Menunggu Pembayaran',
                      preparedBy: `${preparedByName ?? 'Admin Klinik'} (${role.toUpperCase()})`,
                      generatedAt: formatDateTimeWIB(new Date()),
                      logoUrl: '/images/blossome-logo.jpg',
                      kpis: [
                        { label: 'Total Diterima', value: formatIDR(payoutSlipPreview.total_payout) },
                        { label: 'Gaji Net + Tunjangan', value: formatIDR(payoutSlipPreview.base_salary_paid + payoutSlipPreview.allowance_paid) },
                        { label: `Komisi (${payoutSlipPreview.treatment_commission_pct}% / ${payoutSlipPreview.product_commission_pct}%)`, value: formatIDR(payoutSlipPreview.treatment_commission_amount + payoutSlipPreview.product_commission_amount) },
                        { label: 'PPN / PPh Opsional', value: `+${formatIDR(payoutSlipPreview.ppn_amount)} / -${formatIDR(payoutSlipPreview.pph_amount)}` },
                      ],
                      headers: ['Komponen Kompensasi', 'Dasar / Persentase', 'Nominal'],
                      rows: [
                        ['Gaji Pokok Net', SCHEME_LABEL[payoutSlipPreview.salary_scheme], formatIDR(payoutSlipPreview.base_salary_paid)],
                        ['Tunjangan Tetap', 'Per periode slip', formatIDR(payoutSlipPreview.allowance_paid)],
                        ['Komisi Treatment', `${payoutSlipPreview.treatment_commission_pct}% × ${formatIDR(payoutSlipPreview.treatment_sales_base)}`, formatIDR(payoutSlipPreview.treatment_commission_amount)],
                        ['Komisi Obat & Produk', `${payoutSlipPreview.product_commission_pct}% × ${formatIDR(payoutSlipPreview.product_sales_base)}`, formatIDR(payoutSlipPreview.product_commission_amount)],
                        ['PPN Opsional (+)', `${payoutSlipPreview.ppn_pct}%`, formatIDR(payoutSlipPreview.ppn_amount)],
                        ['PPh Opsional (-)', `${payoutSlipPreview.pph_pct}%`, `-${formatIDR(payoutSlipPreview.pph_amount)}`],
                        ['TOTAL PENCAIRAN', payoutSlipPreview.status === 'paid' ? 'LUNAS' : 'DRAFT', formatIDR(payoutSlipPreview.total_payout)],
                      ],
                    },
                    payoutSlipPreview.slip_number.replace(/\//g, '-'),
                  )
                }
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Export Slip PDF</span>
              </Button>
            </>
          ) : null
        }
      >
        {payoutSlipPreview && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <div className="flex items-center gap-3">
                <BrandLogo variant="mark" size="sm" />
                <div>
                  <p className="font-semibold text-ink-primary">{payoutSlipPreview.staff_name}</p>
                  <p className="text-xs text-ink-muted">
                    {formatDateWIB(payoutSlipPreview.period_start)} s.d.{' '}
                    {formatDateWIB(payoutSlipPreview.period_end)}
                  </p>
                </div>
              </div>
              <Badge tone={payoutSlipPreview.status === 'paid' ? 'success' : 'warning'}>
                {payoutSlipPreview.status === 'paid' ? 'Dibayar' : 'Draft'}
              </Badge>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-ink-muted">Gaji Pokok Net</span>
                <span className="tabular-nums font-medium">
                  {formatIDR(payoutSlipPreview.base_salary_paid)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Tunjangan Tetap</span>
                <span className="tabular-nums font-medium">
                  {formatIDR(payoutSlipPreview.allowance_paid)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">
                  Komisi Treatment ({payoutSlipPreview.treatment_commission_pct}%)
                </span>
                <span className="tabular-nums font-medium">
                  {formatIDR(payoutSlipPreview.treatment_commission_amount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">
                  Komisi Obat &amp; Produk ({payoutSlipPreview.product_commission_pct}%)
                </span>
                <span className="tabular-nums font-medium">
                  {formatIDR(payoutSlipPreview.product_commission_amount)}
                </span>
              </div>
              {payoutSlipPreview.ppn_amount > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>PPN Opsional ({payoutSlipPreview.ppn_pct}%)</span>
                  <span className="tabular-nums font-medium">
                    +{formatIDR(payoutSlipPreview.ppn_amount)}
                  </span>
                </div>
              )}
              {payoutSlipPreview.pph_amount > 0 && (
                <div className="flex justify-between text-rose-600 dark:text-rose-400">
                  <span>PPh Opsional ({payoutSlipPreview.pph_pct}%)</span>
                  <span className="tabular-nums font-medium">
                    -{formatIDR(payoutSlipPreview.pph_amount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-hairline text-base font-semibold">
                <span>Total Dibayarkan</span>
                <span className="tabular-nums">{formatIDR(payoutSlipPreview.total_payout)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Rule Form Modal */}
      <Modal
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        title={editingRule ? 'Edit Aturan Fee Karyawan' : 'Atur Skema Fee Karyawan'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRuleModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSaveRule(true)}>Simpan Aturan Fee</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Peran Karyawan" required>
              <SelectInput
                value={ruleRole}
                disabled={Boolean(editingRule)}
                onChange={(e) => {
                  const next = e.target.value as StaffFeeRole;
                  setRuleRole(next);
                  const first =
                    next === 'doctor'
                      ? doctors[0]
                      : next === 'nurse'
                        ? nurses[0]
                        : next === 'marketing'
                          ? marketers[0]
                          : admins[0];
                  setRuleStaffId(first?.id ?? '');
                  if (next === 'marketing') {
                    setSalaryScheme('per_patient_referral');
                    const mkt = marketers.find((m) => m.id === first?.id);
                    setPatientReferralFee(mkt?.default_patient_fee ?? 100000);
                  } else if (salaryScheme === 'per_patient_referral') {
                    setSalaryScheme('commission_only');
                  }
                }}
              >
                <option value="doctor">Dokter</option>
                <option value="nurse">Perawat</option>
                <option value="admin">Admin</option>
                <option value="marketing">Marketing</option>
              </SelectInput>
            </Field>
            <Field label="Nama Karyawan" required>
              <SelectInput
                value={ruleStaffId}
                disabled={Boolean(editingRule)}
                onChange={(e) => setRuleStaffId(e.target.value)}
              >
                {staffOptionsForRole.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>

          <Field label="Sistem Penggajian" required>
            <SelectInput
              value={ruleRole === 'marketing' ? 'per_patient_referral' : salaryScheme}
              disabled={ruleRole === 'marketing'}
              onChange={(e) => setSalaryScheme(e.target.value as SalaryScheme)}
            >
              <option value="monthly_net">Gaji Net per Bulan</option>
              <option value="commission_only">Persentase (%) Treatment &amp; Produk</option>
              <option value="per_patient_referral">Fee per Pasien (Closed Bill)</option>
            </SelectInput>
          </Field>

          {ruleRole === 'marketing' || salaryScheme === 'per_patient_referral' ? (
            <Field label="Tarif Fee per Pasien Closed Bill (IDR)" required>
              <CurrencyInput
                value={patientReferralFee}
                onChange={setPatientReferralFee}
              />
            </Field>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Jumlah Gaji Net / Bulan (IDR)">
                <CurrencyInput
                  value={salaryScheme !== 'monthly_net' ? 0 : baseSalary}
                  disabled={salaryScheme !== 'monthly_net'}
                  onChange={setBaseSalary}
                />
              </Field>
              <Field label="Tunjangan Tetap / Bulan (IDR)">
                <CurrencyInput
                  value={salaryScheme !== 'monthly_net' ? 0 : allowance}
                  disabled={salaryScheme !== 'monthly_net'}
                  onChange={setAllowance}
                />
              </Field>
            </div>
          )}

          <div className="space-y-3 rounded-xl border border-hairline bg-subtle/30 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink-primary">
                Komisi Persentase Treatment &amp; Obat / Produk
              </p>
              {salaryScheme === 'monthly_net' && (
                <Badge tone="neutral">Nonaktif (Skema Gaji Net)</Badge>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="% Komisi Treatment (0 - 100)">
                <TextInput
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  disabled={salaryScheme === 'monthly_net'}
                  value={salaryScheme === 'monthly_net' ? 0 : treatmentPct}
                  onChange={(e) => setTreatmentPct(Number(e.target.value))}
                />
              </Field>
              <Field label="% Komisi Obat / Produk (0 - 100)">
                <TextInput
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  disabled={salaryScheme === 'monthly_net'}
                  value={salaryScheme === 'monthly_net' ? 0 : productPct}
                  onChange={(e) => setProductPct(Number(e.target.value))}
                />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Basis Perhitungan Komisi">
                <SelectInput
                  value={commissionBasis}
                  disabled={salaryScheme === 'monthly_net'}
                  onChange={(e) => setCommissionBasis(e.target.value as CommissionBasis)}
                >
                  <option value="revenue">Omzet Penjualan (Gross)</option>
                  <option value="gross_profit">Margin Kotor (Omzet - HPP)</option>
                </SelectInput>
              </Field>
              <Field label="Cakupan Transaksi">
                <SelectInput
                  value={commissionScope}
                  disabled={salaryScheme === 'monthly_net'}
                  onChange={(e) => setCommissionScope(e.target.value as CommissionScope)}
                >
                  <option value="assigned_only">Transaksi yang Ditangani</option>
                  <option value="all_clinic_sales">Seluruh Penjualan Klinik</option>
                </SelectInput>
              </Field>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-hairline bg-subtle/30 p-3.5">
            <p className="text-xs font-semibold text-ink-primary">
              Pajak Fee Karyawan (PPN &amp; PPh Opsional)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={applyPpn}
                    onChange={(e) => setApplyPpn(e.target.checked)}
                  />
                  <span>Aktifkan PPN (+%)</span>
                </label>
                <TextInput
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  disabled={!applyPpn}
                  value={applyPpn ? ppnPct : 0}
                  onChange={(e) => setPpnPct(Number(e.target.value))}
                  placeholder="Tarif PPN %"
                />
              </div>
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={applyPph}
                    onChange={(e) => setApplyPph(e.target.checked)}
                  />
                  <span>Aktifkan Potongan PPh (-%)</span>
                </label>
                <TextInput
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  disabled={!applyPph}
                  value={applyPph ? pphPct : 0}
                  onChange={(e) => setPphPct(Number(e.target.value))}
                  placeholder="Tarif PPh %"
                />
              </div>
            </div>
          </div>

          <Field label="Catatan Kontrak / Keterangan">
            <TextareaInput
              value={ruleNotes}
              onChange={(e) => setRuleNotes(e.target.value)}
              rows={2}
            />
          </Field>

          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={ruleActive}
              onChange={(e) => setRuleActive(e.target.checked)}
            />
            <span>Aturan Aktif</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSaveRule}
        title="Simpan Aturan Fee?"
        loading={busy}
        onConfirm={handleSaveRule}
        onCancel={() => setConfirmSaveRule(false)}
      />

      <ConfirmDialog
        open={confirmBulk}
        title={`Terapkan ke Seluruh ${ROLE_BADGE_LABEL[bulkRole]}?`}
        loading={busy}
        onConfirm={handleApplyRoleDefaults}
        onCancel={() => setConfirmBulk(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteRuleTarget)}
        title="Hapus Aturan Fee?"
        description={`Aturan untuk "${deleteRuleTarget?.staff_name ?? ''}" akan dihapus.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDeleteRule}
        onCancel={() => setDeleteRuleTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(payTarget)}
        title="Tandai Slip Sudah Dibayar?"
        description={`Slip ${payTarget?.slip_number ?? ''} senilai ${formatIDR(payTarget?.total_payout ?? 0)} akan ditandai Lunas dan dicatat ke Jurnal Arus Kas.`}
        loading={busy}
        onConfirm={handleMarkPaid}
        onCancel={() => setPayTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deletePayoutTarget)}
        title="Hapus Draft Slip Fee?"
        description={`Draft ${deletePayoutTarget?.slip_number ?? ''} akan dihapus permanen.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDeletePayout}
        onCancel={() => setDeletePayoutTarget(null)}
      />
    </div>
  );
}
