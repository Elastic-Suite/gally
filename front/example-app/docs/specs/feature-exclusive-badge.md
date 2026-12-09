# Feature: "Exclusivité" badge for shop-only products

<!-- Write paths from the repo root (front/example-app/src/...). Markdown links stay relative to this file. -->

## Status: implemented

## Page/Component: front/example-app/src/sdk/productFields.ts, front/example-app/src/sdk/fields.ts, front/example-app/src/styles.css

The papershop demo used to boost the brand "Reliure du Nord" in step 2.4. Nobody in the audience
knows that brand, so the boost did not explain itself. The dataset now has a boolean
`llv_is_exclusive` (labelled Exclusivité, Exclusive, Exklusiv) on 12 products, and the prepared
boost "Papershop - exclusives first, on every search" pushes them. The storefront marks those
products with a badge, so the audience sees why they moved up.

## Behaviour (testable)

-   [x] A product with `llv_is_exclusive === true` shows an "Exclusivité" pill (en "Exclusive", de
        "Exklusiv") in the usual badge slot, top-left, on the card and on the product page.
-   [x] The pill is black (`--gray-900`), so it reads apart from sale and new (coral), material
        (indigo) and eco (green).
-   [x] Products without the field (every other catalog, the books) show no pill.
-   [x] The 12 exclusive products in papershop are none of new, on sale or eco, so the pill never
        loses the single card slot and never shares a picture with the eco mark.

Checked after the reload: on `papershop_fr`, searching `carnet` shows 4 "Exclusivité" pills; the
product page of `LLV-PAP-CRO-008` shows "Exclusive" in `papershop_en` and "Exklusiv" in
`papershop_de`; the `fashion_fr` home shows none. The 12 products were checked against `new`, `sale`
and `llv_is_eco` when the data was written. `tsc`, eslint and prettier pass.

## SDK contract used

-   `llv_is_exclusive` is added to `CATALOG_EXTRA_FIELDS.papershop` in `src/sdk/fields.ts`, next to
    `llv_is_eco`. Asking for it on another catalog fails the whole query
    (`Cannot query field ... on type "Product"`), which is why it is per catalog.

## Tracking (required)

-   None changed.

## UI constraints

-   A variant of `.product-card-badge`, like `--sale`, `--material` and `--eco`. No new pill.

## Decisions

-   **Last in `getProductBadges()`, not first.** "Sale outranks new outranks material" is a
    `MUST NOT change` of [feature-product-picture-badges.md](feature-product-picture-badges.md).
    The pill still always shows because the data keeps exclusives free of sale and new. If a
    future exclusive product is also on sale, the sale pill wins the card slot; the product page
    shows both.
-   **Not a corner mark like eco.** Eco needs the corner because 23 of its 104 products are also on
    sale or new. Exclusives have no such overlap, so the normal slot is enough.

## MUST NOT change

-   `isExclusive` keeps `=== true`: an unset boolean is `[]` in the raw `_source`, which is truthy.
-   `llv_is_exclusive` stays in `CATALOG_EXTRA_FIELDS.papershop`, not in the shared field list.
-   The exclusive products in `api/packages/gally-sample-data/src/DataFixtures/02_papershop/elasticsearch/product_documents.json`
    stay free of `new`, `sale` and `llv_is_eco`. Breaking that hides the pill on some cards.
-   Everything in [feature-product-picture-badges.md](feature-product-picture-badges.md) and
    [feature-eco-badge.md](feature-eco-badge.md) `MUST NOT change`, including `.slice(0, 1)`.
