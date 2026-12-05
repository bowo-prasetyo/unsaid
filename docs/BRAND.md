# Unsaid — Brand guide

## The name

**Unsaid** is the sibling of [Unsent](https://github.com/bowo-prasetyo/unsent). Unsent is for files: they are never sent. Unsaid is for what you type: text, JSON, numbers, colours, dates. Whatever you type here stays unsaid, because every tool runs on your device and the Content-Security-Policy blocks requests to other sites (SPEC §6).

The two names are a pair on purpose. The family promise, "it stays with you", is in both. What tells them apart is the input: **files** for Unsent and **what you type** for Unsaid (SPEC §1.1).

- **Tagline:** *Everyday tools for what you type.*
- **Hero line:** *Every quick task. Nothing said.*, which mirrors Unsent's *Every file task. Nothing sent.*
- Write it as **Unsaid**: one word, capital U. Not "UnSaid", "Un-said" or "UNSAID".
- On tool pages, the brand comes last: `JSON formatter: free and private · Unsaid`. The tool name is what people search for, so it comes first.
- When both apps are mentioned, name the input: "Unsaid for what you type, Unsent for files".

## What Unsaid is proud of

Privacy is shared with Unsent, so it should not carry the whole message. Lead with what is particular to Unsaid:

1. **Instant.** The result updates as you type.
2. **Exact.** Edge cases are handled and explained: 4.499 fails a 4.5 contrast ratio, `00123` keeps its zeros, a skipped hour in a time zone is named.
3. **Composable.** Tools chain into workflows that you can share as a link.
4. **Private.** Nothing you type leaves the page. Say it plainly, once per screen at most.

## Personality

Unsaid has the same voice as Unsent: a quiet, trustworthy workshop. Where Unsent is the workshop's big bench, Unsaid is the notebook beside it: quick, precise and always at hand.

- **Plain and exact.** Say what happens ("Nothing you type leaves this page"), not slogans ("military-grade privacy").
- **Precise without being pedantic.** When a tool makes a choice (rounding, encoding, a convention), it says which one, briefly.
- **Calm about privacy.** Privacy is the default, not a scare tactic. Don't run other sites down.
- **Never coy.** The name hints at silence. The copy doesn't: errors say exactly what is wrong and where.

## Spelling

British English, as in Unsent: colour, favourite, licence (the noun), metre, litre, centre, grey, catalogue, and -ise (capitalise, normalise). One family, one spelling.

Some things keep the American form on purpose:

- **Page addresses and search keywords.** Most people search for `color converter`, so the slugs stay `/color-converter` and `/color-palette-generator`, and the keywords list both spellings. Search inside the app finds either.
- **Code and CSS**: identifiers, the `color` category id, CSS properties.
- **Proper names and data**: the Mozilla Public License, third-party word lists, and what people type (the unit converters read `meter` as well as `metre`).

`src/core/spelling.test.ts` fails when American spelling appears in tool and workflow copy, the UI, the README or the docs.

## The mark

A speech bubble sealed with wax, on a plum ink tile. The words are written, but they stay with you. It is the sibling of Unsent's sealed envelope: the same tile, the same paper and the same seal, with a different object and a different ink.

| File | Use |
|---|---|
| `docs/brand/logo.svg` | The lockup (mark + wordmark) on light backgrounds |
| `docs/brand/logo-dark.svg` | The lockup on dark backgrounds |
| `docs/brand/mark.svg` | The mark alone, 48 px and up |
| `public/favicon.svg`, `favicon.ico` | Favicons: a bolder version for 16–32 px (larger bubble and seal, no ring) |
| `public/icon-192.png`, `icon-512.png` | App icons (web app manifest) |
| `public/icon-maskable-512.png`, `apple-touch-icon.png` | Full-bleed versions for Android adaptive icons and iOS, which crop the corners themselves |
| `public/og-image.png` | The site's social image (1200 × 630), for links to the app |
| `docs/brand/social-preview.png` | The GitHub repository's social preview (1280 × 640), for links to the repository |

Rules:
- Leave clear space around the mark of at least a quarter of its height. Don't use it smaller than 16 px.
- Don't recolour the tile or the seal, put words, dots or a cursor in the bubble, or add motion lines. The mark is about keeping quiet.
- Use the small version below 48 px and the standard one above.
- Next to Unsent, keep both marks the same size. The tile colour is what tells them apart: plum for Unsaid, indigo for Unsent.

## The repository's social preview

`docs/brand/social-preview.png` is what people see when a link to the GitHub repository is shared. Its readers are mostly developers, often seeing it only about 400 px wide, so it shows what Unsaid does rather than repeating the site's image:

- **Left, on paper: the promise.** The lockup, the hero line *Every quick task. Nothing said.* (the seal colour is its one accent), the tagline, and the four things Unsaid is proud of as chips: Instant, Exact, Composable, Private.
- **Right, on the plum ink: the proof.** A real workflow, JSON → table → CSV, with the real tool names between the steps, and `00123` highlighted in soft plum at every step because it keeps its zeros. It shows Composable and Exact without saying them twice.
- 1280 × 640, GitHub's recommended size. The type is large enough to read at 400 px wide, and nothing sits within 40 px of the left or right edge, because some sites crop to 1.91:1.

It is drawn by `scripts/make-brand-assets.ts` from `src/brand/brand.ts`, like every brand file, and a test checks its size and the contrast of its colours. GitHub has no API for it, so after it changes, upload it by hand: the repository's **Settings → General → Social preview → Edit → Upload an image…**.

## The wordmark

**unsaid**, lowercase, outlined from Inter Display SemiBold with slightly tightened spacing, so the logo looks the same everywhere without loading a font. This is the same treatment as Unsent's. In running text the name is still written **Unsaid**.

In the lockup, the wordmark's x-height is centred on the seal, and the gap between mark and wordmark is a quarter of the mark's height.

## Colour: "ink on paper", in plum

Unsaid shares Unsent's paper, night and seal. Only the ink is its own: **plum**, where Unsent's is indigo. Every text colour below meets WCAG AA (4.5:1) on the backgrounds it's used on, including `--surface-2` and `--accent-soft`, and form-control borders meet 3:1.

| Token | Light | Dark | Use |
|---|---|---|---|
| Background (`--bg`) | `#f7f5f0` paper | `#0f111a` night | Page |
| Surface (`--surface`) | `#ffffff` | `#171a26` | Panels, inputs |
| Surface 2 (`--surface-2`) | `#efede6` | `#1f2331` | Buttons, table headers, quiet panels |
| Text (`--text`) | `#1b1d26` | `#ecebe6` | Body text |
| Muted (`--muted`) | `#5c6070` | `#a2a6b8` | Secondary text |
| Plum ink (`--accent`) | `#802d7c` | `#e6a4e0` | Links, primary buttons, focus rings |
| Accent hover (`--accent-hover`) | `#662162` | `#f0bfea` | Primary buttons and links under the pointer |
| Text on accent (`--accent-text`) | `#ffffff` | `#290e28` | Text on primary buttons |
| Accent soft (`--accent-soft`) | `#f9e9f7` | `#341d32` | Selected and highlighted rows |
| Seal (`--seal`) | `#b93c19` | `#ff9270` | One accent per screen at most (e.g. "Nothing said."), large text only |
| Control border (`--border-strong`) | `#857f75` | `#6b7290` | Inputs, selects and buttons |

Fixed artwork colours (the mark's tile `#802d7c`, bubble `#fffdf8`, seal `#e0522b`, seal ring `#ffb59c`) are in `src/brand/brand.ts`. Danger, success and diff colours are in `src/ui/styles.css`. Seal is never an error colour.

### The family's colours

Each app's ink is what tells it apart, so the inks stay far apart in hue, measured in OKLCH (where equal steps of hue look equally different). Paper, night and the seal are shared by the siblings.

| App | Ink | OKLCH hue | Relation |
|---|---|---|---|
| Unsent | Indigo `#3542b5` | 272° | Sibling: files |
| Unsaid | Plum `#802d7c` | 330° | Sibling: what you type |
| [Intact](https://github.com/bowo-prasetyo/intact) | Intact Teal `#0e6467` | 199° | Cousin: the private .docx editor, with its own name and mark |
| (shared) | Seal `#e0522b` | 36° | The one warm accent on every sibling's mark |

Unsaid's ink was teal (`#0f6a5c`, 179°) until it turned out to sit 20° from Intact Teal: side by side, the two tiles looked the same. Plum is at least 58° from every colour above, and from the red the UI uses for errors (`#b42318`, 30°), so it is never mistaken for one. A new app in the family picks an ink at least 45° from all of these. `src/brand/brand.test.ts` checks both the distances and the contrast of every pairing in the table above.

## Type

The UI uses the system font. Headings are bold, and the hero has tight letter spacing (−0.03em). Body text is regular. Code and data use the system monospace font.

## Changing the brand

`src/brand/brand.ts` is the single source: name, tagline, colours, mark and wordmark. After changing it, run:

```bash
node scripts/make-brand-assets.ts
```

That redraws every file in the table above (it needs Node 22.18+ and the Playwright Chromium). A unit test fails if the committed SVGs no longer match the source, or if the theme and manifest stop using the brand colours. `scripts/outline-wordmark.py` regenerates the wordmark outline from Inter Display (it needs fontTools).

## In code

- Name and tagline: `BRAND_NAME` and `TAGLINE` in `src/brand/brand.ts` (re-exported as `APP_NAME` and `APP_TAGLINE` by `src/ui/meta.ts`). Use those; don't hard-code the name. The web app manifest (`public/manifest.webmanifest`) and `index.html` repeat the name, and the notices script (`scripts/make-third-party-notices.mjs`) uses it in its introduction.
- The header logo is `src/ui/Logo.tsx`, drawn inline so the wordmark follows the theme's text colour.
- User-facing file names use `unsaid` (`unsaid-library.json`).
- **Internal identifiers keep the `everyday-tools` prefix:** the workflow and library document formats (`everyday-tools/workflow`, `everyday-tools/library`), the IndexedDB database and the service-worker cache. Renaming them would break shared links, exported files and the libraries people have already saved.
