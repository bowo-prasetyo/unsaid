import { useEffect, useState } from 'react';
import { loadKeywords } from './registry';

/**
 * Loads the catalogue's search keywords once `searching` is true, and renders again when they
 * arrive, so a search that is already showing picks up the tools its keywords find. Returns
 * whether they have arrived, for results that are memoised.
 */
export function useKeywords(searching: boolean): boolean {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!searching) return;
    let live = true;
    loadKeywords().then(
      () => live && setLoaded(true),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [searching]);
  return loaded;
}
