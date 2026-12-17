'use client';

import React, { useState } from 'react';
import { Printer, Receipt } from 'lucide-react';
import type { TransactionRecord } from '@/lib/schemas';
import { formatIDR } from '@/lib/utils/currency';
import { formatDateTimeWIB } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import { Button } from '@/components/ui/Button';

interface InvoicePrintViewProps {
  transaction: TransactionRecord;
  patientName: string;
  patientMrNumber: string;
  doctorName?: string | null;
  onClose?: () => void;
}

const PAYMENT_LABEL: Record<TransactionRecord['payment_method'], string> = {
  cash: 'Tunai',
  transfer: 'Transfer Bank',
  qris: 'QRIS',
};

export function InvoicePrintView({
  transaction,
  patientName,
  patientMrNumber,
  doctorName,
  onClose,
}: InvoicePrintViewProps) {
  const [paperFormat, setPaperFormat] = useState<'a4' | 'thermal'>('a4');

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="flex flex-col max-h-[75vh]">
      {/* Scrollable Printable Official Invoice Sheet */}
      <div className="flex-1 min-h-0 overflow-y-auto luxury-scroll pr-1">
        <div
          className={cn(
            'print-only-sheet bg-white text-[#141517] border border-neutral-200 rounded-2xl mx-auto',
            paperFormat === 'thermal'
              ? 'print-thermal-80 max-w-[330px] p-5 text-xs'
              : 'p-8 max-w-3xl text-sm',
          )}
        >
        <div
          className={cn(
            'border-b border-neutral-200 pb-4 flex justify-between gap-4',
            paperFormat === 'thermal' ? 'flex-col text-center items-center' : 'items-start',
          )}
        >
          <div
            className={cn(
              'flex gap-3.5',
              paperFormat === 'thermal' ? 'flex-col items-center text-center' : 'items-center',
            )}
          >
            <img
              src="/images/blossome-logo.jpg"
              alt="Logo Resmi Blossomé Clinic"
              width={64}
              height={64}
              className={cn(
                'object-cover border border-neutral-200 bg-[#F8F5EE] shrink-0',
                paperFormat === 'thermal' ? 'h-14 w-14 rounded-lg' : 'h-16 w-16 rounded-xl',
              )}
            />
            <div>
              <p className="font-display text-3xl font-semibold tracking-tight text-[#141517]">
                Blossomé Clinic
              </p>
              <p className="text-[11px] uppercase tracking-[0.16em] text-neutral-500 mt-0.5">
                Dermatology &amp; Aesthetic Medical Center
              </p>
              <p className="text-[11px] text-neutral-500 mt-1">
                Jl. Dharmawangsa Raya No. 18, Jakarta Selatan
              </p>
            </div>
          </div>
          <div className={paperFormat === 'thermal' ? 'text-center' : 'text-right'}>
            <p className="text-[10px] uppercase tracking-[0.14em] text-neutral-500">
              Invoice Resmi
            </p>
            <p className="font-semibold tabular-nums text-sm mt-0.5">
              {transaction.invoice_number}
            </p>
            <p className="text-[11px] text-neutral-600 tabular-nums mt-0.5">
              {formatDateTimeWIB(transaction.transaction_datetime)}
            </p>
          </div>
        </div>

        <div
          className={cn(
            'py-4 border-b border-neutral-200 grid gap-2 text-xs',
            paperFormat === 'thermal' ? 'grid-cols-1' : 'grid-cols-2',
          )}
        >
          <div>
            <p className="text-neutral-500">Pasien</p>
            <p className="font-semibold text-[#141517]">
              {patientName}{' '}
              <span className="font-normal text-neutral-500">({patientMrNumber})</span>
            </p>
          </div>
          <div className={paperFormat === 'thermal' ? '' : 'text-right'}>
            <p className="text-neutral-500">Dokter Penanggung Jawab</p>
            <p className="font-medium text-[#141517]">
              {doctorName ?? 'Konsultasi / Walk-In Klinik'}
            </p>
          </div>
        </div>

        <div className="py-4">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 text-[10px] uppercase tracking-wider text-neutral-500">
                <th className="py-2">Layanan / Produk</th>
                <th className="py-2 text-center">Qty</th>
                <th className="py-2 text-right">Harga</th>
                <th className="py-2 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {transaction.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 pr-2">
                    <p className="font-medium text-[#141517]">
                      {item.item_name_snapshot}
                    </p>
                    <p className="text-[10px] uppercase text-neutral-400">
                      {item.item_type === 'treatment' ? 'Treatment' : 'Produk'}
                      {item.performer_name ? ` • ${item.performer_name}` : ''}
                    </p>
                  </td>
                  <td className="py-2.5 text-center tabular-nums">{item.qty}</td>
                  <td className="py-2.5 text-right tabular-nums">
                    {formatIDR(item.unit_price_snapshot)}
                  </td>
                  <td className="py-2.5 text-right font-medium tabular-nums">
                    {formatIDR(item.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t border-neutral-200 pt-4 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-neutral-500">Subtotal Item</span>
            <span className="tabular-nums">{formatIDR(transaction.subtotal)}</span>
          </div>

          {transaction.additional_fees.map((fee) => (
            <div key={fee.id} className="flex justify-between">
              <span className="text-neutral-500">Biaya {fee.fee_name_snapshot}</span>
              <span className="tabular-nums">{formatIDR(fee.amount)}</span>
            </div>
          ))}

          {transaction.discount_amount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Diskon</span>
              <span className="tabular-nums">
                -{formatIDR(transaction.discount_amount)}
              </span>
            </div>
          )}

          <div className="flex justify-between pt-2 border-t border-neutral-200 text-base font-semibold text-[#141517]">
            <span>Grand Total</span>
            <span className="tabular-nums">{formatIDR(transaction.grand_total)}</span>
          </div>

          <div className="pt-2 space-y-1 text-[11px] text-neutral-600">
            <div className="flex justify-between">
              <span>Metode Pembayaran</span>
              <span className="font-medium text-[#141517]">
                {PAYMENT_LABEL[transaction.payment_method]} (Lunas)
              </span>
            </div>
            {transaction.payment_method === 'cash' ? (
              <>
                <div className="flex justify-between">
                  <span>Tunai Diterima</span>
                  <span className="tabular-nums">
                    {formatIDR(transaction.cash_received)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Kembalian</span>
                  <span className="tabular-nums">
                    {formatIDR(transaction.change_amount)}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <span>No. Referensi</span>
                <span className="font-mono">{transaction.payment_reference ?? '-'}</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-dashed border-neutral-300 text-center space-y-1">
          <p className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-700">
            <Receipt className="h-3 w-3" /> Terima kasih telah mempercayakan perawatan Anda di Blossomé Clinic
          </p>
          <p className="text-[10px] text-neutral-400">
            Dokumen ini dicetak secara sah dan tercatat pada sistem audit Blossomé Clinic.
          </p>
        </div>
        </div>
      </div>

      {/* Pinned Bottom Print & Format Controls */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 pt-3.5 mt-3 border-t border-hairline bg-surface no-print">
        <div className="inline-flex rounded-xl bg-subtle p-1 border border-hairline">
          <button
            type="button"
            onClick={() => setPaperFormat('a4')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-lg luxury-transition',
              paperFormat === 'a4'
                ? 'bg-surface text-ink-primary shadow-sm'
                : 'text-ink-muted hover:text-ink-primary',
            )}
          >
            Format A4 Resmi
          </button>
          <button
            type="button"
            onClick={() => setPaperFormat('thermal')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-lg luxury-transition',
              paperFormat === 'thermal'
                ? 'bg-surface text-ink-primary shadow-sm'
                : 'text-ink-muted hover:text-ink-primary',
            )}
          >
            Struk Thermal 80mm
          </button>
        </div>

        <div className="flex items-center gap-2">
          {onClose && (
            <Button size="sm" variant="secondary" onClick={onClose}>
              Tutup
            </Button>
          )}
          <Button size="sm" onClick={handlePrint}>
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak / Simpan PDF</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
