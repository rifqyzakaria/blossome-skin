import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDemoSeedState } from '@/lib/services/demo-seed';
import { LocalDemoClinicRepository } from '@/lib/services/clinic-repository';
import { createTimedFetch } from '@/lib/supabase/fetch';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Stock Monitoring & Network Resilience', () => {
  it('supports in, out, and opname adjustments for product and BHP while enforcing permissions and non-negative stock', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);

    const adminSession = await repo.login('admin', 'BlossomeUser2026!');
    const nurseSession = await repo.login('salsabila', 'BlossomeUser2026!');
    const patientSession = await repo.login('sabrina', 'BlossomeUser2026!');
    const marketingSession = await repo.login('dinda.mkt', 'BlossomeUser2026!');

    const product = seed.products[0]!;
    const bhp = seed.bhp_items[0]!;

    // Admin restocks product (+10)
    const prodIn = await repo.adjustInventoryStock(adminSession, {
      item_type: 'product',
      item_id: product.id,
      movement_type: 'in',
      qty: 10,
      notes: 'Restock test',
    });
    expect(prodIn.stock_before).toBe(product.stock_qty);
    expect(prodIn.stock_after).toBe(product.stock_qty + 10);
    expect(prodIn.movement.qty_change).toBe(10);

    // Admin reduces product (-5)
    const prodOut = await repo.adjustInventoryStock(adminSession, {
      item_type: 'product',
      item_id: product.id,
      movement_type: 'out',
      qty: 5,
      notes: 'Sample test',
    });
    expect(prodOut.stock_after).toBe(product.stock_qty + 5);
    expect(prodOut.movement.qty_change).toBe(-5);

    // Prevent negative stock
    await expect(
      repo.adjustInventoryStock(adminSession, {
        item_type: 'product',
        item_id: product.id,
        movement_type: 'out',
        qty: 99999,
        notes: 'Over withdraw',
      }),
    ).rejects.toThrow();

    // Nurse can adjust BHP (opname), but NOT retail products
    const bhpOpname = await repo.adjustInventoryStock(nurseSession, {
      item_type: 'bhp',
      item_id: bhp.id,
      movement_type: 'opname',
      qty: 550,
      notes: 'Hitung fisik',
    });
    expect(bhpOpname.stock_after).toBe(550);
    expect(bhpOpname.movement.movement_type).toBe('opname');

    await expect(
      repo.adjustInventoryStock(nurseSession, {
        item_type: 'product',
        item_id: product.id,
        movement_type: 'in',
        qty: 1,
        notes: 'Denied',
      }),
    ).rejects.toThrow();

    // Patient & marketing cannot adjust stock
    await expect(
      repo.adjustInventoryStock(patientSession, {
        item_type: 'bhp',
        item_id: bhp.id,
        movement_type: 'in',
        qty: 1,
        notes: 'Denied',
      }),
    ).rejects.toThrow();

    await expect(
      repo.adjustInventoryStock(marketingSession, {
        item_type: 'product',
        item_id: product.id,
        movement_type: 'in',
        qty: 1,
        notes: 'Denied',
      }),
    ).rejects.toThrow();

    const movements = await repo.listStockMovements(10);
    expect(movements[0]?.item_id).toBe(bhp.id);
    expect(movements[1]?.item_id).toBe(product.id);
  });

  it('logs automatic outflow movements when finalizing a transaction with products and BHP', async () => {
    const seed = createDemoSeedState();
    const repo = new LocalDemoClinicRepository(seed);
    const adminSession = await repo.login('admin', 'BlossomeUser2026!');

    const product = seed.products[0]!;
    const bhp = seed.bhp_items[0]!;
    const initialProdStock = product.stock_qty;
    const initialBhpStock = bhp.stock_qty;

    const tx = await repo.finalizeTransactionAtomic(adminSession, {
      appointment_id: null,
      patient_id: seed.patients[0]!.id,
      doctor_id: seed.doctors[0]!.id,
      nurse_id: seed.nurses[0]!.id,
      handled_by_admin_id: seed.admins[0]!.id,
      marketing_id: null,
      payment_method: 'qris',
      cash_received: 0,
      payment_reference: 'QRIS-STK-001',
      discount_amount: 0,
      items: [
        {
          item_type: 'product',
          reference_id: product.id,
          item_name: product.name,
          qty: 2,
          unit_price: product.sell_price,
          unit_cost: product.cost_price,
          performer_role: 'admin',
          performer_id: seed.admins[0]!.id,
          performer_name: null,
        },
      ],
      bhp_usages: [
        {
          bhp_id: bhp.id,
          bhp_name: bhp.name,
          unit: bhp.unit,
          qty_used: 5,
          unit_cost: bhp.unit_cost,
        },
      ],
      additional_fees: [],
    });

    const movements = await repo.listStockMovements(20);
    const prodMove = movements.find(
      (m) => m.item_type === 'product' && m.item_id === product.id && m.notes.includes(tx.invoice_number),
    );
    const bhpMove = movements.find(
      (m) => m.item_type === 'bhp' && m.item_id === bhp.id && m.notes.includes(tx.invoice_number),
    );

    expect(prodMove).toBeDefined();
    expect(prodMove?.movement_type).toBe('out');
    expect(prodMove?.qty_change).toBe(-2);
    expect(prodMove?.stock_before).toBe(initialProdStock);
    expect(prodMove?.stock_after).toBe(initialProdStock - 2);

    expect(bhpMove).toBeDefined();
    expect(bhpMove?.movement_type).toBe('out');
    expect(bhpMove?.qty_change).toBe(-5);
    expect(bhpMove?.stock_before).toBe(initialBhpStock);
    expect(bhpMove?.stock_after).toBe(initialBhpStock - 5);
  });

  it('aborts stalled Supabase fetch requests after timeout and forwards external abort signals', async () => {
    vi.useFakeTimers();

    const stalledFetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason ?? new Error('aborted'));
        });
      });
    });
    vi.stubGlobal('fetch', stalledFetch);

    const timedFetch = createTimedFetch(500);
    const timeoutPromise = timedFetch('http://example.local/health');

    vi.advanceTimersByTime(550);
    await expect(timeoutPromise).rejects.toThrow(/timeout/i);

    const externalController = new AbortController();
    const externalPromise = timedFetch('http://example.local/health', {
      signal: externalController.signal,
    });
    externalController.abort(new Error('manual cancel'));
    await expect(externalPromise).rejects.toThrow(/manual cancel/i);
  });
});
