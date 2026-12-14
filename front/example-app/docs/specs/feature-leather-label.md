# Feature: leather label

## Status: implemented

## Ticket: #1379782

## Page/Component

`src/sdk/fields.ts`, `src/sdk/productFields.ts`, `src/components/CornerLabel.tsx` (was
`EcoMark.tsx`), `src/components/ProductCard.tsx`, `src/views/ProductPage.tsx`, `src/styles.css`,
`docs/design-system.md`, `src/locales/{en,fr,de}/product.json`.
Data side, in the `gally-sample-data` repo: `01_fashion`, source field `fsh_is_leather`.

## Why

Demo step 2.4 on the fashion shop turns on a prepared boost. It used to push one brand,
LuxeLine, and a brand does not show on a product card: the presenter had to say the results
changed, the audience could not see it. The boost now pushes real leather, and every leather
product carries a "Cuir" / "Leather" label, so after the boost the first rows of a search are
visibly the labelled ones.

Leather sits in six material fields with about thirty codes (`cuir`, `cuir-verni`, `acier-cuir`,
...). The storefront does not read them. The catalogue sets one boolean, `fsh_is_leather`, and
the storefront reads only that, the same way the paper shop's eco mark reads `pap_is_eco`.

## Behaviour (testable)

-   A fashion product with `fsh_is_leather` true shows a label in the top right corner of its card
    picture: "Cuir" on `fashion_fr`, "Leather" on `fashion_en`, "Leder" on `fashion_de`.
-   The same label shows on its product page, in the same place on the picture.
-   Hovering the label shows the longer wording: "Cuir véritable", "Genuine leather", "Echtleder".
-   A product with `fsh_is_leather` false or absent shows no leather label.
-   The label is a text pill on a brown background, the same shape as the eco, sale and new pills.
-   The paper shop's eco mark looks and behaves as before.

## SDK contract used

-   `fsh_is_leather` is requested only for the `fashion` catalogue, through
    `CATALOG_EXTRA_FIELDS` in `src/sdk/fields.ts`. Other catalogues do not have the field and do
    not ask for it.
-   `productFields.ts` reads it with `=== true`: an unset boolean comes back as `[]` in the raw
    `_source`, and `[]` is truthy.

## Tracking (required)

None. The label is static and adds no interaction.

## UI constraints

-   One component draws both corner labels, `CornerLabel` with `kind: 'eco' | 'leather'`. The card
    and the product page both use it, so the two surfaces cannot disagree.
-   The corner label is not one of `getProductBadges()`'s entries: a card draws one badge in the
    left corner, and a leather product that is on sale or new would otherwise lose its label.
-   No shop sets both `pap_is_eco` and `fsh_is_leather`, so the two never share the corner.
-   Colour: a new palette token, `--brown-700: #6d4c41`, recorded in `docs/design-system.md`. As
    with the eco green, the colour carries the meaning, so the indigo and coral of the other badges
    do not fit.

## Decisions

-   **What counts as leather** is decided in the data, not here: real leather in any material
    field, suede and nubuck included, as are leather-strap watches and leather-trimmed canvas;
    not vegan leather, not PVC. 82 products of 433 in each fashion locale.
-   **A text pill, not an icon**, like every other badge in the app.

## MUST NOT change

-   The eco mark on the paper shop: same text, same tooltip, same green, same corner.
-   `getProductBadges()` and the one-badge-per-card rule in the left corner.
-   The `pap_is_eco` and `pap_is_exclusive` reads in `productFields.ts`.
-   Catalogues other than `fashion` request no new field.

## Notes / not done

-   Demo step 2.4 in `api/packages/gally-sample-data/guides/{fr,en}/demo-fashion.md` describes the
    label and gives its before and after counts.
