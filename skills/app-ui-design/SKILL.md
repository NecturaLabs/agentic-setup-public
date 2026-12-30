---
name: app-ui-design
description: Builds or redesigns the interface of a working web app or tool site (admin panel, dashboard, internal tool, a suite of tools, settings or sign-in page) to current conventions, and verifies it in the running app. Two worked directions to start from - a quiet console at the craft level of Linear, Vercel's dashboard and Tailscale (neutral palette, one accent, quiet sidebar, inset panel, shaded section rows) or a meaning-carrying accent over one glass frame (Geist, translucent lines, tools that fit one screen, list or detail on a phone) - plus honest loading, empty and failed states and real-pixel contrast checks. Works beside impeccable, web-design-guidelines and modern-web-guidance where they are installed. Not for a marketing or landing page on its own, a game's in-engine UI, native iOS or macOS screens (apple-design), or a design system document alone.
---

# App UI design

An app screen is a tool. The owner judges it against the products they already use, and anything
that reads as a costume or a template fails. Convention is the commitment. The craft is in the
spacing, the type, the contrast and the states, never in a theme.

Three other skills help, each where it is installed; without one, do its part from this skill and
the project's own docs. impeccable (https://github.com/pbakaus/impeccable) runs its loop (context, craft floor,
detect, DESIGN.md), this skill decides the direction, so no direction roll is needed, and supplies
the recipe, modern-web-guidance supplies current platform patterns for the HTML, CSS and
client-side JavaScript, and web-design-guidelines audits the result. For an app on an Apple platform, or a
native mobile or desktop app, add apple-design for the platform's guidelines; a website can borrow
its principles too. Record the direction in PRODUCT.md as a brand commitment, such as
"conventional, at the craft level of Linear, Vercel and Tailscale" or "one accent that means the
scope on screen, over one glass frame".

## Choose a direction

The user's own direction comes first: a design system, a brand or a stated taste. These two are for a product that has
none. Both share everything under "For every app" below. Pick one per product and keep it.

Both are neutral bases, not a look of their own: Inter with indigo, and Geist on near-black glass, are familiar defaults of generated
apps. Before building, add at least one choice that only this product could have, such as the accent, artwork, type or density
taken from its own material, and write down why. "Make it distinctive" or "avoid the AI look" is not such a choice: it swaps one
default for the next.

- **A: quiet console** (the recipe below). An internal tool, admin panel or dashboard used at a
  desk: dense tables, a sidebar of pages, Inter, one accent that marks what can be pressed.
  On its own, A is only a floor and can look flat: neutral greys, an accent that means only "clickable",
  a narrow type ramp, small images and no motion. Keep A's structure and
  states, then give the product its character from its own material: its artwork at real sizes
  (backdrops where they carry meaning), colour that means something on screen (a category, a
  quality, live state), a real type scale (display, title, figure sizes, an optical-size cut),
  depth that shows structure, and motion that explains change. Before building, audit with the
  `frontend-visual-reviewer` agent and measure what makes the product flat.
- **B: a meaning-carrying accent over one glass frame** (`references/meaning-accent-glass.md`). A
  public product or a suite of tools, used on phones as much as desktops, with a
  scope that gives a screen its identity (a team, a category, a class) and, ideally, art of its
  own. It differs from A on purpose: Geist instead of Inter; the accent means the scope on screen
  and changes with it, rather than marking what is interactive; a top header instead of a sidebar;
  one translucent frame over a background instead of an opaque inset panel; each tool fits the
  window with its columns scrolling inside, instead of document scroll; pill actions and recessed
  choice tracks.

## What the reference products do

Gathered 2026-11-15. Re-check a source before relying on a detail that may have moved.

- **Linear** (design refresh posts): "don't compete for attention you haven't earned"; the
  navigation recedes (the sidebar is dimmed, its icons smaller, inactive text muted); "structure
  should be felt not seen" (fewer separators, softer border contrast); greys slightly warm or
  neutral, not blue; Inter; dense content, quiet chrome.
- **Vercel Geist** (vercel.com/geist): a 10-step scale per colour, each step with one job (100-300
  fills: default, hover, pressed; 400-600 borders: default, hover, pressed; 700-800 strong fills;
  900 secondary text; 1000 primary text). Type roles: labels 12-16 px single-line, copy 13-16 px
  multi-line, 14 px the most common; tabular figures for numbers that line up; mono only for code,
  paths and identifiers.
- **NN/g, data tables**: the first column is the row's human name; columns ordered by importance,
  related ones adjacent; light rules and hover so the eye keeps its row; a sticky header on long
  tables; one or two inline actions at most, more go to row selection with batch actions;
  editing in a side panel, not a modal.
- **Tailscale console**: one dense machines table with search and filters above it; status as a
  word with a dot; actions in a row's overflow menu.

## The recipe (Direction A)

Adapt the values; keep the structure.

### Tokens

- OKLCH custom properties on `:root`, redefined under `prefers-color-scheme: dark`, exposed to
  Tailwind 4 through `@theme inline`.
- Neutrals: `frame` (behind everything, about L 0.967), `panel` (white), `subtle` (section rows,
  L 0.982), `hover`, `border` (L 0.925), `border-strong` (L 0.87), `text` (L 0.22), `text-2`
  (L 0.46), `text-3` (L 0.52). Chroma 0.002-0.008, one hue. Dark: frame L 0.16, panel L 0.19,
  border L 0.27, text L 0.95, text-2 L 0.74.
- One accent, about `oklch(0.53 0.18 <hue>)`, used for the primary button, links, focus ring, caret and selection. Take the hue from
  the product's brand or subject, not from a rival's. Indigo (hue 270) is the default of generated apps: only with a reason.
- State hues `ok`, `warn`, `danger`, each always on its word, as text or a badge with a 10% tint
  of itself and a 25% inset ring.
- Check every text pair with `scripts/contrast.py` (WCAG 4.5:1 for text, 3:1 for the focus ring)
  and put the measured ratios in DESIGN.md; never quote a ratio you did not compute.

### Type

- Inter Variable, self-hosted (`@fontsource-variable/inter`, `wght.css`), `cv11` and `ss01`.
  Leave the root font size to the browser and set body text to 14 px / 20 px.
- Page title 15 px semibold in the title bar; section title 14 px medium; meta 13 px (column
  headers, labels, second lines); badges 12 px medium.
- `tabular-nums` only on times, versions, addresses and figures. On a whole table it widens
  hyphens in words too.

### Layout

- Desktop (from 1024 px): a 232 px sidebar on the frame (wordmark, the built pages, status and sign
  out at its foot); the content panel inset 8 px from the window's top, right and bottom, 8 px
  radius, 1 px border, document scroll.
- Phone: a 48 px top bar with a menu button (44 px target, `aria-expanded`) that opens the page list
  in place; the page edge to edge on the panel colour.
- A page is a 52 px title bar (h1 left, page facts or actions right), then sections. A section is a
  36 px shaded heading row (title, a quiet count, a link right), then its content edge to edge,
  with gutters of 16 px on a phone and 24 px on a desktop, and table cells aligned to them.
- Tables from 768 px wide, rows 40 px with a 1 px rule and a hover fill. The widest text column
  takes the spare width (`w-full` on its header) and the short columns stay on one line;
  otherwise the slack spreads everywhere, or a long column crushes the others mid-word. Below 768
  px, each row is a two-line item.
- A key-value strip (dl in a grid: 5 columns on a desktop, 2 on a phone, long values spanning both)
  for an object's facts, never a row of KPI cards.

### States

- Loading: grey placeholder bars shaped like the rows, `role="status"`, pulse only under
  `motion-safe`.
- Empty: one centred sentence saying why there are no rows.
- Failed: an alert icon, what failed, the server's reason, and "Try again". Sections fed by the
  same request show the retry once; the others say only that they wait for it.
- Navigation lists only the pages that exist. No "coming in milestone N" pages or boxes.

### Actions and live data

- An action that cannot be undone confirms in a native modal `dialog` (`showModal()`: focus trap
  and Escape for free): panel, 1 px border, 8 px radius, a hairline shadow over a 40% black
  backdrop; the title names the action and its target, the body says what happens, Cancel then
  the action at the right. The action button is a danger fill under white text: give it its own
  token (`danger-solid`), because the dark theme's `danger` is a light red that fails white text.
- A live list (server-sent events or polling) says how fresh it is as one badge in the title bar:
  "Live" (ok), degraded words in warn, "not answering since 21:04" in danger. Count the outage
  from the first failure: an `EventSource` fires `error` on every retry, so a timer restarted on
  each one never fires.
- Rows keyed by a stable id and sorted by something that never changes (start time), so an update
  never reorders the list or moves the reader. Progress between updates is the last offset plus
  the time since that snapshot arrived, by the page's own clock (`performance.now()`), never by
  comparing the two machines' clocks.
- Filters of a list live in the URL (a shared link and a reload keep them), text ones debounced,
  with a "clear the filters" link in the empty state they cause.
- A table cell that holds a long value (an IPv6 address) puts its qualifier on a second meta line
  instead of beside it, or the fill column is crushed; units stay with their number (`\u00a0`).

### Menus, images and charts

- Context menus: right-click on a row opens a `role="menu"` at the pointer, and a quiet "More
  actions" button (`…`) at the row's end opens the same one: phones have no right-click and the
  keyboard needs a way in. Arrows, Home, End, Escape back to the opener; outside click, scroll and
  resize close it; with text selected, leave the browser's menu alone. A menu never holds the only
  way to an action. When an item rebuilds the list (a filter), the opener disappears with it: move
  focus to the new results, not to `body`.
- Images from a backend that needs a secret (an API's token) go through the app's own
  endpoint: an allow-list of the backend's image paths checked before any request, a clamped
  size, raster types only (an SVG would carry script onto the app's origin), a byte cap, and a
  private cache header. Rows reserve the image's frame (2:3 for covers) so a missing or failed
  one leaves a quiet placeholder instead of moving the text.
- A chart of one series needs no legend; one accent hue, columns at most 24 px with a 4 px top
  radius and 2 px gaps, hairline grid on clean steps, sparse ticks (about five, so they fit at
  390 px; put the year in the tick once a range spans years). Make it a `listbox` with
  `aria-activedescendant`: one tab stop, arrows walk the columns and each is announced, and a
  "Show as a table" under it. Bucket by the viewer's time zone in the browser (from UTC hours)
  when the server has no zone data, and test the fold under a daylight-saving zone.
- An activity calendar (days of a year) is a week-per-column grid of small cells (11 px, 3 px
  gaps) in one hue at five even lightness steps, none to most, lighter for more on dark; shade
  by the day's share of the busiest day. Give it a "Fewer … More" legend, a readout line under it
  for the day pointed at (no floating tooltip to position), one `role="img"` summary for screen
  readers and a "Show as a table" of the days with activity. Build the days by local calendar
  arithmetic (pad the first week to its weekday) and test it across a daylight-saving change. At
  phone width let it scroll sideways inside its own container, opened at today; the page never
  scrolls sideways.
- Sortable tables: the column headings are buttons, `aria-sort` on the active `th` with an arrow;
  headings hide at phone width, so a "Sort by" select in the page header does the same there.
  Keep the order in the URL, and default it to what the list is most often read for.
- A per-entity page (a member, a device) reuses the global analytics as one component with an
  entity scope: leave out the figures that only mean something globally, and keep every link
  into a filtered list scoped to the entity.

## For every app

These hold in either direction.

- Controls at least 24 x 24 px under a mouse and 40 px on a coarse pointer (`@media (pointer:
  coarse)`), by padding that grows without moving its neighbours, measured by a browser test over
  every page.
- Every page works from 320 px to 1920 px wide; only a table, strip or list scrolls sideways, inside
  its own box. On a phone, a list-and-detail page shows one at a time, with "Back to ..." returning
  to the list where it was left and focus on the row that was pressed.
- Where people use the app on a phone, design that view for what they do or glance at there, not as
  a squeezed copy of the desktop page. Write a per-page spec first: keep, reduce or desktop-only,
  each with its reason, agreed with the user before anything is hidden. Dense parts (wide tables, full filter sets, bulk actions, editing forms,
  admin settings, deep analytics) are hidden with `display: none` below the breakpoint, so nothing
  in them takes focus, and leave one quiet line saying they are on a wider screen; a whole page
  that is desktop-only leaves the phone's page list. The first phone screen reaches the page's
  main task: compact the page header, fold filters behind one "Filters" control with removable
  chips, and give a short landscape phone (`max-height: 500px`) tighter gaps and a compact bottom
  bar. Primary actions under a finger are 44 px.
- Skeletons only where the wait is real and the shape is known, fading in after 150 ms so a short
  wait shows nothing, breathing a bounded number of times; a lazily loaded page holds the height it
  last settled at, so a reload never moves it.
- Sentence case everywhere; tabular figures only where numbers line up in columns; no page subtitle
  that restates the title; nothing under 12 px except a tag.
- One name for one thing on every page, with the users' own words kept as a short glossary in
  DESIGN.md. A page that names something another page has links to it, at an address that exists;
  a name two things share stays plain text.
- A chosen row is tinted with no edge bar, and a word that marks a row ("Fastest", "Next") is
  plain accent text rather than a pill (status words keep their badges); one filled button per
  task at a time.
- Optional, for a tool people find hard to learn: a tour behind a "?" beside the title, at most five core steps in the page's own labels
  then "Show every part", steps for hidden parts skipped, walked by a browser test at desktop and
  phone widths.
- Contrast measured on real pixels wherever text sits on a translucent layer or an image: hide the
  text, screenshot the element, take the worst ratio against every pixel behind it, both themes.
- Theme applied before the first paint by a small external script reading the app's own storage
  key, so a strict CSP with no inline script still avoids a flash.

## Refuse

- A theme taken from an object or another product (boards, terminals, cockpits, the product's own
  brand's look), and condensed uppercase labels, flap tiles or coloured header bars as costume.
- Rows of equal KPI cards, cards inside the panel, icon-in-a-coloured-square tiles.
- Placeholder sections for unbuilt features.
- Mono outside paths, code and identifiers; a second accent, or a second meaning for the one
  accent; a grey outside the scale.
- Habits that appear whatever the subject: small capitals above headings, "A · B · C" lines, an arrow after every link, a pulsing
  dot that shows no live state, a coloured bar on one side of a card, one coloured or italic word in a heading, numbers on things without
  an order, and cream with a serif and terracotta. They came with the models of 2026; the next ones will have others.
- Invented figures, ratings, logos and quotes, a control that does nothing, and a claim ("accessible", "responsive") nobody checked.
- Colour washes or gradients behind a page, gradient text, chunky raised buttons, anything that
  loops forever.

## Verify in the running app

Launch the real app with realistic data (a local fake of its backend is fine) and look at it in
one batched round: widths 1440, 800, 390 and 320 (and a phone on its side for Direction B), light
and dark, the loaded, empty, failed and keyboard-focused states, and
`document.documentElement.scrollWidth` equal to the width (no sideways scroll). For a live page, also stop the backend and watch the freshness word change,
then start it again. Fix what one round shows, then look again. Then run the project's linters and
the impeccable detector when present, record the system in DESIGN.md, and send the owner the
screenshots.

## Keep what a project teaches

When a project's UI work teaches something reusable (a pattern the owner approved or rejected, a
measured trap), record it in that project's DESIGN.md, and propose it upstream as a change to this
skill with the project specifics left out.
