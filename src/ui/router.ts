import { useSyncExternalStore } from 'react';

/**
 * A tiny History API router.
 * - /            catalogue
 * - /workflow    workflow builder (a shared workflow is in the URL fragment)
 * - /licences    licences of the software the site includes
 * - /library     favourites and saved workflows (stored in this browser)
 * - /<slug>      a tool, e.g. /json-formatter
 */
export type Route = { page: 'home' } | { page: 'workflow' } | { page: 'licences' } | { page: 'library' } | { page: 'tool'; slug: string } | { page: 'not-found' };

/** Where the app is served from, always ending in "/": "/" in development, "/unsaid/" on GitHub Pages. */
export const BASE: string = import.meta.env.BASE_URL;

export const withBase = (appPath: string, base = BASE): string => base + appPath.replace(/^\/+/, '');

export function parseRoute(pathname: string, base = BASE): Route {
  const baseNoSlash = base.replace(/\/+$/, '');
  if (baseNoSlash && pathname !== baseNoSlash && !pathname.startsWith(`${baseNoSlash}/`)) return { page: 'not-found' };
  const path = pathname.slice(baseNoSlash.length).replace(/\/(index\.html)?$/, '').replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  if (path === '/') return { page: 'home' };
  if (path === '/workflow') return { page: 'workflow' };
  if (path === '/library') return { page: 'library' };
  // US spelling too, for people who type it.
  if (path === '/licences' || path === '/licenses') return { page: 'licences' };
  const tool = /^\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
  if (tool) return { page: 'tool', slug: tool[1]! };
  return { page: 'not-found' };
}

export const homePath = () => withBase('/');
export const toolPath = (slug: string) => withBase(`/${slug}`);
export const libraryPath = () => withBase('/library');
export const licencesPath = () => withBase('/licences');
export const workflowPath = (fragment = '') => withBase('/workflow') + (fragment ? `#${fragment}` : '');

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') window.addEventListener('popstate', notify);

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
