/**
 * MPD search scope: keep product search on this site to MPD's catalog.
 *
 * The Commerce sandbox also holds sample products used by other demos (Adobe merchandise,
 * Qiddiya items). This adds `categoryPath in MPD_CATEGORY_ROOTS` to every Catalog Service
 * `productSearch` request that has no category filter of its own, so search and the header
 * type-ahead return MPD products only, while the sample products stay in Commerce.
 *
 * Why at request time (gap, storefront-product-discovery 3.1.3):
 * - the drop-in has no base/hidden filter option (initialize takes langDefinitions and models);
 * - a scope on a facet attribute (brand, categories) shows as a ticked facet, and the Facets
 *   container rebuilds facet-attribute clauses from the shopper's ticks, so unticking it would
 *   drop the scope;
 * - a `categoryPath` clause in the drop-in's own request makes it drop the `categories` facet
 *   (search page Category filter, header category suggestions), and Commerce rejects
 *   `categoryPath` together with a `categories` filter.
 * Added here, the drop-in's request (and its facets) stay as they are. Requests that already
 * filter on `categoryPath` (category pages) or `categories` (a chosen category, whose options
 * come from MPD-only results) are left alone.
 *
 * Add a root here when MPD products are added under a new top-level category.
 */
export const MPD_CATEGORY_ROOTS = ['car-parts', 'towing-travel'];

const CATEGORY_ATTRIBUTES = ['categoryPath', 'categories'];

function scopeVariables(variables) {
  const filter = Array.isArray(variables?.filter) ? variables.filter : [];
  if (filter.some((clause) => CATEGORY_ATTRIBUTES.includes(clause?.attribute))) return null;
  return {
    ...variables,
    filter: [...filter, { attribute: 'categoryPath', in: MPD_CATEGORY_ROOTS }],
  };
}

let installed = false;

/**
 * Wraps window.fetch once so productSearch requests to the Catalog Service endpoint are scoped.
 * @param {() => string | undefined} getEndpoint returns the Catalog Service GraphQL endpoint
 */
export function installSearchScope(getEndpoint) {
  if (installed) return;
  installed = true;
  const nativeFetch = window.fetch.bind(window);

  window.fetch = (input, init) => {
    try {
      const endpoint = getEndpoint();
      const href = typeof input === 'string' ? input : input?.href ?? input?.url;
      if (!endpoint || !href || !href.startsWith(endpoint)) return nativeFetch(input, init);

      const method = (init?.method ?? input?.method ?? 'GET').toUpperCase();
      if (method === 'GET' && !(input instanceof Request)) {
        const url = new URL(href);
        const query = url.searchParams.get('query') ?? '';
        if (!/\bproductSearch\b/.test(query)) return nativeFetch(input, init);
        const scoped = scopeVariables(JSON.parse(url.searchParams.get('variables') || '{}'));
        if (!scoped) return nativeFetch(input, init);
        url.searchParams.set('variables', JSON.stringify(scoped));
        return nativeFetch(url, init);
      }
      if (method === 'POST' && typeof init?.body === 'string') {
        const body = JSON.parse(init.body);
        if (!/\bproductSearch\b/.test(body?.query ?? '')) return nativeFetch(input, init);
        const scoped = scopeVariables(body.variables);
        if (!scoped) return nativeFetch(input, init);
        const scopedBody = JSON.stringify({ ...body, variables: scoped });
        return nativeFetch(input, { ...init, body: scopedBody });
      }
    } catch (e) {
      // never block a request because of the scope
    }
    return nativeFetch(input, init);
  };
}
