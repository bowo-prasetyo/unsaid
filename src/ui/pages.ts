/** The pages that are not in the main bundle, and which route needs which. */
import { lazyPage, type LazyPage } from './lazyPage';
import type { Route } from './router';

import { loadRegistry } from './registry';

// The workflow builder offers every tool, so it loads every category's definitions too.
export const WorkflowPage = lazyPage(() => Promise.all([import('./WorkflowPage'), loadRegistry()]).then(([m]) => m.WorkflowPage));
export const LibraryPage = lazyPage(() => import('./LibraryPage').then((m) => m.LibraryPage));
export const LicencesPage = lazyPage(() => import('./LicencesPage').then((m) => m.LicencesPage));

const ALL = [WorkflowPage, LibraryPage, LicencesPage];

export function pageFor(route: Route): LazyPage | undefined {
  return route.page === 'workflow' ? WorkflowPage : route.page === 'library' ? LibraryPage : route.page === 'licences' ? LicencesPage : undefined;
}

/** Load every lazy page (pre-rendering renders them all). */
export const preloadAllPages = () => Promise.all(ALL.map((p) => p.preload())).then(() => undefined);
