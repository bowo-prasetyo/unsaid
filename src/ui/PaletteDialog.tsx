import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { encodeFragment } from '../core/share';
import { categoryTitle } from './meta';
import { useLanguage, useT } from '../i18n/i18n';
import { toolSummary, toolTitle } from '../i18n/toolText';
import { catalogue } from './registry';
import { useKeywords } from './useKeywords';
import { homePath, libraryPath, licencesPath, navigate, toolPath, workflowPath } from './router';
import { useLibrary } from './storage';

interface Item {
  key: string;
  label: string;
  detail: string;
  href: string;
}

// The pages, with their names' message keys.
const PAGES = [
  { key: 'page:home', label: 'palette.pageHome', href: homePath() },
  { key: 'page:workflow', label: 'palette.pageWorkflow', href: workflowPath() },
  { key: 'page:library', label: 'palette.pageLibrary', href: libraryPath() },
  { key: 'page:licences', label: 'palette.pageLicences', href: licencesPath() },
] as const;

const MAX_ITEMS = 12;

/** The palette itself, loaded the first time it opens (CommandPalette.tsx); it opens whenever `request` changes. */
export default function PaletteDialog({ request }: { request: number }) {
  const t = useT();
  const lang = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const { library } = useLibrary();
  const id = useId();
  // The palette is for searching, so its keywords load as soon as it is opened.
  const keywords = useKeywords(true);

  const items = useMemo<Item[]>(() => {
    const pages = PAGES.map<Item>((p) => ({ key: p.key, label: t(p.label), detail: t('palette.page'), href: p.href }));
    const tool = (e: NonNullable<ReturnType<typeof catalogue.get>>): Item => ({
      key: e.id,
      label: toolTitle(e),
      detail: e.recipe ? t('palette.workflowIn', { category: categoryTitle(e.category) }) : categoryTitle(e.category),
      href: toolPath(e.slug),
    });
    const q = query.trim().toLowerCase();
    if (!q) {
      // Favourites and recent tools first, then the pages.
      const ids = [...new Set([...library.favourites, ...library.recent])];
      return [...ids.flatMap((i) => (catalogue.get(i) ? [tool(catalogue.get(i)!)] : [])), ...pages].slice(0, MAX_ITEMS);
    }
    const workflows = library.workflows
      .filter((w) => w.name.toLowerCase().includes(q))
      .map<Item>((w) => ({ key: `wf:${w.id}`, label: w.name, detail: t('palette.savedWorkflow'), href: workflowPath(`${encodeFragment(w.document)}&saved=${encodeURIComponent(w.id)}`) }));
    const matching = pages.filter((p) => p.label.toLowerCase().includes(q));
    return [...catalogue.search(q, (e) => [toolTitle(e), toolSummary(e)]).map(tool), ...workflows, ...matching].slice(0, MAX_ITEMS);
  }, [query, library, lang, keywords]);

  const open = () => {
    setQuery('');
    setActive(0);
    if (!dialog.current?.open) dialog.current?.showModal();
    input.current?.focus();
  };
  const close = () => dialog.current?.close();
  const go = (item: Item | undefined) => {
    if (!item) return;
    close();
    navigate(item.href);
  };

  useEffect(() => open(), [request]);

  useEffect(() => setActive(0), [query]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, items.length - 1));
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
    else if (e.key === 'Home' && e.ctrlKey) setActive(0);
    else if (e.key === 'End' && e.ctrlKey) setActive(items.length - 1);
    else if (e.key === 'Enter') go(items[active]);
    else return;
    e.preventDefault();
  };

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label={t('palette.label')}
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself, outside its content) closes it.
        if (e.target === dialog.current) close();
      }}
    >
      <div className="palette-body">
        <div className="palette-top">
          <label htmlFor={`${id}-q`} className="visually-hidden">
            {t('palette.search')}
          </label>
        <input
          ref={input}
          id={`${id}-q`}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={items[active] ? `${id}-o${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={t('palette.placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          />
          {/* Esc closes it from a keyboard; touch screens and mice need a button. */}
          <button type="button" className="palette-close" onClick={close}>
            {t('palette.close')}
          </button>
        </div>
        <ul id={`${id}-list`} role="listbox" aria-label={t('palette.results')}>
          {items.map((item, i) => (
            <li
              key={item.key}
              id={`${id}-o${i}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => go(item)}
            >
              <span>{item.label}</span>
              <span className="muted">{item.detail}</span>
            </li>
          ))}
          {items.length === 0 && (
            <li role="option" aria-selected="false" aria-disabled="true" className="muted">
              {t('palette.noMatch', { query })}
            </li>
          )}
        </ul>
        <p className="help palette-help palette-help-keys">{t('palette.keys')}</p>
        <p className="help palette-help palette-help-touch">{t('palette.touch')}</p>
      </div>
    </dialog>
  );
}
