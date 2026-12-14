# Feature: third level of categories in the top menu

<!-- Write paths from the repo root (front/example-app/src/...). Markdown links stay relative to this file. -->

## Status: implemented

## Page/Component: front/example-app/src/components/CategoryNav.tsx, front/example-app/src/styles.css

The papershop catalog has three levels under its sections (Écriture & papier > Écriture > Stylos plume).
The menu showed only the first two, so Stylos plume or Bureaux assis-debout could not be reached
from it. Three layouts were mocked (mega menu, cascade, mega menu with a selections column); the
cascade was chosen because it stays closest to the current dropdown.

## Behaviour (testable)

-   [x] Hovering a top item opens the same dropdown as before, listing its children with counts.
-   [x] A child that has children of its own shows a chevron on the right of its row. Its count
        sits right after its label, not pushed to the middle of the row.
-   [x] Hovering that row opens a second panel to its right, flush with the first one (borders
        overlap by 1px, no gap), listing the grandchildren with counts.
-   [x] Only one second panel is open at a time. The first one opens at once. Once one is open,
        hovering another row switches after 150ms, and the old panel closes in the same frame
        the new one opens. A pointer heading diagonally for the open panel crosses other rows;
        if it reaches the panel within 150ms, the switch is cancelled.
-   [ ] Keyboard: focusing a row that has children opens its second panel at once (`onFocus`).
-   [ ] The first panel ends with a "Tout voir : <section> (count)" link to the top item's page,
        in all three locales (`common.json` `nav.seeAll`).
-   [x] The trail (`in-trail` / `active`) lights up at every depth: viewing Stylos plume
        highlights Écriture & papier, Écriture and Stylos plume.
-   [ ] At 768px and below, neither panel shows (unchanged: a tap opens the category page).
-   [ ] Catalogs with only two levels (toolbox, fashion, legacy) render exactly as before, plus
        the "Tout voir" row.

Checked on papershop_fr at 1440px with the mockup capture script (`tsc --noEmit` clean, no
container errors). The switch was measured with a Playwright probe:

-   one panel at 20ms and at 100ms after moving to another row, the new one at 200ms, never two;
-   a diagonal move from the first row to its panel kept that panel open.

The "Tout voir" row was seen in French only. Not checked: keyboard focus, the other locales and catalogs, and mobile. Mobile should hold, because the nested
panel also has the `.category-nav-submenu` class that the 768px block hides, but nobody has
looked at it.

## SDK contract used

-   None new. The tree already comes whole from `useCatalog().categories` (`src/sdk/catalogs.ts`).

## Tracking (required)

-   None. Navigation links are plain `LocaleLink`s; the category page tracks its own page view.

## UI constraints

-   Tokens only: the second panel reuses the first panel's border, shadow, radius and link rules.

## Known limits

-   The second panel always opens to the right. At 1440px every section fits; in a narrow desktop
    window, a panel opened from a right-side item could go past the screen edge. Not handled.
-   Only three levels are rendered. A fourth level in some future catalog would not show.

## MUST NOT change

-   `.category-nav`, `.category-nav-list` and `.category-nav-item` keep `overflow` unset on both
    axes ([feature-category-nav-root.md](feature-category-nav-root.md)): any clip hides both panels.
-   The first panel hangs off its own item (`top: 100%`) at `z-index: 120`, above the search bar.
-   The top-level open state stays on the `<li>` (`onMouseEnter`/`onMouseLeave`), so moving from
    the item into either panel never closes it: both panels are DOM descendants of the item.
-   The second panel must stay flush with the first. A gap between them closes it mid-move.
-   Which row is open is React state in `Submenu`, not CSS `:hover`. A first version used
    `:hover` with a 200ms CSS close delay. The old panel then stayed visible under the new one
    while the pointer moved down the list.
-   Mobile keeps no flyouts.
