import { tm, tmn } from '../i18n/messages';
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
import { useT } from '../i18n/i18n';
import { formatDate } from '../i18n/locale';
import { toolTitle } from '../i18n/toolText';
import { T } from './T';

const stepTitle = (id: string) => {
  const tool = catalogue.get(id);
  return tool ? toolTitle(tool) : id;
};

/** Saved workflows and favourite tools, stored in this browser, with export, import and clearing. */
export function LibraryPage() {
  const t = useT();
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
        text: [
          tm('library.imported', 'Imported {{name}}: {{added}}', { name: file.name, added: tmn('library.added', '{{count}} workflow added', '{{count}} workflows added', r.added) }),
          r.skipped ? tmn('library.skipped', '{{count}} already here', '{{count}} already here', r.skipped) : '',
          r.favourites ? tmn('library.newFavourites', '{{count}} new favourite', '{{count}} new favourites', r.favourites) : '',
        ]
          .filter(Boolean)
          .join(tm('library.listSeparator', ', ')) + tm('library.end', '.'),
      });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof WorkflowFormatError ? error.message : tm('library.notLibrary', 'Could not read {{name}}: it is not a library or workflow file.', { name: file.name }) });
    }
  };

  return (
    <article>
      <nav aria-label={t('toolPage.breadcrumb')} className="breadcrumb">
        <Link href={homePath()}>{t('toolPage.allTools')}</Link> <span aria-hidden="true">›</span> {tm('library.crumb', 'Library')}
      </nav>
      <h1>{tm('library.title', 'Your library')}</h1>
      <p className="lead">{tm('library.lead', 'Favourite tools and saved workflows. They are stored in this browser only, never uploaded. Export them to keep a copy or move them to another browser.')}</p>

      {loaded && !persistent && (
        <p className="error" role="alert">
          {tm('library.notPersistent', 'This browser does not let the site store data (private browsing can do this), so your library will be lost when you close the page. Export it to keep it.')}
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
        <h2 id="workflows-heading">{tm('library.workflows', 'Saved workflows')}</h2>
        {!loaded ? (
          <p className="muted">{t('app.loading')}</p>
        ) : library.workflows.length === 0 ? (
          <p className="muted">
            <T text={tm('library.noWorkflows', 'None yet. Build one in the {{builder}} and choose “Save”.')} p={{ builder: <Link href={workflowPath()}>{tm('library.builder', 'workflow builder')}</Link> }} />
          </p>
        ) : (
          <ul className="list">
            {library.workflows.map((w) => (
              <li key={w.id}>
                <div>
                  <Link href={workflowPath(`${encodeFragment(w.document)}&saved=${encodeURIComponent(w.id)}`)}>{w.name}</Link>
                  <span className="muted">
                    {' '}
                    · {w.document.steps.map((s) => stepTitle(s.tool)).join(' → ')} · {tm('library.saved', 'saved {{date}}', { date: formatDate(w.updated, { dateStyle: 'medium', timeStyle: 'short' }) })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void deleteWorkflow(w.id);
                    setUndo({ message: tm('library.deleted', 'Deleted “{{name}}”.', { name: w.name }), run: () => restoreWorkflow(w), at: Date.now() });
                  }}
                  aria-label={tm('library.deleteLabel', 'Delete {{name}}', { name: w.name })}
                >
                  {tm('library.delete', 'Delete')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="favourites-heading">
        <h2 id="favourites-heading">{tm('library.favourites', 'Favourite tools')}</h2>
        {library.favourites.length === 0 ? (
          <p className="muted">{tm('library.noFavourites', 'None yet. Use “Add to favourites” on any tool page; favourites appear first on the home page.')}</p>
        ) : (
          <ul className="list">
            {library.favourites.map((id) => {
              const tool = catalogue.get(id);
              if (!tool) return null;
              const title = toolTitle(tool);
              return (
                <li key={id}>
                  <Link href={toolPath(tool.slug)}>{title}</Link>
                  <button
                    type="button"
                    onClick={() => {
                      const index = library.favourites.indexOf(id);
                      void toggleFavourite(id);
                      setUndo({ message: tm('library.removed', 'Removed {{tool}} from favourites.', { tool: title }), run: () => restoreFavourite(id, index), at: Date.now() });
                    }}
                    aria-label={tm('library.removeLabel', 'Remove {{tool}} from favourites', { tool: title })}
                  >
                    {tm('library.remove', 'Remove')}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="data-heading">
        <h2 id="data-heading">{tm('library.data', 'Your data')}</h2>
        <p className="muted" data-testid="shared-site-note">
          {tm('library.sharedSite', 'On bowo-prasetyo.github.io, Unsaid shares its web address with Unsent, Intact and Plumb, so clearing that site’s data in your browser removes what all four keep there, this library included. Export keeps a copy.')}
        </p>
        <div className="actions">
          <button type="button" className="primary" disabled={empty} onClick={() => downloadText('unsaid-library.json', JSON.stringify(toExport(library), null, 2), 'application/json')}>
            {tm('library.export', 'Export library')}
          </button>
          <button type="button" onClick={() => fileInput.current?.click()}>
            {tm('library.import', 'Import a file…')}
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
                  setMessage({ kind: 'info', text: tm('library.cleared', 'Everything this site stored in this browser has been removed, including what was kept on its pages in this tab.') });
                }}
              >
                {tm('library.confirmClear', 'Yes, remove everything')}
              </button>
              <button type="button" onClick={() => setConfirmClear(false)}>
                {tm('library.cancel', 'Cancel')}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmClear(true)}>
              {tm('library.clear', 'Clear all data…')}
            </button>
          )}
        </div>
        <p className="help">{tm('library.importHelp', 'Importing adds to your library: nothing is overwritten. Recently used tools are not exported.')}</p>
      </section>
    </article>
  );
}
