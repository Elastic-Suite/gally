# Feature: a surface per shop on the homepage hero and the category banner

## Status: implemented

## Ticket: #1379782

## Page/Component: front/example-app/src/styles.css (the catalog moods section)

## Why

`feature-catalog-mood.md` gave each sample shop its colours, type and shape, but left out the
hero surfaces of the `catalog-moods` mockup. The two big banners - the homepage hero
(`.home-hero`) and the category banner (`.category-hero`) - kept the same plain gradient card on
every shop, the largest surface on both pages.

The design is variant **b** of the mockup study `category-banner-surfaces`, chosen by the user on
2026-12-16 after trying c on the real app. It builds on two earlier variants of the same study:

-   **a:** the catalog-moods surfaces (stone, graph paper, ruled notebook), on both banners.
-   **b:** each surface blended with the shop's main colour: a gradient of the mood's own primary
    tints for the ground, pattern lines in a light mix of `--primary-600`.
-   **c:** b, with the stationery ruled lines faded out behind the text.

## The surfaces

Both banners get the same surface, per mood. A catalog with no mood keeps the current card.

| Mood       | Ground                                              | Pattern                                                                                                 | Edge                                          |
| ---------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `boutique` | gradient `--primary-100` to `--primary-50` to white | none                                                                                                    | no frame, 1px `--primary-900` line underneath |
| `workshop` | the same gradient, graphite tints                   | 24px grid, `--primary-600` at 9%                                                                        | no frame, 3px `--primary-900` line underneath |
| `paper`    | the same gradient, near-white warm tints            | ruled lines every 32px across the whole banner, `--primary-600` at 6%; a 2px `--accent-400` margin line | a `--primary-600` at 15% frame                |

The stationery ruled lines are drawn on the surface itself and run under the text, as on a
notebook page. They are faint enough to read through. Variant c faded them out behind the text
with a masked `::before` layer; the user preferred the whole page ruled.

## Behaviour (testable)

-   [x] Fashion: both banners are the warm gradient with a black line underneath and no frame.
-   [x] Hardware: both banners show the graphite grid with a thick graphite line underneath.
-   [x] Stationery: both banners are warm paper with the terracotta margin line, ruled across the
        whole width. The text stays readable over the lines.
-   [x] `com_fr`: both banners look as before. Seen on the homepage. Its category banner was not
        captured; every new rule is scoped to a mood, so it cannot reach it.
-   [ ] The photos, chips and buttons stay above the stationery lines and stay clickable.
        Seen above the lines on both banners. Clicking was not tested: the line layer is
        `z-index: -1` with `pointer-events: none`, so it should not catch clicks.

## SDK contract used

-   None. CSS only.

## Tracking (required)

-   None. Presentation only.

## UI constraints

-   Tokens only. The pattern colours are `color-mix()` of a mood token, never a raw colour.

## Decisions

-   Follows `../decisions/styling/2026-12-15-catalog-mood-through-css-tokens.md`.

## MUST NOT change

-   Everything in `feature-catalog-mood.md` `MUST NOT change`, the default look first.
-   The banner content: title, count, chips, fanned photos and their unfold animation
    (`feature-category-hero-banner.md`), hero copy and photos (`feature-homepage-blocks.md`).
