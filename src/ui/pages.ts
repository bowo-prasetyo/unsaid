/** The pages that are not in the main bundle, and which route needs which. */
import { lazyPage, type LazyPage } from './lazyPage';
import type { Route } from './router';

import { loadRegistry } from './registry';

// The workflow builder offers every tool, so it loads every category's definitions too.
export const WorkflowPage = lazyPage(() => Promise.all([import('./WorkflowPage'), loadRegistry()]).then(([m]) => m.WorkflowPage));
export const LibraryPage = lazyPage(() => import('./LibraryPage').then((m) => m.LibraryPage));
export const LicencesPage = lazyPage(() => import('./LicencesPage').then((m) => m.LicencesPage));

const ALL = [WorkflowPage, LibraryPage, LicencesPage];

// Recipe pages take the recipe as a prop, so they are not a LazyPage: the recipe route loads this
// with the definitions of the recipe's tools, and waits for both (App.tsx; main.tsx before hydrating).
type RecipePageComponent = typeof import('./RecipePage').RecipePage;
let recipePage: RecipePageComponent | undefined;
let recipePromise: Promise<RecipePageComponent> | undefined;
export const loadRecipePage = () =>
  (recipePromise ??= import('./RecipePage').then((m) => (recipePage = m.RecipePage)));
export const loadedRecipePage = () => recipePage;

export function pageFor(route: Route): LazyPage | undefined {
  return route.page === 'workflow' ? WorkflowPage : route.page === 'library' ? LibraryPage : route.page === 'licences' ? LicencesPage : undefined;
}

/** Load every lazy page (pre-rendering renders them all). */
export const preloadAllPages = () => Promise.all([...ALL.map((p) => p.preload()), loadRecipePage()]).then(() => undefined);
