/** Date and time tool implementations, loaded when one of these tools first runs. */
import { tm, tmn } from '../../i18n/messages';
import { locale } from '../../i18n/locale';
import { ToolError, type SummaryItem } from "../../core/types";
import { formatNumber } from "../../core/values";
import { calendarDifference, formatDate, formatOffset, formatWall, fromDays, instantsForWallClock, localTimeZone, offsetMinutes, parseDate, parseTime, resolveTimeZone, toDays, wallClock, weekday, weekdayName, weekdaysBetween } from "../lib/dates";

export const today = () => fromDays(Math.floor(wallClock(localTimeZone(), Date.now()) / 86_400_000));

const years = (n: number) => tmn('tools.code.datetime.years', '{{n}} year', '{{n}} years', n, { n: formatNumber(n) });
const months = (n: number) => tmn('tools.code.datetime.months', '{{n}} month', '{{n}} months', n, { n: formatNumber(n) });
const weeks = (n: number) => tmn('tools.code.datetime.weeks', '{{n}} week', '{{n}} weeks', n, { n: formatNumber(n) });
const days = (n: number) => tmn('tools.code.datetime.days', '{{n}} day', '{{n}} days', n, { n: formatNumber(n) });
const dayDate = (day: string, date: string) => tm('tools.code.datetime.dayDate', '{{day}}, {{date}}', { day, date });
const list = (parts: string[]) => parts.join(tm('tools.code.datetime.listSeparator', ', '));

export function dateDifference(startText: string, endText: string, includeEnd: boolean): SummaryItem[] {
  let start = startText.trim() ? parseDate(startText, tm('tools.code.datetime.startDate', 'Start date')) : today();
  let end = endText.trim() ? parseDate(endText, tm('tools.code.datetime.endDate', 'End date')) : today();
  const swapped = toDays(end) < toDays(start);
  if (swapped) [start, end] = [end, start];
  const endDays = toDays(end) + (includeEnd ? 1 : 0);
  const effectiveEnd = fromDays(endDays);
  const diff = calendarDifference(start, effectiveEnd);
  const { totalMonths } = diff;
  const totalDays = endDays - toDays(start);
  const parts = [diff.years ? years(diff.years) : '', diff.months ? months(diff.months) : '', diff.days || (!diff.years && !diff.months) ? days(diff.days) : ''].filter(Boolean);
  return [
    { label: tm('tools.code.datetime.difference', 'Difference'), value: list(parts), ...(swapped ? { note: tm('tools.code.datetime.endDateBefore', 'the end date is before the start date') } : {}) },
    { label: tm('tools.code.datetime.totalDays', 'Total days'), value: formatNumber(totalDays) },
    { label: tm('tools.code.datetime.weeksDays', 'Weeks and days'), value: list([weeks(Math.floor(totalDays / 7)), days(totalDays % 7)]) },
    { label: tm('tools.code.datetime.totalMonths', 'Total months'), value: formatNumber(totalMonths), note: tm('tools.code.datetime.wholeMonths', 'whole months') },
    { label: tm('tools.code.datetime.weekdaysMondayFriday', 'Weekdays (Monday–Friday)'), value: formatNumber(weekdaysBetween(toDays(start), endDays)), note: tm('tools.code.datetime.publicHolidaysExcluded', 'public holidays not excluded') },
    { label: tm('tools.code.datetime.from', 'From'), value: dayDate(weekdayName(weekday(toDays(start))), formatDate(start)) },
    { label: tm('tools.code.datetime.to', 'To'), value: dayDate(weekdayName(weekday(toDays(end))), formatDate(end)), note: includeEnd ? tm('tools.code.datetime.included', 'included') : tm('tools.code.datetime.notIncluded', 'not included') },
  ];
}

export function convertTimeZone(dateText: string, timeText: string, fromInput: string, toInput: string, now = Date.now()): SummaryItem[] {
  const from = resolveTimeZone(fromInput);
  const to = resolveTimeZone(toInput);
  const nowWall = wallClock(from, now);
  const dayMs = 86_400_000;
  const date = dateText.trim() ? toDays(parseDate(dateText)) : Math.floor(nowWall / dayMs);
  const time = timeText.trim() ? parseTime(timeText) : Math.floor((nowWall % dayMs) / 60_000) * 60_000;
  const wall = date * dayMs + time;
  let instants = instantsForWallClock(from, wall);
  const items: SummaryItem[] = [];
  if (instants.length === 0) {
    // Clocks went forward: this time does not exist. Use the time it means after the change.
    const before = offsetMinutes(from, wall - dayMs);
    const shifted = wall - before * 60_000;
    instants = [shifted];
    items.push({ label: tm('tools.code.datetime.note', 'Note'), value: tm('tools.code.datetime.doesNotExist', '{{time}} does not exist in {{zone}}: clocks go forward then.', { time: formatWall(wall), zone: from }), note: tm('tools.code.datetime.readAsTime', 'read as {{time}}', { time: formatWall(wallClock(from, shifted)) }) });
  } else if (instants.length === 2) {
    items.push({ label: tm('tools.code.datetime.note', 'Note'), value: tm('tools.code.datetime.twice', '{{time}} happens twice in {{zone}}: clocks go back then.', { time: formatWall(wall), zone: from }), note: tm('tools.code.datetime.bothShown', 'both shown') });
  }
  instants.forEach((t, i) => {
    const which = (zone: string) =>
      instants.length < 2 ? zone : i === 0 ? tm('tools.code.datetime.firstTime', '{{zone}} (first time)', { zone }) : tm('tools.code.datetime.secondTime', '{{zone}} (second time)', { zone });
    items.push(
      { label: which(from), value: formatWall(wallClock(from, t)), note: formatOffset(offsetMinutes(from, t)) },
      { label: which(to), value: formatWall(wallClock(to, t)), note: formatOffset(offsetMinutes(to, t)) },
    );
  });
  const diff = offsetMinutes(to, instants[0]!) - offsetMinutes(from, instants[0]!);
  items.push({ label: tm('tools.code.datetime.timeDifference', 'Time difference'), value:
      diff === 0
        ? tm('tools.code.datetime.none', 'none')
        : diff > 0
          ? tmn('tools.code.datetime.ahead', '{{to}} is {{hours}} hour ahead of {{from}}', '{{to}} is {{hours}} hours ahead of {{from}}', Math.abs(diff) / 60, { to, from, hours: formatNumber(Math.abs(diff) / 60) })
          : tmn('tools.code.datetime.behind', '{{to}} is {{hours}} hour behind {{from}}', '{{to}} is {{hours}} hours behind {{from}}', Math.abs(diff) / 60, { to, from, hours: formatNumber(Math.abs(diff) / 60) }),
  });
  items.push({ label: tm('tools.code.datetime.utcIso', 'UTC (ISO 8601)'), value: new Date(instants[0]!).toISOString().replace(/:00\.000Z$/, 'Z') });
  return items;
}

/** Read a Unix timestamp, telling seconds, milliseconds, microseconds and nanoseconds apart by size. */
export function parseTimestamp(text: string, zone: string, now: number): { ms: number; readAs: string } {
  const t = text.trim();
  if (t === '' || t.toLowerCase() === 'now') return { ms: now, readAs: tm('tools.code.datetime.now', 'now') };
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t);
    const abs = Math.abs(n);
    if (abs < 1e11) return { ms: n * 1000, readAs: tm('tools.code.datetime.seconds', 'seconds since 1970-01-01 UTC') };
    if (abs < 1e14) return { ms: n, readAs: tm('tools.code.datetime.milliseconds', 'milliseconds since 1970-01-01 UTC') };
    if (abs < 1e17) return { ms: n / 1000, readAs: tm('tools.code.datetime.microseconds', 'microseconds since 1970-01-01 UTC') };
    return { ms: n / 1e6, readAs: tm('tools.code.datetime.nanoseconds', 'nanoseconds since 1970-01-01 UTC') };
  }
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?))?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(t);
  if (!m) throw new ToolError(tm('tools.code.datetime.enterUnixTimestamp', 'Enter a Unix timestamp (such as 1767225600) or a date in the form 2026-01-01 or 2026-01-01T12:00:00Z.'));
  const days = toDays(parseDate(m[1]!));
  const [hms, frac = ''] = (m[2] ?? '00:00').split('.');
  const wall = days * 86_400_000 + parseTime(hms!) + Math.round(Number(`0.${frac || '0'}`) * 1000);
  if (m[3]) {
    const off = m[3].toUpperCase() === 'Z' ? 0 : (m[3][0] === '-' ? -1 : 1) * (Number(m[3].slice(1, 3)) * 60 + Number(m[3].slice(-2)));
    return { ms: wall - off * 60_000, readAs: tm('tools.code.datetime.withOffset', 'a date and time with its UTC offset') };
  }
  const instants = instantsForWallClock(zone, wall);
  return { ms: instants[0] ?? wall - offsetMinutes(zone, wall) * 60_000, readAs: tm('tools.code.datetime.inZone', 'a date and time in {{zone}}', { zone }) };
}

export function describeTimestamp(text: string, zoneInput: string, now = Date.now()): SummaryItem[] {
  const zone = resolveTimeZone(zoneInput);
  const { ms, readAs } = parseTimestamp(text, zone, now);
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) throw new ToolError(tm('tools.code.datetime.timestampOutsideRange', 'This timestamp is outside the range of dates that can be shown.'));
  const wall = wallClock(zone, ms);
  const days = Math.floor(wall / 86_400_000);
  const diffSec = (ms - now) / 1000;
  const abs = Math.abs(diffSec);
  const [value, unit] =
    abs < 60 ? [diffSec, 'second'] : abs < 3600 ? [diffSec / 60, 'minute'] : abs < 86400 ? [diffSec / 3600, 'hour'] : abs < 86400 * 30 ? [diffSec / 86400, 'day'] : abs < 86400 * 365 ? [diffSec / (86400 * 30.436875), 'month'] : [diffSec / (86400 * 365.2425), 'year'];
  return [
    { label: tm('tools.code.datetime.readAs', 'Read as'), value: readAs },
    { label: tm('tools.code.datetime.unixTimeSeconds', 'Unix time (seconds)'), value: String(Math.floor(ms / 1000)) },
    { label: tm('tools.code.datetime.unixTimeMilliseconds', 'Unix time (milliseconds)'), value: String(Math.round(ms)) },
    { label: tm('tools.code.datetime.isoUtc', 'ISO 8601 (UTC)'), value: new Date(ms).toISOString() },
    { label: zone, value: dayDate(weekdayName(weekday(days)), formatWall(wall)), note: formatOffset(offsetMinutes(zone, ms)) },
    { label: tm('tools.code.datetime.relative', 'Relative'), value: new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(Math.round(value), unit as Intl.RelativeTimeFormatUnit) },
  ];
}
