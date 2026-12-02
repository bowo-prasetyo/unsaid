import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './ui/App';
import { pageFor } from './ui/pages';
import { catalogue, loadRecipeTools, loadTool } from './ui/registry';
import { parseRoute } from './ui/router';
import './ui/styles.css';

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
  const route = parseRoute(window.location.pathname);
  const entry = route.page === 'tool' ? catalogue.bySlugName(route.slug) : undefined;
  await Promise.all([pageFor(route)?.preload(), entry && (entry.recipe ? loadRecipeTools(entry) : loadTool(entry.id))]).catch(() => undefined);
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
