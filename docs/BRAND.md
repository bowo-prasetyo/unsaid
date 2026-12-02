# Unsaid — Brand guide

## The name

**Unsaid** is the sibling of [Unsent](https://github.com/bowo-prasetyo/files). Unsent is for files: they are never sent. Unsaid is for what you type: text, JSON, numbers, colours, dates. Whatever you type here stays unsaid, because every tool runs on your device and the Content-Security-Policy blocks requests to other sites (SPEC §6).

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

## The mark and visual identity

Not designed yet (SPEC §10.1). Until then, the header keeps the four-tile placeholder and the existing teal theme in `src/ui/styles.css`. Guidance for the design:

- It should be clearly a sibling of Unsent's mark (a sealed envelope on an ink tile): a tile of the same shape and size, and the same "ink on paper" world.
- One idea is closed speech marks, or a speech bubble with a seal-orange dot where the words would be: something written, kept to yourself. As with Unsent, the mark should be still: no motion lines and no arrows.
- Give it its own tile colour, so that the two apps can be told apart side by side in a tab bar or on a home screen.
- When it is designed, follow Unsent's set-up: one source file for the name, tagline, colours and mark, a script that draws every asset, and a test that fails when they drift.

## In code

- Name and tagline: `APP_NAME` and `APP_TAGLINE` in `src/ui/meta.ts`. Use those; don't hard-code the name. The web app manifest (`public/manifest.webmanifest`) and `index.html` repeat the name, and the notices script (`scripts/make-third-party-notices.mjs`) uses it in its introduction.
- User-facing file names use `unsaid` (`unsaid-library.json`).
- **Internal identifiers keep the `everyday-tools` prefix:** the workflow and library document formats (`everyday-tools/workflow`, `everyday-tools/library`), the IndexedDB database and the service-worker cache. Renaming them would break shared links, exported files and the libraries people have already saved.
