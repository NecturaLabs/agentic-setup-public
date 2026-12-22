# Direction B: a meaning-carrying accent over one glass frame

Suits a suite of tools used on desktop and phone. Take it when the product
has a scope that gives a screen its identity (a team, a category, a workspace, a tier, a character
class), people arrive from phones as often as desktops, and "modern, sleek and alive" is the brief.
For a dense internal console, Direction A in `SKILL.md` fits better. Adapt the values and keep the
structure.

## Contents

- Colour: one accent that means one thing
- Type: Geist and its steps
- Layout: one frame, one screen
- Phone views
- Components
- Waiting, motion and tours
- Art behind the frame
- Verify
- Refuse

## Colour: one accent that means one thing

- **The accent means the scope on screen, and nothing else.** One at a time, set by a data
  attribute on the scope's root (`[data-tone="..."]`), with its own value per theme. A page with no
  scope takes the product's brand colour. Register it so a change of scope eases instead of jumping:
  `@property --accent { syntax: "<color>"; inherits: true; initial-value: <brand>; }`.
- **The control that picks the scope is the key to the colours**: each option's name wears its own
  accent, so what a colour means is plain without a legend. Nothing else shows more than one.
- **Derive the rest from the accent with `color-mix(in oklab, ...)`**: `selected` (accent at 16%
  over transparent, 10% in light), `selected-line` (50%), `selected-text` (the accent with 30% white
  mixed in on dark, 20% black on light), the accent button's shadow and an icon ring. Declare these
  on `:root` and on every selector that sets the accent (`:root, [data-tone]`): a custom property
  built from `var(--accent)` resolves where it is declared, so a child scope that only changes
  `--accent` keeps the root's mixes.
- **Translucent neutrals**, so they read on any surface, art included. Dark: ground `#09090b`,
  surface `#0f1013`, glass `rgb(15 16 19 / 0.86)`, line `rgb(255 255 255 / 0.08)`, line-strong
  `0.16`, tint `0.08`, tint-soft `0.04`; text `#f4f4f5`, lead (secondary body) `#d4d4d8`, muted
  `#96989f`, off (disabled) `#55575f`. Light: ground `#fafafa`, surface `#fff`, glass
  `rgb(255 255 255 / 0.92)`, lines and tints `rgb(9 9 11 / 0.09, 0.18, 0.07, 0.04)`, text `#09090b`,
  lead `#3f3f46`, muted `#5e6068`.
- Dark by default with an equal light theme, both under `[data-theme]` on the root, applied before
  the first paint by a small external script (no inline script, so a strict CSP holds) that reads
  the same storage key the app writes. Hover is a flat neutral tint. Two state colours only, danger
  and done, each on its word; a notice is neutral.
- Every accent value clears 4.5:1 as text on the surface and under its own button text
  (`on-accent`) in both themes, enforced by a unit test that parses the token file. Translucent
  tokens have no fixed ratio: measure them on real pixels (see Verify).

## Type: Geist and its steps

- One family, Geist Variable, self-hosted (`@fontsource-variable/geist`), body 14 px / 1.45.
- Steps: 56 px home title (44 on short screens and phones, 36 under 400 px), 32 px page title
  (24 on short laptop screens), 24 px detail title, 16 px section title, 15 px reading text, 14 px
  body, 13 px controls, navigation and the rows of every list and table, 12 px column headings,
  field labels, notes and tooltips, 11 px for a tag alone. Nothing smaller.
- Large titles at -0.035 to -0.04 em, section titles at -0.015 em, titles `text-wrap: balance` so
  none ends on a lone word.
- Text fields and selects 16 px on a touch screen, or the phone zooms into them on focus.
- A page's title stands alone: no subtitle that restates it or the obvious next step.

## Layout: one frame, one screen

- One centred column (about 1200 px), a 24 px side margin, 16 px up to 640 px. A sticky 56 px
  header that blurs what passes beneath it. Its menus are solid, not glass: the header's own
  `backdrop-filter` cannot reach what sits under its children, so a see-through panel shows the
  page's text through it.
- **Each tool is one glass frame divided by lines**, never a scatter of cards: 12 px radius, a 1 px
  `line-strong` border, a lit top edge on dark (`inset 0 1px 0 rgb(255 255 255 / 0.07)`) and one
  long soft shadow. Put the blur on a `::before` layer (`inset: 0; z-index: -1; border-radius:
  inherit`), because `backdrop-filter` on the frame makes it the containing block of every
  `position: fixed` tooltip inside it.
- Inside the frame a part is set apart by a line, never by a tinted or outlined box.
- **A tool fits one screen on desktop and never stretches to fill it.** From a width where it can,
  the frame is sized to the window (`svh`) and each column scrolls inside it while the page stays
  still; narrower windows stack instead. Each tool takes the width it needs (a settings page about
  720 px, a search page about 820 px), centred.
- The page never scrolls sideways at any width from 320 px: only a table, a strip or a list scrolls,
  inside its own box.
- Header navigation measured on the page, not by breakpoints: links that no longer fit move into a
  "More" menu from the end, least used first, so a long user name never wraps the row. Menus open on
  a press, never on hover, and the current page marks its link or the menu that holds it.

## Phone views

- Up to 720 px, and on a phone on its side (up to 960 px wide and 500 px tall), a page made of a
  list and what is chosen from it shows one at a time. The list fills the page and scrolls with it,
  with nothing marked until a row is chosen. Choosing opens the item at the top under a quiet
  "Back to ..." line, without the controls that only shape the list. Back, and the phone's own back,
  return to the list where it was left, with focus on the row that was pressed. The choice lives in
  the address or the history, so a reload keeps it.
- A row of choices that does not fit is one control naming the current choice that opens the
  platform's own list (a native `select` drawn like the search field, with its own chevron).
- A long list shows 50 rows with "Show 50 more" and how many are left.
- A short window (under 500 px tall) lets the header scroll away; no box holds a height above the
  window's.

## Components

- **A chosen row is tinted (`selected`) with no edge bar.** A label such as "Fastest", "Next" or
  "3 left" is plain accent text, never a pill; a quote is plain indented text.
- **Choices**: a short set of options for one setting is a recessed track (`tint-soft`) with the
  chosen one raised (a `thumb` fill and a hairline shadow), made of real radios or checkboxes so the
  arrow keys work. Only the set that picks the scope wears the accent; every other set is neutral.
- **Tabs** as wide as their names, the chosen one in the accent's tint. **Pills** for the page's
  actions and toggles, 12 px radius for frames and tooltips, 8 px for controls, 6 px inside
  controls, 4 px for icons.
- **One filled button per task at a time**; the rest outlined or quiet. A button that could not act
  is not shown, and the row keeps its height as buttons come and go.
- A worked-out number gets a hint: with a mouse its label wears a dotted underline and opens it on
  hover or press; on touch a 40 px "?" beside it does; Tab reaches it, Enter opens it, Escape closes
  it, so tabbing across a page opens nothing.
- What the last change moved shows beside its number in the accent, or the old value struck through
  beside the new.
- A finished item stays in its place, quieter and struck through, so the list never moves under the
  pointer. Its checkbox is real: a 16 px box drawn inside a 40 px touch target.
- Secondary row controls fade in on the row under the pointer or with focus inside it, and always
  show on touch, so rows read as rows.
- A notice is one bordered neutral line in the lead colour at 13 px; colour stays for meaning and
  failure.
- Offer an expensive action (a simulation, a long export) only where the quick answer cannot settle
  the question, and say why on the button's line; otherwise say the quick answer is the answer and
  keep a quiet way to run it anyway.
- Answer the page's question in one line over its list ("Most for you: X. The usual start: Y.").

## Waiting, motion and tours

- **Skeletons only where the wait is real and the shape is known**: a neutral tint shaped like what
  is coming (a picture, a pill, rows), named for screen readers ("Loading"). They fade in after
  150 ms (`animation: in 200ms ease-out 150ms backwards`), so a wait too short to notice shows
  nothing, and breathe a bounded number of times, never forever.
- A lazily loaded page shows its real title at once over a frame held at the height that address
  last settled at in this window size (kept on the device), so a reload never moves it. Start
  fetching a route's code when its link is pointed at or focused.
- Someone returning sees their remembered name and picture at once while the server confirms them;
  a stranger sees "Sign in" at once, with no placeholder.
- Motion: rows settle in staggered (about 420 ms on `cubic-bezier(0.16, 1, 0.3, 1)`, 22 ms per
  row), the accent eases between scopes, bars ease to their length, the theme switch spreads from
  the control that changed it (View Transitions). Nothing loops forever; all of it stops under
  `prefers-reduced-motion`.
- **A tour for every tool**: a "?" button beside each tool's title (a round "?" on phones, named
  "Tour" for screen readers) rings one part of the page at a time with a small card and Skip, Back,
  Next. At most five core steps, then "Show every part: N more steps". A step says what to do or
  what a number means, in the page's own labels; no welcome, no tips. A step whose part is not shown
  is passed over and not counted. The home page's tour runs once, and the seen list stays on the
  device. A browser test walks every tour at desktop and phone widths, so every claim stays true.
- The home page says how the product is used in a few numbered steps beside its title, in the
  order people do it.

## Art behind the frame

- Where the product has art of its own, it fills the window behind the frame and stays put as the
  page scrolls, dimmed behind a scrim on working pages and at full strength on the home page. The
  art may change with the scope, crossfading, and pages that share it leave it untouched.
- Text that sits on art has its own tokens, light in both themes (`art-text`, `art-glass`), and a
  denser glass under small text on the brightest part of the picture.

## Verify

- **Contrast on real pixels**: a browser test sets an element's text colour to transparent and
  drops its shadow, screenshots the element, and takes the worst ratio between the text colour and
  every pixel behind it, for every title, sentence, frame and footer over each background, in both
  themes. `scripts/contrast.py` covers only opaque pairs.
- A browser test measures every control on every page: at least 24 x 24 px under a mouse and 40 px
  on a coarse pointer, reached by padding that grows without moving its neighbours.
- Count each page's controls and blocks of text in the window on first load at 1440 x 900, for a
  first visit and a returning one, and keep the numbers in a plan, so "simpler" is measured.

## Refuse

- A second meaning for the accent, per-item colours, colour washes or gradients behind a page,
  gradient text, a colour that fades across a row on hover.
- Floating cards inside a tool, content stretched to fill a wide window, chunky raised buttons.
- Charts where a sentence or a table answers.
- A grey, still page: if it looks dead, it is wrong. A page that looks like a sketch is wrong too.
- Copying a source product's or the content's own interface: its art is welcome, its UI is not.
