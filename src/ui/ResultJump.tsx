import { useEffect, useState, type RefObject } from 'react';
import { useT } from '../i18n/i18n';

/**
 * A floating "See the result ↓" button, shown while there is a result (or
 * an error) and the result panel is below the visible part of the page.
 * That happens on narrow screens, where the result is stacked under the
 * input and its settings: without it, people type and see nothing change.
 * Side by side, the panel is in view and the button never appears.
 *
 * Pressing it scrolls to the panel and moves focus to its heading, so
 * keyboard and screen reader users land there too.
 */
export function ResultJump({ panel, heading, active, error }: { panel: RefObject<HTMLElement | null>; heading: RefObject<HTMLElement | null>; active: boolean; error: boolean }) {
  const t = useT();
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const el = panel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // The panel's top 48 px in view is enough to show the heading: no need for the button then.
    const observer = new IntersectionObserver(([entry]) => setBelow(!entry!.isIntersecting && entry!.boundingClientRect.top > 0), { rootMargin: '0px 0px -48px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [panel]);
  if (!active || !below) return null;
  const go = () => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    panel.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    heading.current?.focus({ preventScroll: true });
  };
  return (
    <button type="button" className="result-jump primary" onClick={go}>
      {error ? t('resultJump.error') : t('resultJump.result')} <span aria-hidden="true">↓</span>
    </button>
  );
}
