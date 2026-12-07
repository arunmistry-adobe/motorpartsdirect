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
 * warning is logged, so a page never breaks.
 *
 * Diagnostics: on a vehicle listing page every productSearch request and its outcome (HTTP
 * status, total count, errors) is recorded in window.__mpdSearchLog, logged to the console
 * as "[MPD search]", and announced with a `mpd:search` event. Add ?debug=1 to the page URL
 * to see it on the page.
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

function describe(variables) {
  return {
    filters: (variables?.filter ?? []).map((clause) => {
      if (clause.in) return `${clause.attribute} in [${clause.in.length} values]`;
      if (clause.range) return `${clause.attribute} range`;
      return `${clause.attribute} = ${clause.eq}`;
    }),
    phrase: variables?.phrase ?? '',
  };
}

function record(entry) {
  window.__mpdSearchLog = window.__mpdSearchLog || [];
  window.__mpdSearchLog.push({ at: new Date().toISOString().slice(11, 19), ...entry });
  if (window.__mpdSearchLog.length > 20) window.__mpdSearchLog.shift();
  // eslint-disable-next-line no-console
  console.info('[MPD search]', entry);
  window.dispatchEvent(new CustomEvent('mpd:search', { detail: entry }));
}

async function summarise(resp) {
  const summary = { httpStatus: resp.status };
  try {
    const body = await resp.clone().json();
    summary.totalCount = body?.data?.productSearch?.total_count ?? null;
    summary.errors = body?.errors?.map((e) => e.message) ?? null;
  } catch (e) {
    summary.note = 'response was not JSON';
  }
  return summary;
}

/** Reads productSearch variables out of a fetch call (GET query string or POST body). */
function parseRequest(input, init) {
  const href = typeof input === 'string' ? input : input?.href ?? input?.url;
  if (!href) return null;
  const method = (init?.method ?? input?.method ?? 'GET').toUpperCase();

  if (method === 'GET' && !(input instanceof Request)) {
    const url = new URL(href, window.location.href);
    if (!/\bproductSearch\b/.test(url.searchParams.get('query') ?? '')) return null;
    return {
      variables: JSON.parse(url.searchParams.get('variables') || '{}'),
      withVariables: (variables) => {
        const scopedUrl = new URL(url);
        scopedUrl.searchParams.set('variables', JSON.stringify(variables));
        return [scopedUrl, init];
      },
    };
  }
  if (method === 'POST' && typeof init?.body === 'string') {
    const body = JSON.parse(init.body);
    if (!/\bproductSearch\b/.test(body?.query ?? '')) return null;
    return {
      variables: body.variables ?? {},
      withVariables: (variables) => [input, { ...init, body: JSON.stringify({ ...body, variables }) }],
    };
  }
  return null;
}

let installed = false;

/**
 * @param {() => ({attribute: string, skus: string[]}|null)} getContext
 *   returns the filter to add, or null for no filtering
 */
export function installFitmentScope(getContext) {
  if (installed) return;
  installed = true;
  const nativeFetch = window.fetch.bind(window);

  const run = async (args, originalArgs, original, scoped) => {
    const resp = await nativeFetch(...args);
    const summary = await summarise(resp);
    record({ ...describe(scoped ?? original), fitmentFilter: Boolean(scoped), ...summary });

    if (scoped && summary.errors?.length) {
      // eslint-disable-next-line no-console
      console.warn('MPD fitment filter rejected by search, showing unfiltered results:', summary.errors[0]);
      window.__mpdFitmentFallback = true;
      const retry = await nativeFetch(...originalArgs);
      record({
        ...describe(original), fitmentFilter: false, retryWithoutFilter: true, ...(await summarise(retry)),
      });
      return retry;
    }
    return resp;
  };

  window.fetch = (input, init) => {
    let request = null;
    let ctx = null;
    try {
      ctx = getContext();
      // on a vehicle listing page the body carries data-fitment-scope (on / off): watch searches
      if (ctx || document.body?.dataset?.fitmentScope) request = parseRequest(input, init);
    } catch (e) {
      request = null; // never block a request because of the scope
    }
    if (!request) return nativeFetch(input, init);
    const scoped = ctx ? scopeVariables(request.variables, ctx) : null;
    const original = [input, init];
    return run(scoped ? request.withVariables(scoped) : original, original, request.variables, scoped);
  };
}

let chunkInstalled = false;

/**
 * Client mode helper. The listing asks for the whole category in one page (e.g. 150 products),
 * but a search service may refuse large pages (and some return an empty result instead of an
 * error). While isEnabled() is true, a productSearch asking for more than `chunk` products is
 * sent as several small requests, in parallel, and the answers are merged into the one
 * response the listing expects. Requests for small pages are passed through untouched.
 *
 * @param {() => boolean} isEnabled
 * @param {number} chunk products per request
 */
export function installChunkedSearch(isEnabled, chunk = 24) {
  if (chunkInstalled) return;
  chunkInstalled = true;
  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    let request = null;
    try {
      if (isEnabled()) request = parseRequest(input, init);
    } catch (e) {
      request = null;
    }
    const size = Number(request?.variables?.pageSize);
    if (!request || !size || size <= chunk) return nativeFetch(input, init);

    const call = (page) => nativeFetch(...request.withVariables({
      ...request.variables, pageSize: chunk, currentPage: page,
    }));
    try {
      const first = await call(1);
      const body = await first.clone().json();
      const result = body?.data?.productSearch;
      if (!result || body.errors?.length) return first; // let the listing handle it as it normally would

      const total = result.total_count ?? result.items?.length ?? 0;
      const pagesNeeded = Math.min(Math.ceil(size / chunk), Math.ceil(total / chunk));
      const more = await Promise.all(Array.from({ length: Math.max(0, pagesNeeded - 1) }, (_, i) => call(i + 2)
        .then((resp) => resp.json())
        .catch(() => null)));
      more.forEach((extra) => result.items.push(...(extra?.data?.productSearch?.items ?? [])));
      result.page_info = {
        ...result.page_info,
        current_page: 1,
        page_size: size,
        total_pages: Math.max(1, Math.ceil(total / size)),
      };
      return new Response(JSON.stringify(body), { status: first.status, headers: { 'content-type': 'application/json' } });
    } catch (e) {
      return nativeFetch(input, init);
    }
  };
}
