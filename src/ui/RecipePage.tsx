import { useEffect, useId, useRef, useState } from 'react';
import { runIsolated } from '../core/isolate';
import { runSteps, type StepResult } from '../core/pipeline';
import type { CatalogueEntry, RecipeText } from '../core/registry';
import { encodeFragment, toDocument } from '../core/share';
import { fromText, jsonAsText } from '../tools/adapters';
import { MAX_INPUT, readDraft, useDraft } from './drafts';
import { Link } from './Link';
import { ResultJump } from './ResultJump';
import { useTextFile, useUndo } from './textInput';
import { UnsentLinkNote } from './sister';
import { categoryTitle } from './meta';
import { catalogue, loadedTool, loadRecipeTools } from './registry';
import { homePath, toolPath, workflowPath } from './router';
import { toggleFavourite, useLibrary } from './storage';
import { RestoredNote } from './ToolPage';
import { useLiveResult } from './useLiveResult';
import { Announce, Failure, sendsToUnsent, ValueActions, ValueView } from './ValueView';
import { receiveFile, takeReceiveToken } from '../family/handoff';
import { useT } from '../i18n/i18n';
import { recipeAbout, recipeInputLabel, toolSummary, toolTitle } from '../i18n/toolText';
// Only this page shows a recipe's about, example and input label, so they come with its chunk, not the page bundle.
import recipeTexts from '../tools/recipe-texts.json';

const stepTitle = (toolId: string) => {
  const tool = catalogue.get(toolId);
  return tool ? toolTitle(tool) : toolId;
};

/**
 * A recipe: a ready-made workflow with its own page. The page needs only the catalogue to render;
 * its tools' definitions load after it is shown (they are wanted only to run it), so they stay
 * out of what the page waits for before it hydrates (docs/SPEC.md §5.5).
 */
export function RecipePage({ entry }: { entry: CatalogueEntry }) {
  const t = useT();
  const recipe = entry.recipe!;
  const text = (recipeTexts as Record<string, RecipeText>)[entry.id]!;
  const title = toolTitle(entry);
  const inputLabel = recipeInputLabel(entry.id, text);
  const resultLabel = t('toolPage.resultLabel', { tool: title });
  const [input, setInput] = useState('');
  const [showSteps, setShowSteps] = useState(false);
  const { library, loaded } = useLibrary();
  const favourite = library.favourites.includes(entry.id);
  const id = useId();
  const lookup = { get: (toolId: string) => loadedTool(toolId) };
  // Start loading the definitions as soon as the page is up, so they are usually there before the first input.
  useEffect(() => {
    loadRecipeTools(entry).catch(() => undefined);
  }, [entry]);
  const resultPanel = useRef<HTMLElement>(null);
  const inputBox = useRef<HTMLTextAreaElement>(null);
  const undo = useUndo(input, setInput, (v) => v === '');
  const textFile = useTextFile((text, name) => {
    undo.replacing(text, t('toolPage.opened', { name }));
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
      else takeFile.current.showError(t('toolPage.handoffFailed'));
    });
    return () => {
      live = false;
    };
  }, []);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  // The input comes back after Back, another page or a reload, in this tab (drafts.ts).
  const [restored, setRestored] = useState<boolean | null>(null);
  useEffect(() => {
    const draft = readDraft(`recipe:${entry.id}`);
    const text = typeof draft === 'object' && draft !== null ? (draft as { input?: unknown }).input : undefined;
    if (typeof text === 'string' && text !== '') setInput(text);
    setRestored(typeof text === 'string' && text !== '');
  }, [entry.id]);
  useDraft(`recipe:${entry.id}`, input === '' || input.length > MAX_INPUT ? undefined : { input }, restored !== null);

  const state = useLiveResult<StepResult[]>(
    (signal) =>
      input === ''
        ? undefined
        : loadRecipeTools(entry).then(
            () => runSteps(input, recipe.steps, lookup, { signal, runner: runIsolated, adapters: { fromText, jsonAsText } }),
            () => Promise.reject(new Error(t('app.toolFailed'))),
          ),
    [input],
    { failed: (r) => r.some((step) => step.status === 'error') },
  );
  const results = state.status === 'done' ? state.value : state.status === 'running' ? state.previous : undefined;
  const failedAt = results?.findIndex((r) => r.status === 'error') ?? -1;
  const last = results?.at(-1);
  const finalOf = (r?: StepResult[]) => {
    const end = r?.at(-1);
    return end?.status === 'ok' ? end.result : undefined;
  };
  const previous = state.status === 'done' || state.status === 'error' ? finalOf(state.previous) : undefined;
  const failure =
    state.status === 'error'
      ? state.message
      : failedAt >= 0
        ? t('recipe.stepFailed', { n: failedAt + 1, tool: stepTitle(recipe.steps[failedAt]!.tool), message: (results![failedAt] as { message: string }).message })
        : null;
  // The same before and after the definitions load: recipes pin no secret settings (catalogue.test.ts), which are all toDocument drops.
  const workflowLink = workflowPath(encodeFragment(toDocument(recipe.steps, lookup, { name: title })));

  return (
    <article className="tool">
      <nav aria-label={t('toolPage.breadcrumb')} className="breadcrumb">
        <Link href={homePath()}>{t('toolPage.allTools')}</Link> <span aria-hidden="true">›</span> {categoryTitle(entry.category)}
      </nav>
      <div className="title-row">
        <h1>
          {title} <span className="badge">{t('recipe.badge')}</span>
        </h1>
        <button type="button" className="favourite" aria-pressed={favourite} disabled={!loaded} onClick={() => void toggleFavourite(entry.id)}>
          <span aria-hidden="true">{favourite ? '★' : '☆'}</span> {favourite ? t('toolPage.favourite') : t('toolPage.addFavourite')}
        </button>
      </div>
      <p className="lead">{toolSummary(entry)}</p>

      <div className="workspace">
        <section className="panel" aria-labelledby={`${id}-in`}>
          <h2 id={`${id}-in`}>{t('toolPage.input')}</h2>
          <label htmlFor={`${id}-input`} className="visually-hidden">
            {inputLabel}
          </label>
          <textarea
            ref={inputBox}
            id={`${id}-input`}
            className="input"
            rows={10}
            spellCheck={false}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('toolPage.placeholderFor', { what: inputLabel.toLowerCase() })}
            {...textFile.dropProps}
          />
          <div className="actions">
            <button
              type="button"
              onClick={() => {
                undo.replacing(text.example, t('toolPage.replacedExample'));
                setInput(text.example);
              }}
            >
              {t('toolPage.tryExample')}
            </button>
            {textFile.openButton}
            {input !== '' && (
              <button
                type="button"
                onClick={() => {
                  undo.replacing('', t('toolPage.inputCleared'));
                  setInput('');
                  inputBox.current?.focus();
                }}
              >
                {t('toolPage.clear')}
              </button>
            )}
          </div>
          {undo.offer}
          {textFile.errorView}
          {restored && <RestoredNote onDone={() => setRestored(false)} deps={[input]} />}
        </section>

        <section ref={resultPanel} className="panel" aria-labelledby={`${id}-out`} aria-busy={state.status === 'running'}>
          <h2 ref={resultHeading} id={`${id}-out`} tabIndex={-1}>
            {t('toolPage.result')}
          </h2>
          {failure !== null ? (
            <Failure message={failure} previous={previous} label={resultLabel} />
          ) : last?.status === 'ok' ? (
            <>
              <ValueView value={last.result} label={resultLabel} />
              <ValueActions value={last.result} fileName={entry.slug} unsent={sendsToUnsent(last.result, entry.category)} />
            </>
          ) : (
            <p className="muted">{t('toolPage.resultHere')}</p>
          )}
          <Announce text={failure !== null ? t('toolPage.error', { message: failure }) : ''} />
        </section>
        <ResultJump panel={resultPanel} heading={resultHeading} active={failure !== null || last?.status === 'ok'} error={failure !== null} />
      </div>

      <section className="about" aria-labelledby={`${id}-how`}>
        <h2 id={`${id}-how`}>{t('recipe.how')}</h2>
        <ol className="recipe-steps">
          {recipe.steps.map((s, i) => {
            const tool = catalogue.get(s.tool);
            const r = results?.[i];
            return (
              <li key={i}>
                {tool ? <Link href={toolPath(tool.slug)}>{toolTitle(tool)}</Link> : s.tool}
                {tool && <span className="muted"> · {toolSummary(tool)}</span>}
                {showSteps && r?.status === 'ok' && (
                  <div className="step-result">
                    <ValueView value={r.result} label={t('recipe.stepResult', { n: i + 1 })} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="actions">
          {results && (
            <button type="button" aria-pressed={showSteps} onClick={() => setShowSteps((v) => !v)}>
              {showSteps ? t('recipe.hideSteps') : t('recipe.showSteps')}
            </button>
          )}
          <Link href={workflowLink}>{t('recipe.openBuilder')}</Link>
        </div>
        <h2>{t('recipe.about')}</h2>
        <p>{recipeAbout(entry.id, text)}</p>
      </section>
      <UnsentLinkNote slug={entry.slug} />
    </article>
  );
}
