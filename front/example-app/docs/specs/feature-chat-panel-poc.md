# Feature: conversation search side panel (POC trial)

## Status: proof of concept, off by default

## Page/Component: front/example-app/src/components/ChatPanel.tsx, front/example-app/src/hooks/useChatPoc.ts, front/example-app/app/api/chat-poc/route.ts, front/example-app/src/components/Header.tsx, front/example-app/src/components/AppShell.tsx

A side panel where the shopper describes what they want and gets an answer with product cards. The
conversation runs in the Gally API (premium Conversation module, `POST /api/conversation/stream`).
The app only forwards the turns and renders the result with its own components.

How it is switched on (in `front/example-app/.env.local`, git-ignored):

-   `CHAT_STREAM_URL=http://router/api/conversation/stream`: the full stream URL of the Gally API.
-   `NEXT_PUBLIC_CHAT_POC=1`: shows the header button.

## Behaviour (testable)

-   [ ] Without `NEXT_PUBLIC_CHAT_POC`, no button and no panel. Without `CHAT_STREAM_URL`, the route
        `POST /example/api/chat-poc` answers 404.
-   [x] A header button, left of the cart, opens a panel on the right, 560px wide. It closes with its close
        button or Escape. It stays open, with its conversation, across client navigation.
-   [x] Turns are separated by a thin line and 1.75rem of space. Inside a turn, the answer, the
        cards, the links and the question are 1.1rem apart, and each card's reason sits 0.35rem below it.
-   [x] The route forwards the body to `CHAT_STREAM_URL` and
        streams the answer back unbuffered. Verified on the Gally API: from the host, events arrive
        one by one (status at once, search after 2s, answer after 7s). A server that is down should give a short error line in the panel (not verified).
-   [x] Page context: each message is sent with a short prefix naming the page, built from the
        URL: `[page: produit <sku>]` or `[page: catégorie <code> "<name>"]`. The panel shows the
        shopper's text without the prefix.
-   [x] On a product page the panel offers "Tell me about this product". On a category page it
        offers "Help me choose in this category". Each is a normal message with the context prefix.
-   [x] Status lines (`status` events) show while the turn runs. The answer text shows when it
        comes.
-   [x] Product cards: the SKUs of the answer's cards are loaded with `useProductsBySkus` and rendered
        with the real `ProductCard`, each with the answer's reason under it. Quick-add puts the product
        in the real cart (same `addToCart`, same tracking). A SKU the shop does not have is dropped.
-   [x] Links: a card opens the product page. When a search of the turn filtered on a category, a
        "See the category" link opens it. When the cart is not empty, a "View cart" link shows. All
        through `LocaleLink`, so the catalog segment stays.
-   [x] Follow-up question: its options are buttons. A click sends the option label with
        `filter: {field, value}` (no filter for the "no preference" option).
-   [ ] The panel's texts exist in en, fr and de (`common.json`, `chat` key).
-   [ ] Changing catalog starts a new conversation: a conversation is bound to one catalog.

Verification notes (2026-12-16, papershop_fr, Playwright screenshots):

-   Category chip, option click (second turn scoped to "Romans & littérature"), quick-add from a
    panel card (header badge 0 to 1, "Voir le panier (1)" shown), card link to the product page
    with the panel and its conversation kept, product chip answered about that product, Escape
    closes. A turn takes about 8 to 15 s.
-   Not verified: the off state (no env vars), the "server down" error line, a catalog switch
    resetting the conversation, the en and de texts on screen (keys exist in all three files).

Streaming through Varnish: Varnish in front of the app cuts a response silent for 2 s
(`docker/varnish/default.vcl.template`, `between_bytes_timeout`), and a turn is silent while the
model thinks. Without a fix the panel got only the first status line. The proxy route sends an
SSE comment line (`: keepalive`) every second; clients ignore comment lines.

## SDK contract used

-   `useProductsBySkus` (product search on the root category with `sku in [...]`), see
    ../sdk-reference.md. Nothing else: the conversation itself is the server's business.

## Tracking (required)

-   Add to cart from a panel card goes through `CartContext.addToCart`, so `ADD_TO_CART` fires as
    everywhere else. Opening the panel and sending a message are not tracked (proof of concept).

## UI constraints

-   Design-system tokens only, so the panel follows each shop's mood. Reuses `ProductCard`,
    `Icon`, `LocaleLink`. No new card idiom.

## MUST NOT change

-   `ProductCard`, `QuickAdd`, `CartContext` props and behaviour.
-   The header layout when the feature is off: no button, no gap.
-   No premium code or name in the app: the conversation server is reached by URL only.
