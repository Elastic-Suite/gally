# SDK & API Reference (authoritative — do NOT contradict)

These facts were found the hard way. Never "simplify" them away.

## Gally API

-   **Base URL:** `https://gally.localhost/api`
-   **REST endpoints:** `/api/catalogs`, `/api/localized_catalogs`, `/api/categories`, `/api/category_configurations`
-   **GraphQL endpoint:** `/api/graphql` (no auth required for public queries)
-   **Search:** `products(localizedCatalog, requestType, currentPage, pageSize, search, currentCategoryId, sort, filter)`
-   **Category tree:** `getCategoryTree(catalogId, localizedCatalogId) { categories }` — nested `{ id, name, level, path, isVirtual, count, children }`
-   **⚠️ Gotcha:** the tree's `count` counts only products **assigned** to the category (one terms aggregation on `category.id`). A virtual category picks its products by a rule at search time, so its `count` is always 0. Never show it as the size of a virtual category's listing: the hero uses the listing's own total, and the nav flyout and subcategory chips show no count (`CategoryPage.tsx`, `CategoryNav.tsx`). The category facet is not affected. See `bugfix-virtual-category-count.md` (removed; see `git show 2745ce7c:front/example-app/specs/bugfix-virtual-category-count.md`).
-   **Tracking:** `createTrackingEvent` mutation via `TrackingEventManager`
-   **RequestType enum:** `product_catalog` (requires `currentCategoryId`), `product_search` (works without category), `product_autocomplete`
-   **⚠️ Gotcha:** `product_catalog` requests **fail** if `currentCategoryId` is not provided. Through the SDK, an empty search string does not help: `SearchManager.search()` sends `product_catalog` whenever the query is empty, so it fails the same way. (The raw API accepts `product_search` with `search: ""`; the SDK never sends it.)
-   **⚠️ Gotcha:** Never search `'*'` to get "all products". It is searched as a word and returns **0**, with or without filters (measured on `papershop_fr`, 2026-12-08). To list products with no real query, browse the root category (`product_catalog` with `currentCategoryId`), and add `filters` to narrow it, e.g. `[{ sku: { in: skus } }]`. See `Homepage.tsx`, `SearchPage.tsx` (no query browses the root) and `useProductsBySkus.ts`. With neither a query nor a category, `useSearch` sends nothing and returns an empty list.

### The catalogs the demo data defines

The sample data has four fixture sets, in `api/packages/gally-sample-data/src/DataFixtures/`. Each
set defines its own catalogs. The `[locale]` URL segment is the **localized** code, which is what
every SDK call wants. A parent catalog code is never a valid segment.

| Fixture set    | Catalog                            | Localized catalogs                                     | Locales             | Currency          |
| -------------- | ---------------------------------- | ------------------------------------------------------ | ------------------- | ----------------- |
| `00_toolbox`   | `toolbox` - Toolbox Bricolage      | `toolbox_fr`, `toolbox_en`, `toolbox_de`               | fr_FR, en_US, de_DE | EUR               |
| `01_fashion`   | `fashion` - Fiora Fashion          | `fashion_fr`, `fashion_en`, `fashion_de`               | fr_FR, en_US, de_DE | EUR               |
| `02_papershop` | `papershop` - Le livre & le lièvre | `papershop_fr`, `papershop_en`, `papershop_de`         | fr_FR, en_US, de_DE | EUR               |
| `default`      | `com`, `fr`, `uk`                  | `com_fr`, `com_en`, `fr_fr`, `fr_en`, `en_fr`, `en_en` | fr_FR, en_US        | EUR, GBP for `uk` |

An instance only has the sets that were loaded into it. On 2026-11-13 the local instance had only
`papershop_fr`, `papershop_en` and `papershop_de`, and `/example` redirected to `papershop_fr`.

In the `default` set, **the `uk` catalog's localized codes start with `en_`, not `uk_`**. So `en_en`
and `en_fr` are the _British_ catalog, not an "English" one. Each set's catalogs are in its own
`catalogs.yaml` and `localized_catalogs.yaml`.

The app ships German UI strings (`src/locales/de/`, mapped in `src/sdk/catalogs.ts`). The toolbox,
fashion and papershop sets each define a `de_DE` localized catalog, so German is reachable, for
example at `/example/papershop_de`.

## SDK Usage (`@elastic-suite/gally-sdk`)

-   `SearchManager` — wraps GraphQL product search. Accepts `SearchRequestOptions` with `localizedCatalog` (e.g. `"com_en"`), `metadata` (e.g. `"product"`), `categoryId`, `search`, etc.
-   **⚠️ `selectedFields` MUST NOT be empty.** The SDK skips the `collection` field entirely when `selectedFields` is `[]`, returning only pagination/aggregation metadata with **zero products**. Always pass a non-empty list.
-   **GraphQL field syntax for `selectedFields`:** object/array-typed fields require sub-selections (e.g. `fashion_color { label value }`, not `fashion_color`). Scalar fields are plain names.
-   **⚠️ Field name differences:** the GraphQL field is `new` (NOT `is_new`). There is no `type_id` GraphQL field (it exists only in the raw `source` blob from REST).
-   `Response` — `getCollection()` returns product objects with `source` wrapper; `getAggregations()` returns facets; `getTotalCount()`, `getLastPage()`.
-   **Aggregations** carry a `type` (`checkbox`, `slider`, `boolean`, `category`, plus others like `date_histogram` that fall through to the generic checkbox rendering) and a `hasMore` boolean — `hasMore: true` means the backend truncated that facet's option list (~10 max) and more values exist server-side.
-   `SearchManager.viewMoreProductFilterOption(request, aggregationField, optionSearch?)` — fetches the **complete** option list for one facet field, bypassing the `hasMore` truncation. Takes the same request shape as `.search()` (metadata, localizedCatalog, searchQuery, filters, categoryId) plus the field name; returns `{ label, value, count }[]`. With `optionSearch`, the server keeps only the options whose label contains that text (case-insensitive substring, applied after the aggregation, so counts still follow the current filters).
-   `SearchManager.getProductSortingOptions(localizedCatalog?)` - the sortable product fields as `SourceField`s (`getCode()`, `getDefaultLabel()`, `getType()`), including `_score` (Relevance) and `category__position` (Position). Labels are in the catalog's language only when `localizedCatalog` is passed. Cached per catalog for the life of the `SearchManager`. No direction comes with an option; the app picks one. Used by `src/hooks/useSortOptions.ts`.
-   **Default sort:** a product search with an empty `sortField` sends no `sort`, and the API then applies the category's configured default sort (on `product_catalog`). `Response.getSortField()` / `getSortDirection()` report the sort actually applied.
-   `RecommenderManager.getProductRecommendations(type, localizedCatalog, productSkus, productCount?, fields)` - premium Recommender module (`cross-sell`, `upsell`, `related_product`). Returns raw `Product` objects (no `source` wrapper), `sku` plus `fields` and nothing else: unlike search it does **not** add `price { price }` / `stock { status }`, so ask for them. Empty SKUs return `[]` without a call; `productCount` defaults to the API maximum, 20. Used by `src/sdk/recommendations.ts`.
-   `TrackingEventManager.init({ baseUri })` — singleton tracker. `.push({ eventType, metadataCode, localizedCatalogCode, entityCode?, payload? })`
-   `TrackingEventType` — `VIEW`, `DISPLAY`, `SEARCH`, `ADD_TO_CART`, `ORDER`
-   `Client` + `Configuration` — low-level HTTP/GraphQL client for direct API calls.

## Non-product entities (`cms_page` — the blog)

`SearchManager` is not product-only. Any `metadata` other than `'product'` is routed by
the SDK to the generic `documents(entityType: ...)` GraphQL query (`graphql/Request.ts:getEndpoint()`).
`cms_page` is the entity the Blog section runs on (57 documents per locale: 50 blog
posts + 7 legacy buying guides). Everything below differs from the product path:

-   **No `requestType`.** `getRequestType()` returns `undefined` for non-product entities and
    the variable is stripped. `documents` doesn't take a product request type at all.
-   **⚠️ `selectedFields` never reaches the query, but it is NOT ignored — it projects the
    result.** The SDK hardcodes the GraphQL selection to `id data` for non-product entities,
    so the server always returns the whole document; `Response` then filters `data._source`
    down to exactly the keys you listed (`graphql/Response.ts`). List **raw `_source`
    attribute names** (`content_heading`, `published_at`, `content_type`, …) — not GraphQL
    field syntax, not the camelCase names of your own view model. Any key you omit is
    silently dropped from every document; any key you list that isn't in `_source` is just
    absent. An empty array still drops the whole `collection` block from the query — zero
    documents, pagination only. Same trap as products.
-   **`isAutocomplete` is required by the TS option type** and inert here (it only ever feeds
    `requestType`). Pass `false`.
-   **⚠️ Documents come back flattened, not wrapped.** After that projection
    `getCollection()` returns plain `{ <source attr>: value }` objects — the
    `{ id, data: { _id, _score, _source } }` envelope of the raw GraphQL response does
    **not** survive, so `_id` and `_score` are unreachable and there is no `source` wrapper
    like products have. Read the document id from the indexed `id` attribute (include `id`
    in `selectedFields`); the collection item's GraphQL `id` was the IRI
    (`/api/documents/18`) anyway, not the id.
-   **⚠️ Filters use a different input type.** Products take `{ field: { eq: v } }`;
    `documents` takes `FieldFilterInput`, which names the field _inside_ the filter:
    `{ equalFilter: { field: 'topic__value', eq: 'materials' } }`. Also available:
    `matchFilter`, `rangeFilter`, `boolFilter`, `existFilter`.
-   **⚠️ Not every field is filterable.** `url_key` is keyword-analyzed text with no `untouched`
    sub-field, so filtering on it 500s with _"Unable to identify the field property to use for
    filtering on \"url_key\", possible invalid mapping"_. `id` **is** filterable
    (`equalFilter` on `id`) — that's why `/blog/:id` keys off the id, not the slug.
-   Sort variable shape differs (`{ field, direction }` vs the product `{ [field]: direction }`),
    but `sortField`/`sortDirection` are the same SDK options — the Request builds the right one.
-   Select fields aggregate under a `__value` suffix: `content_type__value`, `topic__value`,
    `author__value`, `tags__value`. A facet **excludes its own active filter** from its own
    aggregation (picking a content type keeps both content types listed) while narrowing the
    others — so browse chips can be rendered straight from the response.
-   **⚠️ Source-field changes need a cache flush, not just a reindex.** The filterable-field list
    is cached per entity (`MetadataSourceFieldProviderCache`). After loading new source fields,
    `bin/console cache:pool:clear --all` — from the host, `make sf c="cache:pool:clear --all"`.
    Otherwise the new facets silently never appear in `aggregations`, even though the documents
    and mapping are correct.
-   CMS `image` values are product media paths → build the URL with `mediaUrl(config, path)`, like a product image.

## Product Data Shape

**Product collection items are FLAT, not wrapped.** The stitched fields you listed in
`selectedFields` come back at the top level: `{ sku, name, price, stock, … }`. There is no `source`
envelope unless you ask for one. This is the opposite of non-product entities, where `Response`
projects `data._source` for you (see above) — and it is why `products[0].source.<x>` reads
`undefined` and fails silently. `getProductFields` (`src/sdk/productFields.ts`) accepts either shape
via `product.source || product`, which is what hid the difference.

`source` **is** a real field on the GraphQL `Product` type, but you must select it, and it returns
the entire raw `_source`. Only the PDP does (`PRODUCT_DETAIL_FIELDS` in `src/sdk/fields.ts`), because
it is the only way to reach two things the stitching does not expose:

-   `type_id` — is this a configurable?
-   `configurable_attributes` — which attributes vary (`['fashion_color','fashion_size']`).

Neither is a declared source field, so neither is stitched onto `Product`; introspecting the type
returns 118 fields and both are absent. Don't add `source` to the shared `PRODUCT_FIELDS`: it is the
whole document, and listings request 20 at a time. See
`docs/specs/feature-configurable-option-selection.md`.

**Configurable children are not usable for variant resolution.** The parent document carries
`children_ids` and `children.sku` (real child SKUs, e.g. `VSK12-RN-8`), but the other `children.*`
keys are **deduplicated value sets, not per-child arrays** — `VSK12` has 20 skus and 1
`children.url_key` — and no per-child attribute values are indexed at all, despite
`children_attributes` listing `fashion_color`/`fashion_size`. There is therefore no
(colour × size) → child SKU mapping to read. Nor can the typed GraphQL path help: a nested source
field goes through `NestedAttribute`, whose `getSanitizedData()` calls `current($value)` on a list
and returns only the first child.

Key source fields:

-   `sku` (string), `name` (string[]), `image` (string path like `/v/a/file.jpg` — build the URL with `mediaUrl(config, path)`)
-   `price` (array of `{ price, original_price, is_discounted, group_id }`)
-   `description` (string[] with HTML), `type_id` (raw source only, not a GraphQL field)
-   `fashion_color` / `fashion_material` (array of `{ label, value }`) — require `{ label value }` sub-selection
-   `stock` (`{ qty, status }`) — **the SDK auto-appends only `stock { status }`**, so `qty` is
    `undefined` unless you select `source`. And on any product with children `qty` is genuinely `0`
    while `status` is `true` (true for exactly the 72 `com` documents that have `children.sku`, and
    none of the 13 that don't): a configurable's own stock item holds no quantity, and no child stock
    is indexed to fall back on. **Read availability through `isAvailable()` / `getProductFields().available`
    (`src/sdk/productFields.ts`), never `stock.status` directly** — it treats `status: true` + `qty: 0`
    as out of stock, and distinguishes `qty === undefined` ("not requested", so `status` governs) from
    `qty === 0`. See `bugfix-stock-count-zero-on-parents.md` (removed; see `git show 2745ce7c:front/example-app/specs/bugfix-stock-count-zero-on-parents.md`).
-   `visibility` (array of `{ label, value }`)
-   `new` (boolean), `url_key`, `cost`

**Media URL:** product images are relative paths. The base is the Gally setting
`gally.base_url.media`, read from `public_configurations` once per render by
`fetchPublicConfiguration()` (`sdk/server.ts`), scoped to the localized catalog. Build full URLs
with `mediaUrl(config, path)` (`sdk/config.ts`): on the server with the awaited config, in client
components with `useGallyConfig()` or `useMediaUrl()` (`contexts/ConfigContext.tsx`). Never
hardcode the host. See `docs/specs/feature-public-configuration.md`.

### Unset booleans in raw `_source` are `[]`, not `false`

An attribute a product does not carry is indexed as an **empty array**, not `false` and not
absent. In `product_documents.json`, `new` is `true` on 112 documents and `[]` on 222; `sale` is
`true` on 84 and `[]` on 240.

`[]` is truthy in JavaScript, so `s.new || …` reads every non-new product as new. Test booleans
from `_source` with `=== true`, never a truthy read.

This only bites on the raw-`_source` path — the stitched GraphQL `Product` type returns plain
booleans. The PDP is on that path because `PRODUCT_DETAIL_FIELDS` (`src/sdk/fields.ts:47`) asks
for `source`, which is how the "New" badge came to render on all 222. See
`bugfix-new-badge-empty-array-truthy.md` (removed; see `git show 2745ce7c:front/example-app/specs/bugfix-new-badge-empty-array-truthy.md`).
