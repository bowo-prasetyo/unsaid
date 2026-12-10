import { familyUrl } from '../family/handoff';
import { useEffect, useState } from 'react';
import { Home } from './Home';
import { Link } from './Link';
import { Logo } from './Logo';
import { UNSENT_URL } from './sister';
import { InstrumentsLink } from './Instruments';
import { pageMeta } from './meta';
import { catalogue, loadedTool, loadRecipeTools, loadTool } from './registry';
import type { CatalogueEntry } from '../core/registry';
import { CommandPalette, openCommandPalette } from './CommandPalette';
import { homePath, libraryPath, licencesPath, parseRoute, usePathname, workflowPath } from './router';
import { ToolPage } from './ToolPage';
import { LibraryPage, LicencesPage, loadedRecipePage, loadRecipePage, WorkflowPage } from './pages';
import { startLanguage, useLanguage, useT } from '../i18n/i18n';
import { LanguageMenu } from './LanguageMenu';
import { T } from './T';

export function App({ path }: { path?: string }) {
  const t = useT();
  const lang = useLanguage();
  const pathname = usePathname(path);
  const route = parseRoute(pathname);
  const entry = route.page === 'tool' ? catalogue.bySlugName(route.slug) : undefined;

  useEffect(() => {
    document.title = pageMeta(route).title;
  }, [pathname, lang]);

  // A file dropped outside a drop target would make the browser open it, leaving the page and
  // losing what was there. Text boxes and image drop zones take files themselves (they call
  // preventDefault first); everywhere else, a dropped file is refused.
  useEffect(() => {
    const files = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const over = (e: DragEvent) => {
      if (!files(e) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
    };
    const drop = (e: DragEvent) => {
      if (files(e) && !e.defaultPrevented) e.preventDefault();
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  // The shortcut hint says ⌘ on Apple devices. Pre-rendered pages say Ctrl, so this is read after hydration.
  const [mac, setMac] = useState(false);
  useEffect(() => {
    const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? '';
    setMac(/mac|iphone|ipad/i.test(platform));
  }, []);

  // Marks the page as interactive (hydrated), for tests and tools that need to know; then turns
  // it, pre-rendered in English, to the reader's language (see i18n.ts).
  useEffect(() => {
    document.documentElement.dataset.ready = 'true';
    void startLanguage();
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
        <h1>{t('notFound.title')}</h1>
        <p>
          <T k="notFound.text" p={{ seeAll: <Link href={homePath()}>{t('notFound.seeAll')}</Link> }} />
        </p>
      </>
    );

  return (
    <>
      <a className="skip" href="#main">
        {t('app.skip')}
      </a>
      <header className="site-header">
        <Link href={homePath()} className="brand">
          <Logo />
        </Link>
        <nav aria-label={t('nav.label')}>
          <Link href={homePath()} aria-current={route.page === 'home' ? 'page' : undefined}>
            {t('nav.tools')}
          </Link>
          <Link href={workflowPath()} aria-current={route.page === 'workflow' ? 'page' : undefined}>
            {t('nav.workflows')}
          </Link>
          <Link href={libraryPath()} aria-current={route.page === 'library' ? 'page' : undefined}>
            {t('nav.library')}
          </Link>
          <button type="button" className="search-button" onClick={openCommandPalette} aria-keyshortcuts="Control+K Meta+K">
            {t('nav.search')} <kbd className="shortcut">{mac ? '⌘ K' : 'Ctrl K'}</kbd>
          </button>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {page}
      </main>
      <CommandPalette />
      <footer className="site-footer">
        <p>{t('footer.private')}</p>
        <p>
          <T
            k="footer.family"
            p={{
              source: <a href="https://github.com/bowo-prasetyo/unsaid">{t('footer.source')}</a>,
              licences: <Link href={licencesPath()}>{t('footer.licences')}</Link>,
              unsent: <a href={UNSENT_URL}>Unsent</a>,
              intact: <a href={familyUrl('intact')}>Intact</a>,
              plumb: <a href={familyUrl('plumb')}>Plumb</a>,
            }}
          />
        </p>
        <p>
          <InstrumentsLink />
        </p>
        <LanguageMenu />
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
  const t = useT();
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
      {failed ? t('app.toolFailed') : t('app.loading')}
    </p>
  );
}

/** A recipe page, once its code and the definitions of the tools it uses have loaded (preloaded before hydration, like tool pages). */
function RecipeRoute({ entry }: { entry: CatalogueEntry }) {
  const t = useT();
  const ready = () => loadedRecipePage() !== undefined && entry.recipe!.steps.every((s) => loadedTool(s.tool));
  const [loaded, setLoaded] = useState(ready);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (loaded) return;
    let live = true;
    Promise.all([loadRecipeTools(entry), loadRecipePage()]).then(
      () => live && setLoaded(true),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [entry, loaded]);
  const RecipePage = loadedRecipePage();
  if (loaded && RecipePage) return <RecipePage entry={entry} />;
  return (
    <p className={failed ? 'error' : 'muted'} role={failed ? 'alert' : 'status'}>
      {failed ? t('app.pageFailed') : t('app.loading')}
    </p>
  );
}
