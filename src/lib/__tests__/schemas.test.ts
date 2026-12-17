import { describe, expect, it } from 'vitest';
import {
  FinalizeTransactionInputSchema,
  INJECTION_SUB_CATEGORIES,
  TREATMENT_CATEGORIES,
  TreatmentInputSchema,
} from '../schemas';
import {
  generateBookingCode,
  generateInvoiceNumber,
  generateMrNumber,
} from '../utils/invoice';

describe('Zod domain schemas & code generators', () => {
  it('enforces all 8 mandatory treatment categories and 6 Injection sub-categories', () => {
    expect(TREATMENT_CATEGORIES).toHaveLength(8);
    expect(INJECTION_SUB_CATEGORIES).toHaveLength(6);

    const invalidInjection = TreatmentInputSchema.safeParse({
      code: 'TRT-INJ-99',
      name: 'Test Injection',
      category: 'Injection',
      sub_category: null,
      duration_minutes: 30,
      base_price: 500000,
      description: '',
      is_active: true,
    });
    expect(invalidInjection.success).toBe(false);

    const invalidFacial = TreatmentInputSchema.safeParse({
      code: 'TRT-FAC-99',
      name: 'Test Facial',
      category: 'Facial',
      sub_category: 'Botox',
      duration_minutes: 30,
      base_price: 500000,
      description: '',
      is_active: true,
    });
    expect(invalidFacial.success).toBe(false);

    const validInjection = TreatmentInputSchema.safeParse({
      code: 'TRT-INJ-99',
      name: 'DNA Salmon Test',
      category: 'Injection',
      sub_category: 'PDRN DNA Salmon',
      duration_minutes: 45,
      base_price: 3000000,
      description: '',
      is_active: true,
    });
    expect(validInjection.success).toBe(true);
  });

  it('validates payment method rules for cash, transfer, and qris', () => {
    const patId = '10000000-0004-4000-8000-000000000001';
    const refId = '10000000-0020-4000-8000-000000000001';

    const underpaidCash = FinalizeTransactionInputSchema.safeParse({
      patient_id: patId,
      items: [
        {
          item_type: 'treatment',
          reference_id: refId,
          item_name: 'Facial',
          qty: 1,
          unit_price: 450000,
        },
      ],
      payment_method: 'cash',
      cash_received: 300000,
    });
    expect(underpaidCash.success).toBe(false);

    const missingRefQris = FinalizeTransactionInputSchema.safeParse({
      patient_id: patId,
      items: [
        {
          item_type: 'treatment',
          reference_id: refId,
          item_name: 'Facial',
          qty: 1,
          unit_price: 450000,
        },
      ],
      payment_method: 'qris',
      payment_reference: '',
    });
    expect(missingRefQris.success).toBe(false);
  });

  it('formats invoice, booking, and MR codes consistently', () => {
    const sampleDate = new Date('2026-12-16T10:30:00Z'); // 17:30 WIB on 2026-12-16
    expect(generateInvoiceNumber(sampleDate, 7)).toBe('INV/BC/20261216/0007');
    expect(generateBookingCode(sampleDate, 12)).toBe('BK-20261216-0012');
    expect(generateMrNumber(2026, 42)).toBe('RM-2026-0042');
  });
});
