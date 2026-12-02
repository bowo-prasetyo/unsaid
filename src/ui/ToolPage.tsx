import { useEffect, useId, useState } from 'react';
import { defaultParams, paramErrors, publicParams } from '../core/params';
import { runIsolated } from '../core/isolate';
import { encodeFragment, toDocument } from '../core/share';
import type { AnyTool, ParamValues, TypedValue } from '../core/types';
import { Link } from './Link';
import { categoryTitle } from './meta';
import { ParamForm } from './ParamForm';
import { registry } from './registry';
import { homePath, workflowPath } from './router';
import { recordRecent, toggleFavourite, useLibrary } from './storage';
import { useLiveResult } from './useLiveResult';
import { ValueActions, ValueView } from './ValueView';

export function ToolPage({ tool }: { tool: AnyTool }) {
  // Keyed by tool id in App, so state resets when moving between tools.
  const [input, setInput] = useState('');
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

  const state = useLiveResult<TypedValue>(
    (signal) => {
      if (!valid) return undefined;
      if (tool.input !== null && input === '') return undefined;
      return runIsolated(tool, tool.input === null ? null : input, params, signal).then((value) => ({ type: tool.output, value }) as TypedValue);
    },
    [input, params, nonce, valid],
  );

  const hint = tool.hint?.(params);
  const shown = state.status === 'done' ? state.value : state.status === 'running' ? state.previous : undefined;
  const workflowLink = workflowPath(encodeFragment(toDocument([{ tool: tool.id, params: publicParams(tool.params, params) }], registry)));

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
          {tool.input !== null && (
            <>
              <label htmlFor={`${id}-input`} className="visually-hidden">
                {tool.inputLabel ?? 'Input'}
              </label>
              <textarea
                id={`${id}-input`}
                className="input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                spellCheck={false}
                placeholder={tool.inputLabel ? `Paste or type ${tool.inputLabel.toLowerCase()} here` : 'Paste or type here'}
                rows={10}
              />
              <div className="actions">
                {tool.example && (
                  <button
                    type="button"
                    onClick={() => {
                      setInput(tool.example!);
                      if (tool.exampleParams) setParams((p) => ({ ...p, ...tool.exampleParams }));
                    }}
                  >
                    Try an example
                  </button>
                )}
                {input !== '' && (
                  <button type="button" onClick={() => setInput('')}>
                    Clear
                  </button>
                )}
              </div>
            </>
          )}
          <ParamForm idPrefix={id} defs={tool.params} values={params} errors={errors} onChange={setParams} />
          {hint && <p className="hint">{hint}</p>}
        </section>

        <section className="panel" aria-labelledby={`${id}-out`} aria-busy={state.status === 'running'}>
          <h2 id={`${id}-out`}>Result</h2>
          {state.status === 'error' ? (
            <p className="error" role="alert">
              {state.message}
            </p>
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
              <ValueActions value={shown} fileName={tool.slug} />
            </>
          ) : (
            <p className="muted">{valid ? 'The result appears here as you type.' : 'Fix the settings to see a result.'}</p>
          )}
        </section>
      </div>

      {tool.about && (
        <section className="about" aria-labelledby={`${id}-about`}>
          <h2 id={`${id}-about`}>About this tool</h2>
          <p>{tool.about}</p>
        </section>
      )}
      <p>
        <Link href={workflowLink}>Use this tool in a workflow</Link>
      </p>
    </article>
  );
}
