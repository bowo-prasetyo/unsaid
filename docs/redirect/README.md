# tools → unsaid

These files are the whole of the `bowo-prasetyo/tools` repository, which keeps the old address working after this repository was renamed from `tools` to `unsaid`. They are kept here so the redirect is versioned with the app; this folder is not part of the app's build.

[Unsaid](https://github.com/bowo-prasetyo/unsaid) moved from https://bowo-prasetyo.github.io/tools/ to https://bowo-prasetyo.github.io/unsaid/ when its repository was renamed. This repository only keeps the old address working:

- `index.html` and `404.html` send every old address to the same page at the new one (GitHub Pages serves `404.html` for any path it doesn't have), keeping the query and `#fragment`.
- `sw.js` replaces the old app's service worker, so browsers that installed Unsaid for offline use stop showing the old copy: it clears the old app's caches (only those holding pages under `/tools/`, since the app at `/unsaid/` uses the same cache names), moves open tabs to the new address and unregisters itself.

Published with GitHub Pages: Settings → Pages → Deploy from a branch → `main`, `/ (root)`.
