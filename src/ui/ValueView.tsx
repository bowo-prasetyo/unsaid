import { useState } from 'react';
import type { TypedValue } from '../core/types';
import { valueToClipboard, valueToFile } from '../core/values';

const MAX_ROWS = 500;

export function ValueView({ value, label }: { value: TypedValue; label: string }) {
  switch (value.type) {
    case 'text':
      return (
        <pre className="output-text" tabIndex={0} aria-label={label}>
          {value.value === '' ? <span className="muted">(empty)</span> : value.value}
        </pre>
      );
    case 'summary':
      return (
        <dl className="summary" aria-label={label}>
          {value.value.map((item) => (
            <div key={item.label} className={item.code ? 'summary-code' : undefined}>
              <dt>{item.label}</dt>
              <dd>
                {item.swatch && <span className="swatch" style={{ background: item.swatch }} aria-hidden="true" />}
                {item.code ? <pre tabIndex={0}>{item.value}</pre> : item.value}
                {item.note && <span className={`note ${item.note === 'Pass' ? 'pass' : item.note === 'Fail' ? 'fail' : ''}`}>{item.note}</span>}
              </dd>
            </div>
          ))}
        </dl>
      );
    case 'diff': {
      const { ops, granularity } = value.value;
      // A removal directly followed by an addition is one change (a replacement).
      const changes = ops.filter((o, i) => o.op !== 'equal' && !(o.op === 'insert' && ops[i - 1]?.op === 'delete')).length;
      return (
        <div className={`diff diff-${granularity}`} tabIndex={0} role="region" aria-label={label}>
          <p className="muted diff-summary">{changes === 0 ? 'No differences.' : `${changes} ${changes === 1 ? 'change' : 'changes'}. Removed text is struck through, added text is underlined.`}</p>
          <pre>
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
    case 'table': {
      const { columns, rows } = value.value;
      return (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
          <table>
            <caption className="muted">
              {rows.length === 1 ? '1 row' : `${rows.length.toLocaleString('en-US')} rows`}
              {rows.length > MAX_ROWS ? `, showing the first ${MAX_ROWS}` : ''}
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

/** Copy and Download buttons for a result. */
export function ValueActions({ value, fileName }: { value: TypedValue; fileName: string }) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(valueToClipboard(value));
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
      <button type="button" onClick={copy}>
        Copy
      </button>
      <button type="button" onClick={download}>
        Download {value.type === 'table' ? 'CSV' : ''}
      </button>
      <span role="status" className="muted">
        {copied === 'copied' ? 'Copied' : copied === 'failed' ? 'Could not copy: select the text and copy it yourself' : ''}
      </span>
    </div>
  );
}
