import { lazy, Suspense, useEffect, useState } from 'react';

// The dialog loads the first time it is asked for, so pages don't wait for it.
const PaletteDialog = lazy(() => import('./PaletteDialog'));

/** Ctrl+K / ⌘K: jump to any tool, page or saved workflow from the keyboard. */
export function CommandPalette() {
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const ask = () => setRequest((n) => n + 1);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        ask();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('open-command-palette', ask);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('open-command-palette', ask);
    };
  }, []);
  if (request === 0) return null;
  return (
    <Suspense fallback={null}>
      <PaletteDialog request={request} />
    </Suspense>
  );
}

/** Open the palette from a button. */
export const openCommandPalette = () => window.dispatchEvent(new Event('open-command-palette'));
