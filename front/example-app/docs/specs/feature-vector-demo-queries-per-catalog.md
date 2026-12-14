# Feature: vector demo queries per catalogue

## Status: implemented

> **Superseded in part** by `feature-vector-search-demo-wording.md`: French and German catalogs now get
> their own suggestions, picked by testing them against the live index.

## Page/Component

`src/sdk/vectorSearch.ts`, `src/views/VectorSearchPage.tsx`.

## Why

The semantic search page suggests queries under the box. Until now that was one flat array,
written and measured against Venia (`com_en`): `jewellery`, `wedding guest outfit`,
`something to wear to the beach`, `gift for my wife`, `cardigan`.

Three more sample shops have since been added — a DIY shop, an apparel shop and a stationery,
book and furniture shop. The array is a module constant with no catalogue awareness, so **every
shop offered Venia's queries**. On the hardware shop the page invited the visitor to try
"wedding guest outfit", which returns nothing and makes the feature look broken at the exact
moment it is meant to impress.

The queries are also the one part of this page that cannot be derived: they have to be picked
per catalogue and measured, because their whole value is that keyword search returns zero for
them _in that catalogue_.

So the constant becomes a map keyed by localized catalog, and the page reads its own.

## Behaviour (testable)

-   [x] Each English shop offers suggestions written for its own catalogue.
-   [x] A shop with no entry offers none, and the suggestion row does not render at all rather than
        rendering an empty "Try:" label.
-   [x] The box is seeded with the current shop's first suggestion, and **reseeded when the shop
        changes**. Previously a catalogue switch carried the old query across, which after this
        change would mean searching a hardware shop for "jewellery".
-   [x] A shop with no suggestions starts with an empty box and runs no query. Both fetch effects
        already guard on `!query.trim()`, so this needs no new guard.
-   [x] `npx tsc --noEmit` clean inside the `example` container.

## The queries, and why each one

Every non-control query below returns **0** from keyword search in its own catalogue, measured
against the running instance on 2026-09-14. The vector scores quoted are the top hit.

| Catalogue      | Query                                      | Keyword           | What vector search returns                         |
| -------------- | ------------------------------------------ | ----------------- | -------------------------------------------------- |
| `com_en`       | the five original Venia queries, unchanged | 0 / 0 / 0 / 0 / 7 | see the comment above them                         |
| `toolbox_en`   | `protect my eyes while drilling`           | 0                 | safety goggles, face visor, safety glasses (0.43)  |
|                | `something to cut metal pipes`             | 0                 | copper tube cutter, plumber's kit (0.46)           |
|                | `fix a shelf to a brick wall`              | 0                 | hollow wall anchors, tool board (0.40)             |
|                | `drill` — **control**                      | 46                | the same drills keyword search finds (0.50)        |
| `fashion_en`   | `something to wear to the beach`           | 0                 | beach poncho, swim shorts (0.47)                   |
|                | `wedding guest outfit`                     | 0                 | evening gown, pleated satin midi dress (0.51)      |
|                | `gift for my wife`                         | 0                 | slingback shoe, gold pendant (0.44)                |
|                | `dress` — **control**                      | 43                | the same dresses keyword search finds (0.50)       |
| `papershop_en` | `furnish a home office`                    | 0                 | desk, desk chair, desk lamp (0.41)                 |
|                | `a present for a child`                    | 0                 | three young-readers editions (0.45)                |
|                | `fountain pen` — **control**               | 15                | the same fountain pens keyword search finds (0.70) |

**Every list ends with a control**, matching the rule the original list already documented: a
literal product noun that keyword search answers perfectly well. Without it the page is a row of
rigged queries and an audience is right to distrust the whole demo. The claim this page makes is
not that semantic search wins everywhere, it is that it answers what keyword search cannot answer
at all.

**French and German keys too.** They were left out at first, on the grounds that the model is English
only. Tested against the live index, short phrases and synonyms in French and German do return relevant
products where the names are translated, so each localized catalog now has its own list. See
`feature-vector-search-demo-wording.md`.

## SDK contract used

No query shape changed. `fetchVectorSearchProducts` and the keyword panel are untouched, so the
two panels still differ in ranking and in nothing else.

## Tracking (required)

Unchanged. `trackSearch` still fires per committed query, from the keyword panel, keyed on
`catalogCode|query`. Reseeding on a catalogue switch produces a new key, so the new shop's first
query is tracked as its own search — which is correct, it is one.

## UI constraints

No new tokens, no new primitives, no styling change. `.vector-suggestions` is now conditional
rather than always rendered.

## MUST NOT change

-   **Every catalogue's list must keep a control as its last entry.** It is the entry that makes the
    other three honest. This was already a `MUST NOT` in spirit in the original comment ("Do not drop
    it to make the demo tidier"); it now applies per catalogue. Exceptions, decided on request and
    listed in `VECTOR_LISTS_WITHOUT_CONTROL`: `papershop_fr` (2026-12-08), `papershop_en`,
    `fashion_fr`, `fashion_en`, `fashion_de`, `toolbox_fr` and
    `toolbox_en` (2026-12-11).
-   **Do not add entries for French or German localized catalogs.** They would be suggestions the
    model cannot answer, sitting above a warning that says so.
-   **Do not fall back to Venia's list for an unknown catalogue.** Returning `[]` is the point: a
    wrong suggestion is worse than none, and silently showing clothes in a hardware shop is the bug
    this spec fixes.
-   **A new query needs measuring before it is added**, in its own catalogue: keyword count and the
    vector top hit. The value of these queries is a measured fact, not an opinion.
-   The seeding effect must stay keyed on `catalogCode` alone. Adding `query` to its dependencies
    makes it fight the user's typing.

## Follow-up 2026-12-08: papershop_fr

`papershop_fr` now offers `aménager mon bureau` and `organiser son planning`, and drops
`siège de bureau`, `carnet de notes`, `aménager un bureau à la maison` and the control
`stylo plume`. Both kept queries are intents, not synonyms. On request: the
French list keeps only queries where the vector panel wins clearly. This is the one list without a
control.

Measured live with `products` (keyword) and `vectorSearchProducts` (vector) on `papershop_fr`:

| Query                    | Keyword | Vector top hits                                                          |
| ------------------------ | ------- | ------------------------------------------------------------------------ |
| `aménager mon bureau`    | 0       | 12 of 12 office furniture: 8 desks, then a desk lamp and an office chair |
| `organiser son planning` | 0       | 8 `Agenda` in the first 9 (a pencil at 6th), then a calendar             |

About 55 other French phrasings were tried. They failed in one of two ways. Some return keyword
hits, so the vector panel shows no gain: `bureau debout`, `crayon à papier`, `stylo à encre`,
`calendrier`. Others put unrelated books in the vector top 5: `chaise ergonomique`,
`roman policier`, `livre pour enfants`, `matériel de dessin`, `porte-documents`. Synonyms also
worked (`siège de bureau` gives 7 office chairs, `crayon de bois` the 7 pencils, `planning` 8
agendas). They were set aside for intent phrases, which make a better demo.
`aménager un bureau à la maison`, the longer phrase the list had before, mixes 3 chairs and 3
books in its top 6. The short forms `aménager mon bureau`, `meubler mon bureau` and
`installer mon bureau` all return 12 of 12 office furniture. Near misses: `petite lampe`
and `lampe de chevet` (mostly desk lamps).

-   [x] Both queries measured as above.
-   [x] Seen on the vector search page: two chips; `aménager mon bureau` gives 0 on the keyword
        side and 8 desks, a desk lamp and an office chair as the vector top 10.

## Follow-up 2026-12-11: the same phrases as the demo guides

The example chips now use the phrases of step 2.3 of each demo guide
(`api/packages/gally-sample-data/guides/{en,fr}/demo-{toolbox,fashion,papershop}.md`), so what a
presenter types in the guide is what the shop offers. The English guides now run on the English
shops, so the `_en` lists follow the English guides. Controls are unchanged. `papershop_fr` gains
`histoire de détective` and stays the one list without a control. German and Venia lists are
unchanged: no German demo guide exists, and Venia has its own guide.

Measured live on 2026-12-11 with the gally-demo-video skill's `test-queries.cjs` (keyword count,
then the first vector hits):

| Catalogue      | Query                    | Keyword | Vector top hits                                    |
| -------------- | ------------------------ | ------- | -------------------------------------------------- |
| `toolbox_en`   | `eye protection`         | 0       | anti-dust goggles, face visor, safety over-glasses |
|                | `thorn gloves`           | 0       | leather work gloves, cut-resistant gloves          |
|                | `work boots`             | 0       | S3 safety boots, then gloves, then S3 safety shoes |
|                | `drill` - control        | 46      | core drills, step drill bits                       |
| `toolbox_fr`   | `gants jardinage`        | 0       | latex, cut-resistant and leather work gloves       |
|                | `lunettes bricolage`     | 0       | protective glasses, anti-dust goggles              |
|                | `lunettes soudure`       | 0       | tinted protective glasses, anti-dust goggles       |
|                | `perceuse` - control     | 17      | drill drivers (a door handle 2nd)                  |
| `fashion_en`   | `womens sunglasses`      | 0       | five sunglasses                                    |
|                | `running gear`           | 0       | two running jackets, two joggers                   |
|                | `rainy weather`          | 0       | rain cape, rain boot, waterproof trench            |
|                | `dress` - control        | 45      | dresses                                            |
| `fashion_fr`   | `lunettes soleil femme`  | 0       | four sunglasses                                    |
|                | `tenue yoga`             | 0       | yoga legging, yoga short, Pilates sweat            |
|                | `sandales plage`         | 0       | five sandals                                       |
|                | `robe` - control         | 44      | dresses                                            |
| `papershop_en` | `set up my home office`  | 0       | desks and a desk chair                             |
|                | `organise my schedule`   | 0       | five calendars                                     |
|                | `spooky stories`         | 0       | three collections of tales                         |
|                | `fountain pen` - control | 15      | fountain pens                                      |
| `papershop_fr` | `aménager mon bureau`    | 0       | six desks                                          |
|                | `organiser son planning` | 0       | five agendas, then a pencil                        |
|                | `histoire de détective`  | 0       | Poe's tales, then a Sherlock Holmes                |

-   [x] Every phrase measured as above before it was added.
-   [x] Weakest: `gants jardinage` returns work gloves, not garden gloves, and `lunettes soudure`
        protective glasses rather than welding ones. Kept because they are the guide's phrases and
        still on topic.
-   [x] Seen on the vector search page and the homepage block, after the change: every phrase
        shows on `toolbox_en`, `fashion_fr`, `papershop_fr` and `papershop_en`.

### `papershop_en` without a control (2026-12-11)

`fountain pen` is removed on request: as a vector search example it shows nothing a keyword search
does not, so it read as a weak example on the page. `papershop_en` joins
`VECTOR_LISTS_WITHOUT_CONTROL`, like `papershop_fr`, so its three intents are all shown as examples.

-   [x] `papershop_en` offers `set up my home office`, `organise my schedule`, `spooky stories`.

### Fashion lists without a control (2026-12-11)

`robe`, `dress` and `Kleid` are removed on request, for the same reason as `fountain pen`: a plain
product noun is a weak example on a vector search page. The three fashion lists join
`VECTOR_LISTS_WITHOUT_CONTROL`. Hardware keeps `drill` / `perceuse` / `Bohrmaschine` and Venia
`cardigan`.

-   [x] `fashion_en`: `womens sunglasses`, `running gear`, `rainy weather`.
-   [x] `fashion_fr`: `lunettes soleil femme`, `tenue yoga`, `sandales plage`.
-   [x] `fashion_de`: `etwas für den Strand`, `warmer Pullover für den Winter`, `Abendkleid`.

### `toolbox_fr`: three different universes, no control (2026-12-11)

`lunettes bricolage` and `lunettes soudure` returned the same safety glasses, and `perceuse` is a
plain product noun: replaced on request. About 35 French candidates were measured with
`test-queries.cjs`; intent sentences fail in French (`repeindre une chambre` gives a first-aid kit,
`réparer une fuite` a vacuum filter), short noun phrases work. Kept, one universe each:

| Query                  | Keyword | Vector top hits                                            |
| ---------------------- | ------- | ---------------------------------------------------------- |
| `outillage jardin`     | 0       | garden hand-tool kit, corten edging, secateurs, greenhouse |
| `matériel électricien` | 0       | complete electrician kit, insulated gloves, RCD switches   |
| `anti-bruit`           | 0       | two ear defenders (24 and 28 dB), then a dust mask         |

The French toolbox guide, step 2.3, uses the same three phrases. With "Use on no result" on, the
shop shows the same first products and a count of 186 (not 100: the count is not the K value).

-   [x] Measured on `toolbox_fr`, keyword and vector, and through the fallback.

### No thesaurus-style examples; English intents (2026-12-11)

Rule, on request: **an example must be something a thesaurus could not do.** A word swap
(`eye protection` for safety glasses, `work boots` for safety boots, `womens sunglasses`) belongs in
the thesaurus, so it makes a weak vector example. Prefer a need or a situation. The English model
handles intents well; the French one does not (see the `toolbox_fr` section), so French lists stay
on short phrases. `drill` is removed and `toolbox_en` joins `VECTOR_LISTS_WITHOUT_CONTROL`.

| Catalogue    | Query                     | Keyword | Vector top hits                                           |
| ------------ | ------------------------- | ------- | --------------------------------------------------------- |
| `toolbox_en` | `replace a light switch`  | 0       | two-way switch, Wi-Fi smart switch                        |
|              | `protect my hearing`      | 0       | two ear defenders, then ear plugs                         |
|              | `get rid of rust`         | 0       | two anti-rust metal paints                                |
| `fashion_en` | `wedding guest outfit`    | 0       | crepe evening gown, pleated satin midi dress, velvet gown |
|              | `hiking in the mountains` | 0       | down jacket, fleece, micro-fleece, softshell              |
|              | `keep warm in winter`     | 0       | sherpa-lined jacket, thermal legging, zip hoodie          |

Rejected: `cut tiles for the bathroom` (composite deck tiles first), `build a wooden shelf`
(turning gouges), `night out with friends` (a nightdress), `first day at the office` (a sweatshirt
dress). The English demo guides use the same phrases in step 2.3; with "Use on no result" on, the
first products are the same, and the count shows about 100 (Hardware) and 200 (Fashion).

-   [x] Measured on `toolbox_en` and `fashion_en`, keyword, vector and through the fallback.
