import { describe, expect, it } from 'vitest';
import { createDemoSeedState } from '@/lib/services/demo-seed';
import { LocalDemoClinicRepository } from '@/lib/services/clinic-repository';
import { calculateStaffFees } from '@/lib/utils/staff-fee-calculator';
import type { StaffFeeRule, TransactionRecord } from '@/lib/schemas';

describe('Multi-identifier Login, Marketing Referral Fee & Sequential Clinical Workflow', () => {
  it('supports login using username, email, and normalized phone numbers (including nurse and marketing)', async () => {
    const repo = new LocalDemoClinicRepository(createDemoSeedState());

    const byUsername = await repo.login('dinda.mkt', 'BlossomeUser2026!');
    expect(byUsername.profile?.role).toBe('marketing');
    expect(byUsername.profile?.username).toBe('dinda.mkt');
    expect(byUsername.marketingDetail?.referral_code).toBe('MKT-001');

    const byEmail = await repo.login('salsabila.perawat@blossome.clinic', 'BlossomeUser2026!');
    expect(byEmail.profile?.role).toBe('nurse');
    expect(byEmail.nurseDetail?.str_number).toBeTruthy();

    const byFormattedPhone = await repo.login('0812-8800-4001', 'BlossomeUser2026!');
    expect(byFormattedPhone.profile?.id).toBe(byUsername.profile?.id);

    const byPlus62 = await repo.login('+6281288004001', 'BlossomeUser2026!');
    expect(byPlus62.profile?.id).toBe(byUsername.profile?.id);

    const by62 = await repo.login('6281288004001', 'BlossomeUser2026!');
    expect(by62.profile?.id).toBe(byUsername.profile?.id);

    await expect(repo.login('unknown.user', 'BlossomeUser2026!')).rejects.toThrow();
    await expect(repo.login('dinda.mkt', 'WrongPassword!')).rejects.toThrow();
  });

  it('accumulates marketing referral fee strictly from paid / closed bill transactions and respects custom fee rules', () => {
    const seed = createDemoSeedState();
    const dinda = seed.marketers[0]!;
    const raka = seed.marketers[1]!;

    // Default fee from marketer master (Dinda default_patient_fee = 100.000, tx1 paid for pat1)
    const defaultResult = calculateStaffFees({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      marketers: seed.marketers,
      patients: seed.patients,
      rules: seed.staff_fee_rules,
      transactions: seed.transactions,
      treatments: seed.treatments,
      products: seed.products,
    });

    const dindaDefaultRow = defaultResult.rows.find(
      (r) => r.staffRole === 'marketing' && r.staffId === dinda.id,
    );
    expect(dindaDefaultRow).toBeDefined();
    expect(dindaDefaultRow?.referralPatientCount).toBe(1);
    expect(dindaDefaultRow?.patientReferralFee).toBe(100000);
    expect(dindaDefaultRow?.referralFeeAmount).toBe(100000);
    expect(dindaDefaultRow?.totalFee).toBe(100000);
    expect(defaultResult.totals.totalReferralFee).toBe(100000);

    // Override with explicit StaffFeeRule for Dinda = 150.000 & add a cancelled tx for Raka (must NOT count)
    const baseTx = seed.transactions[0]!;
    const extraPaidTx: TransactionRecord = {
      ...baseTx,
      id: 'tx-paid-dinda-2',
      invoice_number: 'INV-TEST-002',
      patient_id: 'pat-extra-1',
      marketing_id: dinda.id,
      payment_status: 'paid',
    };
    const cancelledTxForRaka: TransactionRecord = {
      ...baseTx,
      id: 'tx-cancelled-raka',
      invoice_number: 'INV-TEST-003',
      patient_id: 'pat-extra-2',
      marketing_id: raka.id,
      payment_status: 'cancelled',
    };

    const customRule: StaffFeeRule = {
      id: 'rule-mkt-dinda',
      created_at: baseTx.created_at,
      updated_at: baseTx.created_at,
      staff_id: dinda.id,
      staff_role: 'marketing',
      staff_name: dinda.full_name,
      salary_scheme: 'per_patient_referral',
      base_monthly_salary: 0,
      allowance_amount: 0,
      treatment_commission_pct: 0,
      product_commission_pct: 0,
      patient_referral_fee: 150000,
      commission_basis: 'revenue',
      commission_scope: 'assigned_only',
      apply_ppn: false,
      ppn_pct: 0,
      apply_pph: false,
      pph_pct: 0,
      notes: '',
      is_active: true,
    };

    const customResult = calculateStaffFees({
      doctors: seed.doctors,
      nurses: seed.nurses,
      admins: seed.admins,
      marketers: seed.marketers,
      patients: seed.patients,
      rules: [...seed.staff_fee_rules, customRule],
      transactions: [...seed.transactions, extraPaidTx, cancelledTxForRaka],
      treatments: seed.treatments,
      products: seed.products,
    });

    const dindaUpdated = customResult.rows.find(
      (r) => r.staffRole === 'marketing' && r.staffId === dinda.id,
    );
    const rakaRow = customResult.rows.find(
      (r) => r.staffRole === 'marketing' && r.staffId === raka.id,
    );

    expect(dindaUpdated?.referralPatientCount).toBe(2);
    expect(dindaUpdated?.patientReferralFee).toBe(150000);
    expect(dindaUpdated?.referralFeeAmount).toBe(300000);
    expect(dindaUpdated?.totalFee).toBe(300000);

    expect(rakaRow?.referralPatientCount).toBe(0);
    expect(rakaRow?.referralFeeAmount).toBe(0);
  });

  it('enforces sequential clinical workflow and delivers notifications to patient, doctor, nurse, admin, and marketing', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);

    const patientSession = await repo.login('sabrina', 'BlossomeUser2026!');
    const doctorSession = await repo.login('drclarissa', 'BlossomeUser2026!');
    const nurseSession = await repo.login('salsabila', 'BlossomeUser2026!');
    const adminSession = await repo.login('admin', 'BlossomeUser2026!');
    const marketingSession = await repo.login('dinda.mkt', 'BlossomeUser2026!');

    const availableSchedule = seed.doctor_schedules.find(
      (s) => s.doctor_id === seed.doctors[0]!.id && s.status === 'available',
    )!;

    // Step 1: Patient books treatment slot
    const booked = await repo.createBookingAtomic(patientSession, {
      schedule_id: availableSchedule.id,
      doctor_id: availableSchedule.doctor_id,
      patient_id: seed.patients[0]!.id,
      treatment_id: seed.treatments[0]!.id,
      appointment_date: availableSchedule.practice_date,
      start_time: '15:00',
      end_time: '15:30',
      notes: 'Tes alur beruntut',
    });
    expect(booked.status).toBe('booked');

    const docNotifsAfterBook = await repo.listNotificationsForSession(doctorSession);
    const adminNotifsAfterBook = await repo.listNotificationsForSession(adminSession);
    const nurseNotifsAfterBook = await repo.listNotificationsForSession(nurseSession);
    expect(docNotifsAfterBook.some((n) => n.category === 'booking' && n.appointment_id === booked.id)).toBe(true);
    expect(adminNotifsAfterBook.some((n) => n.category === 'booking' && n.appointment_id === booked.id)).toBe(true);
    expect(nurseNotifsAfterBook.some((n) => n.category === 'booking' && n.appointment_id === booked.id)).toBe(true);

    // Invalid jump: cannot skip directly from booked -> awaiting_payment
    await expect(
      repo.updateAppointmentStatus(doctorSession, booked.id, 'awaiting_payment'),
    ).rejects.toThrow();

    // Step 2: Admin checks patient in & assigns nurse
    const checkedIn = await repo.updateAppointmentStatus(adminSession, booked.id, 'checked_in', {
      nurseId: seed.nurses[0]!.id,
    });
    expect(checkedIn.status).toBe('checked_in');
    expect(checkedIn.nurse_id).toBe(seed.nurses[0]!.id);

    const docNotifsAfterCheckIn = await repo.listNotificationsForSession(doctorSession);
    const nurseNotifsAfterCheckIn = await repo.listNotificationsForSession(nurseSession);
    expect(docNotifsAfterCheckIn.some((n) => n.category === 'check_in' && n.appointment_id === booked.id)).toBe(true);
    expect(nurseNotifsAfterCheckIn.some((n) => n.category === 'check_in' && n.appointment_id === booked.id)).toBe(true);

    // Step 3: Doctor starts treatment
    const inTreatment = await repo.updateAppointmentStatus(
      doctorSession,
      booked.id,
      'in_treatment',
    );
    expect(inTreatment.status).toBe('in_treatment');
    expect(inTreatment.started_at).toBeTruthy();

    const adminNotifsAfterStart = await repo.listNotificationsForSession(adminSession);
    expect(adminNotifsAfterStart.some((n) => n.category === 'treatment_start' && n.appointment_id === booked.id)).toBe(true);

    // Step 4: Doctor completes clinical treatment -> awaiting_payment
    const awaitingPayment = await repo.updateAppointmentStatus(
      doctorSession,
      booked.id,
      'awaiting_payment',
    );
    expect(awaitingPayment.status).toBe('awaiting_payment');
    expect(awaitingPayment.treatment_completed_at).toBeTruthy();

    const adminNotifsAfterDone = await repo.listNotificationsForSession(adminSession);
    expect(adminNotifsAfterDone.some((n) => n.category === 'ready_billing' && n.appointment_id === booked.id)).toBe(true);

    // Step 5: Admin processes Closed Bill payment
    const trt = seed.treatments[0]!;
    const tx = await repo.finalizeTransactionAtomic(adminSession, {
      appointment_id: booked.id,
      patient_id: seed.patients[0]!.id,
      doctor_id: booked.doctor_id,
      nurse_id: seed.nurses[0]!.id,
      handled_by_admin_id: seed.admins[0]!.id,
      marketing_id: null,
      payment_method: 'qris',
      cash_received: 0,
      payment_reference: 'QRIS-TEST-001',
      discount_amount: 0,
      items: [
        {
          item_type: 'treatment',
          reference_id: trt.id,
          item_name: trt.name,
          qty: 1,
          unit_price: trt.base_price,
          unit_cost: trt.cost_price,
          performer_role: 'doctor',
          performer_id: booked.doctor_id,
          performer_name: null,
        },
      ],
      bhp_usages: [],
      additional_fees: [],
    });
    expect(tx.payment_status).toBe('paid');
    expect(tx.marketing_id).toBe(seed.marketers[0]!.id);

    const appts = await repo.listAppointmentsForRole(adminSession);
    const closedAppt = appts.find((a) => a.id === booked.id);
    expect(closedAppt?.status).toBe('completed');
    expect(closedAppt?.closed_at).toBeTruthy();

    // Closed Bill notifications delivered to Patient, Doctor, and Marketing
    const patientNotifs = await repo.listNotificationsForSession(patientSession);
    const doctorNotifs = await repo.listNotificationsForSession(doctorSession);
    const marketingNotifs = await repo.listNotificationsForSession(marketingSession);

    expect(patientNotifs.some((n) => n.category === 'closed_bill' && n.transaction_id === tx.id)).toBe(true);
    expect(doctorNotifs.some((n) => n.category === 'closed_bill' && n.transaction_id === tx.id)).toBe(true);
    expect(marketingNotifs.some((n) => n.category === 'closed_bill' && n.transaction_id === tx.id)).toBe(true);
  });
});
