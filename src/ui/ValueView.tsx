import { useEffect, useRef, useState } from 'react';
import type { Bytes, SummaryItem, TypedValue } from '../core/types';
import { formatNumber, valueToClipboard, valueToFile } from '../core/values';
import { canHandOff, handOff } from '../family/handoff';
import { stringifyJson } from '../tools/lib/json';
import { t, useT } from '../i18n/i18n';

const MAX_ROWS = 500;

export function ValueView({ value, label }: { value: TypedValue; label: string }) {
  useT(); // renders again when the language changes
  switch (value.type) {
    case 'text':
      return (
        <pre className="output-text" tabIndex={0} aria-label={label} translate="no">
          {value.value === '' ? <span className="muted">{t('result.empty')}</span> : value.value}
        </pre>
      );
    case 'summary':
      return <SummaryView items={value.value} label={label} />;
    case 'diff': {
      const { ops, granularity } = value.value;
      // A removal directly followed by an addition is one change (a replacement).
      const changes = ops.filter((o, i) => o.op !== 'equal' && !(o.op === 'insert' && ops[i - 1]?.op === 'delete')).length;
      return (
        <div className={`diff diff-${granularity}`} tabIndex={0} role="region" aria-label={label}>
          <p className="muted diff-summary">{changes === 0 ? t('result.noDifferences') : t('result.changes', { count: changes })}</p>
          <pre translate="no">
            {ops.map((o, i) =>
              o.op === 'equal' ? (
                <span key={i}>{o.text}</span>
              ) : o.op === 'insert' ? (
                <ins key={i}>{o.text}</ins>
              ) : (
                <del key={i}>{o.text}</del>
              ),
            )}
          </pre>
        </div>
      );
    }
    case 'json':
      return (
        <pre className="output-text" tabIndex={0} aria-label={label} translate="no">
          {stringifyJson(value.value, { indent: '  ' })}
        </pre>
      );
    case 'bytes':
      return <BytesView value={value.value} label={label} />;
    case 'table': {
      const { columns, rows } = value.value;
      return (
        // What a tool outputs is data, the same in every language: translate="no" keeps browser translators off it too.
        <div className="table-wrap" tabIndex={0} role="region" aria-label={label} translate="no">
          <table>
            <caption className="muted" translate="yes">
              {rows.length > MAX_ROWS ? t('result.rowsShowing', { count: rows.length, shown: MAX_ROWS }) : t('result.rows', { count: rows.length })}
            </caption>
            <thead>
              <tr>
                {columns.map((c, i) => (
                  <th key={i} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, MAX_ROWS).map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
  }
}

/**
 * Whether Unsent, the sister app for files, can take this result further: tables (to Excel), JSON,
 * images, and the text a data tool makes (CSV, JSON, XML, YAML). Only on the family's origin, where
 * the file can be handed over (src/family/handoff.ts).
 */
export function sendsToUnsent(value: TypedValue, category: string | undefined): boolean {
  if (!canHandOff()) return false;
  if (value.type === 'table' || value.type === 'json') return true;
  if (value.type === 'bytes') return value.value.type.startsWith('image/');
  return value.type === 'text' && category === 'data' && value.value !== '';
}

/**
 * Whether Plumb, the family's text editor, can keep this result as text to change and save to a
 * file (Unsaid can only download it): text, JSON and tables (as CSV). On the family's origin only.
 */
export function sendsToPlumb(value: TypedValue): boolean {
  if (!canHandOff()) return false;
  return value.type === 'json' || value.type === 'table' || (value.type === 'text' && value.value !== '');
}

/** Copy and Download buttons for a result, and "Open in Unsent" or "Open in Plumb" where they can take it further. */
export function ValueActions({ value, fileName, unsent = false }: { value: TypedValue; fileName: string; unsent?: boolean }) {
  const t = useT();
  const plumb = sendsToPlumb(value);
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [sendProblem, setSendProblem] = useState<string | null>(null);
  const send = (app: 'unsent' | 'plumb') => {
    const file = valueToFile(value, fileName);
    const result = handOff(app, new File([file.content], file.name, { type: file.type }));
    const name = app === 'unsent' ? 'Unsent' : 'Plumb';
    setSendProblem(result === 'blocked' ? t('result.popupBlocked', { app: name }) : result === 'unsupported' ? t('result.cantHandOff', { app: name }) : null);
  };
  const text = valueToClipboard(value);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text ?? '');
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
    setTimeout(() => setCopied('idle'), 2000);
  };
  const download = () => {
    const file = valueToFile(value, fileName);
    const url = URL.createObjectURL(new Blob([file.content], { type: file.type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <div className="actions">
      {text !== null && (
        <button type="button" onClick={copy}>
          {value.type === 'summary' ? t('result.copyAll') : t('result.copy')}
        </button>
      )}
      <button type="button" onClick={download}>
        {value.type === 'table' ? t('result.downloadCsv') : value.type === 'json' ? t('result.downloadJson') : value.type === 'bytes' ? t('result.downloadFile') : t('result.download')}
      </button>
      {unsent && (
        <button type="button" onClick={() => send('unsent')} title={t('result.openUnsentTitle')}>
          {t('result.openUnsent')}
        </button>
      )}
      {plumb && (
        <button type="button" onClick={() => send('plumb')} title={t('result.openPlumbTitle')}>
          {t('result.openPlumb')}
        </button>
      )}
      <span role="status" className="muted">
        {sendProblem ?? (copied === 'copied' ? t('result.copied') : copied === 'failed' ? t('result.copyFailed') : '')}
      </span>
    </div>
  );
}

export const formatBytes = (n: number) =>
  n < 1024 ? t('result.bytes', { count: n, size: formatNumber(n) }) : n < 1024 ** 2 ? `${formatNumber(n / 1024, 3)} KiB` : `${formatNumber(n / 1024 ** 2, 3)} MiB`;

/** Bytes: a preview when they are a raster image the browser can show, and always the size and type. */
function BytesView({ value, label }: { value: Bytes; label: string }) {
  const t = useT();
  const [url, setUrl] = useState<string | null>(null);
  // SVG is not previewed: an <img> would not run its scripts, but there is no need to take the chance.
  const previewable = /^image\/(png|jpeg|gif|webp|bmp|avif|x-icon|vnd\.microsoft\.icon)$/.test(value.type);
  useEffect(() => {
    if (!previewable) return;
    const u = URL.createObjectURL(new Blob([new Uint8Array(value.bytes)], { type: value.type }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [value, previewable]);
  return (
    <figure className="bytes" aria-label={label}>
      {url && <img src={url} alt={value.name ? t('result.previewOf', { name: value.name }) : t('result.preview')} />}
      <figcaption className="muted">
        {value.name ? `${value.name} · ` : ''}
        {value.type || t('result.unknownType')} · {formatBytes(value.bytes.length)}
      </figcaption>
    </figure>
  );
}

/**
 * Labelled results, each with its own Copy button: people usually want one
 * value (the inches, the HEX code, one hash), not the whole list. The value
 * is copied as shown. One status line says what was copied.
 */
function SummaryView({ items, label }: { items: readonly SummaryItem[]; label: string }) {
  const t = useT();
  const [copied, setCopied] = useState<{ index: number; ok: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (index: number) => {
    let ok = true;
    try {
      await navigator.clipboard.writeText(items[index]!.value);
    } catch {
      ok = false;
    }
    setCopied({ index, ok });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  };
  const shown = copied && items[copied.index];
  return (
    <>
      <dl className="summary" aria-label={label}>
        {items.map((item, i) => {
          const done = copied?.index === i && copied.ok;
          return (
            <div key={item.label} className={item.code ? 'summary-code' : item.prose ? 'summary-prose' : undefined}>
              <dt>{item.label}</dt>
              <dd>
                <span className="summary-value">
                  {item.swatch && <span className="swatch" style={{ background: item.swatch }} aria-hidden="true" />}
                  {item.code ? <pre tabIndex={0} translate="no">{item.value}</pre> : item.value}
                  {item.note && <span className={`note ${item.tone ?? ''}`}>{item.note}</span>}
                </span>
                <button type="button" className="copy-row" data-copied={done || undefined} onClick={() => void copy(i)}>
                  {done ? t('result.copied') : t('result.copy')}
                  <span className="visually-hidden"> {item.label}</span>
                </button>
              </dd>
            </div>
          );
        })}
      </dl>
      <p role="status" className="visually-hidden">
        {shown ? (copied.ok ? t('result.copiedItem', { label: shown.label, value: shown.value }) : t('result.copyItemFailed', { label: shown.label })) : ''}
      </p>
      {copied && !copied.ok && (
        <p className="muted" aria-hidden="true">
          {t('result.copyFailedSentence')}
        </p>
      )}
    </>
  );
}

/**
 * A failure in place of a result. The error is visible but not a live
 * region itself: pages announce it once, through Announce, after typing
 * pauses. The last good result stays below it, marked as such, so a
 * briefly invalid input does not wipe out what was there.
 */
/**
 * An error, with the last good result under it. A check that failed shows its report instead: it is
 * this run's result, and says what is wrong.
 */
export function Failure({ message, previous, label, report }: { message: string; previous?: TypedValue; label: string; report?: TypedValue }) {
  const t = useT();
  return (
    <>
      <p className={report ? 'verdict fail' : 'error'}>
        {report && <span aria-hidden="true">✗ </span>}
        {message}
      </p>
      {report && <ValueView value={report} label={label} />}
      {!report && previous && (
        <div className="stale" role="group" aria-label={t('result.beforeError', { label })}>
          <p className="stale-caption muted">{t('result.lastResult')}</p>
          <ValueView value={previous} label={t('result.beforeError', { label })} />
        </div>
      )}
    </>
  );
}

/** A polite live region that is always in the page, so a change of its text is announced once. */
export function Announce({ text }: { text: string }) {
  return (
    <p role="status" className="visually-hidden">
      {text}
    </p>
  );
}
