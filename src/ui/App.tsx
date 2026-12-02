import { useEffect, useState } from 'react';
import { Home } from './Home';
import { Link } from './Link';
import { APP_NAME, pageMeta } from './meta';
import { RecipePage } from './RecipePage';
import { catalogue, loadedTool, loadRecipeTools, loadTool } from './registry';
import type { CatalogueEntry } from '../core/registry';
import { CommandPalette, openCommandPalette } from './CommandPalette';
import { homePath, libraryPath, licencesPath, parseRoute, usePathname, workflowPath } from './router';
import { ToolPage } from './ToolPage';
import { LibraryPage, LicencesPage, WorkflowPage } from './pages';

export function App({ path }: { path?: string }) {
  const pathname = usePathname(path);
  const route = parseRoute(pathname);
  const entry = route.page === 'tool' ? catalogue.bySlugName(route.slug) : undefined;

  useEffect(() => {
    document.title = pageMeta(route).title;
  }, [pathname]);

  // Marks the page as interactive (hydrated), for tests and tools that need to know.
  useEffect(() => {
    document.documentElement.dataset.ready = 'true';
  }, []);

  let page;
  if (route.page === 'home') page = <Home />;
  else if (route.page === 'workflow') page = <WorkflowPage.Component />;
  else if (route.page === 'licences') page = <LicencesPage.Component />;
  else if (route.page === 'library') page = <LibraryPage.Component />;
  else if (entry?.recipe) page = <RecipeRoute key={entry.id} entry={entry} />;
  else if (entry) page = <ToolRoute key={entry.id} id={entry.id} />;
  else
    page = (
      <>
        <h1>Page not found</h1>
        <p>
          There is no tool at this address. <Link href={homePath()}>See all tools</Link>.
        </p>
      </>
    );

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <Link href={homePath()} className="brand">
          <svg aria-hidden="true" viewBox="0 0 32 32" width="26" height="26">
            <rect x="2" y="2" width="12" height="12" rx="3" fill="currentColor" />
            <rect x="18" y="2" width="12" height="12" rx="6" fill="currentColor" opacity=".55" />
            <rect x="2" y="18" width="12" height="12" rx="6" fill="currentColor" opacity=".55" />
            <rect x="18" y="18" width="12" height="12" rx="3" fill="currentColor" />
          </svg>
          {APP_NAME}
        </Link>
        <nav aria-label="Main">
          <Link href={homePath()} aria-current={route.page === 'home' ? 'page' : undefined}>
            Tools
          </Link>
          <Link href={workflowPath()} aria-current={route.page === 'workflow' ? 'page' : undefined}>
            Workflows
          </Link>
          <Link href={libraryPath()} aria-current={route.page === 'library' ? 'page' : undefined}>
            Library
          </Link>
          <button type="button" className="search-button" onClick={openCommandPalette} aria-keyshortcuts="Control+K Meta+K">
            Search <kbd>Ctrl K</kbd>
          </button>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {page}
      </main>
      <CommandPalette />
      <footer className="site-footer">
        <p>Everything runs in your browser. Nothing you type is sent anywhere, and the tools keep working offline.</p>
        <p>
          Free software under the MPL-2.0: <a href="https://github.com/bowo-prasetyo/tools">source code</a> · <Link href={licencesPath()}>Licences</Link>. For files (PDFs, images, archives), see{' '}
          <a href="https://bowo-prasetyo.github.io/files/">Unsent</a>.
        </p>
      </footer>
    </>
  );
}

/**
 * A tool page. Its category's definitions are loaded before hydration
 * (main.tsx) and before pre-rendering, so this renders the page at once;
 * after client-side navigation it may wait a moment for them.
 */
function ToolRoute({ id }: { id: string }) {
  const [tool, setTool] = useState(() => loadedTool(id));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (tool) return;
    let live = true;
    loadTool(id).then(
      (t) => live && setTool(t),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [id, tool]);
  if (tool) return <ToolPage tool={tool} />;
  return (
    <p className={failed ? 'error' : 'muted'} role={failed ? 'alert' : 'status'}>
      {failed ? 'This tool could not be loaded. Check your connection and reload.' : 'Loading…'}
    </p>
  );
}

/** A recipe page, once the definitions of the tools it uses have loaded (preloaded before hydration, like tool pages). */
function RecipeRoute({ entry }: { entry: CatalogueEntry }) {
  const ready = () => entry.recipe!.steps.every((s) => loadedTool(s.tool));
  const [loaded, setLoaded] = useState(ready);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (loaded) return;
    let live = true;
    loadRecipeTools(entry).then(
      () => live && setLoaded(true),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [entry, loaded]);
  if (loaded) return <RecipePage entry={entry} />;
  return (
    <p className={failed ? 'error' : 'muted'} role={failed ? 'alert' : 'status'}>
      {failed ? 'This page could not be loaded. Check your connection and reload.' : 'Loading…'}
    </p>
  );
}
