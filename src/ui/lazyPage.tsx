/**
 * Pages that load on demand, without React.lazy's hydration pitfalls.
 *
 * React.lazy suspends on first render even when the code is already there,
 * and renderToString then writes the fallback. Instead, each lazy page can
 * be preloaded: pre-rendering preloads every page before rendering, and the
 * browser preloads the current page before hydrating (main.tsx), so both
 * render the real page synchronously and the markup matches. Pages reached
 * later by client-side navigation load then, showing a short loading state.
 */
import { useEffect, useState, type ComponentType } from 'react';
import { useT } from '../i18n/i18n';

export interface LazyPage {
  preload: () => Promise<void>;
  Component: ComponentType;
}

export function lazyPage(load: () => Promise<ComponentType>): LazyPage {
  let loaded: ComponentType | undefined;
  let promise: Promise<void> | undefined;
  const preload = () =>
    (promise ??= load().then((c) => {
      loaded = c;
    }));
  function Component() {
    const t = useT();
    const [, setReady] = useState(loaded !== undefined);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (loaded) return;
      let live = true;
      preload().then(
        () => live && setReady(true),
        () => live && setFailed(true),
      );
      return () => {
        live = false;
      };
    }, []);
    if (loaded) {
      const Page = loaded;
      return <Page />;
    }
    return (
      <p className={failed ? 'error' : 'muted'} role={failed ? 'alert' : 'status'}>
        {failed ? t('app.pageFailed') : t('app.loading')}
      </p>
    );
  }
  return { preload, Component };
}
