import { defineTool, type TextParam } from '../core/types';
import { tm } from '../i18n/messages';
import { allTimeZones, parseDate, parseTime, resolveTimeZone } from './lib/dates';

/** The implementations, loaded on first use so the catalogue stays small (docs/SPEC.md §5.5). */
const impl = () => import('./impl/datetime');

const validateZone = (v: string) => {
  try {
    resolveTimeZone(v);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};
const zoneParam = (key: string, label: string, def: string, placeholder: string): TextParam => ({
  key,
  type: 'text',
  label,
  default: def,
  placeholder,
  suggestions: allTimeZones,
  validate: validateZone,
});

export const dateDifferenceTool = defineTool({
  id: 'datetime.difference',
  slug: 'date-difference',
  category: 'datetime',
  title: 'Date difference',
  summary: 'Count the years, months, weeks, days and weekdays between two dates.',
  about:
    'Years and months are calendar months, not 30-day blocks. A month after a day that a shorter month lacks is that month’s last day, so from 31 January to 28 February is 1 month, and from 31 January to 31 March is 2 months. By default the end date is not counted (from Monday to Friday is 4 days); tick “Include the end date” to count it. Leave a date empty for today.',
  keywords: ['days between dates', 'date calculator', 'how many days', 'age calculator', 'business days'],
  input: null,
  output: 'summary',
  params: [
    { key: 'start', type: 'text', label: 'Start date', default: '2026-01-01', placeholder: 'YYYY-MM-DD (empty for today)', validate: (v) => (v.trim() === '' ? null : validateDate(v)) },
    { key: 'end', type: 'text', label: 'End date', default: '', placeholder: 'YYYY-MM-DD (empty for today)', validate: (v) => (v.trim() === '' ? null : validateDate(v)) },
    { key: 'includeEnd', type: 'boolean', label: 'Include the end date', default: false },
  ],
  run: async (_input, params) => (await impl()).dateDifference(String(params.start), String(params.end), params.includeEnd === true),
});

function validateDate(v: string): string | null {
  try {
    parseDate(v);
    return null;
  } catch (error) {
    // The field's own label is above it: the message says what is wrong without naming it.
    return error instanceof Error ? error.message.replace(`${tm('tools.code.dates.date', 'Date')}: `, '') : String(error);
  }
}

export const timeZoneConverter = defineTool({
  id: 'datetime.timezone',
  slug: 'time-zone-converter',
  category: 'datetime',
  title: 'Time zone converter',
  summary: 'Convert a date and time from one time zone to another, with daylight saving time handled.',
  about:
    'Uses your browser’s time zone database, so daylight saving rules are correct for the date you choose, past or future. When clocks go forward, times in the skipped hour do not exist and are read as the time after the change; when clocks go back, the repeated hour happens twice and both are shown. Type a zone name (Europe/Paris) or a city (Tokyo); leave it empty for your own time zone, and leave the date or time empty for now.',
  keywords: ['timezone converter', 'time difference', 'utc converter', 'meeting planner', 'world clock'],
  input: null,
  output: 'summary',
  params: [
    { key: 'date', type: 'text', label: 'Date', default: '', placeholder: 'YYYY-MM-DD (empty for today)', validate: (v) => (v.trim() === '' ? null : validateDate(v)) },
    {
      key: 'time',
      type: 'text',
      label: 'Time',
      default: '',
      placeholder: 'HH:MM (empty for now)',
      validate: (v) => {
        if (v.trim() === '') return null;
        try {
          parseTime(v);
          return null;
        } catch (error) {
          return error instanceof Error ? error.message : String(error);
        }
      },
    },
    zoneParam('from', 'From time zone', '', 'Your time zone'),
    zoneParam('to', 'To time zone', 'UTC', 'e.g. America/New_York or Tokyo'),
  ],
  run: async (_input, params) => (await impl()).convertTimeZone(String(params.date), String(params.time), String(params.from), String(params.to)),
});

export const timestampConverter = defineTool({
  id: 'datetime.timestamp',
  slug: 'unix-timestamp-converter',
  category: 'datetime',
  title: 'Unix timestamp converter',
  summary: 'Turn a Unix timestamp into a readable date, or a date into a timestamp, in any time zone.',
  about:
    'Timestamps are told apart by size and the result says which it used: up to 11 digits are seconds, up to 14 milliseconds, up to 17 microseconds, longer ones nanoseconds. Dates can be typed as 2026-01-01, 2026-01-01 09:30 (read in the chosen time zone) or with an offset such as 2026-01-01T09:30:00+01:00. Type “now” for the current time.',
  keywords: ['epoch converter', 'unix time', 'timestamp to date', 'date to timestamp', 'epoch'],
  input: 'text',
  output: 'summary',
  inputLabel: 'Timestamp or date',
  example: '1767225600',
  params: [zoneParam('zone', 'Time zone', '', 'Your time zone')],
  run: async (text, params) => (await impl()).describeTimestamp(text, String(params.zone)),
});

/** This category's tools, in catalogue order. */
export default [dateDifferenceTool, timeZoneConverter, timestampConverter];
