import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './ui/App';
import { loadRecipePage, pageFor } from './ui/pages';
import { catalogue, loadRecipeTools, loadToolPage } from './ui/registry';
import { parseRoute } from './ui/router';
import './ui/styles.css';
import { loadPageLanguage, registerCatalogs } from './i18n/i18n';
import { pageLanguage } from './i18n/pageLanguages';

// Translations other than English (built in) load when chosen (docs/i18n-family.md §4): the
// interface's (locales/<lang>.json) with the tools' (locales/tools/<lang>.json, whose English is
// in the code). Their top-level keys differ (i18n.test.ts), so the two are put side by side.
type Catalog = { default: Record<string, never> };
const langOf = (path: string) => path.match(/([^/]+)\.json$/)![1]!;
const toolCatalogs = Object.fromEntries(
  Object.entries(import.meta.glob<Catalog>(['./locales/tools/*.json', '!./locales/tools/en.json'])).map(([path, load]) => [langOf(path), load]),
);
registerCatalogs(
  Object.fromEntries(
    Object.entries(import.meta.glob<Catalog>(['./locales/*.json', '!./locales/en.json'])).map(([path, load]) => [
      langOf(path),
      async () => {
        const [ui, tools] = await Promise.all([load(), toolCatalogs[langOf(path)]?.()]);
        return { ...tools?.default, ...ui.default };
      },
    ]),
  ),
);

const root = document.getElementById('root')!;
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);

// Pre-rendered pages are hydrated. When the HTML belongs to another route
// (the offline fallback serves the home page), render afresh. A page that is
// not in the main bundle is loaded first, so hydration renders it as the
// pre-rendered HTML does (see lazyPage.tsx).
async function start() {
  // A page in a language folder (/unsaid/ja/json-formatter) was pre-rendered in that language, so
  // its messages are loaded before it hydrates (docs/i18n-family.md §7). Offline, the cached home
  // page stands in for it and is rendered afresh, in the same language.
  const folder = pageLanguage(window.location.pathname);
  const language = folder ? loadPageLanguage(folder) : undefined;
  const route = parseRoute(window.location.pathname);
  const entry = route.page === 'tool' ? catalogue.bySlugName(route.slug) : undefined;
  // A recipe page renders from the catalogue, so only its code is waited for; its tools' definitions start loading meanwhile.
  if (entry?.recipe) loadRecipeTools(entry).catch(() => undefined);
  await Promise.all([language, pageFor(route)?.preload(), entry && (entry.recipe ? loadRecipePage() : loadToolPage(entry.id))]).catch(() => undefined);
  if (root.dataset.route === window.location.pathname) {
    hydrateRoot(root, app);
  } else {
    root.replaceChildren();
    createRoot(root).render(app);
  }
}
void start();

// Cache the app for offline use. Production only: in development it would serve stale modules.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      /* Offline support is a convenience; the app works without it. */
    });
  });
}
