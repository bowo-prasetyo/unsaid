# Everyday Tools

**Calculators, converters and generators that run on your device.** Text, developer, data, unit, color and security tools in one place. Results update as you type, nothing you type leaves the page, and everything keeps working offline. Tools chain into **workflows**: paste JSON, turn it into a table, save it as CSV.

- Spec and roadmap: [docs/SPEC.md](docs/SPEC.md)
- Sister app for files (PDFs, images, archives): [Unsent](https://github.com/bowo-prasetyo/files)
- License: MPL-2.0. Third-party software and its licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), also shown on the site's Licences page.

## Tools

| Category | Tools |
|---|---|
| Text | Word counter, case converter, sort lines |
| Developer | JSON formatter, Base64, URL encoder, regex tester, UUID generator |
| Data | JSON to table, CSV viewer, table to CSV, table to JSON |
| Mathematics | Percentage calculator |
| Units | Length, weight, volume, area, temperature, speed and data size converters |
| Color | Contrast checker (WCAG 2.2) |
| Security | Hash generator (SHA family), password generator |

Each tool has its own page at `/<slug>`, for example `/json-formatter`.

## How it is built

- Every tool is a pure function with a typed input and output and a small parameter schema (`src/core/types.ts`). The tool page, catalogue, search and workflow builder are all generated from that definition. To add a tool, define it in `src/tools/` and list it in `src/tools/index.ts`.
- Workflows are type-checked chains of tools (`src/core/pipeline.ts`). They are shared as a link that keeps the whole workflow after `#`, which browsers never send to a server (`src/core/share.ts`).
- Tools whose work user input can make unbounded, such as the regex tester, run in a disposable worker with a time limit (`src/core/isolate.ts`).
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

After adding or updating a dependency that ships in the site, run `node scripts/make-third-party-notices.mjs` to regenerate `THIRD_PARTY_NOTICES.md` and the Licences page data; the tests fail until it is current.

`npm run e2e` builds the app under the `/tools/` base path and runs Playwright against the production build, including accessibility checks with axe-core. The first time, run `npx playwright install chromium`, or set `CHROMIUM_PATH` to an existing Chromium binary.

## Deployment

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy-pages.yml`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions** once.
