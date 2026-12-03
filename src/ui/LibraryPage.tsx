import { useRef, useState } from 'react';
import { toExport } from '../core/library';
import { encodeFragment, WorkflowFormatError } from '../core/share';
import { downloadText } from './download';
import { clearDrafts } from './drafts';
import { Link } from './Link';
import { catalogue } from './registry';
import { homePath, toolPath, workflowPath } from './router';
import { clearLibrary, deleteWorkflow, importLibrary, restoreFavourite, restoreWorkflow, toggleFavourite, useLibrary } from './storage';
import { UndoOffer } from './textInput';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Saved workflows and favourite tools, stored in this browser, with export, import and clearing. */
export function LibraryPage() {
  const { library, loaded, persistent } = useLibrary();
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  /** The last deletion or removal, which Undo puts back exactly. */
  const [undo, setUndo] = useState<{ message: string; run: () => Promise<void>; at: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const empty = library.workflows.length === 0 && library.favourites.length === 0;

  const importFile = async (file: File) => {
    try {
      const r = await importLibrary(JSON.parse(await file.text()));
      setMessage({
        kind: 'info',
        text: `Imported ${file.name}: ${r.added} ${r.added === 1 ? 'workflow' : 'workflows'} added${r.skipped ? `, ${r.skipped} already here` : ''}${r.favourites ? `, ${r.favourites} new ${r.favourites === 1 ? 'favourite' : 'favourites'}` : ''}.`,
      });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof WorkflowFormatError ? error.message : `Could not read ${file.name}: it is not a library or workflow file.` });
    }
  };

  return (
    <article>
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={homePath()}>All tools</Link> <span aria-hidden="true">›</span> Library
      </nav>
      <h1>Your library</h1>
      <p className="lead">Favourite tools and saved workflows. They are stored in this browser only, never uploaded. Export them to keep a copy or move them to another browser.</p>

      {loaded && !persistent && (
        <p className="error" role="alert">
          This browser does not let the site store data (private browsing can do this), so your library will be lost when you close the page. Export it to keep it.
        </p>
      )}
      {message && (
        <p className={message.kind === 'error' ? 'error' : 'info'} role={message.kind === 'error' ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
      {undo && (
        <UndoOffer
          key={undo.at}
          focus
          message={undo.message}
          onUndo={() => {
            void undo.run();
            setUndo(null);
          }}
        />
      )}

      <section className="panel" aria-labelledby="workflows-heading">
        <h2 id="workflows-heading">Saved workflows</h2>
        {!loaded ? (
          <p className="muted">Loading…</p>
        ) : library.workflows.length === 0 ? (
          <p className="muted">
            None yet. Build one in the <Link href={workflowPath()}>workflow builder</Link> and choose “Save”.
          </p>
        ) : (
          <ul className="list">
            {library.workflows.map((w) => (
              <li key={w.id}>
                <div>
                  <Link href={workflowPath(`${encodeFragment(w.document)}&saved=${encodeURIComponent(w.id)}`)}>{w.name}</Link>
                  <span className="muted">
                    {' '}
                    · {w.document.steps.map((s) => catalogue.get(s.tool)?.title ?? s.tool).join(' → ')} · saved {dateFormat.format(w.updated)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void deleteWorkflow(w.id);
                    setUndo({ message: `Deleted “${w.name}”.`, run: () => restoreWorkflow(w), at: Date.now() });
                  }}
                  aria-label={`Delete ${w.name}`}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="favourites-heading">
        <h2 id="favourites-heading">Favourite tools</h2>
        {library.favourites.length === 0 ? (
          <p className="muted">None yet. Use “Add to favourites” on any tool page; favourites appear first on the home page.</p>
        ) : (
          <ul className="list">
            {library.favourites.map((id) => {
              const tool = catalogue.get(id);
              if (!tool) return null;
              return (
                <li key={id}>
                  <Link href={toolPath(tool.slug)}>{tool.title}</Link>
                  <button
                    type="button"
                    onClick={() => {
                      const index = library.favourites.indexOf(id);
                      void toggleFavourite(id);
                      setUndo({ message: `Removed ${tool.title} from favourites.`, run: () => restoreFavourite(id, index), at: Date.now() });
                    }}
                    aria-label={`Remove ${tool.title} from favourites`}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="data-heading">
        <h2 id="data-heading">Your data</h2>
        <p className="muted" data-testid="shared-site-note">
          On bowo-prasetyo.github.io, Unsaid shares its web address with Unsent, Intact and Plumb, so clearing that site’s data in your browser removes what all four keep there,
          this library included. Export keeps a copy.
        </p>
        <div className="actions">
          <button type="button" className="primary" disabled={empty} onClick={() => downloadText('unsaid-library.json', JSON.stringify(toExport(library), null, 2), 'application/json')}>
            Export library
          </button>
          <button type="button" onClick={() => fileInput.current?.click()}>
            Import a file…
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = '';
            }}
          />
          {confirmClear ? (
            <>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  setUndo(null);
                  void clearLibrary();
                  clearDrafts();
                  setConfirmClear(false);
                  setMessage({ kind: 'info', text: 'Everything this site stored in this browser has been removed, including what was kept on its pages in this tab.' });
                }}
              >
                Yes, remove everything
              </button>
              <button type="button" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmClear(true)}>
              Clear all data…
            </button>
          )}
        </div>
        <p className="help">Importing adds to your library: nothing is overwritten. Recently used tools are not exported.</p>
      </section>
    </article>
  );
}
