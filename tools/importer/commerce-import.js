/* eslint-disable */
/* global WebImporter */

/**
 * Commerce PDP import for MPD Online product pages
 * (representative: https://www.mpdonline.co.uk/product/leisure-batteries-ac9-6/lucas-premium-leisure-battery-ll22/LL22).
 * Product page model: per-url (see migration-work/commerce-templates.json, PDP Template).
 *
 * Pattern: preprocess (JSON-LD SKU) -> extract -> clear main -> rebuild sections -> Metadata.
 * Product data is NOT imported; product-details loads it at runtime from the Adobe Commerce
 * catalog API (gallery, title + SKU, price, options, quantity, add to cart, description, attributes).
 *
 * Output sections:
 *   1. Notice (default content): "Please Note: Click & Collect Only" (.product-undeliverable) -
 *      authored notice the product-details block does not render. Omitted when absent.
 *   2. Commerce: product-details block (defaultSku = page SKU)
 *   3. Metadata: Title, Description, sku (empty rows omitted)
 *
 * Skipped on purpose (consistent with the PLP import): breadcrumb (.custom-breadcrumb),
 * Towing & Travel sidebar list (#left .sidebar-list-categories), Best Seller overlay
 * (.product-detail-badge-container), "Current Best Sellers!" badge link (.product-badge-outer),
 * "no image available" placeholder (.brand-image), hidden modals, empty video iframe.
 * Replaced by product-details (commerce precedence): product box (.product-page-main),
 * description + spec table (.product-desc) - catalog data, identical to JSON-LD Product.description.
 */

// Commerce block config (Steps 4/5 - migration-work/commerce-block-registry.json)
const SELECTED_PDP_BLOCK = 'product-details';
const SKU_FIELD_NAME = 'defaultSku';
const SKU_FIELD_TYPE = 'text';

// Path model (Step 0.5). per-url: one page per product, written at the storefront's
// getProductLink() path (/products/<url-key>/<sku>, see scripts/commerce.js) so PLP, cart,
// search and recommendation links resolve to it.
const PRODUCT_PAGE_MODEL = 'per-url'; // set to 'hybrid' for hybrid exception imports
const USE_PRODUCT_LINK_PATH = true; // false = keep the MPD source path (/product/...)
const USES_URL_KEY_LOOKUP = false; // true once getProductLink() + async url_key lookup are enabled
const STORE_ROOT = ''; // config.json has no store root (single-root storefront)

// Same rule as sanitizeName() in scripts/commerce.js.
const sanitizeName = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();

function isProductType(type) {
  if (Array.isArray(type)) return type.some((t) => String(t).toLowerCase() === 'product');
  return String(type || '').toLowerCase() === 'product';
}

function findProductSku(node) {
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) {
    for (const item of node) {
      const sku = findProductSku(item);
      if (sku) return sku;
    }
    return '';
  }
  if (isProductType(node['@type']) && node.sku) return clean(String(node.sku));
  if (node['@graph']) return findProductSku(node['@graph']);
  return '';
}

/** JSON-LD Product.sku (priority 1). Must run in preprocess - <script> is stripped before transform. */
function readJsonLdProductSku(document) {
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      const sku = findProductSku(JSON.parse(script.textContent));
      if (sku) return sku;
    } catch (e) {
      console.warn('readJsonLdProductSku: invalid JSON-LD block skipped');
    }
  }
  return '';
}

function getSourcePath(url, params) {
  const source = (params && params.originalURL) || url;
  return new URL(source).pathname.replace(/\.html?$/i, '').replace(/\/+$/, '') || '/';
}

/**
 * Fallback SKU chain (priorities 2-4). Never falls back to another product's SKU.
 * 2. URL path: /product(s)/<...>/<sku> - two or more segments after the root -> last segment
 * 3. data-sku / data-product-sku / data-product-id on the product container
 * 4. Visible "Product code: <sku>" text (.product-code)
 */
function extractPageSku(document, sourcePath) {
  const parts = sourcePath.split('/').filter(Boolean);
  const rootIdx = parts.findIndex((p) => p === 'product' || p === 'products');
  if (rootIdx !== -1 && parts.length - rootIdx - 1 >= 2) {
    return decodeURIComponent(parts[parts.length - 1]);
  }

  const dataEl = document.querySelector('#main .product-page [data-sku], #main .product-page [data-product-sku], #main .product-page [data-product-id]');
  if (dataEl) {
    const v = dataEl.getAttribute('data-sku') || dataEl.getAttribute('data-product-sku') || dataEl.getAttribute('data-product-id');
    if (clean(v)) return clean(v);
  }

  const codeEl = document.querySelector('#main .product-page-details .product-code');
  const m = clean(codeEl && codeEl.textContent).match(/(?:product code|sku|item #|model)\s*:?\s*(\S+)/i);
  if (m) return m[1];

  return '';
}

/** Section 1: "Please Note: Click & Collect Only" notice (default content). */
function extractNotice(document) {
  const el = document.querySelector('#main .product-page-details .product-undeliverable');
  if (!el) {
    console.warn('extractNotice: .product-undeliverable not found - no notice section');
    return null;
  }
  const text = clean(el.textContent);
  if (!text) return null;
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}

/** Section 2: commerce PDP block. */
function buildPdpBlock(document, pageSku) {
  if (!document.querySelector('#main .product-page-main')) {
    console.warn('buildPdpBlock: #main .product-page-main not found - building product-details anyway');
  }
  // SKU_FIELD_TYPE is "text" in the registry -> plain SKU (a "reference" field would need a path).
  const value = SKU_FIELD_TYPE === 'reference' ? '' : pageSku;
  return WebImporter.DOMUtils.createTable([
    [SELECTED_PDP_BLOCK],
    [SKU_FIELD_NAME, value],
  ], document);
}

function getMeta(document, selector) {
  const el = document.querySelector(selector);
  return clean(el && el.getAttribute('content'));
}

function getTitle(document) {
  // <title> is the generic "Motor Parts Direct"; og:title carries the product name.
  return getMeta(document, 'meta[property="og:title"]')
    || clean(document.querySelector('#main h1.product-name')?.textContent)
    || clean(document.querySelector('title')?.textContent);
}

export default {
  // <script> tags (including JSON-LD) are stripped before transform() - read Product.sku here.
  preprocess({ document, params }) {
    if (params) params.commerce = { sku: readJsonLdProductSku(document) };
  },

  transform({ document, url, html, params }) {
    const main = document.body;
    const sourcePath = getSourcePath(url, params);

    // STEP 1: Extract everything while the source DOM is intact.
    const pageSku = (params && params.commerce && params.commerce.sku) || extractPageSku(document, sourcePath);
    if (!pageSku) throw new Error(`Unable to resolve product SKU for ${url}`);

    const notice = extractNotice(document);
    const pdpBlock = buildPdpBlock(document, pageSku);
    const title = getTitle(document);
    const description = getMeta(document, 'meta[name="description"]');

    // STEP 2: Clear - no DOM queries on source content after this line.
    main.innerHTML = '';

    // STEP 3: Rebuild sections.
    if (notice) {
      const noticeSection = document.createElement('div');
      noticeSection.append(notice);
      main.append(noticeSection);
      main.append(document.createElement('hr'));
    }

    const commerceSection = document.createElement('div');
    commerceSection.append(pdpBlock);
    main.append(commerceSection);
    main.append(document.createElement('hr'));

    // STEP 4: Metadata (final section) - include sku, omit empty rows.
    const metadataRows = [['Metadata']];
    if (title) metadataRows.push(['Title', title]);
    if (description) metadataRows.push(['Description', description]);
    metadataRows.push(['sku', pageSku]);
    const metadataSection = document.createElement('div');
    metadataSection.append(WebImporter.DOMUtils.createTable(metadataRows, document));
    main.append(metadataSection);

    // Path: the getProductLink() path. The url key is the product slug in the MPD URL
    // (/product/<category>/<slug>/<SKU>), the same url_key tools/commerce-catalog gives the
    // product in Commerce; a source URL already under /products/<url-key>/ uses that segment.
    const slugParts = sourcePath.split('/').filter(Boolean);
    const productsIdx = slugParts.indexOf('products');
    let urlKey;
    if (productsIdx !== -1 && slugParts[productsIdx + 1]) urlKey = slugParts[productsIdx + 1];
    else if (slugParts.length >= 2) urlKey = slugParts[slugParts.length - 2];
    else urlKey = slugParts[slugParts.length - 1];
    const productLinkPath = USES_URL_KEY_LOOKUP
      ? `${STORE_ROOT}/products/${sanitizeName(urlKey)}`
      : `${STORE_ROOT}/products/${sanitizeName(urlKey)}/${sanitizeName(pageSku)}`;
    const usesProductLink = PRODUCT_PAGE_MODEL === 'hybrid' || USE_PRODUCT_LINK_PATH;
    const rawPath = usesProductLink ? productLinkPath : sourcePath;

    return [{
      element: main,
      path: WebImporter.FileUtils.sanitizePath(rawPath),
      report: {
        pdpBlock: SELECTED_PDP_BLOCK,
        sku: pageSku,
        skuSource: params && params.commerce && params.commerce.sku ? 'json-ld' : 'fallback',
        notice: Boolean(notice),
      },
    }];
  },
};
