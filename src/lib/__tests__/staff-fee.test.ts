import { describe, expect, it } from 'vitest';
import { LocalDemoClinicRepository } from '../services/clinic-repository';
import { createDemoSeedState } from '../services/demo-seed';
import {
  calculatePerformerProfitSummary,
  calculateProfitSummary,
  calculateStaffFees,
} from '../utils/staff-fee-calculator';

describe('Pricing cost RBAC, staff fee payroll & profit reporting', () => {
  it('enforces strict 2-mode payroll (monthly_net vs commission_only) with per-item attribution and proration', () => {
    const seed = createDemoSeedState();

    const fullMonth = calculateStaffFees({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      rules: seed.staff_fee_rules,
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
      prorationMode: 'full_month',
    });

    // Seed Doctor 1 (Clarissa): commission_only 20% trt on tx2 PDRN (3.200k -> 640.000), tx1 facial is attributed to Nurse Salsabila
    const clarissa = fullMonth.rows.find((r) => r.staffId === seed.doctors[0]!.id)!;
    expect(clarissa.salaryScheme).toBe('commission_only');
    expect(clarissa.baseSalaryAmount).toBe(0);
    expect(clarissa.allowanceAmount).toBe(0);
    expect(clarissa.treatmentCommissionAmount).toBe(640000);
    expect(clarissa.productCommissionAmount).toBe(0);
    expect(clarissa.totalFee).toBe(640000);

    // Seed Doctor 2 (Nadia): commission_only 22% trt (850k -> 187.000) + 12% prod (440k -> 52.800) = 239.800
    const nadia = fullMonth.rows.find((r) => r.staffId === seed.doctors[1]!.id)!;
    expect(nadia.salaryScheme).toBe('commission_only');
    expect(nadia.baseSalaryAmount).toBe(0);
    expect(nadia.treatmentCommissionAmount).toBe(187000);
    expect(nadia.productCommissionAmount).toBe(52800);
    expect(nadia.totalFee).toBe(239800);

    // Seed Nurse 1 (Salsabila): commission_only 12% trt on tx1 Facial (450k -> 54.000), product goes to Admin Anastasya
    const salsabila = fullMonth.rows.find((r) => r.staffId === seed.nurses[0]!.id)!;
    expect(salsabila.salaryScheme).toBe('commission_only');
    expect(salsabila.baseSalaryAmount).toBe(0);
    expect(salsabila.treatmentCommissionAmount).toBe(54000);
    expect(salsabila.productCommissionAmount).toBe(0);
    expect(salsabila.totalFee).toBe(54000);

    // Seed Admin 1 (Anastasya): commission_only 8% prod on tx1 Cream (325k -> 26.000)
    const anastasya = fullMonth.rows.find((r) => r.staffId === seed.admins[0]!.id)!;
    expect(anastasya.salaryScheme).toBe('commission_only');
    expect(anastasya.baseSalaryAmount).toBe(0);
    expect(anastasya.productCommissionAmount).toBe(26000);
    expect(anastasya.totalFee).toBe(26000);

    // Seed Admin 2 (Keisha): monthly_net 4.300.000 + 400.000 + 0 commission = 4.700.000
    const keisha = fullMonth.rows.find((r) => r.staffId === seed.admins[1]!.id)!;
    expect(keisha.salaryScheme).toBe('monthly_net');
    expect(keisha.totalCommission).toBe(0);
    expect(keisha.totalFee).toBe(4700000);

    // Even if a legacy rule has salary_scheme='hybrid' with non-zero base salary, non-monthly_net disables baseSalaryAmount & allowanceAmount
    const legacyHybridRules = seed.staff_fee_rules.map((r) =>
      r.staff_id === seed.doctors[0]!.id
        ? { ...r, salary_scheme: 'hybrid' as const, base_monthly_salary: 6500000, allowance_amount: 750000 }
        : r,
    );
    const hybridCheck = calculateStaffFees({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      rules: legacyHybridRules,
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
    });
    const clarissaHybrid = hybridCheck.rows.find((r) => r.staffId === seed.doctors[0]!.id)!;
    expect(clarissaHybrid.baseSalaryAmount).toBe(0);
    expect(clarissaHybrid.allowanceAmount).toBe(0);
    expect(clarissaHybrid.totalFee).toBe(640000);

    // Prorated calculation (15 days out of 31-day December = ~0.4839)
    const prorated = calculateStaffFees({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      rules: seed.staff_fee_rules,
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
      dateFrom: '2026-12-01',
      dateTo: '2026-12-15',
      prorationMode: 'prorated',
    });
    expect(prorated.periodDays).toBe(15);
    expect(prorated.prorationFactor).toBeLessThan(1);
    const keishaProrated = prorated.rows.find((r) => r.staffId === seed.admins[1]!.id)!;
    expect(keishaProrated.baseSalaryAmount).toBeLessThan(keisha.baseSalaryAmount);
  });

  it('computes accurate Gross Profit (Keuntungan Kotor) and Net Profit (Keuntungan Bersih)', () => {
    const seed = createDemoSeedState();
    const feeCalc = calculateStaffFees({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      rules: seed.staff_fee_rules,
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
    });

    const profit = calculateProfitSummary({
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
      staffFeeExpense: feeCalc.totals.grandTotalFee,
    });

    // Seed paid transactions: 775,000 + 3,100,000 + 1,250,000 = 5,125,000
    expect(profit.netRevenue).toBe(5125000);
    // HPP treatments: 135k + 1280k + 295k = 1,710,000; products: 145k + 195k = 340,000; BHP: 71,200; fee cost: 25,000
    expect(profit.treatmentCostTotal).toBe(1710000);
    expect(profit.productCostTotal).toBe(340000);
    expect(profit.bhpCostTotal).toBe(71200);
    expect(profit.additionalFeeCostTotal).toBe(25000);
    expect(profit.totalHpp).toBe(2146200);
    expect(profit.grossProfit).toBe(5125000 - 2146200);
    expect(profit.netProfit).toBe(profit.grossProfit - feeCalc.totals.grandTotalFee);

    // Performer breakdown (Dokter, Perawat, Admin) should have zero double-counting of item revenues
    const performerRows = calculatePerformerProfitSummary({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
      staffFeeRows: feeCalc.rows,
    });
    const totalPerformerRevenue = performerRows.reduce((s, r) => s + r.totalRevenue, 0);
    expect(totalPerformerRevenue).toBe(profit.treatmentRevenue + profit.productRevenue);

    const clarissaPerf = performerRows.find((r) => r.staffId === seed.doctors[0]!.id)!;
    expect(clarissaPerf.treatmentRevenue).toBe(3200000);
    expect(clarissaPerf.staffFeeExpense).toBe(640000);

    const salsabilaPerf = performerRows.find((r) => r.staffId === seed.nurses[0]!.id)!;
    expect(salsabilaPerf.treatmentRevenue).toBe(450000);
    expect(salsabilaPerf.staffFeeExpense).toBe(54000);
  });

  it('persists Nurse CRUD, per-item performer attribution, role fee defaults, payout cashflow posting, and tx cost snapshots', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);
    const adminSession = await repo.login('admin@blossome.clinic', 'BlossomeUser2026!');

    // 1. Nurse CRUD
    const createdNurse = await repo.saveNurse({
      full_name: 'Ns. Clarine Putri, S.Kep',
      str_number: '12.02.5.2.25.9999001',
      shift: 'Pagi',
      phone: '0812-0001-9900',
      email: 'clarine@blossome.clinic',
      address: 'Jakarta Selatan',
      is_active: true,
    });
    expect((await repo.listNurses()).some((n) => n.id === createdNurse.id)).toBe(true);

    // 2. Finalize tx with nurse + admin + cost snapshots
    const trt = seed.treatments[0]!;
    const prod = seed.products[0]!;
    const tx = await repo.finalizeTransactionAtomic(adminSession, {
      appointment_id: null,
      patient_id: seed.patients[0]!.id,
      doctor_id: seed.doctors[0]!.id,
      nurse_id: createdNurse.id,
      handled_by_admin_id: seed.admins[0]!.id,
      items: [
        {
          item_type: 'treatment',
          reference_id: trt.id,
          item_name: trt.name,
          qty: 2,
          unit_price: trt.base_price,
          unit_cost: trt.cost_price,
          performer_role: 'nurse',
          performer_id: createdNurse.id,
          performer_name: createdNurse.full_name,
        },
        {
          item_type: 'product',
          reference_id: prod.id,
          item_name: prod.name,
          qty: 1,
          unit_price: prod.sell_price,
          unit_cost: prod.cost_price,
        },
      ],
      bhp_usages: [],
      additional_fees: [],
      discount_amount: 0,
      payment_method: 'qris',
      cash_received: trt.base_price * 2 + prod.sell_price,
      payment_reference: 'QRIS-TEST-991',
    });

    expect(tx.nurse_id).toBe(createdNurse.id);
    expect(tx.handled_by_admin_id).toBe(seed.admins[0]!.id);
    expect(tx.item_cost_total).toBe(trt.cost_price * 2 + prod.cost_price);
    expect(tx.items[0]?.performer_role).toBe('nurse');
    expect(tx.items[0]?.performer_id).toBe(createdNurse.id);
    // Product item without explicit performer falls back cleanly to handled_by_admin_id
    expect(tx.items[1]?.performer_role).toBe('admin');
    expect(tx.items[1]?.performer_id).toBe(seed.admins[0]!.id);

    // 3. Apply role fee defaults (commission_only must force base_monthly_salary = 0)
    const updatedRules = await repo.applyRoleFeeDefaults('admin', {
      staffRole: 'nurse',
      salaryScheme: 'commission_only',
      baseMonthlySalary: 4000000,
      treatmentPct: 8,
      productPct: 6,
    });
    expect(
      updatedRules.every(
        (r) =>
          r.base_monthly_salary === 0 &&
          r.allowance_amount === 0 &&
          r.treatment_commission_pct === 8 &&
          r.product_commission_pct === 6,
      ),
    ).toBe(true);

    // 4. Create payout draft and mark paid -> posts outflow_staff_fee to cashflow ledger
    const payout = await repo.saveStaffFeePayout('admin', adminSession.profile!.id, {
      staff_id: createdNurse.id,
      staff_role: 'nurse',
      staff_name: createdNurse.full_name,
      period_start: '2026-12-01',
      period_end: '2026-12-17',
      salary_scheme: 'hybrid',
      base_salary_paid: 4000000,
      allowance_paid: 300000,
      treatment_sales_base: trt.base_price * 2,
      treatment_commission_pct: 8,
      treatment_commission_amount: Math.round(trt.base_price * 2 * 0.08),
      product_sales_base: prod.sell_price,
      product_commission_pct: 6,
      product_commission_amount: Math.round(prod.sell_price * 0.06),
      total_payout: 4300000 + Math.round(trt.base_price * 2 * 0.08) + Math.round(prod.sell_price * 0.06),
      status: 'draft',
      paid_at: null,
      notes: 'Uji slip fee perawat',
    });
    expect(payout.status).toBe('draft');

    const paid = await repo.markStaffFeePayoutPaid('admin', payout.id, adminSession.profile!.id);
    expect(paid.status).toBe('paid');

    const ledger = await repo.listCashflowLedger();
    expect(
      ledger.some(
        (l) =>
          l.flow_type === 'outflow_staff_fee' &&
          l.amount === paid.total_payout &&
          (l.description ?? '').includes(paid.slip_number),
      ),
    ).toBe(true);

    // Cannot delete already-paid slip
    await expect(repo.deleteStaffFeePayout('admin', paid.id)).rejects.toThrow();

    // Clean up nurse
    await repo.deleteNurse(createdNurse.id);
    expect((await repo.listNurses()).some((n) => n.id === createdNurse.id)).toBe(false);
  });

  it('supports optional PPN (+%) & PPh (-%) taxes and disables commission % on monthly_net scheme', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);

    // Default rule has no PPN/PPh active
    const baseCalc = calculateStaffFees({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      rules: seed.staff_fee_rules,
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
    });
    const baseDoc1 = baseCalc.rows.find((r) => r.staffId === seed.doctors[0]!.id)!;
    expect(baseDoc1.applyPpn).toBe(false);
    expect(baseDoc1.ppnAmount).toBe(0);
    expect(baseDoc1.applyPph).toBe(false);
    expect(baseDoc1.pphAmount).toBe(0);

    // Enable optional PPN 11% and PPh 2.5% on Doctor 1
    const doc1Rule = seed.staff_fee_rules.find((r) => r.staff_id === seed.doctors[0]!.id)!;
    await repo.saveStaffFeeRule(
      'admin',
      {
        ...doc1Rule,
        apply_ppn: true,
        ppn_pct: 11,
        apply_pph: true,
        pph_pct: 2.5,
      },
      doc1Rule.id,
    );

    const updatedRules = await repo.listStaffFeeRules();
    const taxCalc = calculateStaffFees({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      rules: updatedRules,
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
    });
    const taxedDoc1 = taxCalc.rows.find((r) => r.staffId === seed.doctors[0]!.id)!;
    expect(taxedDoc1.grossFee).toBe(640000);
    expect(taxedDoc1.ppnAmount).toBe(Math.round(640000 * 0.11));
    expect(taxedDoc1.pphAmount).toBe(Math.round(640000 * 0.025));
    expect(taxedDoc1.totalFee).toBe(
      taxedDoc1.grossFee + taxedDoc1.ppnAmount - taxedDoc1.pphAmount,
    );

    // Switching role scheme to monthly_net disables & resets commission percentages to 0
    const netAdminRules = await repo.applyRoleFeeDefaults('admin', {
      staffRole: 'admin',
      salaryScheme: 'monthly_net',
      baseMonthlySalary: 5000000,
      treatmentPct: 20,
      productPct: 15,
      applyPpn: false,
      ppnPct: 0,
      applyPph: true,
      pphPct: 2,
    });
    expect(
      netAdminRules.every(
        (r) =>
          r.salary_scheme === 'monthly_net' &&
          r.base_monthly_salary === 5000000 &&
          r.treatment_commission_pct === 0 &&
          r.product_commission_pct === 0 &&
          r.apply_pph === true &&
          r.pph_pct === 2,
      ),
    ).toBe(true);
  });
});
