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
import { useT } from '../i18n/i18n';
import { tm } from '../i18n/messages';
import { T } from './T';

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
  const t = useT();
  const page = UNSENT_PAGES[slug];
  if (!page) return null;
  // Each page's title and what it does are translated under sisterLinks.<slug> (scripts/make-messages.mjs).
  const title = tm(`sisterLinks.${slug}.title`, page.title);
  const does = page.does ? tm(`sisterLinks.${slug}.does`, page.does) : t('sister.does');
  return (
    <aside className="sister" aria-label={t('sister.label')}>
      <p>
        <T k="sister.note" p={{ link: <a href={unsentPage(page.slug)}>{t('sister.link', { title })}</a>, does }} />
      </p>
    </aside>
  );
}
