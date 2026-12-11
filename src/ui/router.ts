import { useSyncExternalStore } from 'react';
import { inLanguage, pageLanguage } from '../i18n/pageLanguages';

/**
 * A tiny History API router.
 * - /            catalogue
 * - /workflow    workflow builder (a shared workflow is in the URL fragment)
 * - /licences    licences of the software the site includes
 * - /library     favourites and saved workflows (stored in this browser)
 * - /<slug>      a tool, e.g. /json-formatter
 * - /<lang>/, /<lang>/<slug>  the home page and the tool pages in another language
 *                (src/i18n/pageLanguages.ts, docs/i18n-family.md §7); the other pages have one
 *                address in every language
 */
export type Route = { page: 'home' } | { page: 'workflow' } | { page: 'licences' } | { page: 'library' } | { page: 'tool'; slug: string } | { page: 'not-found' };

/** Where the app is served from, always ending in "/": "/" in development, "/unsaid/" on GitHub Pages. */
export const BASE: string = import.meta.env.BASE_URL;

export const withBase = (appPath: string, base = BASE): string => base + appPath.replace(/^\/+/, '');

export function parseRoute(pathname: string, base = BASE): Route {
  const baseNoSlash = base.replace(/\/+$/, '');
  if (baseNoSlash && pathname !== baseNoSlash && !pathname.startsWith(`${baseNoSlash}/`)) return { page: 'not-found' };
  let path = pathname.slice(baseNoSlash.length).replace(/\/(index\.html)?$/, '').replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  const folder = pageLanguage(pathname, base);
  if (folder) {
    path = path.slice(folder.length + 1) || '/';
    if (pageLanguage(base + path.slice(1), base)) return { page: 'not-found' }; // one folder, not two
    // Only the pages for search engines have a copy in each language.
    const route = parseRoute(base + path.slice(1), base);
    return hasLanguageCopies(route) ? route : { page: 'not-found' };
  }
  if (path === '/') return { page: 'home' };
  if (path === '/workflow') return { page: 'workflow' };
  if (path === '/library') return { page: 'library' };
  // US spelling too, for people who type it.
  if (path === '/licences' || path === '/licenses') return { page: 'licences' };
  const tool = /^\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
  if (tool) return { page: 'tool', slug: tool[1]! };
  return { page: 'not-found' };
}

/** Whether a route's page has a copy in each language (docs/i18n-family.md §7.6). */
export const hasLanguageCopies = (route: Route): boolean => route.page === 'home' || route.page === 'tool';

/** The path being rendered at build time, where there is no window (set by entry-prerender.tsx). */
let renderPath = '/';
export function setRenderPath(path: string): void {
  renderPath = path;
}
const currentPath = (): string => (typeof window === 'undefined' ? renderPath : window.location.pathname);

/** The language folder of the page shown ('' for English): links to other pages stay in it. */
export const currentPageLanguage = (): string => pageLanguage(currentPath());

/** An app path in the shown page's language folder, under BASE. */
const inPageLanguage = (appPath: string) => withBase(inLanguage(appPath, currentPageLanguage()));

/**
 * The address of the page at `pathname` in `lang` (its folder; English, and a language without
 * copies, has none), or null when the page has one address in every language.
 */
export function languageCopyPath(pathname: string, lang: string, base = BASE): string | null {
  const route = parseRoute(pathname, base);
  if (!hasLanguageCopies(route)) return null;
  return withBase(inLanguage(route.page === 'tool' ? `/${route.slug}` : '/', lang), base);
}

export const homePath = () => inPageLanguage('/');
export const toolPath = (slug: string) => inPageLanguage(`/${slug}`);
export const libraryPath = () => withBase('/library');
export const licencesPath = () => withBase('/licences');
export const workflowPath = (fragment = '') => withBase('/workflow') + (fragment ? `#${fragment}` : '');

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') window.addEventListener('popstate', notify);

/**
 * Moves the same page to another address, its copy in another language: the work on it stays, and
 * it replaces the history entry, so Back still goes to the page before.
 */
export function moveAddress(url: string): void {
  const target = new URL(url, window.location.href);
  if (target.href === window.location.href) return;
  window.history.replaceState(null, '', target.pathname + target.search + target.hash);
  notify();
}

export function navigate(url: string): void {
  const target = new URL(url, window.location.href);
  if (target.pathname === window.location.pathname && target.hash === window.location.hash) return;
  window.history.pushState(null, '', target.pathname + target.search + target.hash);
  notify();
  if (!target.hash) window.scrollTo(0, 0);
}

/** The current pathname, re-rendering on navigation. `serverPath` is used while pre-rendering. */
export function usePathname(serverPath?: string): string {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => window.location.pathname,
    // Used while pre-rendering and while hydrating; in the browser the address bar is the truth.
    () => serverPath ?? (typeof window === 'undefined' ? BASE : window.location.pathname),
  );
}
