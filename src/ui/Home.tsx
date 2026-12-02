import { useId, useState } from 'react';
import { CATEGORIES } from '../core/registry';
import type { CatalogueEntry } from '../core/registry';
import { encodeFragment } from '../core/share';
import { Link } from './Link';
import { catalogue } from './registry';
import { navigate, toolPath, workflowPath } from './router';
import { useLibrary } from './storage';

function ToolCard({ tool }: { tool: CatalogueEntry }) {
  return (
    <li className="card">
      <Link href={toolPath(tool.slug)}>
        <strong>
          {tool.title}
          {tool.recipe && <span className="badge">Workflow</span>}
        </strong>
        <span>{tool.summary}</span>
      </Link>
    </li>
  );
}

export function Home() {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const results = query.trim() ? catalogue.search(query) : null;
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
          Every quick task. <span className="hero-accent">Nothing said.</span>
        </h1>
        <p className="lead">Calculators, converters and generators that run on your device. Results update as you type, nothing you type leaves this page, and everything keeps working offline.</p>
        <div className="search">
          <label htmlFor={searchId}>Find a tool</label>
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
            placeholder="e.g. json, password, inches"
            autoComplete="off"
            enterKeyHint="go"
            aria-describedby={`${searchId}-help`}
          />
          <small id={`${searchId}-help`} className="help">
            Results show as you type. Enter opens the first one.
          </small>
        </div>
      </section>

      {results ? (
        <section aria-labelledby="results-heading">
          <h2 id="results-heading">
            {results.length === 0 ? 'No tools match' : results.length === 1 ? '1 tool' : `${results.length} tools`}
          </h2>
          <ul className="cards">
            {results.map((t) => (
              <ToolCard key={t.id} tool={t} />
            ))}
          </ul>
        </section>
      ) : (
        <>
          <nav className="category-nav" aria-label="Categories">
            <ul>
              {CATEGORIES.filter((c) => catalogue.inCategory(c.id).length > 0).map((c) => (
                <li key={c.id}>
                  <a href={`#cat-${c.id}`}>{c.title}</a>
                </li>
              ))}
            </ul>
          </nav>
          {favourites.length > 0 && (
            <section aria-labelledby="favourites-heading">
              <h2 id="favourites-heading">Your favourites</h2>
              <ul className="cards">
                {favourites.map((t) => (
                  <ToolCard key={t.id} tool={t} />
                ))}
              </ul>
            </section>
          )}
          {library.workflows.length > 0 && (
            <section aria-labelledby="saved-heading">
              <h2 id="saved-heading">Your saved workflows</h2>
              <ul className="cards">
                {library.workflows.slice(0, 6).map((w) => (
                  <li key={w.id} className="card">
                    <Link href={workflowPath(`${encodeFragment(w.document)}&saved=${encodeURIComponent(w.id)}`)}>
                      <strong>
                        {w.name} <span className="badge">Workflow</span>
                      </strong>
                      <span>{w.document.steps.map((s) => catalogue.get(s.tool)?.title ?? s.tool).join(' → ')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {recent.length > 0 && (
            <section aria-labelledby="recent-heading">
              <h2 id="recent-heading">Recently used</h2>
              <ul className="cards">
                {recent.map((t) => (
                  <ToolCard key={t.id} tool={t} />
                ))}
              </ul>
            </section>
          )}
          {CATEGORIES.map((c) => {
            const tools = catalogue.inCategory(c.id);
            if (tools.length === 0) return null;
            return (
              <section key={c.id} aria-labelledby={`cat-${c.id}`}>
                <h2 id={`cat-${c.id}`}>{c.title}</h2>
                <ul className="cards">
                  {tools.map((t) => (
                    <ToolCard key={t.id} tool={t} />
                  ))}
                </ul>
              </section>
            );
          })}
          <section className="callout" aria-labelledby="workflow-heading">
            <h2 id="workflow-heading">Chain tools into a workflow</h2>
            <p>Paste JSON, turn it into a table, save it as CSV: each step shows its result as you type, and the whole chain can be shared as a link.</p>
            <Link className="button primary" href={workflowPath()}>
              Open the workflow builder
            </Link>
          </section>
        </>
      )}
    </>
  );
}
