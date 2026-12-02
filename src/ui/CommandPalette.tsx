import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { encodeFragment } from '../core/share';
import { categoryTitle } from './meta';
import { catalogue } from './registry';
import { homePath, libraryPath, licencesPath, navigate, toolPath, workflowPath } from './router';
import { useLibrary } from './storage';

interface Item {
  key: string;
  label: string;
  detail: string;
  href: string;
}

const PAGES: Item[] = [
  { key: 'page:home', label: 'All tools', detail: 'Page', href: homePath() },
  { key: 'page:workflow', label: 'Workflow builder', detail: 'Page', href: workflowPath() },
  { key: 'page:library', label: 'Your library', detail: 'Page', href: libraryPath() },
  { key: 'page:licences', label: 'Licences', detail: 'Page', href: licencesPath() },
];

const MAX_ITEMS = 12;

/** Ctrl+K / ⌘K: jump to any tool, page or saved workflow from the keyboard. */
export function CommandPalette() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const { library } = useLibrary();
  const id = useId();

  const items = useMemo<Item[]>(() => {
    const tool = (t: NonNullable<ReturnType<typeof catalogue.get>>): Item => ({ key: t.id, label: t.title, detail: t.recipe ? `Workflow · ${categoryTitle(t.category)}` : categoryTitle(t.category), href: toolPath(t.slug) });
    const q = query.trim().toLowerCase();
    if (!q) {
      // Favourites and recent tools first, then the pages.
      const ids = [...new Set([...library.favourites, ...library.recent])];
      return [...ids.flatMap((i) => (catalogue.get(i) ? [tool(catalogue.get(i)!)] : [])), ...PAGES].slice(0, MAX_ITEMS);
    }
    const workflows = library.workflows
      .filter((w) => w.name.toLowerCase().includes(q))
      .map<Item>((w) => ({ key: `wf:${w.id}`, label: w.name, detail: 'Saved workflow', href: workflowPath(`${encodeFragment(w.document)}&saved=${encodeURIComponent(w.id)}`) }));
    const pages = PAGES.filter((p) => p.label.toLowerCase().includes(q));
    return [...catalogue.search(q).map(tool), ...workflows, ...pages].slice(0, MAX_ITEMS);
  }, [query, library]);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      }
    };
    const onOpen = () => open();
    window.addEventListener('keydown', onKey);
    window.addEventListener('open-command-palette', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('open-command-palette', onOpen);
    };
  }, []);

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
      aria-label="Go to a tool"
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself, outside its content) closes it.
        if (e.target === dialog.current) close();
      }}
    >
      <div className="palette-body">
        <div className="palette-top">
          <label htmlFor={`${id}-q`} className="visually-hidden">
            Search tools, pages and saved workflows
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
          placeholder="Tools, pages, workflows"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          />
          {/* Esc closes it from a keyboard; touch screens and mice need a button. */}
          <button type="button" className="palette-close" onClick={close}>
            Close
          </button>
        </div>
        <ul id={`${id}-list`} role="listbox" aria-label="Results">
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
              Nothing matches “{query}”
            </li>
          )}
        </ul>
        <p className="help palette-help palette-help-keys">↑ ↓ to choose, Enter to open, Esc to close</p>
        <p className="help palette-help palette-help-touch">Tap a result to open it.</p>
      </div>
    </dialog>
  );
}

/** Open the palette from a button. */
export const openCommandPalette = () => window.dispatchEvent(new Event('open-command-palette'));
