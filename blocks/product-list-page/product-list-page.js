// Product Discovery Dropins
import SearchResults from '@dropins/storefront-product-discovery/containers/SearchResults.js';
import Facets from '@dropins/storefront-product-discovery/containers/Facets.js';
import SortBy from '@dropins/storefront-product-discovery/containers/SortBy.js';
import Pagination from '@dropins/storefront-product-discovery/containers/Pagination.js';
import { render as provider } from '@dropins/storefront-product-discovery/render.js';
import { Button, Icon, provider as UI } from '@dropins/tools/components.js';
import { search } from '@dropins/storefront-product-discovery/api.js';
// Wishlist Dropin
import { WishlistToggle } from '@dropins/storefront-wishlist/containers/WishlistToggle.js';
import { render as wishlistRender } from '@dropins/storefront-wishlist/render.js';
// Cart Dropin
import * as cartApi from '@dropins/storefront-cart/api.js';
import { tryRenderAemAssetsImage } from '@dropins/tools/lib/aem/assets.js';
// Event Bus
import { events } from '@dropins/tools/event-bus.js';
// AEM
import { readBlockConfig } from '../../scripts/aem.js';
import { fetchPlaceholders, getProductLink } from '../../scripts/commerce.js';
import { getSearchStateFromUrl, applySearchStateToUrl } from './search-url.js';

// Initializers
import '../../scripts/initializers/search.js';
import '../../scripts/initializers/wishlist.js';

const CATEGORY_FACET = 'categories';

/**
 * Readable label for a category path, e.g. "towing-travel/leisure-batteries"
 * -> "Towing travel › Leisure batteries" (same style as the header type-ahead).
 * @param {string} path category URL path
 * @returns {string}
 */
function categoryLabel(path) {
  return String(path).split('/')
    .map((part) => part.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()))
    .join(' › ');
}

/**
 * In a two-column `split` section (e.g. vehicle search beside the listing), show the Facets
 * container's host element in the section's left column on desktop, below the block there, as
 * the source site's sidebar does. Below the split breakpoint the host element goes back into the
 * listing so the mobile "Filters" toggle keeps working. Only the host element moves; the drop-in
 * renders into it unchanged.
 * @param {HTMLElement} block the product-list-page block
 * @param {HTMLElement} $facets Facets host element
 * @param {HTMLElement} $anchor element the host element sits before inside the listing
 */
function placeFacetsInSplitAside(block, $facets, $anchor) {
  const section = block.closest('.section');
  const ownWrapper = block.closest('.product-list-page-wrapper');
  const aside = section?.querySelector(':scope > div:first-child');
  if (!section || !aside || aside === ownWrapper) return;

  const desktop = window.matchMedia('(min-width: 900px)');
  const place = () => {
    // The section's `split` style may be applied after this block decorates (section-metadata).
    if (desktop.matches && section.classList.contains('split')) {
      if ($facets.parentElement === aside) return;
      $facets.classList.add('search__facets--aside');
      aside.append($facets);
      block.classList.add('product-list-page--facets-aside');
    } else if ($facets.parentElement === aside) {
      $facets.classList.remove('search__facets--aside');
      $anchor.before($facets);
      block.classList.remove('product-list-page--facets-aside');
    }
  };
  place();
  desktop.addEventListener('change', place);
  new MutationObserver(place).observe(section, { attributes: true, attributeFilter: ['class'] });
}

export default async function decorate(block) {
  const labels = await fetchPlaceholders();

  const config = readBlockConfig(block);
  const pageSize = parseInt(config.pagesize, 10) || 9;

  const fragment = document.createRange()
    .createContextualFragment(`
    <div class="search__wrapper">
      <div class="search__result-info" role="status" aria-live="polite"></div>
      <div class="search__view-facets"></div>
      <div class="search__facets"></div>
      <div class="search__product-sort"></div>
      <div class="search__product-list"></div>
      <div class="search__pagination"></div>
    </div>
  `);

  const $resultInfo = fragment.querySelector('.search__result-info');
  const $viewFacets = fragment.querySelector('.search__view-facets');
  const $facets = fragment.querySelector('.search__facets');
  const $productSort = fragment.querySelector('.search__product-sort');
  const $productList = fragment.querySelector('.search__product-list');
  const $pagination = fragment.querySelector('.search__pagination');

  block.innerHTML = '';
  block.appendChild(fragment);
  placeFacetsInSplitAside(block, $facets, $productSort);

  // Add url path back to the block for enrichment, incase enrichment block is
  // executed after the plp block and block config is not available
  if (config.urlpath) {
    block.dataset.urlpath = config.urlpath;
  }

  // MPD: "remove" button for a chosen category, shown with the drop-in's selected filters
  // (Facets SelectedFacets slot below). Gap (product-discovery 3.1.3): once a category is
  // chosen, Commerce returns only its subcategories as buckets, so the chosen category is never
  // a selected bucket and the drop-in shows no button for it. The slot only re-renders when the
  // drop-in's selected buckets change, so the button is also refreshed on every search result.
  let lastSearchRequest = null;
  let categoryHolder = null;
  const renderCategoryButtons = () => {
    if (!categoryHolder) return;
    const filter = lastSearchRequest?.filter ?? [];
    const clause = filter.find((f) => f.attribute === CATEGORY_FACET);
    const values = clause ? [...(clause.in ?? []), clause.eq].filter(Boolean) : [];
    categoryHolder.replaceChildren();
    values.forEach((value) => {
      const label = categoryLabel(value);
      const slot = document.createElement('span');
      categoryHolder.append(slot);
      UI.render(Button, {
        variant: 'secondary',
        'aria-label': `Remove Category filter: ${label}`,
        // label then a small close icon, like the drop-in's own selected-filter buttons
        children: [label, Icon({ source: 'Close', size: '16' })],
        onClick: () => {
          search({
            ...lastSearchRequest,
            currentPage: 1,
            filter: filter.filter((f) => f.attribute !== CATEGORY_FACET),
          }).catch((e) => console.error('Error clearing the category filter', e));
        },
      })(slot);
    });
  };
  events.on('search/result', (payload) => {
    lastSearchRequest = payload?.request ?? null;
    renderCategoryButtons();
  }, { eager: true });

  const searchState = getSearchStateFromUrl(new URL(window.location.href));

  // Default visibility filter for all of our requests
  const visibilityFilter = { attribute: 'visibility', in: ['Search', 'Catalog, Search'] };
  const userFilters = searchState.filter.filter((f) => f.attribute !== 'visibility');

  // Normalize URL (e.g. pipe-separated filter values)
  const normalizedUrl = new URL(window.location.href);
  applySearchStateToUrl(normalizedUrl, searchState);
  window.history.replaceState({}, '', normalizedUrl.toString());

  // Request search based on the page type on block load
  if (config.urlpath) {
    // If it's a category page...
    await search({
      phrase: '', // search all products in the category
      currentPage: searchState.currentPage,
      pageSize,
      sort: searchState?.sort?.length ? searchState.sort : [{ attribute: 'position', direction: 'DESC' }],
      filter: [
        { attribute: 'categoryPath', eq: config.urlpath }, // Add category filter
        // Always add visibility filter to the request
        visibilityFilter,
        ...userFilters,
      ],
    }).catch(() => {
      console.error('Error searching for products');
    });
  } else {
    // Search page: dropin uses only the request (no URL parsing).
    await search({
      phrase: searchState.phrase,
      currentPage: searchState.currentPage,
      pageSize,
      sort: searchState.sort,
      // Always add visibility filter to the request
      filter: [visibilityFilter, ...userFilters],
    }).catch((e) => {
      console.error('Error searching for products', e);
    });
  }

  const requiresPdpConfiguration = (product) => product.typename === 'ComplexProductView'
    || product.attributes?.some((attr) => attr.name === 'ac_giftcard');

  const getAddToCartButton = (product) => {
    const productName = product.name || product.sku;
    const addToCartLabel = `${labels.Global?.AddProductToCart} ${productName}`;

    if (requiresPdpConfiguration(product)) {
      const button = document.createElement('div');
      UI.render(Button, {
        'aria-label': addToCartLabel,
        children: labels.Global?.AddProductToCart,
        icon: Icon({ source: 'Cart' }),
        href: getProductLink(product.urlKey, product.sku),
        variant: 'primary',
      })(button);
      return button;
    }
    const button = document.createElement('div');
    UI.render(Button, {
      'aria-label': addToCartLabel,
      children: labels.Global?.AddProductToCart,
      icon: Icon({ source: 'Cart' }),
      onClick: () => cartApi.addProductsToCart([{
        sku: product.sku,
        quantity: 1,
      }]),
      variant: 'primary',
      disabled: !product.inStock,
    })(button);
    return button;
  };

  await Promise.all([
    // Sort By
    provider.render(SortBy, {})($productSort),

    // Pagination
    provider.render(Pagination, {
      onPageChange: () => {
        // scroll to the top of the page
        window.scrollTo({
          top: 0,
          behavior: 'smooth',
        });
      },
    })($pagination),

    // View Facets Button
    UI.render(Button, {
      children: labels.Global?.Filters,
      icon: Icon({ source: 'Burger' }),
      variant: 'secondary',
      onClick: () => {
        $facets.classList.toggle('search__facets--visible');
      },
    })($viewFacets),

    // Facets
    // Facets: SelectedFacets holds the chosen category's "remove" button (renderCategoryButtons);
    // FacetBucketLabel shows category options as readable names instead of raw URL paths.
    provider.render(Facets, {
      slots: {
        SelectedFacets: (ctx) => {
          categoryHolder = document.createElement('span');
          categoryHolder.className = 'search__selected-category';
          ctx.prependChild(categoryHolder);
          ctx.onRender(renderCategoryButtons);
        },
        FacetBucketLabel: (ctx) => {
          if (ctx.data?.__typename !== 'CategoryView') return; // Brand, Price etc. keep their labels
          const label = document.createElement('span');
          // replaceWith: the native label is one text run of the raw category path and count
          // ("car-parts/body-trim (10)"); showing a readable name means replacing that text,
          // which nodes added next to it can't do.
          ctx.replaceWith(label);
          ctx.onRender(({ data }) => {
            label.textContent = `${categoryLabel(data.title)}${data.count ? ` (${data.count})` : ''}`;
          });
        },
      },
    })($facets),
    // Product List
    provider.render(SearchResults, {
      routeProduct: (product) => getProductLink(product.urlKey, product.sku),
      slots: {
        ProductImage: (ctx) => {
          const {
            product,
            defaultImageProps,
          } = ctx;
          const anchorWrapper = document.createElement('a');
          anchorWrapper.href = getProductLink(product.urlKey, product.sku);
          anchorWrapper.setAttribute('aria-label', product.name || product.sku);

          tryRenderAemAssetsImage(ctx, {
            alias: product.sku,
            imageProps: defaultImageProps,
            wrapper: anchorWrapper,
            params: {
              width: defaultImageProps.width,
              height: defaultImageProps.height,
            },
          });
        },
        ProductActions: async (ctx) => {
          const actionsWrapper = document.createElement('div');
          actionsWrapper.className = 'product-discovery-product-actions';
          // Add to Cart Button
          const addToCartBtn = getAddToCartButton(ctx.product);
          addToCartBtn.className = 'product-discovery-product-actions__add-to-cart';
          // Wishlist Button
          const $wishlistToggle = document.createElement('div');
          $wishlistToggle.classList.add('product-discovery-product-actions__wishlist-toggle');
          wishlistRender.render(WishlistToggle, {
            product: ctx.product,
            variant: 'tertiary',
          })($wishlistToggle);
          actionsWrapper.appendChild(addToCartBtn);
          actionsWrapper.appendChild($wishlistToggle);

          // Conditionally load and render Requisition List Button
          try {
            const { initializeRequisitionList } = await import('./requisition-list.js');

            const $reqListContainer = await initializeRequisitionList({
              product: ctx.product,
              labels,
            });

            actionsWrapper.appendChild($reqListContainer);
          } catch (error) {
            console.warn('Requisition list module not available:', error);
          }

          ctx.replaceWith(actionsWrapper);
        },
      },
    })($productList),
  ]);

  // Listen for search results (event is fired before the block is rendered; eager: true)
  events.on('search/result', (payload) => {
    const totalCount = payload.result?.totalCount || 0;

    block.classList.toggle('product-list-page--empty', totalCount === 0);

    // Results Info
    $resultInfo.innerHTML = payload.request?.phrase
      ? `${totalCount} results found for <strong>"${payload.request.phrase}"</strong>.`
      : `${totalCount} results found.`;

    // Update the view facets button with the number of filters
    if (payload.request.filter.length > 0) {
      $viewFacets.querySelector('button')
        .setAttribute('data-count', payload.request.filter.length);
    } else {
      $viewFacets.querySelector('button')
        .removeAttribute('data-count');
    }
  }, { eager: true });

  // Listen for search results (event is fired after the block is rendered; eager: false)
  // URL is owned by this project; update it when search state changes.
  events.on('search/result', (payload) => {
    const url = new URL(window.location.href);
    applySearchStateToUrl(url, payload.request);
    window.history.pushState({}, '', url.toString());
  }, { eager: false });
}
