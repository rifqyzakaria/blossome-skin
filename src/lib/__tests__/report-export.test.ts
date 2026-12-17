import { describe, expect, it } from 'vitest';
import {
  buildCsvString,
  buildDetailedCsvString,
  buildPdfFromJpegBytes,
} from '../utils/report-export';

describe('Report export utilities (CSV & PDF)', () => {
  it('generates UTF-8 BOM CSV with RFC-4180 escaping', () => {
    const csv = buildCsvString(
      ['No. Invoice', 'Catatan'],
      [
        ['INV/BC/20261217/0001', 'Treatment "Facial", Serum'],
        ['INV/BC/20261217/0002', 'Normal'],
      ],
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Treatment ""Facial"", Serum"');
    expect(csv.split('\r\n')).toHaveLength(3);
  });

  it('generates detailed executive CSV containing doctor, date range, period detail, and purpose', () => {
    const csv = buildDetailedCsvString({
      title: 'Laporan Penjualan & Transaksi',
      subtitle: 'Rincian omzet klinik',
      reportCode: 'RPT-SALES-20261217',
      purpose: 'Mengevaluasi performa penjualan per dokter dan metode pembayaran.',
      periodLabel: '1 Des 2026 – 17 Des 2026',
      periodDetail: 'Rentang Kustom (17 hari kalender)',
      doctorLabel: 'dr. Clarissa Wijaya, Sp.D.V.E (Dermatologi Estetika)',
      paymentMethodLabel: 'QRIS',
      scopeSummary: '1 faktur lunas',
      preparedBy: 'Anastasya Putri (Admin Management)',
      generatedAt: '17 Des 2026, 23.00 WIB',
      executiveNotes: ['Omzet bersih tercatat sebesar Rp 2.500.000 pada rentang terpilih.'],
      kpis: [{ label: 'Total Omzet', value: 'Rp 2.500.000' }],
      headers: ['No. Invoice', 'Dokter', 'Grand Total'],
      rows: [['INV/BC/20261217/0001', 'dr. Clarissa Wijaya, Sp.D.V.E', 'Rp 2.500.000']],
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('dr. Clarissa Wijaya, Sp.D.V.E (Dermatologi Estetika)');
    expect(csv).toContain('1 Des 2026 – 17 Des 2026');
    expect(csv).toContain('Rentang Kustom (17 hari kalender)');
    expect(csv).toContain('Mengevaluasi performa penjualan per dokter dan metode pembayaran.');
    expect(csv).toContain('No. Invoice,Dokter,Grand Total');
  });

  it('wraps JPEG bytes into a structurally valid PDF 1.4 document', () => {
    const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdfBytes = buildPdfFromJpegBytes(dummyJpeg, 1600, 1000);
    const text = new TextDecoder().decode(pdfBytes);

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Subtype /Image');
    expect(text).toContain('/Filter /DCTDecode');
    expect(text).toContain('/Width 1600');
    expect(text).toContain('/Height 1000');
    expect(text).toContain('xref');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});
