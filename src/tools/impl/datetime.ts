/** Date and time tool implementations, loaded when one of these tools first runs. */
import { ToolError, type SummaryItem } from "../../core/types";
import { formatNumber } from "../../core/values";
import { calendarDifference, formatDate, formatOffset, formatWall, fromDays, instantsForWallClock, localTimeZone, offsetMinutes, parseDate, parseTime, resolveTimeZone, toDays, wallClock, weekday, WEEKDAYS, weekdaysBetween } from "../lib/dates";

export const today = () => fromDays(Math.floor(wallClock(localTimeZone(), Date.now()) / 86_400_000));

export const plural = (n: number, word: string) => `${formatNumber(n)} ${word}${n === 1 ? '' : 's'}`;

export function dateDifference(startText: string, endText: string, includeEnd: boolean): SummaryItem[] {
  let start = startText.trim() ? parseDate(startText, 'Start date') : today();
  let end = endText.trim() ? parseDate(endText, 'End date') : today();
  const swapped = toDays(end) < toDays(start);
  if (swapped) [start, end] = [end, start];
  const endDays = toDays(end) + (includeEnd ? 1 : 0);
  const effectiveEnd = fromDays(endDays);
  const { years, months, days, totalMonths } = calendarDifference(start, effectiveEnd);
  const totalDays = endDays - toDays(start);
  const parts = [years && plural(years, 'year'), months && plural(months, 'month'), (days || (!years && !months)) && plural(days, 'day')].filter(Boolean);
  return [
    { label: 'Difference', value: parts.join(', '), ...(swapped ? { note: 'the end date is before the start date' } : {}) },
    { label: 'Total days', value: formatNumber(totalDays) },
    { label: 'Weeks and days', value: `${plural(Math.floor(totalDays / 7), 'week')}, ${plural(totalDays % 7, 'day')}` },
    { label: 'Total months', value: formatNumber(totalMonths), note: 'whole months' },
    { label: 'Weekdays (Monday–Friday)', value: formatNumber(weekdaysBetween(toDays(start), endDays)), note: 'public holidays not excluded' },
    { label: 'From', value: `${WEEKDAYS[weekday(toDays(start))]}, ${formatDate(start)}` },
    { label: 'To', value: `${WEEKDAYS[weekday(toDays(end))]}, ${formatDate(end)}`, note: includeEnd ? 'included' : 'not included' },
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
    items.push({ label: 'Note', value: `${formatWall(wall)} does not exist in ${from}: clocks go forward then.`, note: `read as ${formatWall(wallClock(from, shifted))}` });
  } else if (instants.length === 2) {
    items.push({ label: 'Note', value: `${formatWall(wall)} happens twice in ${from}: clocks go back then.`, note: 'both shown' });
  }
  instants.forEach((t, i) => {
    const which = instants.length === 2 ? (i === 0 ? ' (first time)' : ' (second time)') : '';
    items.push(
      { label: `${from}${which}`, value: formatWall(wallClock(from, t)), note: formatOffset(offsetMinutes(from, t)) },
      { label: `${to}${which}`, value: formatWall(wallClock(to, t)), note: formatOffset(offsetMinutes(to, t)) },
    );
  });
  const diff = offsetMinutes(to, instants[0]!) - offsetMinutes(from, instants[0]!);
  items.push({ label: 'Time difference', value: diff === 0 ? 'none' : `${to} is ${formatNumber(Math.abs(diff) / 60)} hours ${diff > 0 ? 'ahead of' : 'behind'} ${from}` });
  items.push({ label: 'UTC (ISO 8601)', value: new Date(instants[0]!).toISOString().replace(/:00\.000Z$/, 'Z') });
  return items;
}

/** Read a Unix timestamp, telling seconds, milliseconds, microseconds and nanoseconds apart by size. */
export function parseTimestamp(text: string, zone: string, now: number): { ms: number; readAs: string } {
  const t = text.trim();
  if (t === '' || t.toLowerCase() === 'now') return { ms: now, readAs: 'now' };
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t);
    const abs = Math.abs(n);
    if (abs < 1e11) return { ms: n * 1000, readAs: 'seconds since 1970-01-01 UTC' };
    if (abs < 1e14) return { ms: n, readAs: 'milliseconds since 1970-01-01 UTC' };
    if (abs < 1e17) return { ms: n / 1000, readAs: 'microseconds since 1970-01-01 UTC' };
    return { ms: n / 1e6, readAs: 'nanoseconds since 1970-01-01 UTC' };
  }
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?))?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(t);
  if (!m) throw new ToolError('Enter a Unix timestamp (such as 1767225600) or a date in the form 2026-01-01 or 2026-01-01T12:00:00Z.');
  const days = toDays(parseDate(m[1]!));
  const [hms, frac = ''] = (m[2] ?? '00:00').split('.');
  const wall = days * 86_400_000 + parseTime(hms!) + Math.round(Number(`0.${frac || '0'}`) * 1000);
  if (m[3]) {
    const off = m[3].toUpperCase() === 'Z' ? 0 : (m[3][0] === '-' ? -1 : 1) * (Number(m[3].slice(1, 3)) * 60 + Number(m[3].slice(-2)));
    return { ms: wall - off * 60_000, readAs: 'a date and time with its UTC offset' };
  }
  const instants = instantsForWallClock(zone, wall);
  return { ms: instants[0] ?? wall - offsetMinutes(zone, wall) * 60_000, readAs: `a date and time in ${zone}` };
}

export function describeTimestamp(text: string, zoneInput: string, now = Date.now()): SummaryItem[] {
  const zone = resolveTimeZone(zoneInput);
  const { ms, readAs } = parseTimestamp(text, zone, now);
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) throw new ToolError('This timestamp is outside the range of dates that can be shown.');
  const wall = wallClock(zone, ms);
  const days = Math.floor(wall / 86_400_000);
  const diffSec = (ms - now) / 1000;
  const abs = Math.abs(diffSec);
  const [value, unit] =
    abs < 60 ? [diffSec, 'second'] : abs < 3600 ? [diffSec / 60, 'minute'] : abs < 86400 ? [diffSec / 3600, 'hour'] : abs < 86400 * 30 ? [diffSec / 86400, 'day'] : abs < 86400 * 365 ? [diffSec / (86400 * 30.436875), 'month'] : [diffSec / (86400 * 365.2425), 'year'];
  return [
    { label: 'Read as', value: readAs },
    { label: 'Unix time (seconds)', value: String(Math.floor(ms / 1000)) },
    { label: 'Unix time (milliseconds)', value: String(Math.round(ms)) },
    { label: 'ISO 8601 (UTC)', value: new Date(ms).toISOString() },
    { label: zone, value: `${WEEKDAYS[weekday(days)]}, ${formatWall(wall)}`, note: formatOffset(offsetMinutes(zone, ms)) },
    { label: 'Relative', value: new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(value), unit as Intl.RelativeTimeFormatUnit) },
  ];
}
