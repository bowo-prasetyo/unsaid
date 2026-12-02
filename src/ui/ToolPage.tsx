import { useEffect, useId, useRef, useState } from 'react';
import { defaultParams, paramErrors, publicParams } from '../core/params';
import { runIsolated } from '../core/isolate';
import { encodeFragment, toDocument } from '../core/share';
import type { AnyTool, Bytes, ParamValues, TypedValue } from '../core/types';
import { fromDataUrl, fromText } from '../tools/adapters';
import { BytesInput } from './BytesInput';
import { readToolDraft, toolDraft, useDraft } from './drafts';
import { Link } from './Link';
import { ResultJump } from './ResultJump';
import { useTextFile, useUndo } from './textInput';
import { UnsentLinkNote } from './sister';
import { categoryTitle } from './meta';
import { ParamForm } from './ParamForm';
import { homePath, workflowPath } from './router';
import { recordRecent, toggleFavourite, useLibrary } from './storage';
import { useLiveResult } from './useLiveResult';
import { Announce, Failure, sendsToUnsent, ValueActions, ValueView } from './ValueView';
import { receiveFile, takeReceiveToken } from '../family/handoff';

export function ToolPage({ tool }: { tool: AnyTool }) {
  // Keyed by tool id in App, so state resets when moving between tools.
  const [input, setInput] = useState('');
  const [bytes, setBytes] = useState<Bytes | null>(null);
  const [params, setParams] = useState<ParamValues>(() => defaultParams(tool.params));
  const [nonce, setNonce] = useState(0);
  const errors = paramErrors(tool.params, params);
  const valid = Object.keys(errors).length === 0;
  const id = useId();
  const { library, loaded } = useLibrary();
  const favourite = library.favourites.includes(tool.id);

  useEffect(() => {
    void recordRecent(tool.id);
  }, [tool.id]);

  // What was typed here earlier in this tab comes back after Back, another page or a reload.
  // Read after hydration, so the pre-rendered page matches; kept from then on.
  const [restored, setRestored] = useState<boolean | null>(null);
  useEffect(() => {
    const draft = readToolDraft(tool);
    if (draft) {
      setInput(draft.input);
      setParams(draft.params);
    }
    setRestored(draft !== undefined);
  }, [tool]);
  useDraft(`tool:${tool.id}`, toolDraft(tool, input, params), restored !== null);

  const state = useLiveResult<TypedValue>(
    (signal) => {
      if (!valid) return undefined;
      if (tool.input === 'bytes' ? bytes === null : tool.input !== null && input === '') return undefined;
      const value = tool.input === null ? Promise.resolve(null) : tool.input === 'bytes' ? Promise.resolve(bytes) : fromText(tool.input, input);
      return value.then((v) => runIsolated(tool, v, params, signal)).then((out) => ({ type: tool.output, value: out }) as TypedValue);
    },
    [input, bytes, params, nonce, valid],
  );

  const hint = tool.hint?.(params);
  const inputBox = useRef<HTMLTextAreaElement>(null);
  const undoInput = useUndo(
    { input, params },
    (v) => {
      setInput(v.input);
      setParams(v.params);
    },
    (v) => v.input === '',
    (a, b) => a.input === b.input && JSON.stringify(a.params) === JSON.stringify(b.params),
  );
  const undoBytes = useUndo<Bytes | null>(bytes, setBytes, (v) => v === null);
  const textFile = useTextFile((text, name) => {
    undoInput.replacing({ input: text, params }, `Opened ${name}.`);
    setInput(text);
  });

  // A file handed over by Unsent ("Open in Unsaid"), asked for by the token in this page's address (src/family/handoff.ts).
  const takeFile = useRef(textFile);
  takeFile.current = textFile;
  useEffect(() => {
    const token = takeReceiveToken();
    if (!token) return;
    let live = true;
    void receiveFile('unsaid', token).then((file) => {
      if (!live) return;
      if (file) void takeFile.current.take(file);
      else takeFile.current.showError('The file couldn’t be brought over from Unsent (its tab may have been closed). Open it here instead.');
    });
    return () => {
      live = false;
    };
  }, []);
  const resultPanel = useRef<HTMLElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const shown = state.status === 'done' ? state.value : state.status === 'running' ? state.previous : undefined;
  const workflowLink = workflowPath(encodeFragment(toDocument([{ tool: tool.id, params: publicParams(tool.params, params) }], { get: (id) => (id === tool.id ? tool : undefined) })));

  return (
    <article className="tool">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={homePath()}>All tools</Link> <span aria-hidden="true">›</span> {categoryTitle(tool.category)}
      </nav>
      <div className="title-row">
        <h1>{tool.title}</h1>
        <button type="button" className="favourite" aria-pressed={favourite} disabled={!loaded} onClick={() => void toggleFavourite(tool.id)}>
          <span aria-hidden="true">{favourite ? '★' : '☆'}</span> {favourite ? 'Favourite' : 'Add to favourites'}
        </button>
      </div>
      <p className="lead">{tool.summary}</p>

      <div className="workspace">
        <section className="panel" aria-labelledby={`${id}-in`}>
          <h2 id={`${id}-in`}>{tool.input === null ? 'Settings' : 'Input'}</h2>
          {tool.input === 'bytes' && (
            <>
              <BytesInput label={tool.inputLabel ?? 'File'} value={bytes} onChange={setBytes} />
              <div className="actions">
                {tool.example && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = fromDataUrl(tool.example!, 'example');
                      undoBytes.replacing(next, 'Replaced with the example.');
                      setBytes(next);
                    }}
                  >
                    Try an example
                  </button>
                )}
                {bytes && (
                  <button
                    type="button"
                    onClick={() => {
                      undoBytes.replacing(null, 'File cleared.');
                      setBytes(null);
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              {undoBytes.offer}
            </>
          )}
          {tool.input !== null && tool.input !== 'bytes' && (
            <>
              <label htmlFor={`${id}-input`} className={tool.input === 'text' ? 'visually-hidden' : undefined}>
                {tool.inputLabel ?? (tool.input === 'table' ? 'Table as CSV or tab-separated text, with a header row' : tool.input === 'json' ? 'JSON' : 'Input')}
              </label>
              <textarea
                ref={inputBox}
                id={`${id}-input`}
                className="input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                spellCheck={false}
                placeholder={tool.inputLabel ? `Paste, type or drop ${tool.inputLabel.toLowerCase()} here` : tool.input === 'table' ? 'name,city\nAda,London' : 'Paste, type or drop a text file here'}
                rows={10}
                {...textFile.dropProps}
              />
              <div className="actions">
                {tool.example && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = { input: tool.example!, params: tool.exampleParams ? { ...params, ...tool.exampleParams } : params };
                      undoInput.replacing(next, 'Replaced with the example.');
                      setInput(next.input);
                      setParams(next.params);
                    }}
                  >
                    Try an example
                  </button>
                )}
                {textFile.openButton}
                {input !== '' && (
                  <button
                    type="button"
                    onClick={() => {
                      undoInput.replacing({ input: '', params }, 'Input cleared.');
                      setInput('');
                      // The button goes away with the text, so focus goes back to the box.
                      inputBox.current?.focus();
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              {undoInput.offer}
              {textFile.errorView}
            </>
          )}
          <ParamForm idPrefix={id} defs={tool.params} values={params} errors={errors} onChange={setParams} />
          {hint && <p className="hint">{hint}</p>}
          {restored && <RestoredNote onDone={() => setRestored(false)} deps={[input, params]} />}
        </section>

        <section ref={resultPanel} className="panel" aria-labelledby={`${id}-out`} aria-busy={state.status === 'running'}>
          <h2 ref={resultHeading} id={`${id}-out`} tabIndex={-1}>
            Result
          </h2>
          {state.status === 'error' ? (
            <Failure message={state.message} previous={state.previous} label={`${tool.title} result`} />
          ) : shown ? (
            <>
              <ValueView value={shown} label={`${tool.title} result`} />
              <div className="actions">
                {tool.random && (
                  <button type="button" className="primary" onClick={() => setNonce((n) => n + 1)}>
                    Generate again
                  </button>
                )}
              </div>
              <ValueActions value={shown} fileName={tool.slug} unsent={sendsToUnsent(shown, tool.category)} />
            </>
          ) : (
            <p className="muted">{valid ? 'The result appears here as you type.' : 'Fix the settings to see a result.'}</p>
          )}
          <Announce text={state.status === 'error' ? `Error: ${state.message}` : ''} />
        </section>
        <ResultJump panel={resultPanel} heading={resultHeading} active={state.status === 'error' || shown !== undefined} error={state.status === 'error'} />
      </div>

      {tool.about && (
        <section className="about" aria-labelledby={`${id}-about`}>
          <h2 id={`${id}-about`}>About this tool</h2>
          <p>{tool.about}</p>
        </section>
      )}
      <UnsentLinkNote slug={tool.slug} />
      <p>
        <Link href={workflowLink}>Use this tool in a workflow</Link>
      </p>
    </article>
  );
}

/**
 * Says that the page put back what was there earlier in this tab, until the
 * user changes something. A status, so screen readers hear it once.
 */
export function RestoredNote({ onDone, deps }: { onDone: () => void; deps: readonly unknown[] }) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    onDone();
  }, deps);
  return (
    <p className="muted restored" role="status">
      What you had here earlier in this tab is back. It is kept in this tab only, until you close it.
    </p>
  );
}
