/**
 * MPD fitment scope: while a vehicle is selected on a vehicle category page, only parts that
 * fit that vehicle come back from search.
 *
 * Same technique as search-scope.js: wrap window.fetch once and add one filter clause to the
 * Catalog Service `productSearch` requests that the product-list-page block makes. The
 * drop-in's own request, facets and pagination stay untouched, so result counts are right.
 *
 * Only category-listing requests (those with a `categoryPath` clause) are scoped, and only
 * while getContext() returns a context, so the rest of the site is unaffected.
 *
 * If the search service rejects the filter (for example `sku` is not a filterable attribute
 * in your Catalog Service configuration), the original request is sent instead and a
 * warning is logged, so a page never breaks. Change `filterAttribute` in data/fitment.json
 * to a filterable attribute, such as a `vehicle_fitment` product attribute.
 */

export const NO_MATCH_SKU = '__NO_FITMENT_DATA__';

/**
 * @param {object} variables productSearch variables
 * @param {{attribute: string, skus: string[]}} ctx
 * @returns {object|null} new variables, or null if this request should not be scoped
 */
export function scopeVariables(variables, ctx) {
  const filter = Array.isArray(variables?.filter) ? variables.filter : [];
  if (!ctx?.attribute) return null;
  if (!filter.some((clause) => clause?.attribute === 'categoryPath')) return null;
  if (filter.some((clause) => clause?.attribute === ctx.attribute)) return null;
  // Commerce stores SKUs in their original case, but product URLs (where SKUs are often
  // copied from) are lowercase. Search both so the filter matches either way.
  const values = ctx.skus?.length
    ? [...new Set(ctx.skus.flatMap((sku) => [sku, sku.toLowerCase(), sku.toUpperCase()]))]
    : [NO_MATCH_SKU];
  return { ...variables, filter: [...filter, { attribute: ctx.attribute, in: values }] };
}

let installed = false;

/**
 * @param {() => ({attribute: string, skus: string[]}|null)} getContext
 */
export function installFitmentScope(getContext) {
  if (installed) return;
  installed = true;
  const nativeFetch = window.fetch.bind(window);

  const send = async (scopedArgs, originalArgs) => {
    const resp = await nativeFetch(...scopedArgs);
    try {
      const body = await resp.clone().json();
      if (body?.errors?.length) {
        // eslint-disable-next-line no-console
        console.warn('MPD fitment filter rejected by search, showing unfiltered results:', body.errors[0]?.message);
        window.__mpdFitmentFallback = true;
        return nativeFetch(...originalArgs);
      }
    } catch (e) {
      // not JSON: hand the response back untouched
    }
    return resp;
  };

  window.fetch = (input, init) => {
    try {
      const ctx = getContext();
      if (!ctx) return nativeFetch(input, init);
      const href = typeof input === 'string' ? input : input?.href ?? input?.url;
      if (!href) return nativeFetch(input, init);
      const method = (init?.method ?? input?.method ?? 'GET').toUpperCase();

      if (method === 'GET' && !(input instanceof Request)) {
        const url = new URL(href, window.location.href);
        if (!/\bproductSearch\b/.test(url.searchParams.get('query') ?? '')) return nativeFetch(input, init);
        const scoped = scopeVariables(JSON.parse(url.searchParams.get('variables') || '{}'), ctx);
        if (!scoped) return nativeFetch(input, init);
        const scopedUrl = new URL(url);
        scopedUrl.searchParams.set('variables', JSON.stringify(scoped));
        return send([scopedUrl, init], [input, init]);
      }
      if (method === 'POST' && typeof init?.body === 'string') {
        const body = JSON.parse(init.body);
        if (!/\bproductSearch\b/.test(body?.query ?? '')) return nativeFetch(input, init);
        const scoped = scopeVariables(body.variables, ctx);
        if (!scoped) return nativeFetch(input, init);
        return send(
          [input, { ...init, body: JSON.stringify({ ...body, variables: scoped }) }],
          [input, init],
        );
      }
    } catch (e) {
      // never block a request because of the scope
    }
    return nativeFetch(input, init);
  };
}
