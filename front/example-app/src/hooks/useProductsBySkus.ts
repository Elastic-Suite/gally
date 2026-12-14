import { useEffect, useState } from 'react'
import { useCatalog } from '../contexts/CatalogContext'
import { getSearchManager } from '../sdk'
import { productFields, type SearchDocument } from '../sdk/fields'

// The products named by a list of SKUs, in that list's order. The blog article page uses it for
// its "Dans cet article" strip (docs/specs/feature-blog-cross-sell.md).
//
// Not useSearch: that hook always fetches, and an empty filter would return the whole catalogue.
// This one does nothing without SKUs. Search returns by relevance, so the result is put back in
// the caller's order; SKUs the catalogue does not have are dropped.
export function useProductsBySkus(skus: string[]) {
  const { categories, selectedCatalog, selectedLocalizedCatalog } = useCatalog()
  // Kept with the query it answers, so a stale result is never shown and the effect never has to
  // clear the state itself.
  const [result, setResult] = useState<{
    key: string
    products: SearchDocument[]
  }>({ key: '', products: [] })

  // Joined, so a new array with the same contents does not refetch on every render.
  const skusKey = Array.from(new Set(skus.filter(Boolean))).join(',')
  const localizedCatalog = selectedLocalizedCatalog?.code
  const catalogCode = selectedCatalog?.code ?? ''
  // A product_catalog browse of the root category, as Homepage.tsx does: an empty search makes
  // the SDK ask for product_catalog, which needs a category. Every product sits under the root.
  const rootCategory = categories.length > 0 ? categories[0].id : ''
  const key = `${localizedCatalog}|${skusKey}`

  useEffect(() => {
    if (!localizedCatalog || !skusKey || !rootCategory) return
    const wanted = skusKey.split(',')
    let cancelled = false
    ;(async () => {
      try {
        const response = await getSearchManager().search({
          localizedCatalog,
          metadata: 'product',
          // No '*' search: it is searched as a word and matches nothing (measured: 0 results;
          // docs/sdk-reference.md warns against it). Root category plus the filter returns
          // exactly the SKUs.
          categoryId: rootCategory,
          currentPage: 1,
          pageSize: wanted.length,
          isAutocomplete: false,
          selectedFields: productFields(catalogCode),
          filters: [{ sku: { in: wanted } }],
        })
        if (cancelled) return
        const bySku = new Map(
          response.getCollection().map((p) => [String(p.sku), p])
        )
        setResult({
          key,
          products: wanted
            .map((sku) => bySku.get(sku))
            .filter((p): p is SearchDocument => Boolean(p)),
        })
      } catch {
        // A missing strip is better than a broken article: the caller hides it on [].
        if (!cancelled) setResult({ key, products: [] })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [localizedCatalog, catalogCode, rootCategory, skusKey, key])

  return { products: result.key === key && skusKey ? result.products : [] }
}
