/**
 * Unsent, the sister app for files (docs/SPEC.md §1.1). Where a tool here
 * works on pasted text and Unsent does the same for whole files, the page
 * links to Unsent's page for it, and Unsent links back.
 *
 * The slugs on the right are Unsent's landing pages
 * (bowo-prasetyo/files, src/landing/landings.ts). Keep the two lists in step:
 * Unsent's list of pages that link here is in its src/landing/sister.ts.
 */
export const UNSENT_URL = 'https://bowo-prasetyo.github.io/files/';

export const unsentPage = (slug: string) => `${UNSENT_URL}tools/${slug}`;

interface UnsentLink {
  /** Unsent's landing page slug. */
  slug: string;
  /** Its title, as Unsent shows it, for the link text. */
  title: string;
  /** What it does for files; the default suits converters. */
  does?: string;
}

/** Keyed by this app's slug (tools and recipes). */
export const UNSENT_PAGES: Readonly<Record<string, UnsentLink>> = {
  'json-formatter': { slug: 'json-formatter', title: 'JSON formatter and validator' },
  'yaml-to-json': { slug: 'yaml-to-json', title: 'YAML to JSON converter' },
  'json-to-yaml': { slug: 'json-to-yaml', title: 'JSON to YAML converter' },
  'xml-to-json': { slug: 'xml-to-json', title: 'XML to JSON converter' },
  'json-to-xml': { slug: 'json-to-xml', title: 'JSON to XML converter' },
  'csv-to-json': { slug: 'csv-to-json', title: 'CSV to JSON converter' },
  'json-to-csv': { slug: 'json-to-csv', title: 'JSON to CSV converter' },
  'xml-to-csv': { slug: 'xml-to-csv', title: 'XML to CSV converter' },
  'yaml-to-csv': { slug: 'yaml-to-csv', title: 'YAML to CSV converter' },
  'hash-generator': { slug: 'checksum-calculator', title: 'file checksum calculator', does: 'hashes files of any size, streaming them, many at once' },
  'image-info': { slug: 'convert-images', title: 'image converter', does: 'converts, resizes and compresses many images at once' },
};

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
