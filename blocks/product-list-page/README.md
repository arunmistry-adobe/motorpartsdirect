# Product List Page Block

## Overview

The Product List Page block powers search and category listing pages using the storefront-product-discovery dropin. It renders faceted search results with sort, filters, pagination, product cards (with add-to-cart and wishlist), and keeps the URL in sync with search state. The block supports two modes: **search page** (full-text search with optional filters) and **category page** (products in a category, optionally filtered).

## Configuration Options

Block configuration is read via `readBlockConfig(block)`.

| Option   | Effect |
|----------|--------|
| `urlpath` | When set, the block runs in **category page** mode: it filters by `categoryPath` and shows all products in that category. When absent, the block runs in **search page** mode and uses the `q` URL parameter as the search phrase. The value is also stored on the block as `data-urlpath` for use by other blocks (e.g. enrichment). |
| `pageSize` | Number of products per page. Defaults to `9` if not set or invalid. |

## Integration

### URL Parameters

Search state is read from and written to the URL by this project (see `search-url.js`). The dropin does not parse the URL.

| Parameter | Description |
|-----------|-------------|
| `q`       | Search phrase (search page only). |
| `page`    | Current page number (1-based). |
| `sort`    | Sort spec: comma-separated `attribute_DIRECTION` (e.g. `price_ASC,name_DESC`). |
| `filter`  | Filters: pipe-separated segments. Each segment is `attribute:value`; multiple values for the same attribute use multiple segments (e.g. `categories:val1\|categories:val2`). Supports `in` (single/multi-value) and numeric `range` (e.g. `price:0-100`). |

On load, the block normalizes the URL (e.g. filter format) with `replaceState`. After each search result, it updates the URL with `pushState` so the address bar reflects the current request.

### Events

#### Event Listeners

- `events.on('search/result', callback, { eager: true })` – Runs before the block re-renders. Updates empty-state class, result count text, and the facets button’s filter count.
- `events.on('search/result', callback, { eager: false })` – Runs after the block is rendered. Writes the search request (phrase, page, sort, filter) to the URL and calls `history.pushState`.

The block does not emit events; it calls the dropin’s `search()` API and reacts to `search/result`.

### Local Storage

This block does not use localStorage.

## Behavior Patterns

### Page Modes

- **Category page** (`config.urlpath` set): Initial search uses an empty phrase, `categoryPath` filter, visibility filter, and any sort/filter from the URL. Products are scoped to the category.
- **Search page** (no `urlpath`): Initial search uses `q` as the phrase, visibility filter, and sort/filter from the URL.

A visibility filter `{ attribute: 'visibility', in: ['Search', 'Catalog, Search'] }` is always added to the request; it is not persisted in the URL but is included when syncing the URL after each result.

### User Interaction Flows

1. **Initial load**: Block reads URL via `getSearchStateFromUrl`, normalizes the URL, then calls `search()` with phrase, page, sort, and filter (including visibility and, on category pages, categoryPath).
2. **Sort change**: User changes sort via SortBy; dropin calls `search()` with updated sort; block receives `search/result` and updates the URL.
3. **Filter change**: User toggles facets; dropin calls `search()` with updated filter; block updates result count and URL.
4. **Pagination**: User changes page; dropin calls `search()` with new page; block scrolls to top and URL is updated.
5. **Add to cart / wishlist**: Product cards include add-to-cart and wishlist actions; cart and wishlist behavior are handled by their respective dropins. For simple products, the add-to-cart button is disabled when `product.inStock` is falsy. Complex products always link to the PDP where stock is validated by the PDP drop-in.

### Error Handling

- **Search API errors**: Initial `search()` calls are wrapped in `.catch()`; errors are logged with `console.error('Error searching for products', e)`. The block does not show an inline error UI; the dropin may show its own state.
- **Missing payload**: Result count and filter-count updates guard with `payload.result?.totalCount`, `payload.request?.phrase`, and `payload.request.filter.length` where appropriate.

### MPD: search limited to MPD's catalog

The Commerce sandbox also holds other demos' sample products (Adobe merchandise, Qiddiya items). `scripts/search-scope.js` (installed by `scripts/initializers/search.js`) adds `categoryPath in ['car-parts', 'towing-travel']` to Catalog Service `productSearch` requests that have no `categoryPath` or `categories` filter, so the search page and the header type-ahead show MPD products only; the sample products stay in Commerce.

Gap (storefront-product-discovery 3.1.3): no base/hidden filter option; a scope on a facet attribute (brand, categories) shows as a ticked facet and is dropped when unticked (Facets rebuilds facet-attribute clauses); a `categoryPath` clause in the drop-in's request removes the `categories` facet, and Commerce rejects `categoryPath` with `categories`. Hence the scope is added to the outgoing request only. Add a root to `MPD_CATEGORY_ROOTS` when MPD products go under a new top-level category.

### MPD: remove button for a chosen category

Once a category is chosen on the search page (Category facet or a header type-ahead category link), Commerce returns only its subcategories as `categories` buckets, so the chosen category is never a selected bucket and the drop-in shows no "remove" button or "Clear all" for it (gap, product-discovery 3.1.3). The block prepends a holder to the Facets `SelectedFacets` slot and renders a drop-in `Button` per `categories` value of the current request (label then a 16px close icon, like the drop-in's own buttons). Clicking it calls `search()` with the same request minus the `categories` clause. The slot only re-renders when the selected buckets change, so the buttons are also refreshed on every `search/result`.

### MPD: readable category filter labels

Live Search returns `categories` facet buckets (`CategoryView`) titled with the category URL path (`car-parts/body-trim/mirrors`), which the drop-in shows as is. The Facets `FacetBucketLabel` slot replaces the label of `CategoryView` buckets only with a readable name and the same count (`Car parts › Body trim › Mirrors (10)`, same style as the header type-ahead); the filter value stays the path. Brand, Price and other facets keep the drop-in's labels.
