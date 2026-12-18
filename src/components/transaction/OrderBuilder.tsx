'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Minus, Plus, ReceiptText, Trash2 } from 'lucide-react';
import {
  TREATMENT_CATEGORIES,
  type AdditionalFeeType,
  type AdminDetail,
  type BhpItem,
  type DoctorDetail,
  type MarketingDetail,
  type NurseDetail,
  type PatientDetail,
  type PerformerRole,
  type Product,
  type ProductCategory,
  type TransactionBhpInput,
  type TransactionFeeInput,
  type TransactionItemInput,
  type TransactionRecord,
  type Treatment,
} from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import {
  calculateTransactionTotals,
  formatIDR,
  mulMoney,
} from '@/lib/utils/currency';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Field, SelectInput } from '@/components/ui/Field';
import { useToast } from '@/components/ui/ToastProvider';
import { BhpSelector } from './BhpSelector';
import { CatalogMultiSelect, type CatalogOption } from './CatalogMultiSelect';

const PaymentModal = dynamic(
  () => import('./PaymentModal').then((m) => m.PaymentModal),
  { ssr: false },
);

interface OrderBuilderProps {
  patients: PatientDetail[];
  doctors: DoctorDetail[];
  nurses?: NurseDetail[];
  admins?: AdminDetail[];
  marketers?: MarketingDetail[];
  treatments: Treatment[];
  products: Product[];
  productCategories: ProductCategory[];
  bhpItems: BhpItem[];
  feeTypes: AdditionalFeeType[];
  prefillAppointment: AppointmentEnriched | null;
  onFinalized: (tx: TransactionRecord) => Promise<void>;
}

export function OrderBuilder({
  patients,
  doctors,
  nurses = [],
  admins = [],
  marketers = [],
  treatments,
  products,
  productCategories,
  bhpItems,
  feeTypes,
  prefillAppointment,
  onFinalized,
}: OrderBuilderProps) {
  const { session } = useClinicSession();
  const { pushToast } = useToast();

  const [patientId, setPatientId] = useState<string>(
    prefillAppointment?.patient_id ?? patients[0]?.id ?? '',
  );
  const [doctorId, setDoctorId] = useState<string>(
    prefillAppointment?.doctor_id ?? '',
  );
  const [nurseId, setNurseId] = useState<string>(
    prefillAppointment?.nurse_id ?? '',
  );
  const [handledAdminId, setHandledAdminId] = useState<string>(
    session.adminDetail?.id ?? '',
  );
  const [marketingId, setMarketingId] = useState<string>(
    prefillAppointment?.referred_by_marketing_id ?? '',
  );
  const [appointmentId, setAppointmentId] = useState<string | null>(
    prefillAppointment?.id ?? null,
  );

  const [items, setItems] = useState<TransactionItemInput[]>([]);
  const [bhpUsages, setBhpUsages] = useState<TransactionBhpInput[]>([]);
  const [selectedFees, setSelectedFees] = useState<TransactionFeeInput[]>([]);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  useEffect(() => {
    if (prefillAppointment) {
      setPatientId(prefillAppointment.patient_id);
      setDoctorId(prefillAppointment.doctor_id);
      setNurseId(prefillAppointment.nurse_id ?? '');
      setMarketingId(prefillAppointment.referred_by_marketing_id ?? '');
      setAppointmentId(prefillAppointment.id);
      if (prefillAppointment.treatment_id) {
        const trt = treatments.find((t) => t.id === prefillAppointment.treatment_id);
        if (trt) {
          const apDoc = doctors.find((d) => d.id === prefillAppointment.doctor_id);
          setItems((prev) =>
            prev.some((p) => p.reference_id === trt.id)
              ? prev
              : [
                  ...prev,
                  {
                    item_type: 'treatment',
                    reference_id: trt.id,
                    item_name: trt.name,
                    qty: 1,
                    unit_price: trt.base_price,
                    unit_cost: trt.cost_price ?? 0,
                    performer_role: apDoc ? 'doctor' : null,
                    performer_id: apDoc?.id ?? null,
                    performer_name: apDoc?.full_name ?? null,
                  },
                ],
          );
        }
      }
    } else if (!patientId && patients[0]) {
      setPatientId(patients[0].id);
    }
  }, [prefillAppointment, treatments, doctors, patients, patientId]);

  const catNameMap = useMemo(
    () => new Map(productCategories.map((c) => [c.id, c.name])),
    [productCategories],
  );

  const treatmentOptions = useMemo<CatalogOption[]>(
    () =>
      treatments
        .filter((t) => t.is_active)
        .map((t) => ({
          id: t.id,
          code: t.code,
          name: t.name,
          categoryKey: t.category,
          categoryLabel: t.sub_category ? `${t.category} • ${t.sub_category}` : t.category,
          meta: `${t.duration_minutes} mnt`,
          price: t.base_price,
        })),
    [treatments],
  );

  const productOptions = useMemo<CatalogOption[]>(
    () =>
      products
        .filter((p) => p.is_active)
        .map((p) => ({
          id: p.id,
          code: p.sku,
          name: p.name,
          categoryKey: p.category_id,
          categoryLabel: catNameMap.get(p.category_id) ?? 'Produk',
          meta: `Stok: ${p.stock_qty} ${p.unit}`,
          price: p.sell_price,
          disabled: p.stock_qty <= 0,
          disabledLabel: 'Habis',
          maxQty: p.stock_qty,
        })),
    [products, catNameMap],
  );

  const treatmentCategoryOptions = useMemo(
    () => TREATMENT_CATEGORIES.map((cat) => ({ value: cat, label: cat })),
    [],
  );

  const productCategoryOptions = useMemo(
    () =>
      productCategories
        .filter((cat) => cat.is_active)
        .map((cat) => ({ value: cat.id, label: cat.name })),
    [productCategories],
  );

  const selectedTreatmentQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (item.item_type === 'treatment') {
        map.set(item.reference_id, item.qty);
      }
    }
    return map;
  }, [items]);

  const selectedProductQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (item.item_type === 'product') {
        map.set(item.reference_id, item.qty);
      }
    }
    return map;
  }, [items]);

  const productMaxStockMap = useMemo(
    () => new Map(products.map((p) => [p.id, p.stock_qty])),
    [products],
  );

  const itemCostMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of treatments) map.set(`treatment:${t.id}`, t.cost_price ?? 0);
    for (const p of products) map.set(`product:${p.id}`, p.cost_price ?? 0);
    return map;
  }, [treatments, products]);

  const activeDoctors = useMemo(() => doctors.filter((d) => d.is_active), [doctors]);
  const activeNurses = useMemo(() => nurses.filter((n) => n.is_active), [nurses]);
  const activeAdmins = useMemo(() => admins.filter((a) => a.is_active), [admins]);

  const getDefaultPerformer = useCallback(
    (
      itemType: 'treatment' | 'product',
    ): {
      performer_role: PerformerRole | null;
      performer_id: string | null;
      performer_name: string | null;
    } => {
      if (itemType === 'treatment') {
        const doc = activeDoctors.find((d) => d.id === doctorId);
        if (doc) {
          return { performer_role: 'doctor', performer_id: doc.id, performer_name: doc.full_name };
        }
        const nurse = activeNurses.find((n) => n.id === nurseId);
        if (nurse) {
          return { performer_role: 'nurse', performer_id: nurse.id, performer_name: nurse.full_name };
        }
        return { performer_role: null, performer_id: null, performer_name: null };
      }

      const adm = activeAdmins.find((a) => a.id === handledAdminId);
      if (adm) {
        return { performer_role: 'admin', performer_id: adm.id, performer_name: adm.full_name };
      }
      const doc = activeDoctors.find((d) => d.id === doctorId);
      if (doc) {
        return { performer_role: 'doctor', performer_id: doc.id, performer_name: doc.full_name };
      }
      const nurse = activeNurses.find((n) => n.id === nurseId);
      if (nurse) {
        return { performer_role: 'nurse', performer_id: nurse.id, performer_name: nurse.full_name };
      }
      return { performer_role: null, performer_id: null, performer_name: null };
    },
    [activeDoctors, activeNurses, activeAdmins, doctorId, nurseId, handledAdminId],
  );

  const updateItemPerformer = useCallback(
    (index: number, encoded: string) => {
      let performer_role: PerformerRole | null = null;
      let performer_id: string | null = null;
      let performer_name: string | null = null;
      if (encoded.includes(':')) {
        const [roleRaw, idRaw] = encoded.split(':');
        if ((roleRaw === 'doctor' || roleRaw === 'nurse' || roleRaw === 'admin') && idRaw) {
          performer_role = roleRaw;
          performer_id = idRaw;
          performer_name =
            roleRaw === 'doctor'
              ? (activeDoctors.find((d) => d.id === idRaw)?.full_name ?? null)
              : roleRaw === 'nurse'
                ? (activeNurses.find((n) => n.id === idRaw)?.full_name ?? null)
                : (activeAdmins.find((a) => a.id === idRaw)?.full_name ?? null);
        }
      }
      setItems((prev) =>
        prev.map((row, i) =>
          i === index
            ? { ...row, performer_role, performer_id, performer_name }
            : row,
        ),
      );
    },
    [activeDoctors, activeNurses, activeAdmins],
  );

  const toggleCatalogItem = useCallback(
    (itemType: 'treatment' | 'product', option: CatalogOption) => {
      setItems((prev) => {
        const exists = prev.some(
          (row) => row.item_type === itemType && row.reference_id === option.id,
        );
        if (exists) {
          return prev.filter(
            (row) => !(row.item_type === itemType && row.reference_id === option.id),
          );
        }
        return [
          ...prev,
          {
            item_type: itemType,
            reference_id: option.id,
            item_name: option.name,
            qty: 1,
            unit_price: option.price,
            unit_cost: itemCostMap.get(`${itemType}:${option.id}`) ?? 0,
            ...getDefaultPerformer(itemType),
          },
        ];
      });
    },
    [itemCostMap, getDefaultPerformer],
  );

  const adjustCatalogQty = useCallback(
    (itemType: 'treatment' | 'product', id: string, delta: number, maxQty?: number) => {
      if (delta > 0 && maxQty !== undefined) {
        const current = items.find(
          (row) => row.item_type === itemType && row.reference_id === id,
        );
        if (current && current.qty + delta > maxQty) {
          pushToast(`Stok tersedia hanya ${maxQty}.`, 'info');
          return;
        }
      }
      setItems((prev) =>
        prev
          .map((row) =>
            row.item_type === itemType && row.reference_id === id
              ? { ...row, qty: row.qty + delta }
              : row,
          )
          .filter((row) => row.qty > 0),
      );
    },
    [items, pushToast],
  );

  const clearCatalogType = useCallback((itemType: 'treatment' | 'product') => {
    setItems((prev) => prev.filter((row) => row.item_type !== itemType));
  }, []);

  const adjustItemQty = (index: number, delta: number) => {
    const target = items[index];
    if (target && delta > 0 && target.item_type === 'product') {
      const maxStock = productMaxStockMap.get(target.reference_id);
      if (maxStock !== undefined && target.qty + delta > maxStock) {
        pushToast(`Stok produk "${target.item_name}" hanya ${maxStock}.`, 'info');
        return;
      }
    }
    setItems((prev) =>
      prev
        .map((row, i) => (i === index ? { ...row, qty: row.qty + delta } : row))
        .filter((row) => row.qty > 0),
    );
  };

  const toggleAdditionalFee = (fee: AdditionalFeeType) => {
    setSelectedFees((prev) => {
      const exists = prev.some((f) => f.fee_type_id === fee.id);
      if (exists) {
        return prev.filter((f) => f.fee_type_id !== fee.id);
      }
      return [
        ...prev,
        {
          fee_type_id: fee.id,
          fee_name: fee.name,
          amount: fee.default_amount,
        },
      ];
    });
  };

  const updateFeeAmount = (feeTypeId: string | null, amount: number) => {
    setSelectedFees((prev) =>
      prev.map((f) => (f.fee_type_id === feeTypeId ? { ...f, amount } : f)),
    );
  };

  const totals = useMemo(
    () =>
      calculateTransactionTotals({
        itemLineTotals: items.map((i) => mulMoney(i.unit_price, i.qty)),
        additionalFeeAmounts: selectedFees.map((f) => f.amount),
        discountAmount,
        bhpLineCosts: bhpUsages.map((b) => mulMoney(b.unit_cost, b.qty_used)),
      }),
    [items, selectedFees, discountAmount, bhpUsages],
  );

  const selectedPatient = patients.find((p) => p.id === patientId);

  useEffect(() => {
    if (!prefillAppointment && selectedPatient) {
      setMarketingId(selectedPatient.referred_by_marketing_id ?? '');
    }
  }, [prefillAppointment, selectedPatient]);

  const handleFinalize = async (paymentPayload: {
    payment_method: 'cash' | 'transfer' | 'qris';
    cash_received: number;
    payment_reference: string | null;
  }) => {
    const repo = getClinicRepository();
    const tx = await repo.finalizeTransactionAtomic(session, {
      appointment_id: appointmentId,
      patient_id: patientId,
      doctor_id: doctorId || null,
      nurse_id: nurseId || null,
      handled_by_admin_id: handledAdminId || null,
      marketing_id: marketingId || null,
      items,
      bhp_usages: bhpUsages,
      additional_fees: selectedFees,
      discount_amount: discountAmount,
      payment_method: paymentPayload.payment_method,
      cash_received: paymentPayload.cash_received,
      payment_reference: paymentPayload.payment_reference,
    });
    pushToast(`Transaksi ${tx.invoice_number} berhasil disimpan.`, 'success');
    setItems([]);
    setBhpUsages([]);
    setSelectedFees([]);
    setDiscountAmount(0);
    setAppointmentId(null);
    await onFinalized(tx);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Patient/Doctor, Multi-Select Dropdowns & BHP */}
      <div className="lg:col-span-7 space-y-5">
        <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Pasien" htmlFor="tx-patient" required>
              <SelectInput
                id="tx-patient"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.mr_number} — {p.full_name}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Dokter Penanggung Jawab" htmlFor="tx-doctor">
              <SelectInput
                id="tx-doctor"
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
              >
                <option value="">Walk-In / Tanpa Dokter</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </SelectInput>
            </Field>
            {nurses.length > 0 && (
              <Field label="Perawat Pendamping (Komisi)" htmlFor="tx-nurse">
                <SelectInput
                  id="tx-nurse"
                  value={nurseId}
                  onChange={(e) => setNurseId(e.target.value)}
                >
                  <option value="">Tanpa Perawat Pendamping</option>
                  {nurses
                    .filter((n) => n.is_active)
                    .map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.full_name}
                      </option>
                    ))}
                </SelectInput>
              </Field>
            )}
            {admins.length > 0 && (
              <Field label="Admin / Kasir Penangan" htmlFor="tx-admin">
                <SelectInput
                  id="tx-admin"
                  value={handledAdminId}
                  onChange={(e) => setHandledAdminId(e.target.value)}
                >
                  <option value="">Otomatis (Admin Aktif)</option>
                  {admins
                    .filter((a) => a.is_active)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.full_name} — {a.position}
                      </option>
                    ))}
                </SelectInput>
              </Field>
            )}
            {marketers.length > 0 && (
              <Field label="Marketing / Referral" htmlFor="tx-marketing">
                <SelectInput
                  id="tx-marketing"
                  value={marketingId}
                  onChange={(e) => setMarketingId(e.target.value)}
                >
                  <option value="">Tanpa Referral</option>
                  {marketers
                    .filter((m) => m.is_active)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} ({m.referral_code})
                      </option>
                    ))}
                </SelectInput>
              </Field>
            )}
          </div>

          {prefillAppointment && (
            <div className="rounded-xl bg-accent-soft border border-accent/30 px-3.5 py-2 text-xs text-accent flex items-center justify-between">
              <span>
                Terhubung ke Appointment <strong>{prefillAppointment.booking_code}</strong>
              </span>
              <button
                type="button"
                onClick={() => setAppointmentId(null)}
                className="underline"
              >
                Lepas Tautan
              </button>
            </div>
          )}
        </div>

        {/* Multi-Select Treatment & Product Dropdowns */}
        <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-ink-primary">
              Pilih Treatment &amp; Produk
            </h2>
            {items.length > 0 && (
              <Badge tone="accent">{items.length} item aktif</Badge>
            )}
          </div>

          <div className="space-y-4">
            <CatalogMultiSelect
              label="Daftar Treatment"
              placeholder="Pilih treatment (multi-select)..."
              searchPlaceholder="Cari nama, kode, atau kategori treatment..."
              emptyMessage="Tidak ada treatment yang sesuai."
              options={treatmentOptions}
              categories={treatmentCategoryOptions}
              selectedMap={selectedTreatmentQtyMap}
              onToggle={(opt) => toggleCatalogItem('treatment', opt)}
              onAdjustQty={(id, delta) => adjustCatalogQty('treatment', id, delta)}
              onClearAll={() => clearCatalogType('treatment')}
            />

            <CatalogMultiSelect
              label="Daftar Produk Skincare"
              placeholder="Pilih produk skincare (multi-select)..."
              searchPlaceholder="Cari nama produk, SKU, atau kategori..."
              emptyMessage="Tidak ada produk yang sesuai."
              options={productOptions}
              categories={productCategoryOptions}
              selectedMap={selectedProductQtyMap}
              onToggle={(opt) => toggleCatalogItem('product', opt)}
              onAdjustQty={(id, delta, maxQty) =>
                adjustCatalogQty('product', id, delta, maxQty)
              }
              onClearAll={() => clearCatalogType('product')}
            />
          </div>
        </div>

        {/* BHP Selector */}
        <BhpSelector
          bhpItems={bhpItems}
          selected={bhpUsages}
          onChange={setBhpUsages}
        />
      </div>

      {/* Right: Order Cart & Pinned Receipt Footer */}
      <div className="lg:col-span-5 bg-surface border border-hairline rounded-2xl flex flex-col overflow-hidden lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-92px)]">
        <div className="shrink-0 px-6 py-4 flex items-center justify-between border-b border-hairline">
          <h2 className="font-display text-2xl font-semibold">Ringkasan Order</h2>
          <Badge tone="accent">{items.length} item</Badge>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto luxury-scroll px-6 py-4 space-y-4">
          {items.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted border border-dashed border-hairline rounded-xl px-4">
              Pilih treatment atau produk dari dropdown di sebelah kiri untuk menambahkan ke order.
            </div>
          ) : (
            <div className="divide-y divide-hairline">
              {items.map((item, idx) => (
                <div
                  key={`${item.item_type}-${item.reference_id}`}
                  className="py-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink-primary truncate">
                        {item.item_name}
                      </p>
                      <p className="text-ink-muted tabular-nums">
                        {item.item_type === 'treatment' ? 'Treatment' : 'Produk'} •{' '}
                        {formatIDR(item.unit_price)} × {item.qty}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => adjustItemQty(idx, -1)}
                        aria-label="Kurangi"
                        className="p-1 rounded-lg border border-hairline hover:bg-subtle"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-semibold tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustItemQty(idx, 1)}
                        aria-label="Tambah"
                        className="p-1 rounded-lg border border-hairline hover:bg-subtle"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <span className="w-24 text-right font-semibold tabular-nums">
                        {formatIDR(mulMoney(item.unit_price, item.qty))}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustItemQty(idx, -item.qty)}
                        aria-label="Hapus item"
                        className="p-1 text-ink-muted hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-ink-muted shrink-0">
                      {item.item_type === 'treatment' ? 'Penangan:' : 'Penjual:'}
                    </span>
                    <select
                      value={
                        item.performer_role && item.performer_id
                          ? `${item.performer_role}:${item.performer_id}`
                          : ''
                      }
                      onChange={(e) => updateItemPerformer(idx, e.target.value)}
                      className="flex-1 min-w-0 rounded-lg border border-hairline bg-subtle/60 px-2.5 py-1 text-[11px] text-ink-primary focus:outline-none focus:ring-1 focus:ring-accent"
                    >
                      <option value="">Ikuti header transaksi</option>
                      {activeDoctors.length > 0 && (
                        <optgroup label="Dokter">
                          {activeDoctors.map((d) => (
                            <option key={`doc-${d.id}`} value={`doctor:${d.id}`}>
                              {d.full_name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {activeNurses.length > 0 && (
                        <optgroup label="Perawat">
                          {activeNurses.map((n) => (
                            <option key={`nrs-${n.id}`} value={`nurse:${n.id}`}>
                              {n.full_name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {item.item_type === 'product' && activeAdmins.length > 0 && (
                        <optgroup label="Admin / Kasir">
                          {activeAdmins.map((a) => (
                            <option key={`adm-${a.id}`} value={`admin:${a.id}`}>
                              {a.full_name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Additional Fees (Superuser master) */}
          {feeTypes.filter((f) => f.is_active).length > 0 && (
            <div className="space-y-2 pt-3 border-t border-hairline">
              <p className="text-xs font-medium text-ink-secondary">
                Komponen Biaya Opsional
              </p>
              <div className="space-y-2">
                {feeTypes
                  .filter((f) => f.is_active)
                  .map((fee) => {
                    const chosen = selectedFees.find((s) => s.fee_type_id === fee.id);
                    return (
                      <div
                        key={fee.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(chosen)}
                            onChange={() => toggleAdditionalFee(fee)}
                            className="rounded border-hairline text-accent focus:ring-accent"
                          />
                          <span className="text-ink-primary">{fee.name}</span>
                        </label>
                        {chosen ? (
                          <CurrencyInput
                            className="w-36"
                            value={chosen.amount}
                            onChange={(val) => updateFeeAmount(fee.id, val)}
                          />
                        ) : (
                          <span className="text-ink-muted tabular-nums">
                            {formatIDR(fee.default_amount)}
                          </span>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <Field label="Diskon (IDR)" htmlFor="order-discount">
            <CurrencyInput
              id="order-discount"
              value={discountAmount}
              onChange={setDiscountAmount}
            />
          </Field>
        </div>

        {/* Pinned Receipt Totals & Submit Action */}
        <div className="shrink-0 px-6 py-4 border-t border-hairline bg-surface space-y-3">
          <div className="rounded-xl bg-subtle/70 border border-hairline p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-ink-secondary">Subtotal Item</span>
              <span className="tabular-nums font-medium">
                {formatIDR(totals.subtotal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Biaya Tambahan</span>
              <span className="tabular-nums font-medium">
                {formatIDR(totals.additionalFeeTotal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Diskon</span>
              <span className="tabular-nums font-medium text-emerald-700 dark:text-emerald-300">
                -{formatIDR(totals.discountAmount)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-hairline text-base font-semibold text-ink-primary">
              <span>Grand Total</span>
              <span className="tabular-nums">{formatIDR(totals.grandTotal)}</span>
            </div>
            {totals.bhpCostTotal > 0 && (
              <div className="flex justify-between text-[11px] text-ink-muted pt-0.5">
                <span>Nilai Beban BHP Internal</span>
                <span className="tabular-nums">{formatIDR(totals.bhpCostTotal)}</span>
              </div>
            )}
          </div>

          <Button
            size="lg"
            className="w-full"
            disabled={items.length === 0 || !patientId}
            onClick={() => setPaymentModalOpen(true)}
          >
            <ReceiptText className="h-4 w-4" />
            <span>Closed Bill &amp; Bayar</span>
          </Button>
        </div>
      </div>

      {paymentModalOpen && (
        <PaymentModal
          open={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          grandTotal={totals.grandTotal}
          patientName={selectedPatient?.full_name ?? 'Pasien'}
          itemCount={items.length}
          onSubmitPayment={handleFinalize}
        />
      )}
    </div>
  );
}
