# Feature: Real recommendations from Gally's Recommender

## Status: implemented

## Page/Component: src/sdk/recommendations.ts (new), src/hooks/useRecommendations.ts (new), src/views/ProductPage.tsx, src/locales/{en,fr,de}/product.json, src/views/CartPage.tsx, src/views/Homepage.tsx, src/locales/{en,fr,de}/{cart,category,demo,scenarios}.json, src/styles.css, DEMO.md

## Problem

An audit found that no product block in the storefront used Gally's recommendation feature:

| Block                             | Was                                                                                   | Now                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Homepage "Trending Now"           | Browse of the root category, first 8. No popularity data exists                       | Same listing, renamed "Our selection"                                  |
| Homepage second row               | First 8 of the first top-level category (variable called `newArrivals`, no date sort) | Unchanged listing, variable `categoryRow`, honest comment              |
| PDP "You May Also Like"           | The same root-category browse, current SKU removed. Ignored the product               | Related products for this SKU, then cross-sell                         |
| Cart "Complete your look"         | A `'*'` search, 4 items. Ignored the cart                                             | Cross-sell for the SKUs in the cart, titled "Goes well with your cart" |
| Cart "Accessory Pack -20%"        | 3 fake SKUs with fixed prices                                                         | Deleted                                                                |
| Cart "Frequently bought together" | 3 fake SKUs                                                                           | Deleted                                                                |

The demo and story texts also claimed that tracking events and orders feed "frequently bought together",
"frequently viewed together" and personalized recommendations. Gally's recommender reads no tracking data
(`api/packages/gally-sample-data/src/DataFixtures/01_fashion/premium/recommenders.yaml:6-7`).

## The API

Premium GraphQL query:

```graphql
productRecommendations(recommendationType: String!, localizedCatalog: String!, productSkus: [String!]!, productCount: Int)
```

-   It returns a flat list of `Product`, the same type as search, so `productFields(catalogCode)` works as
    the selection and `ProductCard` renders the results unchanged.
-   Seed SKUs are never returned.
-   Types: `cross-sell`, `upsell`, `related_product`. Since 2026-12-07 the papershop rules are category and
    price rules, not SKU-to-SKU lists, with a low-priority fallback for related products and upsell.
-   `fetchProductRecommendations` calls it through the SDK's `RecommenderManager.getProductRecommendations`
    (added 2026-10-09, see "Follow-up" below). It first used a raw `fetch`, like vector search does.
-   The caller must add `price { price }` and `stock { status }` itself. The SDK appends them to every
    search, but not to recommendations, so `productFields()` leaves them out. Without them every recommended
    card showed 0,00 €.

## Behaviour (testable)

-   [x] The PDP asks for `related_product` seeded with its SKU, then `cross-sell` if that is empty, up to 6
        products. The block is hidden when both are empty.
-   [x] The cart asks for `cross-sell` seeded with the parent SKU of every line (`CartItem.sku`, not
        `childSku`), up to 8 products. The block is hidden when empty.
-   [x] The accessory pack and the "frequently bought together" block are gone, with their constants, state,
        summary row, locale keys (`bundle.*`, `fbt.*`, `summary.frequentlyBoughtTogether`) and CSS
        (`.cart-bundle*`, `.fbt-*`). The cart total is the item subtotal plus shipping.
-   [x] The demo and story texts no longer say that tracking or orders feed recommendations. The closing
        timeline says recommendations come from cross-sell, upsell and related-product rules.
-   [x] Any API error returns `[]`, which hides the block rather than breaking the page.

## Follow-up 2026-10-09: the SDK makes the call

The SDK (`front/gally-admin/packages/sdk`) now ports the PHP SDK's recommender functions (branch `2.3.x`):
`RecommenderManager.getProductRecommendations(type, localizedCatalog, skus, count?, fields)`. It selects
`sku` plus the given fields and nothing else, as the PHP SDK does, so this app still adds price and stock.

-   [x] `src/sdk/recommendations.ts` calls `getRecommenderManager().getProductRecommendations` instead of `fetch`.
-   [ ] The PDP and cart blocks show the same products, with prices, as before the switch.
-   [ ] An API error still returns `[]` and hides the block.

## Follow-up 2026-12-08: upsell strip on the PDP

Upsell rules existed in the fixtures but no page asked for them, so the type could not be demoed.

-   [ ] The PDP asks for `upsell` seeded with its SKU, up to 6 products, in a second strip titled
        `page.upsell`, titled per catalog through an i18next context (`page.upsell_<catalog>`, falling
        back to `page.upsell`): papershop "Nos plus belles pièces", toolbox "Pour les bricoleurs les plus
        exigeants", fashion
        "Pièces d'exception", any other catalog "Notre sélection premium" (en and de in the locale
        files). Was "Pour monter en gamme", then "Pour se faire plaisir", then "Le top du top"
        (2026-12-08/09): one title did not fit a bookshop, a DIY shop and a fashion shop, below the related strip.
        The strip is hidden when the call returns nothing.
-   [ ] It reuses `ProductSlider` inside a `.recommendations` section: no new CSS, no new component.
-   [x] papershop_fr (measured over the GraphQL API, 2026-12-08): Orgueil et Préjugés (`PAP-LIV-CLA-001`) shows pricier classics first, then luxury items
        from the fallback rule; Stylo plume Encrier (`PAP-PAP-PLU-001`) shows pricier fountain pens first.
-   [x] A product priced 1000 EUR or more with no specific upsell rule shows no upsell strip (two fallback tiers: under 500 EUR, then 500 to 999 EUR).
-   [x] Papershop, from 2026-12-08: the upsell fallbacks stay inside the product's universe (Écriture & papier, Livres, Mobilier), each in two price tiers; a book page no longer offers furniture. The priciest products of each universe show no upsell strip (Écriture & papier 40 EUR and up, Livres 30 EUR and up, Mobilier 1000 EUR and up). Rules in `02_papershop/premium/recommenders.yaml`.

The Recommender returns rule results in index order, not by price: the strip is "pricier items of the
same shelf", not "the next step up". Sorting needs a Recommender change.

-   [ ] Each sample shop titles its three strips in its own voice (2026-12-09), with the generic
        title for any other catalog. Product page related, upsell, cart (fr): papershop "Sur la même
        étagère", "Nos plus belles pièces", "À glisser dans votre sac"; toolbox "Dans le même
        rayon", "Pour les bricoleurs les plus exigeants", "N'oubliez pas"; fashion "Dans le même esprit", "Pièces
        d'exception", "Pour compléter la tenue". `t(key, { context: selectedCatalog?.code })` in
        `ProductPage.tsx` and `CartPage.tsx`; the keys are `<key>_<catalog>` in product.json and
        cart.json.

## MUST NOT change

-   Recommended cards add to the cart through `ProductCard`/`QuickAdd`, so add-to-cart tracking is unchanged.
-   The free-shipping bar and threshold are unchanged.
-   The homepage rows are still plain listings. They are not presented as recommendations.
-   The first PDP strip keeps its request (`related_product`, then `cross-sell`), its title and its position.
-   The cart still asks for `cross-sell` only.
