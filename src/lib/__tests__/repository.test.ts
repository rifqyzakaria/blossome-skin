import { describe, expect, it } from 'vitest';
import { LocalDemoClinicRepository } from '../services/clinic-repository';
import { createDemoSeedState } from '../services/demo-seed';

describe('ClinicRepository business invariants & isolation', () => {
  it('hides Superuser from non-superuser user & admin queries', async () => {
    const repo = new LocalDemoClinicRepository(createDemoSeedState());

    const adminUsers = await repo.listVisibleUsers('admin');
    expect(adminUsers.some((u) => u.role === 'superuser' || u.is_hidden)).toBe(false);

    const adminList = await repo.listAdmins('admin');
    expect(adminList.length).toBeGreaterThan(0);

    const superUsers = await repo.listVisibleUsers('superuser');
    expect(superUsers.some((u) => u.role === 'superuser' && u.is_hidden)).toBe(true);
  });

  it('prevents double booking on occupied slots and releases cancelled slots', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);
    const adminSession = await repo.login('admin@blossome.clinic', 'BlossomeUser2026!');

    const doctor = seed.doctors[0]!;
    const patient = seed.patients[2]!;
    const schedule = seed.doctor_schedules[0]!;

    const slotsBefore = await repo.getAvailableDoctorSlots(
      doctor.id,
      schedule.practice_date,
    );
    // Occupied slots from seed (09:30, 10:30) must NOT appear in available slots
    expect(slotsBefore.some((s) => s.start_time === '09:30')).toBe(false);
    expect(slotsBefore.some((s) => s.start_time === '10:30')).toBe(false);

    const openSlot = slotsBefore[0]!;
    const booking = await repo.createBookingAtomic(adminSession, {
      schedule_id: openSlot.schedule_id,
      doctor_id: doctor.id,
      patient_id: patient.id,
      treatment_id: seed.treatments[0]!.id,
      appointment_date: openSlot.practice_date,
      start_time: openSlot.start_time,
      end_time: openSlot.end_time,
      notes: 'Tes booking atomik',
    });

    // Double booking same slot must throw
    await expect(
      repo.createBookingAtomic(adminSession, {
        schedule_id: openSlot.schedule_id,
        doctor_id: doctor.id,
        patient_id: patient.id,
        treatment_id: null,
        appointment_date: openSlot.practice_date,
        start_time: openSlot.start_time,
        end_time: openSlot.end_time,
        notes: null,
      }),
    ).rejects.toThrow();

    // Cancelling releases the slot back into available pool
    await repo.updateAppointmentStatus(adminSession, booking.id, 'cancelled');
    const slotsAfterCancel = await repo.getAvailableDoctorSlots(
      doctor.id,
      schedule.practice_date,
    );
    expect(
      slotsAfterCancel.some((s) => s.start_time === openSlot.start_time),
    ).toBe(true);
  });

  it('atomically deducts product & BHP stocks, posts cashflow ledger, and writes audit log', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);
    const adminSession = await repo.login('admin@blossome.clinic', 'BlossomeUser2026!');

    const product = seed.products[0]!;
    const bhp = seed.bhp_items[0]!;
    const fee = seed.additional_fee_types[0]!;
    const initialProdStock = product.stock_qty;
    const initialBhpStock = bhp.stock_qty;

    const tx = await repo.finalizeTransactionAtomic(adminSession, {
      appointment_id: null,
      patient_id: seed.patients[0]!.id,
      doctor_id: seed.doctors[0]!.id,
      items: [
        {
          item_type: 'product',
          reference_id: product.id,
          item_name: product.name,
          qty: 2,
          unit_price: product.sell_price,
        },
      ],
      bhp_usages: [
        {
          bhp_id: bhp.id,
          bhp_name: bhp.name,
          unit: bhp.unit,
          qty_used: 4,
          unit_cost: bhp.unit_cost,
        },
      ],
      additional_fees: [
        {
          fee_type_id: fee.id,
          fee_name: fee.name,
          amount: fee.default_amount,
        },
      ],
      discount_amount: 10000,
      payment_method: 'cash',
      cash_received: 700000,
      payment_reference: null,
    });

    expect(tx.invoice_number).toMatch(/^INV\/BC\/\d{8}\/\d{4}$/);
    expect(tx.grand_total).toBe(product.sell_price * 2 + fee.default_amount - 10000);
    expect(tx.bhp_cost_total).toBe(bhp.unit_cost * 4);

    const updatedProducts = await repo.listProducts();
    const updatedProduct = updatedProducts.find((p) => p.id === product.id)!;
    expect(updatedProduct.stock_qty).toBe(initialProdStock - 2);

    const updatedBhps = await repo.listBhpItems();
    const updatedBhp = updatedBhps.find((b) => b.id === bhp.id)!;
    expect(updatedBhp.stock_qty).toBe(initialBhpStock - 4);

    const ledger = await repo.listCashflowLedger();
    expect(
      ledger.some(
        (l) =>
          l.transaction_id === tx.id &&
          l.flow_type === 'inflow' &&
          l.amount === tx.grand_total,
      ),
    ).toBe(true);
    expect(
      ledger.some(
        (l) =>
          l.transaction_id === tx.id &&
          l.flow_type === 'outflow_bhp' &&
          l.amount === tx.bhp_cost_total,
      ),
    ).toBe(true);

    // Non-superuser cannot read audit logs
    await expect(repo.listAuditLogs('admin')).rejects.toThrow();

    const auditLogs = await repo.listAuditLogs('superuser');
    expect(
      auditLogs.some(
        (a) => a.table_name === 'transactions' && a.record_id === tx.id,
      ),
    ).toBe(true);
  });

  it('restricts additional fee mutations to Superuser only', async () => {
    const repo = new LocalDemoClinicRepository(createDemoSeedState());
    await expect(
      repo.saveAdditionalFeeType('admin', {
        name: 'Biaya Ilegal',
        default_amount: 10000,
        is_active: true,
      }),
    ).rejects.toThrow();
  });

  it('supports Account CRUD with mandatory address, superuser isolation, and RBAC role boundaries', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);

    // Missing or too-short address is rejected
    await expect(
      repo.saveUserAccount('admin', {
        full_name: 'No Address User',
        email: 'noaddr@blossome.clinic',
        address: 'ab',
        role: 'doctor',
        is_active: true,
        password: 'BlossomeUser2026!',
      }),
    ).rejects.toThrow();

    // Admin cannot create or edit a Superuser account
    await expect(
      repo.saveUserAccount('admin', {
        full_name: 'Illegal Superuser',
        email: 'illegal.su@blossome.clinic',
        address: 'Jl. Dharmawangsa No. 18, Jakarta Selatan',
        role: 'superuser',
        is_active: true,
        password: 'BlossomeUser2026!',
      }),
    ).rejects.toThrow();

    // Admin creates a new Doctor account and can log in with it
    const createdDoc = await repo.saveUserAccount('admin', {
      full_name: 'dr. Aurelia Putri',
      email: 'new.doctor.test@blossome.clinic',
      address: 'Jl. Senopati No. 22, Jakarta Selatan',
      role: 'doctor',
      is_active: true,
      password: 'BlossomeUser2026!',
    });
    expect(createdDoc.role).toBe('doctor');
    expect(createdDoc.address).toBe('Jl. Senopati No. 22, Jakarta Selatan');

    // Duplicate email is rejected
    await expect(
      repo.saveUserAccount('admin', {
        full_name: 'Duplicate User',
        email: 'new.doctor.test@blossome.clinic',
        address: 'Jl. Kemang Timur No. 5, Jakarta Selatan',
        role: 'patient',
        is_active: true,
        password: 'BlossomeUser2026!',
      }),
    ).rejects.toThrow();

    // Created doctor can log in and has linked doctor detail
    const docSession = await repo.login('new.doctor.test@blossome.clinic', 'BlossomeUser2026!');
    expect(docSession.profile?.id).toBe(createdDoc.id);
    expect(docSession.doctorDetail?.user_id).toBe(createdDoc.id);

    // Admin can update Doctor account including address
    const updatedDoc = await repo.saveUserAccount(
      'admin',
      {
        full_name: 'dr. Aurelia Putri, Sp.D.V.E',
        email: 'new.doctor.test@blossome.clinic',
        address: 'Jl. Gunawarman No. 99, Jakarta Selatan',
        role: 'doctor',
        is_active: true,
      },
      createdDoc.id,
    );
    expect(updatedDoc.full_name).toBe('dr. Aurelia Putri, Sp.D.V.E');
    expect(updatedDoc.address).toBe('Jl. Gunawarman No. 99, Jakarta Selatan');

    // Cannot delete own active account
    await expect(
      repo.deleteUserAccount('admin', createdDoc.id, createdDoc.id),
    ).rejects.toThrow();

    // Delete removes profile & linked doctor record
    await repo.deleteUserAccount('superuser', createdDoc.id);
    const docsAfterDelete = await repo.listDoctors();
    expect(docsAfterDelete.some((d) => d.user_id === createdDoc.id)).toBe(false);

    // RBAC boundaries: Admin can update doctor/patient RBAC, but NOT admin RBAC
    const docPerm = seed.rbac_permissions.find(
      (p) => p.role === 'doctor' && p.module_key === 'treatments',
    )!;
    const updatedDocPerm = await repo.updateRbacPermission('admin', {
      ...docPerm,
      can_update: true,
    });
    expect(updatedDocPerm.can_update).toBe(true);

    const adminPerm = seed.rbac_permissions.find(
      (p) => p.role === 'admin' && p.module_key === 'treatments',
    )!;
    await expect(
      repo.updateRbacPermission('admin', { ...adminPerm, can_delete: true }),
    ).rejects.toThrow();

    const suUpdatedAdminPerm = await repo.updateRbacPermission('superuser', {
      ...adminPerm,
      can_delete: true,
    });
    expect(suUpdatedAdminPerm.can_delete).toBe(true);
  });

  it('supports Treatment Category CRUD with in-use protection and schedule deletion guards', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);

    const categories = await repo.listTreatmentCategories();
    expect(categories.length).toBeGreaterThanOrEqual(8);

    // Cannot delete a category that is still used by existing treatments
    const facialCat = categories.find((c) => c.name === 'Facial')!;
    await expect(repo.deleteTreatmentCategory(facialCat.id)).rejects.toThrow();

    // Create, update, and delete unused treatment category
    const createdCat = await repo.saveTreatmentCategory({
      name: 'Laser Therapy',
      description: 'Terapi laser medis',
      sub_categories: [],
      is_active: true,
    });
    expect(createdCat.name).toBe('Laser Therapy');

    const updatedCat = await repo.saveTreatmentCategory(
      {
        name: 'Laser & Light',
        description: 'Terapi laser dan cahaya',
        sub_categories: [],
        is_active: true,
      },
      createdCat.id,
    );
    expect(updatedCat.name).toBe('Laser & Light');

    await repo.deleteTreatmentCategory(createdCat.id);
    const afterDelete = await repo.listTreatmentCategories();
    expect(afterDelete.some((c) => c.id === createdCat.id)).toBe(false);

    // Schedule with active appointment cannot be deleted; fresh schedule without bookings can be deleted
    const busySched = seed.doctor_schedules[0]!;
    await expect(repo.deleteDoctorSchedule(busySched.id)).rejects.toThrow();

    const freshSched = await repo.saveDoctorSchedule({
      doctor_id: seed.doctors[0]!.id,
      practice_date: '2026-12-30',
      start_time: '09:00',
      end_time: '12:00',
      slot_duration_min: 30,
      status: 'available',
    });
    await repo.deleteDoctorSchedule(freshSched.id);
    const scheds = await repo.listDoctorSchedules();
    expect(scheds.some((s) => s.id === freshSched.id)).toBe(false);
  });
});
