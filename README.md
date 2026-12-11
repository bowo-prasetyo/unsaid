<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg" />
    <img src="docs/brand/logo.svg" alt="Unsaid" height="56" />
  </picture>
</p>

# Unsaid

**Everyday tools for what you type.** Calculators, converters and generators that run on your device. Text, developer, data, unit, colour and security tools in one place. Results update as you type, nothing you type leaves the page, and everything keeps working offline. Tools chain into **workflows**: paste JSON, turn it into a table, save it as CSV.

- Spec and roadmap: [docs/SPEC.md](docs/SPEC.md)
- Brand guide: [docs/BRAND.md](docs/BRAND.md)
- Sister app for files (PDFs, images, archives): [Unsent](https://github.com/bowo-prasetyo/unsent). Matching pages link to each other; the links are in `src/ui/sister-links.json`, and `npm run sister-links` (after `npm run build`) checks them in both directions, as CI does.
- Cousin apps: [Intact](https://github.com/bowo-prasetyo/intact), the private .docx editor, and [Plumb](https://github.com/bowo-prasetyo/plumb), the private text editor ("Open in Plumb" keeps a result as a draft and saves it to a file). Results Unsent can take further offer "Open in Unsent", and files Unsent hands over ("Open in Unsaid") land in the text box; the file goes from tab to tab in the browser (`src/family/handoff.ts`), never through a server. Free and open source, like the rest of the family.
- Languages: English, Indonesian and Japanese, chosen by the family's shared rules: the language chosen in any of the four apps applies to all four, and `?lang=` opens a page in one. The home page and the tool pages are also pre-rendered in each language, in its folder (`/unsaid/ja/json-formatter`), for search engines (docs/SPEC.md §5.5). The rules, the message format and the checks: [docs/i18n-family.md](docs/i18n-family.md); the shared words: [docs/i18n-glossary.md](docs/i18n-glossary.md). The engine is in `src/i18n/`. The screens' messages are in `src/locales/<code>.json`; the tools' messages (titles, settings, results and errors) are in `src/locales/tools/<code>.json`. The tools keep their English in the code, through `tm('key', 'English')` and `tmn(…)` from `src/i18n/messages.ts`, which also work in the worker; `npm run messages` writes `src/locales/tools/en.json` from the tool definitions and those calls, and a test fails when it is out of date or a translation lacks a message. What a tool produces (its output text, table cells and column names, JSON) is data and stays as computed, marked `translate="no"` so browser translation leaves it alone.
- Licence: MPL-2.0. Third-party software and its licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), also shown on the site's Licences page.

Live at https://bowo-prasetyo.github.io/unsaid/

## Tools

| Category | Tools |
|---|---|
| Text | Word counter, case converter, text compare, find and replace, sort lines, slug generator, lorem ipsum |
| Developer | JSON formatter, JSON validator, JSON Schema validator, XML formatter, SQL formatter, CSS formatter, YAML validator and formatter, Base64, URL encoder, regex tester, JWT decoder, UUID generator, number base converter |
| Data | JSON query, JSON to table, CSV viewer, CSV validator, IBAN validator, filter and sort a table, table to CSV, table to JSON, table to XML, YAML to JSON, JSON to YAML, XML to JSON, JSON to XML |
| Mathematics | Calculator, percentage calculator, statistics |
| Date and time | Date difference, time zone converter, Unix timestamp converter |
| Units | Length, weight, volume, area, temperature, speed, pressure, energy, time duration and data size converters |
| Colour | Colour converter (HEX, RGB, HSL, OKLCH), colour palette generator, contrast checker (WCAG 2.2) |
| Security | Hash generator (SHA family, MD5), HMAC generator, password generator, passphrase generator (EFF word list), password hash generator (Argon2id, bcrypt) |
| Images | Image info, image to Base64, Base64 to image |
| Ready-made workflows | CSV to JSON, JSON to CSV, CSV to XML, CSV to YAML, XML to CSV, YAML to CSV, XML to YAML, extract email addresses, extract URLs (ready-made workflows with their own pages) |

Each tool has its own page at `/<slug>`, for example `/json-formatter`. Press Ctrl+K (⌘K on a Mac) anywhere to jump to a tool. Favourite tools and saved workflows are kept in your browser's library (`/library`), which you can export and import; nothing is uploaded. What you type on a page, and the workflow you are building, are kept in the tab, so going Back or reloading loses nothing; passwords, tokens and secret keys are never kept.

## How it is built

- Every tool is a pure function with a typed input and output and a small parameter schema (`src/core/types.ts`). The tool page, catalogue, search and workflow builder are all generated from that definition. To add a tool, define it in `src/tools/` and list it in `src/tools/index.ts`.
- Workflows are type-checked chains of tools (`src/core/pipeline.ts`). They are shared as a link that keeps the whole workflow after `#`, which browsers never send to a server (`src/core/share.ts`).
- Tools whose work user input can make unbounded, such as the regex tester, run in a disposable worker with a time limit (`src/core/isolate.ts`).
- The page bundle carries only a catalogue of the tools (`src/tools/catalogue.json`, generated by `node scripts/make-catalogue.mjs`; a test fails while it is out of date). Each category's definitions load with its pages, and its implementation (`src/tools/impl/`) the first time one of its tools runs. Search keywords (`src/tools/keywords.json`, written by the same script) load with the first search, the recipes' about texts and examples (`src/tools/recipe-texts.json`) with the recipe page, and each tool's about text and example (`src/tools/texts/<slug>.json`, left out of the definitions by the page build) with that tool's page. A recipe page does not wait for its tools' definitions to become interactive. `npm run size` checks the size budget of each kind of page (home, tool and recipe pages, for what they load before they are interactive), and CI runs it.
- Ready-made workflows are data in `src/tools/recipes.ts`; the code calls them recipes, people only ever see "workflow".
- The library (favourites, recent tools, saved workflows) is stored in IndexedDB (`src/ui/storage.ts`).
- The build pre-renders every page to static HTML for GitHub Pages, adds a Content-Security-Policy that blocks requests to other sites, and emits a service worker for offline use (`vite.config.ts`).

## Development

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run e2e
```

```bash
npm run build && npm run size
```

After adding, removing or renaming a tool or recipe, run `node scripts/make-catalogue.mjs`.

After changing the brand (`src/brand/brand.ts`), run `node scripts/make-brand-assets.ts` to redraw the logo, favicons, app icons, the site's social image and the repository's social preview; see [docs/BRAND.md](docs/BRAND.md).

After adding or updating a dependency that ships in the site, run `node scripts/make-third-party-notices.mjs` to regenerate `THIRD_PARTY_NOTICES.md` and the Licences page data; the tests fail until it is current.

`npm run e2e` builds the app under the `/unsaid/` base path and runs Playwright against the production build, including accessibility checks with axe-core. The first time, run `npx playwright install chromium`, or set `CHROMIUM_PATH` to an existing Chromium binary.

## Deployment

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy-pages.yml`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions** once.
