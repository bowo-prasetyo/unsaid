/**
 * Unsent, the sister app for files (docs/SPEC.md §1.1). Where a tool here
 * works on pasted text and Unsent does the same for whole files, the page
 * links to Unsent's page for it, and Unsent links back.
 *
 * The links are data in sister-links.json, which Unsent's CI reads too:
 * scripts/check-sister-links.mjs checks that every page linked here is live
 * in Unsent, and that every page Unsent links to exists here.
 */
import SISTER from './sister-links.json';

export const UNSENT_URL = SISTER.site;

export const unsentPage = (slug: string) => UNSENT_URL + SISTER.page.replaceAll('{slug}', slug);

export interface UnsentLink {
  /** Unsent's landing page slug. */
  slug: string;
  /** Its title, as Unsent shows it, for the link text. */
  title: string;
  /** What it does for files; the default suits converters. */
  does?: string;
}

/** Keyed by this app's slug (tools and recipes). */
export const UNSENT_PAGES: Readonly<Record<string, UnsentLink>> = SISTER.links;

/** "Working with files?" and a link to the matching page in Unsent, when there is one. */
export function UnsentLinkNote({ slug }: { slug: string }) {
  const page = UNSENT_PAGES[slug];
  if (!page) return null;
  return (
    <aside className="sister" aria-label="For files">
      <p>
        <strong>Working with files?</strong> <a href={unsentPage(page.slug)}>Unsent’s {page.title}</a> {page.does ?? 'does this for whole files, many at once'}, and never uploads them either. Unsent is the sister app for files.
      </p>
    </aside>
  );
}
