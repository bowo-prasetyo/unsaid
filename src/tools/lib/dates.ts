/**
 * Calendar dates and time zones without a library. Plain dates are counted
 * as days since 1970-01-01 (proleptic Gregorian calendar); time zone rules
 * come from the browser's own database through Intl. docs/SPEC.md §7.5.
 */
import { tm } from '../../i18n/messages';
import { ToolError } from '../../core/types';

export interface PlainDate {
  year: number;
  month: number; // 1–12
  day: number;
}

/** Days since 1970-01-01 (Howard Hinnant's days_from_civil). */
export function toDays({ year, month, day }: PlainDate): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function fromDays(days: number): PlainDate {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: era * 400 + yoe + (month <= 2 ? 1 : 0), month, day };
}

export const daysInMonth = (year: number, month: number) => [31, (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;

/** 0 = Monday … 6 = Sunday (ISO 8601). */
export const weekday = (days: number) => (((days + 3) % 7) + 7) % 7;

export const formatDate = (d: PlainDate) => `${String(d.year).padStart(4, '0')}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;

/** `what` names the field in the reader's language ("Start date"); "Date" when not given. */
export function parseDate(text: string, what = tm('tools.code.dates.date', 'Date')): PlainDate {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(text);
  if (!m) throw new ToolError(tm('tools.code.dates.formYyyyMm', '{{what}}: use the form YYYY-MM-DD, for example 2026-03-31.', { what }));
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) throw new ToolError(tm('tools.code.dates.dateCalendar', '{{what}}: {{value}} is not a date in the calendar.', { what, value: text.trim() }));
  return { year, month, day };
}

/** Add months, keeping the day where possible: Jan 31 + 1 month is Feb 28 (or 29). */
export function addMonths(d: PlainDate, months: number): PlainDate {
  const index = d.year * 12 + (d.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return { year, month, day: Math.min(d.day, daysInMonth(year, month)) };
}

/** The calendar difference from a to b (a ≤ b) in whole years, months and days. */
export function calendarDifference(a: PlainDate, b: PlainDate): { years: number; months: number; days: number; totalMonths: number } {
  let months = (b.year - a.year) * 12 + (b.month - a.month);
  if (toDays(addMonths(a, months)) > toDays(b)) months--;
  const days = toDays(b) - toDays(addMonths(a, months));
  return { years: Math.floor(months / 12), months: months % 12, days, totalMonths: months };
}

/** Days from a (inclusive) to b (exclusive) that fall Monday to Friday. */
export function weekdaysBetween(a: number, b: number): number {
  const total = b - a;
  const weeks = Math.floor(total / 7);
  let count = weeks * 5;
  for (let d = a + weeks * 7; d < b; d++) if (weekday(d) < 5) count++;
  return count;
}

// ---------------------------------------------------------------------------
// Time zones
// ---------------------------------------------------------------------------

export function allTimeZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
}

export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Accept an IANA name in any case ("europe/paris"), a city ("Paris",
 * "new york"), "UTC" or "GMT", or empty for the device's own time zone.
 */
export function resolveTimeZone(input: string): string {
  const q = input.trim();
  if (q === '' || q.toLowerCase() === 'local') return localTimeZone();
  if (/^(utc|gmt|z)$/i.test(q)) return 'UTC';
  const zones = allTimeZones();
  const exact = zones.find((z) => z.toLowerCase() === q.toLowerCase());
  if (exact) return exact;
  const city = q.toLowerCase().replace(/\s+/g, '_');
  const byCity = zones.filter((z) => z.toLowerCase().split('/').pop() === city);
  if (byCity.length === 1) return byCity[0]!;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: q }).resolvedOptions().timeZone;
  } catch {
    throw new ToolError(tm('tools.code.dates.unknownTimeZone', 'Unknown time zone “{{q}}”. Use a name such as Europe/Paris, America/New_York or a city such as Tokyo.', { q }));
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function wallFormatter(zone: string) {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', era: 'short' });
    formatters.set(zone, f);
  }
  return f;
}

/** The wall-clock time in `zone` at `epochMs`, as milliseconds since 1970 on a UTC clock. */
export function wallClock(zone: string, epochMs: number): number {
  const parts = Object.fromEntries(wallFormatter(zone).formatToParts(epochMs).map((p) => [p.type, p.value]));
  let year = Number(parts.year);
  if (parts.era === 'BC' || parts.era === 'B') year = 1 - year;
  const days = toDays({ year, month: Number(parts.month), day: Number(parts.day) });
  const ms = ((epochMs % 1000) + 1000) % 1000;
  return days * 86_400_000 + Number(parts.hour) * 3_600_000 + Number(parts.minute) * 60_000 + Number(parts.second) * 1000 + ms;
}

/** UTC offset of `zone` at `epochMs`, in minutes. */
export const offsetMinutes = (zone: string, epochMs: number) => Math.round((wallClock(zone, epochMs) - epochMs) / 60_000);

export const formatOffset = (minutes: number) => {
  const sign = minutes < 0 ? '−' : '+';
  const abs = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
};

/**
 * The instants at which `zone` shows the wall-clock time `wall` (ms on a UTC
 * clock). Usually one; two when clocks go back and the time happens twice;
 * none when clocks go forward and the time is skipped.
 */
export function instantsForWallClock(zone: string, wall: number): number[] {
  const day = 86_400_000;
  const offsets = new Set([offsetMinutes(zone, wall - day), offsetMinutes(zone, wall), offsetMinutes(zone, wall + day)]);
  return [...offsets]
    .map((o) => wall - o * 60_000)
    .filter((t) => wallClock(zone, t) === wall)
    .sort((a, b) => a - b);
}

export function parseTime(text: string): number {
  const m = /^\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/.exec(text);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3] ?? 0) > 59) throw new ToolError(tm('tools.code.dates.timeHourForm', 'Time: use the 24-hour form HH:MM, for example 09:30 or 18:45.'));
  return Number(m[1]) * 3_600_000 + Number(m[2]) * 60_000 + Number(m[3] ?? 0) * 1000;
}

/** Wall-clock ms (UTC clock) to "2026-03-29 02:30" (with seconds when not zero). */
export function formatWall(wall: number): string {
  const days = Math.floor(wall / 86_400_000);
  const rest = wall - days * 86_400_000;
  const h = Math.floor(rest / 3_600_000);
  const min = Math.floor((rest % 3_600_000) / 60_000);
  const sec = Math.floor((rest % 60_000) / 1000);
  return `${formatDate(fromDays(days))} ${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}${sec ? `:${String(sec).padStart(2, '0')}` : ''}`;
}

/** A day of the week's name in the reader's language, 0 being Monday (as weekday() counts). */
export function weekdayName(day: number): string {
  switch (day) {
    case 0:
      return tm('tools.code.dates.monday', 'Monday');
    case 1:
      return tm('tools.code.dates.tuesday', 'Tuesday');
    case 2:
      return tm('tools.code.dates.wednesday', 'Wednesday');
    case 3:
      return tm('tools.code.dates.thursday', 'Thursday');
    case 4:
      return tm('tools.code.dates.friday', 'Friday');
    case 5:
      return tm('tools.code.dates.saturday', 'Saturday');
    default:
      return tm('tools.code.dates.sunday', 'Sunday');
  }
}
