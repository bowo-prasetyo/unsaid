import { useEffect, useId, useRef, useState } from 'react';
import type { Bytes } from '../core/types';
import { UNSENT_URL } from './sister';
import { formatBytes } from './ValueView';
import { useT } from '../i18n/i18n';
import { T } from './T';

/** Largest file a bytes tool accepts: these are single-file inspection tools; batches belong to Unsent. */
export const MAX_BYTES = 50 * 1024 * 1024;

/**
 * Choose, drop or paste one file. Nothing is uploaded: the file is read in
 * the page. Pasting works anywhere on the page except in a text field.
 */
export function BytesInput({ label, value, onChange }: { label: string; value: Bytes | null; onChange: (b: Bytes) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  const take = async (file: File | null | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError(t('bytesInput.tooBig', { name: file.name, size: formatBytes(file.size), max: formatBytes(MAX_BYTES) }));
      return;
    }
    setError(null);
    onChange({ bytes: new Uint8Array(await file.arrayBuffer()), type: file.type, name: file.name || 'pasted' });
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('input, textarea, [contenteditable="true"]') || target.closest('dialog'))) return;
      const file = [...(e.clipboardData?.files ?? [])][0];
      if (file) {
        e.preventDefault();
        void take(file);
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });

  return (
    <div
      className="dropzone"
      data-over={over}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void take(e.dataTransfer.files[0]);
      }}
    >
      <button type="button" className="primary" onClick={() => input.current?.click()} aria-describedby={`${id}-help`}>
        {t('bytesInput.choose', { what: label.toLowerCase() })}
      </button>
      <input ref={input} type="file" hidden onChange={(e) => void take(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
      <p id={`${id}-help`} className="help">
        {t('bytesInput.help')}
      </p>
      <p role="status" className="muted">
        {value ? `${value.name ?? t('toolPage.file')}: ${formatBytes(value.bytes.length)}` : ''}
      </p>
      {error && (
        <p className="error" role="alert">
          {error} <T k="bytesInput.useUnsent" p={{ unsent: <a href={UNSENT_URL}>Unsent</a> }} />
        </p>
      )}
    </div>
  );
}
