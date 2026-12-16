# Feature: soft themed surfaces on cards, filters and the product page

## Status: implemented

## Ticket: #1379782

## Page/Component: front/example-app/src/styles.css (catalog moods section), front/example-app/src/views/ProductPage.tsx (type pill)

## Why

On the fashion and stationery shops, the product cards, the filter panel and the product page
block stayed pure white. On stationery's cream page they read as white boxes, the largest
contrast on the page. The aim is a light themed background, nothing fancy, with no big contrasts.

Hardware keeps white: its page is mostly white already, so the boxes do not stand out there.

The design is variant **b** of the mockup study `themed-surfaces`, chosen by the user on
2026-12-16: halfway between the shop's lightest tint and white. Variant a (the full
`--primary-50` tint) made the stationery panels the same cream as the page.

## How it works

-   Two tokens, set only by the `boutique` and `paper` moods:
    -   `--surface-soft`: `color-mix(in srgb, var(--primary-50) 50%, var(--white))`.
    -   `--surface-soft-border`: `var(--primary-100)`.
-   `.product-card` (its lower part; the image area keeps its own background), `.facets-sidebar`
    and `.product-detail` take those two as background and border colour, on those two moods only.
-   The product type pill ("Simple" / "Configurable") moved from an inline style to the class
    `.product-detail-type`, same values. On those two moods its background goes one step darker,
    to `--primary-100`: on the soft block, `--primary-50` would make it vanish.

## Behaviour (testable)

-   [x] Fashion and stationery: product cards, the filter panel and the product block are a soft
        tint, with a `--primary-100` border. Reviewed on stationery. Fashion was captured on the
        real app but only its mockup shots were reviewed.
-   [x] Hardware and `com_fr`: all three stay white, as before. Seen on the hardware product page
        and the `com_fr` product page.
-   [x] The type pill stays visible on the soft product block.
-   [x] The type pill looks as before on hardware and `com_fr`.

## SDK contract used

-   None. CSS, and one inline style moved to a class.

## Tracking (required)

-   None. Presentation only.

## UI constraints

-   Tokens only. The soft tint is a `color-mix()` of two tokens.

## Decisions

-   Follows `../decisions/styling/2026-12-15-catalog-mood-through-css-tokens.md`.

## MUST NOT change

-   Everything in `feature-catalog-mood.md` `MUST NOT change`, the default look first.
-   Hardware keeps white cards, filters and product block.
-   The product photos keep their own background: only the card's lower part is tinted.
