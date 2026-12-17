export const WIB_TIMEZONE = 'Asia/Jakarta';

const wibDateFmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: WIB_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const wibDateTimeFmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: WIB_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const wibIsoDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: WIB_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Formats ISO date/timestamp to human Indonesian date in WIB (e.g., "16 Des 2026"). */
export function formatDateWIB(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return wibDateFmt.format(date);
}

/** Formats timestamp with WIB clock label (e.g., "16 Des 2026, 17:30 WIB"). */
export function formatDateTimeWIB(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return `${wibDateTimeFmt.format(date).replace('.', ':')} WIB`;
}

/** Returns YYYY-MM-DD in Asia/Jakarta (WIB). */
export function getTodayWIB(now: Date = new Date()): string {
  const parts = wibIsoDateFmt.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/** Returns YYYYMMDD compact date in Asia/Jakarta (WIB). */
export function getWibDateCompact(now: Date = new Date()): string {
  return getTodayWIB(now).replace(/-/g, '');
}

/** Parses "HH:MM" or "HH:MM:SS" into total minutes from midnight. */
export function timeToMinutes(timeStr: string): number {
  const [hRaw, mRaw] = timeStr.split(':');
  const h = Number(hRaw ?? 0);
  const m = Number(mRaw ?? 0);
  return h * 60 + m;
}

/** Formats total minutes from midnight to "HH:MM". */
export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface TimeSlotWindow {
  start_time: string;
  end_time: string;
}

/** Splits a doctor practice window into discrete appointment slots. */
export function generateTimeSlots(
  startTime: string,
  endTime: string,
  durationMinutes: number,
): TimeSlotWindow[] {
  if (durationMinutes <= 0) {
    return [];
  }
  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  const slots: TimeSlotWindow[] = [];
  let cursor = startMin;
  while (cursor + durationMinutes <= endMin) {
    slots.push({
      start_time: minutesToTime(cursor),
      end_time: minutesToTime(cursor + durationMinutes),
    });
    cursor += durationMinutes;
  }
  return slots;
}
