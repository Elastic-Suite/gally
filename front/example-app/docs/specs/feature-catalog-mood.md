# Feature: a mood per catalog

## Status: implemented

## Ticket: #1379782

## Page/Component: front/example-app/app/[locale]/layout.tsx, front/example-app/src/sdk/catalogMoods.ts, front/example-app/src/styles.css

## Why

Three sample shops ship now - `fashion`, `toolbox` and `papershop` - and all three looked the
same: indigo surfaces, coral buttons, Geist titles. A clothes shop, a hardware shop and a
stationery shop should not feel like one site with three catalogs. Each now gets its own
colours, title font, corner shape and a few surfaces, and any other catalog keeps the look the
app had before.

The design is variant C of the `catalog-moods` mockup study (palette, type and shape, surfaces),
**without** its hero surfaces (graph paper, ruled notebook, stone panel) and its top stripe
(black line, hazard stripe), at the user's request on 2026-12-15.

> **Superseded in part** by `feature-catalog-mood-hero-surfaces.md`: the hero surfaces came back
> on 2026-12-16, blended with each shop's main colour, on the homepage hero and the category
> banner. The top stripe is still left out.

## How it works

The mechanism is in `../decisions/styling/2026-12-15-catalog-mood-through-css-tokens.md`. In short:

1. `src/sdk/catalogMoods.ts` maps a catalog code to a mood name. A catalog with no entry gets
   no mood and keeps the default look.
2. `app/[locale]/layout.tsx` wraps the page in `<div class="mood-root" data-mood="...">`.
   The wrapper is `display: contents`, so it adds no box and changes no layout.
3. `src/styles.css` redefines the two colour scales, `--accent-fill`, `--font-display` and the
   radii under `:root:has([data-mood='...'])`. Applying at the root means `body` and anything
   portalled into it take the mood too. A few rules per mood add type and surface changes.
4. The mood's title font is loaded with one `<link>` from the same layout, only on that shop.

The two colour scales were renamed for this: `--indigo-*` became `--primary-*` and `--coral-*`
became `--accent-*`. A mood that turns them green or orange would otherwise make the names lie.

## The moods

Colours are the mockup's. One change from it: white text never sits on the mockup's accent,
which reaches only 3.41 to 4.15:1. The six rules that put white text on the accent read
`--accent-fill`, which each mood sets to its darker `--accent-600`. Contrast measured with the
WCAG formula.

| Mood       | Catalog     | Primary 900 / 600 | Accent 500 | Fill (white text on it)     | Title font       |
| ---------- | ----------- | ----------------- | ---------- | --------------------------- | ---------------- |
| (default)  | any other   | #1e1b4b / #3949ab | #ff6b6b    | #ff6b6b, 2.78:1 (as before) | Geist            |
| `boutique` | `fashion`   | #141414 / #3a3a3a | #c4766c    | #a65a51, 5.00:1             | Playfair Display |
| `workshop` | `toolbox`   | #1b1f24 / #3f4a55 | #e35d0b    | #c24e08, 4.79:1             | Barlow Condensed |
| `paper`    | `papershop` | #1f3326 / #3f6b4e | #c0623e    | #9f4c2d, 5.92:1             | Fraunces         |

-   `boutique`: ink black and dusty rose. Square corners, uppercase spaced menu and buttons, a
    white header, a light 3rem hero title, ink badges.
-   `workshop`: graphite and safety orange. Small radii, uppercase condensed titles and buttons,
    a pale header, an orange rule under the hero title.
-   `paper`: forest ink and terracotta. Soft corners, a near-white warm page and header (`--primary-50` #fdfbf7, lightened from the first cream #faf6ee), a short terracotta
    rule under the hero title.

A second change from the mockup: its fashion rule turned every badge ink. Here the eco and
leather badges keep their colour, because their colour is their meaning.

## Behaviour (testable)

-   [x] `/example/fashion_fr` renders with `data-mood="boutique"` in the server HTML, before hydration.
-   [x] `/example/toolbox_en` renders `workshop`, `/example/papershop_fr` renders `paper`.
-   [x] `/example/com_fr` renders with no `data-mood` and looks as before.
-   [ ] Switching catalog in the header changes the mood with no flash of the previous one.
        Not checked by clicking the switcher. It follows from the switch being a navigation to a
        server-rendered page, which the three items above do check.
-   [x] The search overlay follows the mood: the mood applies at the root, so the overlay
        portalled into `body` inherits it.
-   [x] The header wordmark "Gally example" keeps its brand colours and Geist in every mood.
-   [x] The title font loads only on the shop that uses it.

## SDK contract used

-   None new. The mood is looked up from `resolved.catalog.code`, already resolved server-side.

## Tracking (required)

-   None. The mood is presentation only.

## UI constraints

-   Mood colours are tokens declared in `../design-system.md` first, per its rules.
-   No colour in TSX: components keep reading `var(--primary-*)` / `var(--accent-*)`.

## Decisions

-   `../decisions/styling/2026-12-15-catalog-mood-through-css-tokens.md`

## MUST NOT change

-   The default look for any catalog not in `CATALOG_MOODS`: same colours, same font.
-   The brand wordmark colours (`--brand-ink`, `--brand-accent`), whatever the mood.
-   The eco and leather badge colours (`--green-800`, `--brown-700`): their colour is their meaning.
-   No client-side theme state: the mood comes from the URL through the server layout.
-   Every mood sets `--accent-fill` itself. Inherited from `:root`, it stays the default coral.
-   The eco and leather badges keep their colour in every mood.
-   The wrapper stays `display: contents`. A real box there breaks the sticky header and the
    fixed overlays.
