import type {
  AdminDetail,
  CommissionBasis,
  CommissionScope,
  DoctorDetail,
  MarketingDetail,
  NurseDetail,
  PatientDetail,
  Product,
  SalaryScheme,
  StaffFeeRole,
  StaffFeeRule,
  TransactionRecord,
  Treatment,
} from '@/lib/schemas';

export type ProrationMode = 'full_month' | 'prorated';

export interface StaffCreditedLine {
  invoiceNumber: string;
  transactionDatetime: string;
  itemType: 'treatment' | 'product' | 'referral';
  itemName: string;
  qty: number;
  revenue: number;
  cost: number;
  basisAmount: number;
  commissionPct: number;
  commissionAmount: number;
}

export interface CalculatedStaffFeeRow {
  staffId: string;
  staffRole: StaffFeeRole;
  staffName: string;
  subtitle: string;
  ruleId: string | null;
  salaryScheme: SalaryScheme;
  commissionBasis: CommissionBasis;
  commissionScope: CommissionScope;
  prorationFactor: number;
  baseMonthlySalary: number;
  allowanceMonthly: number;
  baseSalaryAmount: number;
  allowanceAmount: number;
  treatmentCommissionPct: number;
  productCommissionPct: number;
  treatmentSalesBase: number;
  treatmentCommissionAmount: number;
  productSalesBase: number;
  productCommissionAmount: number;
  referralPatientCount: number;
  patientReferralFee: number;
  referralFeeAmount: number;
  totalCommission: number;
  grossFee: number;
  applyPpn: boolean;
  ppnPct: number;
  ppnAmount: number;
  applyPph: boolean;
  pphPct: number;
  pphAmount: number;
  totalFee: number;
  transactionCount: number;
  creditedItems: StaffCreditedLine[];
  notes: string;
}

export interface StaffFeeCalculationResult {
  rows: CalculatedStaffFeeRow[];
  periodDays: number | null;
  prorationFactor: number;
  totals: {
    staffCount: number;
    totalBaseSalary: number;
    totalAllowance: number;
    totalTreatmentCommission: number;
    totalProductCommission: number;
    totalReferralFee: number;
    totalCommission: number;
    totalPpn: number;
    totalPph: number;
    grandTotalFee: number;
  };
}

export interface ProfitSummaryResult {
  transactionCount: number;
  grossSales: number;
  discountTotal: number;
  additionalFeeTotal: number;
  netRevenue: number;
  treatmentRevenue: number;
  productRevenue: number;
  treatmentCostTotal: number;
  productCostTotal: number;
  additionalFeeCostTotal: number;
  bhpCostTotal: number;
  totalHpp: number;
  grossProfit: number;
  grossMarginPct: number;
  staffFeeExpense: number;
  netProfit: number;
  netMarginPct: number;
}

export interface PerformerProfitRow {
  staffId: string;
  staffRole: StaffFeeRole;
  staffName: string;
  subtitle: string;
  transactionCount: number;
  treatmentQty: number;
  productQty: number;
  treatmentRevenue: number;
  productRevenue: number;
  totalRevenue: number;
  itemCostTotal: number;
  bhpShareCost: number;
  totalHpp: number;
  grossProfit: number;
  grossMarginPct: number;
  staffFeeExpense: number;
  netProfit: number;
  netMarginPct: number;
}

export function roundIDR(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0));
}

export function countPeriodDays(dateFrom: string, dateTo: string): number | null {
  if (!dateFrom || !dateTo) return null;
  const start = Date.parse(`${dateFrom}T00:00:00Z`);
  const end = Date.parse(`${dateTo}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.round((end - start) / 86_400_000) + 1;
}

export function getProrationFactor(
  dateFrom: string,
  dateTo: string,
  mode: ProrationMode,
): { periodDays: number | null; factor: number } {
  const periodDays = countPeriodDays(dateFrom, dateTo);
  if (mode === 'full_month' || periodDays === null) {
    return { periodDays, factor: 1 };
  }
  const referenceMonthDays = dateFrom ? new Date(
    Date.UTC(Number(dateFrom.slice(0, 4)), Number(dateFrom.slice(5, 7)), 0),
  ).getUTCDate() : 30;
  const denom = Math.max(28, referenceMonthDays || 30);
  const factor = Math.min(1, Number((periodDays / denom).toFixed(4)));
  return { periodDays, factor };
}

function txInPeriod(tx: TransactionRecord, dateFrom: string, dateTo: string): boolean {
  if (tx.payment_status !== 'paid') return false;
  const day = tx.transaction_datetime.slice(0, 10);
  if (dateFrom && day < dateFrom) return false;
  if (dateTo && day > dateTo) return false;
  return true;
}

function resolveLineCost(
  item: TransactionRecord['items'][number],
  treatmentMap: Map<string, Treatment>,
  productMap: Map<string, Product>,
): number {
  if (typeof item.line_cost_total === 'number' && item.line_cost_total > 0) {
    return item.line_cost_total;
  }
  if (typeof item.unit_cost_snapshot === 'number' && item.unit_cost_snapshot > 0) {
    return roundIDR(item.unit_cost_snapshot * item.qty);
  }
  if (item.item_type === 'treatment') {
    const trt = treatmentMap.get(item.reference_id);
    return roundIDR((trt?.cost_price ?? 0) * item.qty);
  }
  const prod = productMap.get(item.reference_id);
  return roundIDR((prod?.cost_price ?? 0) * item.qty);
}

interface RosterStaffMember {
  id: string;
  role: StaffFeeRole;
  name: string;
  subtitle: string;
}

function buildActiveStaffRoster(params: {
  doctors: readonly DoctorDetail[];
  nurses: readonly NurseDetail[];
  admins: readonly AdminDetail[];
  marketers?: readonly MarketingDetail[];
  rules?: readonly StaffFeeRule[];
}): RosterStaffMember[] {
  const { doctors, nurses, admins, marketers = [], rules = [] } = params;
  const roster: RosterStaffMember[] = [
    ...doctors
      .filter((d) => d.is_active)
      .map((d) => ({
        id: d.id,
        role: 'doctor' as const,
        name: d.full_name,
        subtitle: d.specialization,
      })),
    ...nurses
      .filter((n) => n.is_active)
      .map((n) => ({
        id: n.id,
        role: 'nurse' as const,
        name: n.full_name,
        subtitle: `Perawat • ${n.shift}`,
      })),
    ...admins
      .filter((a) => a.is_active)
      .map((a) => ({
        id: a.id,
        role: 'admin' as const,
        name: a.full_name,
        subtitle: `${a.position} • ${a.shift}`,
      })),
    ...marketers
      .filter((m) => m.is_active)
      .map((m) => ({
        id: m.id,
        role: 'marketing' as const,
        name: m.full_name,
        subtitle: `Marketing • ${m.referral_code}`,
      })),
  ];

  // Include active rules whose staff record may have been deactivated or customized
  const rosterKeys = new Set(roster.map((m) => `${m.role}:${m.id}`));
  for (const rule of rules) {
    const key = `${rule.staff_role}:${rule.staff_id}`;
    if (rule.is_active && !rosterKeys.has(key)) {
      roster.push({
        id: rule.staff_id,
        role: rule.staff_role,
        name: rule.staff_name,
        subtitle:
          rule.staff_role === 'doctor'
            ? 'Dokter'
            : rule.staff_role === 'nurse'
              ? 'Perawat'
              : rule.staff_role === 'marketing'
                ? 'Marketing'
                : 'Admin',
      });
      rosterKeys.add(key);
    }
  }
  return roster;
}

/** Resolves the single credited performer for a transaction item, preventing double-counting. */
export function resolveItemCreditedPerformer(
  item: TransactionRecord['items'][number],
  tx: Pick<TransactionRecord, 'doctor_id' | 'nurse_id' | 'handled_by_admin_id'>,
): { role: StaffFeeRole; id: string } | null {
  if (item.performer_role && item.performer_id) {
    return { role: item.performer_role, id: item.performer_id };
  }
  if (item.item_type === 'treatment') {
    if (tx.doctor_id) return { role: 'doctor', id: tx.doctor_id };
    if (tx.nurse_id) return { role: 'nurse', id: tx.nurse_id };
    return null;
  }
  if (tx.handled_by_admin_id) return { role: 'admin', id: tx.handled_by_admin_id };
  if (tx.doctor_id) return { role: 'doctor', id: tx.doctor_id };
  if (tx.nurse_id) return { role: 'nurse', id: tx.nurse_id };
  return null;
}

export function calculateStaffFees(params: {
  doctors: readonly DoctorDetail[];
  nurses: readonly NurseDetail[];
  admins: readonly AdminDetail[];
  marketers?: readonly MarketingDetail[];
  patients?: readonly PatientDetail[];
  rules: readonly StaffFeeRule[];
  transactions: readonly TransactionRecord[];
  treatments: readonly Treatment[];
  products: readonly Product[];
  dateFrom?: string;
  dateTo?: string;
  prorationMode?: ProrationMode;
}): StaffFeeCalculationResult {
  const {
    doctors,
    nurses,
    admins,
    marketers = [],
    patients = [],
    rules,
    transactions,
    treatments,
    products,
    dateFrom = '',
    dateTo = '',
    prorationMode = 'full_month',
  } = params;

  const treatmentMap = new Map(treatments.map((t) => [t.id, t]));
  const productMap = new Map(products.map((p) => [p.id, p]));
  const marketerMap = new Map(marketers.map((m) => [m.id, m]));
  const patientMap = new Map(patients.map((p) => [p.id, p]));
  const ruleByKey = new Map<string, StaffFeeRule>();
  for (const r of rules) {
    if (r.is_active) {
      ruleByKey.set(`${r.staff_role}:${r.staff_id}`, r);
    }
  }

  const paidTxs = transactions.filter((tx) => txInPeriod(tx, dateFrom, dateTo));
  const { periodDays, factor } = getProrationFactor(dateFrom, dateTo, prorationMode);

  const roster = buildActiveStaffRoster({ doctors, nurses, admins, marketers, rules });

  const rows: CalculatedStaffFeeRow[] = roster.map((member) => {
    const rule = ruleByKey.get(`${member.role}:${member.id}`);
    const marketer = member.role === 'marketing' ? marketerMap.get(member.id) : undefined;
    const salaryScheme: SalaryScheme =
      rule?.salary_scheme ??
      (member.role === 'marketing'
        ? 'per_patient_referral'
        : member.role === 'doctor'
          ? 'commission_only'
          : 'monthly_net');
    const commissionBasis: CommissionBasis = rule?.commission_basis ?? 'revenue';
    const commissionScope: CommissionScope =
      rule?.commission_scope ??
      (member.role === 'admin' ? 'all_clinic_sales' : 'assigned_only');

    const isReferralMode =
      member.role === 'marketing' || salaryScheme === 'per_patient_referral';
    const hasSalaryPart = !isReferralMode && salaryScheme === 'monthly_net';
    const hasCommissionPart = !isReferralMode && !hasSalaryPart;

    const baseMonthlySalary = hasSalaryPart ? (rule?.base_monthly_salary ?? 0) : 0;
    const allowanceMonthly = hasSalaryPart ? (rule?.allowance_amount ?? 0) : 0;

    const baseSalaryAmount = roundIDR(baseMonthlySalary * factor);
    const allowanceAmount = roundIDR(allowanceMonthly * factor);

    const treatmentCommissionPct = hasCommissionPart
      ? (rule?.treatment_commission_pct ?? 0)
      : 0;
    const productCommissionPct = hasCommissionPart
      ? (rule?.product_commission_pct ?? 0)
      : 0;

    const patientReferralFee = isReferralMode
      ? rule
        ? rule.patient_referral_fee
        : (marketer?.default_patient_fee ?? 0)
      : 0;

    let treatmentSalesBase = 0;
    let productSalesBase = 0;
    let treatmentCommissionAmount = 0;
    let productCommissionAmount = 0;
    let referralPatientCount = 0;
    let referralFeeAmount = 0;
    const creditedTxIds = new Set<string>();
    const creditedItems: StaffCreditedLine[] = [];

    if (isReferralMode) {
      for (const tx of paidTxs) {
        const patient = patientMap.get(tx.patient_id);
        const matchedMarketingId = tx.marketing_id ?? patient?.referred_by_marketing_id ?? null;
        if (matchedMarketingId !== member.id) continue;

        referralPatientCount += 1;
        referralFeeAmount += patientReferralFee;
        creditedTxIds.add(tx.id);
        creditedItems.push({
          invoiceNumber: tx.invoice_number,
          transactionDatetime: tx.transaction_datetime,
          itemType: 'referral',
          itemName: patient?.full_name ?? 'Pasien Referral',
          qty: 1,
          revenue: tx.grand_total,
          cost: 0,
          basisAmount: tx.grand_total,
          commissionPct: 0,
          commissionAmount: patientReferralFee,
        });
      }
    } else if (hasCommissionPart && (treatmentCommissionPct > 0 || productCommissionPct > 0)) {
      for (const tx of paidTxs) {
        let txCredited = false;
        for (const item of tx.items) {
          const performer = resolveItemCreditedPerformer(item, tx);
          const itemMatches =
            commissionScope === 'all_clinic_sales' ||
            (performer !== null &&
              performer.role === member.role &&
              performer.id === member.id);

          if (!itemMatches) continue;

          const pct =
            item.item_type === 'treatment'
              ? treatmentCommissionPct
              : productCommissionPct;
          if (pct <= 0) continue;

          const cost = resolveLineCost(item, treatmentMap, productMap);
          const basisAmount =
            commissionBasis === 'gross_profit'
              ? Math.max(0, item.line_total - cost)
              : item.line_total;
          const commAmt = roundIDR((basisAmount * pct) / 100);

          if (item.item_type === 'treatment') {
            treatmentSalesBase += basisAmount;
            treatmentCommissionAmount += commAmt;
          } else {
            productSalesBase += basisAmount;
            productCommissionAmount += commAmt;
          }

          txCredited = true;
          creditedItems.push({
            invoiceNumber: tx.invoice_number,
            transactionDatetime: tx.transaction_datetime,
            itemType: item.item_type,
            itemName: item.item_name_snapshot,
            qty: item.qty,
            revenue: item.line_total,
            cost,
            basisAmount,
            commissionPct: pct,
            commissionAmount: commAmt,
          });
        }
        if (txCredited) {
          creditedTxIds.add(tx.id);
        }
      }
    }

    const totalCommission =
      treatmentCommissionAmount + productCommissionAmount + referralFeeAmount;
    const grossFee = baseSalaryAmount + allowanceAmount + totalCommission;
    const applyPpn = Boolean(rule?.apply_ppn);
    const ppnPct = applyPpn ? (rule?.ppn_pct ?? 0) : 0;
    const ppnAmount = applyPpn && ppnPct > 0 ? roundIDR((grossFee * ppnPct) / 100) : 0;

    const applyPph = Boolean(rule?.apply_pph);
    const pphPct = applyPph ? (rule?.pph_pct ?? 0) : 0;
    const pphAmount = applyPph && pphPct > 0 ? roundIDR((grossFee * pphPct) / 100) : 0;

    const totalFee = Math.max(0, grossFee + ppnAmount - pphAmount);

    return {
      staffId: member.id,
      staffRole: member.role,
      staffName: member.name,
      subtitle: member.subtitle,
      ruleId: rule?.id ?? null,
      salaryScheme,
      commissionBasis,
      commissionScope,
      prorationFactor: factor,
      baseMonthlySalary,
      allowanceMonthly,
      baseSalaryAmount,
      allowanceAmount,
      treatmentCommissionPct,
      productCommissionPct,
      treatmentSalesBase,
      treatmentCommissionAmount,
      productSalesBase,
      productCommissionAmount,
      referralPatientCount,
      patientReferralFee,
      referralFeeAmount,
      totalCommission,
      grossFee,
      applyPpn,
      ppnPct,
      ppnAmount,
      applyPph,
      pphPct,
      pphAmount,
      totalFee,
      transactionCount: creditedTxIds.size,
      creditedItems,
      notes: rule?.notes ?? '',
    };
  });

  const totals = rows.reduce(
    (acc, row) => {
      acc.staffCount += 1;
      acc.totalBaseSalary += row.baseSalaryAmount;
      acc.totalAllowance += row.allowanceAmount;
      acc.totalTreatmentCommission += row.treatmentCommissionAmount;
      acc.totalProductCommission += row.productCommissionAmount;
      acc.totalReferralFee += row.referralFeeAmount;
      acc.totalCommission += row.totalCommission;
      acc.totalPpn += row.ppnAmount;
      acc.totalPph += row.pphAmount;
      acc.grandTotalFee += row.totalFee;
      return acc;
    },
    {
      staffCount: 0,
      totalBaseSalary: 0,
      totalAllowance: 0,
      totalTreatmentCommission: 0,
      totalProductCommission: 0,
      totalReferralFee: 0,
      totalCommission: 0,
      totalPpn: 0,
      totalPph: 0,
      grandTotalFee: 0,
    },
  );

  return {
    rows,
    periodDays,
    prorationFactor: factor,
    totals,
  };
}

export function calculateProfitSummary(params: {
  transactions: readonly TransactionRecord[];
  treatments: readonly Treatment[];
  products: readonly Product[];
  staffFeeExpense: number;
}): ProfitSummaryResult {
  const { transactions, treatments, products, staffFeeExpense } = params;
  const treatmentMap = new Map(treatments.map((t) => [t.id, t]));
  const productMap = new Map(products.map((p) => [p.id, p]));

  const paidTxs = transactions.filter((t) => t.payment_status === 'paid');
  let grossSales = 0;
  let discountTotal = 0;
  let additionalFeeTotal = 0;
  let netRevenue = 0;
  let treatmentRevenue = 0;
  let productRevenue = 0;
  let treatmentCostTotal = 0;
  let productCostTotal = 0;
  let additionalFeeCostTotal = 0;
  let bhpCostTotal = 0;

  for (const tx of paidTxs) {
    grossSales += tx.subtotal;
    discountTotal += tx.discount_amount;
    additionalFeeTotal += tx.additional_fee_total;
    netRevenue += tx.grand_total;
    bhpCostTotal += tx.bhp_cost_total;

    for (const item of tx.items) {
      const cost = resolveLineCost(item, treatmentMap, productMap);
      if (item.item_type === 'treatment') {
        treatmentRevenue += item.line_total;
        treatmentCostTotal += cost;
      } else {
        productRevenue += item.line_total;
        productCostTotal += cost;
      }
    }

    for (const fee of tx.additional_fees) {
      additionalFeeCostTotal += fee.unit_cost_snapshot ?? 0;
    }
  }

  const totalHpp =
    treatmentCostTotal + productCostTotal + additionalFeeCostTotal + bhpCostTotal;
  const grossProfit = netRevenue - totalHpp;
  const grossMarginPct =
    netRevenue > 0 ? Number(((grossProfit / netRevenue) * 100).toFixed(1)) : 0;
  const netProfit = grossProfit - staffFeeExpense;
  const netMarginPct =
    netRevenue > 0 ? Number(((netProfit / netRevenue) * 100).toFixed(1)) : 0;

  return {
    transactionCount: paidTxs.length,
    grossSales,
    discountTotal,
    additionalFeeTotal,
    netRevenue,
    treatmentRevenue,
    productRevenue,
    treatmentCostTotal,
    productCostTotal,
    additionalFeeCostTotal,
    bhpCostTotal,
    totalHpp,
    grossProfit,
    grossMarginPct,
    staffFeeExpense,
    netProfit,
    netMarginPct,
  };
}

export function calculatePerformerProfitSummary(params: {
  doctors: readonly DoctorDetail[];
  nurses: readonly NurseDetail[];
  admins: readonly AdminDetail[];
  transactions: readonly TransactionRecord[];
  treatments: readonly Treatment[];
  products: readonly Product[];
  staffFeeRows?: readonly CalculatedStaffFeeRow[];
}): PerformerProfitRow[] {
  const {
    doctors,
    nurses,
    admins,
    transactions,
    treatments,
    products,
    staffFeeRows = [],
  } = params;

  const treatmentMap = new Map(treatments.map((t) => [t.id, t]));
  const productMap = new Map(products.map((p) => [p.id, p]));
  const feeByKey = new Map(
    staffFeeRows.map((row) => [`${row.staffRole}:${row.staffId}`, row.totalFee]),
  );

  const roster = buildActiveStaffRoster({ doctors, nurses, admins });
  const rosterMap = new Map(roster.map((m) => [`${m.role}:${m.id}`, m]));

  interface Acc {
    staffId: string;
    staffRole: StaffFeeRole;
    staffName: string;
    subtitle: string;
    txIds: Set<string>;
    treatmentQty: number;
    productQty: number;
    treatmentRevenue: number;
    productRevenue: number;
    itemCostTotal: number;
    bhpShareCost: number;
  }

  const accMap = new Map<string, Acc>();
  const getOrCreateAcc = (role: StaffFeeRole, id: string, fallbackName?: string | null): Acc => {
    const key = `${role}:${id}`;
    const existing = accMap.get(key);
    if (existing) return existing;
    const member = rosterMap.get(key);
    const created: Acc = {
      staffId: id,
      staffRole: role,
      staffName: member?.name ?? fallbackName ?? 'Staf Klinik',
      subtitle:
        member?.subtitle ??
        (role === 'doctor'
          ? 'Dokter'
          : role === 'nurse'
            ? 'Perawat'
            : role === 'marketing'
              ? 'Marketing'
              : 'Admin'),
      txIds: new Set<string>(),
      treatmentQty: 0,
      productQty: 0,
      treatmentRevenue: 0,
      productRevenue: 0,
      itemCostTotal: 0,
      bhpShareCost: 0,
    };
    accMap.set(key, created);
    return created;
  };

  const paidTxs = transactions.filter((t) => t.payment_status === 'paid');
  for (const tx of paidTxs) {
    const treatmentRevInTx = tx.items
      .filter((i) => i.item_type === 'treatment')
      .reduce((acc, i) => acc + i.line_total, 0);
    const bhpDenominator = treatmentRevInTx > 0 ? treatmentRevInTx : tx.subtotal;

    for (const item of tx.items) {
      const performer = resolveItemCreditedPerformer(item, tx);
      if (!performer) continue;
      const acc = getOrCreateAcc(performer.role, performer.id, item.performer_name);
      const cost = resolveLineCost(item, treatmentMap, productMap);
      const bhpShare =
        tx.bhp_cost_total > 0 && bhpDenominator > 0
          ? treatmentRevInTx > 0
            ? item.item_type === 'treatment'
              ? roundIDR((tx.bhp_cost_total * item.line_total) / bhpDenominator)
              : 0
            : roundIDR((tx.bhp_cost_total * item.line_total) / bhpDenominator)
          : 0;

      acc.txIds.add(tx.id);
      if (item.item_type === 'treatment') {
        acc.treatmentQty += item.qty;
        acc.treatmentRevenue += item.line_total;
      } else {
        acc.productQty += item.qty;
        acc.productRevenue += item.line_total;
      }
      acc.itemCostTotal += cost;
      acc.bhpShareCost += bhpShare;
    }
  }

  // Ensure staff with fixed fee expense appear in breakdown even if sales = 0
  for (const feeRow of staffFeeRows) {
    if (feeRow.totalFee > 0) {
      getOrCreateAcc(feeRow.staffRole, feeRow.staffId, feeRow.staffName);
    }
  }

  const results: PerformerProfitRow[] = [];
  for (const acc of accMap.values()) {
    const totalRevenue = acc.treatmentRevenue + acc.productRevenue;
    const totalHpp = acc.itemCostTotal + acc.bhpShareCost;
    const grossProfit = totalRevenue - totalHpp;
    const grossMarginPct =
      totalRevenue > 0 ? Number(((grossProfit / totalRevenue) * 100).toFixed(1)) : 0;
    const staffFeeExpense = feeByKey.get(`${acc.staffRole}:${acc.staffId}`) ?? 0;
    const netProfit = grossProfit - staffFeeExpense;
    const netMarginPct =
      totalRevenue > 0 ? Number(((netProfit / totalRevenue) * 100).toFixed(1)) : 0;

    if (totalRevenue === 0 && staffFeeExpense === 0) continue;

    results.push({
      staffId: acc.staffId,
      staffRole: acc.staffRole,
      staffName: acc.staffName,
      subtitle: acc.subtitle,
      transactionCount: acc.txIds.size,
      treatmentQty: acc.treatmentQty,
      productQty: acc.productQty,
      treatmentRevenue: acc.treatmentRevenue,
      productRevenue: acc.productRevenue,
      totalRevenue,
      itemCostTotal: acc.itemCostTotal,
      bhpShareCost: acc.bhpShareCost,
      totalHpp,
      grossProfit,
      grossMarginPct,
      staffFeeExpense,
      netProfit,
      netMarginPct,
    });
  }

  return results.sort(
    (a, b) => b.totalRevenue - a.totalRevenue || a.staffName.localeCompare(b.staffName),
  );
}
