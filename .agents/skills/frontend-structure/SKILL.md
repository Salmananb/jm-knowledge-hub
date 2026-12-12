---
name: frontend-structure
description: Permanent layout and build rules for Jetro Knowledge Hub. Use this skill before adding or editing any HTML page, shared sidebar/navbar, page CSS/JS, build output, or unit test. It defines the src/ layout, the reusable component syntax, the dist/ deployment pipeline, and the regression checks that must pass before finishing a change.
---

# Jetro Knowledge Hub Frontend Structure

This repository uses a **source -> build -> dist** pipeline. Follow these rules
for every frontend change. They exist so pages do not drift back into root-level
HTML/JS and so the sidebar/navbar is maintained once.

## 1. Non-negotiable layout

```
src/pages/       HTML apps: index, jh, runner, runner-share, admin, whistle, whistle-app
src/components/  reusable HTML fragments (sidebar, env badge, app switcher)
src/css/         page-shell CSS: app.css, admin.css, jh.css, runner.css, runner-share.css, runner-map.css
src/js/          page-shell JS: app.js, admin.js, jh.js, runner.js, runner-share-page.js
assets/          reusable feature modules, fonts, images, vendor files
scripts/         build/render, local server, migrations
tests/unit/      fast unit tests for the build engine and layout
dist/            generated deployable site (gitignored, never edit)
```

Rules:

- **Never add HTML, page-shell CSS, or page-shell JS to the repository root.**
  Root `index.html`/`env-config.js` are stale build artifacts; delete them if
  they appear.
- Put app HTML in `src/pages/`.
- Put page-shell styles/scripts in `src/css/` and `src/js/`.
- Put reusable feature code (angkatan, whistle, bingo, leaders, agenda) in
  `assets/`.
- Put shared markup in `src/components/`.
- `dist/` is disposable. Change the source and rebuild; never hand-edit `dist/`.

## 2. Build pipeline

`python build.py` calls `scripts/site_build.py`, which:

1. reads `src/pages/<page>.html`,
2. expands `<!-- @inline ... -->`, `<!-- @component ... -->`, and
   `<!-- @include ... -->`,
3. replaces `{{tokens}}`,
4. writes the complete site to `dist/`.

`node scripts/local_server.mjs` builds first and serves `dist/`, not the repo
root. GitHub Pages uploads `dist/`.

Useful commands:

```powershell
python build.py --env local
python build.py --env production    # requires SUPABASE_URL + SUPABASE_ANON_KEY
node scripts/local_server.mjs
python -m unittest discover -s tests/unit -p "test_*.py" -v
node --test tests/unit/structure.test.mjs
```

## 3. Reusable sidebar

All main apps use `src/components/sidebar.html`. It renders the brand, nav shell,
optional side panel, and footer. Navigation items, side cards, and footer links
stay in the page that owns them through slots.

```html
<!-- @component components/sidebar.html
{
  "asideClass": "sidebar",
  "asideAttrs": " id=\"sidebar\"",
  "brandClass": "brand",
  "brandMedia": "<img src=\"assets/logo.png\" alt=\"Jetro\">",
  "brandName": "Jetro Hub",
  "brandSubtitle": "Pengenalan Angkatan",
  "brandCopyTag": "div",
  "brandCopyClass": "brand-copy",
  "brandExtra": "<span class=\"jh-mark\">JH</span>",
  "navClass": "nav",
  "navAttrs": " id=\"nav\" aria-label=\"Navigasi Jetro Hub\"",
  "footClass": "side-foot"
}
-->
  <template data-slot="nav">
    <button class="nav-item" type="button" data-nav="angkatan">Angkatan</button>
  </template>
  <template data-slot="extra">
    <div class="side-card">...</div>
  </template>
  <template data-slot="foot">
    <a class="switch-link" href="index.html?apps=1">Pilih aplikasi</a>
  </template>
<!-- @endcomponent -->
```

Key rules:

- Preserve every `id` and `data-*` attribute. Page scripts query them.
- Brand copy may need a real `div` (default) or `span` (Whistle) via
  `brandCopyTag`; subtitle may need `small` via `brandSubtitleTag`.
- The sidebar can be an anchor (`brandTag: "a"` + `brandAttrs`) or a div.
- Do not put page-specific nav items inside `components/sidebar.html`.
- Do not add a Sidebar to the public `whistle.html` (link-only page, no login).

## 4. Reusable topbar (navbar)

`src/components/topbar.html` owns the `<header>` element. Page-specific menu,
title/search, actions, and tab rows are direct slots so flex layout is not
changed by extra wrappers.

```html
<!-- @component components/topbar.html
{"class":"topbar","attrs":""}
-->
  <template data-slot="menu">
    <button class="menu-btn" id="menuBtn" aria-controls="sidebar">☰</button>
  </template>
  <template data-slot="main">
    <div class="topsearch">...</div>
  </template>
  <template data-slot="actions">
    <div class="top-actions">...</div>
  </template>
  <template data-slot="after">
    <nav class="section-tabs">...</nav>
  </template>
<!-- @endcomponent -->
```

- Index: menu + search + actions + read bar.
- Jetro Hub: main = `.topbar-main`, after = `.section-tabs`.
- Admin: main = page title block, actions = `.who`.
- Whistle inbox: menu + `.wa-top-title` + `.wa-top-right`.
- Public `whistle.html` keeps its own branded header; do not force the app
  topbar onto the public wall.

## 5. Small shared fragments

Use includes for repeated one-liners. Config is JSON and is merged over the
page/render context.

```html
<!-- @include components/env-badge.html {"class":"env","attrs":" id=\"jhEnvBadge\""} -->
<!-- @include components/app-switcher.html {"class":"icon-btn app-switch","label":"▦"} -->
```

Token syntax in component files:

- `{{name}}` — replaced, or empty when missing.
- `{{name|fallback}}` — default value.
- Template paths and slot content are trusted source HTML; do not pass user
  data through them.

## 6. Page shell conventions

- Keep the `<head>` CSP, favicon links, and app title in each page.
- Inline only when the page needs a single-file shell:
  `<!-- @inline src/css/app.css -->`, `<!-- @inline src/js/jh.js -->`.
- Otherwise link/copy shell files deliberately:
  - `admin.html` links `css/admin.css` and `js/admin.js`.
  - `jh.html` inlines `src/css/jh.css` and `src/js/jh.js`.
  - `whistle.html` and `whistle-app.html` use their existing `assets/*` modules.
- When adding a new page, add it to `PAGES` in `scripts/site_build.py`, to the
  GitHub Pages verification step, and to `tests/unit/structure.test.mjs`.

## 7. Tests are part of the definition of done

For any structure/component change, add or update **unit tests** before
finishing:

- Python: `tests/unit/test_site_build.py` for token rendering, slots, includes,
  page rendering, and build output.
- Node: `tests/unit/structure.test.mjs` for repository layout, required IDs,
  no leftover build markers, and deployable `dist/` contents.
- Run the existing feature checks too:
  `node tests/whistle-check.mjs`, `node tests/leaders-check.mjs`,
  `node tests/agenda-calendar-check.mjs`, `node tests/local-server-check.mjs`,
  `python tests/env-isolation-check.py`.

The GitHub Actions workflow (`.github/workflows/pages.yml`) must run unit tests
before the feature checks and before uploading `dist/`.

## 8. Common mistakes to avoid

- Adding `app.js` / `admin.js` / `jh.html` back to the root.
- Editing `dist/` instead of `src/`.
- Copy-pasting a sidebar or topbar into a page instead of using the component.
- Renaming an `id` used by auth/nav/agenda/bingo scripts.
- Leaving `@component`, `@include`, `@inline`, or `{{token}}` in built HTML.
- Forgetting to copy a newly linked shell file into `dist/`.
- Forgetting to add a new page to the build list and deployment checks.
- Changing sidebar markup without re-running the unit and feature checks.

## 9. Final verification

```powershell
python build.py --env local
python -m unittest discover -s tests/unit -p "test_*.py" -v
node --test tests/unit/structure.test.mjs
node tests/local-server-check.mjs
```

Then open the changed pages through the local server at
`http://127.0.0.1:4173/` and check desktop plus 390px mobile layouts.
