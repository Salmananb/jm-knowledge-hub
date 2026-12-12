---
name: responsive-qa
description: Mandatory responsive-design QA for any UI change. Use this skill whenever you create or edit a page, section, navbar, calendar, table, form, modal, dialog, dropdown, card, dashboard, or mobile layout—even if the user never says "responsive". Also use it when the user complains that something is ugly, cramped, overflowing, cut off, too small, or broken on mobile. It enforces real viewport checks, fixes common mobile failure patterns, and requires evidence before calling the work done.
---

# Responsive QA

A desktop screenshot is not proof that a UI works. Most "ugly on mobile" bugs are predictable: fixed widths, unstacked card headers, wrapped action buttons, long legal copy, tiny touch targets, empty dropdowns, modals taller than the viewport, and wide tables or calendars.

Use this skill before declaring any UI task complete.

## Non-negotiable checks

Test at least these widths. Use the browser tool available in the session (device emulation, an iframe harness, or the real browser).

| Width | Why |
| --- | --- |
| 360 × 800 | Small Android / budget phone |
| 390 × 844 | Common iPhone |
| 768 × 1024 | Tablet portrait |
| 1024 × 768 | Small laptop / tablet landscape |
| 1440 × 900 | Desktop |

For every width:

1. Take a screenshot of the whole relevant view, not only the top.
2. Check there is no horizontal scrolling:
   ```js
   document.documentElement.scrollWidth <= document.documentElement.clientWidth
   ```
3. Check no control is clipped, cut off, overlapped, or hidden behind a sticky bar.
4. Check action buttons do not wrap into 2–3 lines or leave a lone button on its own row.
5. Check dialogs fit the viewport and their content scrolls inside, not behind the screen.
6. Check long text has a deliberate treatment (wrap, clamp, hide, or a short mobile copy), not accidental clipping.
7. Check every interactive target is at least ~44 × 44 CSS px where practical.
8. Check empty states, loading states, error states, and a card with long names/locations—not only perfect short data.

If the page has a sticky header, also test that anchor jumps and the first section heading clear it.

## Workflow

### 1. Inspect before changing

- Find the existing breakpoints and design tokens. Reuse them.
- Identify the components that change shape: nav, toolbar, action group, calendar/table, card header, form rows, modal, fixed footer.
- Check whether data can be longer than the screenshot: event titles, locations, names, notes, labels.

### 2. Fix mobile first, then scale up

- Prefer one column on phones and two columns only when there is real room.
- Prefer `minmax(0, 1fr)` over `1fr` in grids. `1fr` can refuse to shrink and cause overflow.
- Use `width: 100%`, `max-width: 100%`, `min-width: 0`, and `overflow-wrap: anywhere` for long values.
- Use `clamp()` for type and spacing instead of many fixed sizes.
- Use `100svh` / `100dvh` with a fallback instead of `100vh` for full-height dialogs and sticky stages.
- Keep the primary action full-width on phones; put secondary actions in a 2-column grid.
- Stack card headers on phones when action buttons squeeze the title or metadata.
- Clamp long helper/legal copy to 2 lines or replace it with a short mobile sentence. Never let it clip mid-sentence.
- Keep tab bars horizontally scrollable and auto-scroll the active tab into view.
- Bake select options into the HTML when a dropdown must never render empty before JavaScript runs. Do not make critical controls depend on JS initialization for their contents.

### 3. Verify with the real browser

Use the available browser or screenshot tools. A useful pattern is to open the page in an iframe harness of a fixed width, or use device emulation, then evaluate:

```js
({
  vw: innerWidth,
  overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  scrollW: document.documentElement.scrollWidth,
  clientW: document.documentElement.clientWidth,
});
```

For a suspect component, measure it:

```js
const el = document.querySelector('.the-component');
({
  rect: el.getBoundingClientRect().toJSON(),
  scrollW: el.scrollWidth,
  clientW: el.clientWidth,
  whiteSpace: getComputedStyle(el).whiteSpace,
});
```

Screenshot the top, the middle, and the bottom of the feature. Mobile QA is not a single top-of-page screenshot.

If you use a temporary iframe harness, put it in a temp folder or delete it after testing. Never leave a `_mobile-preview.html`-style file in the app or tests folder without confirming it is not deployed, and never share that URL as if it were the app URL.

### 4. Fix, re-test, repeat

After every CSS change, reload with cache disabled and re-check both 360 and 390. A fix that works at 390 can still break at 360. Re-check the desktop width after mobile changes; do not trade one for the other.

### 5. Report evidence

State the widths you tested and what you verified. If something is intentionally hidden on mobile, say so. Do not claim "responsive" without a mobile screenshot or measured overflow check.

## Common failure patterns and fixes

- **Action buttons leave one button alone on a row** → use a 2-column grid; make the primary action span both columns.
- **Top bar overlaps the page title** → make the crumb `flex:1 1 auto; min-width:0; overflow:hidden`, truncate its bold label with `text-overflow:ellipsis`, and keep `.top-actions` at `flex:0 0 auto`.
- **Month/date toolbar wraps** → use a 5-column grid with compact widths and one row: prev, month, year, next, today.
- **Month name truncates or controls overflow their cell** → give the month select the flexible column; set `width:100%; min-width:0` on the year input and selects; shrink prev/next to 28px.
- **Card header squeezes content** → stack the header and move Edit/Delete below the title on phones.
- **Calendar cells are too narrow for labels** → show compact counts/dots in cells and put full details in the selected-date panel.
- **Long source/privacy text is cut** → hide the long desktop copy on mobile and show a one-line mobile version, or clamp deliberately with an ellipsis.
- **Modal is taller than the phone** → `max-height: 92svh`, inner scroll, sticky footer.
- **Two time/date selects are too narrow** → give each half of the row its own full-width column; stack labels above controls.
- **A dropdown shows only `--`** → populate its options in HTML, not only in JS; version the script to bust cache.
- **Table overflows** → wrap it in `overflow-x:auto`, or switch to stacked rows/cards on phones.

## Jetro Hub specifics

When touching Jetro Hub:

- Test `jh.html` on the Agenda tab and the Angkatan tab.
- Top bar: `.topbar-main`, `.crumb`, `.top-actions`, `.cohort-picker`, `.section-tabs`. The crumb must truncate, never sit under the action icons.
- Agenda components: `.agenda-head`, `.agenda-head-actions`, `.cal-toolbar`, `.cal-nav`, `.cal-legend`, `.cal-grid`, `.cal-cell`, `.cal-detail-head`, `.cal-item-head`, `.cal-event-where`, `.cal-rsvp-actions`, `.cal-avail-head`, `.agenda-dialog`, `.time24-pair`.
- Mobile calendar cells should show compact count markers, not truncated event titles.
- Event detail on phones: stack the card header, keep the date title and `+ Tambah` on one row, and use a 2-column `Waktu / Lokasi / Titik temu / Jam titik temu` block.
- Time fields are two native selects: hour `00–23`, minute `00–59`. Keep their options present in the HTML.
- Modal forms must scroll inside the dialog; do not let the keyboard or footer cover the submit button.
- Leaders section: test the group state and at least one profile at 390 and 360; verify the progress pill does not overlap facts.

## Definition of done

A UI change is not done until:

- [ ] 360 and 390 screenshots are checked.
- [ ] 768, 1024, and 1440 still look intentional.
- [ ] No horizontal overflow.
- [ ] No clipped text or hidden controls.
- [ ] Long/empty/error states are checked.
- [ ] Dialogs and dropdowns work with the mobile viewport.
- [ ] Touch targets are usable.
- [ ] The final report names the tested widths.
