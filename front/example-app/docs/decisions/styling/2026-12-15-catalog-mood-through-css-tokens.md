---
status: accepted
date: 2026-12-15
decision-makers: example-app team
ticket: '#1379782'
---

# Give each catalog a mood through CSS tokens set by the server layout

## Context and Problem Statement

The example app serves several sample shops from one codebase. They should not all look the
same, but the app must stay generic: a client catalog it has never heard of has to render
correctly, and adding a shop must not mean touching components.

How does a catalog choose its colours and title font?

## Decision Drivers

-   The catalog is known on the server, from the URL segment, before anything renders.
-   No flash of the wrong colours on first paint or on a catalog switch.
-   An unknown catalog falls back to the default look with no code change.
-   Colours stay in `src/styles.css` and `docs/design-system.md`, never in TSX.

## Considered Options

-   CSS custom properties switched by a `data-mood` attribute set in `app/[locale]/layout.tsx`
-   `next-themes`
-   A React theme context with CSS-in-JS

## Decision Outcome

Chosen option: CSS custom properties switched by `data-mood`.

-   `src/sdk/catalogMoods.ts` maps a catalog code to a mood name.
-   The locale layout writes that name on a `display: contents` wrapper.
-   `styles.css` redefines `--primary-*`, `--accent-*`, `--accent-fill`, `--font-display` and the
    radii under `:root:has([data-mood='...'])`, plus a few type and surface rules per mood.

The table maps to a mood name, not to colours, so two catalogs can share a mood with one line.

### Consequences

-   Good, because adding a catalog is one line in `catalogMoods.ts`, plus one CSS block when it
    needs a new mood. No component changes.
-   Good, because the mood is in the server HTML: no client JavaScript, no flash.
-   Good, because the mood applies at the root through `:has()`, so `body` and portals into it
    take it too, with no change to the components.
-   Bad, because a browser without `:has()` shows the default look on every shop. All current
    browsers support it.
-   Bad, because a token derived from another in `:root` keeps its `:root` value: a custom
    property is resolved where it is declared. Each mood must set such tokens itself, which is
    why every mood sets `--accent-fill`.

### Confirmation

Load each shop and `com_fr`, and check `data-mood` in the server HTML. A new mood without
`--accent-fill` is the regression to look for in review.

## Pros and Cons of the Options

### `next-themes`

-   Bad, because it solves a different problem: a user's light/dark choice stored in the browser
    and applied by an injected script. Here the theme comes from the URL and is known on the server.

### React theme context with CSS-in-JS

-   Bad, because it moves colours into TSX, which `docs/design-system.md` forbids.
-   Bad, because CSS variables already inherit down the tree, so a context adds nothing.
