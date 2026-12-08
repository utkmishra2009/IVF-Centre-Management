import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(relativeTime);

export const IST = 'Asia/Kolkata';

/** Today's calendar date in India (YYYY-MM-DD). */
export function todayIST(): string {
  return dayjs().tz(IST).format('YYYY-MM-DD');
}

export function addDays(isoDate: string, days: number): string {
  return dayjs(isoDate).add(days, 'day').format('YYYY-MM-DD');
}

export function diffDays(a: string, b: string): number {
  return dayjs(a).startOf('day').diff(dayjs(b).startOf('day'), 'day');
}

/** DD-MMM-YYYY, e.g. 08-Dec-2026 */
export function fmtDate(value?: string | null): string {
  if (!value) return '—';
  const d = value.length <= 10 ? dayjs(value) : dayjs(value).tz(IST);
  return d.isValid() ? d.format('DD-MMM-YYYY') : '—';
}

/** DD-MMM-YYYY, HH:mm IST */
export function fmtDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = dayjs(value).tz(IST);
  return d.isValid() ? `${d.format('DD-MMM-YYYY, HH:mm')} IST` : '—';
}

export function fmtTime(hhmm?: string | null): string {
  if (!hhmm) return '—';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function fromNow(value: string): string {
  return dayjs(value).fromNow();
}

/** Age in completed years at a reference date. */
export function ageOn(dob: string, ref: string = todayIST()): number {
  return dayjs(ref).diff(dayjs(dob), 'year');
}

const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inrShort = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** ₹ 1,25,000.00 (Indian digit grouping) */
export function fmtINR(amount: number): string {
  return `₹ ${inr.format(amount)}`;
}

export function fmtINRShort(amount: number): string {
  if (Math.abs(amount) >= 1_00_00_000) return `₹ ${(amount / 1_00_00_000).toFixed(2)} Cr`;
  if (Math.abs(amount) >= 1_00_000) return `₹ ${(amount / 1_00_000).toFixed(2)} L`;
  return `₹ ${inrShort.format(amount)}`;
}

export function fmtNumber(n: number): string {
  return inrShort.format(n);
}

export function nowISO(): string {
  return new Date().toISOString();
}

/** Builds an ISO timestamp for an IST calendar date + HH:mm. */
export function istDateTime(date: string, hhmm = '09:00'): string {
  return dayjs.tz(`${date} ${hhmm}`, 'YYYY-MM-DD HH:mm', IST).toISOString();
}

export function pluralise(n: number, word: string, plural = `${word}s`): string {
  return `${n} ${n === 1 ? word : plural}`;
}

export { dayjs };
