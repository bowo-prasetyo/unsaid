# Unsaid: Product and Technical Specification

Status: **Draft v0.4** · Covers the product direction and the architecture. Implemented in this repository: Phases 1 to 3. That is the core engine (registry, typed workflows with `json` and `bytes` values, share format, isolated runner), a page bundle that carries only a catalogue while definitions, implementations and pages load on demand, pre-rendered tool and recipe pages, offline support, the local library, the command palette, the Licences page, 56 tools and 9 recipes.

---

## 1. Summary

Unsaid (formerly Everyday Tools) is a collection of small, practical tools (counters, formatters, encoders, converters, calculators and generators) that run **entirely in the browser**. People usually use a different website for each of these tasks, and many of those sites are slow, full of ads, or send what you paste to a server. We offer one place that is fast, private and works offline.

What sets it apart is that the tools are **connected**. Every tool is a function with a typed input and output, so tools can be chained into workflows: paste JSON, turn it into a table, save it as CSV. Each step shows its result as you type.

**Positioning.** We do not compete on the number of tools. We compete on four things few competitors combine:

1. **Instant.** Results update as you type. Pages load fast and work offline.
2. **Private.** Nothing you type leaves the device, and the Content-Security-Policy enforces it (§6).
3. **Correct.** Edge cases are handled and explained: exact numbers, Unicode, time zones, rounding (§7).
4. **Composable.** Tools chain into workflows that can be shared as a link (§4.3).

### 1.1 Relationship to Unsent

[Unsent](https://github.com/bowo-prasetyo/unsent) (`bowo-prasetyo/unsent`) is the sister app. The line between them is the kind of input:

| | Unsent | Unsaid |
|---|---|---|
| Input | **Files**: dropped, batched, downloaded | **Values**: typed or pasted text, numbers, colours, dates |
| Typical size | Megabytes to gigabytes | Bytes to a few megabytes |
| Interaction | Choose an operation, run, download | Live: the result updates on every keystroke |
| Heavy machinery | Worker pools, OPFS, WebAssembly codecs | Mostly none; isolation only where input can make work unbounded |
| Chaining | Workflows over files | Workflows over typed values |

Where the two meet, they link to each other instead of duplicating work. A tool or recipe here that Unsent does for whole files ends with a "Working with files?" note linking to Unsent's page for it (`src/ui/sister.tsx`), and Unsent's matching pages link back. The links, and Unsent's address, are data in `src/ui/sister-links.json` (Unsent's are in its `src/landing/sister-links.json`). `scripts/check-sister-links.mjs`, the same script in both repositories, checks them in CI (`.github/workflows/sister-links.yml`): every page Unsent links to, as listed on Unsent's main branch, must exist in this build, so renaming or removing one fails the pull request; and every page linked here must be in Unsent's live sitemap, which warns on pull requests (Unsent may not have deployed a new page yet) and fails the daily run. To rename a linked page, keep the old one until Unsent links to the new one. Table tools point to Unsent's Excel conversions, and image info to Unsent's file type checker. The hash generator hashes text and points to Unsent's streaming checksums for files. Data tools here work on pasted text, and Unsent converts whole files. Image tools here (Phase 3) work on a pasted or dropped single image for inspection, and Unsent does batch conversion.

**Handoffs** (`src/family/handoff.ts`). Unsaid, Unsent, [Intact](https://github.com/bowo-prasetyo/intact) (the private .docx editor) and [Plumb](https://github.com/bowo-prasetyo/plumb) (the private text editor) share the origin `bowo-prasetyo.github.io`, so a file can go from one to another without being uploaded or stored: the sending app keeps it in memory and opens the receiving app in a new tab with a one-time token in its address (`#receive=<token>`); the new tab asks for it on the app's BroadcastChannel (`<app>-tabs`) and the sender answers once, or forgets it after a minute. It is Intact's own protocol between its tabs. Here, "Open in Unsent" sends a result Unsent can take further (a table, JSON, an image, or the text a data tool makes) as a file, named after the format a converter makes (`csv-to-json.json`, which Download now uses too); "Open in Plumb" sends text, JSON or a table to Plumb, to keep it as a draft and save it to a file, which Unsaid can't do; and a tool or recipe page handed a file by Unsent or Plumb ("Open in Unsaid") reads it into its text box, as "Open file…" does. Offered only on the family's origin (`VITE_FAMILY_ORIGIN`, the local server in the tests). The protocol file is the same in Unsent. `src/family/family-pages.json` lists the family pages Unsaid links or hands files to, and `scripts/check-family-links.mjs` (the same in all four apps' CI) checks them on the live sites and fails a pull request that removes a page Unsent or Plumb lists here (their Open in Unsaid tools). The Library page says that clearing the site's data removes what all four apps keep on the shared address, and that Export keeps a copy.

The two apps share patterns (operation registry, parameter schema, pre-rendering, service worker), not code. Once the patterns have settled in both, a shared package can be extracted (§10).

## 2. Goals and non-goals

### Goals
- Every tool works without a network connection after the first visit.
- Every tool has its own fast, pre-rendered page at `/<slug>` (for example `/json-formatter`). These pages are the main way people find the app.
- One tool definition serves every surface: the tool page, the catalogue, search and workflows.
- Results are correct and explained. When a tool must make a choice (rounding, encoding, a convention), it says which one.
- The page never freezes. Work that user input can make unbounded runs in a worker with a time limit.
- WCAG 2.2 AA throughout, checked automatically.
- Usable immediately: no account, no sign-up, no cookie banner (no cookies).

### Non-goals (for now)
- Server-side processing of any kind.
- File batch processing. That is Unsent's job (§1.1).
- Accounts, cloud sync, collaboration.
- A tool count target. "Thousands of tools" is not a goal. Each tool must meet the quality bar in §8.

## 3. Users and key journeys

| Persona | Journey | What success looks like |
|---|---|---|
| **Searcher** (most traffic) | Searches "json formatter", lands on `/json-formatter` | Pastes, sees formatted output immediately, copies it. Notices it ran locally. |
| **Developer** | Needs Base64, URL encoding, a regex check several times a day | Bookmarks tools, uses them from the keyboard, gets precise errors |
| **Data wrangler** | Has JSON from an API and needs it in a spreadsheet | Builds JSON → table → CSV once, shares the link with a colleague |
| **Privacy-conscious** | Generates a password, hashes a secret | Can verify that no request leaves the page; the password is never in a URL |

## 4. Product surface

### 4.1 Tool pages
- Each tool lives at `/<slug>`, where the slug reads like a search query (`password-generator`, `csv-viewer`).
- Layout: input (or settings, for generators) on one side, the result on the other; stacked on narrow screens.
- Results update as you type, debounced (about 120 ms). Errors say what is wrong and where ("Invalid JSON: trailing comma before "}" at line 1, column 9.").
- **Errors wait for a pause** (`src/ui/useLiveResult.ts`): an error shows about 600 ms after a result would, and the last good result stays on screen meanwhile. Typing through a briefly invalid state (half-typed JSON) therefore neither flashes an error nor announces one on every keystroke. Once shown, the error sits above the last good result, which is set apart by a dashed rule and labelled "The last result, from before this error". It is not faded, so it keeps full contrast. The error box is not a live region. One polite status per page announces "Error: …" once it shows. The last good result is forgotten when the input is emptied.
- **What you type is kept in the tab** (drafts, §5.6). Going Back, coming back from another page or reloading brings back the input and settings, with a note under them ("What you had here earlier in this tab is back.") until something changes. "Clear" empties the input for good. Not kept: passwords and tokens (tools marked `secretInput`: the password hash generator and the JWT decoder), secret settings, files (bytes tools), and inputs over a million characters. Recipe pages keep their input the same way.
- Actions: **Copy** (tables copy as tab-separated values, so they paste into spreadsheets as cells; labelled results such as conversions, colours and statistics have a **Copy** button on each row, which copies that value as shown, and **Copy all** for the list), **Download** (tables as CSV), **Try an example** (which can also fill settings, such as the HMAC key of a published test vector), **Clear**, **Add to favourites**, and for random tools **Generate again**.
- **Text files**: a text box takes a dropped file, and "Open file…" chooses one (for phones and keyboards). The file is read on the device as UTF-8, up to 10 MB. Anything else (an image, a PDF) is refused with a pointer to Unsent. A file dropped anywhere else on the page is refused too, so the browser never opens it in place of the page and loses what was there.
- **Undo** for actions that replace what was there: Clear, Try an example and opening a file (tool and recipe pages; opening a file in the workflow builder). The offer ("Input cleared. [Undo]", a status) lasts while the input is still what the action left: typing withdraws it, so Undo never discards later typing. Nothing is offered when nothing was lost. After Clear, focus returns to the text box.
- **The input matches the tool's input type**: a text box for text; a text box read as CSV or tab-separated text (first row the header) for tools that take a table; a text box read as JSON for tools that take JSON; and for tools that take bytes, a drop zone with a file picker that also accepts a pasted image (Ctrl+V). Files are read on the device, up to 50 MB.
- **Number settings read the separators people type** (`src/core/number.ts`). A dot is a decimal point. A comma followed by anything other than exactly three digits is a decimal comma (`1,5` is 1.5), because thousands come in threes. Commas, dots or spaces between groups of three are thousands separators when the other mark is the decimal or when there are several (`1,234.5`, `1.234,5`, `1 234 567`). `1,234` could be either: it is read as 1234, the way results are written. Whenever a separator was involved, a note under the field says how it was read ("Read as 1.5."), and for `1,234` also how to type the decimal. Separators that make no sense (`1,23,4`) are refused, never guessed. What was typed stays in the field as typed.
- **Unit converters read values typed with their units** (`src/tools/lib/quantity.ts`, through a number setting's `read`). "5 ft", "5′3″", "1 lb 4 oz", "1 h 30 min", "1,200 sq ft" and "98.6 °F" are converted into the selected From unit, which stays the one source of truth: changing From reads the same text again. Terms add up, and a last bare number takes the next smaller unit ("5′3" is 5 ft 3 in). Units are matched by symbol exactly first ("MB", "b" for bit), then by symbol or name in any letter case where that is unambiguous. "gallon" (US or imperial?) is not guessed. A note says how the text was read ("Read as 5 ft 3 in = 1.6002 m."). An unknown unit is an error listing the converter's units, in place of the generic "must be a number". These fields use the text keyboard on phones, so letters can be typed.
- **Settings appear only when they apply** (for example bcrypt's cost only when bcrypt is chosen), through `visibleWhen` on the parameter.
- **Two-input tools** (text compare) take their second text as a multi-line parameter. In a workflow the main input still flows from the previous step, so "compare the converted output with this reference" works without a special case.
- **On narrow screens the result is stacked under the input**, often below the screen. While there is a result or an error and the result panel is out of view below, a floating "See the result ↓" (or "See the error ↓") button scrolls to it and moves focus to its heading (`src/ui/ResultJump.tsx`). Side by side, the result is in view and the button never shows.
- **Validators say so** (`verdict` on the tool definition, a function of the result): "✓ Valid JSON.", "✓ Well-formed XML.", "✓ Valid YAML." or, for the validators that list problems, "✓ Valid CSV, with warnings below." and "✗ Not valid CSV: see the problems below." above the result. The CSV, JSON and JSON Schema validators' verdicts are read from the tones of their labelled results (`verdictFromTones`), so the words and the list always agree: a `fail` item makes it invalid, a `warn` item (valid, but read differently by different software) a warning. The words carry it and the colour only repeats it. The polite status announces it once, when it changes, not on every keystroke.
- An "About this tool" section explains exactly what the tool does and its edge cases. This is user documentation, and it also gives search engines real content.
- "Use this tool in a workflow" opens the workflow builder with this tool and its current settings.

### 4.2 Catalogue and search
- The home page lists every tool by category (§7) and has a search box over titles, summaries and keywords. Results are ranked: a match at the start of a word in the title first, then elsewhere in the title, then keywords, then the summary.
- **Enter in the home page search opens the first result**, as in the command palette; a line under the box says so. On phones the keyboard's action key reads "Go".
- **Category shortcuts** under the search box jump to each category on the page (`#cat-<id>`), so a phone does not have to scroll through every card. They wrap rather than scroll sideways, and are hidden while search results are shown.
- **Favourites** (a star on each tool page) and the last few **recently used** tools appear above the categories. Both live in this browser only (§5.6).
- **Command palette** (Ctrl+K or ⌘K, or the Search button): jump to any tool, page or saved workflow from the keyboard. The button's hint says ⌘ K on Apple devices and is hidden on touch-only devices, where it means nothing. The palette has a Close button for touch and mouse, and on touch-only devices its help line says "Tap a result to open it" in place of the keyboard keys. It uses the ARIA combobox pattern inside a native modal `<dialog>`; with an empty query it lists favourites and recent tools first.

### 4.3 Workflows
- A workflow is a linear chain of steps. Its input is text; each step's input type must equal the previous step's output type (§5.2).
- The builder offers only tools that fit at each point, and explains any step that does not fit ("Table to CSV needs table but the previous step gives text").
- Every step shows its own result, so you can see where a chain goes wrong. A failing step shows its error above its last good result, remembered per step and tool, so a step that changed tool never shows another tool's result. Recipe pages do the same for the final result.
- **Adding a step takes two actions:** choose a tool, then press "Add step". The list does nothing on its own, because keyboards change a closed list's value with the arrow keys (WCAG 2.2, 3.2.2 On Input). A status message says which step was added.
- **Steps can be inserted anywhere**: "Where" chooses the end (the default), the start, or between two steps. Only tools that take what comes before and give what the next step takes are offered. If none fits, the panel says so. After adding, "Where" returns to the end.
- **Changing a step's tool keeps the settings of the tools it had before**, so trying another tool and coming back (as arrowing through the list does) loses nothing. These are kept only while the page is open, never saved or shared.
- Steps can be reordered and removed. Generators (no input) can only be the first step.
- **Validators are checks in a workflow**: a tool whose result is a report with a verdict (CSV, JSON, JSON Schema and IBAN validators) passes on what it was given, unchanged, when the verdict is valid (warnings included), so the step after it fits whatever came before it; when the verdict is not valid, the workflow stops there, and the step shows the verdict and the report instead of a last good result. As the first step, a check passes on what it read from the workflow's text (JSON, for the JSON Schema validator); later, the previous step's value as it was, not the text it read (JSON stays JSON after the JSON validator). A check's step says so, and shows its verdict above its report. A check at the end gives its report as the workflow's result. Example: "Check CSV, then JSON".
- Built-in examples: JSON → CSV, CSV → JSON, emails in text → CSV.
- **The first step may read a table or JSON**: the workflow's text input is read as CSV or as JSON, with the same rules as on tool pages. Tools that need bytes cannot start a workflow, because its input is text.
- **One word for chains of steps: "workflow"**, in both apps (Unsent says "workflow" too, not "recipe"). The interface never says "recipe"; ready-made workflows carry a "Workflow" badge. "Recipe" is only the code's name for a ready-made workflow (`src/tools/recipes.ts`), and this document uses it in that sense.
- **Recipes** are ready-made workflows listed in the catalogue like tools, each with its own pre-rendered page at `/<slug>` (`/csv-to-json`, `/xml-to-csv`, `/extract-email-addresses`…). A recipe page has one input, shows the final result, lists the steps with links to each tool, can show each step's result, and opens in the workflow builder to be changed. Recipes are plain data in `src/tools/recipes.ts`, type-checked and run on their examples by the tests.
- **Saved workflows on the home page**: the last few saved workflows appear above the categories, next to favourites.
- **The builder keeps a draft in the tab** (§5.6): its steps, settings, input and name come back after Back, another page or a reload. Moving to another page of the app therefore never asks for confirmation. Closing or reloading the tab asks first (the browser's own "Leave site?" check, as in Unsent) while there are unsaved changes: changes since the workflow was opened, loaded or last saved. An example nobody has changed is not unsaved work.
- **Opening something replaces the builder's contents** (a shared link, a saved workflow, a tool's "Use this tool in a workflow", an example, an imported file, or "New workflow"). If that replaces unsaved changes, a message offers **Undo**, which brings them back, and offers the other workflow in turn. A link's workflow moves into the draft and the fragment is removed from the address bar, so a reload keeps later changes instead of reopening the link. "Copy share link" copies the link without changing the address bar, unless copying fails.
- **Saved workflows**: "Save to library" stores the workflow, with its name and (if "Save the input with it" is ticked) its input, in this browser. Saving the input and sharing it are separate choices: "Include the input in the link and the file" governs share links and exported files only, and is never on by default, even for a workflow saved with its input. Opening one from the library and saving again updates it; "Save as new" makes a copy.
- **Library page** (`/library`): saved workflows (open, delete, with Undo that puts the exact record back), favourites (remove, with Undo that puts it back in place), export of everything as one file, import (which adds and never overwrites), and "Clear all data".
- Not planned for now: branching (one output feeding two steps). See §10.

### 4.4 Sharing and portable data
One versioned JSON document describes a workflow:

```json
{
  "format": "everyday-tools/workflow",
  "version": 1,
  "name": "API export to CSV",
  "steps": [
    { "tool": "data.json-to-table", "params": {} },
    { "tool": "data.table-to-csv", "params": { "delimiter": "semicolon" } }
  ],
  "input": "optional: included only when the user chooses"
}
```

- **Share links** carry this document base64url-encoded in the URL fragment (`/workflow#w=…`). Browsers never send the fragment to a server, so sharing needs no backend and the static host never sees the content.
- **Export/import** saves and loads the same document as a `.json` file.
- **The whole library** exports as one file, which imports into another browser:

  ```json
  {
    "format": "everyday-tools/library",
    "version": 1,
    "exported": "2026-12-02T10:00:00.000Z",
    "favourites": ["math.calculator"],
    "workflows": [{ "name": "API export to CSV", "updated": "…", "document": { "format": "everyday-tools/workflow", … } }]
  }
  ```

  Importing merges: favourites are added; a workflow already present (same name and content) is skipped; a different one with a taken name is added as "Name (2)". The library importer also accepts a single workflow file. Recently used tools are not exported.
- The input is included only when the user ticks "Include the input in the link and the file" (or, for the library, "Save the input with it"). Parameters marked `secret` are always left out. Tool outputs are never included.
- Documents are untrusted input: they are validated, parameters are checked against each tool's schema (invalid values fall back to defaults, unknown keys are dropped), and unknown tool ids are kept and reported, so a document from a newer version still opens.
- Tool ids (`data.table-to-csv`) are stable once published. Slugs can change; ids cannot. A breaking change to the document means a new `version`, and the importer keeps reading old versions.
- Later: compress large documents (CompressionStream, `deflate-raw`) before encoding; a version-2 field for workflow-level metadata.

## 5. Architecture

```
GitHub Pages (static files only)
  index.html, one pre-rendered HTML page per tool, JS/CSS bundles, sw.js, manifest

Browser
  React UI ── Tool registry ── Tool functions (pure, typed)
     │              │
     │              └─ Workflow engine: type-check, run, per-step results
     ├─ Isolated runner: disposable Web Worker with a time limit
     ├─ Service worker: precached app, offline
     └─ IndexedDB: saved workflows, favourites, recent tools
```

### 5.1 The tool registry (the core decision)

Every tool is a plain object (`src/core/types.ts`):

```ts
defineTool({
  id: 'developer.json-format',   // stable, used in saved workflows
  slug: 'json-formatter',        // URL: /json-formatter
  category: 'developer',
  title: 'JSON formatter',
  summary: 'Validate, pretty-print or minify JSON…',
  input: 'text',                 // or null for generators
  output: 'text',
  params: [ /* schema: number | select | boolean | text (optionally multi-line, secret, with suggestions) */ ],
  example: '{"a":1}',            // for "Try an example"; exampleParams can add settings
  run: async (text, params) => (await impl()).formatJson(text, …),
});
```

`impl` is a dynamic `import()` of the category's implementation module (`src/tools/impl/<category>.ts`), so the code that does the work loads on first use. The definitions themselves are also loaded on demand, one category at a time, and the page bundle carries only the catalogue (§5.5).

The tool page, catalogue, search, workflow builder and tests are all derived from this definition. Adding a tool means writing a function and its schema; there is no per-tool UI code. A tool that truly needs custom UI (a colour picker, a regex highlighter) adds an optional view component later. Its `run` function stays the source of truth, so the tool still works in workflows.

Rules the registry enforces when it is created: ids are `<category>.<name>`; slugs are unique and do not collide with app routes (`workflow`, `404`, `assets`, …); parameter keys are unique.

`run` functions are pure: no DOM, no storage, no network. That makes them testable in Node, runnable in workers and safe to chain.

### 5.2 Value types

Values that flow between tools are typed:

| Type | Representation | Status |
|---|---|---|
| `text` | `string` | Implemented |
| `table` | `{ columns: string[]; rows: string[][] }`, every cell a string, so `00123` stays exact | Implemented |
| `summary` | `{ label, value, note?, code?, swatch? }[]`, labelled results such as statistics; displayed but not yet chainable | Implemented |
| `diff` | `{ granularity, ops: { op: 'equal' \| 'insert' \| 'delete', text }[] }`: shown with struck-through and underlined text; copied as a unified diff or `[-old-]{+new+}` markers | Implemented |
| `json` | A parsed JSON tree that keeps numbers exactly as written (`JsonNode`, `src/tools/lib/json.ts`); shown and copied as indented JSON, downloaded as `.json` | Implemented (Phase 3): JSON query, XML to JSON, JSON to XML |
| `bytes` | `{ bytes: Uint8Array, type, name? }`: binary data such as an image; previewed when it is a raster image, downloaded as a file, never copied as text | Implemented (Phase 3): image info, image ⇄ Base64 |
| `number`, `color`, `datetime` | — | Dropped (Phase 3, see below) |

**Conversions.** Each step must get the type it asks for, with two deliberate exceptions, both visible in the builder and both lossless or explicit:

1. **At the start** of a workflow (and on a tool page), text is read as the first tool's input type: a table from CSV, JSON by parsing (`FROM_TEXT`, `src/tools/adapters.ts`). Parsing can fail; it fails with the same messages as the tools that parse.
2. **Between steps**, `json` can feed a step that reads `text`, as indented JSON (`canFeed`). Nothing is lost: numbers keep their exact text. So XML → JSON → *any text tool* works without an extra step.

Nothing else converts implicitly: text to JSON between steps, for instance, is a parse that can fail, so it stays an explicit step.

**Why `number`, `color` and `datetime` were dropped.** Phase 2 deferred them to Phase 3, to be designed with the first tools that consume them. Phase 3 found none that would earn its place. Calculators, converters and pickers produce results to read (summaries), and the inputs that would consume a typed number or colour (unit converters, the palette generator) are settings, which a workflow cannot feed. Typing them would add three display, copy and conversion paths for no chain that people need. If a real chain appears, the type comes with it.

### 5.3 Workflow engine
`src/core/pipeline.ts`: `checkSteps` type-checks a chain and returns one message per step; `runSteps` runs it, recording each step's result (`ok` with timing, `error`, or `skipped` after a failure). A check (`isCheck`: a `summary` output with a `verdict`) passes on the type before it (`passesOn`, `typeAfter`); its `ok` result carries the verdict, and its `error` the report. The runner is injectable, so the UI can run isolated tools in workers and tests can run everything directly. Runs are cancelled (AbortSignal) when the input changes.

### 5.4 Execution: main thread by default, isolated where needed
Most tools finish in microseconds on realistic input, so they run on the main thread, with no worker start-up cost. A tool declares `isolate: { timeoutMs }` when user input can make its work unbounded. Then `src/core/isolate.ts` runs it in a **disposable worker** that is terminated after the time limit or when the run is cancelled:
- **Regex tester** and **find and replace** (2 s): a pattern such as `(a+)+$` backtracks catastrophically on some inputs. JavaScript cannot interrupt a running regular expression, but terminating the worker stops it.
- **Text compare** (5 s): Myers' algorithm is O(ND). It is also capped at 3,000 edits, past which the differing middle is shown as one replacement, so memory stays bounded.
- **Password hash generator** (30 s): Argon2id and bcrypt are slow on purpose.
- Later: formatting or converting very large JSON and CSV inputs.

Memory: inputs are pasted text, so the practical ceiling is what a textarea handles (tens of MB). Tables render at most 500 rows; the full result is still copied and downloaded. Tools that may produce huge outputs (repeat text n times) must cap them and say so.

### 5.5 Routing and pre-rendering
- Routes: `/` (catalogue), `/workflow`, `/library`, `/licences` (also `/licenses`), `/<slug>` (tools and recipes, which share one namespace), `/<lang>/` and `/<lang>/<slug>` (the same pages in Indonesian and Japanese, below; no slug may be a language code), anything else is 404. The app is served from a base path (`/unsaid/` on GitHub Pages).
- GitHub Pages has no single-page-app fallback, so `vite build` pre-renders every route to static HTML (`src/entry-prerender.tsx`): `index.html`, `workflow.html`, `library.html` (not indexed: it is personal), `licences.html`, `<slug>.html` and `404.html`. GitHub Pages serves `/json-formatter` from `json-formatter.html` directly, without a redirect. Each page gets its own title, description, canonical link and Open Graph tags, and the build writes `sitemap.xml` and `robots.txt`.
- **Pages in each language** ([i18n-family.md](i18n-family.md) §7): the home page and every tool and recipe page are also pre-rendered in Indonesian and Japanese, in a folder per language with the same English slugs (`/unsaid/id/`, `/unsaid/ja/json-formatter`; written to `id/index.html`, `ja/<slug>.html`). Each copy has `<html lang>`, title, description, text, structured data and `og:locale` in its language before any script runs, and its links stay in its folder. The folder decides the page's language, after `?lang=` and before the family's choice; nobody is redirected by the browser's languages. On a page with copies, the language menu moves to the copy in the language chosen (the same page: what was typed stays, and the history entry is replaced) and saves the choice for the family. The workflow builder, library, licences and page-not-found pages have one address. The service worker precaches the English pages only; offline, a copy is rendered from the cached app in its language. The languages are listed in `src/i18n/pageLanguages.ts` (the same file as Unsent's): `PAGE_LANGUAGES` have copies (kept the same as `src/locales/` by a test), and `INDEXED_LANGUAGES`, those a speaker has reviewed (Indonesian and Japanese), are put before search engines: each copy is canonical to itself, every page with copies has an `hreflang` link for each indexed language and `x-default` for English, and `og:locale:alternate` for the others, and `sitemap.xml` lists the copies with the same alternates. A language with copies but not yet reviewed would be `noindex`, with no canonical link, no `hreflang` and no sitemap entry.
- The client hydrates the pre-rendered HTML. State that depends on the URL fragment (shared workflows) is read after hydration, so the server and client render match.
- Each tool page carries structured data (a schema.org `WebApplication` JSON-LD block). It is a data block, not a script, so the CSP does not need to allow it.
- **Code splitting, in three layers**, so the page bundle grows by about 100 bytes per tool rather than by its whole definition:
  1. **The catalogue** (`src/tools/catalogue.json`, generated by `scripts/make-catalogue.mjs` and checked by a test): every tool's and recipe's id, slug, category, title, summary and types. It is all the home page, the command palette and page metadata need, and it is the only tool data in the page bundle. The search keywords are written apart (`src/tools/keywords.json`, by id) and load the first time someone searches on the home page or opens the command palette (`useKeywords`); until then, search matches titles, summaries and slugs. A recipe's entry carries only its steps (the page needs them to list and run the steps); its about, example and input label are written apart too (`src/tools/recipe-texts.json`, by id) and come in the recipe page's chunk. Each tool's about and example are written apart as well (`src/tools/texts/<slug>.json`), see layer 2.
  2. **Definitions** (settings, help text, `run` wrappers), one chunk per category (`src/tools/load.ts`). A tool page loads its category; a recipe page loads its steps' categories once it is interactive, to run them; the workflow builder loads them all. **A tool's about and example are not in them:** only that tool's page shows them, so carrying them made every page load the words and samples of every tool in its category (3.5 kB of about texts in Developer alone). The page build blanks out the `about` and `example` properties of the definitions (`src/build/stripToolTexts.ts`, a Vite plugin for the browser build, the dev server and the isolated worker; replaced by spaces, so source maps need no change), and serves each tool's from `src/tools/texts/<slug>.json` at `assets/texts-<hash>/<slug>.json`, a folder named after their content. The tool page fetches its own before it hydrates, in parallel with its category (`loadToolPage`). They are fetched rather than imported because a chunk per tool needs a table of the hashed chunk names in the page bundle, which cost 1.2 kB on every page. Pre-rendering, the scripts and the tests load the definitions without that plugin, so they still see each tool's about and example (pre-rendering takes them from there). `npm run size` fails if an about text is found in a definitions chunk.
  3. **Implementations** (`src/tools/impl/*.ts`) and heavy dependencies (`yaml`, `fast-xml-parser`, `hash-wasm`, the EFF word list), loaded the first time a tool runs. The isolated worker loads the same chunks.
- **Recipe pages** load their page code (`loadRecipePage` in `src/ui/pages.ts`) before hydrating like everything else, so tool pages and the home page do not carry it. They render from the catalogue alone (step titles and links come from it), so their steps' categories start loading at the same time but are not waited for: running the recipe waits for them, and a failed load shows as the result's error. The "Open in the workflow builder" link is the same before and after they load, because recipes pin no secret settings (`catalogue.test.ts`), which are all it would leave out.
- **Pages loaded on demand** (workflow builder, library, licences) use a small `lazyPage` helper instead of `React.lazy`, which would render its fallback during pre-rendering. Pre-rendering loads every page and every category first. In the browser, `main.tsx` loads what the current URL needs (its page, or its tool's category and texts) **before hydrating**, so hydration renders exactly the pre-rendered HTML. After client-side navigation, a page or category that is not loaded yet shows "Loading…" for a moment.

### 5.6 Storage
- IndexedDB database `everyday-tools` (`src/ui/storage.ts`; internal identifiers keep the old name, see [BRAND.md](BRAND.md#in-code)): an object store `workflows` (saved workflows, keyed by id) and a store `settings` (`favourites`, `recent`). The pure rules (merging imports, recent-tool order, unique names) are in `src/core/library.ts` and are tested in Node. The storage layer is tested against `fake-indexeddb`.
- Components read the library through `useLibrary()` (`useSyncExternalStore`). Pre-rendering and hydration see an empty library, so the markup matches, and the stored library appears right after.
- When IndexedDB is unavailable (some private-browsing modes, blocked storage), the library lives in memory for the visit and the Library page says so, suggesting an export.
- **Drafts** in `sessionStorage` (`src/ui/drafts.ts`), keys starting `unsaid:draft:`: what is typed on a tool page (`tool:<id>`), a recipe page (`recipe:<id>`) and in the workflow builder (`workflow`). They belong to the tab, are deleted when it closes, and are never exported or shared. They are written a moment after each change, and at once when the page is left or hidden. They are read after hydration, so pre-rendered markup matches, and they are checked like any untrusted input: settings are sanitised against each tool's schema, and a workflow draft is read the way a workflow file is (§4.4). Storage that is full or unavailable means no drafts, never an error. "Clear all data" removes them with the library.
- `localStorage` only for small UI preferences, if any are added.
- Not planned: OPFS and the File System Access API. Large files are Unsent's domain (§1.1).
- Never stored: outputs of tools marked `secretOutput` (passwords), inputs of tools marked `secretInput` (passwords, tokens), and parameters marked `secret`.

### 5.7 Offline
A service worker (`src/sw.template.js`, filled in by `vite.config.ts`) precaches every built file and every pre-rendered page under the URL people visit. Navigations go to the network first, so a new deploy shows up immediately, and fall back to the cached page, then the app shell. The cache name is derived from the build, so each deploy replaces the old cache. The app is installable (web app manifest).

### 5.8 Technology choices

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | |
| UI | React 19 | Hydrates pre-rendered pages |
| Build | Vite | Plugins for CSP, pre-rendering and the service worker |
| Styling | Plain CSS with custom properties | Light and dark themes; same approach as Unsent |
| State | React state + URL; a small external store for the library | No state library was needed: `useSyncExternalStore` covers the one piece of cross-page state |
| Background work | Web Workers | Only for tools that declare `isolate` |
| Tests | Vitest (unit), Playwright + axe-core (end-to-end, accessibility) | |
| Hosting, CI | GitHub Pages, GitHub Actions | |
| Storage | IndexedDB | Favourites, recent tools, saved workflows (§5.6) |
| Dependencies | React; `yaml`, `fast-xml-parser`, `hash-wasm` (each loaded only by its tools) | Everything else is our own code |
| WebAssembly | `hash-wasm` (Argon2id, bcrypt) | The one place where compiled code is clearly better than JavaScript |
| Deferred | Canvas | When an image tool needs to decode pixels; header reading covers the image tools so far |
| Not planned | OPFS, File System Access API, WebGPU, WebGL | File-scale and GPU work belongs to Unsent or nowhere |

Dependencies are kept small. A dependency is added only when doing the work ourselves would be worse (a full date library, an Argon2 WebAssembly build), not to save 50 lines. The JSON and CSV code here is our own because the common libraries change numbers or lose leading zeros.

## 6. Privacy and security
- **Nothing leaves the device.** Production builds set a Content-Security-Policy with `connect-src 'self'` and no third-party origins, so even a compromised dependency cannot send data elsewhere. There are no analytics, ads or third-party fonts. If anonymous analytics is ever added, it must be self-hosted, cookie-free and documented here first.
- **WebAssembly** needs `'wasm-unsafe-eval'` in `script-src`. It is there since Phase 3, for the password hash generator; it allows compiling WebAssembly, not `eval()`.
- **Files** given to the image tools are read in the page and never leave it. SVG files are not previewed (an `<img>` would not run their scripts, but there is no need to take the chance), and the image info tool flags SVGs that contain scripts. XML with entity definitions (`<!ENTITY>`) is refused rather than expanded, so "billion laughs" documents cannot exhaust memory.
- **Secrets stay out of URLs.** Share links never include tool outputs, parameters marked `secret` (HMAC keys, salts) or the input unless the user asks. Password generator output is never stored or put in a link.
- **Randomness** comes from `crypto.getRandomValues` with rejection sampling to avoid modulo bias (`randomIndex` in `src/tools/lib/random.ts`), including for lorem ipsum and UUIDs. `Math.random` is never used for anything a user might rely on.
- **Hashes:** SHA-1 and MD5 are labelled as unsuitable for security wherever they are offered. MD5 is our own implementation (WebCrypto leaves it out on purpose), tested against RFC 1321.
- **Secret parameters** (the HMAC key) are never put in share links, exported files or saved workflows. The JWT decoder says plainly that it does not verify signatures.
- **Local data** is the user's: the library never leaves the browser except through an export the user makes, and "Clear all data" removes it.
- **Untrusted input:** shared and imported workflow documents are validated (§4.4). Tool output is rendered as text by React, never as HTML.
- **Hosting headers:** GitHub Pages cannot send `frame-ancestors` or other custom headers. A deployment on a host that can should send `Content-Security-Policy: frame-ancestors 'none'` and `X-Content-Type-Options: nosniff`.

### 6.1 Licences and third-party notices
- The app is MPL-2.0. Everything else the built site contains is listed in `scripts/make-third-party-notices.mjs`, which writes `THIRD_PARTY_NOTICES.md` (with the full licence texts) and `src/legal/thirdParty.json` (the table on the Licences page). The build serves the notices as `third-party-notices.txt`.
- Versions come from `node_modules`, so updating a dependency only means running the script again. Tests fail until the files are current (`src/legal/notices.test.ts`), and an end-to-end test reads the build's source maps and fails if any npm package in the site is not listed (`e2e/licences.spec.ts`).
- Adding a dependency that ships in the site means adding it to the catalogue with its licence file. Development-only tools (Vite, TypeScript, test runners) are not shipped and are not listed.

## 7. Tool catalogue

Status: ✅ implemented, ◻ planned. Phase in brackets. Notes record the correctness decisions each tool must get right.

### 7.1 Text
| Tool | Status | Notes |
|---|---|---|
| Word counter | ✅ [1] | `Intl.Segmenter` for words and sentences, so Chinese and Japanese count; characters are grapheme clusters (👋🏽 is 1); reading time at 238 wpm |
| Case converter | ✅ [1] | Identifier styles line by line; splits `parseHTTPResponse` into parse/HTTP/Response; `toLowerCase` is locale-independent (Turkish dotless i: later, as an option) |
| Text compare | ✅ [2] | Myers O(ND) diff by line, word or character (graphemes), after trimming the common prefix and suffix; ignore case or spacing; capped at 3,000 edits; isolated (5 s); removals struck through and additions underlined, never colour alone |
| Sort lines | ✅ [1] | Locale-aware, stable sort with `Intl.Collator` (é sorts with e); natural number order; by length (code points); reverse; remove duplicates (keeps the first; follows the case setting); trim; drop empty lines; a final line break is kept |
| Find and replace | ✅ [2] | Plain text, whole words (Unicode-aware boundaries) or regular expressions with $1 and $<name>; plain modes insert the replacement literally; isolated (2 s) |
| Slug generator | ✅ [2] | Accents removed via NFKD; ß, æ, ø, œ, ł, þ spelled out; apostrophes dropped; optional length limit cut at a word boundary; one slug per line |
| Lorem ipsum | ✅ [2] | Paragraphs, sentences or words from the classic passage; optional classic opening; random via `getRandomValues` |

### 7.2 Developer
| Tool | Status | Notes |
|---|---|---|
| JSON formatter | ✅ [1] | Own parser: keeps number literals exactly (`12345678901234567890`, `1.50`), the same error messages with line/column in every browser, preserves key order; depth limit instead of a stack overflow |
| JSON validator | ✅ [4] | Our parser's errors (line, column, same words in every browser); for valid JSON, what is at the top level, nesting depth, values of each kind and UTF-8 size; warnings, by JSONPath (`$.items[0].id`), for duplicate keys (parsers disagree on which wins), numbers JavaScript's `JSON.parse` changes (compared as decimals, so `1.50` and `1E2` are fine and `9007199254740993` or `1e400` are not), lone surrogates in strings or keys, and a byte order mark (RFC 8259 forbids it; Python's `json.loads` refuses it). At most 10 examples per warning |
| JSON Schema validator | ✅ [4] | Its own validator, not Ajv, because Ajv compiles schemas with `new Function` and the CSP has no `unsafe-eval`. Drafts 4, 6, 7, 2019-09 and 2020-12, from `$schema` or a setting (default 2020-12), interpreted over the parsed JSON (input type `json`, so a workflow can check YAML or XML converted to JSON), with the schema as a multi-line setting. Every error listed (at most 100) with its JSONPath in the data and its keyword location in the schema; anyOf and oneOf failures give each option's first reason. Numbers compared as exact decimals (`multipleOf: 0.01`, 20-digit integers). `$ref` (JSON Pointer, `$id`, `$anchor`; siblings ignored up to draft-07), `$dynamicRef`, `$recursiveRef`, `unevaluatedProperties` and `unevaluatedItems` as the drafts say. Other documents are never fetched: a reference to one is a schema error that says to use `$defs`. The schema is checked first (keyword value types, unknown type names, invalid patterns, unresolvable references, reference loops) and, if wrong, the data is not checked; likely keyword typos (`maxLenght`), keywords of another draft and `$ref` siblings in draft-07 are warnings. Formats are assertions when the setting is on (default): date-time, date, time, duration, email, idn-email, hostname, idn-hostname, ipv4, ipv6, uri, uri-reference, iri, iri-reference, uri-template, uuid, json-pointer, relative-json-pointer, regex; an unknown format is a warning. Runs in the isolated worker (patterns are user regexes). Tested with cases in the manner of the JSON Schema Test Suite, each also checked against @cfworker/json-schema (a dev dependency) where it supports the draft, plus a randomized comparison of about 100,000 schemas during development whose only disagreements were where @cfworker/json-schema differs from the specification |
| XML formatter | ✅ [4] | Well-formedness first (fast-xml-parser's validator, plus the checks it leaves out: one root element, no text outside it, `]]>` only ending CDATA, and without a DOCTYPE only the five predefined entities, so `&nbsp;` is an error); then its own tokenizer, not a parse and rebuild, so comments, CDATA, processing instructions, the DOCTYPE and entity references are kept as written. Only whitespace no reader gives meaning to changes: between prolog items, in element-only content, between attributes. Text, mixed content (`<p>a <b>b</b> c</p>`), CDATA and `xml:space="preserve"` are kept byte for byte; `<a></a>` and `<a/>` are not swapped. Line breaks become `\n` (XML 1.0 §2.11). Minify; remove comments. Not DTD or XML Schema validation, and says so |
| SQL formatter | ✅ [4] | sql-formatter (MIT) with a named dialect: Standard SQL, PostgreSQL, MySQL, MariaDB, SQLite, SQL Server, Oracle, BigQuery, Snowflake, Redshift, DuckDB, Spark, Trino; each dialect is its own chunk (2 to 7 kB), loaded when chosen, on a 15 kB core. Indent 2, 4 or tabs; keywords and data types as written (default), UPPER or lower; function, table and column names never change case (some databases match them exactly). **Whitespace only, checked:** the result is read again into tokens with the dialect's own quoting and comment rules (taken from sql-formatter's dialect definitions: backslash escapes, `$$` and `$tag$`, `[names]`, `q'[…]'`, triple quotes, `#` and `//` comments, nested block comments) and must match the input token for token (comments compared with their inner whitespace collapsed); two words or the characters of a multi-character operator must stay apart or together. Otherwise the tool refuses rather than return different SQL: sql-formatter writes `j->>'k'` as `j - > > 'k'` in dialects without `->>`. Parse errors give line and column. A formatter, not a validator. Size measured: developer pages +1.2 kB |
| CSS formatter | ✅ [4] | Own code (no library; a 3.5 kB chunk, loaded on first use; developer pages +0.7 kB): a tokenizer following CSS Syntax Level 3 (comments, strings, `url( )`, escapes, numbers and dimensions, `<!--` `-->`), then rules, at-rules and declarations, including nesting and custom properties (a `--x` value is kept as written, `{ }` included). Pretty (2, 4 spaces or tabs; one selector a line by default; `prop: value;`; blank lines between top-level rules and as in the input inside blocks, at most one; a comment after a declaration on the same line stays there; line breaks inside a value kept) or minified. **Whitespace only, checked:** which spaces could matter is decided from the tokens around them, never from the whitespace: free around `{ } ; ,`, after a declaration's `:`, around depth-0 `> + ~` in selectors, just inside brackets, around `:` inside `( )` in at-rule preludes, after an at-keyword and before `!important`; every other space is kept as one space (`a .b`, `a :hover`, `calc(1px + 2px)`, `and (`), and two tokens are never written together if they would read as one. The result is parsed again and must match token for token, with the same meaningful spaces; otherwise the tool refuses. Removing comments keeps one that is all that separates two tokens (`1/**/2`). Errors with line and column: unclosed comment, string, `url(` or bracket, a string over a line end, an unexpected `}` `)` `]`. Not a validator: property names and values are not checked; Sass, SCSS and Less are not CSS |
| YAML validator and formatter | ✅ [4] | Validates as YAML 1.2 with the `yaml` package: syntax, duplicate keys, aliases with no anchor, each with line and column. Formats by reading again with the failsafe schema, where every scalar is text, so each value is written exactly as it was (`010`, `1.50`, `yes`, `0x1F`, quotes, block scalars), with comments, anchors, tags and document markers kept; lines are never folded. Indent 2 or 4, lists indented under keys or not, `{ }` and `[ ]` expanded on request. **Same meaning in YAML 1.1** (optional): plain values PyYAML and yaml.v2 read differently are quoted (`yes`, `on`, `NO`, `1:30`, `2026-01-01`, `1_000`, `0b101`) or written so both read one value (`010` → `10`, `0o17` → `15`, `1e3` → `1.0e+3`); `<<` merge keys and documents declaring `%YAML 1.1` are left alone. A unit test checks that formatting never changes the YAML 1.2 value |
| Base64 | ✅ [1] | UTF-8 first; accepts both alphabets, wrapped lines, missing padding; says clearly when decoded bytes are not text |
| URL encoder | ✅ [1] | Component vs full URL vs form decoding (`+` as space) |
| Regex tester | ✅ [1] | Isolated worker, 2 s limit, 10,000 match cap, named groups as column headers. Later: match highlighting, replace |
| JWT decoder | ✅ [2] | Decode only; header and payload as JSON (exact numbers); iat/nbf/exp as dates with relative time and expiry; `alg: none` flagged; encrypted tokens (JWE) explained; says plainly that the signature is not verified |
| UUID generator | ✅ [1] | RFC 9562 v4 and v7 from `getRandomValues`; v7 batches are strictly increasing (12-bit counter from a random start, borrowing the next millisecond on overflow); 1–1,000 at a time |
| Number base converter | ✅ [2] | BigInt, so any size is exact; 0x/0b/0o detection; bases 2–36; digit errors name the position |

### 7.3 Data
| Tool | Status | Notes |
|---|---|---|
| JSON to table | ✅ [1] | Union of keys in first-seen order; nested values as compact JSON; exact numbers |
| CSV viewer (CSV to table) | ✅ [1] | RFC 4180, delimiter detection, ragged rows padded, every cell text (leading zeros kept) |
| Table to CSV | ✅ [1] | RFC 4180 quoting, CRLF |
| Table to JSON | ✅ [1] | Optional type detection; `00123` stays a string because it is not a JSON number |
| Table to XML | ✅ | One element per row (`item` by default) in a root you name, one child per column; headers that are not XML names are adjusted (`first name` → `first_name`, `2024` → `_2024`, empty → `column_3`); every value text |
| YAML ⇄ JSON | ✅ [2] | The `yaml` package (ISC), loaded lazily; YAML 1.2 (so `yes` stays text); integers of any size exact; several documents become a list; alias expansion capped at 1,000 (no "billion laughs"); JSON → YAML quotes strings that would change meaning |
| XML ⇄ JSON | ✅ [3] | `fast-xml-parser`, loaded lazily. Attributes as `@name`, element text next to attributes as `#text`, repeated elements as lists; optional "lists for records" so the shape does not depend on the count; every value stays text (08.95 is not 8.95); `<!ENTITY>` definitions refused; JSON → XML uses the same conventions so the two round-trip, keeps numbers exact, picks or wraps a root element, and rejects keys that cannot be XML names |
| JSON query | ✅ [3] | A documented subset of JSONPath: keys, quoted keys, indexes (negative from the end), `[*]`, slices, `..` descent; a path with a wildcard returns a list, a plain path its one value or where it stopped; exact numbers |
| CSV validator | ✅ [4] | Its own strict reader (the CSV viewer stays lenient), listing every problem by line rather than the first: never-closed quote, text after a closing quote, a quote in an unquoted field, a space before an opening quote (the quotes become part of the value), rows whose field count differs from the header or first row (on the row's first line). Warnings: blank lines, byte order mark, mixed line endings, empty or repeated column names, spaces around values (counted once). Delimiter detected or chosen; line breaks in quoted fields allowed; at most 50 lines listed, then how many more |
| IBAN validator | ✅ [4] | Own code (a 3.7 kB chunk, loaded on first use; data pages +0.9 kB). One IBAN shows its parts (country by `Intl.DisplayNames`, check digits, bank and branch codes, account number, national check digits, SEPA, electronic format); a list, one per line, gets a line each. Checks: registry country, exact length, the character class at every BBAN place, the ISO 7064 MOD 97-10 check digits, with 00, 01 and 99 refused (they leave the same remainder as 97, 98 and 02 but are never issued). Data: the 89 entries of the SWIFT IBAN Registry from schwifty's generated copy (MIT, credited on the Licences page; swift.com itself is not reachable from the build); where ibantools' copy allows other characters (BR, BY, DO, GE, IE, PK, PS, TR, VG) both are allowed, so a real IBAN is never refused for its format. Territories that share a country's IBANs (Jersey → GB, Réunion → FR, Åland → FI) are refused with the code to use. **National check digits** (optional, on by default) for the 15 countries where schwifty and ibantools agree on the rule: BE, BA, CZ, EE, ES, FR, MC, ME, MK, NO, PL, PT, RS, SI, SK; where they disagree, ibantools departs from the published rule (RIB keys 98 and 99, MOD 97-10 values 00, 01 and 99, a Czech remainder of 1), and the tests pin each case. Germany (100+ bank-specific methods), Italy, the Netherlands and others are shown but not checked. Swiss and Liechtenstein QR-IBANs (IID 30000–31999) are marked. Lower case is accepted with a warning; spaces and an `IBAN` label are ignored. Says nothing about whether the account exists |
| Filter and sort a table | ✅ [2] | Columns by name (any case) or number; text and numeric conditions; numbers sorted by value; empty cells last; choose and reorder columns; row limit |

### 7.4 Mathematics
| Tool | Status | Notes |
|---|---|---|
| Percentage calculator | ✅ [1] | X% of Y, X is what % of Y, % change (against the starting value; against its size when negative), add or subtract a percentage; division by zero explained |
| Statistics | ✅ [2] | Mean, median, mode, sample **and** population standard deviation and variance, labelled; quartiles by linear interpolation (Excel QUARTILE.INC, R type 7); Welford's algorithm and Neumaier summation; decimal-comma input |
| Calculator | ✅ [2] | Own parser (no `eval`, which the CSP forbids anyway); one expression per line; maths precedence (−2^2 = −4, 2^3^2 = 512); %, !, mod; implicit multiplication; variables and `ans`; degrees or radians with exact values at common angles; errors per line with the column |

### 7.5 Date and time
| Tool | Status | Notes |
|---|---|---|
| Date difference | ✅ [2] | Calendar years, months and days (a month after 31 January is the last day of February); total days, weeks, whole months; weekdays Monday–Friday; end date included or not, stated |
| Time zone converter | ✅ [2] | IANA zones via `Intl`, typed as names or cities with suggestions; the UTC offset in effect on that date; skipped times (clocks forward) read as the time after the change, repeated times (clocks back) shown twice; empty date or time means now |
| Unix timestamp converter | ✅ [2] | Seconds, milliseconds, microseconds and nanoseconds told apart by size and stated; also reads ISO dates, with or without an offset, in a chosen zone |

**Decision (Phase 2): no Temporal, no polyfill.** Date work uses civil-date arithmetic on day numbers (`src/tools/lib/dates.ts`, Howard Hinnant's algorithms) and the browser's own time zone database through `Intl.DateTimeFormat`. That covers everything these tools need in about 200 lines, without a polyfill of 50 kB or more or differences between browsers. `Date` arithmetic is not used for calendar math. Revisit when Temporal is in every supported browser.

### 7.6 Units
| Tool | Status | Notes |
|---|---|---|
| Length | ✅ [1] | Exact factors (1 in = 25.4 mm); results to 12 significant digits, so floating-point noise never shows |
| Weight | ✅ [1] | 1 lb = 0.45359237 kg exactly; US (short) and imperial (long) tons listed apart from the tonne |
| Volume | ✅ [1] | US customary and imperial units side by side; US cup is the customary 236.59 ml, not the 240 ml label cup |
| Area | ✅ [1] | Derived from the exact length definitions (1 ac = 4,046.8564224 m²) |
| Speed | ✅ [1] | Knot = 1,852 m/h; mph = 0.44704 m/s exactly |
| Data size | ✅ [1] | SI (kB = 1,000 B) and IEC (KiB = 1,024 B) both listed, with why a "500 GB" disk shows 465 GiB |
| Temperature | ✅ [1] | Offsets, not factors (C, F, K, Rankine); values below absolute zero rejected |
| Pressure | ✅ [2] | atm = 101,325 Pa and bar = 100,000 Pa exactly; psi from the exact pound, inch and standard gravity; gauge pressure noted |
| Energy | ✅ [2] | Thermochemical calorie (4.184 J), food Calories as kilocalories, IT BTU, electronvolt exact since 2019 |
| Time duration | ✅ [2] | Months and years as Gregorian averages (365.2425 days), stated |

### 7.7 Colour
| Tool | Status | Notes |
|---|---|---|
| Contrast checker | ✅ [1] | WCAG 2.x ratio, **truncated** not rounded (4.499 fails 4.5); AA/AAA for normal and large text and for UI components. APCA later, clearly labelled as not part of WCAG 2.2 |
| Colour converter | ✅ [2] | HEX (with alpha), rgb(), hsl() and oklch() in modern and comma syntax; OKLab per Björn Ottosson; out-of-gamut colours clipped and marked; contrast with white and black; a swatch |
| Palette generator | ✅ [3] | OKLCH: an 11-step 50–950 scale (chroma tapering towards white and black) or a harmony (complementary, analogous, triadic, split complementary, tetradic) at the base lightness; out-of-gamut colours reduced in chroma until they fit, keeping lightness and hue; each swatch names the text colour (white or black) that reads best, with its WCAG ratio |

### 7.8 Security
| Tool | Status | Notes |
|---|---|---|
| Hash generator | ✅ [1–2] | WebCrypto SHA family and our own MD5 (RFC 1321 vectors); SHA-1 and MD5 labelled insecure; links to Unsent for files |
| Password generator | ✅ [1] | Rejection sampling; each chosen set guaranteed by regenerating the whole password (keeps the distribution uniform); entropy shown; never stored or shared |
| HMAC generator | ✅ [2] | WebCrypto HMAC with SHA-256/384/512/1; key as text, hex or Base64, marked `secret`; RFC 4231 test vectors |
| Passphrase generator | ✅ [3] | EFF Large Wordlist (7,776 words, CC BY 3.0 US) as a lazy chunk (24 kB gzipped); rejection-sampled word choice; 12.9 bits per word stated; optional capitals and digit; never stored or shared |
| Password hash generator | ✅ [3] | Argon2id (RFC 9106) and bcrypt through `hash-wasm` (WebAssembly), OWASP minimum defaults, a fresh 16-byte salt per hash, verify mode for both; bcrypt passwords over 72 bytes refused instead of silently truncated; tested against a crypt_blowfish vector; isolated (30 s) |

### 7.9 Images (pasted or dropped single images)
| Tool | Status | Notes |
|---|---|---|
| Image info | ✅ [3] | Header only, never decoded: real format from the content (and a mismatch with the claimed type), dimensions, aspect ratio, megapixels; PNG bit depth, colour type, interlacing, APNG frames; JPEG baseline/progressive, components, EXIF orientation; GIF frames; WebP lossy/lossless/extended with animation and alpha; BMP, ICO, AVIF/HEIC (`ispe`), TIFF (format only), SVG (size from width/height/viewBox, scripts flagged) |
| Image to Base64 | ✅ [3] | Data URL, Base64 only, CSS or HTML; the media type comes from the content |
| Base64 to image | ✅ [3] | Data URL or plain Base64 (either alphabet, wrapped lines); type detected from the bytes; raster preview; SVG offered for download only |

Batch image work and format conversion stay in Unsent.

### 7.10 Recipes (ready-made workflows)
| Recipe | Steps |
|---|---|
| CSV to JSON | CSV viewer → Table to JSON |
| JSON to CSV | JSON to table → Table to CSV |
| XML to CSV | XML to JSON (lists for records) → JSON query `*[*].*[*]` → JSON to table → Table to CSV |
| YAML to CSV | YAML to JSON → JSON to table → Table to CSV |
| XML to YAML | XML to JSON → JSON to YAML |
| CSV to XML | CSV viewer → Table to XML |
| CSV to YAML | CSV viewer → Table to JSON → JSON to YAML |
| Extract email addresses | Regex tester → Filter and sort (keep Match) → Table to CSV (no header) → Sort lines (keep order, unique, ignoring case) |
| Extract URLs | The same with a URL pattern that leaves out trailing punctuation |

A recipe is a good fit when people search for the conversion by name and the chain needs no settings beyond sensible defaults.

## 8. Quality strategy
- **Every tool function has unit tests** (Vitest, Node), including published test vectors where they exist (RFC 4648 for Base64, FIPS 180 examples for SHA) and the edge cases its "About" text promises.
- **Registry-wide tests** check that every tool's default parameters are valid and every tool runs on its own example; that the catalogue is current and every category loads on demand; and that every recipe type-checks and runs on its example.
- **End-to-end tests** (Playwright) run against the production build with its CSP, served under a sub-path by a server that behaves like GitHub Pages (`e2e/static-server.mjs`). They cover live results, worker isolation, workflows, share links, offline use and that no console errors occur (which also catches hydration mismatches and CSP violations).
- **Accessibility:** axe-core checks WCAG 2.0/2.1/2.2 A and AA rules on representative pages in light and dark mode. Manual checks per release: keyboard-only use, screen reader (NVDA, VoiceOver), 200% zoom and 320 px width.
- **Performance budget**, enforced in CI by `scripts/check-bundle-size.mjs` (`npm run size`), **per kind of page**, for the JavaScript it loads before it is interactive, gzipped: the entry script and everything `main.tsx` loads before hydrating, following the imports between chunks. Home page, every tool page (its category's definitions and its own about and example included, checked for each tool) and recipe pages: **110 kB**. Recipe pages had 120 kB while they waited for the definitions of every category their steps use. Every chunk loaded when needed (tool implementations, libraries, other pages): 60 kB. Tool pages are the budget that matters most, because most visitors arrive on one from a search. Until December 2026 the check measured only the home page's entry, against 100 kB, while tool pages already loaded about 105 kB. History: at the end of Phase 2 the initial JavaScript was 98.6 kB, about 60 kB of it React; splitting definitions and pages out (§5.5) brought it to 81.7 kB, Phase 3 to 87.8 kB, the translation layer to 99.9 kB, and with the four Phase 4 tools it was 99.6 kB. Loading search keywords on demand (§5.5) brought it to home 98.3 kB, tool pages up to 104.0 kB and recipe pages up to 114.2 kB. Moving the recipes' words out of the catalogue (§5.5) brought it to home 97.1 kB and tool pages up to 102.8 kB; recipe pages, which load them, went to 114.4 kB (one more chunk compresses a little worse). With the Phase 4 formatters and validators it was home 97.8 kB, tool pages up to 106.5 kB (Developer) and recipe pages up to 119.0 kB. Recipe pages that no longer wait for their tools' definitions, and tools' about and example fetched by their own page (§5.5), brought it to home 98.0 kB, tool pages up to 103.4 kB (Developer 106.5 → 103.4, Data 103.8 → 101.8) and recipe pages 101.4 kB, so recipe pages now share the 110 kB budget. The isolated worker, which loads when a tool runs, lost them too: 33.0 → 21.9 kB. **Decided against:** loading the tool page's code with the tool's category, like recipe pages. It took 9.8 kB off the home page but added about 4 kB to every tool page (several small chunks compress worse than one, and grouping them made the bundler hoist the group into the entry), so it would have made the most-visited pages slower. Not now either: Preact instead of React (about 50 kB less, but a compatibility risk for hydrating pre-rendered pages). The largest lazy chunks are the `yaml` (31 kB), XML (24 kB) and word list (24 kB) chunks and the WebAssembly hashing (20 kB). Target, not yet measured in CI: results within 50 ms of the debounce on 1 MB inputs for main-thread tools.
- **A tool is done when** it has: a precise summary and About text, an example, tests for its edge cases, keyboard and screen reader support, and correct behaviour in workflows.

## 9. Phases

**Phase 1: Foundation (done)**
- ✅ Registry, value types, parameter schema, workflow engine, share format, isolated runner
- ✅ Pre-rendered pages, sitemap, CSP, service worker, manifest
- ✅ 23 tools (§7, marked [1])
- ✅ Workflow builder with per-step results, share links, export/import
- ✅ CI (typecheck, unit, build, end-to-end with accessibility) and GitHub Pages deployment
- ✅ Licences page (`/licences`) and `THIRD_PARTY_NOTICES.md`, generated from the installed packages (§6.1)

**Phase 2: Depth (done)**
- ✅ IndexedDB library: favourites, recent tools, saved workflows, library export/import and clearing (§4.3, §4.4, §5.6)
- ✅ Command palette (§4.2)
- ✅ Lazily loaded tool implementations and the performance budget in CI (§5.5, §8)
- ✅ Two-input tools and the `diff` type; structured data on tool pages
- ✅ 19 more tools (§7, marked [2]): text compare, find and replace, slug, lorem ipsum, JWT, number base, YAML ⇄ JSON, table filter and sort, calculator, statistics, date difference, time zones, Unix timestamps, pressure, energy, time duration, colour converter, HMAC; MD5 in the hash generator
- Moved to Phase 3, with reasons: the `json`, `number`, `color` and `datetime` types (§5.2), XML ⇄ JSON and the passphrase generator (§7), Temporal (replaced by our own date code, §7.5)

**Phase 3: Breadth (done)**
- ✅ `json` and `bytes` value types; inputs that match each tool's type; the start-of-workflow and JSON-to-text conversions (§5.2)
- ✅ The page bundle carries only the catalogue; definitions load per category and pages on demand, with preloading before hydration (§5.5)
- ✅ 9 more tools (§7, marked [3]): JSON query, XML to JSON, JSON to XML, image info, image to Base64, Base64 to image, colour palette generator, passphrase generator, password hash generator (Argon2id and bcrypt in WebAssembly)
- ✅ Workflows as catalogue entries: 7 recipes with their own pages; saved workflows on the home page (§4.3)
- ✅ Bug fixed on the way: pages of tools that take a table passed text to them and failed; they now read CSV
- Decided against, with reasons: the `number`, `color` and `datetime` types (§5.2)
- Not done, see §10: branching workflows, translations

**Sister links (done)**
- ✅ Links to Unsent as data shared with Unsent's CI, checked both ways by `scripts/check-sister-links.mjs` (§1.1)
- ✅ Table to XML, and the CSV to XML and CSV to YAML recipes, matching Unsent's pages
- ✅ Table tools link to Unsent's Excel conversions; image info to its file type checker

**Family (done)**
- ✅ Handoffs with Unsent and Intact over a BroadcastChannel on the shared origin (§1.1): "Open in Unsent" on results Unsent takes further; files from Unsent read into text boxes
- ✅ Converter results named after their format (`csv-to-json.json`) for Download and handoffs
- ✅ Free and open source, like the rest of the family: no tiers, no accounts

**Phase 4: Formatters and validators (done)**
- ✅ XML formatter and YAML validator and formatter (§7.2, marked [4]); validators say "Valid" above the result (§4.1)
- ✅ CSV validator and JSON validator (§7.2, §7.3, marked [4]): problems listed with their line or path; the verdict says invalid, or valid with warnings
- ✅ JSON Schema validator (§7.2, marked [4]): drafts 4 to 2020-12, without `eval`; each error with its place in the JSON and in the schema
- ✅ SQL formatter (§7.2, marked [4]): 13 named dialects, each loaded when chosen; the result is checked to differ only in whitespace
- ✅ CSS formatter (§7.2, marked [4]): own tokenizer; only meaningless whitespace and the final `;` of a block change, checked token for token
- ✅ IBAN validator (§7.3, marked [4]): the SWIFT registry's 89 countries, MOD 97-10 check digits and 15 countries' national check digits, cross-checked against two independent implementations
- ✅ Validation steps in workflows (§4.3): the four validators act as checks that pass their input through or stop the workflow with their report

**Possible later work**
- Translations, once the questions in §10 are answered
- More recipes, chosen from what people search for
- Image tools that decode pixels (Canvas): resize one image, pick a colour from an image
- A shared core package with Unsent (§10)

## 10. Open questions
1. ~~**Name and brand.**~~ Decided: **Unsaid**, the sibling of Unsent ([BRAND.md](BRAND.md)). The mark, colours, favicon and app icons are drawn from `src/brand/brand.ts`. Internal identifiers (`everyday-tools/workflow`, `everyday-tools/library`, the IndexedDB database, the service-worker cache) keep the old name so that saved libraries, exported files and shared links keep working.
2. **Shared core with Unsent.** Extract the parameter schema, router, pre-render and service worker code into a shared package once both apps have stabilised? Until then, copy deliberately and keep the patterns aligned.
3. ~~**Custom domain.**~~ Decided: none. Unsaid is free and open source on GitHub Pages, at https://bowo-prasetyo.github.io/unsaid/ (the repository was renamed from `tools` to `unsaid`, so the address names the app; a small `tools` repository redirects the old address). GitHub Pages cannot send response headers, so the CSP is a `<meta>` tag and `frame-ancestors` is not set: a known limitation, low-risk because there are no accounts and nothing leaves the page. Unsaid, Unsent and [Intact](https://github.com/bowo-prasetyo/intact) share the origin `bowo-prasetyo.github.io`, so their storage names are prefixed (`everyday-tools` and `unsaid:draft:`, `file-studio`, `intact`), and clearing that site's data clears all three.
4. ~~**Temporal.**~~ Decided in Phase 2: our own date code instead (§7.5).
5. ~~**Workflow outputs as tools.**~~ Decided in Phase 3: built-in recipes are catalogue entries with their own pages; saved workflows stay personal (home page, library, command palette). Recipes pin their settings, which are sanitised against the tools' schemas like any workflow, so a renamed or removed setting falls back to its default and the recipe tests catch it.
6. **Branching workflows.** One output feeding two steps (for example, a table to both CSV and JSON). Not built in Phase 3: no recipe or saved workflow so far needs it, and a graph editor is much harder to make usable by keyboard and screen reader than a list. Revisit if people ask for it.
7. **Translations.** The tool logic keeps no UI copy, so translation is feasible, but every tool's About text records correctness decisions, and a poor translation would undo the "correct and explained" promise. Partly decided: the languages are those of the family, English, Indonesian and Japanese, chosen by the family's rules and written in its message format ([i18n-family.md](i18n-family.md), with the shared words in [i18n-glossary.md](i18n-glossary.md)). The translation layer is in place (`src/i18n/`, `src/locales/en.json`); the header, footer and page-not-found page use it, and the rest moves to it screen by screen. Translated pages are pre-rendered in a folder per language (`/id/json-formatter`) and indexed once a language is reviewed (§5.5). Still open: whether search keywords are translated too.
