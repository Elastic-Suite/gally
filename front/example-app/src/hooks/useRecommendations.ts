import { useEffect, useState } from 'react'
import { useCatalog } from '../contexts/CatalogContext'
import {
  fetchProductRecommendations,
  type RecommendationType,
} from '../sdk/recommendations'
import type { SearchDocument } from '../sdk/fields'

// Recommendations for a set of seed SKUs, tried in order: the first type that returns anything
// wins. The PDP asks for related products and falls back to cross-sell, for catalogues whose
// related-product rules do not cover every product.
export function useRecommendations(
  types: RecommendationType[],
  skus: string[],
  count: number,
  // The recommender reads the seed SKUs in order: the first one with a rule fills the strip. By
  // default they are sorted, so the same set gives the same strip (the cart relies on this).
  // `keepOrder` sends them as given, for a caller whose order means something: a blog article
  // lists its main product first (docs/specs/feature-blog-cross-sell.md).
  { keepOrder = false }: { keepOrder?: boolean } = {}
) {
  const { selectedCatalog, selectedLocalizedCatalog } = useCatalog()
  const [products, setProducts] = useState<SearchDocument[]>([])
  const [loading, setLoading] = useState(false)

  // Joined keys, so a new array with the same contents does not refetch on every render.
  const typesKey = types.join(',')
  const uniqueSkus = Array.from(new Set(skus))
  const skusKey = (keepOrder ? uniqueSkus : uniqueSkus.sort()).join(',')
  const localizedCatalog = selectedLocalizedCatalog?.code
  const catalogCode = selectedCatalog?.code ?? ''

  useEffect(() => {
    if (!localizedCatalog || !skusKey) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the previous list when there is nothing left to fetch for
      setProducts([])
      return
    }
    let cancelled = false
    setLoading(true)
    ;(async () => {
      let found: SearchDocument[] = []
      for (const type of typesKey.split(',') as RecommendationType[]) {
        found = await fetchProductRecommendations(
          localizedCatalog,
          catalogCode,
          type,
          skusKey.split(','),
          count
        )
        if (cancelled || found.length > 0) break
      }
      if (cancelled) return
      setProducts(found)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [localizedCatalog, catalogCode, typesKey, skusKey, count])

  return { products, loading }
}
