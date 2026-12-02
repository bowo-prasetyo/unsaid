import { useEffect, useState } from 'react';
import { readNumber } from '../core/number';
import type { TextParam } from '../core/types';
import type { ParamDef, ParamValues } from '../core/types';

interface Props {
  idPrefix: string;
  defs: readonly ParamDef[];
  values: ParamValues;
  errors: Record<string, string>;
  onChange: (values: ParamValues) => void;
}

/** A form generated from a tool's parameter schema. */
export function ParamForm({ idPrefix, defs, values, errors, onChange }: Props) {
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
        const extras = (
          <>
            {def.help && (
              <small id={`${id}-help`} className="help">
                {def.help}
              </small>
            )}
            {error && (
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
              <label htmlFor={id}>{def.label}</label>
              {extras}
            </div>
          );
        }
        return (
          <div key={def.key} className={def.type === 'text' && def.multiline ? 'field field-wide' : 'field'}>
            <label htmlFor={id}>{def.label}</label>
            {def.type === 'select' ? (
              <select {...common} value={String(values[def.key])} onChange={(e) => set(def.key, e.target.value)}>
                {def.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : def.type === 'number' ? (
              <NumberInput common={common} value={values[def.key]} onChange={(v) => set(def.key, v)} />
            ) : def.multiline ? (
              <textarea
                {...common}
                className="input"
                rows={8}
                spellCheck={false}
                placeholder={def.placeholder}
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
                placeholder={def.placeholder}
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
 * readNumber, and a note says how the text was read when it used any.
 */
function NumberInput({ common, value, onChange }: { common: { id: string; 'aria-describedby'?: string }; value: unknown; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  // Follow changes made elsewhere (an example's settings), but not the echo of what was typed here.
  useEffect(() => {
    if (!Object.is(readNumber(text).value, value)) setText(String(value));
  }, [value]);
  const { note } = readNumber(text);
  const noteId = `${common.id}-read`;
  return (
    <>
      <input
        type="text"
        inputMode="decimal"
        {...common}
        aria-describedby={note ? [noteId, common['aria-describedby']].filter(Boolean).join(' ') : common['aria-describedby']}
        autoComplete="off"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(readNumber(e.target.value).value);
        }}
      />
      {note && (
        <small id={noteId} className="help">
          {note}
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
