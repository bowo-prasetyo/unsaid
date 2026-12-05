import { useEffect, useState } from 'react';
import { readNumber } from '../core/number';
import type { TextParam } from '../core/types';
import type { NumberParam, ParamDef, ParamValues } from '../core/types';
import { useT } from '../i18n/i18n';
import { optionLabel, paramHelp, paramLabel, paramPlaceholder } from '../i18n/toolText';

interface Props {
  idPrefix: string;
  /** The tool's id, which names its settings' words for translation. */
  toolId: string;
  defs: readonly ParamDef[];
  values: ParamValues;
  errors: Record<string, string>;
  onChange: (values: ParamValues) => void;
}

/** A form generated from a tool's parameter schema. */
export function ParamForm({ idPrefix, toolId, defs, values, errors, onChange }: Props) {
  useT(); // renders again when the language changes
  if (defs.length === 0) return null;
  const set = (key: string, value: ParamValues[string]) => onChange({ ...values, [key]: value });
  return (
    <div className="params">
      {defs.map((def) => {
        if (def.visibleWhen && !def.visibleWhen(values)) return null;
        const id = `${idPrefix}-${def.key}`;
        const error = errors[def.key];
        const describedBy = [def.help ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
        const common = { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy };
        const label = paramLabel(toolId, def);
        const placeholder = paramPlaceholder(toolId, def);
        const extras = (
          <>
            {def.help && (
              <small id={`${id}-help`} className="help">
                {paramHelp(toolId, def)}
              </small>
            )}
            {error && def.type !== 'number' && (
              <small id={`${id}-error`} className="field-error">
                {error}
              </small>
            )}
          </>
        );
        if (def.type === 'boolean') {
          return (
            <div key={def.key} className="field field-check">
              <input type="checkbox" {...common} checked={values[def.key] === true} onChange={(e) => set(def.key, e.target.checked)} />
              <label htmlFor={id}>{label}</label>
              {extras}
            </div>
          );
        }
        return (
          <div key={def.key} className={def.type === 'text' && def.multiline ? 'field field-wide' : 'field'}>
            <label htmlFor={id}>{label}</label>
            {def.type === 'select' ? (
              <select {...common} value={String(values[def.key])} onChange={(e) => set(def.key, e.target.value)}>
                {def.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {optionLabel(toolId, def, o)}
                  </option>
                ))}
              </select>
            ) : def.type === 'number' ? (
              <NumberInput common={common} def={def} values={values} error={error} onChange={(v) => set(def.key, v)} />
            ) : def.multiline ? (
              <textarea
                {...common}
                className="input"
                rows={8}
                spellCheck={false}
                placeholder={placeholder}
                value={String(values[def.key] ?? '')}
                onChange={(e) => set(def.key, e.target.value)}
              />
            ) : (
              <input
                type="text"
                {...common}
                list={def.suggestions ? `${id}-list` : undefined}
                className={def.code ? 'code' : undefined}
                spellCheck={def.code ? false : undefined}
                autoComplete="off"
                placeholder={placeholder}
                value={String(values[def.key] ?? '')}
                onChange={(e) => set(def.key, e.target.value)}
              />
            )}
            {def.type === 'text' && def.suggestions && <Suggestions id={`${id}-list`} def={def} />}
            {extras}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Keeps what the user typed ("1." or "") while passing on a number, NaN when
 * it is not one, so validation can say so. Separators are read by
 * readNumber; a setting with `read` also takes other text, such as a value
 * with its unit. A note says how the text was read whenever it was not a
 * plain number, and a reader's error says what is wrong.
 */
function NumberInput({ common, def, values, error, onChange }: { common: { id: string; 'aria-describedby'?: string }; def: NumberParam; values: ParamValues; error?: string; onChange: (v: number) => void }) {
  const value = values[def.key];
  const [text, setText] = useState(String(value));
  const read = (t: string): { value: number; note?: string; problem?: string } => {
    const plain = readNumber(t);
    if (!Number.isNaN(plain.value) || !def.read) return plain;
    const other = def.read(t, values);
    if (!other) return plain;
    return 'error' in other ? { value: NaN, problem: other.error } : other;
  };
  // Follow changes made elsewhere (an example's settings), but not the echo of what was typed here.
  useEffect(() => {
    if (!Object.is(read(text).value, value)) setText(String(value));
  }, [value]);
  // Text read with the other settings ("5 ft" into the From unit) is read again when they change.
  const others = JSON.stringify(Object.entries(values).filter(([k]) => k !== def.key));
  useEffect(() => {
    if (!def.read) return;
    const now = read(text).value;
    if (!Number.isNaN(now) && !Object.is(now, value)) onChange(now);
  }, [others]);
  const { note, problem } = read(text);
  // A reader's specific message ("Unknown unit …") replaces the generic one ("Value must be a number").
  const shownError = problem ?? error;
  const message = shownError ? undefined : note;
  const noteId = `${common.id}-read`;
  return (
    <>
      <input
        type="text"
        // Letters are needed for units; otherwise phones show a number pad.
        inputMode={def.read ? 'text' : 'decimal'}
        {...common}
        aria-describedby={message ? [noteId, common['aria-describedby']].filter(Boolean).join(' ') : common['aria-describedby']}
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(read(e.target.value).value);
        }}
      />
      {message && (
        <small id={noteId} className="help">
          {message}
        </small>
      )}
      {shownError && (
        <small id={`${common.id}-error`} className="field-error">
          {shownError}
        </small>
      )}
    </>
  );
}

/** A datalist filled after mounting, so pre-rendered markup does not depend on the browser (time zone lists differ). */
function Suggestions({ id, def }: { id: string; def: TextParam }) {
  const [values, setValues] = useState<readonly string[]>([]);
  useEffect(() => setValues(def.suggestions?.() ?? []), [def]);
  return (
    <datalist id={id}>
      {values.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}
