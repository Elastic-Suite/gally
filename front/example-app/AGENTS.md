---
applyTo: '**'
---

# Gally Example App — Agent Rules

React 19 + TypeScript + **Next.js 16 App Router** showcase for `@elastic-suite/gally-sdk`.

Routes live in `app/[locale]/**/page.tsx`; the components they render live in `src/views/` (named
`views`, not `pages`, because Next would claim `src/pages` as the Pages Router). Every route is an
async **Server Component**: it resolves the catalog code (a real 404 when it is unknown), writes the
page metadata, then renders its view. `product/[sku]`, `blog/[id]`, `category/[code]` and `search`
(when there is a query) also fetch on the server and hand the data down as `initialData`; the
first three emit JSON-LD too - see `docs/specs/feature-rsc-shells-phase3.md`. The other views fetch
client-side behind the `'use client'` boundary in `app/providers.tsx`. Phase history:
`docs/specs/feature-nextjs-migration-phase1.md`, `docs/specs/feature-locale-segment-phase2.md`,
`docs/specs/feature-rsc-shells-phase3.md`, plan in `docs/specs/plan-ssr-seo.md`.

**A Server Component cannot import from a module that imports React hooks** — it fails at request
time, not at build. Data mappers shared by server shells and client hooks live in `src/sdk/`
(`fields.ts`, `productFields.ts`, `cmsFields.ts`); from `app/**`, never import `src/hooks/`, and import
from `src/components/` only a component that uses no hooks (`JsonLd`) or one marked `'use client'`
(`AppShell`). Server fetchers in `src/sdk/server.ts` must mirror the matching hook's request shape
exactly, or the server-rendered page and the hydrated one disagree.

**The URL's first segment is the localized-catalog code** (`papershop_fr`, `fashion_en`,
`toolbox_de`..., or `com_fr`, `en_en`... in the default set; only the loaded sets exist, full table in
`docs/sdk-reference.md`) and it is resolved on the server in `app/[locale]/layout.tsx`. The layout
also sets the shop's mood (`data-mood`, from `src/sdk/catalogMoods.ts`). Two rules follow:

-   Link with `src/components/LocaleLink.tsx` (import it as `Link`), never `next/link` directly, and
    use `useLocaleHref()` for `router.push`. A raw link drops the segment and resets the visitor to
    the default catalog.
-   `src/sdk/index.ts` `getBaseUri()`: the browser uses the public URL `NEXT_PUBLIC_API_URL`; Node uses
    `SSR_API_URL` when set, else the public URL. Locally `SSR_API_URL` is `http://router/api`, because
    `gally.localhost` is 127.0.0.1 inside the container and a server fetch to it dies with
    `ECONNREFUSED`. Images and page URLs always stay public. See `docs/specs/feature-api-url-from-env.md`.

## Where to read what

This is the only routing table for the app. There is no `CLAUDE.md`: Claude Code loads this file
when none exists, so don't create one.

The **`gally-storefront`** skill covers work in this app: task router, the SDK traps that cause
silent empty results, the token contract, how to verify in the Docker stack, the `docs/specs/`
ritual. It defers to this file and `docs/`.

| You need                                                      | Read                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| SDK/API facts and gotchas, product data shape, demo catalogs  | `docs/sdk-reference.md`                               |
| Palette, typography, component patterns, tokens, shop moods   | `docs/design-system.md`                               |
| Routes, source layout, feature → file                         | `docs/architecture.md` (regenerate-able, lower trust) |
| The feature you are touching                                  | `docs/specs/feature-*.md`                             |
| Why a lasting rule exists (ADRs, by topic)                    | `docs/decisions/README.md`                            |
| A known bug not fixed yet (delete its file with the fix)      | `docs/bugs/README.md`                                 |
| What is deliberately not built yet                            | `missing-features.md`                                 |
| Running the demo by hand, per shop                            | `api/packages/gally-sample-data/guides/{en,fr}/`      |
| The paused guided demo (story, intro, audience modes)         | `docs/specs/feature-guided-demo-rebuild.md`           |
| Installing and starting the app                               | `README.md`                                           |
| The wider monorepo — five git repos, Docker topology, backend | `../../AGENTS.md`                                     |
| Rules for the directory you are editing                       | `src/{components,views,sdk}/AGENTS.md`                |

**Paths.** In this file and in `docs/`, a path in backticks is relative to `front/example-app/`
unless it starts with `front/` or `api/`. New docs and specs write the full path from the repo
root. Markdown links stay relative to the file that holds them.

**Precedence: `docs/sdk-reference.md` wins over every other file, this one included.** Its gotchas
were found the hard way. Read the relevant doc before you code, and don't restate it here or
anywhere else — duplicated rules drift.

## Golden rules

1. Never change a component's props without checking **every** call site in `src/views` and `src/components`.
2. The gotchas in `docs/sdk-reference.md` were found the hard way — never "simplify" them away.
3. Reuse the primitives in `src/components`. Reaching for a second card or chip idiom is the signal to stop.
4. Page view / search / product view / add-to-cart / order **must stay tracked** via the SDK. Dropping a tracking call is a regression even if the UI is identical.
5. A new user-visible string needs all three locales (`src/locales/{en,fr,de}/`) — a missing key renders as the raw key. Language follows the catalog selector, so check a non-English one.
6. More than 3 files, or shared UI, or `src/styles.css` → **stop and post a plan before editing**.
7. Every non-trivial change gets a spec in `docs/specs/`, written as part of the change (`docs/specs/_template.md`).

## Definition of done

Verify **inside the Docker stack** — never `npm run build` on the host, package resolution only
works in the `example` container:

```bash
docker compose logs --timestamps --tail=200 example   # confirm `✓ Ready` / `✓ Compiled`, no ⨯ lines
docker compose exec example sh -c "cd /usr/src/front/example-app && npx tsc --noEmit"
```

`docker compose logs` prints UTC while `--since=<n>s` is computed against local time, so a short
window can pull in log lines far older than it claims. Use `--timestamps` before believing an error
is current — stale CRA webpack errors sat in that buffer for the whole migration. `make logs` is
no help here: it starts at `--tail=0`, so it never shows the startup `Ready` line.

New-file rule: a client component reached from a route must carry `'use client'` **itself**. The
server `app/**/page.tsx` that renders it does not make it a client component, and the failure is a
500 at request time, not a build error.

No new errors or warnings · tracking preserved · no new hardcoded hex/px/font-size · no new visual
primitive · call sites of any changed prop checked · facets still responsive.
