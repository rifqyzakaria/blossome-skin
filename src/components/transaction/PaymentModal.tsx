'use client';

import React, { useEffect, useState } from 'react';
import { Banknote, Building2, QrCode } from 'lucide-react';
import type { PaymentMethod } from '@/lib/schemas';
import { calculateCashChange, formatIDR } from '@/lib/utils/currency';
import { cn } from '@/lib/utils/cn';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Field, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';

interface PaymentModalProps {
  open: boolean;
  onClose: () => void;
  grandTotal: number;
  patientName: string;
  itemCount: number;
  onSubmitPayment: (payload: {
    payment_method: PaymentMethod;
    cash_received: number;
    payment_reference: string | null;
  }) => Promise<void>;
}

const METHODS: Array<{
  key: PaymentMethod;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'cash', label: 'Tunai', desc: 'Hitung kembalian otomatis', icon: Banknote },
  {
    key: 'transfer',
    label: 'Transfer Bank',
    desc: 'BCA / Mandiri + No. Ref',
    icon: Building2,
  },
  { key: 'qris', label: 'QRIS', desc: 'Nomor approval / RRN', icon: QrCode },
];

export function PaymentModal({
  open,
  onClose,
  grandTotal,
  patientName,
  itemCount,
  onSubmitPayment,
}: PaymentModalProps) {
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [cashReceived, setCashReceived] = useState<number>(grandTotal);
  const [bankOrRef, setBankOrRef] = useState<string>('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCashReceived(grandTotal);
      setBankOrRef('');
      setErrorMsg(null);
    }
  }, [open, grandTotal]);

  const changeAmount =
    method === 'cash' ? calculateCashChange(cashReceived, grandTotal) : 0;

  const validateBeforeConfirm = () => {
    setErrorMsg(null);
    if (method === 'cash' && cashReceived < grandTotal) {
      setErrorMsg('Nominal uang tunai kurang dari Grand Total tagihan.');
      return;
    }
    if ((method === 'transfer' || method === 'qris') && bankOrRef.trim().length < 3) {
      setErrorMsg(
        'Masukkan nama bank / nomor referensi transaksi minimal 3 karakter.',
      );
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onSubmitPayment({
        payment_method: method,
        cash_received: method === 'cash' ? cashReceived : grandTotal,
        payment_reference: method === 'cash' ? null : bankOrRef.trim(),
      });
      setConfirmOpen(false);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses pembayaran.',
      );
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Penyelesaian Pembayaran"
        subtitle={`Tagihan untuk ${patientName} (${itemCount} item)`}
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              Batal
            </Button>
            <Button onClick={validateBeforeConfirm}>
              Finalisasi &amp; Terbitkan Invoice
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="rounded-xl bg-subtle/70 border border-hairline p-4 flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">
              Grand Total Tagihan
            </span>
            <span className="font-display text-3xl font-semibold tabular-nums text-ink-primary">
              {formatIDR(grandTotal)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {METHODS.map((m) => {
              const Icon = m.icon;
              const active = method === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    setMethod(m.key);
                    setErrorMsg(null);
                  }}
                  className={cn(
                    'p-3 rounded-xl border text-left luxury-transition',
                    active
                      ? 'bg-accent-soft border-accent text-ink-primary'
                      : 'bg-canvas border-hairline text-ink-secondary hover:text-ink-primary',
                  )}
                >
                  <Icon className="h-4 w-4 text-accent mb-1.5" />
                  <p className="text-xs font-semibold">{m.label}</p>
                  <p className="text-[10px] text-ink-muted mt-0.5">{m.desc}</p>
                </button>
              );
            })}
          </div>

          {method === 'cash' ? (
            <div className="space-y-3">
              <Field label="Nominal Tunai Diterima" htmlFor="pay-cash" required>
                <CurrencyInput
                  id="pay-cash"
                  value={cashReceived}
                  onChange={setCashReceived}
                />
              </Field>
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
                <span className="font-medium text-emerald-800 dark:text-emerald-300">
                  Kembalian Otomatis
                </span>
                <span className="font-semibold text-base tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatIDR(changeAmount)}
                </span>
              </div>
            </div>
          ) : (
            <Field
              label={
                method === 'transfer'
                  ? 'Nama Bank & Nomor Referensi Transfer'
                  : 'Nomor Referensi / Approval QRIS'
              }
              htmlFor="pay-ref"
              required
            >
              <TextInput
                id="pay-ref"
                placeholder={
                  method === 'transfer'
                    ? 'Contoh: BCA Rek 8820xxx - REF 102948'
                    : 'Contoh: QRIS-RRN-449012'
                }
                value={bankOrRef}
                onChange={(e) => setBankOrRef(e.target.value)}
              />
            </Field>
          )}

          {errorMsg && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title="Konfirmasi Finalisasi Transaksi"
        description="Transaksi akan disimpan secara atomik: memotong stok produk & BHP, mencatat arus kas, dan menerbitkan invoice resmi."
        summary={[
          { label: 'Pasien', value: patientName },
          {
            label: 'Metode Bayar',
            value: METHODS.find((m) => m.key === method)?.label ?? method,
          },
          { label: 'Grand Total', value: formatIDR(grandTotal) },
          ...(method === 'cash'
            ? [{ label: 'Kembalian', value: formatIDR(changeAmount) }]
            : [{ label: 'Referensi', value: bankOrRef }]),
        ]}
        confirmLabel="Proses & Cetak Invoice"
        loading={submitting}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
