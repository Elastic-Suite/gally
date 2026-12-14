# Feature: product strip under a blog article, from the recommender

<!-- Write paths from the repo root (front/example-app/src/...). Markdown links stay relative to this file. -->

## Status: implemented

## Ticket: #1379782

## Page/Component: front/example-app/src/views/BlogPostPage.tsx

Every `cms_page` document in the sample data carries `related_skus`, the products the article
talks about. The storefront did not read it. The article page now sends those SKUs to the
recommender as **cross-sell** and shows the result under the article, the same strip the product
page and the cart use. The strip is driven by the merchant's cross-sell rules in the back office.

Why cross-sell only, measured on 6 `papershop_fr` articles on 2026-12-08:

| Type       | Result                                                                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| related    | the same 6 new arrivals for every article (only 2 categories have a related rule; the fallback answers)                                             |
| upsell     | standing desks for nearly every article (the 500 EUR+ fallback answers)                                                                             |
| cross-sell | follows the article: notebooks give rollers, desks give office chairs; articles whose products have no rule get the eco-friendly notebooks fallback |

Two strips, one above the other: "Dans cet article" shows the cited products themselves, in the
article's order, so the reader sees what the article talks about; "Pour aller avec cet article"
shows their cross-sell.

## Behaviour (testable)

-   [x] An article with `related_skus` shows a "Dans cet article" strip (en "In this article", de
        "In diesem Artikel") with those products, in the article's order, above the cross-sell
        strip. SKUs missing from the catalogue are left out.
-   [x] An article with `related_skus` shows a "Pour aller avec cet article" strip (en "Goes well
        with this article", de "Passend zu diesem Artikel") between the tags and the back link.
-   [x] The strip lists up to 6 cross-sell products for those SKUs, as the API returns them.
-   [ ] No strip when the article has no `related_skus`, or when the recommender returns nothing.
-   [x] Measured cases: "Seyès, ligné, pointillé" shows rollers; "Chêne, hêtre ou noyer" shows office
        chairs; "Entretenir un stylo plume" shows eco-friendly notebooks.

Seen in the browser: `papershop_fr` articles 2 (rollers), 6 (office chairs) and 3 (eco
notebooks); `papershop_en` article 2 (rollerballs, English title); `toolbox_fr` article 1
(batteries, charger, bits). Both strips seen on `papershop_fr` 6 and 1, `papershop_de` 2 ("In diesem Artikel", "Passend zu
diesem Artikel") and `toolbox_fr` 1, the cited products in the article's order. Not seen: an
article without `related_skus` (every
sample article has some). `typescript:ci` and `eslint:ci` pass; prettier passes on the changed
files.

## SDK contract used

-   `related_skus` is added to `CMS_FIELDS` (`src/sdk/fields.ts`). For `cms_page`, a raw `_source`
    name missing from that list is dropped from the result in silence (docs/sdk-reference.md).
-   `useRecommendations(['cross-sell'], post.relatedSkus, 6, { keepOrder: true })`, the hook the
    product page and the cart use. The recommender reads the seed SKUs in order, and the first one
    decides the result. Measured on "Chêne, hêtre ou noyer": in the article's order (two desks,
    then a bookcase) it returns office chairs; sorted (bookcase first) it returns the eco notebooks
    fallback. The hook sorts by default, so the blog passes `keepOrder`.

-   The cited products come from `useProductsBySkus` (`src/hooks/useProductsBySkus.ts`): a
    `product_catalog` browse of the root category with `filters: [{ sku: { in: skus } }]`, then put
    back in the article's order. Not a `'*'` search: it is searched as a word and returns 0 (measured,
    as docs/sdk-reference.md warns). Not `useSearch`, which always fetches: an empty filter would
    return the whole catalogue.

## Tracking (required)

-   Unchanged: the article page view is tracked as before; product cards in the strip link to the
    product page, which tracks its own view.

## UI constraints

-   Reuses `ProductSlider` inside `.recommendations`, like the product page. No new style.

## MUST NOT change

-   The blog keeps `keepOrder: true`. The cart and the product page keep the sorted default: the
    cart demo (step 2.12) was measured with it.
-   `related_skus` stays in the shared `CMS_FIELDS`, so the server-rendered article and the
    hydrated one ask for the same fields.
-   The strip asks for cross-sell only. Related and upsell were measured and fit no article with
    today's rules; revisit when "same attribute as" or behavioral recommenders exist.
