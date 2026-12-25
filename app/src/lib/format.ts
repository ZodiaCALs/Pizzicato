// Dates, durations and sizes, formatted the same way everywhere in the app.
// Times are shown in the phone's time zone.

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type DateInput = Date | string | number;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function fmtTime(value: DateInput): string {
  const d = toDate(value);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDay(value: DateInput, now: Date = new Date()): string {
  const d = toDate(value);
  const base = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

export function fmtDateTime(value: DateInput, now: Date = new Date()): string {
  return `${fmtDay(value, now)}, ${fmtTime(value)}`;
}

export function fmtRange(from: DateInput, until: DateInput, now: Date = new Date()): string {
  const a = toDate(from);
  const b = toDate(until);
  if (sameDay(a, b)) return `${fmtDateTime(a, now)}–${fmtTime(b)}`;
  return `${fmtDateTime(a, now)} – ${fmtDateTime(b, now)}`;
}

// Same wording as fmt_minutes() in the database.
export function fmtMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  if (m % 1440 === 0) return m === 1440 ? '1 day' : `${m / 1440} days`;
  if (m % 60 === 0) return `${m / 60} h`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function minutesBetween(from: DateInput, until: DateInput): number {
  return Math.round((toDate(until).getTime() - toDate(from).getTime()) / 60000);
}

export function fmtDuration(from: DateInput, until: DateInput): string {
  return fmtMinutes(minutesBetween(from, until));
}

// For a range that is too long for one line: "Fri 25 Dec, 23:30 –" over "Sat 26 Dec, 00:00".
// Left alone, the line would break inside a date.
export function dayPerLine(range: string): string {
  return range.replace(' – ', ' –\n');
}

export function fmtRangeAndLength(from: DateInput, until: DateInput): string {
  return `${dayPerLine(fmtRange(from, until))} (${fmtDuration(from, until).replace(/ /g, '\u00a0')})`;
}

// What is said here changes all the time, so screens pass the time of useNow().
export function fmtAgo(value: DateInput, now: DateInput): string {
  const seconds = (toDate(now).getTime() - toDate(value).getTime()) / 1000;
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  const days = Math.floor(seconds / 86400);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return fmtDay(value, toDate(now));
}

export function fmtTimeLeft(until: DateInput, now: DateInput): string {
  const minutes = Math.ceil((toDate(until).getTime() - toDate(now).getTime()) / 60000);
  if (minutes <= 0) return 'ended';
  return `${fmtMinutes(minutes)} left`;
}

export function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes || 0))} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export function addMinutes(value: DateInput, minutes: number): Date {
  return new Date(toDate(value).getTime() + minutes * 60000);
}

// The next full hour, at least 10 minutes away.
export function nextFullHour(now: Date = new Date()): Date {
  const d = new Date(now.getTime() + 10 * 60000);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

export function startOfDay(value: DateInput): Date {
  const d = new Date(toDate(value).getTime());
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(value: DateInput): Date {
  const d = new Date(toDate(value).getTime());
  d.setHours(23, 59, 59, 999);
  return d;
}

// "2026-12-24", to find a day again.
export function dayKey(value: DateInput): string {
  return toInputValue(value).slice(0, 10);
}

// "2026-12-24 14:30" for typed date fields.
export function toInputValue(value: DateInput): string {
  const d = toDate(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseInputValue(text: string): Date | null {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?\s*$/.exec(text);
  if (!m) return null;
  const [year, month, day, hour, minute] = [m[1], m[2], m[3], m[4] ?? '0', m[5] ?? '0'].map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const d = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d;
}

export function overlaps(aFrom: DateInput, aUntil: DateInput, bFrom: DateInput, bUntil: DateInput): boolean {
  return toDate(aFrom).getTime() < toDate(bUntil).getTime() && toDate(bFrom).getTime() < toDate(aUntil).getTime();
}
