import { getWibDateCompact } from './date';

/** Generates official Blossomé Clinic invoice code: INV/BC/YYYYMMDD/XXXX */
export function generateInvoiceNumber(
  date: Date = new Date(),
  sequence: number,
): string {
  const compact = getWibDateCompact(date);
  const seq = String(Math.max(1, Math.floor(sequence))).padStart(4, '0');
  return `INV/BC/${compact}/${seq}`;
}

/** Generates appointment booking code: BK-YYYYMMDD-XXXX */
export function generateBookingCode(
  date: Date = new Date(),
  sequence: number,
): string {
  const compact = getWibDateCompact(date);
  const seq = String(Math.max(1, Math.floor(sequence))).padStart(4, '0');
  return `BK-${compact}-${seq}`;
}

/** Generates patient medical record number: RM-YYYY-XXXX */
export function generateMrNumber(
  year: number = new Date().getFullYear(),
  sequence: number,
): string {
  const seq = String(Math.max(1, Math.floor(sequence))).padStart(4, '0');
  return `RM-${year}-${seq}`;
}

/** Generates official employee fee slip number: SLIP/BC/YYYYMM/XXXX */
export function generateSlipNumber(
  date: Date = new Date(),
  sequence: number,
): string {
  const ym = getWibDateCompact(date).slice(0, 6);
  const seq = String(Math.max(1, Math.floor(sequence))).padStart(4, '0');
  return `SLIP/BC/${ym}/${seq}`;
}
