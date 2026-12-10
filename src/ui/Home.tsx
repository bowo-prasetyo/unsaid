import { useId, useState } from 'react';
import { CATEGORIES } from '../core/registry';
import type { CatalogueEntry } from '../core/registry';
import { encodeFragment } from '../core/share';
import { Link } from './Link';
import { catalogue } from './registry';
import { useKeywords } from './useKeywords';
import { navigate, toolPath, workflowPath } from './router';
import { useLibrary } from './storage';
import { useT } from '../i18n/i18n';
import { categoryTitle, toolSummary, toolTitle } from '../i18n/toolText';
import { T } from './T';

function ToolCard({ tool }: { tool: CatalogueEntry }) {
  const t = useT();
  return (
    <li className="card">
      <Link href={toolPath(tool.slug)}>
        <strong>
          {toolTitle(tool)}
          {tool.recipe && <span className="badge">{t('home.workflowBadge')}</span>}
        </strong>
        <span>{toolSummary(tool)}</span>
      </Link>
    </li>
  );
}

export function Home() {
  const t = useT();
  const [query, setQuery] = useState('');
  const searchId = useId();
  useKeywords(query.trim() !== '');
  const results = query.trim() ? catalogue.search(query, (e) => [toolTitle(e), toolSummary(e)]) : null;
  const { library } = useLibrary();
  const favourites = library.favourites.map((id) => catalogue.get(id)).filter((t): t is CatalogueEntry => t !== undefined);
  const recent = library.recent
    .filter((id) => !library.favourites.includes(id))
    .map((id) => catalogue.get(id))
    .filter((t): t is CatalogueEntry => t !== undefined)
    .slice(0, 4);
  return (
    <>
      <section className="hero">
        <h1>
          <T k="home.title" p={{ accent: <span className="hero-accent">{t('home.titleAccent')}</span> }} />
        </h1>
        <p className="lead">{t('home.lead')}</p>
        <div className="search">
          <label htmlFor={searchId}>{t('home.find')}</label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Enter opens the first match, as in the command palette.
              if (e.key === 'Enter' && results && results.length > 0) {
                e.preventDefault();
                navigate(toolPath(results[0]!.slug));
              }
            }}
            placeholder={t('home.findPlaceholder')}
            autoComplete="off"
            enterKeyHint="go"
            aria-describedby={`${searchId}-help`}
          />
          <small id={`${searchId}-help`} className="help">
            {t('home.findHelp')}
          </small>
        </div>
      </section>

      {results ? (
        <section aria-labelledby="results-heading">
          <h2 id="results-heading">
            {results.length === 0 ? t('home.noMatch') : t('home.toolCount', { count: results.length })}
          </h2>
          <ul className="cards">
            {results.map((e) => (
              <ToolCard key={e.id} tool={e} />
            ))}
          </ul>
        </section>
      ) : (
        <>
          <nav className="category-nav" aria-label={t('home.categories')}>
            <ul>
              {CATEGORIES.filter((c) => catalogue.inCategory(c.id).length > 0).map((c) => (
                <li key={c.id}>
                  <a href={`#cat-${c.id}`}>{categoryTitle(c)}</a>
                </li>
              ))}
            </ul>
          </nav>
          {favourites.length > 0 && (
            <section aria-labelledby="favourites-heading">
              <h2 id="favourites-heading">{t('home.favourites')}</h2>
              <ul className="cards">
                {favourites.map((e) => (
                  <ToolCard key={e.id} tool={e} />
                ))}
              </ul>
            </section>
          )}
          {library.workflows.length > 0 && (
            <section aria-labelledby="saved-heading">
              <h2 id="saved-heading">{t('home.savedWorkflows')}</h2>
              <ul className="cards">
                {library.workflows.slice(0, 6).map((w) => (
                  <li key={w.id} className="card">
                    <Link href={workflowPath(`${encodeFragment(w.document)}&saved=${encodeURIComponent(w.id)}`)}>
                      <strong>
                        {w.name} <span className="badge">{t('home.workflowBadge')}</span>
                      </strong>
                      <span>{w.document.steps.map((s) => { const e = catalogue.get(s.tool); return e ? toolTitle(e) : s.tool; }).join(' → ')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {recent.length > 0 && (
            <section aria-labelledby="recent-heading">
              <h2 id="recent-heading">{t('home.recent')}</h2>
              <ul className="cards">
                {recent.map((e) => (
                  <ToolCard key={e.id} tool={e} />
                ))}
              </ul>
            </section>
          )}
          {CATEGORIES.map((c) => {
            const tools = catalogue.inCategory(c.id);
            if (tools.length === 0) return null;
            return (
              <section key={c.id} aria-labelledby={`cat-${c.id}`}>
                <h2 id={`cat-${c.id}`}>{categoryTitle(c)}</h2>
                <ul className="cards">
                  {tools.map((e) => (
                    <ToolCard key={e.id} tool={e} />
                  ))}
                </ul>
              </section>
            );
          })}
          <section className="callout" aria-labelledby="workflow-heading">
            <h2 id="workflow-heading">{t('home.chainTitle')}</h2>
            <p>{t('home.chainText')}</p>
            <Link className="button primary" href={workflowPath()}>
              {t('home.chainOpen')}
            </Link>
          </section>
        </>
      )}
    </>
  );
}
