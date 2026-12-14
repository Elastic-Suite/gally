import { useCallback, useEffect, useRef, useState } from 'react'
import { getSearchManager } from '../sdk'
import { useCatalog } from '../contexts/CatalogContext'
import {
  productFields,
  SearchDocument,
  SearchFilter,
  TermSuggestion,
} from '../sdk/fields'
import type { AppliedSort, ServerSearchResult } from '../sdk/server'
import type { Aggregation } from '@elastic-suite/gally-sdk'

interface SearchOptions {
  searchQuery?: string
  categoryCode?: string
  filters?: SearchFilter[]
  sortField?: string
  sortDirection?: 'asc' | 'desc'
  pageSize?: number
  currentPage?: number
  isAutocomplete?: boolean
  // Overrides the field selection for callers that need more than the grid does — the PDP
  // passes PRODUCT_DETAIL_FIELDS. Whoever overrides it MUST match the selection its server
  // pre-fetch used, or the post-hydration refetch changes the page under the user; see
  // ../sdk/fields.ts.
  selectedFields?: string[]
  // Data already fetched on the server for this exact query (Phase 3). When present the
  // hook seeds itself from it and skips the mount fetch, so the page a crawler reads and
  // the page a user sees are produced by one request, not two — and the loading skeleton
  // never flashes. A seed arriving later for a query not yet shown (a route re-navigating
  // to itself with a different `?q=`) is adopted the same way. Any option change with no
  // matching seed still refetches normally.
  initialData?: ServerSearchResult
}

interface SearchResult {
  products: SearchDocument[]
  total: number
  currentPage: number
  pageCount: number
  aggregations: Aggregation[]
  termSuggestions?: TermSuggestion[]
  appliedSort?: AppliedSort
  loading: boolean
  error: string | null
}

// The option subset that determines the result set. Must cover every option the fetch
// effect keys off, or a changed query would be mistaken for the server-fetched one.
function searchKey(o: SearchOptions): string {
  return JSON.stringify([
    o.searchQuery,
    o.categoryCode,
    o.currentPage,
    o.sortField,
    o.sortDirection,
    o.pageSize,
    o.filters,
  ])
}

export function useSearch(options: SearchOptions) {
  const { selectedLocalizedCatalog, selectedCatalog } = useCatalog()
  const [result, setResult] = useState<SearchResult>(() =>
    options.initialData
      ? {
          ...options.initialData,
          currentPage: options.currentPage ?? 1,
          // Already settled — the server did this request.
          loading: false,
          error: null,
        }
      : {
          products: [],
          total: 0,
          currentPage: 1,
          pageCount: 0,
          aggregations: [],
          // `true`, not `false`: a search is always kicked off on mount, and until the
          // catalog context resolves `doSearch` early-returns without touching this. Starting
          // at `false` advertised "settled, zero results" before anything had been requested,
          // which made empty states (the facet sidebar's, the results list's) flash first.
          // Matches useCms, which already starts loading.
          loading: true,
          error: null,
        }
  )

  // Identifies WHICH query the server-supplied initialData belongs to, rather than just
  // "skip the next fetch". A one-shot flag is wrong twice over: StrictMode double-invokes
  // effects in dev, so the second pass would refetch and flash a skeleton over data we
  // already had; and it says nothing about whether the current options still match what
  // the server fetched. Cleared the moment the query moves off that first one, so
  // navigating away and back refetches instead of redisplaying stale seeded results.
  const serverFetchedKey = useRef<string | null>(
    options.initialData ? searchKey(options) : null
  )

  const optionsRef = useRef(options)
  optionsRef.current = options

  const doSearch = useCallback(async () => {
    if (!selectedLocalizedCatalog) return
    const hasCategory = Boolean(optionsRef.current.categoryCode)
    const { searchQuery } = optionsRef.current
    // No query and no category: nothing to ask. An empty query makes the SDK send
    // product_catalog, which fails without a category, and '*' is searched as a word and
    // returns 0 (measured). Callers browse the root category instead; the homepage reaches
    // this only before it has one. Same end state as the old '*' request, without the request.
    if (!hasCategory && !searchQuery) {
      setResult((prev) => ({
        ...prev,
        products: [],
        total: 0,
        pageCount: 0,
        loading: false,
        error: null,
      }))
      return
    }
    setResult((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const sm = getSearchManager()
      const effectiveQuery = searchQuery || undefined
      const response = await sm.search({
        localizedCatalog: selectedLocalizedCatalog.code,
        metadata: 'product',
        searchQuery: effectiveQuery,
        currentPage: optionsRef.current.currentPage ?? 1,
        pageSize: optionsRef.current.pageSize ?? 20,
        isAutocomplete: optionsRef.current.isAutocomplete ?? false,
        selectedFields:
          optionsRef.current.selectedFields ??
          productFields(selectedCatalog?.code ?? ''),
        filters: optionsRef.current.filters ?? [],
        categoryId: optionsRef.current.categoryCode,
        sortField: optionsRef.current.sortField,
        sortDirection: optionsRef.current.sortDirection,
      })

      setResult({
        products: response.getCollection(),
        total: response.getTotalCount(),
        currentPage: optionsRef.current.currentPage ?? 1,
        pageCount: response.getLastPage(),
        aggregations: response.getAggregations(),
        termSuggestions: response.getTermSuggestions(),
        appliedSort: {
          field: response.getSortField(),
          direction: response.getSortDirection(),
        },
        loading: false,
        error: null,
      })
    } catch (e: unknown) {
      setResult((prev) => ({
        ...prev,
        loading: false,
        error: (e as Error).message || 'Search failed',
      }))
    }
  }, [selectedLocalizedCatalog, selectedCatalog])

  useEffect(() => {
    const key = searchKey(optionsRef.current)
    // Already showing exactly this query's server-fetched data.
    if (serverFetchedKey.current === key) return
    // A *new* seed for a query we have not shown yet. This is /search re-navigating to
    // itself with a different `?q=`: the route's Server Component runs again and passes
    // fresh initialData, but this component never unmounted, so the useState initializer
    // above cannot pick it up. Without this branch the seed would be ignored and the
    // query refetched from the browser — a second identical request, behind a skeleton.
    // The caller only passes initialData while the view matches it (isServerFetchedView),
    // so if it is here it belongs to these options.
    if (optionsRef.current.initialData) {
      serverFetchedKey.current = key
      setResult({
        ...optionsRef.current.initialData,
        currentPage: optionsRef.current.currentPage ?? 1,
        loading: false,
        error: null,
      })
      return
    }
    serverFetchedKey.current = null
    doSearch()
  }, [
    doSearch,
    options.searchQuery,
    options.categoryCode,
    options.currentPage,
    options.sortField,
    options.sortDirection,
    options.pageSize,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    JSON.stringify(options.filters),
  ])

  // Fetches the full option list for one facet field, bypassing the backend's
  // default ~10-option truncation (aggregation.hasMore). Used by the facet
  // sidebar's "Show more" action, and by its search box: optionSearch keeps
  // only the options whose label contains that text (matched server-side).
  const viewMoreOptions = useCallback(
    async (field: string, optionSearch?: string) => {
      if (!selectedLocalizedCatalog) return []
      const sm = getSearchManager()
      const hasCategory = Boolean(optionsRef.current.categoryCode)
      const { searchQuery } = optionsRef.current
      // Same rule as doSearch: no query and no category means no listing, so no options.
      if (!hasCategory && !searchQuery) return []
      const effectiveQuery = searchQuery || undefined
      try {
        return await sm.viewMoreProductFilterOption(
          {
            localizedCatalog: selectedLocalizedCatalog.code,
            metadata: 'product',
            searchQuery: effectiveQuery,
            filters: optionsRef.current.filters ?? [],
            categoryId: optionsRef.current.categoryCode,
            isAutocomplete: false,
            selectedFields: [],
            currentPage: 1,
            pageSize: 1,
          },
          field,
          optionSearch
        )
      } catch {
        return []
      }
    },
    [selectedLocalizedCatalog]
  )

  return { ...result, refetch: doSearch, viewMoreOptions }
}

export function useAutocomplete() {
  const { selectedLocalizedCatalog, selectedCatalog } = useCatalog()
  const [results, setResults] = useState<SearchDocument[]>([])
  // Aggregations on an autocomplete request are NOT the facet configuration —
  // the backend builds them from the source fields flagged "Displayed in
  // autocomplete" (isUsedInAutocomplete), see AutocompleteSourceFields.php.
  // Whatever comes back is what the merchandiser flagged; the front doesn't pick.
  const [aggregations, setAggregations] = useState<Aggregation[]>([])
  const [termSuggestions, setTermSuggestions] = useState<TermSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )

  const search = useCallback(
    (query: string) => {
      if (debounceRef.current) clearTimeout(debounceRef.current)

      if (!query || query.length < 2 || !selectedLocalizedCatalog) {
        setResults([])
        setAggregations([])
        // Deleting back down to one character must drop the terms too — otherwise the
        // previous query's suggestions stay on screen with nothing they belong to.
        setTermSuggestions([])
        return
      }

      debounceRef.current = setTimeout(async () => {
        setLoading(true)
        try {
          const sm = getSearchManager()
          const response = await sm.search({
            localizedCatalog: selectedLocalizedCatalog.code,
            metadata: 'product',
            searchQuery: query,
            isAutocomplete: true,
            pageSize: 8,
            currentPage: 1,
            selectedFields: productFields(selectedCatalog?.code ?? ''),
            filters: [],
          })
          setResults(response.getCollection())
          setAggregations(response.getAggregations())
          setTermSuggestions(response.getTermSuggestions())
        } catch {
          setResults([])
          setAggregations([])
          setTermSuggestions([])
        } finally {
          setLoading(false)
        }
      }, 300)
    },
    [selectedLocalizedCatalog, selectedCatalog]
  )

  const clear = useCallback(() => {
    setResults([])
    setAggregations([])
    setTermSuggestions([])
  }, [])

  return { results, aggregations, termSuggestions, loading, search, clear }
}
