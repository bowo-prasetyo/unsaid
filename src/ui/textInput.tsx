/**
 * Text inputs: opening or dropping a text file into them, and Undo for the
 * actions that replace what was typed (Clear, Try an example, opening a file).
 */
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { formatBytes } from './ValueView';

/** Text tools work on what fits comfortably in a text box; whole files of any size are Unsent's job. */
export const MAX_TEXT_FILE = 10 * 1024 * 1024;

/** A file's text, read on the device as UTF-8 (a byte-order mark is dropped). Throws with a message people can act on. */
export async function readTextFile(file: File): Promise<string> {
  if (file.size > MAX_TEXT_FILE) throw new Error(`${file.name} is ${formatBytes(file.size)}; text boxes here take files up to ${formatBytes(MAX_TEXT_FILE)}. For larger files, use Unsent, the sister app for files.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    throw new Error(`${file.name} is not UTF-8 text, so it cannot go in a text box. For images, PDFs and other files, use Unsent, the sister app for files.`);
  }
}

const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');

/**
 * Lets a text box take a dropped file, and gives an "Open file…" button for
 * when dragging is not possible (phones). Dropped text, as opposed to a
 * file, is left to the browser, which inserts it.
 */
export function useTextFile(onText: (text: string, name: string) => void) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const take = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await readTextFile(file);
      setError(null);
      onText(text, file.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const dropProps = {
    'data-over': over || undefined,
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      setOver(false);
      if (!hasFiles(e)) return;
      e.preventDefault();
      void take(e.dataTransfer.files[0]);
    },
  };
  const openButton = (
    <>
      <button type="button" onClick={() => picker.current?.click()}>
        Open file…
      </button>
      <input
        ref={picker}
        type="file"
        hidden
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </>
  );
  const errorView = error && (
    <p className="error" role="alert">
      {error}
    </p>
  );
  /** `take`: read a file into the box (a file handed over by Unsent goes the same way); `showError`: say why one could not be. */
  return { dropProps, openButton, errorView, take, showError: setError };
}

/**
 * Undo for an action that replaced what was there. The offer stays while
 * the value is still what the action left; typing, or anything else that
 * changes it, withdraws the offer. Nothing is offered when nothing was lost.
 */
export function useUndo<T>(current: T, restore: (value: T) => void, isEmpty: (value: T) => boolean, same: (a: T, b: T) => boolean = Object.is) {
  const [offer, setOffer] = useState<{ message: string; before: T; after: T } | null>(null);
  const active = offer && same(current, offer.after) ? offer : null;
  return {
    /** Record that `after` is replacing the current value. Call it with the value the action leaves. */
    replacing: (after: T, message: string) => setOffer(isEmpty(current) || same(current, after) ? null : { message, before: current, after }),
    offer: active && (
      <UndoOffer
        message={active.message}
        onUndo={() => {
          restore(active.before);
          setOffer(null);
        }}
      />
    ),
  };
}

/**
 * "Input cleared. [Undo]" A status, so it is announced once. With `focus`,
 * the Undo button takes focus when it appears: for actions that remove the
 * button that was pressed (deleting a list item), so focus is not lost.
 */
export function UndoOffer({ message, onUndo, focus = false }: { message: string; onUndo: () => void; focus?: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus) button.current?.focus();
  }, []);
  return (
    <p className="undo-offer" role="status">
      {message}{' '}
      <button ref={button} type="button" onClick={onUndo}>
        Undo
      </button>
    </p>
  );
}
