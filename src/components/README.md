# Shared HTML components

Components in this folder are expanded by `build.py` while it writes `dist/`.
They are plain HTML with `{{token}}` placeholders, so they work without any
runtime framework.

## Use a component with slots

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
  <template data-slot="preNav">
    <div class="nav-label">Workspace</div>
  </template>
  <template data-slot="nav">
    <button class="nav-item" type="button">...</button>
  </template>
  <template data-slot="extra">
    <div class="side-card">...</div>
  </template>
  <template data-slot="foot">
    <a class="switch-link" href="index.html?apps=1">Pilih aplikasi</a>
  </template>
<!-- @endcomponent -->
```

`sidebar.html` renders the brand, navigation shell, optional panel, and footer
for every app. Navigation buttons, side cards, and footer links stay in the
page that owns them, which keeps roles/active states app-specific.

## Use the shared topbar

`topbar.html` owns the header element and keeps the page-specific menu, title,
actions, and tab row as direct slots (no extra wrapper changes the flex layout).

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

## Include a small fragment

```html
<!-- @include components/env-badge.html {"class":"env-badge","attrs":" id=\"envBadge\""} -->
<!-- @include components/app-switcher.html {"class":"icon-btn","attrs":" id=\"appsBtn\"","label":"▦"} -->
```

## Inline source CSS/JS

```html
<!-- @inline src/css/app.css -->
<!-- @inline src/js/app.js -->
```

Inlining keeps the single-file Knowledge Hub shell and the Jetro Hub auth
bootstrap working exactly as before while the source stays in `src/`.
