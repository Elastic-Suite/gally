# Recommender Gally : co-occurrence et similarité par règles

## 1. Contexte et objectif

Gally dispose d'un bundle Recommender (`gally-premium/Recommender`) basé sur le rule engine :

- un recommender a un ou plusieurs **types** (codes libres : `default`, `upsell`, `crosssell`…), des localized catalogs, des dates de validité et une priorité ;
- une **source rule** détermine à quels produits sources il s'applique ;
- une **target rule** détermine quels produits recommander ;
- l'API GraphQL est `productRecommendations(recommendationType, localizedCatalog, productSkus[], productCount)`.

Les sections *Co-occurrence* et *Similarity* existent dans le formulaire, mais leurs champs ne sont ni persistés (ORM) ni utilisés par le `RecommenderManager`.

**Objectif** : ajouter un signal comportemental automatique (co-occurrence issue des sessions) et une similarité configurable par règles, à la place de la similarité « magique » (More Like This) d'ElasticSuite, que les clients jugent opaque.

## 2. Principes

| Brique | Nature | Qui décide |
|---|---|---|
| Co-occurrence | Automatique, triplets imposés | Le moteur (observation des sessions) |
| Similarité | Règles explicites (rule engine) | Le marchand |
| Filtres relatifs | Opérateurs « same as », « higher than »… | Le marchand |

Les types (upsell, cross-sell, related) ne sont pas codés : ils se différencient par les règles saisies.

## 3. Construction de la recommandation

Pour chaque SKU source, la liste est construite en deux blocs successifs :

1. **Bloc co-occurrence** : produits co-occurrents, filtrés par `coOccurrenceFilterRule` (« Filter products »), triés par score de co-occurrence.
2. **Bloc similarité** : produits conformes à `similarityRule`, qui remplissent uniquement les places restantes.

Le dédoublonnage et l'exclusion des SKU sources sont conservés (comportement actuel du manager).

**Fallback** : sans co-occurrence et sans règle de similarité, on renvoie une liste vide, et le bloc ne s'affiche pas côté front.

## 4. Co-occurrence

### 4.1 Triplets et valeurs par défaut

Les triplets sont stockés dans `gally_configuration`. Ils sont communs à tous les recommenders et ajustables par localized catalog.

| Événement source → cible | Boost | `size` | `min_doc_count` |
|---|---|---|---|
| Commande → Commande | 10 | 10 | 2 |
| Ajout panier → Ajout panier | 5 | 10 | 3 |
| Vue produit → Vue produit | 2 | 10 | 5 |

Paramètre global : `maxAge` = 90 jours.

Ces valeurs sont des points de départ, à calibrer sur un vrai catalogue. Elles s'écartent des valeurs par défaut d'ElasticSuite :

| Paramètre | ElasticSuite | Gally (départ) |
|---|---|---|
| `size` | 5 (non passé par `CoOccurrenceQuery`) | 10, pour garder des candidats après le filtre `coOccurrenceFilterRule` |
| `min_doc_count` | un seul réglage global, 5 par défaut | un par triplet : 2 / 3 / 5 |
| `maxAge` | désactivé par défaut (tout l'historique) ; 100 jours si `limited_events_lookup` est activé | 90 jours, toujours actif |

**À revoir en fin de développement** : repasser sur ces valeurs (voir la section 11).

### 4.2 Calcul (logique reprise d'ElasticSuite, `CoOccurrence.php`)

On lance une requête sur l'index des sessions :

- filtre : sessions contenant la SKU source dans le champ de l'événement source ;
- filtre : `end_time > maintenant - maxAge` ;
- agrégation : `significant_terms` sur le champ de l'événement cible, avec `size` et `min_doc_count` propres au triplet ;
- pas de `background_filter`, comme dans ElasticSuite : l'arrière-plan est l'index des sessions entier, sans filtre d'âge. Un `background_filter` sur `maxAge` serait plus juste (on compare aujourd'hui 90 jours de premier plan à tout l'historique), mais ce n'est pas le comportement d'ElasticSuite ; il pourra être ajouté si les résultats le demandent.

La SKU source est ensuite exclue du résultat.

`min_doc_count` est le nombre minimum de sessions où un produit doit apparaître avec la source pour être retenu. C'est un filtre anti-bruit : bas pour les commandes (événements rares), plus haut pour les vues (événements nombreux).

#### Pourquoi `significant_terms` plutôt que `terms`

Un `terms` renvoie les produits les plus fréquents dans les sessions de la source, donc surtout les best-sellers. `significant_terms` renvoie les produits **anormalement fréquents** dans ces sessions, comparé à l'ensemble des sessions.

Exemple : 1 000 sessions, `VELO-01` commandé dans 20 d'entre elles.

| Produit | Premier plan (20 sessions avec VELO-01) | Arrière-plan (1 000 sessions) | Sur-représentation (premier plan / arrière-plan) |
|---|---|---|---|
| VELO-01 | 20/20 = 100 % | 20/1000 = 2 % | × 50 (source, exclue) |
| ANTIVOL | 5/20 = 25 % | 12/1000 = 1,2 % | × 20,8 |
| CASQUE | 8/20 = 40 % | 30/1000 = 3 % | × 13,3 |
| SAC-CABAS | 15/20 = 75 % | 700/1000 = 70 % | × 1,07 |
| CHAUSSETTES | 2/20 = 10 % | 100/1000 = 10 % | × 1 (aucune) |

Un `terms` aurait classé SAC-CABAS en premier, alors qu'il est présent dans 70 % de toutes les commandes : `significant_terms` le relègue en fin de liste.

**Algorithme de score : GND**, comme ElasticSuite. C'est la valeur par défaut du `SignificantTerm` d'ElasticSuite, que `CoOccurrence.php` ne change pas, et du `SignificantTerms` porté dans Gally. GND (Google Normalized Distance) mesure à quel point un produit et la source apparaissent ensemble plutôt que séparément. Ses valeurs diffèrent du rapport ci-dessus, mais le principe est le même : un produit présent partout (SAC-CABAS) n'est pas significatif.

#### Requête (les trois triplets en un seul aller-retour)

Chaque triplet a son propre premier plan, porté par une agrégation `filter`. Le `significant_terms` imbriqué l'utilise comme premier plan.

```json
POST <tracking_session>/_search
{
  "size": 0,
  "query": { "range": { "end_time": { "gte": "now-90d" } } },
  "aggs": {
    "order": {
      "filter": { "term": { "product_order": "VELO-01" } },
      "aggs": { "co": { "significant_terms": {
        "field": "product_order", "size": 10, "min_doc_count": 2, "gnd": {}
      } } }
    },
    "cart": {
      "filter": { "term": { "product_cart": "VELO-01" } },
      "aggs": { "co": { "significant_terms": {
        "field": "product_cart", "size": 10, "min_doc_count": 3, "gnd": {}
      } } }
    },
    "view": {
      "filter": { "term": { "product_view": "VELO-01" } },
      "aggs": { "co": { "significant_terms": {
        "field": "product_view", "size": 10, "min_doc_count": 5, "gnd": {}
      } } }
    }
  }
}
```

Chaque bucket renvoie `key` (la SKU), `doc_count` (sessions au premier plan), `bg_count` (sessions à l'arrière-plan) et `score`. Ces comptages ne sont justes que si un document de session compte pour 1 (voir la section 9.2 sur `_doc_count`).

### 4.3 Injection dans la requête catalogue

Reprise du `Matcher` et du `SearchQueryBuilder` d'ElasticSuite (requête des produits liés) :

- Chaque triplet devient une clause `should` : un `terms` sur `sku.untouched` avec le boost du triplet. Une requête `terms` a déjà un score constant égal à son boost : pas besoin de `constant_score` (type absent de Gally).
- `minimum_should_match: 1`, comme ElasticSuite : seuls les produits co-occurrents sortent, filtrés par la `coOccurrenceFilterRule`.
- Les scores se cumulent : un produit commandé **et** vu avec la source vaut 12.
- La requête est **notée** et placée dans la requête principale, comme `addSearchFilter()` d'ElasticSuite (qui pose la requête de la collection, pas un filtre) : les `top_hits` du `RecommenderManager` héritent du `_score`.
- La source de la co-occurrence est le SKU en cours : le manager boucle déjà sur chaque SKU source, comme ElasticSuite fait une recherche par produit affiché.
- Sans aucune co-occurrence, pas de recherche pour ce SKU (comme `isPreventingZeroConstraintsRequests` d'ElasticSuite).

Conséquence (étape 3, conception stricte validée) : un recommender ne renvoie plus les produits de sa `targetRule` sans donnée comportementale. Le bloc de complément arrive avec la `similarityRule` (étape 4). La `targetRule` a ensuite disparu : elle est devenue la `similarityRule`, et le bloc co-occurrence a son propre filtre, `coOccurrenceFilterRule` (section 11).

## 5. Similarité par règles

- On utilise la section « Similarity » existante : `similarityRule` plus le boost optionnel (model `constant_score` / `attribute_value`).
- Elle forme le bloc de complément (voir la section 3).
- **Pas de More Like This** : la similarité est exclusivement déterministe.

### 5.1 Champs du recommender (validés le 2026-10-30, à partir de la maquette)

La maquette de formulaire (branche `feat-Recmmendation-mockup`) sert de référence, avec ses erreurs de brouillon corrigées (orthographe `co_occurrence`, libellés copiés d'autres entités, champs facultatifs non nullables, positions en double).

| Section | Champ | Défaut | Rôle |
|---|---|---|---|
| Co-occurrence | `enableCoOccurrence` | `false` (migration : `true` pour les recommenders existants) | active le bloc co-occurrence |
| Co-occurrence | `coOccurrenceFilterRule` (« Filter products ») | — | filtre les produits co-occurrents |
| Similarity | `enableSimilarity` | `false` | active le bloc similarité |
| Similarity | `similarityRule` | — | produits du bloc de complément |
| Similarity | boost optionnel : interrupteur, règle, modèle `constant_score` / `attribute_value`, valeur | désactivé | trie le bloc similarité, comme le bundle Boost (étape 4b) |

- `isActive` garde `true` par défaut.
- Boost de similarité (étape 4b) : les modèles du bundle Boost sont réutilisés via une interface `BoostConfigInterface` (règle, modèle, config), implémentée par `Boost` et par `SimilarityBoostConfig` côté recommender. `BoostModelInterface::getFunction()` prend désormais cette interface (rupture de compatibilité pour un modèle de boost personnalisé), et le choix du modèle est centralisé dans `ModelProvider::getFunction()`. Le boost s'applique comme un boost catalogue (`function_score`, `multiply`), avec une requête de bloc similarité par recommender.
- **Pas de boost propre à la co-occurrence** (présent dans la maquette) : l'ordre du bloc co-occurrence vient des boosts des triplets (section 4.1).

## 6. Opérateurs relatifs au produit source

### 6.1 Opérateurs du MVP

| Type d'attribut | Opérateurs | Valeur saisie |
|---|---|---|
| Catégorie | same as, not same as | aucune |
| Select / multiselect, keyword | same as, not same as | aucune |
| Booléen | same as, not same as | aucune |
| Prix | higher than, lower than | % optionnel |
| Int / float | higher than, lower than | % optionnel |
| Texte | aucun | — |

Ces opérateurs ne sont disponibles **que dans le contexte recommender**, pas dans les catégories virtuelles ni dans les boosts.

### 6.2 Sémantique (validée le 2026-10-30, reprise d'ElasticSuite `Upsell\SearchQuery\Category` et `HigherPrice`)

- **Règles concernées** : `coOccurrenceFilterRule`, `similarityRule` et `similarityBoostRule`. Pas la `sourceRule`, qui décrit la source elle-même.
- **Multivalué** : `same as` = au moins une valeur en commun ; `not same as` = aucune valeur en commun.
- **Catégories** : comme ElasticSuite (`getCategoryIds()` moins la racine du store), on prend les catégories **directes** de la source (`is_parent: true`, sens de l'index `catalog_category_product_index` de Magento repris par ElasticSuite : la catégorie où le marchand a placé le produit ; les autres entrées sont héritées d'une catégorie ancre), sans la racine (niveau 1). Ce sens n'est pas encore celui de tous les connecteurs ni de toutes les données d'exemple Gally, et `is_parent` doit être renommé en `is_assigned` : voir la TODO de la section 11. Les catégories virtuelles n'en font pas partie, comme dans ElasticSuite où on ne leur assigne pas de produits. Côté candidats, le filtre catégorie porte sur toutes les entrées du champ `category` : les produits des sous-catégories correspondent, comme dans ElasticSuite. L'option ElasticSuite « catégories vues en co-occurrence » n'est pas reprise (signal `view → category_view`, phase 2).
- **Prix** : on compare le prix du price group courant (`SearchContext`), côté source et côté candidat, comme le prix du groupe client dans ElasticSuite.
- **Pourcentage** (comme `HigherPrice` d'ElasticSuite) : `higher than` = ≥ source ; le % optionnel est un **plafond** (≤ source × (1 + X %)). `lower than` = ≤ source ; le % optionnel est un **plancher** (≥ source × (1 − X %)). Pas de pourcentage négatif. Un « prix proche » s'écrit `higher than 10 %` OU `lower than 10 %`.
- **Valeur absente sur la source** (pas de marque, pas de catégorie directe) : le nœud ne correspond à rien. Contrairement à ElasticSuite, qui supprime la condition, ce qui dans une combinaison « any » ouvrirait tout le catalogue.
- **Multi-SKU (panier)** : la résolution se fait SKU par SKU.

### 6.3 Points techniques

- **Résolution par réécriture** : avant d'appeler le rule engine, le recommender remplace chaque nœud relatif par des nœuds absolus existants, calculés avec les valeurs de la source (ex. `price higher than 20 %` → `price ≥ 100` ET `price ≤ 120`). Les valeurs viennent du document de la source, récupéré par la requête déjà faite dans `getApplicableRecommenders`. On ne passe donc pas par `$filterContext`.
- **Cache des règles** : sa clé est calculée sur la règle **résolue**, qui contient les valeurs de la source. Il n'y a donc pas d'empoisonnement par le premier produit source, sans changer le cache. Reste le problème préexistant du groupe de prix absent de la clé (voir section 11).
- **Opérateurs exposés à l'admin** : l'endpoint des opérateurs du rule engine accepte un contexte ; les opérateurs relatifs n'apparaissent que dans le contexte `recommender`.
- **UI admin** (étape 6) : gérer les opérateurs sans valeur et ceux avec un pourcentage optionnel.

## 7. Configurations types (documentation, pas de presets)

Il n'y a pas de pré-remplissage automatique dans le MVP. La documentation marchand recommande :

| Usage | `coOccurrenceFilterRule` et `similarityRule` |
|---|---|
| Substitution (upsell) | `category same as` + `price higher than (+X %)` |
| Complémentarité (cross-sell / related) | `category not same as` |

Rappel : un recommender sans règle de similarité ne s'affiche que s'il y a de la co-occurrence (voir le fallback de la section 3).

## 8. Prévisualisation en BO (MVP minimal)

Dans le formulaire du recommender, le marchand saisit une SKU source et voit la liste des produits recommandés, chacun avec un badge « co-occurrence » ou « règle ».

Réalisé à l'étape 6b (validé le 2026-11-02) :

- **API** : requête GraphQL `getRecommenderPreview(localizedCatalog, productSku, currentRecommender, productCount)`, sur le modèle de `previewBoost`. Le recommender en cours d'édition est désérialisé et validé sans être enregistré. La prévisualisation ignore son état actif, ses dates et sa priorité : elle ne lance que ce recommender.
- **Réponse** : un statut (`ok`, `source_not_found` si la SKU n'existe pas dans le catalogue, `not_applicable` si la règle source ne la sélectionne pas) et les produits avec leur origine (`co_occurrence` ou `rule`), mémorisée par le manager pour chaque produit ajouté.
- **Admin** : groupe « Preview » affiché hors du formulaire (comme pour les boosts), avec le choix du catalogue parmi ceux du recommender, la saisie de la SKU et un bouton « Preview ». La requête n'est lancée qu'à la validation de la SKU, puis relancée à chaque modification du recommender.

En phase 2, on ajoutera le détail (triplet, score).

## 9. Index des sessions

On ajoute des champs **keyword multivalués aplatis** à côté de la structure existante `views` / `cart` / `order`, qui est conservée pour ses consommateurs actuels (SearchUsage, KPI) : `product_view`, `product_cart`, `product_order`.

Ces champs contiennent la **SKU** (identifiant de rapprochement avec le catalogue).

### 9.1 Constats (vérifiés le 2026-10-28)

**`views` / `cart` / `order` sont mappés en `nested`.**

- Les source fields sont déclarés avec des codes pointés (`views.items`, `views.count`, `views.metadata_code`…) dans la migration `Version20260910120500_Add_Tracker_Session_Source_Field`. Or `SourceField::isNested()` considère comme nested tout code contenant un point, avec le premier segment comme chemin.
- C'est confirmé sur le cluster local : `"views": {"type": "nested", "properties": {"count": long, "items": keyword, "metadata_code": keyword}}`, idem pour `cart` et `order`.
- Une session contient un sous-document par `metadata_code` (produit et catégorie mélangés dans `views`).
- Conséquence : un `significant_terms` sur `views.items` devrait passer par une agrégation `nested`, avec des comptes de premier plan et de fond portant sur les sous-documents et non sur les sessions. Les champs aplatis sont donc **nécessaires**.

**Contrainte de nommage** : les codes des nouveaux champs ne doivent **pas contenir de point**, sinon Gally les mappe à leur tour en nested. `product_view`, `product_cart` et `product_order` donnent bien des keywords multivalués à la racine.

**`entity_code` contient la SKU** (fixtures `tracking_event_documents.json` de `gally-sample-data`, comparées aux `product_documents.json`) :

| Jeu | view | add_to_cart | order | Correspondance avec `id` |
|---|---|---|---|---|
| 00_toolbox | 364/364 | 270/270 | 270/270 | 0 |
| 01_fashion | 407/407 | 231/231 | 231/231 | 0 |
| 02_papershop | 645/645 | 147/147 | 66/66 | 0 |
| default | 42/52 | 21/27 | 6/7 | 0 |

- `entity_code` est toujours une SKU, jamais l'ID interne. L'exemple `Tracker/Example/GraphQl/2_product_view.graphql` utilise aussi une SKU.
- Les écarts du jeu `default` (`VD15`, `VD20`, `VD22`, `VJ06`, `VP14`, `VP16`, `VT15`) sont des produits absents du catalogue de ce jeu : incohérence des fixtures, pas un problème d'identifiant.
- Pour les événements de catégorie, `entity_code` contient le code catégorie (`cat_fio_20`).

**`child_sku`** : les événements `add_to_cart` et `order` acceptent un `child_sku` dans le payload (`EventAddToCartValidator`, `EventOrderValidator`). La convention implicite est : `entity_code` = SKU du produit catalogue (parent), `child_sku` = variante. Le transform alimente `items` avec `entity_code`, donc la co-occurrence se fait au niveau parent, cohérent avec les documents produit. Dans les fixtures, les deux valeurs sont identiques (produits simples) : le cas configurable n'est pas couvert.

### 9.2 `_doc_count` : une session ne compte pas pour 1 (corrigé à l'étape 1)

**Constat.** Le transform OpenSearch écrit dans chaque document de session un champ `_doc_count` égal au nombre d'événements de la session. Aucun code Gally ne l'ajoute : c'est le comportement natif du transform. Pour OpenSearch, ce champ spécial signifie « ce document en représente N » : **toutes les agrégations par bucket** comptent le document N fois, alors que `hits.total` le compte une fois.

Vérifié sur `fashion_fr` après reset : un filtre sur une SKU commandée renvoie 1 session, mais chaque bucket d'un `terms` affiche `doc_count = 14`.

Exemple :

| Session | `product_order` | `_doc_count` |
|---|---|---|
| A | SKU1, SKU2, SKU3 | 14 |
| B | SKU1, SKU4 | 3 |

Filtre `product_order = SKU1` (2 sessions) puis `terms` sur `product_order` :

| Produit | Attendu (sessions) | Renvoyé (avec `_doc_count`) |
|---|---|---|
| SKU1 | 2 | 17 |
| SKU2 | 1 | 14 |
| SKU4 | 1 | 3 |

**Conséquences.**

- `significant_terms` plante : `subsetFreq > subsetSize, in JLHScore`. Le compte d'un produit (gonflé par `_doc_count`) dépasse le nombre de sessions du premier plan (compté en documents réels).
- `min_doc_count` compterait des événements et non des sessions : une seule session très active passerait n'importe quel seuil.
- Les KPI de SearchUsage ne sont pas touchés : ils comptent les sessions avec un `cardinality` sur `session_uid`, pas avec le `doc_count`. Ce contournement n'est pas possible avec `significant_terms`, dont le score repose sur le `doc_count`.

**Correction retenue : une agrégation `_doc_count` dans le transform.** Le transform construit chaque document en deux temps : il pose d'abord ses propres champs (`_doc_count` et `transform._doc_count`), puis un champ par agrégation, au nom de l'agrégation. Une agrégation nommée `_doc_count` qui renvoie toujours 1 écrase donc la valeur posée par le transform :

```php
'_doc_count' => [
    'scripted_metric' => [
        'init_script' => 'state.value = 1;',
        'map_script' => 'state.value = 1;', // un map_script vide fait échouer la recherche du transform
        'combine_script' => 'return 1;',
        'reduce_script' => 'return 1;',
    ],
],
```

Chaque session pèse alors 1 dans les agrégations par bucket. Le champ `transform._doc_count`, un `long` ordinaire sans effet sur les comptages, garde le nombre d'événements de la session.

Validé le 2026-10-29 par un vrai transform sur des index jetables (OpenSearch 2.16) : sessions A (5 événements) et B (3 événements) ayant toutes deux vu SKU1 → documents avec `_doc_count: 1`, `terms` SKU1 = 2 (8 sans correction), `significant_terms` s'exécute sans erreur.

**Limite.** Ce comportement (ordre d'écriture des champs) n'est pas documenté par OpenSearch. Le test `SessionTransformProvisionerTest::testSessionDocumentsWeighOneInBucketAggregations` le vérifie via l'API `_preview` des transforms, qui construit les documents de la même façon : il échouera si une montée de version d'OpenSearch change ce comportement.

**Alternative écartée : un pipeline d'ingestion.** Un pipeline par défaut (`index.default_pipeline`) avec un processeur `remove` sur `_doc_count` fonctionne aussi (validé : les écritures du transform passent par le pipeline). Il repose sur des mécanismes documentés, mais demande de créer le pipeline et de le déclarer aux deux endroits qui créent l'index des sessions (`SessionTransformProvisioner` et `SessionIndexRolloverManager`). C'est la solution de repli si l'agrégation cesse de fonctionner.

### 9.3 Reste à vérifier

- Ce que les connecteurs réels envoient dans `entityCode` pour un produit configurable (parent ou variante). Aucun code d'envoi d'événements trouvé dans `connectors/gally`, `gally-sylius-connector` ni `gally-ts-sdk`.

## 10. Performance

- Les agrégations des trois triplets sont regroupées en une requête multi-agrégations, ou en `_msearch`.
- Les co-occurrences sont mises en cache en mémoire le temps de la requête HTTP, comme dans ElasticSuite. Pas de cache persistant (composant `Cache` de Gally) pour l'instant : les recommandations restent à jour avec les sessions, sans invalidation à gérer. À ajouter seulement si les performances le demandent.
- `maxAge` limite le volume de sessions parcourues.

## 11. Points restant à préciser (non bloquants)

- Où vit la liste d'exclusion des catégories (globale, par localized catalog ou par recommender).
- **TODO fin de développement** : repasser sur les valeurs de co-occurrence (`size`, `min_doc_count`, `maxAge`, boosts) et comparer aux valeurs d'ElasticSuite (section 4.1).
- **TODO cache des règles et groupes de prix (problème préexistant, hors recommender)** : la clé de cache du rule engine (`RuleEngineManager::getRuleCacheKey`, `rule_engine_rule_<localized catalog>_<md5 de la règle>`) ne tient pas compte du groupe de prix (groupe client). Pourtant, le filtre prix généré embarque le `group_id` du `SearchContext` au moment de la traduction (`PriceTypeDefaultFilterInputType`). Une règle portant sur le prix, mise en cache pour le groupe 0, est donc resservie telle quelle au groupe 1. Cela touche les boosts, les catégories virtuelles et le recommender. Pour le recommender, les bornes résolues dépendent déjà du prix de la source dans le bon groupe, mais le `group_id` du filtre reste celui du premier appel. Piste : ajouter le groupe de prix à la clé quand la règle contient un nœud prix (ou toujours). À traiter dans un ticket séparé.
- **Fait (sauf la prévisualisation sur les données d'exemple) : tests E2E de l'écran des recommenders** (`front/e2e/.../recommenders/autoRecommender.spec.ts`, complété le 2026-12-11). Le test couvre :
  - les colonnes de la grille ;
  - l'absence des opérateurs relatifs dans la `sourceRule` ;
  - l'activation des blocs co-occurrence et similarité ;
  - une règle de similarité avec `same as` sans valeur et `higher than` avec un % ;
  - le pourcentage de `lower than` : à 100, l'erreur s'affiche et l'enregistrement est bloqué ;
  - l'apparition de la règle de boost quand on active le boost ;
  - la saisie complète du boost de similarité (règle `same as`, modèle « Proportional to an attribute value », attribut, impact, scale factor), son enregistrement et sa relecture ;
  - la prévisualisation (SKU inconnue, puis un produit avec ses origines), et le message « Complete the similarity boost configuration » tant que la configuration du modèle est incomplète.

  Les helpers de règles sont dans `front/e2e/src/helper/rulesManager.ts`. Les champs du modèle « attribute value » ont des test ids (`sourceField`, `scaleFactor`, gally-admin `ProportionalToAttributes`), sauf les boutons radio de l'impact, trouvés par leur libellé. **Reste** : la prévisualisation de l'E2E porte sur le catalogue Luma, à revoir après le renommage `is_assigned` et l'alignement des données d'exemple (TODO suivante).
- **TODO sens de `is_parent` : contrat à fixer et connecteurs à aligner (décision du 2026-11-17)** :
  - **Constat** : dans ElasticSuite, `is_parent` vaut `true` quand le marchand a lui-même placé le produit dans la catégorie, et `false` quand la catégorie a été ajoutée automatiquement (catégorie ancre parente, ligne de catégorie virtuelle). La valeur vient de la table des affectations de Magento (`catalog_category_product`, via `catalog_category_product_index`) : elle est fiable. Dans Gally, aucun code ni aucune documentation ne définit ce champ, et seul le recommender le lit (« même catégorie »). Les connecteurs et les données d'exemple l'utilisent dans des sens différents : Shopware envoie `true` pour les catégories parentes (`!directe`), Sylius envoie « la catégorie a des enfants » (`hasChildren()`), les données d'exemple 00_toolbox, 01_fashion et 02_papershop mettent la catégorie directe à `false` et ses ancêtres à `true`, les données Luma (default) mettent tout à `true`.
  - **Choix** : on reprend la logique d'ElasticSuite, puisque Gally en est issu. `is_parent: true` = affectation directe par le marchand ; « même catégorie » prend ces catégories, sans les racines ni les virtuelles (gally-premium `1c2e0bc`). La déduction à partir de l'arbre des catégories a été écartée : elle devine l'intention du marchand et se trompe, par exemple pour un produit placé à la fois dans une catégorie et dans une de ses sous-catégories.
  - **Ce que ça implique (développements annexes, hors recommender)** :
    - documenter ce sens comme contrat de l'API d'indexation (wiki Gally, format du champ `category`) ;
    - connecteur Shopware : inverser la valeur (`is_parent` = la catégorie fait partie de `$product->getCategories()`) ;
    - connecteur Sylius : `is_parent` = le taxon fait partie de `$product->getTaxons()`, au lieu de `hasChildren()` ; sur la branche 2.3.x, qui envoie aussi les ancêtres, ceux-ci passent à `false` ;
    - données d'exemple (`gally-sample-data`) : inverser 00_toolbox, 01_fashion et 02_papershop ; vérifier Luma (default), où tout est à `true`. **01_fashion est fait** pour la démo du 2026-11-19 (branche `feat-1214334-BehavioralRecommender` de gally-sample-data) ;
    - tant que ce n'est pas fait, « même catégorie » ne trouve pas les bonnes catégories avec Shopware, Sylius et ces trois catalogues d'exemple (catégories parentes au lieu des directes, ou aucune) ;
    - un futur connecteur Magento pourra reprendre la valeur de l'index Magento telle quelle.
  - **Décisions de l'équipe (2026-11-18), à mettre en œuvre** :
    - **renommer `is_parent` en `is_assigned`** : `is_parent` n'est pas assez parlant et disparaît. `is_assigned: true` = le marchand a placé le produit dans la catégorie (même sens qu'`is_parent` dans ElasticSuite). Impacts : mapping et type d'attribut dans gally-standard (`IndexRepository`, `CategorySourceFieldConverter`, `CategoryAttribute`), `RelativeRuleResolver` et ses fixtures et tests, connecteurs (Shopware, Sylius), données d'exemple, wiki. Les développements annexes listés ci-dessus portent donc sur `is_assigned`. Prévoir la transition pour les index existants et les connecteurs qui envoient encore `is_parent` (réindexation, note de version).
- **Fait : disparition de `targetRule` (reprise des recommenders existants, renommage, données d'exemple ; décision du 2026-12-07)** : avec la conception par blocs, la `targetRule` n'était plus la règle des produits recommandés, mais le filtre des produits co-occurrents. Un recommender existant (bundle publié en 2.3.1), qui n'avait qu'une `targetRule`, ne renvoyait plus rien sans co-occurrence. La `targetRule` disparaît :
  - la colonne `target_rule` est renommée en `similarity_rule` dans `Version20261030100000`, qui n'est dans aucune release : les recommenders existants gardent leur règle comme règle de similarité, avec la similarité activée, et renvoient les mêmes produits qu'en 2.3.1. La co-occurrence reste désactivée tant que le marchand ne l'active pas. Le `down()` remet la colonne `target_rule` ;
  - le filtre du bloc co-occurrence est un nouveau champ, `coOccurrenceFilterRule` (colonne `co_occurrence_filter_rule`, libellé « Filter products »). Sans filtre, tous les produits co-occurrents sont recommandés ;
  - les recommenders des données d'exemple (00_toolbox, 01_fashion, 02_papershop) passent de `targetRule` à `similarityRule`, avec la similarité activée ;
  - **rupture d'API**, non mentionnée dans les notes de version (décision du 2026-12-07 : ces API servent au back-office, que les clients ne modifient pas) : le champ `targetRule` disparaît de l'API REST et GraphQL, remplacé par `similarityRule` et `coOccurrenceFilterRule`. La constante `RecommenderManager::PRODUCT_TARGET_RULE_QUERIES` devient `PRODUCT_RULE_QUERIES`, et l'agrégation `target_rules` devient `recommendation_rules` ;
  - les bases qui ont déjà joué l'ancienne version de `Version20261030100000` (environnements de dev de la branche) doivent être recréées.
- **Sans objet : procédure de déploiement et notes de version (décision du 2026-12-07)** :
  - Sessions : l'agrégation des sessions par transform (gally-standard `5eac540c`) et la commande `gally:tracker:transform-status` ne sont dans aucune release (ni 2.3.0 ni 2.3.1). Les champs `product_*` et la correction de `_doc_count` (section 9.2) partiront dans la même release que le transform : il n'y a pas d'index de sessions à migrer. Les environnements de dev et de démo qui ont tourné avec le transform de `main` se recréent avec `make fixtures_load`. **Attention** si une release sort de `main` avant le merge de la branche : le transform partirait sans ces corrections, et il faudrait alors reconstruire les sessions (`--recreate` ne suffit pas : il ignore les transforms sains et réutilise l'index de sessions existant).
  - Notes de version : pas de mention des ruptures de compatibilité. L'API du recommender (`targetRule`) sert au back-office, que les clients ne modifient pas. La nouvelle signature de `BoostModelInterface::getFunction` (`getFunction(ContainerConfigurationInterface, BoostConfigInterface)`, gally-premium `6fb0f0f`) n'est pas mentionnée non plus.
- **TODO validation des opérateurs des règles (problème préexistant, hors recommender)** : les règles des boosts (`conditionRule`) et des catégories virtuelles ne sont validées que comme du JSON, sans contrôle des opérateurs. Une règle contenant un opérateur inconnu du rule engine pour le type d'attribut (par exemple un opérateur relatif `same_as`, réservé au recommender, envoyé directement par l'API) est acceptée. À la recherche, `AttributeRule` lève une exception, que `RuleEngineManager::transformRuleToGallyFilters` intercepte en renvoyant une requête « tous les produits ». Le back-office n'expose pas ces opérateurs hors du contexte `recommender`, donc seul un appel direct à l'API est concerné. Piste : un contrôle générique dans gally-standard qui refuse à l'enregistrement tout opérateur non supporté pour le type d'attribut, dans le contexte de la règle (le recommender le fait déjà pour sa `sourceRule`, validateur `SourceRule`). À traiter dans un ticket séparé.
- **TODO remettre en question les champs `product_view`, `product_cart` et `product_order`** (étape 1, gally-standard `57da0d44`, section 9.1) : ils ont été ajoutés parce que `views` / `cart` / `order` sont mappés en `nested`, ce qui empêche un `significant_terms` qui compte des sessions. Ils dupliquent cependant les SKU déjà présentes dans ces structures et ajoutent trois source fields et une migration. Étudier les alternatives avant de figer le modèle : faire évoluer la structure existante pour qu'elle ne soit plus nested (impact sur SearchUsage et les KPI), ou une autre façon de compter les sessions à partir des sous-documents. Garder les champs plats si aucune alternative ne tient.
- **TODO présentation de la configuration de co-occurrence** (gally-premium `795767a`, `gally_configuration.yaml`) : les 10 paramètres (`max_age`, puis `boost`, `size` et `min_doc_count` pour chaque événement) s'affichent en une liste plate de champs numériques, ce qui est brut. Revoir la présentation : un regroupement par événement (commande, ajout panier, vue produit), par exemple un tableau événement × paramètre ou un sous-groupe par événement ; des libellés et des infobulles plus parlants (rôle du boost, de la `size` et du `min_doc_count`) ; et l'affichage des valeurs par défaut.
- **TODO cache persistant des recommandations (à valider : ce cache n'est peut-être pas suffisant)** : aujourd'hui, seules les co-occurrences sont mises en cache, en mémoire et le temps de la requête HTTP (`CoOccurrence::$cache`), comme dans ElasticSuite (section 10). Chaque appel relance donc les `significant_terms` sur l'index des sessions, plus les requêtes catalogue. Le composant `Cache` de Gally (`CacheManagerInterface::get` avec tags et TTL, `clearTags`) est déjà utilisé ailleurs (métadonnées, tri, spellchecker, règles traduites).
  - **Niveau 1, cache des co-occurrences (piste retenue)** : mettre en cache le résultat de `CoOccurrence::getCoOccurrences()`, soit les SKU par événement. C'est la partie la plus coûteuse (un `significant_terms` sur tout l'index des sessions) et la plus simple : il suffit de remplacer le cache mémoire par `cacheManager->get()`. Clé : SKU source, localized catalog et valeurs de configuration de co-occurrence (`size`, `min_doc_count`, `max_age`). **Pas d'invalidation explicite, on compte sur le TTL** :
    - sessions : elles évoluent en continu, on accepte un retard au plus égal au TTL. Sur 90 jours d'historique, l'effet sur les `significant_terms` est faible ;
    - configuration : ses valeurs sont dans la clé, donc un changement donne une nouvelle clé et l'ancienne entrée expire toute seule ;
    - indexation des produits : **aucun impact**, le cache ne contient que des SKU. Le statut, le stock, le prix et l'existence des produits sont filtrés ensuite par la requête catalogue, qui n'est pas mise en cache ;
    - sauvegarde d'un recommender : **pas d'invalidation nécessaire**. Les co-occurrences ne dépendent d'aucun recommender (paramètres communs). Les règles, les toggles, les dates, la priorité, les catalogues et les types s'appliquent dans la requête catalogue : la recommandation suivante et la prévisualisation les prennent tout de suite en compte.
    - Limite : un TTL long retarde l'apparition des nouvelles associations, par exemple pour un produit qui vient d'être lancé. Piste : un TTL configurable dans le groupe co-occurrence, 1 h par défaut.
  - **Niveau 2, cache des recommandations finales (écarté pour l'instant)** : le résultat dépend des produits (stock, prix, statut, attributs des règles, ajouts et suppressions), du document source (règles relatives), des recommenders, du groupe de prix, de la référence de localisation et des sessions. On ne peut pas taguer par produit, puisque n'importe quel produit qui se met à correspondre à une règle change le résultat. Il faudrait donc vider un tag global à chaque bulk produit (`AfterBulkIndexEvent`, `AfterInstallIndexEvent` et `AfterBulkDeleteIndexEvent`, sur le modèle d'`InvalidateSpellingTypeCache`), plus à chaque sauvegarde de recommender. Avec des mises à jour de stock continues, le cache serait vidé presque en permanence. Et sans invalidation, il renverrait des produits en rupture ou à un prix périmé.
  - **Point ouvert** : le niveau 1 ne supprime pas les requêtes catalogue (bloc co-occurrence, puis une requête par recommender pour la similarité, pour chaque SKU source). Il faut mesurer sur un vrai catalogue si ce cache suffit, avant d'envisager un cache plus large (niveau 2 avec un TTL court, ou cache HTTP côté front ou proxy).
  - Pour comparaison, ElasticSuite ne propose que le cache pleine page de ses blocs Ajax (`performance/enable_fpc`, désactivé par défaut, TTL 3600 s). Il prévient que ce cache ne garantit plus l'exclusion des produits déjà au panier ou déjà achetés.
- **Fait : validation du pourcentage des opérateurs « supérieur / inférieur au produit source » (décision du 2026-12-07)** : le pourcentage facultatif n'était validé ni dans le front ni côté API. Un pourcentage négatif était accepté puis ignoré sans prévenir (`RelativeRuleResolver::getComparisonNode` n'applique que `> 0`), et pour « inférieur au produit source », une valeur à partir de 100 % donnait un plancher nul ou négatif, donc aucun effet (150 % sur 59,90 € donne un plancher à −29,95 €). Désormais :
  - API (gally-premium, validateur `RelativePercentage` du recommender) : dans la `coOccurrenceFilterRule`, la `similarityRule` et la `similarityBoostRule`, le pourcentage doit être un nombre positif ou nul, et inférieur à 100 pour « inférieur au produit source » ;
  - front (gally-admin, éditeur de règles) : le champ refuse une valeur à partir de 100 pour « inférieur au produit source » et bloque l'enregistrement. Un pourcentage négatif ne peut pas être saisi (le champ numérique supprime le signe) ;
  - « supérieur au produit source » garde les valeurs au-delà de 100 %, qui ont un sens (jusqu'à 2,5 fois le prix pour 150 %) : pas de maximum.
- **Fait : erreur interne de la prévisualisation quand on change le modèle du boost** (gally-admin, commit de la prévisualisation) : passer le modèle du boost de similarité de « constant score » à « attribute value » (ou l'inverse) relançait la prévisualisation avant que la configuration du nouveau modèle soit remplie, et l'API répondait « Internal server error ». Comme la prévisualisation des boosts (`PreviewGridBoostConfiguration`), la prévisualisation du recommender n'est plus lancée tant que la configuration du modèle est incomplète, et affiche « Complétez la configuration du boost de similarité ». Le masquage de l'erreur côté API reste, voir la TODO suivante.
- **TODO erreurs de validation masquées dans les prévisualisations (problème préexistant, hors recommender)** : `BoostPreviewResolver` et `RecommenderPreviewResolver` signalent une erreur de validation par une `InvalidArgumentException`, que GraphQL masque en « Internal server error » (le vrai message n'est que dans le `debugMessage`). Les deux fronts évitent le cas en ne lançant pas la prévisualisation d'une configuration incomplète, mais toute autre erreur de validation reste illisible. Piste : une exception visible du client (erreur de validation API Platform ou exception `ClientAware`) dans les deux resolvers, et un test qui vérifie le message. À traiter dans un ticket séparé.
- **TODO filtre des produits co-occurrents (`coOccurrenceFilterRule`)** : la fonctionnalité n'est pas considérée comme terminée. Le champ « Filter products » a été caché dans le formulaire pour la démo du 2026-11-19 (modification locale, non commitée). Avant de le réafficher, préciser ce qui manque (libellé, aide, cas d'usage, interaction avec la similarité) et décider s'il reste par recommender.
- **TODO choix des événements de co-occurrence par recommender** : les poids commande / panier / vue sont communs au catalogue. Un related (produits comparés, vues) et un cross-sell (produits achetés ensemble, commandes) reçoivent donc le même bloc co-occurrence. Sans filtre, le related remonte des accessoires achetés avec le produit, et le cross-sell remonte des produits comparés ou des achats sans rapport (cas de la montre dans la démo). ElasticSuite distingue les deux par le type d'événement. Lié à la phase 2 (triplets par recommender, section 12).
- **TODO transforms des sessions après un rechargement complet** : après `make fixtures_load`, OpenSearch peut dépasser son seuil mémoire (« jvm usage threshold [85] ») et les transforms de sessions passent en `failed`. Les sessions restent vides et la co-occurrence ne renvoie rien, sans erreur visible. Contournement : `gally:tracker:transform-status --recreate`. Piste : relancer automatiquement les transforms en échec (cron ou en fin de chargement des fixtures), et signaler cet état dans l'admin.
- **TODO ordre de la similarité à score égal** : sans boost, tous les candidats de la similarité ont le même score, et l'ordre ne mélange pas les familles (dans la démo, le cross-sell « sandales, sacs, bijoux » ne propose que des sandales). Piste : un tri secondaire, ou une diversification par catégorie.

## 12. Hors périmètre MVP (phase 2)

- Triplets configurables par recommender (migration vers un JSON ou une entité enfant).
- Presets de règles à la création d'un recommender.
- Détail des scores dans la prévisualisation.
- Signaux `view → search_query` et `view → category_view`.
- Co-occurrence à deux sauts (via les produits similaires).
- Pondération par le score `significant_terms`.
- Exclusion des produits déjà achetés (demande `session_vid` dans l'API).
- Répartition équilibrée par article du panier pour le cross-sell.
- Recommandations personnalisées par visiteur.

## Annexe : ce qui est repris d'ElasticSuite

| Élément ES | Devenir dans Gally |
|---|---|
| `CoOccurrence` (`significant_terms` sur les sessions) | Repris (logique) |
| Filtre de session « contient le produit source » (`getSessionFilter`) | Repris, sur les champs `product_*` ; la source peut être une liste de SKU (terms), comme dans `SimilarProductCoOccurrenceQuery` |
| Filtre d'âge sur la fin de session | Repris, sur `end_time` |
| Arrière-plan = index entier (pas de `background_filter`) | Repris |
| Score `significant_terms` ignoré, seule la liste compte | Repris (pondération par le score en phase 2) |
| Exclusion du produit source (`array_diff`) | Repris |
| Erreur OpenSearch → liste vide (`catch`) | Repris, avec un log |
| Cache en mémoire par jeu d'arguments, le temps de la requête | Repris tel quel |
| Algorithme de score GND (défaut de `SignificantTerm`) | Repris (même défaut dans le `SignificantTerms` de Gally) |
| Bucket `__other_docs` ignoré | Repris |
| Triplets `orderRelated` (10) / `addToCartRelated` (5) | Repris, avec en plus `view → view` (2) ; une requête multi-agrégations au lieu d'une requête par triplet |
| `min_doc_count`, `maxAge` (`CoOccurrencePlugin`), `size` | Repris en configuration, par triplet, avec d'autres valeurs de départ (section 4.1) |
| Identifiants produit (`entity_id`) | Remplacés par la SKU |
| Co-occurrents utilisés comme « like » d'un More Like This (`includeOriginalDocs`) | Remplacé par un `terms` sur la SKU : seuls les produits co-occurrents sont renvoyés |
| Co-occurrence à deux sauts (`orderSimilarRelated`, `addToCartSimilarRelated`) | Phase 2 |
| Restriction aux événements de l'entreprise (B2B, `restrict_to_company`) | Non repris : pas de B2B dans Gally |
| `Upsell\SearchQuery\Category`, `HigherPrice` | Remplacés par les opérateurs relatifs |
| `ManualProducts`, `ItemProvider` (liens manuels) | Remplacés par le rule engine |
| More Like This (similarité) | Remplacé par la similarité par règles |
| `behavior` (manuel / auto / mixte) | Remplacé par les deux blocs (co-occurrence puis règles) |
| Blocs, layout, AJAX, FPC | Non repris (spécifique Magento) |
